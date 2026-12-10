/**
 * Attachment download — the R2-backed successor of `/api/attachments/[id]`.
 * Guard: SSO agent with `admin/HELPDESK` and a tenant match (default-deny).
 * The object body is streamed from R2; no secret is echoed to the client.
 */
import { Hono } from "hono";
import { and, db, eq, attachments } from "@openhelpdesk/db";
import { requireSso, type AuthEnv } from "../middlewares/auth";
import { errorResponse } from "../lib/errors";
import { runWithWebContext } from "../webshim/context";

export const attachmentRoutes = new Hono<AuthEnv>();

attachmentRoutes.get("/attachments/:id", requireSso, async (c) => {
  const id = c.req.param("id") ?? "";
  const headers = new Headers(c.req.raw.headers);
  headers.set("x-tenant-slug", c.get("tenantSlug"));
  try {
    return await runWithWebContext(
      { headers, tenantSlug: c.get("tenantSlug"), revalidated: [] },
      async () => {
        const { requireAgent } = await import("@/lib/session");
        const { tenant } = await requireAgent();
        const [row] = await db
          .select()
          .from(attachments)
          .where(and(eq(attachments.id, id), eq(attachments.tenantId, tenant.id)))
          .limit(1);
        if (!row) return errorResponse(c, 404, "not_found", "Lampiran tidak ditemukan.");
        const { getAttachmentBody } = await import("@/lib/storage");
        const body = await getAttachmentBody(row.storageKey);
        if (!body) return errorResponse(c, 404, "not_found", "Lampiran tidak ditemukan.");
        return new Response(body.transformToWebStream() as ReadableStream, {
          headers: {
            "content-type": row.contentType,
            "content-disposition": `attachment; filename="${encodeURIComponent(row.filename)}"`,
            "content-length": String(row.sizeBytes),
            "cache-control": "private, no-store",
          },
        });
      },
    );
  } catch {
    return errorResponse(c, 404, "not_found", "Lampiran tidak tersedia.");
  }
});
