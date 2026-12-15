# DEV-HelpDesk 0023 — Form sendiri "Minta akses" & "Minta alat baru" (Portal Desk)

> Spec: `plan/sa_helpdesk_0023_desk_request_form.md` (SA-HelpDesk, 1:1).
> Scope: FE rute+form+modal, BE kecil cek katalog di action, tab Katalog, CSS.
> NOL migrasi/DB, NOL action/loader baru, NOL dependency baru, NOL perubahan auth/guard.

## Ringkasan implementasi

1. **"Minta akses" (kartu katalog) → `/user/desk/request/$appId`** — halaman penuh
   baru `DeskRequestAccessPage` yang memakai alur access-request yang sudah ada:
   `portal/previewAccessAction` (posisional `__args:[appId,tierId]`) untuk panel
   alur persetujuan + `portal/submitAccessAction` (objek `{appId,tierId,
   durationDays,justification,extendsGrantId:null}`). Field: Layanan (read-only
   otomatis), Tingkat akses (radio `app.tiers`, default tier pertama), Masa akses
   (radio `preview.durations`; default `settings.defaultTemporaryDays` bila
   termasuk, else `null`/Permanen bila tersedia, else durasi terbatas pertama),
   Alasan permohonan (wajib, trim ≥ 10), Catatan tambahan (opsional, digabung
   persis `${alasan}\n\nCatatan: ${catatan}` — tanpa schema/kolom baru).
   Tayangan guard P1 diwariskan dari `_user_portal` (tanpa guard ganda/A1).
2. **"Minta alat baru" → modal sendiri** di katalog via `portal/requestToolAction`
   (posisional `[name,why]`). Sesuai rekomendasi SA §13 tetap menghasilkan tiket
   bertipe `tool_request` (alat baru belum punya `app_id`/`tier_id`, jadi tidak
   bisa menjadi `access_requests`) — dan itu dinyatakan terang-terangan di intro
   modal: "Permintaan ini akan dicatat sebagai permintaan alat baru."
   Nama alat ter-prefill dari kata kunci pencarian katalog bila ada.
3. **BE kecil wajib (§8.1)**: `previewAccessAction` & `submitAccessAction` kini
   memverifikasi aplikasi+ tier ada di `portalCatalogue(tenantId, person.id)`
   (hanya `visible=true` + belum arsip) sebelum `previewCircuit`; tidak cocok →
   `{ok:false,error:"generic"}` tanpa membocorkan nama app hidden dan tanpa
   baris `access_requests` baru. Guard anon tetap `requireEmployee`/P1 (401).
4. **Anti toast palsu**: toast sukses HANYA bila HTTP ok **dan**
   `result.ok === true` **dan** `ticketNumber` berupa number. Sukses akses:
   "Permintaan akses terkirim. Nomor #N menunggu persetujuan [nama]." /
   otomatis "Akses <app> disiapkan otomatis." / manual "… menunggu penyediaan
   oleh IT." lalu navigasi ke `/user/desk/mine`. Sukses alat:
   "Permintaan alat baru terkirim. Nomor tiket #N." + modal tertutup.
   Gagal bisnis (justification/blocked/not_yours/generic), 403, dan error
   jaringan selalu toast merah (`dang`) + notice/inline — tidak pernah hijau.
   Validasi client (tier, durasi, alasan ≥10; nama+alasan ≥10 untuk modal)
   berjalan SEBELUM memanggil BE (nol request saat invalid) dengan error inline
   `.nh-field-error` + `aria-invalid` + fokus ke field pertama yang salah.
5. CTA lama ke form tiket umum dari katalog & "Akses Saya" DIHAPUS:
   kartu belum dimiliki → rute request sendiri; held/pending tetap `/mine`;
   tombol "Minta akses" di Akses Saya → `/user/desk` (pilih layanan dulu,
   sesuai §6.1). Tab aktif `/user/desk/request/*` = Katalog (satu `aria-current`).

## Diff per file

