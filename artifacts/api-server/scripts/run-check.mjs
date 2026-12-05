// Bundles a TypeScript check script with esbuild and runs it. Usage: node scripts/run-check.mjs <file.ts>
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const entry = path.resolve(process.cwd(), process.argv[2]);
const outfile = path.join(dir, "..", "dist", "checks", path.basename(entry).replace(/\.ts$/, ".mjs"));
await build({
  entryPoints: [entry],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile,
  external: ["pg-native"],
  banner: { js: 'import { createRequire } from "module"; const require = createRequire(import.meta.url);' },
  logLevel: "error",
});
const r = spawnSync(process.execPath, [outfile], { stdio: "inherit", env: { ...process.env, NODE_ENV: "production", LOG_LEVEL: process.env.CHECK_LOG_LEVEL ?? "silent" } });
process.exit(r.status ?? 1);
