# DEV-HELPDESK-0013 — Portal /help/* + /desk/* untuk SEMUA user SSO (2 lapis guard)

> Eksekusi: 2026-12-10 · VPS staging = PROD efektif · workdir `/home/marlendo/nathara/nathara-helpdesk`.
> SSOT: `plan/sa_helpdesk_0013_portal_anyuser.md` (baca 1:1) + `plan/dev_helpdesk_0014_fullport.md` (BE = `apps/hono-be`, FE = `apps/web-vite`).
> Status: rencana implementasi — hasil verifikasi ditambahkan di §7 setelah typecheck/test/build.
> NOL migrasi DB, NOL dep baru, NOL nginx/www/env/allowlist, NOL `ee/`, NOL `apps/web/*`/`worker/*`.

## 0. Keputusan DEV (wajib sebelum coding — SA §9.3)

### 0.1 Peran DB portal — TANPA migrasi

Skema `packages/db/src/schema/app.ts:48` mengunci enum `user_role` = `["owner","admin","agent","viewer"]`.
Nilai `requester`/`portal` (saran SA) **TIDAK tersedia**. Pilihan final:

- **Baris portal baru → `role: "viewer"`** (enum sudah ada, bukan `admin`, bukan `agent`).
- **TIDAK ada migrasi enum**, TIDAK ada `UPDATE role` di jalur portal (baris existing role-nya apa adanya).
- Guard A1 **tidak membaca role DB** — ia membaca `session.role`/`session.scope` dari cookie (klaim JWT asli).
  Jadi baris `viewer` tidak bisa menyamar sebagai agen; klaim `admin/HELPDESK` dari IdP tetap dihormati
  (memang admin menurut kontrak). R5/R6 tertutup tanpa skema baru.

### 0.2 Allowlist resource portal (12 key, eksplisit)

```
portal/desk
portal/desk/approvals
portal/desk/history
portal/desk/mine
portal/help
portal/help/article
portal/help/category
portal/help/organization
portal/help/requests
portal/help/requests/new
portal/help/requests/number
portal/help/search
```

Key lain → guard `requireSso` (agen). Key tak dikenal → 404 (bukan fallback portal).

### 0.3 Allowlist action portal (10, eksplisit — R3)

```
help/submitRequest
help/replyToRequest
help/toggleRequestResolved
help/voteArticle
help/portalSignOut
portal/previewAccessAction
portal/submitAccessAction
portal/cancelRequestAction
portal/reportHardwareAction
portal/requestToolAction
```

Sengaja **DITUTUP** untuk portal: `portal/decideAction` (memutus permintaan orang lain = hak approver),
`portal/returnAccessAction`, `portal/startAbsenceAction`, `portal/endAbsenceAction`, seluruh
`help-organization/*` (domain/member org), `portal-login/*` (magic-link mati), `invite/*`, semua
domain agen (`tickets*`, `kb`, `contacts`, `organizations`, `desk-*`, `settings-*`).
Bridge memaksa identitas lewat header `x-sso-user-id`/`x-sso-sub`/`x-sso-email` yang di-`set`
server-side (menimpa nilai client) — identitas tidak pernah dipercaya dari body.

### 0.4 Attachments

Satu endpoint `GET /v1/attachments/:id` menerima dua mode: agen (`admin/HELPDESK`) atau portal
(sesi valid + sub/email). Mode portal wajib lolos cek kepemilikan:
`attachments.messageId → ticket_messages.ticketId → tickets.tenantId + tickets.requesterId == contact.id`
dari email sesi; kalau tidak cocok → **404** (tidak membocorkan eksistensi, R4).

### 0.5 `safeNext`

`/app(/*)`, `/desk(/*)`, `/help(/*)` dipertahankan; `//`, skema, dan path lain → default `/app`.
`next` kosong → `/app` (kontrak lama tidak diubah; PM §10.2 belum mengubah default).

## 1. Diff guard per file:line (target)

### BE — `apps/hono-be/src`

