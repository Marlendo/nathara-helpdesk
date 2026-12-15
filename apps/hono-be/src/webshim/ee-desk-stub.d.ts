/**
 * Stub TYPECHECK-ONLY untuk "@openhelpdesk/ee-desk" (SA-0025 eskalasi E1).
 *
 * Dipetakan lewat `compilerOptions.paths` di tsconfig.json hono-be, sehingga
 * `tsc --noEmit` memvalidasi pemakaian `eeDeskExtensions` terhadap kontrak
 * `DeskExtensions` dari paket "@openhelpdesk/desk" yang asli — TANPA menarik
 * sumber ee/ ke dalam program typecheck hono-be. Dua error internal ee
 * (`gov/common.ts:144`, `governance.ts:71`, akibat `tier_id` nullable) adalah
 * urusan typecheck ee sendiri (`ee/desk/tsconfig.json`), bukan hono-be.
 *
 * Runtime TIDAK terpengaruh: Bun melewati target paths `.d.ts` saat resolusi
 * modul runtime, jadi `bun run src/index.ts` tetap memuat ee asli dari
 * workspace. Bukti (bun versi VPS ini): import tree `lib/desk.ts` →
 * `deskExtensions()` = { extendCircuit, provisionerFor, connectorHealthy };
 * dengan stub `.ts` biasa (bukan `.d.ts`) keys menjadi kosong — karena itu
 * file ini WAJIB tetap `.d.ts`. Lihat plan dev 0025 §E1.
 *
 * Hanya `eeDeskExtensions` yang dipakai program hono-be (satu-satunya pemakai:
 * `src/webshim/tree/lib/desk.ts`); ekspor ee lain sengaja tidak dideklarasikan.
 */
import type { DeskExtensions } from "@openhelpdesk/desk";
export declare const eeDeskExtensions: DeskExtensions;
