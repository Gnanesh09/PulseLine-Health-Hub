import { Router, type IRouter } from "express";
import { serviceStatus } from "../config/env";
import { HttpError } from "../lib/http";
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

export default router;
