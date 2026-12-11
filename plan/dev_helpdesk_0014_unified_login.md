# DEV-HELPDESK-0014 — SATU URL `/login`, detect-role pasca-exchange

> Eksekusi: 2026-12-10 · VPS staging = PROD efektif · workdir `/home/marlendo/nathara/nathara-helpdesk`.
> SSOT: `nathara-agents-sub/plan/sa_helpdesk_0014_unified_login.md` (baca 1:1).
> Status: **HIJAU LOKAL** — typecheck 25 workspace, 28/28 unit test, vite build 1× jalan.
> NOL nginx/www/DB/allowlist/env, NOL dep baru, NOL `bun install`, NOL `ee/*`, NOL guard A1/P1, NOL `apps/web/*`/`worker/*`.

## 0. Keputusan implementasi (SA §3.2 opsi-1)

- **Sentinel signed** `__detect__` di cookie `ohd-sso-next` (bukan path). Dibuat di `GET /v1/auth/login` oleh `classifyNext()`, ikut `createSsoFlowCookies()` → HMAC + `state` + 10 mnt, sama persis dengan 3 cookie flow yang sudah ada. Tidak ada cookie/flag keempat, tidak ada decision-cache.
- Klasifikasi: A `/help|/desk...` eksplisit → dipertahankan; B `/app/<deep>` eksplisit → dipertahankan; C absen / `/app` polos / `/app/` / `/` / nilai ditolak → sentinel.
- Exchange: kelas C **memakai verifier portal** (`exchangeAuthCodeForPortal`, kripto identik tanpa guard role) supaya non-admin tidak ditolak sebelum peran diketahui. Provision dipilih dari **klaim** (`isSsoAdmin`) — bukan dari `next`. Tujuan akhir = konstanta `/app/tickets` atau `/help` dari `isSsoAdmin(session.role, session.scope)` sesi yang baru terbit → kebal open-redirect by construction.
- Idempotensi (`state` dipakai ulang + sesi sah) juga menghitung `next` dari sesi existing, bukan gema `/app`.
- Audit: generik admin = `admin-login` (override optional `ProvisionInput.auditReason`); generik non-admin = reason bawaan `portal-login`. Isi audit tetap `{ sub, reason }` — tanpa email/token/code.

## 1. Diff per file:line

### BE — `apps/hono-be/src`

| File | Baris | Perubahan |
|---|---|---|
| `lib/session.ts` | 29, 32-33 | `SSO_DETECT_NEXT`, `SSO_ADMIN_DASHBOARD`, `SSO_PORTAL_DASHBOARD` |
| `lib/session.ts` | 233-241 | `classifyNext()` + `isDetectNext()`. `safeNext()` / `isPortalNext()` / allowlist TIDAK diubah |
| `routes/auth.ts` | 35, 74 | Initiate pakai `classifyNext(c.req.query("next"))` menggantikan `safeNext` |
| `routes/auth.ts` | 113-117 | Exchange: `detect` dari cookie signed; sentinel TIDAK lewat `safeNext`; `portal = !detect && isPortalNext(next)` |
| `routes/auth.ts` | 120-130 | Cabang idempotensi: `next` generik dihitung dari sesi existing |
| `routes/auth.ts` | 154-170 | Kelas C pakai verifier portal; provision by `isSsoAdmin(claims)`; audit `admin-login` |
| `routes/auth.ts` | 178-191 | Objek `session` tunggal → `responseNext` konstanta; urutan clear-flow → cookie sesi dipertahankan |
| `lib/provision.ts` | 32, 36-37 | `auditReason?: string` + `loginReason()` (default reason tidak berubah) |
| `lib/provision.ts` | 127, 179, 205, 268, 320, 346 | 6 audit sukses memakai `loginReason(input, fallback)` |
| `lib/portal-auth.test.ts` | 89-94, 183-244 | Impor helper baru + 4 test: kelas A/B, kelas C, sentinel signed/tamper, konstanta dashboard |
| `routes/auth-unified.test.ts` | baru (293 baris) | 11 test route-level U4–U11, R3, R7 |

### FE — `apps/web-vite/src`

| File | Baris | Perubahan |
|---|---|---|
| `components/CallbackPage.tsx` | 67-72 | Fallback respons tak-valid `/app` → **`/login`** (R9); allowlist FE `^/(app\|desk\|help)` tetap, `settled` flag tetap |
| `components/PublicPages.tsx` | 28-33 | `PortalLoginPage` diberi catatan: redirect kompatibel bookmark, bukan pintu terpisah (logika `replace()` tidak diubah) |
| `route-tree.tsx` | 424-428, 467-471 | `/desk/login` + `/help/login` dipertahankan sebagai 302 kompatibel, diberi catatan "tidak diiklankan"; guard `_app` (A1) + `_desk_portal`/`_help_portal` (P1) TIDAK diubah |

`LoginPage.tsx` tidak diubah: sudah satu tombol "Sign in with Nathara SSO", tanpa input kredensial/magic-link/pilihan peran.

## 2. Matriks U1–U14 (SSOT SA §4)

