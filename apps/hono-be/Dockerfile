# syntax=docker/dockerfile:1
# Nathara HelpDesk — BE Hono 5 di runtime Bun (bun-first, TANPA pnpm/npm/npx).
# Pola image mengikuti docker/Dockerfile repo (oven/bun:1.4.4-alpine, frozen lock).
# Build context: repository root. TANPA db/redis/storage per-app — reuse sentral.
FROM oven/bun:1.4.4-alpine AS build
WORKDIR /repo
COPY . .
RUN bun install --frozen-lockfile

FROM build AS be
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /repo
EXPOSE 3000
# Healthcheck read-only: GET /v1/health (SELECT current_database/current_user + HeadBucket).
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=5 \
  CMD bun -e "fetch('http://127.0.0.1:3000/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["bun", "apps/hono-be/src/index.ts"]
