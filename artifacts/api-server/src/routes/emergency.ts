import { Router, type IRouter, type Response } from "express";
import multer from "multer";
import { DecideOrgAppointmentBody, DeclineEmergencyOfferBody, RequestAppointmentBody, UpdateMyLocationBody } from "@workspace/api-zod";
import { HttpError, idParam, parseBody, queryString } from "../lib/http";
import { currentUser, requireArea } from "../middlewares/session";
import {
  availableSlots,
  cancelAppointment,
  decideAppointment,
  listOrgAppointments,
  listPatientAppointments,
  requestAppointment,
} from "../services/appointments";
import {
  acceptOffer,
  cancelEmergency,
  declineOffer,
  emergencyAudioFor,
  escalateEmergency,
  getPatientEmergency,
  listOrgOffers,
  listPatientEmergencies,
  patientEmergencyDto,
  raiseSos,
  resolveEmergency,
  toHospitalCard,
} from "../services/emergency";
import { locatePatient, nearbyOrganizations, validLatLng } from "../services/geo";

/**
 * Emergency SOS, nearby hospitals and appointments.
 * Mounted after the patient and org routers, which already guard /patient and /org;
 * the guards are repeated here so this router is safe on its own.
 */
const router: IRouter = Router();
router.use("/patient", requireArea("patient"));
router.use("/org", requireArea("org"));

const audioUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 12 * 1024 * 1024, files: 1 } });

/**
 * Voice notes are replayed to hospital staff on the app's own origin, so the
 * declared MIME type is never trusted: the format is detected from the file's
 * magic bytes and anything that is not a known audio container is rejected.
 */
const AUDIO_TYPES = new Set(["audio/webm", "audio/ogg", "audio/mp4", "audio/wav", "audio/mpeg"]);
function detectAudioMime(b: Buffer): string | null {
  if (b.length < 12) return null;
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "audio/webm";
  if (b.toString("latin1", 0, 4) === "OggS") return "audio/ogg";
  if (b.toString("latin1", 4, 8) === "ftyp") return "audio/mp4";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WAVE") return "audio/wav";
  if (b.toString("latin1", 0, 3) === "ID3" || (b[0] === 0xff && (b[1]! & 0xe0) === 0xe0)) return "audio/mpeg";
  return null;
}

function sendAudio(res: Response, a: { data: Buffer; mime: string }) {
  const mime = AUDIO_TYPES.has(a.mime) ? a.mime : detectAudioMime(a.data);
  if (!mime) throw new HttpError(415, "This recording is not a supported audio file");
  res.setHeader("Content-Type", mime);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  res.setHeader("Content-Disposition", "inline");
  res.setHeader("Cache-Control", "private, no-store");
  res.send(a.data);
}

// ---------------------------------------------------------------- patient

router.post("/patient/location", async (req, res): Promise<void> => {
  const me = currentUser(req);
  const body = parseBody(UpdateMyLocationBody, req);
  const gps = validLatLng(body.latitude, body.longitude);
  if (!gps) throw new HttpError(400, "That location doesn't look right");
  await locatePatient(me.id, gps);
  res.json({ ok: true });
});

router.get("/patient/hospitals/nearby", async (req, res): Promise<void> => {
  const me = currentUser(req);
  const gps = validLatLng(queryString(req, "latitude"), queryString(req, "longitude"));
  const type = queryString(req, "type");
  const from = await locatePatient(me.id, gps);
  const list = await nearbyOrganizations(from, { types: type ? [type] : undefined, limit: 20 });
  res.json({
    locationSource: from?.source ?? "none",
    origin: from ? { latitude: from.lat, longitude: from.lng } : null,
    hospitals: list.map((n) => toHospitalCard(n.org, n.distanceKm)),
  });
});

router.get("/patient/hospitals/:id/slots", async (req, res): Promise<void> => {
  res.json(await availableSlots(idParam(req)));
});

router.get("/patient/appointments", async (req, res): Promise<void> => {
  res.json(await listPatientAppointments(currentUser(req).id));
});

