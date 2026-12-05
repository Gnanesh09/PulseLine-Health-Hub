import { Router, type IRouter } from "express";
import { CreatePhoneCallBody } from "@workspace/api-zod";
import { HttpError, idParam, parseBody } from "../lib/http";
import { logger } from "../lib/logger";
import { currentUser, requireArea } from "../middlewares/session";
import { fetchRecording } from "../services/bolna/client";
import { slotForSecret } from "../services/bolna/agent";
import {
  callSetup,
  cancelCall,
  FINAL_STATUSES,
  getCall,
  listCalls,
  onWebhook,
  placeCall,
  refreshCall,
  runCallTool,
  toPhoneCall,
} from "../services/bolna/calls";

/**
 * Real phone calls (Bolna). Patients call themselves now or schedule a
 * check-in; Bolna's agent calls PulseLine back for tools and status.
 */
const router: IRouter = Router();

router.use("/calls", requireArea("patient"));

router.get("/calls/setup", async (req, res): Promise<void> => {
  res.json(await callSetup(currentUser(req).id));
});

router.get("/calls", async (req, res): Promise<void> => {
  res.json((await listCalls(currentUser(req).id)).map(toPhoneCall));
});

router.post("/calls", async (req, res): Promise<void> => {
  const user = currentUser(req);
  const body = parseBody(CreatePhoneCallBody, req);
  let scheduledAt: Date | null = null;
  if (body.scheduledAt) {
    scheduledAt = new Date(body.scheduledAt);
    if (Number.isNaN(scheduledAt.getTime())) throw new HttpError(400, "Invalid time");
  }
  const call = await placeCall({ patientId: user.id, requestedBy: user.id, purpose: body.purpose, scheduledAt, language: body.language });
  res.status(201).json(toPhoneCall(call));
});

router.get("/calls/:id", async (req, res): Promise<void> => {
  let call = await getCall(currentUser(req).id, idParam(req));
  // An open call shown on screen: read the latest state right away instead of waiting for the sweep.
  if (!FINAL_STATUSES.includes(call.status) && Date.now() - call.updatedAt.getTime() > 3_000) {
    call = await refreshCall(call).catch(() => call);
  }
  res.json(toPhoneCall(call));
});

router.post("/calls/:id/cancel", async (req, res): Promise<void> => {
  res.json(toPhoneCall(await cancelCall(currentUser(req).id, idParam(req))));
});

/** Streams the call recording (Bolna links need the account key, so the browser cannot fetch them directly). */
router.get("/calls/:id/recording", async (req, res): Promise<void> => {
  const call = await getCall(currentUser(req).id, idParam(req));
  if (!call.recordingUrl) throw new HttpError(404, "No recording for this call");
  const upstream = await fetchRecording(call.keySlot, call.recordingUrl);
  if (!upstream.ok || !upstream.body) throw new HttpError(502, "The recording is not available right now");
  const type = upstream.headers.get("content-type") ?? "audio/mpeg";
  res.setHeader("Content-Type", type.startsWith("audio/") || type.startsWith("video/") ? type : "audio/mpeg");
  const len = upstream.headers.get("content-length");
  if (len) res.setHeader("Content-Length", len);
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.send(Buffer.from(await upstream.arrayBuffer()));
});

// ---------- called by Bolna (public; authenticated by the per-account agent secret) ----------

router.post("/bolna/tools/:name", async (req, res): Promise<void> => {
  const auth = req.header("authorization") ?? "";
  const secret = auth.replace(/^Bearer\s+/i, "").trim();
  const slot = await slotForSecret(secret);
  if (!slot) throw new HttpError(401, "Unauthorized");
  const body = { ...(req.query as Record<string, unknown>), ...((req.body as Record<string, unknown>) ?? {}) };
  try {
    const result = await runCallTool(slot, String(req.params.name), body);
    res.json({ result });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    logger.warn({ tool: req.params.name, err: String(err) }, "Bolna tool failed");
    res.json({ result: "That did not work right now. Tell the patient they can do it in the PulseLine app." });
  }
});

router.post("/bolna/webhook/:slot/:secret", async (req, res): Promise<void> => {
  const slot = await slotForSecret(String(req.params.secret));
  if (!slot || slot !== Number(req.params.slot)) throw new HttpError(401, "Unauthorized");
  const b = (req.body ?? {}) as Record<string, unknown>;
  const executionId = String(b.id ?? b.execution_id ?? "");
  res.json({ ok: true });
  if (executionId) onWebhook(slot, executionId).catch((err) => logger.warn({ err: String(err) }, "Bolna webhook refresh failed"));
});

export default router;
