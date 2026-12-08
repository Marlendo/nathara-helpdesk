/**
 * claimState — anti-replay `state` dengan TTL 60 detik (pelajaran SIMRS-a).
 *
 * Satu `code` = satu POST edge. state yang sudah diklaim TIDAK boleh dipakai
 * ulang (double-click / tombol back / StrictMode). Map ini hanya untuk
 * proses tunggal (1 container web = OK); bila scale-out >1 instance,
 * pindahkan ke store sentral (eskalasi PM — bukan karang di sini).
 */

const CLAIM_TTL_MS = 60 * 1000;
const claimed = new Map<string, number>();

function sweep(now: number): void {
  for (const [state, at] of claimed) {
    if (now - at > CLAIM_TTL_MS) claimed.delete(state);
  }
}

/** true = state baru dan berhasil diklaim; false = sudah dipakai dalam 60 dtk. */
export function claimState(state: string): boolean {
  if (!state) return false;
  const now = Date.now();
  sweep(now);
  if (claimed.has(state)) return false;
  claimed.set(state, now);
  return true;
}

/** Idempotensi: state lama dianggap sah bila sesi sudah ada (lihat callback). */
export function isClaimed(state: string): boolean {
  sweep(Date.now());
  return claimed.has(state);
}

export function __testResetClaimedStates(): void {
  claimed.clear();
}
