# DEV-HelpDesk 0022 — Terbitkan / Nonaktifkan Artikel Basis Pengetahuan

> Implementasi 1:1 `plan/sa_helpdesk_0022_kb_publish.md` (addendum READ-ONLY).
> Workdir: `/home/marlendo/nathara/nathara-helpdesk`. Branch: `main`.
> BUILD_ID: `0022-20261214T081954Z`.
> NOL migrasi, NOL dependency baru, NOL secret, NOL sentuhan nginx/www/DB/compose/env/ee.

## 1. Ringkasan

Keluhan human: artikel "Password Wifi" berstatus **Draf** tetapi tidak ada tombol untuk menerbitkan.
Akar masalah: `saveArticle` punya `intent=publish` tetapi FE tidak pernah mengirimnya; "unpublish" tidak ada.

Keputusan (§6.2 SA): **satu action status-only baru `kb/setArticleStatus`**, bukan reuse
`saveArticle intent=publish`. Alasan: `saveArticle` mewajibkan `title+body+categoryId` dan
menulis ulang `body_html`, sementara loader memotong string > 2000 karakter (`resources.ts:100`)
→ risiko artikel panjang terbit terpotong. Action baru hanya mengubah `status`, `updatedAt`,
`publishedAt`, dan mempromosikan `draft_body_html` tepat sekali — tidak pernah membaca `body`
dari FormData.

## 2. Diff file:line

### Backend

| File | Baris | Perubahan |
|---|---|---|
| `apps/hono-be/src/webshim/tree/app/app/kb/actions.ts` | 146–188 | Action baru `setArticleStatus(formData)`. Guard `requireManager()` (A1). Validasi `articleId` + `targetStatus ∈ {published,draft}` → `{ok:false, code:"invalid-status"}`. Tenant-scoped select → `not-found`; status sama → `no-change`. Patch: `status`, `updatedAt`, promosi `draftBodyHtml → bodyHtml` + `draftBodyHtml=null` bila non-null (baris 181), `publishedAt = existing.publishedAt ?? new Date()` bila publish (baris 186). `revalidatePath("/app/kb")` + `revalidatePath("/app/kb/<id>")`. Return `{ok:true, status:target}`. |
| `apps/hono-be/src/webshim/action-manifest.ts` | 22–24 | Entri eksplisit `"kb/setArticleStatus": "formdata"`. Nilai identik dengan fallback bridge (`routes/actions.ts:124`), jadi **NOL perubahan perilaku** — hanya mendokumentasikan action di manifest sesuai kontrak. Route `POST /v1/actions/kb/setArticleStatus` didaftarkan otomatis dari export modul (`routes/actions.ts:110–126`). |

`saveArticle`, `deleteArticle`, `createCategory`, `renameCategory`, `deleteCategory`: **tidak diubah**.

### Frontend — mekanisme conditional generik

| File | Baris | Perubahan |
|---|---|---|
| `apps/web-vite/src/components/ActionForm.tsx` | 62–66 | `FormSpec.visibleWhen?: { path: string; equals: string }`. |
| `apps/web-vite/src/components/DataView.tsx` | 15–21 | `RowAction.hidden?: (row: Row) => boolean`; render `actions?.filter((a) => !a.hidden?.(row)).map(...)` di baris 71. |
| `apps/web-vite/src/components/DirectoryDataView.tsx` | 98–101 | `aksiRow` memfilter `hidden` (dipakai tabel KB & direktori lain; NOL perilaku bila tidak ada predicate). |
| `apps/web-vite/src/components/ResourcePage.tsx` | 170–176 | `rowActions`: `hidden: form.visibleWhen ? (row) => resolveBind(row, path) !== equals : undefined`. Satu tombol per baris (R3). |
| `apps/web-vite/src/components/ResourcePage.tsx` | 238–254 | `chrome="inline"`: `forms.filter(!visibleWhen ‖ resolveBind(values, path) === equals)` — dipakai halaman detail artikel. |
| `apps/web-vite/src/lib/form-copy.ts` | 81–85 | COPY SSOT `artikelDraftHint`, `artikelPublishedHint`. |

### Frontend — form & hint

