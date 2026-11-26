# DEV-HELPDESK-0001 — Laporan Implementasi Rebrand + SSO + Deploy-prep

> Workdir: `/home/marlendo/nathara/nathara-helpdesk` (repo fork Open HelpDesk v0.2.3, AGPL-3.0-only)
> Atasan: `pm_helpdesk_0001_rebrand_sso_deploy.md` (§12 Keputusan PM 2026-11-26, mengikat)
> + `sa_helpdesk_0001_rebrand_sso_analysis.md` (§3 kill-list 20 item, §4 SSO, §6–§10)
> + `sec_helpdesk_0001_supplychain.md` (verdict GO DENGAN SYARAT)
> Tanggal: 2026-11-26. Bahasa: Indonesia. TANPA nilai secret di laporan ini.
> Catatan lokasi: instruksi DEV melarang edit lintas workdir, sehingga laporan
> ini ditulis di workdir code (`DEV_HELPDESK_0001_*.md`) — mohon PM pindahkan
> ringkasannya ke `plan/` sesuai kebutuhan.

## 0. SOP Transisi Defect

Tidak ada defect Testeriva berstatus OPEN pada project HELPDESK
(`19c423c5-1e0a-444b-ab90-95a63e616a93`, hasil `qep_list_defects status=OPEN` → 0).
SOP OPEN→IN_PROGRESS tidak memiliki target; implementasi langsung pada scope
PM-0001. Setelah build hijau + QA PASS → transisi FIXED→READY_FOR_RETEST oleh
pemegang defect.

## 1. Supply-chain (SEC §2–§3)

- Pre-exec scan (sebelum `bun install`): `curl|wget …|sh`, miner/exfil, `eval(`
  dari network, hooks `postinstall/preinstall/prepare` → **0 temuan baru**
  (konsisten dengan audit SEC BERSIH).
- `bun install` HANYA dari allow-list SEC (bun 1.4.4, 368 packages). `better-auth`
  **0 hit di `bun.lock`** (ter-uninstall total dari `apps/web` + `packages/auth`).
- `bun audit`: temuan tertinggi justru memperkuat kill-list — `better-auth@1.7.3`
  membawa **CRITICAL** (OAuth state → Magic Link, GHSA-965c-763c-88jm) + HIGH
  (OAuth Proxy, GHSA-r4xp-prcw-77qf). Sudah di-uninstall; tidak tersisa di lock.
  Sisanya low/moderate pada rantai dev (mcp/vitest/esbuild) — tanpa malicious,
  tanpa typosquat, tanpa dependency baru.
- Diff lockfile: `bun.lock` baru hasil migrasi mekanis `pnpm-lock.yaml` (bun
  menyalin `pnpm.overrides`→`overrides` + workspace ke `package.json`, nilai
  identik). Versi kritis sesuai allow-list: `next 16.3.4`, `drizzle-orm 0.45.2`,
  `bullmq 6.3.4`, `ioredis 6.0.0`, `postgres 3.4.9` (dalam `^3.4.5`),
  `drizzle-kit 0.31.10` (dalam `^0.31.0`). **Tidak ada upgrade major / dependency
  baru** → tidak butuh approval PM+human.
- Pindai SQL berisiko PG18
  (`USING|COLLATE|GIN|pg_trgm|FOR UPDATE|LISTEN|NOTIFY` di 30 migrasi + `sql/`):
  hanya `USING btree` (aman di PG18). **Tidak ada SQL/config bermasalah**
  (PG17→18, Redis8→7 kompatibel versi: BullMQ 6 dukung Redis ≥6.2).
- Perintah aman dipakai (bun-first, TANPA pnpm/npm/npx): `bun install`,
  `bun x drizzle-kit --help`, `bun --filter … typecheck/build`,
  `bun x vitest run …`, `bun --filter @openhelpdesk/db db:generate|check:migrations`.

## 2. Kill Better Auth + demo + magic-link (SA §3 butir 1–16+20) — SELESAI

