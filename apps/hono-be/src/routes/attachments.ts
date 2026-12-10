/**
 * Attachment download — the R2-backed successor of `/api/attachments/[id]`.
 * Guard: agen `admin/HELPDESK` ATAU portal P1 + cek kepemilikan tiket
 * (SA-HelpDesk 0013 R4). The object body is streamed from R2; no secret is
 * echoed to the client. Tiket bukan milik → 404 (tidak membocorkan eksistensi).
 */
import { Hono } from "hono";
import { and, db, eq, sql, attachments, contacts, ticketMessages, tickets } from "@openhelpdesk/db";
import { requirePortalOrAgentSession, type AuthEnv } from "../middlewares/auth";
import { errorResponse } from "../lib/errors";
import { runWithWebContext } from "../webshim/context";

export const attachmentRoutes = new Hono<AuthEnv>();

attachmentRoutes.get("/attachments/:id", requirePortalOrAgentSession, async (c) => {
  const id = c.req.param("id") ?? "";
  const headers = new Headers(c.req.raw.headers);
  headers.set("x-tenant-slug", c.get("tenantSlug"));
  try {
    return await runWithWebContext(
      { headers, tenantSlug: c.get("tenantSlug"), revalidated: [] },
      async () => {
        const portal = c.get("authMode") === "portal";
        const tenant = portal
          ? await (await import("@/lib/tenant")).getTenantFromHeaders()
          : (await import("@/lib/session").then((m) => m.requireAgent())).tenant;
        if (!tenant) return errorResponse(c, 404, "not_found", "Lampiran tidak ditemukan.");
        const [row] = await db
          .select()
          .from(attachments)
          .where(and(eq(attachments.id, id), eq(attachments.tenantId, tenant.id)))
          .limit(1);
        if (!row) return errorResponse(c, 404, "not_found", "Lampiran tidak ditemukan.");

        if (portal) {
          // Identitas asli dari sesi (bukan body/query): email → contact.
          const [contact] = await db
            .select({ id: contacts.id })
            .from(contacts)
            .where(
              and(
                eq(contacts.tenantId, tenant.id),
                sql`lower(${contacts.email}) = lower(${c.get("session").email})`,
              ),
            )
            .limit(1);
          if (!contact || !row.messageId) {
            return errorResponse(c, 404, "not_found", "Lampiran tidak ditemukan.");
          }
          const [owned] = await db
            .select({ id: ticketMessages.id })
            .from(ticketMessages)
            .innerJoin(tickets, eq(ticketMessages.ticketId, tickets.id))
            .where(
              and(
                eq(ticketMessages.id, row.messageId),
                eq(tickets.tenantId, tenant.id),
                eq(tickets.requesterId, contact.id),
              ),
            )
            .limit(1);
          if (!owned) return errorResponse(c, 404, "not_found", "Lampiran tidak ditemukan.");
        }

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
