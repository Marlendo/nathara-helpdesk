# DEV-HelpDesk 0028 — Status eksplisit Setujui/Tolak permintaan akses (SA-0027)

> Implementasi `plan/sa_helpdesk_0027_status_setujui_tolak.md` (f9df273) +
> `plan/pm_helpdesk_0027_status_setujui_tolak.md` + gate
> `plan/sec_helpdesk_0027_gate_supply_chain.md` (PASS WITH NOTES, eccc392).
> Workdir: `/home/marlendo/nathara/nathara-helpdesk`, branch `main`, baseline `051b062`.
> Konteks tugas **tidak membawa `defect_id`** → tidak ada transisi Testeriva yang
> dijalankan (tidak mengarang ID). Tidak ada deploy, tidak ada migrate ke DB
> deployment, tidak ada perubahan worker/skema/compose/env. `ee/` tidak disentuh.

---

## 1. Domain (`packages/desk`)

| File:line | Perubahan |
|---|---|
| `packages/desk/src/requests.ts:418` (`rejectAccessRequest`) | **BARU** — validasi SEBELUM transaksi: UUID kanonis (SEC F2) + `reason` non-string→`""` lalu trim 5–500 (`invalid_input`); di dalam `inTenant`: `requireEntitlement` + `requireAgent`, lookup `tenantId+id`, state wajib ∈ `OPEN_REQUEST_STATES` (selain itu `invalid_state`); approval pending→`skipped` tanpa comment; request `refused`+`stoppedAtState`+`decidedAt`; grant hidup (`tenantId+requestId+revokedAt IS NULL`)→`revokedAt`+`revokeReason=alasan`+`revokeScheduledAt=null`; job `queued/manual/failed`→`cancelled`; tiket `resolved`; SATU audit `desk.request.rejected` (target `access_request`, `after.reason`+`comment`); email penolakan existing (`request_decided`, alasan dikutip) |
| `packages/desk/src/api.ts:185` | export wrapper `rejectAccessRequest` (setelah `revokeAccess`) |
| `packages/desk/src/audit.ts:38,214` | tambah `"desk.request.rejected"` ke `DESK_AUDIT_ACTIONS` + render memakai key existing `desk.domain.audit.refused` (sufiks komentar otomatis menampilkan alasan). NOL kunci i18n baru |
| `packages/desk/src/provisioning.ts:115-126` | **HARDENING WAJIB SEC F1**: guard grant-revoked dipersempit `job.action === "create" && grant.revokedAt` dan ditempatkan SEBELUM update `done` → job `cancelled` + audit `desk.provisioning.failed` (`error:"grant_revoked"`) + `return` (tanpa `grantedAt`/`deliveryNote`/email). Job `disable`/`delete` alur Cabut akses tetap sah `done` |
| `packages/desk/src/provisioning.ts:142` | `completeJob`: request `active` kini juga menulis `decidedAt: now` (SA §3.4) |
| `packages/desk/src/requests.ts:6,15` | import tambahan: `provisioningJobs`, `requireAgent` |

**Setujui tidak berubah jalurnya**: `markProvisionedAction(jobId, deliveryNote)` →
`markProvisioned` → `completeJob` tetap satu-satunya jalur penyerahan manual (SA §0.1).
Tidak ada action/endpoint approve kedua.

## 2. Action surface + guard (A1, bukan P1)

| File:line | Perubahan |
|---|---|
| `apps/hono-be/src/webshim/tree/app/app/desk/requests/actions.ts:68` | **BARU** `rejectAccessRequestAction(requestId, reason)` → `requireDeskAgent()` + domain; approve lama `markProvisionedAction` utuh |
| `apps/hono-be/src/webshim/action-manifest.ts:52` | `"desk-requests/rejectAccessRequestAction": "object"` (preseden edit manual 0022; tanpa ini argumen positional tidak terbaca) |
| `apps/hono-be/src/routes/actions-desk-guard.test.ts` | **BARU** — manifest `object`; `PORTAL_ACTIONS.has(...) === false` (A1); POST anon via `requireSso` → 401 |

Bridge otomatis memasang `requireSso` karena action tidak ada di `PORTAL_ACTIONS`
(`routes/actions.ts:131-135`). `PORTAL_ACTIONS` TIDAK diubah. Guard/SSO/`personOf`
(F1 IDOR) tidak berubah.

## 3. Loader/data

