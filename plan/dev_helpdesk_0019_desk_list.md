# DEV HelpDesk 0019 — `/app/desk`: Daftar Layanan, Bukan Tumpukan Section

> Implementasi 1:1 `sa_helpdesk_0019_desk_list.md`. Workdir: `/home/marlendo/nathara/nathara-helpdesk`.
> Bun 1.4.4 (`/home/marlendo/.bun/bin/bun`). NOL dependency baru, NOL lockfile berubah,
> NOL DDL/migrasi, NOL secret di kode/spec/log, NOL sentuhan `ee/`/nginx/www/compose/env.

## 1. Diff per file:line

| File | Baris | Perubahan |
|---|---|---|
| `apps/web/src/app/app/desk/apps/actions.ts` | 9, 41-54 | import `archiveApp`; **aksi BE baru** `archiveAppAction(input:{appId})` — thin wrapper `archiveApp(tenant.id, appId, actor)`, guard `requireDeskAgent({manage:true})`, `revalidatePath`, balikan `DeskActionResult`. |
| `apps/hono-be/src/webshim/tree/app/app/desk/apps/actions.ts` | 9, 41-54 | Parity runtime yang dipanggil bridge — identik dengan sumber Next di atas. |
| `apps/hono-be/src/webshim/action-manifest.ts` | 33 | +1 baris `"desk-apps/archiveAppAction": "object"` (format generated dipertahankan; tidak ada skrip generator di repo — pola 0018 §2). |
| `apps/web-vite/src/lib/form-copy.ts` | 50-54 | 4 string baru: `serviceUpdated`, `visibilityUpdated`, `serviceArchived`, `catalogEditPermission`. Reuse `serviceSaved`/`serviceFail` dari 0018. |
| `apps/web-vite/src/components/ActionForm.tsx` | 18-22, 53-58, 178-188, 277-297 | `FieldSpec.values`/`boolean` (label select ≠ value BE), `FormSpec.idPatchArgs` → `{__args:[id, patch]}` untuk `updateAppAction(appId, patch)` yang multi-arg. Validasi/toast SA-0017 tidak berubah. |
| `apps/web-vite/src/components/ResourcePage.tsx` | 1, 59-64, 83, 190 | prop `renderData?` opsional; bila ada, menggantikan `<DataView>` saja. Header, guard, loader, `rowActions`, modal-per-row tetap. |
| `apps/web-vite/src/components/DeskDataView.tsx` | 1-104 | **BARU** — renderer khusus `/app/desk`: strip 1 baris + 1 tabel 6 kolom + badge + aksi per baris. NOL `<h1/h2/h3>`, NOL `nh-data-section`. |
| `apps/web-vite/src/lib/desk-list.ts` | 1-60 | **BARU** — helper murni: `deskStripText`, `deskVisibleApps`, `deskRequestCount`, `deskStatusBadge` (aksesor camel/snake karena `tableRows` = `select *`). |
| `apps/web-vite/src/lib/desk-list.test.ts` | 1-88 | **BARU** — 8 unit test helper + kontrak 3 row-form. |
| `apps/web-vite/src/pages/forms.ts` | 203-249 | `DESK_ROW_FORMS` BARU (3 entri `table:"deskApps"`). `DESK_REQUEST_FORMS` & `DESK_APPS_FORMS` **tidak diubah**. |
| `apps/web-vite/src/route-tree.tsx` | 25-26, 56, 242-262 | `/app/desk` pakai `<ResourcePage … renderData={DeskDataView}>` + `[...DESK_CREATE_FORMS, ...DESK_ROW_FORMS]`; `title="Desk"`, `section="Nathara HelpDesk"`, `resourceKey="desk"`, `chrome="modal-per-row"` tetap. |
| `apps/web-vite/src/styles.css` | 297-305 | `.nh-desk-strip`, `.nh-desk-badge`, `.nh-desk-slug` (badge reuse token `nh-tone-ok`/`nh-tone-sunk`). |

