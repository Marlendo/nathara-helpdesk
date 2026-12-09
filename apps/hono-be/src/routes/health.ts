import { Hono } from "hono";
import { checkCentralDb } from "../lib/db";

/** GET /v1/health — read-only; TIDAK menulis DB/Redis/R2. */
export const healthRoutes = new Hono();

healthRoutes.get("/health", async (c) => {
  const db = await checkCentralDb();
  return c.json({
    ok: db.ok,
    db,
    redis: { central: Boolean(process.env.REDIS_URL) },
    storage: { central: Boolean(process.env.S3_ENDPOINT), bucket: process.env.S3_BUCKET ?? "" },
    worker: { external: true },
  });
});
