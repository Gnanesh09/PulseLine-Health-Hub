import app from "./app";
import { backfillVectorIndex } from "./ai/rag";
import { env } from "./config/env";
import { logger } from "./lib/logger";
import { ensureHospitalNetwork, seedIfEmpty } from "./seed";
import { startEmergencySweeper } from "./services/emergency";
import { startCallSweeper } from "./services/bolna/calls";
import { attachRealtime } from "./services/realtime";
import { attachVoiceCalls } from "./ai/voiceAgent";
import { registerTaskHandlers } from "./worker/handlers";
import { startWorker } from "./worker/queue";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error("PORT environment variable is required but was not provided.");
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

async function main() {
  await seedIfEmpty();
  await ensureHospitalNetwork();
  registerTaskHandlers();
  await startWorker();
  startEmergencySweeper();
  startCallSweeper();

  if (env.sessionSecretIsDefault) logger.warn("SESSION_SECRET not set — using a development default");

  const server = app.listen(port, (err) => {
    if (err) {
      logger.error({ err }, "Error listening on port");
      process.exit(1);
    }
    logger.info({ port }, "Server listening");
    // Fire-and-forget: Pinecone index creation can take a while on first run.
    backfillVectorIndex().catch((err) => logger.warn({ err: String(err) }, "Pinecone backfill failed"));
  });
  attachRealtime(server);
  attachVoiceCalls(server);
}

main().catch((err) => {
  logger.error({ err }, "Failed to start");
  process.exit(1);
});