| File:line | Perubahan |
|---|---|
| `apps/hono-be/src/webshim/tree/lib/desk/access-status.ts` (+test) | **BARU** helper MURNI `refusalReasonOf(after)`: `reason` menang atas `comment`, fallback bila kosong, non-objek/non-string→`null` |
| `apps/hono-be/src/webshim/tree/lib/desk/it-data.ts:285,424-433,504` | `RequestDetail.rejection` (hanya `refused`: jurnal terbaru `desk.request.rejected\|desk.approval.refused` → fallback `grant.revokeReason`, `at` = event/`decidedAt`) + `grant.revokeReason` |
| `apps/hono-be/src/webshim/tree/lib/desk/it-data.ts:537` | **BARU** `accessRequestOfTicket(tenantId, ticketId)` — filter `tenantId` EKSPLISIT di semua query (SEC F6), field persis tipe SA (tanpa person/email/`deliveryNote`), NOL tulis |
| `apps/hono-be/src/webshim/tree/lib/desk/portal-data.ts:325,484` | `MyRequest.decisionReason` (jurnal per-request `refused` → fallback komentar approval `refused`) + `decidedAt`; approvals select tambah `comment`. Tetap ter-scope `personId` sesi (F1), tidak ada parameter query baru |
| `apps/hono-be/src/routes/loaders.ts:187,213` | loader detail tiket menambah `linkedAccessRequest` (A1 existing, tanpa parameter baru) |

## 4. UI live (`apps/web-vite`)

| File:line | Perubahan |
|---|---|
| `apps/web-vite/src/lib/access-status.ts` (+test) | **BARU** label kanonis bersama: `provisioning`→Menunggu admin, `active`→Disetujui, `refused`→Ditolak, `cancelled`→Dibatalkan, `provisioning_failed`→Perlu tindakan admin; `rejectReasonError` (cermin validasi domain) |
| `apps/web-vite/src/lib/form-copy.ts:80-90` | `markOk/markFail` kini konteks Setujui; tambah `rejectReasonRequired/TooLong`, `rejectTitle/Hint/Submit/Ok/Fail`. Hint SEC F3 verbatim: "Alasan ini dibaca pemohon dan tercatat di jurnal. Jangan tulis kredensial." Alasan tidak pernah di-log |
| `apps/web-vite/src/components/DeskRequestsPage.tsx:292,355,449,563,580,644-710` | label bersama `accessStateOf`; tombol+modal **"Setujui & beri akses"** = `markProvisionedAction` existing (modal keterangan 0025 tetap, hint JANGAN password tetap); tombol sekunder **"Tolak permintaan…"** (`canReject` = state terbuka) + modal alasan (`rejectAccessRequestAction`); banner: Ditolak+alasan (`refused`) / Disetujui+tanggal (`active`) / "Menunggu keputusan admin HelpDesk" (`provisioning*`); `refused/cancelled` tanpa tombol keputusan |
| `apps/web-vite/src/components/DeskPortalPages.tsx:824-827` | label bersama; `currentStep`: provisioning→"Menunggu keputusan admin HelpDesk", active→"Disetujui", refused→"Ditolak", cancelled→"Dibatalkan"; baris "Alasan penolakan: …" + tanggal untuk `refused` di `/user/desk/mine`; kartu grant tetap "Aktif" (konsep berbeda) |
| `apps/web-vite/src/components/TicketDetailPage.tsx:465,560` | `AccessRequestPanel` read-only untuk tiket `access_request` (status+alasan+link "Buka di Desk") setelah panel alat, sebelum thread; form balasan tiket generik TIDAK diubah |

Deviasi kecil dari teks SA (fungsional sama): (a) `dateOf` ternyata belum ada di
`TicketDetailPage.tsx` → helper lokal id-ID ditambah; (b) `refusalReasonOf` memakai
`comment` bila `reason` kosong/spasi (tetap memenuhi kasus SA §8), bukan `??` mentah.

## 5. Bukti gate (supply-chain + batasan)

```
== pre-exec scan file tersentuh ==
pola curl|sh / wget|sh / child_process / eval( / ~/.ssh / miner / base64 / fetch(http
→ 0 temuan (satu-satunya hit awal: kata "pool" di komentar api.ts:175 — false positive)
grep hooks preinstall/postinstall/prepare/patchedDependencies di semua package.json → 0 hit

== supply-chain delta ==
git diff HEAD -- package.json bun.lock apps/*/package.json packages/*/package.json → KOSONG
tidak ada bun add / install yang dijalankan; lockfile tidak berubah

== kill-list jalur deploy ==
grep -rn "better-auth|BETTER_AUTH_SECRET" apps/web-vite/src apps/hono-be/src/webshim/tree/app/desk apps/hono-be/src/webshim/tree/lib/portal-auth.ts → 0 hit

== batasan ==
git status ee/ → kosong (ee/ utuh, stub tetap)
label lama stateOf/STATE_LABEL/REQUEST_STATE di DeskRequestsPage+DeskPortalPages → 0
db:generate → "No schema changes, nothing to migrate" (tidak ada 0034, tidak ada file baru)
```

