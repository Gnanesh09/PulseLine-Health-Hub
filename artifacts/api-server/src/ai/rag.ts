import { Pinecone } from "@pinecone-database/pinecone";
import { db, recordsTable, encountersTable, organizationsTable } from "@workspace/db";
import { and, desc, eq } from "drizzle-orm";
import { env } from "../config/env";
import { logger } from "../lib/logger";

/**
 * Retrieval over a patient's health records.
 *
 * With PINECONE_API_KEY: records are chunked and upserted into a Pinecone
 * index that uses Pinecone's integrated embedding model (llama-text-embed-v2),
 * one namespace per patient — so no separate embedding API key is needed.
 * Without it: a keyword-overlap ranker over Postgres keeps answers grounded.
 */
export type Passage = {
  sourceType: "record" | "visit";
  sourceId: number;
  title: string;
  text: string;
  score: number;
};

let client: Pinecone | null = null;
let indexReady: Promise<void> | null = null;

function pinecone(): Pinecone | null {
  if (!env.pineconeApiKey) return null;
  client ??= new Pinecone({ apiKey: env.pineconeApiKey });
  return client;
}

async function ensureIndex(pc: Pinecone): Promise<void> {
  indexReady ??= (async () => {
    const list = await pc.listIndexes();
    if (list.indexes?.some((i) => i.name === env.pineconeIndex)) return;
    try {
      await pc.createIndexForModel({
        name: env.pineconeIndex,
        cloud: "aws",
        region: "us-east-1",
        embed: { model: "llama-text-embed-v2", fieldMap: { text: "chunk_text" } },
        waitUntilReady: true,
      });
    } catch (err) {
      if (!String(err).toLowerCase().includes("already exists")) throw err;
    }
  })().catch((err) => {
    indexReady = null;
    throw err;
  });
  return indexReady;
}

/**
 * One namespace per patient. Development and production databases reuse the
 * same patient ids, so non-production namespaces get a prefix to keep the two
 * apart when they share one Pinecone index.
 */
export function patientNamespace(patientId: number): string {
  return `${env.nodeEnv === "production" ? "" : "dev-"}patient-${patientId}`;
}

export function chunkText(text: string, size = 900, overlap = 150): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const chunks: string[] = [];
  for (let i = 0; i < clean.length; i += size - overlap) {
    chunks.push(clean.slice(i, i + size));
    if (i + size >= clean.length) break;
  }
  return chunks;
}

/** Push one analysed record into the vector store. Returns true when indexed. */
export async function indexRecord(record: {
  id: number;
  patientId: number;
  title: string;
  recordType: string;
  aiSummary: string | null;
  extractedText: string | null;
}): Promise<boolean> {
  const pc = pinecone();
  if (!pc) return false;
  try {
    await ensureIndex(pc);
    const body = [record.title, record.aiSummary ?? "", record.extractedText ?? ""].join("\n");
    const chunks = chunkText(body).slice(0, 40);
    if (!chunks.length) return false;
    const index = pc.index({ name: env.pineconeIndex, namespace: patientNamespace(record.patientId) });
    await index.upsertRecords({
      records: chunks.map((c, i) => ({
        _id: `rec-${record.id}-${i}`,
        chunk_text: c,
        record_id: record.id,
        title: record.title,
        record_type: record.recordType,
      })),
    });
    return true;
  } catch (err) {
    logger.warn({ err: String(err) }, "Pinecone indexing failed; keyword search will be used");
    return false;
  }
}

/**
 * Index ready records that never reached Pinecone (seeded data, records
 * analysed before a key was added, or past indexing failures). Runs once in
 * the background at startup; harmless when there is nothing to do.
 */
export async function backfillVectorIndex(): Promise<number> {
  if (!pinecone()) return 0;
  const pending = await db
    .select()
    .from(recordsTable)
    .where(and(eq(recordsTable.status, "ready"), eq(recordsTable.vectorIndexed, false)))
    .limit(200);
  let done = 0;
  for (const rec of pending) {
    if (!(await indexRecord(rec))) continue;
    await db.update(recordsTable).set({ vectorIndexed: true }).where(eq(recordsTable.id, rec.id));
    done++;
  }
  if (done) logger.info({ records: done }, "Pinecone backfill complete");
  return done;
}