| File | Perubahan |
|---|---|
| `apps/hono-be/src/webshim/tree/app/desk/actions.ts:35,63-80,93,131` | Import `portalCatalogue`; helper `appVisibleWithTier(tenantId,personId,appId,tierId)`; dipanggil di `previewAccessAction` dan `submitAccessAction` sebelum `previewCircuit`, gagal → `generic`. |
| `apps/web-vite/src/components/DeskPortalPages.tsx:15-41` | Tipe `CatalogueTier` + `tiers/ownerName/color` di `CatalogueApp`; import `useNavigate/useParams`, `Modal`, `focusFirstError/FieldErrors`. |
| `apps/web-vite/src/components/DeskPortalPages.tsx:53-158` | `NewToolModal`: judul/intro/label/error/toast verbatim §6.4; validasi nama wajib + alasan ≥10; sukses hanya `result.ok===true && ticketNumber number`; `redirect` (tanpa people) → notice direktori tanpa navigasi; 401 → login. |
| `apps/web-vite/src/components/DeskPortalPages.tsx:160-309` | `DeskCataloguePage`: kartu belum dimiliki → `Link to="/user/desk/request/$appId" params={{appId}}`; held/pending tetap `/user/desk/mine`; "Minta alat baru" kini `<button>` pembuka modal (bukan `Link` tiket); modal ter-render dengan prefill dari pencarian. |
| `apps/web-vite/src/components/DeskPortalPages.tsx:311-364` | Tipe preview/submit lokal (`DrawerPreviewData`, `PreviewResult`, `SubmitAccessResult`), helper label biaya bulanan + durasi + peran langkah (termasuk gabungan "Manajer + Pemilik akses"). |
| `apps/web-vite/src/components/DeskPortalPages.tsx:365-~660` | `DeskRequestAccessPage`: loader `portal/desk` yang sama; app tak ditemukan (hidden/unknown/arsip) → "Layanan tidak ditemukan." tanpa form; `personId` kosong / respons `redirect` → notice direktori tanpa loop; tier kosong → notice §6.4; preview ulang tiap ganti tier; panel alur (langkah + provisioning otomatis/manual + notice blocked/budget-block/SoD; tombol kirim disabled saat blocked); label masa `null`→"Permanen"; submit persis §7.1; tombol "Batal" → `/user/desk`. |
| `apps/web-vite/src/components/DeskPortalPages.tsx` (DeskMyAccessPage) | CTA "Minta akses" → `/user/desk` (sebelumnya form tiket umum). |
| `apps/web-vite/src/route-tree.tsx:50,631-637,660,760` | Registrasi `deskRequestApp` (`/user/desk/request/$appId`) di `deskPortalLayout`; legacy `/desk/request/$appId` ikut redirect warisan `/desk*` → `/user/desk*`. |
| `apps/web-vite/src/lib/desk-tabs.ts:5-7,33` | `/user/desk/request` & `/user/desk/request/*` dihitung tab Katalog. |
| `apps/web-vite/src/lib/desk-tabs.test.ts` | Kasus unit: rute request → Katalog, tepat satu tab aktif. |
| `apps/web-vite/src/styles.css` (blok `.sd-request-*` setelah `.sd-result`) | Kelas form baru dari token existing (`.sd-request-card/field/label/options/option/textarea/circuit/step/foot`), `:has(input:checked)` untuk opsi terpilih, NOL inline style. Copy §6.4 di komponen (pola halaman desk lain), panel lain tidak diubah. |

Catatan sadar (§6.5.2 vs §11.3): tombol "Kirim permintaan" dinonaktifkan saat
busy/preview belum termuat/preview `blocked`, tetapi sengaja TIDAK dinonaktifkan
hanya karena alasan <10 — supaya klik kirim tetap memunculkan error inline
"Alasan wajib diisi (min. 10 karakter)." (acceptance §11.3 "nol request ke BE"
terpenuhi karena validasi berjalan sebelum `callAction`).

## Verifikasi (bun-first, tanpa install — `node_modules` sudah ada)

```
bun run typecheck            # apps/web-vite  → hijau (tsc --noEmit, tanpa output error)
bun run typecheck            # apps/hono-be   → hijau
bun x vitest run --project unit apps/web-vite/src/lib/desk-tabs.test.ts apps/hono-be/src/routes/resources.test.ts
                             → Test Files 2 passed, Tests 49 passed
bun run build                # apps/web-vite (SEKALI) → ✓ built in 2.54s
```

- **BUILD_ID**: `index-CJ3yioZU.js` (aset JS hasil `vite build`,
  `dist/assets/index-CJ3yioZU.js`, CSS `index-DBwoxzUM.css`).
- **Bukti grep CTA**: `grep -c "user/help/requests/new" apps/web-vite/src/components/DeskPortalPages.tsx` → `0`.
  Tertinggal hanya tautan "Lihat tiket" ke detail tiket existing di mine/approvals/history (bukan CTA form ini).