| File | Perubahan |
|---|---|
| `lib/session.ts` (`safeNext` :201-205) | allowlist `/desk`, `/help` + ekspor `isPortalNext()` |
| `lib/verify.ts` (`verifyInner` :364-424) | parameter opsional `enforceRoleScope`; portal = ekstraksi role/scope ASLI tanpa `checkRoleScope`; ekspor `verifySupabaseJwtForPortal`. Kripto JWKS/RS256/iss/exp/skew TIDAK berubah |
| `lib/flow.ts` (`verifyExchange`/`exchangeAuthCode` :198-295) | parameter `portal` untuk memilih verifier; `exchangeAuthCodeForPortal()` |
| `lib/provision.ts` | `provisionPortalUser()` BARU: fail-closed sub/email + tenant + lookup/link, role `viewer`, audit `portal-login`, NOL role guard, NOL `UPDATE role` |
| `middlewares/auth.ts` | `requirePortalSession` BARU (tanpa `isSsoAdmin`); `requireSso` TETAP; `authMode` opsional untuk attachments |
| `routes/auth.ts` | `POST /exchange` bercabang by `isPortalNext(next)`; `GET /portal-me` BARU; `/me` TETAP agen |
| `routes/resources.ts` | guard per-key (portal allowlist vs `requireSso`), tenant portal via `@/lib/tenant`, 404 untuk key tak dikenal |
| `routes/actions.ts` | guard per `(domain,name)` (allowlist portal vs `requireSso`), header identitas paksa |
| `routes/attachments.ts` | guard dua mode + cek kepemilikan mode portal |

### FE — `apps/web-vite/src`

| File | Perubahan |
|---|---|
| `lib/auth.ts` | `fetchPortalMe()` → `GET /v1/auth/portal-me`; `fetchMe()` TETAP |
| `route-tree.tsx` | `requirePortalSession()` BARU; `_desk_portal`/`_help_portal` pakai itu; `_app` TETAP `requireSsoSession` |
| `components/ForbiddenPage.tsx` | copy `email-missing` ("lengkapi email SSO") bila `?reason=email-missing` |
| `components/CallbackPage.tsx` | whitelist `next` FE diperluas `/app|/desk|/help` (selaras `safeNext` BE) |

## 2. Tabel keputusan (SSOT uji — SA §3)

| Subjek | Portal | Agen `/app/*` |
|---|---|---|
| Anonymous (cookie hilang/rusak/expired) | 401 → `/login?next=` | 401 → `/login?next=` |
| SSO random (email asli, non-admin) | 200 | 403 `role-scope/session-guard` |
| Email kosong | 403 `email-missing` (NOL DB, NOL cookie) | 403 `email-missing` |
| Sub kosong | 403 `sub-missing` | 403 `sub-missing` |
| Admin `admin/HELPDESK` | 200 | 200 |
| Disabled / tenant lain | 403 `account-disabled` | 403 `account-disabled` |

## 3. Risiko & mitigasi (SA §7)

- R1 eskalasi sesi portal → `/app/*`: `requireSso` tidak diubah; semua loader/action agen tetap admin-only; FE `_app` tetap `fetchMe`.
- R2 key agen via guard portal: allowlist 12 key eksplisit + 404 unknown key.
- R3 action agen via bridge portal: allowlist 10 action eksplisit; `decideAction` sengaja dikecualikan.
- R4 IDOR: filter tenant + `requesterId == contact.id` di `portal/help/requests*` dan attachments → 404.
- R5/R6 role: `viewer`, NOL `UPDATE role`, cookie membawa klaim asli, HMAC tidak diubah.
- R7 open-redirect: allowlist path internal, tolak `//` + skema, uji `https://evil`/`//evil`/`/etc`.
- R8 copy 403 generik + `reason` berkode, tanpa role/scope yang diharapkan.
- R9 PII: audit `{sub, reason}` saja; `clean()`/`SENSITIVE` tetap; NOL log token/email mentah.

## 4. Batas

Magic-link/demo/Better Auth tetap mati. `portal-auth.ts`, `portal-write.ts`, action portal lama
**TIDAK disentuh** — writer portal masih bergantung pada sesi portal lama yang fail-closed (keputusan
PM 2026-11-26). Addendum ini membuka **lapis sesi/authorization**; penyambungan identitas SSO ke
writer portal (contact identity) tercatat sebagai **open item PM/SA**, bukan diubah di sini.
E2E SSO → dashboard dan write tiket nyata tetap human-only (PM-0009 §6).

## 5. Perintah verifikasi (bun-first, lockfile tidak berubah)

