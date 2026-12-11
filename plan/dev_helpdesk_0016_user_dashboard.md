# DEV-HELPDESK-0016 — Dashboard `/user` + IA Baru Portal Non-Admin

> Eksekusi: 2026-12-11 · VPS staging = PROD efektif · workdir `/home/marlendo/nathara/nathara-helpdesk`.
> SSOT: `nathara-agents-sub/plan/sa_helpdesk_0016_user_dashboard.md` (dibaca 1:1).
> Status: **HIJAU LOKAL** — typecheck 25 workspace, 37/37 unit (3 file), `vite build` 1× jalan.
> NOL nginx/www/DB/migrasi/env/compose/allowlist dependency/`ee/*`, NOL dep baru, NOL `bun install`.

## 0. Keputusan implementasi (SA §5.3 / §10 — DEV kunci)

1. **Opsi-A (disarankan SA)**: `_user` (pathless, tanpa guard, `<Outlet/>`) → `_user_portal` (pathless, **satu** `beforeLoad: requirePortalSession`, `<Outlet/>`) → tiga jalur: `_user_dash` (`UserPortalShell`, hanya `/user`), `_help_portal` (`HelpPortalShell`, `/user/help*`), `_desk_portal` (`DeskPortalShell`, `/user/desk*`). Guard **TIDAK** digandakan di anak (§8-R7). `_user_portal` sengaja `<Outlet/>` bukan shell supaya chrome help/desk tidak bertumpuk dengan chrome dashboard.
2. **`UserPortalShell` membagikan identitas via `PortalViewerContext`** (baru, `PortalShell.tsx:26-28`) — `usePortalViewer()` dipanggil sekali di shell, `UserDashboardPage` membaca context. Dashboard **NOL** `fetchPortalMe()` tambahan.
3. **`PortalSearchBar` di dashboard dihapus** (SA §4.1 opsional): hero dipertahankan fokus pada sapaan + 2 card + 2 kartu menu. Search tetap penuh di `/user/help` + `/user/help/search`.
4. **Satu varian CSS baru**: `.pt-stat-value` (`styles.css:994-997`) — angka besar 40px memakai token `--font-title` yang sudah ada. **NOL token warna baru**, NOL inline style.
5. **Tombol "Lihat →" memakai `<a href>` biasa** (bukan `<Link search={{...}}>`): `?tab=open`/`?tab=solved` dipertahankan persis tanpa menambah `validateSearch` pada rute H5 (NOL perubahan kontrak search).
6. **Redirect kompatibel 13 daun** memakai helper murni `legacyPortalTarget()` (`lib/portal-paths.ts`) — regex hanya `^/(help|desk)(/|$)`, jadi `/user/...` tidak pernah ter-redirect ulang. `searchStr` dibawa apa adanya dari `window.location.search`.
7. **Lanjutan prefix BE (perluasan prefix portal, NOL perubahan logika)**: `help/submitRequest` dan action portal lain mengembalikan redirect `/user/...` supaya `referenceOf()` di H6 mendapat nomor tiket dan tombol **Lacak tiket** di H8 tidak hilang. Key loader BE (`portal/help/requests*`, `portal/desk*`) **TIDAK diubah**.

## 1. Diff per file:line

### FE — `apps/web-vite/src`