export async function deleteRecordVectors(patientId: number, recordId: number): Promise<void> {
  const pc = pinecone();
  if (!pc) return;
  try {
    const index = pc.index({ name: env.pineconeIndex, namespace: patientNamespace(patientId) });
    await index.deleteMany({ ids: Array.from({ length: 40 }, (_, i) => `rec-${recordId}-${i}`) });
  } catch (err) {
    logger.warn({ err: String(err) }, "Pinecone delete failed");
  }
}

const STOP = new Set(
  "the a an and or of to in on for with is are was were be my me i you it this that what how when do does did have has had at by from about any can could should would".split(
    " ",
  ),
);

function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .split(/[^a-z0-9.]+/)
    .filter((t) => t.length > 2 && !STOP.has(t));
}

async function keywordSearch(patientId: number, query: string, k: number): Promise<Passage[]> {
  const recs = await db
    .select({
      id: recordsTable.id,
      title: recordsTable.title,
      summary: recordsTable.aiSummary,
      text: recordsTable.extractedText,
      recordType: recordsTable.recordType,
    })
    .from(recordsTable)
    .where(and(eq(recordsTable.patientId, patientId), eq(recordsTable.status, "ready")))
    .orderBy(desc(recordsTable.createdAt))
    .limit(60);
  const visits = await db
    .select({
      id: encountersTable.id,
      diagnosis: encountersTable.diagnosis,
      summary: encountersTable.closingSummary,
      org: organizationsTable.name,
      openedAt: encountersTable.openedAt,
    })
    .from(encountersTable)
    .leftJoin(organizationsTable, eq(organizationsTable.id, encountersTable.organizationId))
    .where(and(eq(encountersTable.patientId, patientId), eq(encountersTable.status, "closed")))
    .limit(20);

  const q = new Set(tokens(query));
  const score = (text: string) => {
    if (!q.size) return 0.1;
    const t = tokens(text);
    let hits = 0;
    for (const w of t) if (q.has(w)) hits++;
    return hits / Math.sqrt(t.length + 5);
  };

  const passages: Passage[] = [
    ...recs.map((r) => {
      const text = [r.summary ?? "", (r.text ?? "").slice(0, 1500)].join("\n");
      return { sourceType: "record" as const, sourceId: r.id, title: r.title, text, score: score(`${r.title} ${r.recordType} ${text}`) };
    }),
    ...visits.map((v) => {
      const text = `${v.diagnosis ?? ""}. ${v.summary ?? ""}`;
      return {
        sourceType: "visit" as const,
        sourceId: v.id,
        title: `Visit at ${v.org ?? "hospital"} (${v.openedAt.toISOString().slice(0, 10)})`,
        text,
        score: score(text),
      };
    }),
  ];
  return passages
    .filter((p) => p.score > 0 || !q.size)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

export async function retrieve(
  patientId: number,
  query: string,
  k = 5,
): Promise<{ passages: Passage[]; backend: "pinecone" | "keyword" }> {
  const pc = pinecone();
  if (pc) {
    try {
      await ensureIndex(pc);
      const index = pc.index({ name: env.pineconeIndex, namespace: patientNamespace(patientId) });
      const res = await index.searchRecords({
        query: { inputs: { text: query }, topK: k },
        fields: ["chunk_text", "record_id", "title"],
      });
      const hits = res.result?.hits ?? [];
      if (hits.length) {
        // Visit summaries live in Postgres only; merge the relevant ones in.
        const visits = (await keywordSearch(patientId, query, k)).filter((p) => p.sourceType === "visit").slice(0, 2);
        return {
          backend: "pinecone",
          passages: [...hits.map((h) => {
            const f = (h.fields ?? {}) as Record<string, unknown>;
            return {
              sourceType: "record" as const,
              sourceId: Number(f.record_id ?? 0),
              title: String(f.title ?? "Record"),
              text: String(f.chunk_text ?? ""),
              score: h._score ?? 0,
            };
          }), ...visits],
        };
      }
    } catch (err) {
      logger.warn({ err: String(err) }, "Pinecone search failed; using keyword search");
    }
  }
  return { backend: "keyword", passages: await keywordSearch(patientId, query, k) };
}