```
bun run typecheck
bun x vitest run --project unit
cd apps/web-vite && bun x vite build       # SATU build sekali jalan
```

## 6. Supply-chain

NOL dep baru → lockfile tidak berubah. Tidak ada `bun install`, `postinstall`, `curl|sh`.

## 7. Hasil verifikasi (2026-12-10)

| Perintah | Hasil |
|---|---|
| `bun run typecheck` | **exit 0** — 25 workspace hijau (termasuk `hono-be`, `web-vite`) |
| `bun x vitest run --project unit apps/hono-be/src/lib/portal-auth.test.ts` | **13/13 pass** |
| `bun x vitest run --project unit` (4 file auth) | **52/52 pass** (portal + verify + provision + flow) |
| `bun x vitest run --project unit` (semua) | 371 pass; 3 suite pre-existing GAGAL di `webshim/tree` (`@/lib/orm-shim` / `react-dom/server` tak resolve di runner) — file/file itu TIDAK disentuh addendum ini |
| `cd apps/web-vite && bun x vite build` | **exit 0** — 143 modul, 1 build sekali jalan |
| `BUILD_ID` | **20261210T033549Z** (mtime UTC `apps/web-vite/dist/index.html`) |
| `dist/index.html` | 1 `<script type="module">`, 0 inline, 0 file `.map`/dot |
| kill-grep better-auth dll. (`web-vite/src` + `hono-be/src`, non-webshim) | 0 hit |
| secret-scan (`VITE_.*ANON`, JWT blob, `BEGIN PRIVATE KEY`, `service_role`) | 0 hit |
| `bun.lock` / `package.json` | TIDAK berubah (NOL dep, NOL install) |

Catatan typecheck: `webshim/tree/lib/tenant.ts` sebelumnya meng-import `eq` dari bare
`drizzle-orm` (0.45.2) sementara `tenants` dari barrel DB (0.45.4) → TS2345 pre-existing.
Diperbaiki satu baris menjadi `await import("@openhelpdesk/db")` — tanpa dep/migrasi.

## 8. Matriks 7 acceptance (SA §8) — status lokal

| # | Kriteria | Status | Bukti / catatan |
|---|---|---|---|
| 1 | Anonymous ditolak (401 → `/login?next=`) | **LOKAL HIJAU** | unit guard: `/portal` + `/agent` tanpa cookie → 401; FE guard melempar redirect; curl E2E human-only |
| 2 | SSO random lolos portal + bisa buat tiket | **AKSES HIJAU / TULIS OPEN ITEM** | unit: non-admin 200 di `requirePortalSession`, 200 `portal-me` (kode), provision `viewer` + audit `portal-login`; 12 key loader & 10 action dibuka. Writer tiket lama masih bergantung `portal-auth` yang fail-closed (§4) — butuh keputusan PM/SA, TIDAK diubah di sini |
| 3 | User sama 403 di `/app/*` + loader/action agen | **LOKAL HIJAU** | unit: `/agent` 403 + audit `role-scope/session-guard`; `requireSso` tidak diubah; `_app` tetap `fetchMe` |
| 4 | Admin lolos portal + seluruh `/app/*` | **LOKAL HIJAU** | unit: cookie `admin/HELPDESK` → 200 keduanya; `/me` admin-only utuh |
| 5 | Email kosong fail-closed | **LOKAL HIJAU** | unit: 403 `email-missing`, 0 insert/update/audit-sukses, log `reason=email-missing` tanpa PII; copy `/403?reason=email-missing` |
| 6 | NOL eskalasi portal → agen | **LOKAL HIJAU** | unit: role baru `viewer`, `UPDATE` existing tanpa `role`/`ssoScope`, `portal/decideAction` + key agen dikecualikan, attachments cek `requesterId`; verifikasi DB nyata human-only |
| 7 | Redirect aman | **LOKAL HIJAU** | unit: `/help`, `/desk`, `/help/requests/new` dipertahankan; `https://evil`, `//evil`, `/etc`, `/settings/*` → `/app`; FE `CallbackPage` selaras |

Gate human yang TIDAK dijalankan: E2E SSO dengan IdP prod, `curl` API langsung di domain,
cek tabel `audit_events`/`users.role`, dan deploy. Sesuai batas SA §8/§9 + PM-0009 §6.