| File | Baris | Perubahan |
|---|---|---|
| `lib/portal-paths.ts` | baru (12) | `legacyPortalTarget(pathname, search)` — pemetaan `/help*`/`/desk*` → `/user/*`, anti double-prefix |
| `lib/portal-paths.test.ts` | baru (57) | 4 test: 13 pasangan rute, query dipertahankan, negatif `/user`, negatif agen/`//help` |
| `components/UserDashboardPage.tsx` | baru (100) | `UserDashboardPage`: hero + 2 card angka + 2 kartu menu; satu fetch `?scope=mine` |
| `components/PortalShell.tsx` | 11-28, 91-125, 133-174, 169-174, 198 | `PortalViewerContext`/hook BARU; `UserPortalShell` BARU; brand/nav Help+Desk → `/user*`; `DESK_TABS` di-ID-kan (Katalog/Akses Saya/Persetujuan/Riwayat) |
| `components/HelpPortalPages.tsx` | 556, 640, 663, 760 | ekspor `PortalRequestRow`/`pickField`/`usePortalResource`/`OPEN_STATUSES` (dipakai dashboard, NOL duplikasi literal) |
| `components/HelpPortalPages.tsx` | 212, 234, 247, 286, 306, 321, 344, 356, 365, 403, 407, 425-426, 433, 461, 487, 535, 793, 825, 836-838, 881, 904, 914, 1095 | seluruh `to=`/`action=`/`window.location` FE → prefix `/user`; `referenceOf` regex → `/\/user\/help\/requests\/(\d+)/` |
| `components/DeskPortalPages.tsx` | 5-6, 49, 31-35, 80-83, 91-98, 111, 128-129, 150-154 | target `/user/desk/mine` + `/user/help/requests/new`; copy EN → ID (Permintaan Akses Layanan, Lihat akses saya/Lihat permintaan/Minta akses, Minta alat baru, dll.) |
| `components/PublicPages.tsx` | 16, 49, 77, 81, 84-86 | Widget handoff → `/user/help/search`; H8 tombol → `/user/help/requests/$number` + `/user/help/requests` + `/user/help`; copy "Kembali ke Bantuan" |
| `components/CallbackPage.tsx` | 66-73 | allowlist FE `next` → `^/(app\|user\|desk\|help)(\/|$)`; fallback tetap `/login` |
| `components/ResourcePage.tsx` | 17-19 | fallback loader key path desk → `/user/desk` (key BE tetap `portal/desk/...`) |
| `styles.css` | 994-997 | `.pt-stat-value` (angka dashboard) |
| `route-tree.tsx` | 2-5, 17-20, 38-39 | header + import `UserPortalShell`, `UserDashboardPage`, `legacyPortalTarget` |
| `route-tree.tsx` | 421-581 | `_user`/`_user_portal`/`_user_dash` + `userRoot`, 9 rute `/user/help*`, 4 rute `/user/desk*`, 13 redirect daun, 2 login kompat (`next=/user/...`) |
| `route-tree.tsx` | 638-658 | `routeTree` — redirect didaftarkan SEBELUM layout baru |

### BE — `apps/hono-be/src` (HANYA perluasan prefix portal)

| File | Baris | Perubahan |
|---|---|---|
| `lib/session.ts` | 33-34 | `SSO_PORTAL_DASHBOARD = "/user"` (generik non-admin, ganti `/help`) |
| `lib/session.ts` | 213-217, 225, 251-256 | `isInternalNext` → `^/(app\|user\|desk\|help)(\/|$)`; `isPortalNext` → `^/(user\|desk\|help)(\/|$)`; `safeNext` fallback TETAP `/app` |
| `routes/auth.ts` | 116-118, 160-161 | komentar klasifikasi: `/user*` ikut portal; generik → `SSO_PORTAL_DASHBOARD` |
| `lib/portal-auth.test.ts` | 141-195, 246 | kasus `safeNext("/user")`, `isPortalNext("/user/help/requests")`, `//user`+`https://evil` ditolak, `/app` false, konstanta `/user` |
| `routes/auth-unified.test.ts` | 140-142, 184-222, 291, 327, 368, 377 | ekspektasi dashboard generik → `/user`; eksplisit `/help`/`/help/requests/new` TETAP dipertahankan (kompat) |
| `webshim/tree/app/help/actions.ts` | 30, 73, 92-95, 106, 124, 130, 149, 169 | redirect/revalidate action portal → prefix `/user` (tanpa mengubah logika) |
| `webshim/tree/app/help/(portal)/organization/actions.ts` | 26, 43, 60, 80, 91 | redirect action organisasi → `/user/help/organization?...` |
| `webshim/tree/app/desk/session.ts` | 52 | `requireEmployee()` → `/login?next=/user/desk` |
| `webshim/tree/app/desk/login/actions.ts` | 17 | sign-out → `/user/desk` |

**TIDAK diubah**: `apps/web/*`, `apps/worker/*`, `packages/*`, `ee/*`, nginx/www, env, compose, DB/migrasi, `KNOWN_RESOURCE_KEYS`, `routes/resources.ts`, guard A1 (`_app`) dan P1 (`requirePortalSession` tubuh fungsi), magic-link/seed demo.

## 2. Tabel rute lama → baru (SSOT §3.2)

