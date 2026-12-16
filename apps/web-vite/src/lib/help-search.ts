/**
 * Helper murni halaman pencarian portal help (`/user/help/search`).
 *
 * Hint shortcut fokus search memakai Cmd+K di handler (meta ATAU ctrl),
 * jadi labelnya harus sesuai platform pengguna — bukan selalu glyph Mac
 * "⌘K" seperti sebelumnya. Fungsi murni (platform string) agar bisa
 * di-unit-test tanpa DOM.
 */
export function labelShortcutK(platform: string): string {
  return /Mac|iPhone|iPad|iPod/i.test(platform) ? "⌘K" : "Ctrl+K";
}
