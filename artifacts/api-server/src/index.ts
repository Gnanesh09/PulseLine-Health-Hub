import app from "./app";
import { env } from "./config/env";
import { logger } from "./lib/logger";
import { seedIfEmpty } from "./seed";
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
  registerTaskHandlers();
  await startWorker();

  if (env.sessionSecretIsDefault) logger.warn("SESSION_SECRET not set — using a development default");

  app.listen(port, (err) => {
    if (err) {
      logger.error({ err }, "Error listening on port");
      process.exit(1);
    }
    logger.info({ port }, "Server listening");
  });
}

main().catch((err) => {
  logger.error({ err }, "Failed to start");
  process.exit(1);
});
