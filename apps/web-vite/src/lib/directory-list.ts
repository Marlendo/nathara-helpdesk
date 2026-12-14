/**
 * Addendum 0021 — logika murni renderer daftar direktori
 * (`/app/contacts`, `/app/organizations`, `/app/kb`).
 *
 * FE HANYA memilih/menghitung data yang SUDAH ada di payload loader:
 *   contacts      → { rows, detail, tenantTimezone }
 *   organizations → { rows, detail }
 *   kb            → { tables: { kbArticles, kbCategories } }
 * NOL query/endpoint BE baru, NOL keputusan izin (guard A1 tetap di BE).
 *
 * Loader `tableRows` mengembalikan kolom DB apa adanya (snake_case), sedangkan
 * `listContacts`/`listOrganizations` memakai alias drizzle (camelCase). Karena itu
 * setiap aksesor menerima dua bentuk kunci lewat `ambil()`.
 */

export type DirectoryRow = Record<string, unknown>;

/** Tanggal manusiawi id-ID — bukan ISO mentah, timezone tetap untuk tes deterministik. */
const FORMAT_TANGGAL = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeZone: "UTC",
});

function isRow(value: unknown): value is DirectoryRow {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Ambil nilai pertama yang terisi dari sejumlah alias kunci (snake/camel). */
export function ambil(row: unknown, ...keys: string[]): unknown {
  if (!isRow(row)) return undefined;
  for (const key of keys) {
    const value = row[key];
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

/** text[] → "a, b"; string → apa adanya; kosong → "—" (BUKAN JSON/ISO). */
export function gabungDomain(value: unknown): string {
  if (Array.isArray(value)) {
    const items = value.map((item) => String(item).trim()).filter(Boolean);
    return items.length > 0 ? items.join(", ") : "—";
  }
  if (typeof value === "string" || typeof value === "number") {
    const text = String(value).trim();
    return text ? text : "—";
  }
  return "—";
}

/** Date/string tanggal → "14 Des 2026"; invalid/kosong → "—". */
export function tanggal(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return "—";
  return FORMAT_TANGGAL.format(date);
}

/** Status kontak: `blocked` → badge merah "Diblokir", selainnya hijau "Aktif". */
export function lencanaKontak(blocked: unknown): { label: string; tone: "ok" | "dang" } {
  const blokir = blocked === true || blocked === "true" || blocked === 1 || blocked === "1";
  return blokir ? { label: "Diblokir", tone: "dang" } : { label: "Aktif", tone: "ok" };
}

/** Status artikel: `published` → "Terbit", selainnya "Draf". */
export function lencanaArtikel(status: unknown): { label: string; tone: "ok" | "sunk" } {
  return status === "published"
    ? { label: "Terbit", tone: "ok" }
    : { label: "Draf", tone: "sunk" };
}

/** Peta `id` kategori → `name` untuk menerjemahkan `category_id` di tabel artikel. */
export function petaKategori(categories: DirectoryRow[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const category of categories) {
    const id = ambil(category, "id");
    if (id === undefined || id === null || id === "") continue;
    const name = ambil(category, "name");
    map.set(String(id), name === undefined || name === null || name === "" ? "—" : String(name));
  }
  return map;
}

/** Jumlah artikel dengan `category_id`/`categoryId` sama (FE-only, NOL agregasi BE). */
export function hitungArtikel(articles: DirectoryRow[], categoryId: string): number {
  const target = String(categoryId ?? "");
  if (!target) return 0;
  let total = 0;
  for (const article of articles) {
    const value = ambil(article, "category_id", "categoryId");
    if (value !== undefined && value !== null && String(value) === target) total += 1;
  }
  return total;
}
