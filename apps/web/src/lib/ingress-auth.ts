/**
 * Authentication of the email ingestion webhooks (/api/ingress/*): instance
 * secret compared in constant time. The tenant does not come into play here —
 * it is resolved from the recipient address (mailboxes.address, unique).
 *
 * Mesin-ke-mesin (SA §2): kredensial = `MAIL_INGRESS_SECRET` dari file VPS
 * (chmod 600, dirotasi human/DevOps). TANPA fallback default — fail-open
 * DIMATIKAN (temuan SEC-High): secret kosong = throw (FAIL-FAST), kecuali
 * `NODE_ENV=development` yang memakai secret dev lokal.
 */
import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

function ingressSecret(): string {
  const explicit = process.env.MAIL_INGRESS_SECRET;
  if (explicit) return explicit;
  // Tanpa MAIL_INGRESS_SECRET resmi: throw (FAIL-FAST) kecuali development.
  if (process.env.NODE_ENV === "development") return "dev-ingress-secret";
  throw new Error("[ingress] MAIL_INGRESS_SECRET wajib diisi via file VPS — ingestion ditolak");
}

export function ingressAuthorized(request: NextRequest): boolean {
  const secret = ingressSecret();
  const provided =
    request.nextUrl.searchParams.get("secret") ?? request.headers.get("x-ingress-secret") ?? "";
  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
