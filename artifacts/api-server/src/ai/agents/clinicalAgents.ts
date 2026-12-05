import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import type { PatientBriefData } from "@workspace/db";
import { chat, chatJson } from "../groq";
import { retrieve, type Passage } from "../rag";
import type { Trace } from "../tracer";

/**
 * Doctor-facing agents.
 *
 * 1. Patient brief — generated in the background the moment a doctor scans
 *    a patient's QR, so the summary is ready when the doctor looks up.
 * 2. Doctor Q&A — LangGraph: retrieve → answer, grounded with citations.
 */

export async function generatePatientBrief(
  trace: Trace,
  input: { patientContext: string; patientId: number; reason: string | null },
): Promise<PatientBriefData> {
  const { passages } = await trace.step("retrieve", "Gather records", () =>
    retrieve(input.patientId, input.reason || "recent lab results diagnosis medications", 6),
  );
  const recordsText = passages.map((p, i) => `[${i + 1}] ${p.title}: ${p.text.slice(0, 700)}`).join("\n");
  try {
    const { data, model } = await trace.step("brief", "Write clinical brief", () =>
      chatJson<Partial<PatientBriefData>>(
        trace,
        [
          {
            role: "system",
            content:
              "You are a clinical summarisation assistant for a doctor with 4 minutes per patient in an Indian OPD. From the patient context and records write a crisp brief. " +
              'JSON: {"headline":string (one line: age/sex, key conditions, why here),"keyPoints":string[] (<=5),"risks":string[] (allergies, interactions, abnormal values),"currentMedications":string[],"recentFindings":string[] (with values + dates),"questionsToAsk":string[] (<=4)}. Only use given facts.',
          },
          {
            role: "user",
            content: `Visit reason: ${input.reason ?? "not stated"}\n\nPatient:\n${input.patientContext}\n\nRecords:\n${recordsText || "(none)"}`,
          },
        ],
        { purpose: "patient_brief", maxTokens: 900 },
      ),
    );
    const arr = (v: unknown) => (Array.isArray(v) ? v.map(String).slice(0, 8) : []);
    return {
      headline: String(data.headline ?? "Patient summary"),
      keyPoints: arr(data.keyPoints),
      risks: arr(data.risks),
      currentMedications: arr(data.currentMedications),
      recentFindings: arr(data.recentFindings),
      questionsToAsk: arr(data.questionsToAsk),
      generatedAt: new Date().toISOString(),
      model,
    };
  } catch {
    trace.note("brief", "Write clinical brief", "skipped", "LLM unavailable — structured summary from records");
    const lines = input.patientContext.split("\n");
    const pick = (prefix: string) => lines.find((l) => l.startsWith(prefix))?.slice(prefix.length).trim() ?? "";
    return {
      headline: `${pick("Name:")} — ${pick("Conditions:") || "no conditions recorded"}`,
      keyPoints: [`Visit reason: ${input.reason ?? "not stated"}`, `Blood group: ${pick("Blood group:")}`],
      risks: pick("Allergies:") && pick("Allergies:") !== "none recorded" ? [`Allergies: ${pick("Allergies:")}`] : [],
      currentMedications: pick("Active medications:").split(";").map((s) => s.trim()).filter((s) => s && s !== "none"),
      recentFindings: passages.slice(0, 3).map((p) => `${p.title}: ${p.text.slice(0, 140)}`),
      questionsToAsk: ["Any new symptoms since the last visit?", "Are you taking all medicines as prescribed?"],
      generatedAt: new Date().toISOString(),
      model: null,
    };
  }
}

const DoctorState = Annotation.Root({
  question: Annotation<string>,
  patientId: Annotation<number>,
  patientContext: Annotation<string>,
  brief: Annotation<string>,
  passages: Annotation<Passage[]>,
  answer: Annotation<string>,
  suggestions: Annotation<string[]>,
  voice: Annotation<boolean>,
  languageNote: Annotation<string>,
});
type DS = typeof DoctorState.State;

