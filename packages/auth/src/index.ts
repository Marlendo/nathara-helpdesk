/**
 * Agent auth — DIMATIKAN (Nathara HelpDesk, SSO Supabase prod).
 *
 * Login lokal bawaan (password/OAuth/tautan surel) dimatikan total, diganti
 * adapter SSO di `apps/web/src/lib/sso/*` (validasi JWT RS256 via JWKS prod,
 * sesi app cookie httpOnly). File ini dipertahankan sebagai stub agar paket
 * `@openhelpdesk/auth` tetap dapat di-resolve tanpa dependensi auth lokal —
 * JANGAN menghidupkan kembali login lokal di sini.
 */

// Migrasi: login lokal dimatikan, diganti SSO (lihat apps/web/src/lib/sso/*).
// Modul ini sengaja tidak mengekspor apa pun — seluruh impor `@openhelpdesk/auth`
// di apps/web sudah diputus.
export {};
