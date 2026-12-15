/**
 * Filter MURNI untuk kartu "Akses aktif" di `/user/desk/mine` (defect 0027 D1).
 *
 * Grant dibuat langsung saat permintaan akses disubmit dengan
 * `approval_levels = 0` — request-nya masih `provisioning` ("Diproses admin
 * HelpDesk") dan admin belum menyerahkan akses/keterangan. Menampilkan grant
 * seperti itu sebagai "Aktif" menyesatkan: ekspektasi user, akses baru tampil
 * AKTIF hanya setelah admin menandai provisioning selesai
 * (`request.state = 'active'`); selama masih diproses, akses cukup terlihat
 * di kartu permintaan.
 *
 * Aturan:
 * - grant TANPA request (`requestId` null — "Berikan akses" langsung oleh
 *   admin) → selalu tampil sebagai akses aktif;
 * - grant TERIKAT request → tampil hanya bila `state` request-nya persis
 *   `'active'`. State lain (`provisioning`, `awaiting_*`,
 *   `provisioning_failed`, `refused`, `cancelled`) dan request yang tidak
 *   ditemukan → TIDAK tampil (fail-closed untuk tampilan).
 *
 * Modul ini tidak menyentuh worker/skema dan tidak mengubah data: hanya
 * menyaring baris grant yang sudah dibaca loader untuk ditampilkan.
 */

export type GrantRequestRef = {
  requestId: string | null;
};

/** Apakah satu grant layak tampil di kartu "Akses aktif"? (lihat aturan di atas). */
export function isShownAsActiveGrant(
  grant: GrantRequestRef,
  stateByRequestId: ReadonlyMap<string, string>,
): boolean {
  if (!grant.requestId) return true;
  return stateByRequestId.get(grant.requestId) === "active";
}

/** Saring daftar grant menjadi yang boleh tampil sebagai "Akses aktif". */
export function filterShownActiveGrants<T extends GrantRequestRef>(
  grants: readonly T[],
  stateByRequestId: ReadonlyMap<string, string>,
): T[] {
  return grants.filter((g) => isShownAsActiveGrant(g, stateByRequestId));
}
