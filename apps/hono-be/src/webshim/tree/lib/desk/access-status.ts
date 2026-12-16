/**
 * SA-0027 §5.3 — alasan penolakan yang dibekukan di payload jurnal
 * (`audit_events.after`). `reason` menang atas `comment` (jalur
 * `desk.request.rejected` menulis keduanya dengan nilai sama; penolakan
 * sirkuit lama `desk.approval.refused` hanya menulis `comment`).
 * Modul MURNI: tanpa DB, tanpa jaringan — dipakai loader it-data/portal-data.
 */
export function refusalReasonOf(after: unknown): string | null {
  if (!after || typeof after !== "object") return null;
  const p = after as Record<string, unknown>;
  // `reason` yang bisa dipakai menang; hanya bila kosong/tidak valid, `comment`.
  for (const v of [p.reason, p.comment]) {
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return null;
}
