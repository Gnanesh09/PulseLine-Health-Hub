import { Router, type IRouter } from "express";
import healthRouter from "./health";
import systemRouter from "./system";
import authRouter from "./auth";
import recordsRouter from "./records";
import patientRouter from "./patient";
import aiRouter from "./ai";
import orgRouter, { directoryRouter } from "./org";
import adminRouter from "./admin";
import mcpRouter from "./mcp";
import emergencyRouter from "./emergency";
import callEngineRouter from "./callEngine";
import callsRouter from "./calls";

const router: IRouter = Router();

router.use(healthRouter);
router.use(systemRouter);
router.use(authRouter);
router.use(directoryRouter);
// Records first: its file route allows doctors/family, unlike the rest of /patient.
router.use(recordsRouter);
router.use(patientRouter);
// Public page the phone app runs live calls in (auth happens on the call socket).
router.use(callEngineRouter);
router.use(callsRouter);
router.use(aiRouter);
router.use(orgRouter);
router.use(emergencyRouter);
router.use(adminRouter);
router.use(mcpRouter);

export default router;
