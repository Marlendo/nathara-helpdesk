/**
 * Widget submission (ST-09) — multipart: email, subject, body, files.
 * Creates contact + ticket (widget channel) + message + attachments, fires
 * triggers and SLA, then redirects to the iframe's confirmation.
 */
import { NextResponse, type NextRequest } from "next/server";
import {
  contactOrganizations,
  contacts,
  db,
  nextTicketNumber,
  organizations,
  tickets,
  ticketMessages,
} from "@openhelpdesk/db";
import { and, arrayContains, eq } from "drizzle-orm";
import { onTicketCreated } from "@openhelpdesk/rules";
import { getPortalTenant } from "@/lib/portal-auth";
import { apiError } from "@/lib/api";
import { saveUploadedFiles } from "@/lib/storage";
import { requestOrigin } from "@/lib/tenant";
import { getPortalSettings } from "@/lib/portal-config";

export async function POST(request: NextRequest) {
  const settings = await getPortalSettings();
  if (!settings.portalEnabled || !settings.widget.enabled) {
    return new NextResponse("Not found", { status: 404 });
  }
  const tenant = await getPortalTenant();
  if (!tenant) return apiError(404, "tenant_not_found", "This workspace does not exist.");
  if (tenant.status === "suspended" || tenant.status === "deleting") {
    return apiError(403, "tenant_suspended", "This workspace is suspended.");
  }

  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const subject = String(form.get("subject") ?? "").trim();
  const body = String(form.get("body") ?? "").trim();
  if (!email.includes("@") || !subject || !body) {
    return apiError(422, "invalid_payload", "Provide a valid email, subject, and message.");
  }

  let [contact] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.tenantId, tenant.id), eq(contacts.email, email)));
  if (contact?.blocked) {
    // Same response as success — no oracle.
    return NextResponse.redirect(new URL("/widget?sent=1", requestOrigin(request)), 303);
  }
  const domain = email.split("@")[1] ?? "";
  const [org] = domain
    ? await db
        .select()
        .from(organizations)
        .where(
          and(eq(organizations.tenantId, tenant.id), arrayContains(organizations.emailDomains, [domain])),
        )
    : [];
  if (!contact) {
    [contact] = await db.insert(contacts).values({ tenantId: tenant.id, email }).returning();
    if (contact && org) {
      await db.insert(contactOrganizations).values({
        tenantId: tenant.id,
        contactId: contact.id,
        organizationId: org.id,
      });
    }
  }

  const number = await nextTicketNumber(tenant.id);
  const [ticket] = await db
    .insert(tickets)
    .values({
      tenantId: tenant.id,
      number,
      subject,
      status: "new",
      channel: "widget",
      requesterId: contact!.id,
      organizationId: org?.id ?? null,
    })
    .returning();
  const [message] = await db
    .insert(ticketMessages)
    .values({
      tenantId: tenant.id,
      ticketId: ticket!.id,
      kind: "public_reply",
      authorType: "contact",
      authorId: contact!.id,
      bodyText: body,
      source: "widget",
    })
    .returning();

  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  if (files.length > 0 && message) {
    await saveUploadedFiles(tenant.id, message.id, files);
  }

  await onTicketCreated(tenant.id, ticket!.id);
  return NextResponse.redirect(new URL("/widget?sent=1", requestOrigin(request)), 303);
}
