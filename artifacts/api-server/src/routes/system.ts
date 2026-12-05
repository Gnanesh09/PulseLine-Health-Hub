import { Router, type IRouter } from "express";
import { serviceStatus } from "../config/env";
import { ReverseGeocodeQueryParams, SearchPlacesQueryParams } from "@workspace/api-zod";
import { HttpError, notFound } from "../lib/http";
import { checkClientBudget, reverseGeocode, searchPlaces } from "../services/geocode";
import { validLatLng } from "../services/geo";
import { getMode } from "../services/settings";
import { getUiConfig, SURFACES, type Surface } from "../services/uiConfig";

const router: IRouter = Router();

router.get("/system/status", async (_req, res): Promise<void> => {
  res.json({ mode: await getMode(), version: process.env.npm_package_version ?? "0.1.0", services: serviceStatus() });
});

/** Public: the apps fetch their layout before sign-in. */
router.get("/ui/config/:surface", async (req, res): Promise<void> => {
  const surface = String(req.params.surface) as Surface;
  if (!SURFACES.includes(surface)) throw new HttpError(400, "Unknown surface");
  res.json(await getUiConfig(surface));
});

/**
 * Address search for the map pickers. Public because organization sign-up
 * happens before there is an account; every client IP has its own budget.
 */
router.get("/geo/search", async (req, res): Promise<void> => {
  const q = SearchPlacesQueryParams.safeParse(req.query);
  if (!q.success) throw new HttpError(400, "Type at least 3 letters to search");
  checkClientBudget(req.ip ?? "unknown");
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.json(await searchPlaces(q.data.q));
});

router.get("/geo/reverse", async (req, res): Promise<void> => {
  const q = ReverseGeocodeQueryParams.safeParse(req.query);
  const point = q.success ? validLatLng(q.data.latitude, q.data.longitude) : null;
  if (!point) throw new HttpError(400, "That location doesn't look right");
  checkClientBudget(req.ip ?? "unknown");
  const place = await reverseGeocode(point.lat, point.lng);
  if (!place) throw notFound("No address found at this spot");
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.json(place);
});

export default router;