| # | Lama | Baru | Guard | Bukti |
|---|---|---|---|---|
| U0 | — | `/user` (dashboard) | P1 | `route-tree.tsx:445-449` |
| H0-H8 | `/help`, `/help/search`, `/help/articles/$slug`, `/help/categories/$slug`, `/help/organization`, `/help/requests`, `/help/requests/new`, `/help/requests/$number`, `/help/requests/submitted` | `/user/help…` | P1 (warisan) | `route-tree.tsx:459-505` |
| D0-D3 | `/desk`, `/desk/mine`, `/desk/approvals`, `/desk/history` | `/user/desk…` | P1 (warisan) | `route-tree.tsx:515-534` |
| L1/L2 | `/desk/login`, `/help/login` | `PortalLoginPage next=/user/desk` + `/user/help` | publik | `route-tree.tsx:572-581` |
| Redirect 13 | `/help*` + `/desk*` | 302 ke padanan `/user/*`, sub-path + query utuh | NOL guard | `route-tree.tsx:543-567` |

## 3. Isi dashboard (sumber angka — §4)

- Fetch TUNGGAL: `usePortalResource("/resource/portal/help/requests?scope=mine")` (`UserDashboardPage.tsx:30-32`) — key sama dengan `HelpRequestsPage.mine` (`:776`). NOL fetch `organization`, NOL fetch `portal/desk*`, NOL key baru.
- Rumus (impor `OPEN_STATUSES` + `pickField` dari `HelpPortalPages`, `:760/:640/:663`):
  - `diproses = rows.filter(r => OPEN_STATUSES.has(r.status)).length` — `OPEN_STATUSES = {new, open, waiting, on_hold}` (`:34`)
  - `selesai = rows.filter(r => r.status === "resolved" || r.status === "closed").length` (`:35-37`)
  - Status tak dikenal → `statusOf` fallback tone `open` → masuk `diproses` (konsisten H5).
- 0 tiket → dua card menampilkan `0`; kartu menu tetap penuh. Loading `Memuat tiket…`; error `Ringkasan tiket tidak tersedia. Coba muat ulang.` + `Muat ulang`.
- Angka **tidak** memasukkan tiket organisasi (R6).

## 4. Bukti grep 0-hit (§8-R4/R9)

```
grep -rn '"/help\|"/desk\|to="/help\|to="/desk' apps/web-vite/src \
  | grep -v route-tree.tsx | grep -v portal-paths.test.ts
→ 0 HIT   (prefix lama HANYA di definisi 13 redirect + 2 login kompat + test)

grep -r "Permintaan Saya\|Submit a request\|My requests\|Request access\|Welcome to the service" apps/web-vite/src
→ 0 HIT
```

## 5. Allowlist / default login / test (§7.2)

| Permukaan | Sebelum | Sesudah |
|---|---|---|
| FE `CallbackPage:72` | `^/(app\|desk\|help)(\/|$)` | `^/(app\|user\|desk\|help)(\/|$)`; fallback `/login` tetap |
| BE `isInternalNext` | `^/(app\|desk\|help)(\/|$)` | `^/(app\|user\|desk\|help)(\/|$)`; fallback `safeNext` `/app` tetap |
| BE `isPortalNext` | `^/(desk\|help)(\/|$)` | `^/(user\|desk\|help)(\/|$)` (`/app` tetap false) |
| Default generik non-admin | `SSO_PORTAL_DASHBOARD = "/help"` | `= "/user"` (idempotensi + exchange + U10, U5, R7) |
| Test | `portal-auth.test.ts`, `auth-unified.test.ts` | kasus `/user` ditambah; eksplisit `/help*` tetap diharapkan kompat |

## 6. Verifikasi (bun-first, sekali jalan)

| Perintah | Hasil |
|---|---|
| `bun run typecheck` | **exit 0** — 25 workspace hijau (termasuk `hono-be`, `web-vite`) |
| `cd apps/web-vite && bun x vite build` | **exit 0** — 150 modul, 1 build sekali jalan |
| `BUILD_ID` | **20261211T071758Z** (mtime UTC `apps/web-vite/dist/index.html`) |
| bundle | `index-9YRCxtjA.js` 407.09 kB (gzip 125.13 kB), `index-DQr1bn5f.css` 59.07 kB |
| `bun x vitest run --project unit <3 file>` | **37/37 passed** (3 file), 0 gagal |

