/**
 * Inbound email webhook — receives a normalized InboundEmail (JSON).
 * Provider-format adapters (Resend, SES) will normalize to this contract.
 * Protected by the x-ingress-secret header (MAIL_INGRESS_SECRET).
 */
import { ingressAuthorized } from "@/lib/ingress-auth";
import { apiError, rejectForeignOrigin } from "@/lib/api";
import { NextResponse, type NextRequest } from "next/server";
import { ingestEmail, type InboundEmail } from "@openhelpdesk/mail";
import { onContactMessage, onTicketCreated } from "@openhelpdesk/rules";

export async function POST(request: NextRequest) {
  // A-2: lapis tambah — tolak browser cross-origin; webhook server-to-server
  // (tanpa Origin/Referer) tetap lolos bila secret valid.
  const foreign = rejectForeignOrigin(request);
  if (foreign) return foreign;
  if (!ingressAuthorized(request)) {
    return apiError(401, "unauthorized", "Missing or invalid ingress secret.");
  }

  let payload: InboundEmail;
  try {
    payload = (await request.json()) as InboundEmail;
  } catch {
    return apiError(400, "invalid_json", "The request body is not valid JSON.");
  }
  if (!Array.isArray(payload.to) || !payload.from?.address || typeof payload.subject !== "string") {
    return apiError(422, "invalid_payload", "The request body is missing required fields.");
  }

  const result = await ingestEmail(payload);

  // Ingestion stays pure; orchestration (triggers then SLA) happens here.
  if (result.outcome === "created") {
    await onTicketCreated(result.tenantId, result.ticketId);
  } else if (result.outcome === "appended") {
    await onContactMessage(result.tenantId, result.ticketId);
  }

  const status = result.outcome === "rejected" ? 202 : 201;
  return NextResponse.json(result, { status });
}
