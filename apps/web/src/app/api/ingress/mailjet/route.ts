/**
 * Mailjet inbound webhook ("Parse API", ST-03).
 * URL to configure at Mailjet: https://{slug}.{domain}/api/ingress/mailjet?secret=…
 * Mailjet does not sign the Parse API: the secret in the URL is authoritative.
 */
import { ingressAuthorized } from "@/lib/ingress-auth";
import { apiError, rejectForeignOrigin } from "@/lib/api";
import { NextResponse, type NextRequest } from "next/server";
import { ingestEmail, parseMailjetInbound } from "@openhelpdesk/mail";
import { onContactMessage, onTicketCreated } from "@openhelpdesk/rules";

export async function POST(request: NextRequest) {
  // A-2: lapis tambah — tolak browser cross-origin; webhook server-to-server
  // (tanpa Origin/Referer) tetap lolos bila secret valid.
  const foreign = rejectForeignOrigin(request);
  if (foreign) return foreign;
  if (!ingressAuthorized(request)) {
    return apiError(401, "unauthorized", "Missing or invalid ingress secret.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "invalid_json", "The request body is not valid JSON.");
  }

  const emails = parseMailjetInbound(body);
  const outcomes: string[] = [];
  for (const email of emails) {
    const result = await ingestEmail(email);
    if (result.outcome === "created") await onTicketCreated(result.tenantId, result.ticketId);
    if (result.outcome === "appended") await onContactMessage(result.tenantId, result.ticketId);
    outcomes.push(result.outcome);
  }
  return NextResponse.json({ received: emails.length, outcomes });
}
