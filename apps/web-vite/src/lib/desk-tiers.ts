/**
 * Planner murni editor TIER layanan di modal Ubah `/app/desk`.
 *
 * Kontrak BE yang sudah ada (TIDAK diubah di sini):
 * - `setTiersAction(appId, tiers)` / domain `setTiers` — position = indeks
 *   array, menolak 0 tier, nama kosong, dan `monthlyCostCents` bukan integer
 *   >= 0; tier yang dipegang/di-request tidak boleh hilang (`tier_in_use`).
 * - Portal hanya menampilkan `visible` dan menolak layanan tanpa tier —
 *   planner ini menjamin hal yang sama dari sisi admin SEBELUM memanggil BE:
 *   layanan `Tampil` wajib minimal 1 tier, nama tidak kosong/duplikat
 *   (case-insensitive), biaya rupiah >= 0 lalu dikonversi ke cents.
 *
 * Fungsi murni (tanpa React/fetch): mudah diunit-test dan dipakai ActionForm
 * untuk keputusan "panggil setTiers atau tidak" (`tiersChanged`) — payload
 * yang sama persis dengan state tersimpan tidak menulis audit baru.
 */
import { COPY } from "./form-copy";

export type DeskTierDraft = {
  /** Id tier tersimpan; kosong/undefined = baris baru (BE membuatkan id). */
  id?: string | null;
  name: string;
  /** Rupiah sebagai teks dari input admin; kosong = 0. */
  cost: string;
  privileged: boolean;
  externalGroup: string;
};

/** Bentuk payload `TierInput` BE (`packages/desk/src/api.ts`). */
export type DeskTierPayload = {
  id?: string;
  name: string;
  monthlyCostCents: number;
  privileged: boolean;
  externalGroup: string | null;
};

/** Tier tersimpan dari payload loader (`tables.deskAppTiers`, select *). */
export type DeskTierExisting = {
  id: string;
  name: string;
  monthlyCostCents: number;
  privileged: boolean;
  externalGroup: string | null;
  position: number;
};

export type DeskTierPlan = {
  ok: boolean;
  /** Pesan ringkas untuk field `tiers` (error pertama / ringkasan). */
  summary: string;
  /** Error per indeks baris draft (kosong bila baris itu valid). */
  rowErrors: Record<number, string>;
  /** Payload siap kirim ke `setTiersAction` (urutan array = position BE). */
  tiers: DeskTierPayload[];
  /** false = payload sama persis dengan tersimpan → lewati panggilan BE. */
  tiersChanged: boolean;
};

type Row = Record<string, unknown>;

