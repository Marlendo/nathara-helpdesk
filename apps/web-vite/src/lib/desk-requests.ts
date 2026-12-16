/**
 * Helper antrean permintaan akses `/app/desk/requests` — MURNI (tanpa
 * React/DB) agar bisa diuji unit, cermin kontrak BE:
 *
 * - Filter: `parseQueueFilter` meniru `parseQueueFilter` BE
 *   (`it-data.ts`): hanya `approval|provision|closed` yang sah, selain itu
 *   `all` (termasuk `provisioning` tetap masuk `all` dan `provision`).
 * - Payload: loader BE membalas SATU envelope `{ key, data: QueueData }`.
 *   Loader lama membungkus ganda `{ key, data: { data: QueueData } }`
 *   sehingga `unwrapResource` (satu lapis) menyisakan `{ data: QueueData }`
 *   dan `rows` selalu `undefined` — antrean tampil kosong walau DB berisi
 *   (regresi tiket #3 state `provisioning`). `normalizeQueueData`
 *   membongkar bentuk mana pun (langsung / satu lapis / ganda) dan
 *   membersihkan baris + counts, jadi antrean andal di kedua kontrak.
 * - Counts: dari BE bila ada (total per filter tenant, bukan hitungan
 *   baris halaman ini). Bila BE tak mengirim counts, diturunkan dari
 *   baris yang tampil sebagai fallback — jalur utama tetap counts BE.
 */

export type QueueFilter = "all" | "approval" | "provision" | "closed";

export type QueueRow = {
  id: string;
  /** Null bila tiket terkait tak terbaca — dirender "—", baris tetap tampil. */
  ticketNumber: number | null;
  appName: string;
  requesterName: string;
  department: string | null;
  createdAt: string;
  state: string;
};

export type QueueData = { rows: QueueRow[]; counts: Record<QueueFilter, number> };

export const QUEUE_FILTERS: QueueFilter[] = ["all", "approval", "provision", "closed"];

/** State per bucket filter — cermin `QUEUE_FILTERS` BE (`it-data.ts`). */
const BUCKET_STATES: Record<Exclude<QueueFilter, "all">, string[]> = {
  approval: ["awaiting_manager", "awaiting_owner", "awaiting_extra"],
  provision: ["provisioning", "provisioning_failed"],
  closed: ["active", "refused", "cancelled"],
};

/** Cermin persis `parseQueueFilter` BE: nilai tak dikenal → `all`. */
export function parseQueueFilter(v: string | string[] | null | undefined): QueueFilter {
  const s = Array.isArray(v) ? v[0] : v;
  return s === "approval" || s === "provision" || s === "closed" ? s : "all";
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function cleanCount(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : null;
}

function cleanRow(v: unknown): QueueRow | null {
  if (!isRecord(v)) return null;
  const id = typeof v.id === "string" && v.id ? v.id : null;
  const state = typeof v.state === "string" && v.state ? v.state : null;
  if (!id || !state) return null;
  const ticketNumber =
    typeof v.ticketNumber === "number" && Number.isFinite(v.ticketNumber) ? v.ticketNumber : null;
  return {
    id,
    ticketNumber,
    appName: typeof v.appName === "string" && v.appName ? v.appName : "Layanan tidak diketahui",
    requesterName:
      typeof v.requesterName === "string" && v.requesterName
        ? v.requesterName
        : "Pemohon tidak diketahui",
    department: typeof v.department === "string" ? v.department : null,
    createdAt: typeof v.createdAt === "string" ? v.createdAt : "",
    state,
  };
}

/** Bongkar envelope loader (0–2 lapis `data`) sampai bentuk QueueData. */
function unwrapQueue(candidate: unknown, depth = 0): Record<string, unknown> | null {
  if (!isRecord(candidate) || depth > 3) return null;
  if (Array.isArray(candidate.rows)) return candidate;
  // Ada field `rows` tapi bukan array → payload rusak, jangan diteruskan.
  if ("rows" in candidate) return candidate;
  const inner = candidate.data;
  if (isRecord(inner)) return unwrapQueue(inner, depth + 1);
  return candidate;
}

/**
 * Normalisasi payload loader `desk/requests` (bentuk apa pun dari
 * `useAdminLoader`/`unwrapResource`) menjadi `QueueData` yang aman
 * di-render. Mengembalikan `null` hanya untuk payload bukan antrean
 * (mis. error/redirect) — pemanggil menampilkan notice, bukan daftar palsu.
 */
export function normalizeQueueData(payload: unknown): QueueData | null {
  const candidate = unwrapQueue(payload);
  if (!candidate || !Array.isArray(candidate.rows)) return null;

  const rows = candidate.rows
    .map(cleanRow)
    .filter((r): r is QueueRow => r !== null);

  const rawCounts = isRecord(candidate.counts) ? candidate.counts : {};
  const counts: Record<QueueFilter, number> = { all: 0, approval: 0, provision: 0, closed: 0 };
  for (const f of QUEUE_FILTERS) {
    const n = cleanCount(rawCounts[f]);
    if (n !== null) {
      counts[f] = n;
    } else {
      // Fallback bila BE tidak mengirim counts: hitung dari baris tampil.
      counts[f] =
        f === "all"
          ? rows.length
          : rows.filter((r) => BUCKET_STATES[f].includes(r.state)).length;
    }
  }
  return { rows, counts };
}