- **Bukti kill-list**: `grep -rn "better-auth\|BETTER_AUTH_SECRET"` pada file yang disentuh → `0 hit`.
- **Supply-chain**: NOL dependency baru, NOL install (`node_modules` existing), NOL perubahan lockfile/manifest, NOL `pnpm/npm/npx`, NOL secret di env/log/diff.
- **Batas dijaga**: NOL migrasi/DB destruktif, NOL nginx/www/env/compose/`ee/`, NOL action/loader/route BE baru, NOL perubahan allowlist (`portal/previewAccessAction`, `portal/submitAccessAction`, `portal/requestToolAction` sudah terdaftar + guard P1 existing).

## Matriks acceptance (§11 SA-0023)

| # | Kriteria | Hasil implementasi | Bukti |
|---|---|---|---|
| 1 | "Minta akses" tidak membuka form tiket; halaman sendiri berisi Layanan otomatis, Tingkat, Masa, Alasan, Catatan; TANPA Subjek/Modul/Urgensi/Teknis-Fitur | ✅ Kartu → `/user/desk/request/$appId`; form hanya field akses + panel alur | `DeskPortalPages.tsx` kartu + `DeskRequestAccessPage`; grep CTA lama = 0 |
| 2 | Submit valid → access request (bukan tiket technical/feature), toast bernomor, tampil di mine + antrean approver | ✅ `submitAccessAction` → tiket `access_request` + `access_requests` via domain existing; toast bernomor §6.4; sukses → `/user/desk/mine`; antrean approver dari loader existing `/user/desk/approvals` | `DeskPortalPages.tsx:482,512-513`; domain `packages/desk` tidak diubah |
| 3 | Alasan kosong/<10 → inline "Alasan wajib diisi (min. 10 karakter).", nol request BE | ✅ Validasi sebelum `callAction`, fokus field pertama | `DeskRequestAccessPage` submit handler |
| 4 | Hidden app via URL → "Layanan tidak ditemukan." tanpa form; action langsung UUID hidden → gagal generik, tanpa baris baru | ✅ FE cari di `catalogue` loader (hidden tidak ada); BE `appVisibleWithTier` menolak sebelum `previewCircuit`/`submitAccessRequest` | `DeskPortalPages.tsx:559`; `actions.ts:93,131` |
| 5 | Anon → `/login?next=/user/desk/request/...`, tanpa bocor katalog | ✅ Guard P1 `_user_portal` existing + loader/action 401 existing; komponen juga mengalihkan 401 dari action ke login `next` | `route-tree.tsx` `deskRequestApp` di bawah `userPortalLayout` |
| 6 | "Minta alat baru" modal sendiri (Nama + Alasan), toast bernomor, tiket `tool_request` | ✅ `NewToolModal` via `portal/requestToolAction`; intro menyatakan dicatat sebagai permintaan alat baru | `DeskPortalPages.tsx:61-158` |
| 7 | Tanpa toast palsu: gagal (blocked/duplicate/500) → hanya toast gagal merah + inline | ✅ Sukses mensyaratkan `res.ok && result.ok===true && ticketNumber number`; semua jalur lain `toast(..., "dang")` | submit handler akses + modal |
| 8 | Preview & blocked: ganti tier → panel berubah; blocked → kirim disabled + notice | ✅ Preview dimuat ulang per tier; notice blocked/budget-block/SoD; tombol disabled saat `blocked`/`budgetBlocked` | `DeskRequestAccessPage` |
| 9 | Tanpa people → notice direktori, tanpa loop, tanpa form | ✅ `personId` kosong dari loader ATAU respons action ber-`redirect` → notice "Akun Anda belum terdaftar di direktori karyawan. Hubungi admin HelpDesk." | `DeskRequestAccessPage` |
| 10 | Nol regresi: katalog/mine/approvals/history, redirect legacy, guard P1; typecheck+build hijau | ✅ Rute lama tidak diubah perilakunya; legacy ditambah `/desk/request/$appId`; unit `desk-tabs` + `resources` 49 passed; typecheck FE+BE hijau; vite build hijau | Perintah di atas |

## Di luar scope (dibiarkan apa adanya)

- Gap `portal/decideAction` untuk approver non-admin (§9.2 SA) — tidak disentuh.
- `DESK_PORTAL_FORMS` basi di `pages/forms.ts` — diabaikan (nol import), tidak dihapus demi diff minimal.
- Perluasan akses dari "Akses Saya" (`extendsGrantId`) — backlog terpisah; form ini selalu `null`.
- Runtime browser/E2E (data staging, sesi SSO, app hidden nyata) adalah ranah QA; verifikasi DEV di sini = typecheck + unit terkait + build + grep di atas.
