import { extractText, getDocumentProxy } from "unpdf";
import type { Finding } from "@workspace/db";
import { chat, chatJson } from "../groq";
import type { Trace } from "../tracer";

/**
 * Record analysis pipeline (runs as an async agent task):
 *   1. OCR  — PDFs: embedded text layer; images: Groq vision model (Llama 4 Scout)
 *   2. Extract — structured JSON: type, date, issuer, summary, findings with
 *      normal/high/low flags, medications, tags
 */
export type RecordAnalysis = {
  extractedText: string;
  title: string | null;
  recordType: string | null;
  recordDate: string | null;
  issuer: string | null;
  summary: string;
  findings: Finding[];
  medications: { name: string; dosage?: string; frequency?: string; times?: string[] }[];
  tags: string[];
};

const MAX_IMAGE_BYTES = 3_500_000; // Groq accepts base64 images up to ~4 MB

export async function ocr(trace: Trace, data: Buffer, mimeType: string): Promise<string> {
  if (mimeType === "application/pdf") {
    return trace.step("ocr", "Read PDF text", async () => {
      const pdf = await getDocumentProxy(new Uint8Array(data));
      const { text } = await extractText(pdf, { mergePages: true });
      const clean = (Array.isArray(text) ? text.join("\n") : text).trim();
      if (clean.length < 30) {
        throw new Error("This PDF looks scanned (no text layer). Upload a photo of the pages instead.");
      }
      return clean.slice(0, 30_000);
    });
  }
  if (mimeType.startsWith("image/")) {
    if (data.length > MAX_IMAGE_BYTES) throw new Error("Image is larger than 3.5 MB — please upload a smaller photo.");
    return trace.step("ocr", "Vision OCR", async () => {
      const { content } = await chat(
        trace,
        [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: "Transcribe ALL text in this medical document exactly (lab values, units, reference ranges, medicine names, dosages, dates, doctor/hospital names). Keep table rows on separate lines. Output only the transcription.",
              },
              { type: "image_url", image_url: { url: `data:${mimeType};base64,${data.toString("base64")}` } },
            ],
          },
        ],
        { purpose: "ocr", vision: true, maxTokens: 2500, temperature: 0 },
      );
      return content;
    });
  }
  throw new Error(`Unsupported file type ${mimeType}`);
}

export async function extract(trace: Trace, text: string, hintTitle: string): Promise<RecordAnalysis> {
  const { data } = await trace.step("extract", "Extract findings", () =>
    chatJson<Partial<RecordAnalysis> & { summary?: string }>(
      trace,
      [
        {
          role: "system",
          content:
            "You extract structured data from Indian medical documents. JSON only: " +
            '{"title":string (short, e.g. "HbA1c & Lipid Profile"),"recordType":"prescription|lab_report|imaging|discharge_summary|insurance|other","recordDate":"YYYY-MM-DD"|null,"issuer":string|null,' +
            '"summary":string (2-3 plain-language sentences for the patient, mention anything abnormal),' +
            '"findings":[{"label":string,"value":string,"unit":string|null,"flag":"normal|high|low|critical"|null,"referenceRange":string|null}],' +
            '"medications":[{"name":string,"dosage":string,"frequency":string,"times":["HH:mm"]}],"tags":string[] (<=5 lowercase)}. ' +
            "Only include facts present in the text.",
        },
        { role: "user", content: `File title: ${hintTitle}\n\n${text.slice(0, 14_000)}` },
      ],
      { purpose: "extract", maxTokens: 1800, temperature: 0 },
    ),
  );
  const findings = Array.isArray(data.findings)
    ? data.findings
        .filter((f) => f && f.label && f.value !== undefined)
        .slice(0, 40)
        .map((f) => ({
          label: String(f.label),
          value: String(f.value),
          unit: f.unit ? String(f.unit) : null,
          flag: f.flag ? String(f.flag) : null,
          referenceRange: f.referenceRange ? String(f.referenceRange) : null,
        }))
    : [];
  const meds = Array.isArray(data.medications)
    ? data.medications
        .filter((m) => m && m.name)
        .slice(0, 15)
        .map((m) => ({
          name: String(m.name),
          dosage: m.dosage ? String(m.dosage) : undefined,
          frequency: m.frequency ? String(m.frequency) : undefined,
          times: Array.isArray(m.times) ? m.times.map(String).filter((t) => /^\d{1,2}:\d{2}$/.test(t)) : [],
        }))
    : [];
  const validTypes = ["prescription", "lab_report", "imaging", "discharge_summary", "insurance", "other"];
  return {
    extractedText: text,
    title: data.title ? String(data.title) : null,
    recordType: data.recordType && validTypes.includes(String(data.recordType)) ? String(data.recordType) : null,
    recordDate: data.recordDate && /^\d{4}-\d{2}-\d{2}$/.test(String(data.recordDate)) ? String(data.recordDate) : null,
    issuer: data.issuer ? String(data.issuer) : null,
    summary: String(data.summary ?? ""),
    findings,
    medications: meds,
    tags: Array.isArray(data.tags) ? data.tags.map(String).slice(0, 5) : [],
  };
}