function isRow(value: unknown): value is Row {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function num(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Tier tersimpan milik satu layanan dari `tables.deskAppTiers`.
 * Loader `tableRows` mengembalikan kolom DB apa adanya (snake_case), jadi
 * kedua bentuk (`appId`/`app_id`, `monthlyCostCents`/`monthly_cost_cents`)
 * didukung — sama seperti aksesor di `desk-list.ts`. Urut `position` ASC,
 * lalu nama, agar urutan editor = urutan yang akan disimpan BE.
 */
export function deskTiersForApp(tiersPayload: unknown, appId: unknown): DeskTierExisting[] {
  if (typeof appId !== "string" || !appId) return [];
  const rows = Array.isArray(tiersPayload) ? tiersPayload.filter(isRow) : [];
  return rows
    .filter((row) => (row.appId ?? row.app_id) === appId && row.id !== undefined && row.id !== null)
    .map((row) => ({
      id: String(row.id),
      name: String(row.name ?? ""),
      monthlyCostCents: Math.round(num(row.monthlyCostCents ?? row.monthly_cost_cents)),
      privileged: row.privileged === true || row.privileged === "true",
      externalGroup:
        row.externalGroup ?? row.external_group ? String(row.externalGroup ?? row.external_group) : null,
      position: num(row.position),
    }))
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
}

/** Draft awal editor dari tier tersimpan; tanpa tier → satu baris "Standar". */
export function deskTierDrafts(existing: DeskTierExisting[]): DeskTierDraft[] {
  if (existing.length === 0) {
    return [{ name: "Standar", cost: "0", privileged: false, externalGroup: "" }];
  }
  return existing.map((tier) => ({
    id: tier.id,
    name: tier.name,
    // Cents → rupiah teks polos ("150000" → "1500", "150050" → "1500.5").
    cost: String(tier.monthlyCostCents / 100),
    privileged: tier.privileged,
    externalGroup: tier.externalGroup ?? "",
  }));
}

/**
 * Rupiah teks → cents integer >= 0, atau null bila tidak valid.
 * Menerima format admin Indonesia: "15000", "15.000" (titik ribuan),
 * "15000,50" (koma desimal), "15.000,50", dengan/tanpa prefix "Rp".
 * String kosong = opsional → 0 (diperlakukan planner, bukan di sini).
 */
export function rupiahToCents(raw: string): number | null {
  const text = raw.trim().replace(/^rp\.?\s*/i, "").replace(/\s+/g, "");
  if (!text) return 0;
  let normalized: string;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(text)) {
    normalized = text.replace(/\./g, "").replace(",", ".");
  } else if (/^\d+(,\d+)?$/.test(text) || /^\d+\.\d+$/.test(text)) {
    normalized = text.replace(",", ".");
  } else {
    return null;
  }
  const rupiah = Number(normalized);
  if (!Number.isFinite(rupiah) || rupiah < 0) return null;
  const cents = Math.round(rupiah * 100);
  return Number.isSafeInteger(cents) && cents >= 0 ? cents : null;
}

/**
 * Validasi + normalisasi draft tier menjadi payload BE.
 *
 * Aturan (selain kontrak BE di header):
 * - baris yang hadir wajib bernama (trim tidak kosong) dan tidak duplikat;
 * - biaya kosong = 0, selain itu harus rupiah valid >= 0;
 * - `visible === true` wajib minimal 1 tier;
 * - tanpa tier sama sekali hanya boleh bila layanan tersembunyi DAN belum
 *   pernah punya tier (BE menolak setTiers([]) — panggilan dilewati karena
 *   `tiersChanged` false untuk kombinasi itu). Menghapus semua tier yang
 *   sudah ada tetap ditolak planner agar tidak menabrak kontrak BE.
 */
export function planDeskAppTiers(input: {
  visible: boolean;
  existing: DeskTierExisting[];
  drafts: DeskTierDraft[];
}): DeskTierPlan {
  const { visible, existing, drafts } = input;
  const rowErrors: Record<number, string> = {};
  const seen = new Map<string, number>();
  const tiers: DeskTierPayload[] = [];

  drafts.forEach((draft, i) => {
    const name = draft.name.trim();
    if (!name) {
      rowErrors[i] = COPY.tierNameRequired;
      return;
    }
    const key = name.toLowerCase();
    if (seen.has(key)) {
      rowErrors[i] = COPY.tierDuplicate;
      return;
    }
    seen.set(key, i);
    const cents = rupiahToCents(draft.cost);
    if (cents === null) {
      rowErrors[i] = COPY.tierCostInvalid;
      return;
    }
    tiers.push({
      ...(draft.id ? { id: draft.id } : {}),
      name,
      monthlyCostCents: cents,
      privileged: draft.privileged === true,
      externalGroup: draft.externalGroup.trim() || null,
    });
  });

  const fail = (summary: string): DeskTierPlan => ({
    ok: false,
    summary,
    rowErrors,
    tiers,
    tiersChanged: true,
  });

  if (Object.keys(rowErrors).length > 0) {
    const first = Math.min(...Object.keys(rowErrors).map(Number));
    return fail(rowErrors[first] ?? COPY.tierSaveFail);
  }
  if (tiers.length === 0) {
    if (visible || existing.length > 0) return fail(COPY.tierNeedOne);
    return { ok: true, summary: "", rowErrors, tiers, tiersChanged: false };
  }

  const tiersChanged =
    tiers.length !== existing.length ||
    tiers.some((tier, i) => {
      const cur = existing[i]!;
      return (
        (tier.id ?? null) !== cur.id ||
        tier.name !== cur.name ||
        tier.monthlyCostCents !== cur.monthlyCostCents ||
        tier.privileged !== cur.privileged ||
        tier.externalGroup !== cur.externalGroup
      );
    });

  return { ok: true, summary: "", rowErrors, tiers, tiersChanged };
}
