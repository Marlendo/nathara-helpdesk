/**
 * Satu-satunya sumber keputusan tab aktif Desk Portal. Fungsi murni: tanpa
 * React, tanpa CSS, tanpa state — dipakai `DeskPortalShell` dan diuji langsung.
 *
 * Invariant: PALING BANYAK SATU tab aktif. Katalog aktif di akar
 * `/user/desk` dan di form minta akses turunannya `/user/desk/request/*`
 * (SA-0023 §6.1); tiga tab lain aktif di path mereka sendiri atau turunannya.
 * Bila sebuah path ternyata cocok dengan lebih dari satu awalan, pemenangnya
 * awalan terpanjang — jadi tidak pernah dua `aria-current="page"` bersamaan.
 */
export type DeskTab = { to: string; label: string };

export const DESK_TABS: readonly DeskTab[] = [
  { to: "/user/desk", label: "Katalog" },
  { to: "/user/desk/mine", label: "Akses Saya" },
  { to: "/user/desk/approvals", label: "Persetujuan" },
  { to: "/user/desk/history", label: "Riwayat" },
];

/** Buang query/hash dan trailing slash supaya `/x/` == `/x`. */
function normalize(pathname: string): string {
  const path = pathname.split("?")[0]!.split("#")[0]!;
  return path.length > 1 ? path.replace(/\/+$/, "") : path;
}

/** Kembalikan `to` dari tab aktif, atau `null` bila di luar empat rute desk. */
export function deskActiveTab(pathname: string): string | null {
  const path = normalize(pathname);
  let winner: string | null = null;
  for (const tab of DESK_TABS) {
    const match =
      tab.to === "/user/desk"
        ? path === tab.to || path === "/user/desk/request" || path.startsWith("/user/desk/request/")
        : path === tab.to || path.startsWith(`${tab.to}/`);
    if (match && (winner === null || tab.to.length > winner.length)) winner = tab.to;
  }
  return winner;
}
