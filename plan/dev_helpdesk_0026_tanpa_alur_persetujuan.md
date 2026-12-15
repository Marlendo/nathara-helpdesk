# DEV-HelpDesk 0026 — Tanpa alur persetujuan (akses = tiket admin) + hapus halaman Persetujuan/Riwayat user

> Implementasi `plan/sa_helpdesk_0026_tanpa_alur_persetujuan.md` (commit plan `c7b9b45`) + gate
> `plan/sec_helpdesk_0026_gate_supply_chain.md` (PASS WITH NOTES, commit `51c8f48`).
> Workdir: `/home/marlendo/nathara/nathara-helpdesk`, base HEAD `1cc790c`, branch `main`.
> SOP defect: konteks tugas **tidak membawa `defect_id`** → tidak ada transisi Testeriva yang dijalankan (tidak mengarang ID). Tidak ada deploy, tidak ada migrate ke DB deployment (milik DevOps, gate F3 security).

---

## 1. Perubahan per file (file:line final)

### DB — migrasi 0033 (tepat 2 statement, 0 drift)

| File | Perubahan |
|---|---|
| `packages/db/src/schema/desk.ts:292` | `approvalLevels … .default(1)` → `.default(0)` + komentar "0 = tanpa persetujuan (default produk)" |
| `packages/db/drizzle/0033_pale_wild_pack.sql` | **BARU**, hasil `bun run db:generate` (1 statement `ALTER … SET DEFAULT 0`) + baris `UPDATE` manual ditambahkan sebelum statement selesai. Isi final tepat 2 statement (catatan §3) |
| `packages/db/drizzle/meta/0033_snapshot.json` | BARU dari generate |
| `packages/db/drizzle/meta/_journal.json` | idx 33 `0033_pale_wild_pack` dari generate |

NOL edit migrasi ≤0032. **Migrasi TIDAK dijalankan ke DB deployment** — diserahkan ke DevOps (urutan wajib: hitung pending pra-migrate → migrate 0033 → verifikasi → baru deploy app; bukti `SELECT id,name,approval_levels` pra-migrate untuk rollback).

### BE — KILL `portal/decideAction` atomik (sec F2/Medium, 4 titik dalam 1 commit)

| Titik | File:line | Perubahan |
|---|---|---|
| 1. allowlist portal | `apps/hono-be/src/routes/actions.ts:66-81` | entry `"portal/decideAction"` dihapus dari `PORTAL_ACTIONS`; komentar SA-0024 diganti catatan SA-0026 |
| 2. signature manifest | `apps/hono-be/src/webshim/action-manifest.ts:117` | baris `"portal/decideAction": "object"` dihapus |
| 3. export action | `apps/hono-be/src/webshim/tree/app/desk/actions.ts` | export `decideAction` (ex :239-266) dihapus; import `decideApproval` + `approvalStatus` dibuang (keduanya hanya dipakai di situ) |
| 4. `approvalStatus` | `apps/hono-be/src/webshim/tree/lib/desk/portal-data.ts` (ex :699-717) | fungsi dihapus (pemakai tunggal = `decideAction`) |
| 5. consumer legacy shim (F6) | `apps/hono-be/src/webshim/tree/components/desk/portal/approvals.tsx` | distub: import `decideAction` dibuang, komponen menjadi stub tanpa jalur keputusan (0 importer di jalur bridge) |
| 6. test regresi | `apps/hono-be/src/routes/actions-portal-guard.test.ts:32-40` | test baru: `PORTAL_ACTIONS.has("portal/decideAction") === false` |
| 7. createApp eksplisit 0 | `apps/hono-be/src/webshim/tree/app/app/desk/apps/actions.ts:24` | `approvalLevels: 1` → `0` |

Karena rute bridge didaftarkan dari **export modul** (`routes/actions.ts` loop `Object.entries(mod)`), menghapus export membuat `POST /v1/actions/portal/decideAction` tidak terdaftar sama sekali → **404 untuk P1 maupun A1** (bukan 403). Probe hidup = tugas QA (sec §QA F2), tidak dijalankan DEV.

**KEEP (tidak disentuh):** loader `portal/desk/approvals|history` di `routes/resources.ts:524,535` tetap read-only tanpa UI (fix IDOR `personOf` F1 0025 utuh); `pendingApprovals`/`decisionHistory`/`absencePanel` di `portal-data.ts` tetap; gerbang `appVisibleWithTier` di preview/submit tetap; domain `packages/desk` (circuit/requests/grants/provisioning) NOL ubah; `apps/worker` NOL ubah.

### FE user — portal

