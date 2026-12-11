/**
 * SA-HelpDesk 0016 §3.3 — redirect kompatibel bookmark/deep-link portal lama.
 *
 * Fungsi murni (tanpa React, tanpa router) supaya bisa diuji langsung. Regex
 * HANYA mencocokkan awal `/help` / `/desk`: `/user/...` TIDAK pernah cocok,
 * jadi tidak ada double-prefix / loop redirect (§8-R2). Query tidak diubah —
 * pemanggil menambahkan `window.location.search` apa adanya.
 */
export function legacyPortalTarget(pathname: string, search = ""): string | null {
  if (!/^\/(help|desk)(\/|$)/.test(pathname)) return null;
  return `/user${pathname}${search}`;
}
