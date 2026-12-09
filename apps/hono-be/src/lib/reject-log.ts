/**
 * Label log penolakan SSO (pelajaran SIMRS-c).
 *
 * Satu-satunya informasi yang boleh masuk log: cabang (`label`), status HTTP,
 * dan reason berkode. DILARANG mencatat token / code / code_verifier / apikey /
 * secret / email / `error_description` mentah / `state` mentah. Reason difilter
 *regex kanonis supaya upstream tak menyisipkan nilai sensitif lewat pesan.
 */

export type RejectLabel =
  | "idp-reject"
  | "jwt-invalid"
  | "sub-mismatch"
  | "state-mismatch"
  | "throttle-429"
  | "role-scope"
  | "provision-reject"
  | "userinfo-empty"
  | "userinfo-error";

function safeCode(value: string): string {
  return /^[a-z0-9_.-]{1,64}$/i.test(value) ? value : "unknown";
}

export function ssoAuthReject(
  label: RejectLabel,
  detail: { status?: number; reason?: string } = {},
): void {
  const parts = ["sso-auth-reject", `label=${safeCode(label)}`];
  if (typeof detail.status === "number" && Number.isInteger(detail.status)) {
    parts.push(`status=${detail.status}`);
  }
  if (detail.reason) parts.push(`reason=${safeCode(detail.reason)}`);
  // stdout (bukan stderr): docker logs helpdesk-backend harus selalu menampilkan
  // baris ini tanpa bergantung pada filter level/stream collector mana pun.
  console.log(`[sso] ${parts.join(" ")}`);
}
