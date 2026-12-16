/**
 * SA-0027 §4 — label kanonis status permintaan akses untuk UI live
 * (`DeskRequestsPage`, `DeskPortalPages`, `TicketDetailPage`). Satu peta
 * bersama agar tidak ada tiga definisi berbeda: `provisioning` → "Menunggu
 * admin", `active` → "Disetujui", `refused` → "Ditolak", `cancelled` →
 * "Dibatalkan". Modul MURNI (tanpa React/DB) agar bisa diuji unit.
 * Pesan validasi alasan penolakan memakai SSOT `COPY` di form-copy.ts.
 */
import { COPY } from "./form-copy";

export type AccessStateLabel = { label: string; tone: "wait" | "open" | "ok" | "viol" | "sunk" };

export const ACCESS_STATE: Record<string, AccessStateLabel> = {
  awaiting_manager: { label: "Menunggu manajer", tone: "wait" },
  awaiting_owner: { label: "Menunggu pemilik akses", tone: "wait" },
  awaiting_extra: { label: "Menunggu persetujuan tambahan", tone: "wait" },
  provisioning: { label: "Menunggu admin", tone: "open" },
  provisioning_failed: { label: "Perlu tindakan admin", tone: "viol" },
  active: { label: "Disetujui", tone: "ok" },
  refused: { label: "Ditolak", tone: "viol" },
  cancelled: { label: "Dibatalkan", tone: "sunk" },
};

export function accessStateOf(state: string): AccessStateLabel {
  return ACCESS_STATE[state] ?? { label: "Menunggu", tone: "wait" };
}

/** Validasi client alasan penolakan (cermin UX; domain memvalidasi ulang 5–500). */
export function rejectReasonError(reason: string): string | null {
  const trimmed = reason.trim();
  if (trimmed.length < 5) return COPY.rejectReasonRequired;
  if (trimmed.length > 500) return COPY.rejectReasonTooLong;
  return null;
}
