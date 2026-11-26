# syntax=docker/dockerfile:1
# Nathara HelpDesk — images produksi via bun (bun-first, TANPA pnpm/npm/npx):
#   web     : standalone Next.js (slim image, server traced over the monorepo)
#   worker  : BullMQ jobs (bun over the sources, as in development)
#   migrate : one-shot — Drizzle migrations + RLS SAJA (TANPA seed demo;
#             SEED_DEMO=false eksplisit di compose).
# Build context: the repository root.

FROM oven/bun:1.4.4-alpine AS build
WORKDIR /repo
COPY . .
RUN bun install --frozen-lockfile
RUN NEXT_OUTPUT=standalone bun --filter @openhelpdesk/web build

# ---------- web: standalone server ----------
FROM oven/bun:1.4.4-alpine AS web
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
# `public/` is NOT part of the standalone output — Next expects the image to
# carry it (fonts woff2 + favicon).
COPY --from=build /repo/apps/web/public ./apps/web/public
EXPOSE 3000
CMD ["bun", "apps/web/server.js"]

# ---------- worker: BullMQ over the sources ----------
FROM build AS worker
ENV NODE_ENV=production
CMD ["bun", "--filter", "@openhelpdesk/worker", "start"]

# ---------- migrate: migrations + RLS (TANPA seed) ----------
FROM build AS migrate
# SEED_DEMO=false wajib: tanpa data demo di PROD-EFEKTIF. DROP SCHEMA auth
# HANYA via migrasi DevOps setelah pg_dump (keputusan PM §12).
CMD ["sh", "-c", "bun --filter @openhelpdesk/db db:migrate && bun --filter @openhelpdesk/db db:rls"]