| # SA | Tindakan | Bukti |
|---|---|---|
| 1,20 | `better-auth` di-uninstall dari `apps/web/package.json` + `packages/auth/package.json`; `packages/auth/src/index.ts` → stub (tanpa dependensi auth); `seed.ts` → fail-fast | grep package.json 0 hit; bun.lock 0 hit |
| 2,3 | Seed demo dimatikan: `SEED_DEMO=false` eksplisit di `compose.prod.yaml` (3 service); Dockerfile migrate tanpa branch seed; stub `seed.ts` fail-fast | — |
| 4 | `api/auth/[...all]/route.ts` DIHAPUS; diganti `/api/auth/login\|callback\|logout` (SSO) | build hijau |
| 5,7 | `/login` baru (tombol SSO saja) + `login-form.tsx` tanpa password; `auth-client.ts` DIHAPUS | typecheck 0 |
| 6 | `lib/session.ts` REPLACE: `resolveAgent` via cookie sesi SSO `ohd-sso` → tenant → `app.users` by id; signature + `isManager`/`requireManager` dipertahankan | typecheck 0 |
| 8,9,10,11 | `portal-auth.ts` → stub fail-closed (`getPortalTenant/requireOrgAdmin→notFound`, `getPortalContact→null`, penerbit token→throw); `help/auth`, `desk/auth`, `help/login`, `desk/login` → 404/throw; `api/v1/portal/auth/*` → 410; `api/v1/auth/*` (mobile) → 410; `device-auth.ts` → stub fail-closed; `help/actions.requestMagicLink` → throw; `invite/*` tanpa password (aktivasi via token HMAC + SSO) | grep 0 hit |
| 12 | Mobile MO-xx + `device_sessions/device_auth_codes` NON-AKTIF fase-1 (fail-closed) | typecheck 0 |
| 13 | `packages/rules/src/csat.ts`: `BETTER_AUTH_SECRET` → `CSAT_SECRET` (fallback `ENCRYPTION_KEY`), throw bila kosong | grep 0 hit |
| 14 | `packages/crypto/src/index.ts`: fallback `BETTER_AUTH_SECRET`/dev-key DIHAPUS; tanpa `ENCRYPTION_KEY` ≥16 char → FAIL-FAST (kecuali dev); `siem.ts` + `invite-token.ts` (`INVITE_TOKEN_SECRET`) sama | grep 0 hit |
| 15 | Kunci magic-link DIHAPUS dari `en.ts` + 24 bahasa (22 kunci: `login.magic*`, `sendLink`, `sent*`, `emailSubject/Body`, `contactAuthMagicLink`, password/invite lama); copy SSO baru hanya en (fallback) | typecheck 0 |
| 16 | `docker/Dockerfile` rewrite total ke bun (base `oven/bun`, TANPA `npm i -g pnpm`); CMD migrate+rls SAJA; `SEED_DEMO=false` eksplisit | — |
| 17 | `apply-rls.ts` + `sql/rls.sql` + `withTenant()` KEEP (RLS internal, bukan Supabase) | — |
| 18 | `ingress-auth` KEEP + rotasi via file VPS (komentar, tanpa nilai) | — |
| 19 | `ee/` TAK TERSENTUH (git status `ee/` bersih) | verifikasi §5 |

Verifikasi kill:
- `grep -r "better-auth\|BETTER_AUTH_SECRET" apps/web/src packages/auth/src` → **0 hit** ✅
- `grep -ri "magic-link\|magic_link\|demo-openhelpdesk\|acme.example" apps/web/src` → **1 hit tersisa**:
  `settings/email/page.tsx:68 case "magic_link"` — label untuk **data log historis**
  (`MailKind` union di `packages/mail`, kontrak data terkunci scope PM; bukan jalur
  login). Pengecualian terdokumentasi, bukan temuan baru.
- Pengecualian kill-2 di `packages` (bukan jalur login deploy, tak di-bundle web):
  enum DB `contact_auth_method` + default `magic_link` (model data terkunci — ubah =
  migrasi destruktif, DILARANG scope); `MailKind`; seed demo (`db/seed/*`, tak
  dijalankan di deploy); `smoke/helpers` (test-only).

## 3. Adapter SSO `apps/web/src/lib/sso/*` (SA §4, pola tiru HSE — tanpa `ee/`, tanpa dep baru)

- `config.ts` — env-driven penuh (PM §12): `SUPABASE_URL` (default nilai resmi PM),
  `SUPABASE_JWKS_URL` / `SUPABASE_JWT_ISSUER` / `SUPABASE_JWT_AUD` WAJIB (FAIL-FAST
  jelas bila kosong; DILARANG hardcode iss/aud; `service_role` tidak disebut di
  mana pun). Nama klaim via `SSO_ROLE_CLAIM`/`SSO_SCOPE_CLAIM` (default `role`/`scope`).
