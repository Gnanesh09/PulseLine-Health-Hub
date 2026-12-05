# PulseLine — one Dockerfile, two targets (api, web), built from the monorepo root.
#   docker compose up --build        (see docker-compose.yml)

FROM node:24-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && corepack prepare pnpm@10 --activate
WORKDIR /repo

# ---------- install all workspace deps once ----------
FROM base AS deps
COPY . .
RUN pnpm install --frozen-lockfile

# ---------- API (Express + LangGraph agents + background worker) ----------
FROM deps AS api
RUN pnpm --filter @workspace/api-server run build
ENV NODE_ENV=production PORT=8080
EXPOSE 8080
# Create/upgrade the schema, then start. The API seeds demo data on an empty DB.
CMD ["sh", "-c", "pnpm --filter @workspace/db run push-force && node --enable-source-maps artifacts/api-server/dist/index.mjs"]

# ---------- Web build (Next.js standalone) ----------
FROM deps AS web-build
# Next.js bakes rewrites at build time: /api/* is proxied to this URL.
ARG API_INTERNAL_URL=http://api:8080
ENV API_INTERNAL_URL=$API_INTERNAL_URL NODE_ENV=production
# next build type-checks through project references, so the shared libs' .d.ts must exist first.
RUN pnpm run typecheck:libs \
 && pnpm --filter @workspace/web run build \
 && cp -r artifacts/web/.next/static artifacts/web/.next/standalone/artifacts/web/.next/static \
 && cp -r artifacts/web/public artifacts/web/.next/standalone/artifacts/web/public

FROM node:24-slim AS web
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=web-build /repo/artifacts/web/.next/standalone ./
EXPOSE 3000
CMD ["node", "artifacts/web/server.js"]
