/**
 * Addendum 0024 §7.3–7.4 — antrean admin `/app/desk/requests` + detail `/$id`.
 *
 * Bukan DataView generik lagi: antrean berfilter (`?filter=` diteruskan ke
 * loader `desk/requests` → `accessQueue`) dan detail dengan tombol
 * kontekstual per state (Setujui/Tolak approver hanya bila admin = approver
 * owner saat ini — `me.personId` dari loader §10.3; Ingatkan; SA-0027
 * "Setujui & beri akses" = markProvisioned existing; "Tolak permintaan…"
 * admin dengan alasan; Cabut akses). Guard A1 diwariskan dari layout
 * `_app`; BE tetap sumber
 * kebenaran otorisasi (FE hanya menyembunyikan tombol).
 *
 * Toast anti-palsu (§9.3): sukses HANYA bila `result.ok === true`;
 * kegagalan = toast merah dengan copy §9.2, tidak pernah error mentah BE.
 */
import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useParams } from "@tanstack/react-router";
import { callAction, getLoader, unwrapResource, type ActionResult } from "../lib/api";
import { accessStateOf, rejectReasonError } from "../lib/access-status";
import {
  normalizeQueueData,
  parseQueueFilter,
  type QueueData,
  type QueueFilter,
} from "../lib/desk-requests";
import { COPY, focusFirstError, type FieldErrors } from "../lib/form-copy";
import { Modal } from "./Modal";
import { SharedPageHeader } from "./SharedPageHeader";
import { useToast } from "./ToastStack";

/* ---------------- Tipe payload (cermin it-data.ts) ---------------- */

type RequestState = string;

// QueueRow/QueueData/QueueFilter kini di `lib/desk-requests` (helper murni
// bersama parseQueueFilter + normalizeQueueData — lihat file itu untuk
// akar masalah envelope ganda yang dulu membuat antrean selalu kosong).

type ApprovalRow = {
  id: string;
  step: string;
  position: number;
  approverPersonId: string | null;
  approverName: string | null;
  onBehalfOfName: string | null;
  mergedSteps: string[];
  decision: "pending" | "approved" | "refused" | "skipped";
  comment: string | null;
  via: string | null;
  decidedAt: string | null;
  remindedAt: string | null;
  escalatedAt: string | null;
};
type RequestDetail = {
  id: string;
  ticketNumber: number;
  state: RequestState;
  createdAt: string;
  decidedAt: string | null;
  durationDays: number | null;
  justification: string | null;
  requester: { id: string; name: string; title: string | null; department: string | null; managerName: string | null };
  app: {
    name: string;
    ownerName: string | null;
    connector: { kind: string; name: string; status: string } | null;
    seatsPurchased: number | null;
    seatsUsed: number;
  };
  approvals: ApprovalRow[];
  job: { id: string; state: string; action: string; connectorKind: string; lastError: string | null } | null;
  grant: { id: string; grantedAt: string; expiresOn: string | null; revokedAt: string | null; deliveryNote: string | null; revokeReason: string | null } | null;
  /** SA-0027: alasan+tanggal penolakan (hanya untuk state refused). */
  rejection: { reason: string | null; at: string | null } | null;
  journal: Array<{ id: string; at: string; action: string; actorLabel: string | null }>;
};
type DetailPayload = { data: RequestDetail | null; me: { personId: string; name: string } | null };

/* ---------------- Helper ---------------- */

// SA-0027 §4: label kanonis dari helper bersama `lib/access-status`.
const STEP_LABEL: Record<string, string> = {
  manager: "Manajer",
  owner: "Pemilik akses",
  privileged: "Persetujuan istimewa",
  finance: "Keuangan",
};
const DECISION_LABEL: Record<string, string> = {
  pending: "Menunggu",
  approved: "Disetujui",
  refused: "Ditolak",
  skipped: "Dilewati",
};