| # | Subjek | Masuk | next-E | Hasil | Bukti lokal |
|---|---|---|---|---|---|
| U1 | Anonymous | `/help` | — | 401 → `/login?next=/help` | unit `requirePortalSession` 401; guard FE tak diubah |
| U2 | Anonymous | `/app/tickets` | — | 401 → `/login?next=/app/tickets` | unit `requireSso` 401; guard FE tak diubah |
| U3 | Anonymous | `/desk/mine` | — | 401 → `/login?next=/desk/mine` | unit `requirePortalSession` 401 |
| U4 | Admin `admin/HELPDESK` | `/login` | generik | `{next:"/app/tickets"}` → A1 200; `provisionSsoUser`; audit `admin-login` | `auth-unified.test.ts:117` HIJAU |
| U5 | Non-admin | `/login` | generik | `{next:"/help"}` → P1 200; `provisionPortalUser`; `/me` 403 | `auth-unified.test.ts:139` HIJAU + guard test 203-211 |
| U6 | Admin | `/login?next=/help/requests/new` | portal | `{next:"/help/requests/new"}` → P1 200, sesi admin tetap penuh | `auth-unified.test.ts:163` HIJAU |
| U7 | Non-admin | `/login?next=/help/requests/new` | portal | `{next:"/help/requests/new"}` → P1 200 | `auth-unified.test.ts:180` HIJAU |
| U8 | Admin | `/login?next=/app/tickets/42` | agen deep | `{next:"/app/tickets/42"}` → A1 200 | `auth-unified.test.ts:190` HIJAU |
| U9 | Non-admin | `/login?next=/app/tickets/42` | agen deep | 403 `forbidden` + `reason=role-mismatch`, TANPA fallback `/help` | `auth-unified.test.ts:204` HIJAU |
| U10 | Siapa pun | `https://evil`, `//evil`, `/etc/passwd` | jahat | initiate menyimpan sentinel; exchange → `/help` (konstanta internal), tak pernah host luar | `auth-unified.test.ts:223` + `portal-auth.test.ts:185-244` HIJAU |
| U11 | Email SSO kosong | `/login` | apa pun | 403 `forbidden` + `reason=email-missing`, NOL sesi/NOL tulis DB | `auth-unified.test.ts:264` + guard test 213-225 HIJAU |
| U12 | Bookmark | `/help/login`, `/desk/login` | `=/help`,`=/desk` | `PortalLoginPage` → `/login?next=/help\|/desk` → portal 200; tidak ada tautan UI ke keduanya | kode kompatibel utuh; grep §3 → 0 tautan nav; E2E browser human-only |
| U13 | Sesi portal buka `/app/*` | manual | — | FE `/403` + BE 403 `role-scope/session-guard` | guard test 203-211 HIJAU, `requireSso` tak diubah |
| U14 | Sesi admin buka `/help` | manual | — | 200 (lolos P1) | guard test 227-231 HIJAU |

> U1–U3 & U12–U14 diverifikasi di lapis unit/kode; `curl` domain + SSO prod + browser tetap **human-only** (PM-0009 §6). Tidak ada E2E yang dijalankan subagent ini.

## 3. Risiko → mitigasi (SA §5)

- R1 keputusan sebelum exchange → sentinel hanya penanda; peran dibaca dari sesi terbit (test U4/U5).
- R2 open-redirect → `safeNext` tidak melebar; generik mengeluarkan konstanta; U10 hijau.
- R3 sentinel palsu → HMAC + `state` (cookie flow), tamper → 400 `sso_state` (test R3 hijau).
- R4 provision salah jalur → by claim `isSsoAdmin`, portal NOL `UPDATE role`/`ssoScope` (test port lama 271-280 tetap hijau).
- R5 eskalasi sesi portal → A1 exact tak diubah (U13).
- R6 deep-link non-admin → fail-closed 403 eksplisit (U9), copy generik tak menyebut peran.
- R7 loop → `settled` flag FE + `claimState` 1 pintu + TANPA retry; test idempotensi hijau.
- R8 2 pintu login → 0 tautan nav (grep §4); 2 rute kompatibel tetap ada.
- R9 fallback FE `/app` → diubah ke `/login`.
- R10 PII → audit `{sub, reason}`; reason override ialah code tetap; secret-scan 0.

## 4. Verifikasi (bun-first, 1× build)

```
bun run typecheck                                        → exit 0, 25 workspace hijau
bun x vitest run --project unit \
  apps/hono-be/src/lib/portal-auth.test.ts \
  apps/hono-be/src/routes/auth-unified.test.ts           → 2 file, 28/28 pass
cd apps/web-vite && bun x vite build                     → exit 0, 147 modul, SATU build sekali jalan
BUILD_ID                                                 → 20261210T042358Z (mtime UTC dist/index.html)
```

Grep bukti:

