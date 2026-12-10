# DEV-HELPDESK-0014 — FULL PORT: NOL PageStub, 67 rute fungsional (HIJAU LOKAL)

> Eksekusi: 2026-12-10 · VPS staging = PROD efektif · Bun 1.4.4 · workdir `/home/marlendo/nathara/nathara-helpdesk`.
> SSOT: `plan/dev_helpdesk_0011_vite_react_router.md` §4 (66 rute) + `plan/sa_helpdesk_0010_vite_analysis.md` (port penuh bertahap, pin tetap) + `plan/dev_helpdesk_0012_scaffold.md` + `plan/dev_helpdesk_0013_portclean.md` + `pm_0008`/`pm_0009` (guard `admin/HELPDESK`, SSO Model B edge tetap).
> Status: **HIJAU LOKAL** — seluruh halaman yang sebelumnya `PageStub` kini memuat data nyata dari BE Hono dan menulis lewat action bridge original. Komponen `PageStub.tsx` **dihapus**. TIDAK ada nginx/www/DB write, TIDAK ada cutover/clean, TIDAK ada dep baru.

## 0. Vonis

`/app/desk` dan 54 halaman stub lainnya tidak lagi menampilkan "Konten fungsional dipindah bertahap". Tiap rute sekarang: (a) guard client via `/v1/auth/me`, (b) fetch same-origin `GET /v1/loaders/resource/<key>` yang memanggil helper `@/lib/*` asli atau query Drizzle tenant-scoped di BE, (c) form yang memanggil `POST /v1/actions/<domain>/<name>` — 118 action bridge yang sudah ada, tanpa business logic ditulis ulang. `grep -rn "PageStub\|dipindah bertahap" apps/web-vite/src` → **0 hit**.

## 1. Before → After (rute)

| Grup | Before (stub) | After (fungsional) |
|---|---|---|
| Publik | `/widget` stub | `WidgetPage` — pencarian artikel → `/help/search?q=` |
| `/app/*` | `/app/contacts`, `contacts/$id`, `kb`, `kb/$id`, `organizations`, `organizations/$id`, `reports` | loader `contacts`, `contacts/id`, `kb`, `kb/article`, `organizations`, `organizations/id`, `reports` + form `contacts/*`, `kb/*`, `organizations/*`; reports menampilkan heatmap jam×hari + volume/kanal/agen/CSAT dari `getReportData` asli |
| `/app/desk/*` | `desk`, `apps`, `config`, `hardware`, `licences`, `lifecycle`, `people`, `people/$id`, `requests`, `requests/$id`, `reviews`, `shadow` | loader `desk`, `desk/*` (`deskNavCounts`, `accessQueue`, `catalogueAdmin`, `hardwareInventory`, `peopleDirectory`, `personProfile`, `accessRequestDetail`, `getDeskConfig`) + form `desk-apps/*`, `desk-config/*`, `desk-hardware/*`, `desk-people/*`, `desk-requests/*` |
| `/app/settings/*` | 21 halaman stub | loader `settings/*` (tabel tenant-scoped: apiKeys/webhooks, automationRules, csatResponses, mailboxes/emailSettings, ticketFields/forms, users/teams, ssoAuthEvents, auditEvents, slaPolicies/businessHours, whatsappSettings, …) + form action domain `settings-*` |
| Tiket | `tickets/$number` minimal, `tickets/new` stub, `tickets/views/new` stub | detail: reply/note, **lampiran R2** (`input name="files"` → `sendReply` → `storeFilesOnMessage`, unduh `/v1/attachments/:id`); new: `createTicket`; views/new: `createView` |
| Portal `/desk/*` | 4 stub + login stub | loader `portal/desk*` (`portalCatalogue`, `myAccess`, `pendingApprovals`, `absencePanel`, `decisionHistory`) + form `portal/*`; login → `/login?next=` (magic-link mati) |
| Portal `/help/*` | 8 stub + login stub | loader `portal/help*` (`listPublishedCategories`, `getPublishedArticle`, `getCategoryWithSections`, `searchArticles`, `getModuleOptions`, `listContactRequests`, `getContactRequest`, `getOrgAdminOrg`, `listOrgDomains`, `listOrgMembers`) + form `help/*`; `submitted` = halaman konfirmasi nyata |
| Tidak diubah | `/`, `/login`, `/auth/callback`, `/403`, `/invite/$token`, `/onboarding` | guard/SSO edge identik; invite+onboarding tetap fail-closed (keputusan SA) |

Jumlah path di `route-tree.tsx`: **67** = 66 rute Next lama + 1 `/app` index redirect (sudah ada di HEAD `e22f0e2`). TIDAK ada URL baru/dihapus.

## 2. Perubahan BE (semua di `apps/hono-be`, tanpa dep baru)

