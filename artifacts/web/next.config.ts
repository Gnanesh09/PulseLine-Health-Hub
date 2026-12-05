import path from "node:path";
import type { NextConfig } from "next";

/**
 * PulseLine web (Next.js App Router).
 *
 * API calls always go to the relative path `/api/*`.
 *  - On Replit, a path-based proxy routes `/api` to the Express API server.
 *  - In Docker / local dev, set API_INTERNAL_URL (e.g. http://api:8080) and
 *    Next.js rewrites `/api/*` to the API server for you.
 */
const apiInternalUrl = process.env.API_INTERNAL_URL;
const workspaceRoot = path.resolve(__dirname, "..", "..");

const devOrigins = [
  "127.0.0.1",
  "localhost",
  process.env.REPLIT_DEV_DOMAIN,
  ...(process.env.REPLIT_DOMAINS?.split(",") ?? []),
].filter((v): v is string => Boolean(v));

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: workspaceRoot,
  turbopack: {
    root: workspaceRoot,
    // The shared API client lives in lib/ and pnpm can link it to a different
    // react-query copy than this app (the mobile app pins another React).
    // Two copies means two QueryClient contexts, so force this app's copy.
    resolveAlias: { "@tanstack/react-query": "./node_modules/@tanstack/react-query" },
  },
  allowedDevOrigins: devOrigins.length ? devOrigins : undefined,
  images: { unoptimized: true },
  transpilePackages: ["@workspace/api-client-react"],
  async rewrites() {
    if (!apiInternalUrl) return [];
    return [
      {
        source: "/api/:path*",
        destination: `${apiInternalUrl.replace(/\/$/, "")}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
