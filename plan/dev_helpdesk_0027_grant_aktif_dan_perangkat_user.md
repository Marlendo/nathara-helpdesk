# DEV-HelpDesk 0027 — D1 grant prematur tidak tampil "Aktif" + D2 hapus section "Perangkat saya" dari portal user

> Defect report human setelah deploy 0026 (HEAD `2511832`). Konteks tugas **tidak membawa
> `defect_id`** → tidak ada transisi Testeriva yang dijalankan (tidak mengarang ID).
> Workdir: `/home/marlendo/nathara/nathara-helpdesk`, branch `main`. Tidak ada deploy,
> tidak ada migrate, tidak ada perubahan worker/skema/domain.

---

## 1. D1 (High) — grant terikat request hanya tampil aktif bila request.state = 'active'

**Akar:** submit dengan `approval_levels = 0` membuat grant SEKETIKA (request masih
`provisioning` = "Diproses admin HelpDesk", admin belum menyerahkan akses/keterangan).
Loader `myAccess` dulu mengembalikan semua grant non-revoked, sehingga kartu
"Akses aktif" menampilkan "Aktif · Berlaku sampai …" padahal provisioning belum selesai.

**Fix (layer loader/display saja):**

| File:line | Perubahan |
|---|---|
| `apps/hono-be/src/webshim/tree/lib/desk/my-access-grants.ts:29` (`isShownAsActiveGrant`), `:38` (`filterShownActiveGrants`) | **BARU** — helper MURNI tanpa DB: grant tanpa request (`requestId` null, direct grant admin "Berikan akses") → selalu tampil; grant terikat request → tampil hanya bila state request persis `'active'`; state lain / request tak ditemukan → tidak tampil (fail-closed tampilan) |
| `apps/hono-be/src/webshim/tree/lib/desk/portal-data.ts:38` | import helper |
| `apps/hono-be/src/webshim/tree/lib/desk/portal-data.ts:484-513` | di `myAccess`: ambil state semua request terikat grant (query `accessRequests.id/state` untuk `requestId` non-null — request `'active'` memang TIDAK ada di `reqRows` karena `reqRows` hanya OPEN_STATES + refused), saring `grantRows` dengan `isShownAsActiveGrant(row.g, stateByRequestId)` sebelum mapping ke `MyGrant[]`. Mapping `deliveryNote` tidak berubah |
| `apps/hono-be/src/webshim/tree/lib/desk/my-access-grants.test.ts` | **BARU** — 8 test unit murni: provisioning/awaiting_*/provisioning_failed/refused/cancelled tak tampil, active tampil, request hilang tak tampil, direct grant selalu tampil, campuran + urutan, daftar kosong |

**Tidak diubah:** worker, skema, domain `packages/desk`, jalur buat grant (grant tetap
dibuat saat submit — hanya tampilannya yang ditahan). Keterangan akses tetap tampil:
kartu permintaan membaca `deliveryNote` request (LEFT JOIN grant request ini, tetap),
kartu akses aktif membaca `deliveryNote` grant (tetap). Selama masih diproses, user
melihat akses di kartu "Permintaan saya" dengan tahap "Diproses admin HelpDesk";
kartu "Akses aktif" kosong → "Belum ada akses aktif atas nama Anda."

## 2. D2 (Medium) — hapus section "Perangkat saya" dari `/user/desk/mine`

| File:line | Perubahan |
|---|---|
| `apps/web-vite/src/components/DeskPortalPages.tsx` (ex section `:945-966`) | section **"Perangkat saya"** dihapus total dari `DeskMyAccessPage`; variabel `hardware` dihapus |
| `apps/web-vite/src/components/DeskPortalPages.tsx:754-756` | tipe `MyHardware` + field `hardware` pada `MyAccess` FE dihapus (field JSON dari loader BE diabaikan) |
| `apps/web-vite/src/components/DeskPortalPages.tsx:838,858` | komentar SD-E2 + copy intro: "…dan perangkat yang terdaftar atas nama Anda" → "Pantau permintaan dan akses yang sedang Anda gunakan." |