```
grep -rn "help/login\|desk/login" apps/web-vite/src
  → 4 hit: 2 definisi rute kompatibel (route-tree.tsx:429,470) + 2 baris komentar (PublicPages.tsx:29-30)
  → 0 hit di komponen nav/copy (LoginPage, AppShell, PortalShell, form)
grep -rEn "better-auth|BETTER_AUTH|bcryptjs|signIn\.email|passport-jwt|SEED_DEFAULT_PASSWORD" \
  apps/web-vite/src apps/hono-be/src --include="*.ts" --include="*.tsx" | grep -v webshim
  → 0 hit
grep -rEn "VITE_.*ANON|eyJhbGciOi|BEGIN PRIVATE KEY|service_role" apps/web-vite/src → 0 hit
git diff --stat -- bun.lock package.json                  → 0 baris (NOL dep, NOL install)
```

## 5. Gate human / batas

TIDAK disentuh: nginx, `www/`, Postgres/DB, env VPS, allowlist IdP, `ee/`, `apps/web/*`, `apps/worker/*`, `compose.yaml`, `docker/`, guard A1/P1, kriptografi JWKS/skew, `bun.lock`.
E2E SSO prod dengan 3 subjek (anon, user SSO, admin), `curl https://help-desk.nathara.ac.id`, dan deploy tetap human/QA-Web. Rollback kering: `git revert` commit ini (tanpa perubahan infra).

## 6. Commit

Satu commit pada branch `main` repo `nathara-helpdesk`: BE (session/auth/provision + test), FE (Callback + komentar kompat), plan ini. Push `main`.

## 7. Addendum — fix regresi admin multi-akses (2026-12-11, commit `2f4af09`)

> Bug human: akun `ardhana332` (admin + akses `CMS,SIMRS,HELPDESK`) login via
> `/login` generik malah mendarat di `/help` (screenshot pill admin di portal).
> Bukan salah pintu: tombol `LoginPage.tsx:66` mengirim `/v1/auth/login` TANPA
> `next` bila query kosong, dan 0 tautan nav ke `/help/login`/`/desk/login`.

**Root cause = (b) klaim multi-scope tak ternormalisasi di cabang detect.**
`routes/auth.ts:153-155` memakai `exchangeAuthCodeForPortal` → `flow.ts:206`
→ `verifySupabaseJwtForPortal` (`verify.ts:494`) → `extractRoleScope`
(`verify.ts:316-325`) yang mengembalikan **string scope mentah**
`"CMS,SIMRS,HELPDESK"` (array/`;`/`|`/`scopes` plural pun digabung jadi satu
string). `isSsoAdmin(claims.role, claims.scope)` (`provision.ts:352`) adalah
exact `=== "HELPDESK"` → **false** → `usePortal=true` → `provisionPortalUser`
+ `responseNext="/help"`. Kontras dengan jalur agen yang memakai
`checkRoleScope` (`verify.ts:353`) yang menormalkan ke `{admin,HELPDESK}` —
itulah sebabnya 0011 lolos tapi 0014 regresi. Sentinel `__detect__` (c) dan
`CallbackPage` tidak bersalah; tidak ada penimpaan sesi (d).

**Bukti:** test reproducer `auth-unified.test.ts:139` (sebelum fix) gagal
`expected { next: '/help' } to deeply equal { next: '/app/tickets' }`.
Log BE live: `docker logs helpdesk-backend` hanya
`[hono-be] ready` + `[hono-be audit code=state-mismatch]` — **NOL**
`sso-auth-reject reason=role-scope/email-missing` → login sukses (audit
`portal-login`, bukan penolakan), konsisten dengan salah klasifikasi peran.
Identitas user (sub/email) TIDAK dicatat/dicetak; log hanya berkode.

**Fix minimal (BE saja, FE + guard A1/P1 TIDAK diubah):**
- `lib/verify.ts:339` — `normalizeAdminClaims(role, scope)` baru: role exact
  `admin` + `extractStringList(scope).some(t => t === "HELPDESK")` (split-then-
  `===`, anti `HELPDESKX`/lowercase), mengembalikan konstanta kanonik.
- `routes/auth.ts:162-198` — cabang generik menormalkan klaim SEKALI lalu
  memakai nilai kanonik untuk **provision, cookie sesi, dan `responseNext`**;
  idempotensi (`:126`) memakai helper sama. `provisionSsoUser` (guardOk) dan
  guard A1 (`isSsoAdmin`) tetap exact → admin multi-akses lolos `/app/tickets`.
  Jalur portal eksplisit tetap membawa klaim asli → admin tetap bisa `/help`
  manual (U14, `auth-unified.test.ts:244`).

**Verifikasi:** `bun run typecheck` 25 workspace exit 0 · 73/73 unit (5 file
auth) · `vite build` 1× exit 0, 148 modul, `BUILD_ID=20261211T033451Z`, hash
asset sama dengan live (`index-Bx-UVt5E.js`) · kill-list grep 0 hit ·
`bun.lock`/`package.json` 0 baris · commit `2f4af09` sudah di-`push` `main`.

**Gate human (tidak dijalankan DEV):** deploy image BE + login SSO prod dengan
`ardhana332` (harus mendarat `/app/tickets`, `/me` 200) + regresi U5/U12/U14
via browser; log audit harus berubah `portal-login` → `admin-login`.