## 6. Output verifikasi (bun-first)

```
bun --filter @openhelpdesk/desk typecheck     → exit 0
bun --filter @openhelpdesk/db typecheck       → exit 0
bun --filter @openhelpdesk/hono-be typecheck  → exit 0
bun --filter @openhelpdesk/web-vite typecheck → exit 0

bun x vitest run --project unit \
  apps/hono-be/src/webshim/tree/lib/desk/access-status.test.ts \
  apps/hono-be/src/routes/actions-desk-guard.test.ts \
  apps/web-vite/src/lib/access-status.test.ts
  → Test Files 3 passed (3) · Tests 13 passed (13)  [4 refusalReasonOf + 3 guard + 6 label/alasan]

Regresi: resources.test.ts (IDOR F1 personOf) + actions-portal-guard.test.ts
         + my-access-grants.test.ts + form-copy.test.ts
  → Test Files 4 passed (4) · Tests 73 passed (73)

bun --filter @openhelpdesk/web-vite build   (SEKALI)
  → ✓ 161 modules transformed · built in 1.84s
    dist/assets/index-ki_ZpDQQ.js 486.01 kB (gzip 144.45 kB) · css 71.55 kB — dist tidak ter-track git
```

**Suite DB ditulis tetapi TIDAK dijalankan**: `packages/desk/src/requests.db.test.ts:345`
describe baru "admin reject (SA-0027)" — 5 kasus: (1) reject saat provisioning manual
(refused+grant revoked+job cancelled+tiket resolved+satu jurnal+email), (2) guard
`completeJob` job `running` pasca-reject (cancelled, tetap refused, tanpa email
`access_ready`), (3) alasan 5–500 + UUID kanonis + non-string + `agent_only`,
(4) Setujui tidak berubah (`decidedAt`+`deliveryNote`) + reject atas `active`→`invalid_state`,
(5) regresi SEC F1: job `disable` atas grant revoked tetap `done`.
Alasan tidak dijalankan: DB uji `helpdesk_test` TIDAK ada di cluster sentral
(read-only `SELECT datname ... LIKE 'helpdesk%'` → hanya `helpdesk`); menjalankannya
akan menulis ke DB deployment `helpdesk` — dilarang SA §8 + tugas. Perlu DevOps
menyediakan `helpdesk_test` termigrasi, lalu:
`DATABASE_URL=postgres://.../helpdesk_test bun x vitest run --project db packages/desk/src/requests.db.test.ts`

## 7. Catatan operasional (SEC F4) + rollback

- Race `running`: akun eksternal mungkin sudah tercipta sebelum Tolak. Guard hanya
  mencegah aktivasi/email. Jalur "Cabut akses" TIDAK tersedia untuk grant yang sudah
  `revokedAt` (redaksi SA §10 dikoreksi di sini): sinyal periksa connector manual =
  baris audit `desk.provisioning.failed` dengan `error:"grant_revoked"`. Backlog
  opsional PM: task disable manual untuk grant refused.
- Visibilitas loader portal tidak diubah (SA §5.2): `cancelled` tetap tidak tampil di
  Akses Saya (perilaku existing); label kanonis "Dibatalkan" tetap tersedia di helper.
- `db:migrate`/`db:rls` tidak dijalankan DEV (NOL perubahan skema; no-op milik deploy DevOps).
- Rollback: revert commit ini → UI/action lama; baris `refused` tetap data bisnis
  (tidak ada endpoint re-open); grant yang sudah revoked diberikan ulang via alur existing.
- BUILD_ID build lokal: `index-ki_ZpDQQ.js`. Acceptance QA: admin Setujui & beri akses
  (modal keterangan) ATAU Tolak permintaan… (alasan ≥5) di `/app/desk/requests/$id`;
  user melihat Menunggu admin → Disetujui/Ditolak (alasan tampil); panel status akses
  di tiket `access_request`; P1 ke action Tolak → 403, anon → 401.
