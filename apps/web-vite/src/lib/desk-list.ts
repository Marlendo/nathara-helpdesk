/**
 * Addendum 0019 — logika murni renderer daftar layanan `/app/desk`.
 *
 * FE HANYA memilih/menghitung data yang SUDAH ada di payload loader
 * `{nav, queue, tables}` — NOL query/endpoint BE baru. Loader `tableRows`
 * mengembalikan kolom DB apa adanya (snake_case), jadi aksesor keduanya
 * didukung (`appId`/`app_id`, `deletedAt`/`deleted_at`).
 */

export type DeskRow = Record<string, unknown>;

function isRow(value: unknown): value is DeskRow {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function count(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** Strip 1 baris dari `nav` — BUKAN section (addendum 0019 §2 butir 2). */
export function deskStripText(value: unknown): string {
  const nav: DeskRow = isRow(value) ? value : {};
  const base =
    `Permintaan terbuka ${count(nav.openRequests)} · ` +
    `Layanan ${count(nav.apps)} · ` +
    `Perangkat keras ${count(nav.hardware)} · ` +
    `Shadow baru ${count(nav.newShadow)}`;
  const pct = nav.reviewPct;
  return typeof pct === "number" && Number.isFinite(pct) ? `${base} · Reviu ${pct}%` : base;
}

function archived(row: DeskRow): boolean {
  const raw = row.deletedAt ?? row.deleted_at;
  return raw !== null && raw !== undefined && raw !== "";
}

/**
 * Baris layanan = `tables.deskApps` yang belum diarsipkan, urut `name` ASC.
 * `catalogueAdmin` memang menyaring `deletedAt`, tetapi `TABLE_SETS.desk`
 * memakai `select *` — penyaringan arsip dilakukan di FE tanpa mengubah loader.
 */
export function deskVisibleApps(value: unknown): DeskRow[] {
  const rows = Array.isArray(value) ? value.filter(isRow) : [];
  return rows
    .filter((row) => !archived(row))
    .sort((a, b) => String(a.name ?? "").localeCompare(String(b.name ?? "")));
}

/**
 * Addendum 0020 — komplemen `deskVisibleApps`: HANYA baris arsip, urut `name`.
 * FE-only (payload `TABLE_SETS.desk` = `select *` sudah memuat arsip), NOL query
 * BE baru. Bila loader beralih ke `catalogueAdmin` (menyaring arsip), tab ini
 * akan kosong — jaga lewat acceptance butir 2.
 */
export function deskArchivedApps(value: unknown): DeskRow[] {
  const rows = Array.isArray(value) ? value.filter(isRow) : [];
  return rows
    .filter((row) => archived(row))
    .sort((a, b) => String(a.name ?? "").localeCompare(String(b.name ?? "")));
}

/** Jumlah request FE untuk satu layanan — NOL agregasi BE baru. */
export function deskRequestCount(requests: unknown, app: DeskRow): number {
  const rows = Array.isArray(requests) ? requests.filter(isRow) : [];
  const id = app.id;
  if (id === undefined || id === null || id === "") return 0;
  return rows.filter((row) => (row.appId ?? row.app_id) === id).length;
}

/** Teks badge Status: boolean jujur, bukan "Ya/Tidak" mentah. */
export function deskStatusBadge(visible: unknown): "Tampil" | "Tersembunyi" {
  return visible === true || visible === "true" ? "Tampil" : "Tersembunyi";
}
