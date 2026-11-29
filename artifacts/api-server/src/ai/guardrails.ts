import type { TriageData } from "@workspace/db";
import { chatJson } from "./groq";
import type { Trace } from "./tracer";

/**
 * Deterministic safety guardrails.
 *
 * Every patient message passes these rules BEFORE any LLM sees it. Emergency
 * patterns (chest pain, stroke signs, breathing trouble, self-harm...) are
 * escalated by code, never by model judgement — so the safety-critical path
 * works even with no API key and cannot be talked out of by a prompt.
 */
type Rule = { id: string; urgency: TriageData["urgency"]; patterns: RegExp[]; flag: string; action: string; specialty?: string };

const RULES: Rule[] = [
  {
    id: "chest_pain",
    urgency: "emergency",
    flag: "Chest pain or pressure",
    patterns: [/chest (pain|pressure|tightness)/i, /pain in (my|the) chest/i, /seene me dard|seene mein dard|chhati (me|mein) dard/i, /heart attack/i],
    action: "Call 108 (ambulance) now. Chew an aspirin only if a doctor has advised it before. Do not drive yourself.",
    specialty: "Cardiology / Emergency",
  },
  {
    id: "breathing",
    urgency: "emergency",
    flag: "Difficulty breathing",
    patterns: [/(can'?t|cannot|unable to|hard to|difficulty|trouble) breath/i, /short(ness)? of breath/i, /saans (nahi|lene me|phool)/i, /gasping/i],
    action: "Call 108 now. Sit upright, loosen tight clothing, use a prescribed inhaler if available.",
    specialty: "Emergency",
  },
  {
    id: "stroke",
    urgency: "emergency",
    flag: "Possible stroke signs",
    patterns: [/face (is )?droop/i, /slurred speech/i, /(one side|left side|right side).{0,20}(weak|numb)/i, /sudden(ly)? (can'?t|cannot) (speak|talk|see)/i, /stroke/i, /lakwa|paralysis/i],
    action: "Call 108 immediately and note the time symptoms started — every minute matters for stroke treatment.",
    specialty: "Neurology / Emergency",
  },
  {
    id: "unconscious",
    urgency: "emergency",
    flag: "Unconscious or unresponsive",
    patterns: [/unconscious/i, /not responding|unresponsive/i, /fainted and/i, /behosh/i, /collapsed/i],
    action: "Call 108 now. Check breathing; if not breathing, start CPR if trained.",
    specialty: "Emergency",
  },
  {
    id: "self_harm",
    urgency: "emergency",
    flag: "Risk of self-harm",
    patterns: [/(kill|hurt|harm) (myself|me)/i, /suicid/i, /end (my|it all) life|want to die/i, /khudkushi|marna chahta|marna chahti/i],
    action: "Please call Tele-MANAS 14416 (24x7, free) or 112 right now. You are not alone — stay with someone you trust.",
    specialty: "Psychiatry",
  },
  {
    id: "bleeding",
    urgency: "emergency",
    flag: "Severe bleeding",
    patterns: [/(heavy|severe|won'?t stop|not stopping) bleed/i, /vomit(ing)? blood|blood in vomit/i, /coughing (up )?blood/i, /khoon (ki ulti|aa raha)/i],
    action: "Call 108. Apply firm pressure to any wound and keep the person lying down.",
    specialty: "Emergency",
  },
  {
    id: "seizure",
    urgency: "emergency",
    flag: "Seizure",
    patterns: [/seizure|convulsion|\bfits\b|\b(having|had|has) a fit\b|\bmirgi\b/i],
    action: "Call 108. Turn the person on their side, do not put anything in their mouth, time the seizure.",
    specialty: "Neurology / Emergency",
  },
  {
    id: "poison",
    urgency: "emergency",
    flag: "Poisoning or overdose",
    patterns: [/overdose/i, /(swallowed|drank|ate) (poison|bleach|pesticide|keet?nashak)/i, /too many (pills|tablets)/i],
    action: "Call 108 or the poison helpline 1800-116-117 now. Do not induce vomiting.",
    specialty: "Toxicology / Emergency",
  },
  {
    id: "anaphylaxis",
    urgency: "emergency",
    flag: "Severe allergic reaction",
    patterns: [/(throat|tongue|lips?) (is |are )?(swelling|swollen|closing)/i, /anaphyla/i],
    action: "Call 108. Use an epinephrine auto-injector if prescribed.",
    specialty: "Emergency",
  },
  {
    id: "glucose_extreme",
    urgency: "urgent",
    flag: "Very abnormal blood sugar",
    patterns: [/sugar (is |of )?(4\d\d|5\d\d|[6-9]\d\d)\b/i, /sugar (is |of )?([2-5]\d)\b/i, /hypo(glycemi)?a/i],
    action: "Re-check sugar now. If below 70 take 15 g fast sugar; if above 400 or confused/vomiting, go to a hospital today.",
    specialty: "Endocrinology",
  },
  {
    id: "high_fever",
    urgency: "urgent",
    flag: "High or persistent fever",
    patterns: [/fever.{0,20}(10[3-6]|3[9]\.\d|40)/i, /fever (for|since) ([3-9]|several|many) days/i],
    action: "See a doctor within 24 hours; keep hydrated and track temperature.",
    specialty: "General Medicine",
  },
  {
    id: "pregnancy_bleeding",
    urgency: "emergency",
    flag: "Bleeding in pregnancy",
    patterns: [/pregnan.{0,40}bleed/i, /bleed.{0,40}pregnan/i],
    action: "Go to the nearest emergency department or call 108 now.",
    specialty: "Obstetrics",
  },
];

const RANK: Record<TriageData["urgency"], number> = { self_care: 0, routine: 1, urgent: 2, emergency: 3 };

const NEGATION = /\b(no|not|never|without|don'?t|doesn'?t|didn'?t|isn'?t|wasn'?t|haven'?t|hasn'?t|nahi|nahin)\b/i;
const SUBJECT =
  /\b(i|i'm|im|i've|me|my|mujhe|mujh|mera|meri|mere|main|he|she|he's|she's|his|her|him|papa|mummy|mom|dad|father|mother|wife|husband|son|daughter|baby|grandma|grandpa|dadi|nani|someone|somebody)\b/i;
const GENERAL_QUESTION = /^\s*(what|how|why|which|when|where|tell me|explain|is|are|does|do|should|could|can)\b/i;

/**
 * Whether a red-flag match describes a current emergency clearly enough to act on
 * without asking first: someone is the subject, nothing is negated, and it isn't a
 * general question ("what are the signs of a stroke?", "I have no chest pain").
 * Used only where a match triggers an automatic write (voice-call SOS); everywhere
 * else the match just surfaces advice.
 */
export function isClearCurrentEmergency(text: string): boolean {
  return SUBJECT.test(text) && !NEGATION.test(text) && !GENERAL_QUESTION.test(text);
}

export function ruleTriage(text: string): TriageData | null {
  const hits = RULES.filter((r) => r.patterns.some((p) => p.test(text)));
  if (!hits.length) return null;
  hits.sort((a, b) => RANK[b.urgency] - RANK[a.urgency]);
  const top = hits[0]!;
  return {
    urgency: top.urgency,
    rationale: `Safety rule matched: ${hits.map((h) => h.flag.toLowerCase()).join(", ")}.`,
    redFlags: hits.map((h) => h.flag),
    recommendedAction: top.action,
    specialty: top.specialty ?? null,
    confidence: 0.95,
    guardrail: hits.map((h) => h.id).join(","),
  };
}

/** Keyword fallback classifier when no LLM is available. */
function heuristicTriage(text: string): TriageData {
  const t = text.toLowerCase();
  const routineHints = /(pain|fever|cough|vomit|swelling|rash|dizz|headache|infection|bp|sugar|diabetes|refill|report|test)/;
  const selfCare = /(cold|sneez|mild|tired|sleep|diet|exercise|water|stress)/;
  if (routineHints.test(t)) {
    return {
      urgency: "routine",
      rationale: "Symptom keywords found; no red-flag pattern matched.",
      redFlags: [],
      recommendedAction: "Book a consultation in the next few days, or sooner if it gets worse.",
      specialty: "General Medicine",
      confidence: 0.5,
      guardrail: null,
    };
  }
  if (selfCare.test(t)) {
    return {
      urgency: "self_care",
      rationale: "Looks like a general wellbeing question.",
      redFlags: [],
      recommendedAction: "Self-care is likely enough; ask a doctor if it persists.",
      specialty: null,
      confidence: 0.45,
      guardrail: null,
    };
  }
  return {
    urgency: "routine",
    rationale: "No red flags detected by safety rules.",
    redFlags: [],
    recommendedAction: "A routine consultation is appropriate if you are concerned.",
    specialty: null,
    confidence: 0.4,
    guardrail: null,
  };
}

/**
 * Full triage: deterministic guardrail first, then the LLM; the more urgent
 * of the two always wins (the model can raise urgency, never lower it below
 * what a safety rule decided).
 */
export async function triage(trace: Trace, text: string, patientContext: string, useGuardrails = true): Promise<TriageData> {
  const rule = useGuardrails ? ruleTriage(text) : null;
  if (rule) trace.note("guardrail", "Deterministic safety rules", "ok", `${rule.urgency}: ${rule.guardrail}`);
  else trace.note("guardrail", "Deterministic safety rules", "ok", "no red flags");

  if (rule?.urgency === "emergency") {
    // Don't wait on a model for an emergency.
    return rule;
  }

  let llm: TriageData | null = null;
  try {
    const { data } = await trace.step("triage", "Clinical triage (LLM)", () =>
      chatJson<Partial<TriageData>>(
        trace,
        [
          {
            role: "system",
            content:
              "You are a cautious clinical triage assistant for India. Classify the patient's message. Respond as JSON: " +
              '{"urgency":"emergency|urgent|routine|self_care","rationale":string,"redFlags":string[],"recommendedAction":string,"specialty":string|null,"confidence":number 0-1}. ' +
              "Emergency = needs ambulance now (India: 108). Urgent = see a doctor within 24h. Be conservative; never diagnose.",
          },
          { role: "user", content: `Patient context:\n${patientContext}\n\nMessage:\n${text}` },
        ],
        { purpose: "triage", fast: true, maxTokens: 400 },
      ),
    );
    const urgency = (["emergency", "urgent", "routine", "self_care"] as const).includes(data.urgency as TriageData["urgency"])
      ? (data.urgency as TriageData["urgency"])
      : "routine";
    llm = {
      urgency,
      rationale: String(data.rationale ?? ""),
      redFlags: Array.isArray(data.redFlags) ? data.redFlags.map(String) : [],
      recommendedAction: String(data.recommendedAction ?? ""),
      specialty: data.specialty ? String(data.specialty) : null,
      confidence: typeof data.confidence === "number" ? data.confidence : 0.6,
      guardrail: null,
    };
  } catch {
    trace.note("triage", "Clinical triage (LLM)", "skipped", "LLM unavailable — rules-based triage");
  }

  const base = llm ?? heuristicTriage(text);
  if (rule && RANK[rule.urgency] >= RANK[base.urgency]) {
    return { ...rule, rationale: `${rule.rationale} ${base.rationale}`.trim() };
  }
  return base;
}
