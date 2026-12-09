/**
 * GET /v1/health — read-only probes against the central services.
 * No CREATE/DROP/write is performed; no secret is emitted (only booleans).
 */
import { HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { Hono } from "hono";
import { checkCentralDb } from "../lib/db";

export const healthRoutes = new Hono();

async function checkStorage(): Promise<{ ok: boolean; bucket: string; reason?: string }> {
  const bucket = process.env.S3_BUCKET?.trim() || "nathara-helpdesk";
  const endpoint = process.env.S3_ENDPOINT?.trim();
  const accessKey = process.env.S3_ACCESS_KEY_ID?.trim();
  const secretKey = process.env.S3_SECRET_ACCESS_KEY?.trim();
  if (!endpoint || !accessKey || !secretKey) {
    return { ok: false, bucket, reason: "not-configured" };
  }
  try {
    const s3 = new S3Client({
      endpoint,
      region: process.env.S3_REGION?.trim() || "auto",
      forcePathStyle: true,
      credentials: { accessKeyId: accessKey, secretAccessKey: secretKey },
    });
    await s3.send(new HeadBucketCommand({ Bucket: bucket }));
    return { ok: true, bucket };
  } catch {
    return { ok: false, bucket, reason: "head-bucket-failed" };
  }
}

healthRoutes.get("/health", async (c) => {
  const [db, storage] = await Promise.all([checkCentralDb(), checkStorage()]);
  return c.json({
    ok: db.ok && storage.ok,
    db,
    redis: { central: Boolean(process.env.REDIS_URL?.trim()) },
    storage,
    worker: { external: true },
  });
});