export async function runDoctorAgent(
  trace: Trace,
  input: { question: string; patientId: number; patientContext: string; brief: string; voice: boolean; languageNote?: string },
) {
  const retrieveNode = async (s: DS): Promise<Partial<DS>> => {
    const out = await trace.step("retrieve", "Search patient records", () => retrieve(s.patientId, s.question, 5));
    trace.toolCalls.push({
      tool: "search_patient_records",
      args: { query: s.question },
      status: "ok",
      resultPreview: `${out.passages.length} passages via ${out.backend}`,
    });
    return { passages: out.passages };
  };

  const answerNode = async (s: DS): Promise<Partial<DS>> => {
    const recordsText = s.passages.map((p, i) => `[${i + 1}] ${p.title}: ${p.text.slice(0, 700)}`).join("\n");
    try {
      const { content } = await trace.step("answer", "Clinical answer", () =>
        chat(
          trace,
          [
            {
              role: "system",
              content:
                "You assist a doctor during a consultation. Answer the doctor's question about THIS patient using only the given context and records; cite record numbers like [1]. " +
                "Be concise and clinical" +
                (s.voice ? " (spoken aloud: 2-4 sentences, no markdown)." : " (bullet points ok, max ~150 words).") +
                " If the information is not in the records, say so plainly." +
                (s.languageNote ? ` ${s.languageNote.replace(/patient/g, "doctor")}` : ""),
            },
            {
              role: "user",
              content: `Patient:\n${s.patientContext}\n\nBrief:\n${s.brief}\n\nRecords:\n${recordsText || "(none)"}\n\nDoctor asks: ${s.question}`,
            },
          ],
          { purpose: "doctor_answer", maxTokens: 600 },
        ),
      );
      return {
        answer: content,
        suggestions: ["Any drug interactions with current medicines?", "Trend of the last lab values", "Summarise previous visits"],
      };
    } catch {
      trace.note("answer", "Clinical answer", "skipped", "LLM unavailable");
      return {
        answer:
          `Patient summary:\n${s.patientContext.slice(0, 700)}\n\n` +
          (s.passages.length
            ? `Most relevant records:\n${s.passages.slice(0, 3).map((p, i) => `[${i + 1}] ${p.title}: ${p.text.slice(0, 200)}`).join("\n")}\n\n`
            : "") + "AI answers are unavailable because GROQ_API_KEY is not set.",
        suggestions: [],
      };
    }
  };

  const app = new StateGraph(DoctorState)
    .addNode("retrieve", retrieveNode)
    .addNode("compose", answerNode)
    .addEdge(START, "retrieve")
    .addEdge("retrieve", "compose")
    .addEdge("compose", END)
    .compile();

  return (await app.invoke({
    question: input.question,
    patientId: input.patientId,
    patientContext: input.patientContext,
    brief: input.brief,
    passages: [],
    answer: "",
    suggestions: [],
    voice: input.voice,
    languageNote: input.languageNote ?? "",
  })) as DS;
}

/** Closing summary written when the doctor closes a visit. */
export async function writeClosingSummary(
  trace: Trace,
  e: { reason: string | null; notes: string | null; diagnosis: string | null; prescriptions: string[]; followUp: string | null },
): Promise<string> {
  const fallback = [
    e.diagnosis ? `Diagnosis: ${e.diagnosis}.` : null,
    e.prescriptions.length ? `Prescribed: ${e.prescriptions.join(", ")}.` : null,
    e.followUp ? `Follow-up: ${e.followUp}.` : null,
    e.notes ? `Notes: ${e.notes}` : null,
  ]
    .filter(Boolean)
    .join(" ");
  try {
    const { content } = await trace.step("closing", "Write visit summary", () =>
      chat(
        trace,
        [
          {
            role: "system",
            content:
              "Write a patient-friendly 2-3 sentence summary of this doctor visit for the patient's health timeline. Plain language, no new medical advice beyond what is given.",
          },
          { role: "user", content: JSON.stringify(e) },
        ],
        { purpose: "closing_summary", fast: true, maxTokens: 220 },
      ),
    );
    return content || fallback || "Visit closed.";
  } catch {
    return fallback || "Visit closed.";
  }
}