- `verify.ts` — RS256 manual (`node:crypto`, tanpa dep baru): tolak non-RS256 →
  JWKS fetch + **cache 10 mnt memori proses** (bukan cache decision) → 1x retry
  `kid` tak dikenal → cek `iss`+`aud`(exact)+`expiry` (skew ≤60 dtk) → guard exact
  `admin`+`HELPDESK` (→ `SsoAccessDeniedError` 403).
- `flow.ts` — authorize OIDC/PKCE S256 + state (cookie httpOnly 10 mnt) → tukar
  code via `${SUPABASE_URL}/auth/v1/token?grant_type=pkce` (anon key publik).
- `session.ts` — cookie sesi app `ohd-sso` HMAC (`SSO_SESSION_SECRET`, fallback
  `ENCRYPTION_KEY`), `httpOnly/SameSite=Lax/Secure`, **sliding ≤24 jam**; logout =
  hapus cookie; revoke = expiry pendek IdP (tanpa denylist DB, keputusan PM).
- `provision.ts` — upsert `app.users` by `supabase_sub`: sub dikenal → pakai;
  email dikenal → tautkan sekali; baru → HANYA klaim admin/HELPDESK (`admin`,
  `active`, tenant `helpdesk`); email kosong → tolak; tiap login → audit
  `audit_events` (`sso.login.success/denied`, best-effort).
- Routes: `/login` (tombol SSO), `/api/auth/login|callback|logout`, guard
  `admin/HELPDESK` di `app/app/layout.tsx` (`forbidden()` → `app/app/forbidden.tsx`,
  403 jelas "hubungi admin HelpDesk"), portal fase-1 nonaktif. `notFound()` portal
  = 404 fail-closed (tanpa halaman anonim bocor).
- Test: `sso.test.ts` (5 passed — guard exact + codec sesi + tamper) ✅

## 4. Drizzle (SA §6)

- Schema `app.users` +3 kolom aditif: `supabase_sub text`, `sso_last_login_at`,
  `sso_scope`.
- Migrasi baru `drizzle/0030_whole_millenium_guard.sql` (aditif SAJA: 3×
  `ADD COLUMN` + `CREATE UNIQUE INDEX users_supabase_sub USING btree`) —
  **30 migrasi applied TIDAK disentuh** ✅
- `bun --filter @openhelpdesk/db db:generate` ✅, `check:migrations` ✅
  (31 migrasi sinkron — script `check-migrations.mjs` dikonversi `pnpm exec`→`bun x`).
- `db:migrate` + `db:rls` **BELUM dijalankan — STOP + ESKALASI** (lihat §7.1).
- `DROP SCHEMA auth` + hapus `device_sessions/device_auth_codes` **DITUNDA**
  (tidak ada dalam migrasi aktif): syarat PM §12 (backup `pg_dump` dulu) belum
  dapat dipenuhi tanpa DevOps; bila ragu STOP — saya STOP di sini, eskalasi ke
  PM/DevOps. Tabel auth lama tetap ada tetapi **tak lagi dipakai siapa pun**
  (seluruh impor `@openhelpdesk/auth` di web diputus; stub tanpa ekspor).

## 5. Rebrand → Nathara HelpDesk (SA §9)

- `Open HelpDesk` → `Nathara HelpDesk`: 223 copy dictionaries (25 bahasa) +
  title metadata, footer/powered-by (portal link → `help-desk.nathara.ac.id`),
  `auth-card`, `brand-icons` (key `openhelpdesk` internal dipertahankan),
  OpenAPI title → `Nathara HelpDesk API`, smoke spec + `app-icon.test`.
- Domain/produk: widget snippet, portal CNAME contoh, MCP contoh URL, origin
  OpenAPI, `MAIL_FROM` default, nama file export, placeholder SIEM →
  `help-desk.nathara.ac.id` / `nathara-helpdesk`.
- Dikecualikan (keputusan PM/SA): license header AGPL + git history + `ee/` +
  identifier internal `@openhelpdesk/*` + ikon key + skema SCIM + dev fallbacks
  + seed desk (tak dijalankan).
- Copy SSO baru di `en.ts` + fallback (tanpa 30-bahasa penuh — scope susulan SA).

## 6. Storage R2 + Worker + Compose (SA §8, §10)