router.post("/patient/appointments", async (req, res): Promise<void> => {
  const me = currentUser(req);
  const body = parseBody(RequestAppointmentBody, req);
  res.status(201).json(await requestAppointment(me.id, body.organizationId, body.startsAt, body.reason ?? null));
});

router.post("/patient/appointments/:id/cancel", async (req, res): Promise<void> => {
  res.json(await cancelAppointment(currentUser(req).id, idParam(req)));
});

router.post("/patient/sos", audioUpload.single("audio"), async (req, res): Promise<void> => {
  const me = currentUser(req);
  const body = (req.body ?? {}) as { text?: string; latitude?: string; longitude?: string };
  let audio: { data: Buffer; mime: string } | null = null;
  if (req.file && req.file.size > 0) {
    const mime = detectAudioMime(req.file.buffer);
    if (!mime) throw new HttpError(415, "The recording must be an audio file (webm, ogg, mp4, wav or mp3)");
    audio = { data: req.file.buffer, mime };
  }
  const out = await raiseSos({
    patientId: me.id,
    audio,
    text: typeof body.text === "string" ? body.text.slice(0, 1000) : null,
    gps: validLatLng(body.latitude, body.longitude),
  });
  res.status(201).json(out);
});

router.get("/patient/emergencies", async (req, res): Promise<void> => {
  res.json(await listPatientEmergencies(currentUser(req).id));
});

router.get("/patient/emergencies/:id", async (req, res): Promise<void> => {
  res.json(await patientEmergencyDto(await getPatientEmergency(currentUser(req).id, idParam(req))));
});

router.post("/patient/emergencies/:id/cancel", async (req, res): Promise<void> => {
  res.json(await cancelEmergency(currentUser(req).id, idParam(req)));
});

router.post("/patient/emergencies/:id/dispatch", async (req, res): Promise<void> => {
  res.json(await escalateEmergency(currentUser(req).id, idParam(req)));
});

router.get("/patient/emergencies/:id/audio", async (req, res): Promise<void> => {
  sendAudio(res, await emergencyAudioFor(currentUser(req), idParam(req)));
});

// ---------------------------------------------------------------- hospital

router.get("/org/emergencies", async (req, res): Promise<void> => {
  const me = currentUser(req);
  if (!me.organizationId) throw new HttpError(403, "Not part of an organization");
  res.json(await listOrgOffers(me.organizationId, queryString(req, "scope") === "active" ? "active" : "all"));
});

router.post("/org/emergencies/offers/:id/accept", async (req, res): Promise<void> => {
  res.json(await acceptOffer(currentUser(req), idParam(req)));
});

router.post("/org/emergencies/offers/:id/decline", async (req, res): Promise<void> => {
  const body = req.body && Object.keys(req.body).length ? parseBody(DeclineEmergencyOfferBody, req) : {};
  res.json(await declineOffer(currentUser(req), idParam(req), body.reason ?? null));
});

router.post("/org/emergencies/:id/resolve", async (req, res): Promise<void> => {
  await resolveEmergency(currentUser(req), idParam(req));
  res.json({ ok: true });
});

router.get("/org/emergencies/:id/audio", async (req, res): Promise<void> => {
  sendAudio(res, await emergencyAudioFor(currentUser(req), idParam(req)));
});

router.get("/org/appointments", async (req, res): Promise<void> => {
  const me = currentUser(req);
  if (!me.organizationId) throw new HttpError(403, "Not part of an organization");
  res.json(await listOrgAppointments(me.organizationId));
});

router.post("/org/appointments/:id/decision", async (req, res): Promise<void> => {
  const me = currentUser(req);
  if (!me.organizationId) throw new HttpError(403, "Not part of an organization");
  const body = parseBody(DecideOrgAppointmentBody, req);
  res.json(await decideAppointment(me.organizationId, me.id, idParam(req), body.decision, body.note ?? null));
});

export default router;
