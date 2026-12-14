# DEV HelpDesk 0018 — Tombol "Tambah Layanan" + "Tambah Organisasi" Menyimpan

> Implementasi 1:1 `sa_helpdesk_0018_create_desk_org.md`. Workdir: `/home/marlendo/nathara/nathara-helpdesk`.
> Bun 1.4.4 (`/home/marlendo/.bun/bin/bun`). NOL dependency baru, NOL lockfile berubah,
> NOL migrasi, NOL secret di log, NOL sentuhan `ee/`/nginx/www/compose/env.

## 1. Diff per file:line

| File | Baris | Perubahan |
|---|---|---|
| `apps/hono-be/src/webshim/tree/app/app/organizations/actions.ts` | 7, 13-16, 104-160 | `ilike` ditambah; tipe `CreateOrgResult`; aksi BARU `createOrganization(FormData)` — runtime yang dipanggil bridge |
| `apps/web/src/app/app/organizations/actions.ts` | 7, 13-16, 104-160 | Parity sumber Next (import `drizzle-orm`), ekspor `createOrganization` identik |
| `apps/hono-be/src/webshim/action-manifest.ts` | 30 | +1 baris `"organizations/createOrganization": "formdata"` |
| `apps/web-vite/src/pages/forms.ts` | 5, 77-87, 185-197 | `ORGANIZATION_FORMS` += form create; `DESK_CREATE_FORMS` BARU (reuse `createAppAction`) |
| `apps/web-vite/src/lib/form-copy.ts` | 41-48, 147-218 | 6 copy baru + `normalizeActionResult()` (R1, anti toast palsu) |
| `apps/web-vite/src/components/ActionForm.tsx` | 8, 45-46, 102, 185-200 | `permissionMessage`/`selectCreated`; `onDone(createdId?)`; normalisasi hasil sebelum toast |
| `apps/web-vite/src/components/ResourcePage.tsx` | 1, 87-108, 142, 163-176, 214, 258-269 | hapus mekanisme `createEmpty`/fallback; `selectedRef` + `load(selected)` → `?selected=` + `replaceState` |
| `apps/web-vite/src/route-tree.tsx` | 51, 190-198, 224, 243 | hapus 2 fallback + argumen `createEmpty`; `/app/desk` pakai `[...DESK_CREATE_FORMS, ...DESK_REQUEST_FORMS]` |
| `apps/web-vite/src/lib/form-copy.test.ts` | 1-80 | 8 unit test normalisasi R1 (BARU) |

`DESK_APPS_FORMS` (rute `/app/desk/apps`) dan `DESK_REQUEST_FORMS` (3 aksi baris,
dipakai `/app/desk/requests`) **tidak diubah** — form create desk sengaja array terpisah.

## 2. Kontrak 2 aksi

### A1 — `organizations/createOrganization` (BARU, `formdata`)
- Guard: `requireAgent()` = A1 exact (`role=='admin' AND scope=='HELPDESK'`); tenant dari sesi,
  BUKAN form. Route `requireSso` → anon 401, non-admin 403 + `auditReject`.
- Input FormData: `name` (wajib, trim ≥2), `domain` (opsional; `DOMAIN_RE` + bukan
  `PUBLIC_EMAIL_DOMAINS` + belum dipakai org lain satu tenant), `notes` (trim, kosong → `NULL`).
- Duplikat nama: `ilike(name)` satu tenant → `{ok:false, code:"duplicate-name", error:"Organisasi dengan nama ini sudah ada."}`.
- Sukses: insert `{tenantId, name, emailDomains: domain?[domain]:[], notes}` →
  `revalidatePath("/app/organizations")` → **kembalikan `{ id }`, TANPA redirect**.
- Audit: NOL baris kustom (RLS + log guard yang ada). NOL `PORTAL_ACTIONS` baru
  (bridge auto-register di loop `ACTION_MODULES:110`, di luar portal allowlist).

### A2 — `desk-apps/createAppAction` (REUSE, `object`)
- NOL file aksi/guard/audit/ddl baru. Guard existing `requireDeskAgent({manage:true})`,
  slug unik otomatis, `visible:false`, audit `desk.app.created`.
- FE wiring saja: `DESK_CREATE_FORMS[0]` → header "+ Tambah layanan" → modal → form.

### Manifest
Tidak ada skrip generator manifest di repo (`git log --all` hanya 1 commit penambahan file,
tidak ada `scripts/` penghasil). Satu baris ditambahkan **persis mengikuti format generated**
(78+1 `formdata`); bila SA menyediakan skrip generator, jalankan ulang dan pastikan baris
tetap sama. Bridge: `unique action key` bertambah 1 → 119 (dari 118).

## 3. WR1 — anti "toast palsu"

`createAppAction` mengembalikan `DeskActionResult` di dalam HTTP 200:
`{ok:true, result:{ok:false,error:"..."}}`. `ActionForm.submit` kini memanggil
`normalizeActionResult(res, form)`:
- `res.ok===false` / `status>=400` → gagal (403 → "Akses ditolak — hubungi admin HelpDesk.");
- `result.ok === false` → gagal; kode dikenal (`duplicate-name`, `invalid-domain`,
  `invalid-name`) dipetakan ke copy + inline field; error izin (regex multi-bahasa) →
  `permissionMessage` = "Anda tidak memiliki izin untuk menambah layanan.";