| File | Baris | Perubahan |
|---|---|---|
| `apps/web-vite/src/pages/forms.ts` | 171–196 | `KB_FORMS`: 2 form `setArticleStatus` ber-`table:"kbArticles"`. Publish: `articleId` hidden bind `id`, `targetStatus` hidden `published`, `visibleWhen {status,draft}`, tanpa konfirmasi. Unpublish: `targetStatus` hidden `draft`, `visibleWhen {status,published}`, `confirm:true` (modal merah). |
| `apps/web-vite/src/pages/forms.ts` | 226–248 | `KB_ARTICLE_FORMS`: form yang sama dengan bind `article.id` / `visibleWhen {article.status, ...}`, ditaruh setelah "Simpan artikel". |
| `apps/web-vite/src/components/DirectoryDataView.tsx` | 488–494 | `ArticleDetailView`: hint Draf/Terbit dari `status` mentah. |
| `apps/web-vite/src/components/DirectoryDataView.tsx` | 552–557 | `KbDataView`: hint Draf di atas tabel, muncul hanya bila ada baris Draf. |

Nama field **`targetStatus`** (BUKAN `status`) dipakai di semua 4 form agar `ActionForm.initialFor()`
tidak mengisi hidden field dengan status lama baris (R2). Tidak ada field `body` di ke-4 form (R1).

### Test

| File | Perubahan |
|---|---|
| `apps/web-vite/src/lib/directory-list.test.ts` | Import `KB_ARTICLE_FORMS` + describe baru "Form 0022": 2 aksi baris & 2 aksi detail, `targetStatus` hidden, NOL `status`/`body`, pasangan `visibleWhen`, `confirm` hanya di unpublish, `isCreateForm=false`. |
| `apps/web-vite/src/lib/form-copy.test.ts` | describe baru: `ok:false` dengan code `invalid-status`/`not-found`/`no-change` → toast merah + `failureMessage`; `ok:true` tetap hijau. |

## 3. Kontrak balasan & anti toast palsu

| Hasil BE | `result` | FE |
|---|---|---|
| sukses | `{ok:true, status:"published"|"draft"}` | `normalizeActionResult` → `failed:false` → toast hijau `successMessage` |
| invalid input | `{ok:false, code:"invalid-status"}` (`actions.ts:164`) | `failed:true` → toast merah `failureMessage` |
| tidak ada / beda tenant | `{ok:false, code:"not-found"}` (`actions.ts:171`) | merah |
| status sudah sama (UI basi) | `{ok:false, code:"no-change"}` (`actions.ts:172`) | merah, NOL perubahan diam-diam |

Jalur: `ActionForm.tsx:233` → `normalizeActionResult` (`form-copy.ts:207–250`, cabang `obj.ok === false`
di baris 226) → `toast(outcome.message,"dang")`. Tidak ada `return` diam pada action baru.

## 4. Guard & SSO

- A1 tetap: `requireSso` → anon **401**, sesi non-admin/HELPDESK **403** (`middlewares/auth.ts:38–44`,
  `routes/actions.ts:125–128`). Di dalam action `requireManager()` mengecek ulang A1 + role lokal
  owner/admin. NOL peran baru, NOL route/aturan izin baru, NOL perubahan loader guard.
- Tidak ada `better-auth`/`BETTER_AUTH_SECRET` baru. Grep scope addendum = **0 hit**.
- Portal tidak diubah: filter `status='published'` tetap di `portal-data.ts:33,72,96` dan
  `loaders.ts:181`. NOL perubahan `apps/web` (Next asli), `ee/`, worker, storage.

## 5. Matriks acceptance §14