Catatan: Context7 dipanggil lebih dulu untuk API TanStack Router tetapi kena **monthly quota exceeded**, jadi keputusan layout/redirect mengikuti pola kode existing (`redirect({ href })` dengan query string sudah dipakai di `route-tree.tsx` warisan 0014) + tipe lokal `@tanstack/react-router@1.171.0`. Tidak ada library baru.

## 7. Matriks 8 acceptance (SSOT §9 — status lokal)

| # | Acceptance | Status lokal / bukti |
|---|---|---|
| 1 | Anon → 401 `/login?next=` di `/user`, `/user/help`, `/user/help/requests`, `/user/desk`, `/user/desk/mine`; anon loader portal 401 | `requirePortalSession` TIDAK diubah, kini dipasang sekali di `_user_portal` (`route-tree.tsx:433-438`). E2E browser human/QA (tidak dijalankan DEV) |
| 2 | User SSO non-admin generik mendarat `/user` 200; sapaan + 2 card + 2 menu; `portal-me` 200; `/me` 403 | `SSO_PORTAL_DASHBOARD="/user"` + `CallbackPage` allowlist + 37 test hijau; `UserDashboardPage.tsx:28-99` |
| 3 | Angka card = hitungan tab H5 (0/1/5 tiket; diproses↔selesai) | Satu rumus `OPEN_STATUSES` dipakai bersama (`:760`, `UserDashboardPage:34-37`), NOL duplikasi literal; verifikasi data human/QA |
| 4 | Menu Bantuan/Desk 200; CTA katalog ke `/user/desk/mine` atau `/user/help/requests/new` | `PortalShell:104-111`, `DeskPortalPages:128-129,154`; label Desk ID (`PortalShell:169-174`) |
| 5 | Prefix lama 302 ke `/user/*` (query utuh), NOL 404, NOL tautan UI lama | 13 redirect + helper murni; `portal-paths.test.ts` 4/4 hijau; grep R4 = 0 |
| 6 | Anak baru 200 (`search`, `articles`, `categories`, `submitted`, `approvals`, `history`) | 9 rute help + 4 desk di `route-tree.tsx:459-534`, guard warisan P1 |
| 7 | Admin `admin/HELPDESK` buka `/user`, `/user/help/requests`, `/user/desk/mine` → 200; `/app/tickets` tetap 200 (U14) | P1 tanpa role/scope TIDAK diubah; A1 `/app` TIDAK disentuh; U14 test eksplisit tetap hijau |
| 8 | NOL regresi `/app/*`, guard A1, loader/action agen; copy EN Desk bersih; grep sisa prefix 0 | grep R4/R9 = 0; `/app/*` + `_app` + `SSO_ADMIN_DASHBOARD` tidak diubah; 37/37 unit hijau |

> E2E browser (login SSO nyata, 3 subjek, angka tiket) tetap **human/QA** — DEV tidak menjalankan Playwright/browse dan tidak menyentuh VPS nginx/www/DB.

## 8. Risiko & mitigasi (§8)

- **R1 bookmark** — 13 redirect 302, query dipertahankan; 2 login kompat ke `/login?next=/user/...`; `safeNext` lama tetap terima `/help`/`/desk`.
- **R2 double prefix** — regex `^/(help|desk)(/|$)`; uji negatif `/user*` → `null` (`portal-paths.test.ts:41-50`).
- **R3 allowlist** — FE+BE diubah bersama; `//user`, `https://evil`, `/etc/passwd` → fallback; `/app` bukan portal.
- **R4 tautan terlewat** — grep 0-hit di luar definisi redirect + test.
- **R5 angka beda** — `OPEN_STATUSES` diimpor, bukan disalin.
- **R6 privasi org** — dashboard hanya `scope=mine`.
- **R7 shell ganda** — guard sekali di `_user_portal`; viewer via context (NOL fetch kedua di dashboard).
- **R8 admin** — P1 tanpa role; A1 utuh.
- **R9 copy** — grep 0-hit; tab/CTA Desk di-ID-kan, `Tiket Saya`/`Ajukan Tiket` dipertahankan verbatim.

## 9. Catatan

- Commit pesan: `feat(portal): dashboard /user + migrasi prefix portal /help /desk ke /user`.
- Tidak ada perubahan `bun.lock`, `package.json`, env, atau dependency.
- Tidak ada migrasi DB / DDL / data; tidak ada `DROP/DELETE/UPDATE`.