## 2. Kontrak `archiveAppAction` (satu-satunya BE baru)

- `POST /v1/actions/desk-apps/archiveAppAction`, kind `object`, guard `requireSso` (anon 401, non-admin 403) + CSRF + `requireDeskAgent({manage:true})` → A1 + `isManager` + entitlements `serviceDesk`; non-manager → `{ok:false}` → toast izin.
- Input: `{ appId: string }` (field hidden `appId` `bind:"deskApps.id"`; ID dari baris, tidak diketik user).
- Efek: `archiveApp(tenant, appId, actor)` → soft-delete `deletedAt` + `visible:false` + audit `desk.app.archived` (`catalogue.ts:184-191`). NOL DDL, NOL request/grant tersentuh.
- Balikan: `DeskActionResult` di dalam HTTP 200 (pola 0018 — `normalizeActionResult` menangani `result.ok===false`, anti toast palsu). NOL redirect; FE `load()` ulang → baris hilang.
- `PORTAL_ACTIONS` tidak berubah; `TABLE_SETS.desk`/SPECIAL `desk`/guard/entitlement tidak berubah; payload tetap `{nav, queue, tables}`.

### Catatan implementasi `updateAppAction` (REUSE, tanpa BE baru)

Bridge `kind:"object"` mengirim `<FormData>` sebagai **satu objek**, sedangkan `updateAppAction(appId, patch)` ber-2 arg. Karena itu `ActionForm.idPatchArgs` mengirim `{__args:[appId,{name,category}]}` / `{__args:[appId,{visible:boolean}]}` lewat kontrak `__args` yang SUDAH ada di `routes/actions.ts:164-165`. Tanda tangan action, guard, dan `catalogue.updateApp` tidak diubah; slug hanya dihitung ulang bila `patch.slug` dikirim (form Edit tidak mengirimnya) → slug stabil saat nama sama.

## 3. Before → After render `/app/desk`

| Sebelum (≈15 section, `DataView` generik) | Sesudah |
|---|---|
| `Nav` → `Open Requests`, `Apps`, `Hardware`, `Review Pct`, `New Shadow` | strip 1 baris: `Permintaan terbuka 0 · Layanan 1 · Perangkat keras 0 · Shadow baru 0` (+ `· Reviu {pct}%`) |
| `Queue` → `Rows`, `Counts` | dihapus dari render rute ini |
| `Tables` → `deskSettings`, `deskApps`, `accessRequests`, `accessGrants`, `hardwareAssets`, `lifecyclePlans`, `lifecycleTasks`, `accessReviews`, `shadowFindings`, `people` | SATU tabel `deskApps`: `Nama \| Kategori \| Slug \| Status \| Jml. request \| Aksi` |
| baris `deskApps` tenggelam, NOL aksi per baris | baris baru langsung tampil (urut `name` ASC) + 3 tombol mini per baris |

Payload BE tidak berubah; rute `/app/desk/apps|requests|hardware|shadow`, `/user/desk*` dan `DataView` generik tetap seperti kini.

### Mapping form → kolom

| Input form | Tersimpan | Kolom |
|---|---|---|
| `name` (required) | `desk_apps.name` (trim) + `slug` otomatis unik | **Nama** + **Slug** (monospace) |
| `category` (required) | `desk_apps.category` (trim) | **Kategori** |
| bukan input | `visible:false`, `approvalLevels:1` | **Status** = badge abu `Tersembunyi` |
| bukan input | NOL `accessRequests` baru | **Jml. request** = `0` (hitung FE dari `tables.accessRequests`) |

`Jml. request` dihitung FE: `tables.accessRequests.filter(r => (r.appId ?? r.app_id) === app.id).length`. Baris `deletedAt/deleted_at != null` disaring FE (karena `tableRows` memakai `select *`) — NOL query BE baru, NOL perubahan loader.

## 4. Verifikasi DEV