function stepLabel(step: string): string {
  return STEP_LABEL[step] ?? step;
}
function dateOf(value: string | null | undefined): string {
  if (!value) return "—";
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return "—";
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" }).format(time);
}
function dateTimeOf(value: string | null | undefined): string {
  if (!value) return "—";
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return "—";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  }).format(time);
}
/** §9.3: desk-requests membungkus hasil bisnis di HTTP 200 — `result.ok` yang menentukan. */
function deskOk(res: ActionResult): boolean {
  return res.status < 400 && (res.result as { ok?: unknown } | undefined)?.ok === true;
}

/** 401 → login tanpa toast; selain itu copy §9.2 per status. */
function redirectIf401(res: ActionResult): boolean {
  if (res.status !== 401) return false;
  const next = window.location.pathname + window.location.search;
  window.location.assign(`/login?next=${encodeURIComponent(next)}`);
  return true;
}
function failureCopy(res: ActionResult, fallback: string): string {
  if (res.status === 403) return COPY.actionPermission;
  if (res.status === 0) return COPY.networkFail;
  return fallback;
}

/** Loader admin A1: 401 → login?next=, 403 → /403, lainnya → notice. */
function useAdminLoader<T>(path: string) {
  const [body, setBody] = useState<T | null>(null);
  const [notice, setNotice] = useState("");
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setBody(null);
    setNotice("");
    getLoader<unknown>(path, { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        if (res.status === 401) {
          const next = window.location.pathname + window.location.search;
          window.location.assign(`/login?next=${encodeURIComponent(next)}`);
          return;
        }
        if (res.status === 403) {
          window.location.assign("/403");
          return;
        }
        if (res.ok && res.data) {
          setBody(unwrapResource<T>(res.data));
          return;
        }
        setNotice(COPY.queueLoadError);
      })
      .catch(() => {
        if (!controller.signal.aborted) setNotice(COPY.queueLoadError);
      });
    return () => controller.abort();
  }, [path, nonce]);
  return { body, notice, reload: useCallback(() => setNonce((n) => n + 1), []) };
}

/* ---------------- Antrean (§7.3) ---------------- */

const FILTERS: Array<{ value: QueueFilter; label: string }> = [
  { value: "all", label: "Semua" },
  { value: "approval", label: "Menunggu persetujuan" },
  { value: "provision", label: "Penyediaan" },
  { value: "closed", label: "Selesai" },
];

