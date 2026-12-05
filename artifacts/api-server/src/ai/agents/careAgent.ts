import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import type { TriageData, ToolCallData } from "@workspace/db";
import { chatJson, type ChatMessage } from "../groq";
import { ruleTriage, triage } from "../guardrails";
import { retrieve, type Passage } from "../rag";
import { executeTool, getTool, TOOLS } from "../tools";
import type { Trace } from "../tracer";

/**
 * The patient care agent — a LangGraph state machine.
 *
 *   START → guard ─┬─(emergency)→ emergency → END
 *                  └→ understand → retrieve → plan → (read tools?) → respond → END
 *
 * - guard:      deterministic safety rules (no LLM can override)
 * - understand: fast model classifies intent and writes a search query
 * - retrieve:   Pinecone / keyword RAG over the patient's records
 * - plan:       model picks MCP tools; read tools run now, write tools become
 *               approval cards (human-in-the-loop)
 * - respond:    grounded answer + suggestions
 */
export type ProposedAction = { tool: string; args: Record<string, unknown>; title: string; summary: string; risk: string };

const State = Annotation.Root({
  input: Annotation<string>,
  patientId: Annotation<number>,
  history: Annotation<{ role: "user" | "assistant"; content: string }[]>,
  patientContext: Annotation<string>,
  useGuardrails: Annotation<boolean>,
  voice: Annotation<boolean>,
  /** Reply-language instruction for this turn (see ai/language.ts). */
  languageNote: Annotation<string>,
  triage: Annotation<TriageData | null>,
  intent: Annotation<string | null>,
  searchQuery: Annotation<string | null>,
  passages: Annotation<Passage[]>,
  ragBackend: Annotation<string | null>,
  toolResults: Annotation<{ tool: string; result: string }[]>,
  proposed: Annotation<ProposedAction[]>,
  reply: Annotation<string>,
  suggestions: Annotation<string[]>,
});

type S = typeof State.State;

const SYMPTOM_HINT = /(pain|ache|fever|cough|vomit|dizz|bleed|breath|swell|rash|hurt|sugar|bp|pressure|faint|nausea|tired|weak|dard|bukhar|chakkar)/i;

function toolCatalogText(): string {
  return TOOLS.filter((t) => t.audience === "patient")
    .map((t) => `- ${t.name}${t.requiresApproval ? " (needs user approval)" : ""}: ${t.description} args=${JSON.stringify(t.inputSchema.properties ?? {})}`)
    .join("\n");
}

function passagesText(p: Passage[]): string {
  return p.length ? p.map((x, i) => `[${i + 1}] ${x.title}: ${x.text.slice(0, 600)}`).join("\n") : "(no matching records)";
}