| Item | Hasil |
|---|---|
| `bun run typecheck` | ✓ 25 paket exit 0 (termasuk `web-vite`, `web`, `hono-be`) |
| `bun x vitest run --project unit apps/web-vite/src/lib/desk-list.test.ts apps/web-vite/src/lib/form-copy.test.ts` | ✓ 2 file / 16 test (8 baru + 8 SA-0017) |
| `bun run --filter @openhelpdesk/web-vite build` | ✓ exit 0, 155 modul, 0 error |
| `BUILD_ID` | **20261214T030418Z** (mtime UTC `apps/web-vite/dist/index.html`, build final; hash aset `index-DqhvDq30.js` / `index-Bonw3USf.css`) |
| `grep -rniE "OPEN REQUESTS\|NEW SHADOW"` di 5 file render rute ini | **0 hit** |
| `grep -nE "nh-data-section\|nh-data-heading\|<h[1-3]"` di `DeskDataView.tsx` | **0 hit** |
| dep/lockfile/env/compose/ee/auth | tidak berubah (`git status` kosong untuk `bun.lock`, `pnpm-lock.yaml`, `package.json`, `compose.yaml`, `.env.example`, `ee/`, `packages/auth`) |
| secret | NIL (tidak ada kredensial di kode/spec/log) |

## 5. Matriks acceptance SA-0019 §7 (status verifikasi DEV)

| # | Kriteria | Status DEV | Bukti |
|---|---|---|---|
| 1 | NOL section membingungkan | ✓ kode + grep | `DeskDataView` hanya strip + 1 tabel; 0 heading section; 0 kata "OPEN REQUESTS/APPS/HARDWARE/NEW SHADOW" di render. |
| 2 | Tambah → baris baru tampil tanpa reload | ✓ kode + unit | `DESK_CREATE_FORMS` → `createAppAction` (0018) → `onDone=load()`; helper urut `name` ASC; `visible:false` → badge Tersembunyi; `Jml. request` 0 (unit). |
| 3 | Badge jujur | ✓ unit | `deskStatusBadge(true\|"true")=Tampil` (hijau `nh-tone-ok`), false/null → `Tersembunyi` (abu `nh-tone-sunk`); select options `Tampil/Tersembunyi` → value `true/false`. |
| 4 | Edit, slug tidak berubah | ✓ kode + unit | row-form `updateAppAction` `idPatchArgs` → patch `{name,category}` (tanpa `slug`); `catalogue.ts:113` hanya hitung slug bila `patch.slug` ada; toast `serviceUpdated`. |
| 5 | Arsip → konfirmasi merah → baris hilang | ✓ kode + unit | `confirm:true` → Modal tone `dang`; `archiveAppAction` soft-delete; `deskVisibleApps` menyaring `deletedAt/deleted_at` (unit); request tidak tersentuh. |
| 6 | Peran: anon 401, non-admin 403, agent non-manager 403 + toast izin | ✓ guard existing + unit copy | `requireSso` + `requireDeskAgent({manage:true})` tak diubah; `attempt` → `normalizeActionResult` → `catalogEditPermission` (PERMISSION_RE cocok dengan `desk.it.apps.readOnly` = "Only admins … catalogue."). |
| 7 | NOL regresi rute lain + typecheck/build hijau | ✓ typecheck + build | 25 paket hijau; 155 modul; `DESK_REQUEST_FORMS`/`DESK_APPS_FORMS`/`DataView` generik/rute lain tidak diubah; 16 unit lolos. |

Matriks runtime (3 subjek + Network + arsip-by-id via curl) tetap menjadi verifikasi QA di staging **setelah deploy** — DEV tidak menjalankan submit eksekusi Testeriva / deploy.

## 6. Batas

Tidak menyentuh: `ee/`, `packages/auth` (tetap dimatikan), login lokal/magic-link/demo, loader SPECIAL/`TABLE_SETS`, guard/entitlement, migrasi/DDL, env/compose/nginx/www, dependency baru, `DESK_REQUEST_FORMS`. Rollback plan = revert commit ini (kode FE/BE saja, NOL perubahan skema).