export function DeskRequestsPage() {
  const search = useLocation({ select: (l) => l.searchStr });
  // Cermin parseQueueFilter BE: tak dikenal → `all` (default menampilkan
  // semua state terbuka termasuk `provisioning`, urut terbaru dulu dari BE).
  const filter: QueueFilter = parseQueueFilter(new URLSearchParams(search).get("filter"));
  const { body: rawBody, notice } = useAdminLoader<unknown>(
    `/resource/desk/requests?filter=${filter}`,
  );
  // Normalisasi di sini (bukan hanya unwrapResource satu lapis): payload
  // loader lama berbentuk `{ data: QueueData }` setelah unwrap, sehingga
  // `rows`/`counts` langsung selalu undefined dan antrean tampak kosong.
  const body: QueueData | null = normalizeQueueData(rawBody);
  // Loader sukses tapi payload bukan antrean → tampilkan error muat yang
  // sama, jangan terjebak "Memuat data…" selamanya.
  const queueNotice = notice || (rawBody != null && body === null ? COPY.queueLoadError : "");
  const rows = body?.rows ?? [];
  const counts = body?.counts;

  return (
    <section className="nh-page">
      <SharedPageHeader
        title="Permintaan akses"
        description="Antrean tiket akses yang menunggu persetujuan, penyediaan, atau selesai."
        actions={
          <Link to="/app/desk" className="nh-btn nh-btn-secondary">
            Katalog layanan
          </Link>
        }
      />
      <div className="nh-desk-tabs" role="tablist" aria-label="Filter permintaan">
        {FILTERS.map((f) => (
          <a
            key={f.value}
            href={f.value === "all" ? "/app/desk/requests" : `/app/desk/requests?filter=${f.value}`}
            role="tab"
            aria-selected={filter === f.value}
            className={`nh-desk-tab${filter === f.value ? " nh-is-active" : ""}`}
          >
            {f.label}
            {counts ? ` (${counts[f.value] ?? 0})` : ""}
          </a>
        ))}
      </div>
      {queueNotice ? <p className="nh-error" role="alert">{queueNotice}</p> : null}
      {!body && !queueNotice ? <p className="nh-muted">Memuat data…</p> : null}
      {body && rows.length === 0 ? (
        <p className="nh-muted">
          {filter === "all"
            ? "Belum ada permintaan akses."
            : "Tidak ada permintaan di filter ini."}{" "}
          {filter !== "all" && counts ? (
            <a href="/app/desk/requests">Lihat semua permintaan ({counts.all})</a>
          ) : null}
        </p>
      ) : null}
      {rows.length ? (
        <div className="nh-cards">
          {rows.map((row) => {
            const badge = accessStateOf(row.state);
            return (
              <Link
                key={row.id}
                to="/app/desk/requests/$id"
                params={{ id: row.id }}
                className="nh-card"
              >
                <span className="nh-card-body">
                  <span className="nh-card-line">
                    <span className="nh-card-num">{row.ticketNumber != null ? `#${row.ticketNumber}` : "—"}</span>
                    <span className="nh-card-subject">{row.appName}</span>
                  </span>
                  <span className="nh-card-excerpt">
                    {[row.requesterName, row.department].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className={`nh-pill nh-tone-${badge.tone}`}>{badge.label}</span>
                <span className="nh-activity">{dateOf(row.createdAt)}</span>
              </Link>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}

/* ---------------- Detail (§7.4) ---------------- */

export function DeskRequestDetailPage() {
  const { id } = useParams({ strict: false }) as { id: string };
  const { body, notice, reload } = useAdminLoader<DetailPayload>(
    `/resource/desk/requests/id?id=${encodeURIComponent(id)}`,
  );
  const { toast } = useToast();
  const [busy, setBusy] = useState("");
  const [modal, setModal] = useState<"none" | "refuse" | "revoke" | "mark" | "reject">("none");
  const [comment, setComment] = useState("");
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<FieldErrors>({});
  const [deliveryNote, setDeliveryNote] = useState("");
  const [deliveryNoteError, setDeliveryNoteError] = useState("");
  // SA-0027: alasan penolakan admin (terpisah dari komentar approver "refuse").
  const [rejectReason, setRejectReason] = useState("");
  const [rejectReasonErrorText, setRejectReasonErrorText] = useState("");

  const detail = body?.data ?? null;
  const mePersonId = body?.me?.personId ?? null;
  const current = detail?.approvals.find((a) => a.decision === "pending") ?? null;
  const awaiting = !!detail && detail.state.startsWith("awaiting_");
  // SA-0026: step apa pun milik person yang login boleh diputus di antrean
  // admin (BE domain tetap menegakkan approverPersonId === aktor + bukan pemohon).
  const canDecide = !!(
    detail &&
    awaiting &&
    current &&
    mePersonId &&
    current.approverPersonId === mePersonId &&
    detail.requester.id !== mePersonId
  );
  const manualJob =
    detail &&
    (detail.state === "provisioning" || detail.state === "provisioning_failed") &&
    detail.job &&
    (detail.job.state === "manual" || detail.job.state === "failed")
      ? detail.job
      : null;
  const holdsAccess = !!(
    detail && detail.state === "active" && detail.grant && !detail.grant.revokedAt
  );
  // SA-0027: admin boleh menolak state terbuka; `active` tetap via Cabut akses,
  // refused/cancelled final (tidak ada tombol keputusan).
  const canReject = !!(
    detail &&
    ["awaiting_manager", "awaiting_owner", "awaiting_extra", "provisioning", "provisioning_failed"].includes(detail.state)
  );

  async function run(
    key: string,
    call: () => Promise<ActionResult>,
    success: string,
    failFallback: string,
    after?: () => void,
  ) {
    if (busy) return;
    setBusy(key);
    const res = await call();
    setBusy("");
    if (redirectIf401(res)) return;
    if (!deskOk(res)) {
      toast(failureCopy(res, failFallback), "dang");
      return;
    }
    toast(success, "ok");
    after?.();
    reload();
  }

  function decide(choice: "approved" | "refused", text: string) {
    if (!current) return;
    void run(
      "decide",
      () =>
        callAction("desk-requests", "decideAsOwnerAction", {
          __args: [current.id, choice, choice === "approved" ? null : text],
        }),
      choice === "approved" ? COPY.approved : COPY.refused,
      COPY.decisionFail,
      () => setModal("none"),
    );
  }

  function submitMark(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!manualJob) return;
    const note = deliveryNote.trim();
    if (note.length > 500) {
      setDeliveryNoteError(COPY.deliveryNoteTooLong);
      return;
    }
    setDeliveryNoteError("");
    const jobId = manualJob.id;
    void run(
      "mark",
      () => callAction("desk-requests", "markProvisionedAction", { __args: [jobId, note] }),
      COPY.markOk,
      COPY.markFail,
      () => {
        setModal("none");
        setDeliveryNote("");
      },
    );
  }

  // SA-0027: Tolak oleh admin HelpDesk — domain memvalidasi alasan 5–500.
  function submitReject(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail) return;
    const err = rejectReasonError(rejectReason);
    if (err) {
      setRejectReasonErrorText(err);
      focusFirstError({ rejectReason: err }, event.currentTarget);
      return;
    }
    setRejectReasonErrorText("");
    const requestId = detail.id;
    void run(
      "reject",
      () => callAction("desk-requests", "rejectAccessRequestAction", { __args: [requestId, rejectReason.trim()] }),
      COPY.rejectOk,
      COPY.rejectFail,
      () => {
        setModal("none");
        setRejectReason("");
      },
    );
  }

  function submitRevoke(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail?.grant) return;
    const errors: FieldErrors = {};
    if (!reason.trim()) errors.reason = COPY.reasonRequired;
    setReasonError(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstError(errors, event.currentTarget);
      return;
    }
    const grantId = detail.grant.id;
    void run(
      "revoke",
      () => callAction("desk-requests", "revokeAction", { __args: [grantId, reason.trim()] }),
      COPY.revokeOk,
      COPY.revokeFail,
      () => {
        setModal("none");
        setReason("");
      },
    );
  }

  return (
    <section className="nh-page">
      <p>
        <Link to="/app/desk/requests" className="nh-btn nh-btn-secondary">
          ← Kembali ke antrean
        </Link>
      </p>
      {notice ? <p className="nh-error" role="alert">{notice}</p> : null}
      {!body && !notice ? <p className="nh-muted">Memuat data…</p> : null}
      {body && !detail ? (
        <p className="nh-error" role="alert">Permintaan tidak ditemukan. Coba muat ulang.</p>
      ) : null}

      {detail ? (
        <>
          <p className="nh-eyebrow">Nathara HelpDesk · Permintaan akses</p>
          <h1 className="nh-title">{detail.app.name}</h1>
          <p className="nh-muted">
            #{detail.ticketNumber} ·{" "}
            <span className={`nh-pill nh-tone-${accessStateOf(detail.state).tone}`}>
              {accessStateOf(detail.state).label}
            </span>{" "}
            · Diajukan {dateOf(detail.createdAt)}
          </p>

          <h2>Ringkasan</h2>
          <dl className="sd-item-details">
            <div><dt>Pemohon</dt><dd>{detail.requester.name}{detail.requester.managerName ? ` (manajer: ${detail.requester.managerName})` : ""}</dd></div>
            <div><dt>Bagian</dt><dd>{detail.requester.department ?? "—"}{detail.requester.title ? ` · ${detail.requester.title}` : ""}</dd></div>
            <div><dt>Layanan</dt><dd>{detail.app.name}</dd></div>
            <div><dt>Masa akses</dt><dd>{detail.durationDays == null ? "Permanen" : `${detail.durationDays} hari`}</dd></div>
            <div><dt>Penyediaan</dt><dd>{detail.app.connector ? detail.app.connector.name : "Manual"}</dd></div>
            <div><dt>Pemilik akses</dt><dd>{detail.app.ownerName ?? "—"}</dd></div>
            <div><dt>Kursi</dt><dd>{detail.app.seatsPurchased == null ? `${detail.app.seatsUsed} terpakai` : `${detail.app.seatsUsed} terpakai dari ${detail.app.seatsPurchased}`}</dd></div>
            <div><dt>Diputuskan</dt><dd>{dateOf(detail.decidedAt)}</dd></div>
          </dl>
          {detail.justification ? <p className="nh-muted">Alasan: {detail.justification}</p> : null}

          {/* SA-0027 §4.1: banner keputusan eksplisit */}
          {detail.state === "refused" ? (
            <p className="nh-note" role="status">
              Ditolak {dateOf(detail.rejection?.at ?? detail.decidedAt)}. Alasan: {detail.rejection?.reason ?? "—"}
            </p>
          ) : null}
          {detail.state === "active" ? (
            <p className="nh-note" role="status">Disetujui {dateOf(detail.decidedAt)}.</p>
          ) : null}
          {detail.state === "provisioning" || detail.state === "provisioning_failed" ? (
            <p className="nh-muted">Menunggu keputusan admin HelpDesk.</p>
          ) : null}

          <h2>Alur persetujuan</h2>
          {detail.approvals.length ? (
            <ol>
              {detail.approvals.map((a) => (
                <li key={a.id}>
                  <strong>{stepLabel(a.step)}</strong> —{" "}
                  {a.approverName ?? "—"}
                  {a.onBehalfOfName ? ` (mewakili ${a.onBehalfOfName})` : ""} ·{" "}
                  {DECISION_LABEL[a.decision] ?? a.decision}
                  {a.comment ? ` · "${a.comment}"` : ""}
                  {a.decidedAt ? ` · ${dateTimeOf(a.decidedAt)}` : ""}
                  {a.remindedAt ? ` · Diingatkan ${dateTimeOf(a.remindedAt)}` : ""}
                  {a.escalatedAt ? ` · Dieskalasi ${dateTimeOf(a.escalatedAt)}` : ""}
                </li>
              ))}
            </ol>
          ) : (
            <p className="nh-muted">Tidak ada tahap persetujuan.</p>
          )}

          {detail.job ? (
            <p className="nh-muted">
              Penyediaan: {detail.job.state} · {detail.job.action}
              {detail.job.lastError ? ` · ${detail.job.lastError}` : ""}
            </p>
          ) : null}
          {detail.grant ? (
            <p className="nh-muted">
              Akses diberikan {dateOf(detail.grant.grantedAt)}
              {detail.grant.expiresOn ? `, berlaku sampai ${detail.grant.expiresOn}` : ""}
              {detail.grant.revokedAt ? `, dicabut ${dateTimeOf(detail.grant.revokedAt)}` : ""}.
            </p>
          ) : null}
          {detail.grant?.deliveryNote ? (
            <p className="nh-muted">Keterangan akses: {detail.grant.deliveryNote}</p>
          ) : null}

          <h2>Jurnal</h2>
          {detail.journal.length ? (
            <ol>
              {detail.journal.slice(0, 20).map((line) => (
                <li key={line.id}>
                  <span className="nh-muted">{dateTimeOf(line.at)}</span>{" "}
                  <code>{line.action}</code>
                  {line.actorLabel ? <> · {line.actorLabel}</> : null}
                </li>
              ))}
            </ol>
          ) : (
            <p className="nh-muted">Tidak ada jurnal.</p>
          )}

          {/* Bilah aksi — matriks §7.4 */}
          <div className="nh-form-foot">
            <Link to="/app/tickets/$number" params={{ number: String(detail.ticketNumber) }} className="nh-btn nh-btn-secondary">
              Buka tiket
            </Link>
            <button type="button" className="nh-btn nh-btn-secondary" onClick={reload}>
              Muat ulang
            </button>
            {canDecide && current ? (
              <>
                <button
                  type="button"
                  className="nh-btn nh-btn-primary"
                  disabled={!!busy}
                  onClick={() => decide("approved", "")}
                >
                  Setujui
                </button>
                <button
                  type="button"
                  className="nh-btn nh-btn-secondary"
                  disabled={!!busy}
                  onClick={() => {
                    setComment("");
                    setModal("refuse");
                  }}
                >
                  Tolak…
                </button>
              </>
            ) : null}
            {awaiting ? (
              <button
                type="button"
                className="nh-btn nh-btn-secondary"
                disabled={!!busy}
                onClick={() =>
                  void run(
                    "remind",
                    () => callAction("desk-requests", "remindAction", { __args: [detail.id] }),
                    COPY.remindOk,
                    COPY.remindFail,
                  )
                }
              >
                Ingatkan penyetuju
              </button>
            ) : null}
            {manualJob ? (
              <button
                type="button"
                className="nh-btn nh-btn-primary"
                disabled={!!busy}
                onClick={() => {
                  setDeliveryNote("");
                  setDeliveryNoteError("");
                  setModal("mark");
                }}
              >
                Setujui &amp; beri akses
              </button>
            ) : null}
            {detail.state === "provisioning" && !manualJob && detail.app.connector ? (
              <span className="nh-muted">Dibuat otomatis oleh {detail.app.connector.name}</span>
            ) : null}
            {canReject ? (
              <button
                type="button"
                className="nh-btn nh-btn-secondary"
                disabled={!!busy}
                onClick={() => {
                  setRejectReason("");
                  setRejectReasonErrorText("");
                  setModal("reject");
                }}
              >
                Tolak permintaan…
              </button>
            ) : null}
            {holdsAccess ? (
              <button
                type="button"
                className="nh-btn nh-btn-secondary"
                disabled={!!busy}
                onClick={() => {
                  setReason("");
                  setReasonError({});
                  setModal("revoke");
                }}
              >
                Cabut akses…
              </button>
            ) : null}
          </div>

          {/* Notice keputusan yang tidak tersedia di tombol (§7.4) */}
          {awaiting && current && !canDecide ? (
            !mePersonId ? (
              <p className="nh-note" role="status">
                Akun Anda belum terdaftar di direktori person, jadi keputusan tidak tersedia.
              </p>
            ) : (
              <p className="nh-note" role="status">
                Anda bukan penyetuju saat ini. Keputusan dilakukan oleh {current.approverName ?? "—"}.
              </p>
            )
          ) : null}

          {modal === "refuse" ? (
          <Modal title="Tolak permintaan" onClose={() => setModal("none")}>
              <form
                className="nh-form"
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  decide("refused", comment.trim());
                }}
              >
                <label>
                  Alasan penolakan (dibaca pemohon)
                  <textarea
                    name="comment"
                    rows={3}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    autoFocus
                  />
                </label>
                <div className="nh-form-foot">
                  <button type="button" className="nh-btn nh-btn-secondary" onClick={() => setModal("none")}>
                    Batal
                  </button>
                  <button type="submit" className="nh-btn nh-btn-primary" disabled={!!busy}>
                    Tolak permintaan
                  </button>
                </div>
              </form>
          </Modal>
          ) : null}

          {canReject && modal === "reject" ? (
            <Modal title={COPY.rejectTitle} tone="dang" onClose={() => setModal("none")}>
              <form className="nh-form" noValidate onSubmit={submitReject}>
                <label>
                  Alasan penolakan
                  <textarea
                    name="rejectReason"
                    rows={3}
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    aria-invalid={rejectReasonErrorText ? true : undefined}
                    aria-describedby={rejectReasonErrorText ? "nh-reject-reason-err" : "nh-reject-reason-hint"}
                    autoFocus
                  />
                  {rejectReasonErrorText ? (
                    <p id="nh-reject-reason-err" className="nh-field-error" role="alert">
                      {rejectReasonErrorText}
                    </p>
                  ) : (
                    <p id="nh-reject-reason-hint" className="nh-muted">
                      {COPY.rejectHint}
                    </p>
                  )}
                </label>
                <div className="nh-form-foot">
                  <button type="button" className="nh-btn nh-btn-secondary" onClick={() => setModal("none")}>
                    Batal
                  </button>
                  <button type="submit" className="nh-btn nh-btn-primary" disabled={!!busy}>
                    {COPY.rejectSubmit}
                  </button>
                </div>
              </form>
            </Modal>
          ) : null}

          {manualJob && modal === "mark" ? (
            <Modal title="Setujui & beri akses" onClose={() => setModal("none")}>
              <form className="nh-form" noValidate onSubmit={submitMark}>
                <label>
                  Keterangan akses (dibaca pemohon)
                  <textarea
                    name="deliveryNote"
                    rows={4}
                    value={deliveryNote}
                    onChange={(e) => setDeliveryNote(e.target.value)}
                    placeholder="Contoh: Akun sudah dibuat. Username: budi. Password diambil di IT Support."
                    aria-invalid={deliveryNoteError ? true : undefined}
                    aria-describedby={deliveryNoteError ? "nh-delivery-note-err" : "nh-delivery-note-hint"}
                    autoFocus
                  />
                  {deliveryNoteError ? (
                    <p id="nh-delivery-note-err" className="nh-field-error" role="alert">
                      {deliveryNoteError}
                    </p>
                  ) : (
                    <p id="nh-delivery-note-hint" className="nh-muted">
                      Tulis cara mengambil akses (mis. akun dibuat, username, ambil password di IT Support). JANGAN tulis password di sini.
                    </p>
                  )}
                </label>
                <div className="nh-form-foot">
                  <button type="button" className="nh-btn nh-btn-secondary" onClick={() => setModal("none")}>
                    Batal
                  </button>
                  <button type="submit" className="nh-btn nh-btn-primary" disabled={!!busy}>
                    Setujui &amp; beri akses
                  </button>
                </div>
              </form>
            </Modal>
          ) : null}

          {holdsAccess && modal === "revoke" ? (
            <Modal title="Cabut akses" tone="dang" onClose={() => setModal("none")}>
              {modal === "revoke" ? (
                <form className="nh-form" noValidate onSubmit={submitRevoke}>
                  <label>
                    Alasan pencabutan
                    <input
                      name="reason"
                      type="text"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      aria-invalid={reasonError.reason ? true : undefined}
                      aria-describedby={reasonError.reason ? "nh-revoke-reason-err" : undefined}
                      autoFocus
                    />
                    {reasonError.reason ? (
                      <p id="nh-revoke-reason-err" className="nh-field-error" role="alert">
                        {reasonError.reason}
                      </p>
                    ) : null}
                  </label>
                  <p className="nh-muted">
                    Alasan ini tercatat di jurnal dan dibaca pemohon pada riwayat akses.
                  </p>
                  <div className="nh-form-foot">
                    <button type="button" className="nh-btn nh-btn-secondary" onClick={() => setModal("none")}>
                      Batal
                    </button>
                    <button type="submit" className="nh-btn nh-btn-primary" disabled={!!busy}>
                      Cabut akses
                    </button>
                  </div>
                </form>
              ) : null}
            </Modal>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