export function buildCareAgent(trace: Trace) {
  const guard = async (s: S): Promise<Partial<S>> => {
    if (!s.useGuardrails) {
      trace.note("guardrail", "Deterministic safety rules", "skipped", "disabled by admin");
      return { triage: null };
    }
    const rule = ruleTriage(s.input);
    trace.note("guardrail", "Deterministic safety rules", "ok", rule ? `${rule.urgency}: ${rule.guardrail}` : "no red flags");
    return { triage: rule };
  };

  const emergency = async (s: S): Promise<Partial<S>> => {
    const t = s.triage!;
    trace.note("emergency", "Emergency escalation", "ok", t.guardrail ?? undefined);
    return {
      intent: "emergency",
      reply: `This could be an emergency. ${t.recommendedAction} I can alert the nearest hospitals right away.`,
      suggestions: ["Call 108 now", "Share my Pulse Card with the ambulance", "Notify my family"],
      proposed: [
        {
          tool: "raise_emergency",
          args: { message: s.input },
          title: "Alert nearby hospitals now (SOS)",
          summary: "Sends an SOS with your history, allergies and location to the nearest hospitals. The first to accept takes your case.",
          risk: "high",
        },
      ],
    };
  };

  const understand = async (s: S): Promise<Partial<S>> => {
    try {
      const { data } = await trace.step("understand", "Understand request", () =>
        chatJson<{ intent?: string; searchQuery?: string; isSymptom?: boolean }>(
          trace,
          [
            {
              role: "system",
              content:
                'Classify the user message for a personal health assistant. JSON: {"intent":"symptom|records_question|medication|schedule|find_care|action_request|general","isSymptom":boolean,"searchQuery":string (keywords to search their medical records, or empty)}',
            },
            { role: "user", content: s.input },
          ],
          { purpose: "intent", fast: true, maxTokens: 120 },
        ),
      );
      let t = s.triage;
      if (data.isSymptom || data.intent === "symptom") {
        t = await triage(trace, s.input, s.patientContext, s.useGuardrails);
      }
      return { intent: data.intent ?? "general", searchQuery: data.searchQuery || s.input, triage: t };
    } catch {
      trace.note("understand", "Understand request", "skipped", "LLM unavailable — keyword routing");
      const isSymptom = SYMPTOM_HINT.test(s.input);
      return {
        intent: isSymptom ? "symptom" : "general",
        searchQuery: s.input,
        triage: isSymptom ? (s.triage ?? (await triage(trace, s.input, s.patientContext, s.useGuardrails))) : s.triage,
      };
    }
  };

  const retrieveNode = async (s: S): Promise<Partial<S>> => {
    const out = await trace.step("retrieve", "Search health records", () => retrieve(s.patientId, s.searchQuery ?? s.input, 4));
    trace.toolCalls.push({
      tool: "search_records",
      args: { query: s.searchQuery ?? s.input },
      status: "ok",
      resultPreview: `${out.passages.length} passages via ${out.backend}`,
    });
    return { passages: out.passages, ragBackend: out.backend };
  };

  const plan = async (s: S): Promise<Partial<S>> => {
    try {
      const { data } = await trace.step("plan", "Plan tools and actions", () =>
        chatJson<{ toolCalls?: { tool: string; args?: Record<string, unknown>; why?: string }[] }>(
          trace,
          [
            {
              role: "system",
              content:
                "You are PulseLine's care agent planner. Decide which tools (if any) to call to help the user. " +
                "The relevant records are already provided below, so only call search_records for a genuinely different query. " +
                "Only propose write tools (needs user approval) when the user clearly wants that outcome or it is clearly helpful (e.g. a reminder after they mention a new prescription). " +
                `Tools:\n${toolCatalogText()}\n` +
                'Respond JSON: {"toolCalls":[{"tool":string,"args":object,"why":string}]} — at most 3 calls, [] if none needed. Use ISO datetimes in Asia/Kolkata for "when".',
            },
            {
              role: "user",
              content: `Now: ${new Date().toISOString()}\nPatient:\n${s.patientContext}\n\nRelevant records:\n${passagesText(s.passages)}\n\nMessage: ${s.input}`,
            },
          ],
          { purpose: "plan", maxTokens: 500 },
        ),
      );
      const alreadySearched = (s.searchQuery ?? s.input).trim().toLowerCase();
      const calls = (data.toolCalls ?? [])
        .filter((c) => getTool(c.tool) && getTool(c.tool)!.audience === "patient")
        // The retrieve step already ran this search; don't repeat it.
        .filter((c) => !(c.tool === "search_records" && String(c.args?.query ?? "").trim().toLowerCase() === alreadySearched))
        .slice(0, 3);
      const toolResults: { tool: string; result: string }[] = [];
      const proposed: ProposedAction[] = [];
      for (const c of calls) {
        const tool = getTool(c.tool)!;
        const args = c.args ?? {};
        if (tool.requiresApproval) {
          proposed.push({
            tool: tool.name,
            args,
            title: tool.title ? tool.title(args) : tool.name,
            summary: c.why ?? tool.description,
            risk: tool.risk,
          });
          trace.toolCalls.push({ tool: tool.name, args, status: "awaiting_approval", resultPreview: null } satisfies ToolCallData);
        } else {
          try {
            const result = await executeTool(tool.name, { patientId: s.patientId, actorId: s.patientId }, args);
            toolResults.push({ tool: tool.name, result: result.slice(0, 1500) });
            trace.toolCalls.push({ tool: tool.name, args, status: "ok", resultPreview: result.slice(0, 200) });
          } catch (err) {
            trace.toolCalls.push({ tool: tool.name, args, status: "error", resultPreview: String(err).slice(0, 200) });
          }
        }
      }
      return { toolResults, proposed };
    } catch {
      trace.note("plan", "Plan tools and actions", "skipped", "LLM unavailable");
      return { toolResults: [], proposed: [] };
    }
  };

  const respond = async (s: S): Promise<Partial<S>> => {
    const history: ChatMessage[] = s.history.slice(-6).map((m) => ({ role: m.role, content: m.content }));
    try {
      const { data } = await trace.step("respond", "Compose grounded answer", () =>
        chatJson<{ reply?: string; suggestions?: string[] }>(
          trace,
          [
            {
              role: "system",
              content:
                "You are PulseLine, a warm, careful health companion for Indian families. Answer using ONLY the patient context, records and tool results given; say when something is not in their records. " +
                "Never diagnose or change prescribed doses; suggest seeing a doctor when appropriate. Keep it short and plain-language" +
                (s.voice ? " (this will be spoken aloud: 2-3 short sentences, no lists, no markdown)." : " (max ~120 words, simple markdown allowed).") +
                (s.languageNote ? ` ${s.languageNote} Suggestions use the same language.` : "") +
                (s.triage ? ` Triage level: ${s.triage.urgency} — ${s.triage.recommendedAction}` : "") +
                (s.proposed.length ? ` You have proposed these actions awaiting the user's approval: ${s.proposed.map((p) => p.title).join("; ")} — mention them briefly.` : "") +
                ' Respond JSON: {"reply":string,"suggestions":[2-3 short follow-up prompts the user might tap]}',
            },
            ...history,
            {
              role: "user",
              content: `Patient:\n${s.patientContext}\n\nRecords:\n${passagesText(s.passages)}\n\nTool results:\n${
                s.toolResults.map((t) => `${t.tool}: ${t.result}`).join("\n") || "(none)"
              }\n\nMessage: ${s.input}`,
            },
            // Repeated last: a language note buried in the long system prompt is often ignored.
            ...(s.languageNote ? [{ role: "system" as const, content: `${s.languageNote} The reply and the suggestions must both be in this language.` }] : []),
          ],
          { purpose: "respond", maxTokens: 600, temperature: 0.3 },
        ),
      );
      return {
        reply: data.reply?.trim() || "I could not form an answer just now.",
        suggestions: (data.suggestions ?? []).map(String).slice(0, 3),
      };
    } catch {
      trace.note("respond", "Compose grounded answer", "skipped", "LLM unavailable — rules-based answer");
      const parts: string[] = [];
      if (s.triage) parts.push(`${s.triage.recommendedAction}`);
      if (s.passages.length) {
        parts.push(`From your records: ${s.passages.slice(0, 2).map((p) => `${p.title} — ${p.text.slice(0, 160)}`).join(" | ")}`);
      }
      parts.push("PulseLine AI is in limited mode because GROQ_API_KEY is not set, so I can only show what is already in your records.");
      return {
        reply: parts.join("\n\n"),
        suggestions: ["Show my medicines", "What did my last report say?", "Ask a hospital"],
      };
    }
  };

  const graph = new StateGraph(State)
    .addNode("guard", guard)
    .addNode("emergency", emergency)
    .addNode("understand", understand)
    .addNode("retrieve", retrieveNode)
    .addNode("plan", plan)
    .addNode("respond", respond)
    .addEdge(START, "guard")
    .addConditionalEdges("guard", (s: S) => (s.triage?.urgency === "emergency" ? "emergency" : "understand"), ["emergency", "understand"])
    .addEdge("emergency", END)
    .addEdge("understand", "retrieve")
    .addEdge("retrieve", "plan")
    .addEdge("plan", "respond")
    .addEdge("respond", END);

  return graph.compile();
}

export async function runCareAgent(
  trace: Trace,
  input: {
    message: string;
    patientId: number;
    patientContext: string;
    history: { role: "user" | "assistant"; content: string }[];
    useGuardrails: boolean;
    voice: boolean;
    languageNote?: string;
  },
) {
  const app = buildCareAgent(trace);
  const out = await app.invoke({
    input: input.message,
    patientId: input.patientId,
    history: input.history,
    patientContext: input.patientContext,
    useGuardrails: input.useGuardrails,
    voice: input.voice,
    languageNote: input.languageNote ?? "",
    triage: null,
    intent: null,
    searchQuery: null,
    passages: [],
    ragBackend: null,
    toolResults: [],
    proposed: [],
    reply: "",
    suggestions: [],
  });
  return out as S;
}
