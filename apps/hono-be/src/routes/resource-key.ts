/**
 * Ekstraksi key loader resource — dipakai oleh `/v1/loaders/resource/*`.
 *
 * Hono 5 (RegExpRouter) mendaftarkan wildcard trailing `*` dengan nama param
 * kosong, sehingga `c.req.param("*")` selalu `undefined`. Akibatnya semua key
 * (termasuk `desk`) dibaca sebagai kosong dan ditolak 400. Key diambil dari
 * path request agar namespaced key (`settings/api`, `portal/help/search`)
 * tetap utuh.
 *
 * Key HANYA dipakai untuk lookup daftar tetap (SPECIAL / TABLE_SETS) — tidak
 * pernah dicetak di pesan error, jadi tidak ada PII yang bocor ke browser.
 */
const RESOURCE_PATH = "/loaders/resource/";

/** Normalisasi path `/v1/loaders/resource/desk` → `desk` (atau `""` bila invalid). */
export function resolveResourceKey(path: string): string {
  const at = path.indexOf(RESOURCE_PATH);
  if (at < 0) return "";
  const raw = path.slice(at + RESOURCE_PATH.length);
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return "";
  }
  return decoded.trim().replace(/^\/+|\/+$/g, "");
}
