/**
 * Audit ringan untuk kegagalan di lapisan HTTP. TIDAK pernah mencatat
 * token/code/code_verifier/apikey/secret/email/state mentah (R2/SA-0010 §16).
 * Audit login sukses/gagal tetap di `lib/provision.ts` ke tabel `audit_events`.
 */
function safeCode(value: string): string {
  return /^[a-z0-9_.-]{1,64}$/i.test(value) ? value : "unknown";
}

export function auditReject(
  label: string,
  detail: { status?: number; reason?: string } = {},
): void {
  const parts = ["hono-be", "audit", `code=${safeCode(label)}`];
  if (typeof detail.status === "number" && Number.isInteger(detail.status)) {
    parts.push(`status=${detail.status}`);
  }
  if (detail.reason) parts.push(`reason=${safeCode(detail.reason)}`);
  console.warn(`[${parts.join(" ")}]`);
}
