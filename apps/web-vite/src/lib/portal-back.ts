/**
 * Heuristik tombol "← Kembali" di shell Help/Desk. Murni angka, tanpa
 * DOM/React, supaya bisa diuji unit.
 *
 * `history.length === 1` berarti halaman dibuka langsung (bookmark / tab
 * baru) → TIDAK ada entri sebelumnya di sesi tab ini, jangan `history.back()`
 * (bisa keluar aplikasi). Fallback aman: `/user`.
 */
export function hasPreviousHistory(historyLength: number): boolean {
  return Number.isFinite(historyLength) && historyLength > 1;
}