- sisanya → `failureMessage` form; TEKS MENTAH BE tidak pernah dipakai.
- sukses → `onDone(createdId)` hanya bila `selectCreated:true` (org baru).

## 4. `?selected=` (tanpa reload)

`ResourcePage.load(selected?)` menyimpan id di `selectedRef`, menulis
`history.replaceState(...?selected=<id>)`, lalu `getLoader(...?selected=<id>)` →
`pickDetailId` memilih baris baru. TIDAK ada `window.location.assign` untuk aksi-1.

## 5. Migrasi

**NOL migrasi.** Tabel `app.organizations` & `app.desk_apps` sudah memuat kolom yang
dibutuhkan; tidak ada DDL aditif/kondisional yang dieksekusi. `bun run db:generate`
tidak dijalankan (read-only scope). Rollback plan = revert commit ini (kode FE/BE saja).

## 6. Verifikasi DEV

| Item | Hasil |
|---|---|
| `bun run typecheck` | ✓ 25 paket exit 0 (termasuk `@openhelpdesk/hono-be`, `@openhelpdesk/web-vite`, `@openhelpdesk/web`) |
| `bun x vitest run --project unit apps/web-vite/src/lib/form-copy.test.ts` | ✓ 1 file / 8 test |
| `bun run test:fast` (regresi) | 415 test lolos; 3 suite **pre-existing** gagal (`webshim/tree/lib/entitlements`, `webshim/tree/lib/sso/sso`, `webshim/tree/components/desk/app-icon`) — error resolusi alias `@/lib/orm-shim` & `react-dom/server`, file tidak disentuh addendum ini |
| `bun run --filter @openhelpdesk/web-vite build` | ✓ exit 0, 153 modul, 0 error |
| `BUILD_ID` | **20261214T022747Z** (mtime UTC `apps/web-vite/dist/index.html`, build final setelah guard `selectCreated`) |
| grep fallback | `grep -rn "belum dapat dilakukan" apps/web-vite/src` → **0 hit** (exit 1) |
| grep jalur login | `better-auth`/`BETTER_AUTH_SECRET` tidak ditambahkan di file baru; NOL magic-link/demo |
| dep/lockfile | NOL dependency baru; `bun.lock`/`pnpm-lock.yaml` tidak berubah |
| secret | NIL (tidak ada kredensial di kode, spec, atau log) |

## 7. Matriks acceptance SA-0018 §9 (status verifikasi DEV)

| # | Kriteria | Status DEV | Bukti / catatan |
|---|---|---|---|
| 1 | Kosong → error inline, NOL request | ✓ logika | `actionFieldError` existing dipakai `ActionForm:136-146`; `Nama/Kategori/Domain` → copy SSOT; fokus first-error; NOL `callAction` bila error |
| 2 | Sukses org → toast hijau + `?selected=` + muncul tanpa reload | ✓ kode + unit | `createOrganization → {id}`; `normalizeActionResult` createdId (test); `ResourcePage.load(selected)` + `replaceState`; loader SPECIAL `organizations` sudah ada |
| 3 | Sukses layanan → toast hijau + baris di `/app/desk` | ✓ kode | `DESK_CREATE_FORMS` → `createAppAction` existing; `tableBundle("desk")` sudah memuat `deskApps`; `load()` dipanggil; klaim portal sengaja TIDAK dibuat (`visible:false`) |
| 4 | Duplikat/konflik → toast merah / slug unik | ✓ unit + kode | `duplicate-name` → copy + `fieldErrors.name` (test); slug `uniqueSlug` existing (2× nama → `nama`, `nama-2`) |
| 5 | Gagal BE → toast merah, inline tetap | ✓ unit | R1: `result.ok===false` → gagal (2 test); HTTP 403/500 → copy aman; `setMessage`/`setFieldErrors` tetap |
| 6 | NOL fallback lama | ✓ grep | 0 hit (§6) |
| 7 | Peran: anon 401, non-admin 403, admin 200; agent non-manager → toast izin | ✓ guard existing + unit | `requireSso` A1 + `requireDeskAgent({manage:true})` tak diubah; `ActionForbidden` → 403 "Akses ditolak — hubungi admin HelpDesk."; izin katalog → `permissionMessage` (test) |
| 8 | NOL regresi contacts/kb/desk-requests/portal/help | ✓ typecheck + build | 25 paket typecheck hijau; 415 test unit lolos; build 153 modul; `DESK_REQUEST_FORMS`/`CONTACT_FORMS`/`KB_FORMS` tidak diubah |

Runtime browser/curl (3 subjek + Network + 2× nama sama + simulasi 500) tetap menjadi
verifikasi QA di staging — DEV tidak menjalankan submit eksekusi Testeriva / deploy.

## 8. Batas

Tidak menyentuh: `ee/`, `packages/auth` (tetap dimatikan), login lokal/magic-link/demo,
loader/guard/entitlement, `TABLE_SETS`, env/compose/nginx/www, DB destruktif, dependency baru.
