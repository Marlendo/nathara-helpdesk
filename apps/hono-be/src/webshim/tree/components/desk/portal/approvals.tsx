"use client";

/**
 * SA-0026 — halaman Persetujuan portal dihapus (akses = tiket admin).
 * Komponen legacy ini TIDAK lagi diimpor jalur bridge SPA web-vite; distub
 * agar tidak ada referensi `decideAction` tersisa di pohon shim (kill
 * `portal/decideAction` atomik — lihat sec_helpdesk_0026 F2/F6).
 */
import type { ApprovalItem } from "@/lib/desk/portal-data";
import type { BudgetCheck } from "@openhelpdesk/desk";

export type ApprovalWithBudget = ApprovalItem & { budget: BudgetCheck | null };

export function ApprovalsView({
  items,
  subtitle,
}: {
  items: ApprovalWithBudget[];
  subtitle: string;
  budgetPeriod: "monthly" | "yearly";
  /** The "Absence and delegation" panel — rendered above the list. */
  absence?: React.ReactNode;
}) {
  return (
    <div>
      <h1>Persetujuan</h1>
      <p>{subtitle}</p>
      {items.length === 0 ? <p>Tidak ada persetujuan menunggu.</p> : null}
    </div>
  );
}