- `src/routes/resources.ts` (baru): `GET /v1/loaders/resource/*` — wildcard agar key namespaced (`settings/api`, `portal/help/article`) tetap 1:1. `requireSso` + `runWithWebContext`; `SPECIAL` memanggil helper asli; `TABLE_SETS` memakai `withTenant()` + raw identifier (kolom `secret|password|token|hash|verifier|credential|…` **disaring** sebelum JSON). Guard redirect diterjemahkan `{redirect}`, 404/403/500 seragam; error hanya mencatat nama kelas.
- `src/routes/attachments.ts` (baru): `GET /v1/attachments/:id` — verify tenant + stream R2 `getAttachmentBody`, `cache-control: private, no-store`.
- `src/routes/actions.ts`: bridge `object` menerima `{__args:[…]}` untuk action multi-argumen positional (kontrak field tetap, bukan business logic).
- `src/app.ts`: mount 2 route baru di `/v1`.
- `packages/db/src/orm.ts`: re-export additif `getTableName` (instance drizzle milik `@openhelpdesk/db`).

## 3. Perubahan FE (semua di `apps/web-vite`)

- `components/ResourcePage.tsx`, `DataView.tsx`, `ActionForm.tsx`, `pages/forms.ts` (baru): renderer generik + 40+ form dengan field name hasil `formData.get("…")` asli. `jsonArgs` hanya untuk action positional.
- `components/PublicPages.tsx` (baru): `WidgetPage`, `PortalLoginPage`, `SubmittedPage`.
- `TicketDetailPage.tsx`: lampiran per pesan + input file R2.
- `route-tree.tsx`: seluruh leaf fungsional; `PageStub.tsx` **dihapus**.
- `styles.css`: +25 aturan token (tabel, heatmap, form aksi, lampiran) — **NOL inline style**, NOL dep CSS baru.

## 4. Verifikasi

```
bun run typecheck                       → all 25 workspaces exit 0
  (web-vite, hono-be, db, web, worker, ee-*, packages/*)
cd apps/web-vite && bun x vite build    → exit 0, 142 modul, SATU build sekali jalan
BUILD_ID                                → 20261210T021115Z (mtime dist/index.html 02:11:03Z)
dist/index.html                         → 1 <script type="module">, 0 inline, 0 src pihak ke-3
find dist \( -name '.*' -o -name '*.map' \) → 0 hit
grep PageStub|dipindah bertahap apps/web-vite/src → 0 hit
kill-grep (better-auth|BETTER_AUTH|bcryptjs|signIn.email|passport-jwt|SEED_DEFAULT_PASSWORD)
  di web-vite/src + hono-be/src (non-webshim) → 0 hit
secret-scan (VITE_.*ANON|eyJhbGciOi|BEGIN PRIVATE KEY|service_role) di web-vite/src → 0 hit
```

Smoke BE lokal (env VPS file 600 **source-only**, `DATABASE_URL` di-override ke `127.0.0.1:5436` **hanya di proses smoke**, tanpa mencetak nilai; proses dimatikan setelahnya):

| Probe | Hasil |
|---|---|
| `GET /v1/auth/me` tanpa cookie | **401** jujur |
| `GET /v1/loaders/resource/desk` / `settings/api` / `attachments/x` tanpa cookie | **401** |
| cookie bertanda-tangan `user/OTHER` → `desk` | **403** + audit `role-scope` |
| cookie `admin/HELPDESK` → `desk`, `settings/api`, `portal/help`, `reports`, `desk/people` | **200** `{redirect:"/login?error=not-a-member"}` (DB 0 user → fail-closed, BUKAN 500) |
| SQL read-only `withTenant` ke `api_keys`, `webhooks`, `tickets`, `kb_articles` | 0 error (0 baris, workspace kosong) |
| `POST /v1/actions/tickets/createTicket` tanpa cookie | **401** |
| `GET /v1/health` | `ok:true`, `db.ok:true`, `storage.ok:true` (`nathara-helpdesk`), `redis.central:true`, `worker.external:true` |

Catatan: verifikasi **tidak** menulis DB prod (0 user). E2E SSO → dashboard, alur tiket kritis, dan R2 upload/get dengan akun admin nyata tetap **human-only** (`pm_0009` §6).

## 5. Gate human (TIDAK disentuh)

1. DevOps: `helpdesk-backend` di `staging-shared` + env 600 lengkap; verifikasi `SEED_DEMO=false` (terbaca `false`).
2. Human: rsync `dist/*` → `WWW_DIR` dengan backup timestamped (root-owned 755); tulis blok nginx §6 `dev_0011`; `nginx -t` + reload; DNS/TLS.
3. Human: allowlist IdP `/auth/callback`, login admin pertama (auto-provision `admin/HELPDESK`), E2E SSO 1-klik, alur tiket + R2; hapus `SUPABASE_JWT_AUD` stale.
4. QA-Web + Security re-verify + Testeriva deployment oleh human (DILARANG `create_release`).

FULL CLEAN 1x (hapus Next lama) **tidak dijalankan** — menunggu smoke §17 SA-0010 SEMUA hijau. Rollback kering: `git revert` commit 0014 (nginx/www/DB/env tidak disentuh).

## 6. Commit

- Repo code `nathara-helpdesk`: commit per domain (BE resource+attachment, FE renderer+routes+styles, plan ini), push `main`.
- Tidak ada perubahan: `apps/web/*`, `apps/worker/*`, `ee/*`, `compose*`, `docker/*`, nginx, `www/`, DB, env, allowlist, CI upstream, `bun.lock` (NOL dep baru).