| File:line | Perubahan |
|---|---|
| `apps/web-vite/src/lib/desk-tabs.ts:15-18` | `DESK_TABS` = 2 tab (Katalog, Akses Saya); komentar diperbarui |
| `apps/web-vite/src/lib/desk-tabs.test.ts` | ditulis ulang per SA §10: 2 tab, `/approvals`+`/history` → `null`, request form tetap Katalog, maks 1 tab aktif |
| `apps/web-vite/src/route-tree.tsx:45-51,620-633` | import `DeskApprovalsPage`/`DeskHistoryPage` dihapus; route `/user/desk/approvals` + `/user/desk/history` menjadi `beforeLoad` redirect ke `/user/desk/mine` (legacy `/desk/approvals|history` tetap lewat `portal-paths` ke `/user/desk/...` lalu ke mine) |
| `apps/web-vite/src/components/DeskPortalPages.tsx` | (a) `DeskApprovalsPage` + `DeskHistoryPage` dihapus dari file + tipe `ApprovalItem`/`ApprovalsPayload`/`DecisionRow`/`HistoryPayload`; (b) badge level `BADGES` dihapus (katalog: badge hanya Ditunda/Menunggu; header form: tanpa badge level); (c) `previewRoleLabel` dihapus; (d) panel "Alur persetujuan" → section **"Penanganan permintaan"** (`:657`) berisi "Permintaan akan ditangani admin HelpDesk." (`:686`) + catatan "Pantau status dan keterangan akses di Akses Saya." (`:689`), tetap memuat `previewError` + tombol Muat ulang dan pesan defensif sod/budget/blocked bila benar-benar terjadi; (e) intro form (`:567`) + helper alasan (`:619`) + helper catatan (`:641`) diganti "admin HelpDesk"; (f) toast sukses (`:492`) = `Permintaan akses terkirim. Nomor #<n> akan ditangani admin HelpDesk.`; (g) `currentStep` state `provisioning` → "Diproses admin HelpDesk" (`:831`, opsional SA §7.4) |
| `apps/web-vite/src/components/UserDashboardPage.tsx:99` | deskripsi kartu → "Katalog akses, permintaan akses, dan akses aktif Anda." |
| `apps/web-vite/src/components/PortalShell.tsx:212-216` | komentar contoh `/user/desk/approvals` → `/user/desk/mine` (doc only) |

`previewAccessAction(appId, null)` tetap dipanggil untuk daftar durasi; validasi alasan min. 10 karakter + `noPeopleRedirect` tetap. Tidak ada endpoint baru.

### Admin queue

| File:line | Perubahan |
|---|---|
| `apps/web-vite/src/components/DeskRequestsPage.tsx:276-284` | `canDecide`: syarat `current.step === "owner"` dihapus → step apa pun milik person login (`approverPersonId === mePersonId && requester !== me`). BE domain tetap penegak (sec §2) |
| `apps/web-vite/src/components/DeskRequestsPage.tsx:552-556` | cabang notice bertautan ke `/user/desk/approvals` dihapus; diganti catatan "Keputusan dilakukan oleh {approverName}." untuk semua step |

Detail admin tetap menampilkan "Alur persetujuan" read-only (data lama) + Tandai tersedia + Berikan/Cabut akses (SA §6.4 KEEP).

---

## 2. Bukti grep gate (output aktual)

```
== G1 decideAction (hono-be/src + web-vite/src) ==
apps/hono-be/src/routes/actions.ts:66: * SA-0026 — `portal/decideAction` DICABUT total …   (komentar migrasi)
apps/hono-be/src/routes/actions-portal-guard.test.ts:32,36: test regresi has()===false
apps/hono-be/src/webshim/tree/components/desk/portal/approvals.tsx:6-7: komentar stub
→ 0 code hit (export/entry/signature/call); hanya komentar migrasi + test anti-regresi

== G2 approvalStatus ==            0 hits
== G3 better-auth kill-list ==      grep better-auth|BETTER_AUTH_SECRET di web-vite/src,
    webshim/tree/app/desk, portal-auth.ts → 0 hits (SA Auth Kill-List tetap bersih)
== G4 manifest/lockfile ==         git diff --stat -- "**/package.json" bun.lock → kosong;
                                    git status --short path yang sama → kosong
== G5 schema default ==            desk.ts:292 …default(0)
== G6 migrasi 0033 ==              2 statement (lihat §3); grep -c ";" = 2
== G7 loaders KEEP ==              resources.ts:524,535 + PORTAL_RESOURCE_KEYS:624-625 utuh
== G8 FE approver page ==          DeskApprovalsPage/DeskHistoryPage → 0 hits di web-vite/src;
                                    /user/desk/approvals|history hanya tersisa sebagai path route redirect
== G9 ee/ ==                       git status --short -- ee/ → kosong (stub ee-desk 0025 tetap)
== G10 pre-exec scan ==            pola curl|sh/eval/child_process/~/.ssh/miner di file tersentuh → 0 temuan baru
```