**Tidak dihapus (nol destruktif):** tabel `hardware_assets`, query hardware di loader
BE (`portal-data.ts` tetap mengembalikan field `hardware` — tidak dirender FE),
route/tabel/form admin **Perangkat Keras** (`/app/desk/hardware`,
`route-tree.tsx:338` utuh), `ownsHardware`. **Tidak ada** link/menu portal-user lain
menuju perangkat: tab portal hanya Katalog + Akses Saya (`desk-tabs.ts:15-18`),
dashboard user tidak punya kartu perangkat (cek 0027, 0 hit).

## 3. Bukti grep gate (output aktual)

```
== D1 filter terpasang ==
portal-data.ts:38   import { isShownAsActiveGrant } from "./my-access-grants";
portal-data.ts:499  .filter((row) => isShownAsActiveGrant(row.g, stateByRequestId))
my-access-grants.ts:29  isShownAsActiveGrant — requestId null → true; else state === "active"

== D2 Perangkat saya (web-vite/src + hono-be/src, non-test) ==
0 hits (hanya komentar migrasi 0027 D2 di DeskPortalPages.tsx:755)

== admin hardware tetap ==
route-tree.tsx:338  path: "/app/desk/hardware"  (Perangkat Keras admin — utuh)

== better-auth kill-list jalur deploy ==
grep better-auth|BETTER_AUTH_SECRET di web-vite/src + my-access-grants.ts + portal-data.ts → 0 hits

== pre-exec scan file tersentuh ==
pola curl|sh / wget|sh / ~/.ssh / child_process / eval( / miner / base64 blob → 0 temuan

== supply-chain ==
NOL dependency baru; git status hanya 2 file M + 2 file baru (helper+test) + plan ini;
package.json/bun.lock tidak berubah; tidak ada install yang dijalankan
```

Salinan legacy `apps/web` (Next, bukan jalur deploy SPA) **tidak diubah** per konvensi
0026 — fix berlaku pada jalur deploy `web-vite` + `hono-be` (webshim).

## 4. Output verifikasi (bun-first)

```
apps/web-vite    bun run typecheck  → exit 0 ($ tsc --noEmit)
apps/hono-be     bun run typecheck  → exit 0
packages/db      bun run typecheck  → exit 0
packages/desk    bun run typecheck  → exit 0

bun x vitest run --project unit \
  apps/hono-be/src/webshim/tree/lib/desk/my-access-grants.test.ts \
  apps/hono-be/src/webshim/tree/lib/desk/catalogue-view.test.ts \
  apps/hono-be/src/webshim/tree/lib/desk/portal-person.test.ts \
  apps/web-vite/src/lib/desk-tabs.test.ts
  → Test Files 4 passed (4) · Tests 35 passed (35)   [8 test baru D1]

cd apps/web-vite && bun run build     (SEKALI)
  → ✓ 160 modules transformed · built in 1.81s
    dist/assets/index-CcvQr0Us.js 483.74 kB (gzip 143.89 kB) · css 71.55 kB — dist tidak ter-track git
```

Tidak dijalankan: migrate (tidak ada perubahan skema), deploy (milik DevOps),
probe HTTP live (tugas QA). PATH bun di shell non-interaktif: `~/.bun/bin/bun`.

## 5. Batasan yang dijaga

- NOL ubah worker/skema/domain/guard/toast anti-palsu; NOL dep baru; NOL migrate;
  NOL sentuh `ee/`; NOL destruktif hardware (data+admin utuh); copy Indonesia.
- BUILD_ID build lokal: `index-CcvQr0Us.js` (lihat §4). Acceptance QA: submit baru →
  kartu permintaan "Diproses admin HelpDesk" TANPA entri "Akses aktif"; admin tandai
  tersedia → grant(request) `active` muncul di "Akses aktif" + keterangan; direct
  grant admin langsung aktif; `/user/desk/mine` tanpa section Perangkat saya;
  `/app/desk/hardware` admin tetap berfungsi.