| # | Acceptance | Status | Bukti |
|---|---|---|---|
| 1 | Draf → Terbitkan (baris), toast hijau, badge → Terbit, tombol → Nonaktifkan tanpa reload | Terimplementasi | `forms.ts:175–184` (`visibleWhen draft`), `ResourcePage.tsx:173–176` (hidden predicate), `onDone={load}` di modal (`ResourcePage.tsx:271`) memuat ulang loader tanpa reload manual. Copy `Artikel diterbitkan.` |
| 2 | Terbit → muncul di portal kategori & slug | Terjaga | Portal tidak disentuh; filter `published` sudah ada. Publish menulis `status='published'` (`actions.ts:175`). |
| 3 | Terbit → Nonaktifkan, modal konfirmasi merah, toast, badge → Draf | Terimplementasi | `forms.ts:186–196` `confirm:true` → `modalTitle` "(konfirmasi)" + `tone="dang"` (`ResourcePage.tsx:45,264`). Copy `Artikel dinonaktifkan.` |
| 4 | Nonaktifkan → hilang dari portal, slug → "Artikel tidak ditemukan." | Terjaga | Portal tidak disentuh; status ditulis `draft` (`actions.ts:175`). |
| 5 | Body > 2000 char tetap utuh setelah Terbitkan/Nonaktifkan | Terjaga | Action **tidak pernah** menulis `bodyHtml` dari FormData; hanya `patch.bodyHtml = existing.draftBodyHtml` bila ada draf tertunda. Test: NOL field `body` di 4 form. |
| 6 | Detail: Draf hanya Terbitkan, Terbit hanya Nonaktifkan; badge ikut berubah | Terimplementasi | `forms.ts:230–248` `visibleWhen article.status`; filter inline `ResourcePage.tsx:243–244`; hint `DirectoryDataView.tsx:493`; test detail. |
| 7 | Draf tertunda dipromosikan tepat sekali | Terimplementasi | `actions.ts:181–184`: `draftBodyHtml !== null` → `bodyHtml` = draft, `draftBodyHtml=null` (juga saat Nonaktifkan, mencegah draft basi hidup lagi). `publishedAt` tidak di-null (baris 186). |
| 8 | Guard A1: anon 401, non-admin 403, admin+HELPDESK sukses | Terjaga | `requireManager()` di baris 160; guard bridge tidak diubah. |
| 9 | UI basi / artikel dihapus → toast merah, bukan hijau | Terimplementasi | `{ok:false, code}` di `actions.ts:164,171,172`; test `form-copy.test.ts` describe 0022 (3 code → merah). |
| 10 | Regresi create/edit/hapus & kategori; typecheck/build/test; NOL pnpm; NOL migrasi | Terpenuhi* | typecheck 23/23 workspace hijau; test terkait 27/27; vite build hijau; NOL perubahan `saveArticle`/kategori; `git diff` tidak menyentuh migration/package/lockfile. `*test:fast` penuh memiliki 3 suite baseline gagal (lihat §7). |

Verifikasi UI end-to-end (klik sungguhan + portal) tetap menjadi ranah QA/Web — tidak dijalankan oleh DEV
karena scope contract hanya typecheck + unit + build.

## 6. Supply-chain

- NOL dependency baru, NOL `bun install`, NOL perubahan `package.json` / `bun.lock` / `pnpm-lock.yaml`.
- Pre-exec scan tidak diperlukan (tidak ada install/build script buta yang dijalankan; build = `vite build` biasa).
- Grep `better-auth|BETTER_AUTH_SECRET` pada `apps/web-vite/src` + `apps/hono-be/src/webshim/tree/app/app/kb`
  (exclude komentar migrasi): **0 hit**.
- `git diff --name-only` tidak memuat `ee/`, `apps/web/`, `compose`, `.env*`, `nginx`, `www`, file migrasi.

## 7. Hasil verifikasi

```
$ bun run typecheck
@openhelpdesk/* typecheck: Exited with code 0   (23 workspace, 0 error)

$ bun x vitest run --project unit <2 file test terkait>
Test Files  2 passed (2)
Tests       27 passed (27)

$ bun --filter @openhelpdesk/web-vite build
vite v7.3.8 building client environment for production...
✓ 158 modules transformed.
dist/assets/index-bo8U42zr.js   456.30 kB │ gzip: 137.31 kB
✓ built in 3.88s                 (Exited with code 0)
BUILD_ID=0022-20261214T081954Z
```

Catatan `bun run test:fast` (seluruh unit): **447 test passed**, tetapi 3 suite Gagal pada level
*module-resolution* yang sudah ada di baseline dan tidak berkaitan dengan addendum ini:

- `apps/hono-be/src/webshim/tree/lib/entitlements.test.ts` — `Cannot find package '@/lib/orm-shim'`
- `apps/hono-be/src/webshim/tree/lib/sso/sso.test.ts` — `Cannot find package '@/lib/orm-shim'`
- `apps/hono-be/src/webshim/tree/components/desk/app-icon.test.ts` — `Cannot find package 'react-dom/server'`

Ketiga file tidak masuk `git diff` addendum ini (alias vitest untuk `webshim/tree` belum dikonfigurasi
di `vitest.config.ts`). Saran backlog: tambahkan alias vitest `@/` → `apps/hono-be/src/webshim/tree`
+ `react-dom/server` resolution, terpisah dari addendum ini.

## 8. Rollback

`git revert <commit>` — mengembalikan 10 file di atas. NOL skema/DB yang perlu di-rollback
(kolom `status`, `draft_body_html`, `published_at` sudah ada sejak semula). Jika action di-build
tetapi FE belum di-deploy, endpoint tambahan tidak merusak: NOL pemanggil lama yang berubah.