- `packages/storage` + `apps/web/src/lib/storage`: R2 `nathara-helpdesk`
  (`S3_REGION=auto`, `forcePathStyle` kompatibel R2, auto-create HANYA token FULL —
  create bucket = human); **hapus default `localhost:9010`/`openhelpdesk`** →
  FAIL-FAST bila env kosong ✅. Acuan `http://storage:9000` dihapus dari compose.
- Worker: **tanpa ubah kode** — koneksi env-driven (`REDIS_URL`/`DATABASE_URL`
  sentral via file VPS, S3 R2). AI non-aktif aman: `reindexEnabledWorkspaces`
  skip tanpa provider (`continue`), `sweepDeflections` tabel-lokal
  (verifikasi baca kode `ee/ai`) — queue `ai-*` idle tanpa crash.
- `docker/compose.prod.yaml` (baru): app SAJA (`web`+`worker`+`migrate`), network
  external `staging-shared`, `SEED_DEMO=false` di semua service, env deploy
  (`BASE_DOMAIN`, `DEFAULT_TENANT_SLUG=helpdesk`, `MAIL_FROM`) — kredensial via
  file VPS. Root `compose.yaml` (dev upstream) dibiarkan untuk dev lokal.
- `.env.example`: blok SSO/R2/mobile-nonaktif/AI-unset + peringatan deploy
  (tanpa nilai asli).
- Scripts root + `worker` + `db` + `auth` dikonversi ke bun (`turbo` tak lagi
  dipakai — padanan `bun --filter` tersedia; alasan eksplisit tercatat di sini).

## 7. Blocker / Eskalasi (butuh PM + human/DevOps — DILARANG agent)

1. **DB + role sentral BELUM ADA** (STOP migrate): cluster `staging-postgres-18`
   Up healthy + `pg_isready` OK, tetapi `helpdesk` dan `helpdesk_app` TIDAK ADA
   (daftar DB: postgres/template/safe_campus/uqmp/hse/simrs). Minta DevOps:
   `CREATE DATABASE helpdesk` + `CREATE ROLE helpdesk_app` + kredensial via file
   VPS (`~/staging/docker/.env`, chmod 600) → DEV lanjut `db:migrate` + `db:rls`.
2. **Redis sentral BELUM jalan**: `staging-redis` terdefinisi di compose sentral
   tetapi container tidak ada (hanya `hse-redis` milik hse — JANGAN pakai).
   Minta DevOps up-kan `staging-redis` (+ rabbitmq bila dipakai) → DEV uji
   `queues.test.ts` integrasi + worker.
3. **R2 bucket `nathara-helpdesk` create = human** (DILARANG agent; token FULL).
4. **Callback allowlist + kontrak JWT final** (`SUPABASE_JWKS_URL`,
   `SUPABASE_JWT_ISSUER`, `SUPABASE_JWT_AUD`, nama klaim) dari PM Production —
   isi via file VPS; adapter sudah env-driven (tanpa karangan).
5. **`DROP SCHEMA auth`** menunggu `pg_dump` DevOps (syarat PM §12).
6. **SMTP resmi vs `console` sementara** — keputusan human (saat ini `console`).
7. Next 16 + bun: **build hijau** (bukan blocker).

## 8. Bukti hijau (kode)

- `bun install` ✅ (368 packages, allow-list; `bun.lock` tanpa `better-auth`)
- `bun audit` ✅ (tanpa malicious; 1 CRITICAL+HIGH better-auth → sudah di-uninstall)
- SQL PG18 scan ✅ (hanya `USING btree`, aman)
- `typecheck`: web + db + crypto + rules + auth + storage + mail + config +
  openapi + worker + ui → **exit 0 semua** ✅
- `bun --filter @openhelpdesk/web build` → **exit 0** ✅ (semua routes termasuk
  `/api/auth/*`, `/login`, `/forbidden` terdaftar)
- `queues.test.ts` 7 passed ✅, `sso.test.ts` 5 passed ✅
- Unit suite penuh: **22 files, 252 tests passed** ✅
- `db:migrate` / `db:rls` / uji BullMQ Redis 7 / `curl help-desk` + SSO end-to-end:
  **menunggu infra §7.1–7.2** (DevOps) — DILARANG deploy oleh DEV; tidak ada
  perubahan Supabase prod; tidak ada nilai secret di file/log.