Supply-chain: NOL dependency baru, NOL `bun add`, NOL perubahan `package.json`/`bun.lock` (G4), NOL hook baru. `db:generate` memakai `drizzle-kit ^0.31.0` existing (allowlist sec §1).

---

## 3. Catatan migrasi 0033 (2 statement)

Isi final `packages/db/drizzle/0033_pale_wild_pack.sql` — persis SA §6.2:

```sql
ALTER TABLE "app"."desk_apps" ALTER COLUMN "approval_levels" SET DEFAULT 0;--> statement-breakpoint
UPDATE "app"."desk_apps" SET "approval_levels" = 0 WHERE "approval_levels" <> 0;
```

- Statement 1 = hasil drizzle-kit dari perubahan default schema. Generate menghasilkan **hanya** statement itu → 0 drift snapshot/journal di luar idx 33.
- Statement 2 = migrasi data manual SEBELUM migrate (sesuai SA): idempoten (jalan ulang = no-op), non-destruktif (0 DROP/DELETE), `access_approvals` historis tidak diubah.
- `bun run check:migrations` → `✅ 34 migrations, et le schéma n'en réclame aucune de plus.`
- **Belum di-apply ke DB mana pun oleh DEV.** Gate DevOps (sec F3): simpan `SELECT id, name, approval_levels FROM app.desk_apps ORDER BY name` + hitung `access_approvals WHERE decision='pending'` (bila >0 → STOP + eskalasi PM) → `cd packages/db && bun run db:migrate` → verifikasi `approval_levels <> 0` = 0, `column_default='0'`, jumlah approvals tidak berubah → baru deploy app. Rollback: forward-only, restore nilai dari bukti pra-migrate.

---

## 4. Output verifikasi (bun-first, perintah exact SA §9)

```
packages/db      bun run typecheck  → exit 0 ($ tsc --noEmit, tanpa error)
packages/desk    bun run typecheck  → exit 0
apps/hono-be     bun run typecheck  → exit 0
apps/web-vite    bun run typecheck  → exit 0

bun x vitest run --project unit apps/web-vite/src/lib/desk-tabs.test.ts \
    apps/hono-be/src/routes/actions-portal-guard.test.ts \
    apps/hono-be/src/routes/resources.test.ts
  → Test Files 3 passed (3) · Tests 60 passed (60)   [termasuk test baru has("portal/decideAction")===false]

bun x vitest run --project unit packages/desk/src/circuit.test.ts
  → Test Files 1 passed (1) · Tests 28 passed (28)

cd apps/web-vite && bun run build     (SEKALI)
  → ✓ 160 modules transformed · built in 1.82s
    dist/assets/index-*.js 484.42 kB (gzip 144.06 kB) · css 71.55 kB — dist tidak ter-track git
```

Tidak menjalankan: migrate (DB deployment milik DevOps), probe HTTP live 404 (tugas QA per sec §QA — bentuk probe: `POST /v1/actions/portal/decideAction` sebagai P1 **dan** A1 → keduanya 404; `preview/submit` tetap P1, anon 401).

---

## 5. Batasan yang dijaga

- NOL dependency baru; NOL auth/JWKS/secret disentuh; NOL edit migrasi ≤0032; NOL sentuh `ee/` (stub `ee-desk` dari 0025 tetap); NOL nginx/www/DB-destruktif/env/compose.
- Salinan legacy `apps/web` (Next, bukan jalur deploy SPA) **tidak diubah** per sec F6 — kill berlaku pada jalur deploy `web-vite` + `hono-be` (webshim). Loader approvals/history BE tetap ada read-only tanpa UI (SA §6.3).

## 6. Build/deploy handoff

- BUILD_ID: n/a (build lokal: `index-lNeuz3s8.js`, lihat output §4 poin build).
- Urutan deploy (DevOps): gate F3 pra-migrate → migrate 0033 → verifikasi SQL SA §6.2 → deploy app (FE baru sebelum migrasi = submit bisa `blocked` lagi, SA R2).
- Acceptance QA: SA §10/§11 (user tanpa manajer submit tanpan pesan blocked; 0 baris `access_approvals` baru; deep link lama berakhir di `/user/desk/mine`; probe 404 F2 untuk P1+A1; non-regresi IDOR loader + hidden app).
