import { useEffect, useState } from "react";
import { Link, useParams } from "@tanstack/react-router";
import { callAction, getLoader, type ActionResult } from "../lib/api";
import { accessStateOf } from "../lib/access-status";
import {
  COPY,
  fileCount,
  fileError,
  focusFirstError,
  type FieldErrors,
} from "../lib/form-copy";
import { Modal } from "./Modal";
import { useToast } from "./ToastStack";

type Attachment = { id: string; filename: string; contentType: string; sizeBytes: number };
type Message = { id: string; kind: string; bodyText: string; createdAt: string; authorType: string };
type Detail = {
  ticket: {
    id: string;
    number: number;
    subject: string;
    status: string;
    priority: string;
    /** SA-0024 §8.1: loader mengirim seluruh baris tiket termasuk `type`. */
    type?: string | null;
    assigneeId?: string | null;
  };
  messages: Message[];
  attachmentsByMessage?: Record<string, Attachment[]>;
  taskRows?: unknown[];
  agents?: Array<{ id: string; name: string }>;
  mergedIntoNumber?: number | null;
  /** SA-0024 §8.4: layanan yang diwujudkan dari tiket ini. */
  linkedApps?: Array<{ id: string; name: string; visible: boolean }>;
  /** SA-0027 §4.3: permintaan akses milik tiket ini (panel read-only). */
  linkedAccessRequest?: {
    id: string;
    state: string;
    stoppedAtState: string | null;
    decidedAt: string | null;
    appName: string;
    tierName: string | null;
    reason: string | null;
  } | null;
};

/* ------------------------------------------------------------------ */
/* SA-0024 §8 — panel permintaan alat baru (`tool_request` saja)       */
/* ------------------------------------------------------------------ */

function redirectLoginIf401(res: ActionResult): boolean {
  if (res.status !== 401) return false;
  const next = window.location.pathname + window.location.search;
  window.location.assign(`/login?next=${encodeURIComponent(next)}`);
  return true;
}
function deskInner(res: ActionResult): { ok?: unknown; value?: unknown } | undefined {
  return res.result as { ok?: unknown; value?: unknown } | undefined;
}

const replyCreated = (name: string) =>
  `Permintaan alat baru Anda sudah kami tinjau. Layanan ${name} kini tersedia di katalog akses portal Desk. Silakan ajukan akses lewat menu Desk → Katalog. Tiket ini kami tutup. Terima kasih.`;
const replyRejected = (reason: string) =>
  `Permintaan alat baru Anda belum dapat kami wujudkan. Alasan: ${reason} Bila kebutuhan ini mendesak, balas tiket ini dengan detail tambahan. Terima kasih.`;

type CreatedState = { appId: string; name: string; stage: "partial-visible" | "done" };

/**
 * Panel khusus tiket `tool_request` (§8.2–8.6): triage properti, Wujudkan
 * jadi layanan (create → visibilitas, berhenti di kegagalan pertama
 * dengan copy jujur), atau Tolak dengan alasan. Balasan tiket TIDAK pernah
 * dikirim otomatis oleh wizard — admin meninjau template-nya dulu.
 */
function ToolRequestPanel({ detail, reload }: { detail: Detail; reload: () => void }) {
  const { toast } = useToast();
  const ticket = detail.ticket;
  const [modal, setModal] = useState<"none" | "create" | "reject">("none");
  const [busy, setBusy] = useState("");
  const [name, setName] = useState(ticket.subject);
  const [category, setCategory] = useState("");
  const [showVisible, setShowVisible] = useState(true);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [rejectReason, setRejectReason] = useState("");
  const [created, setCreated] = useState<CreatedState | null>(null);
  const [replyBody, setReplyBody] = useState("");
  const [notice, setNotice] = useState<{ text: string; partial: boolean } | null>(null);
  const [canManage, setCanManage] = useState(false);

  useEffect(() => {
    getLoader<{ agent?: { role?: string } }>("/me").then((res) => {
      const role = res.data?.agent?.role ?? "";
      setCanManage(role === "admin" || role === "owner");
    });
  }, []);

  if (ticket.type !== "tool_request") return null;
  if (detail.mergedIntoNumber) return null;

  const closed = ticket.status === "resolved" || ticket.status === "closed";
  const linkedApps = detail.linkedApps ?? [];

  async function sendReplyResolved(body: string): Promise<boolean> {
    const fd = new FormData();
    fd.set("ticketId", ticket.id);
    fd.set("kind", "public_reply");
    fd.set("body", body);
    fd.set("nextStatus", "resolved");
    const res = await callAction("tickets", "sendReply", fd);
    if (redirectLoginIf401(res)) return false;
    // sendReply tidak mengembalikan nilai: sukses = HTTP ok + input tervalidasi + tiket termuat (§9.3).
    return res.status < 400 && res.ok;
  }

  async function saveProps(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fd = new FormData(event.currentTarget);
    fd.set("ticketId", ticket.id);
    fd.set("number", String(ticket.number));
    setBusy("props");
    const res = await callAction("tickets", "updateTicketProps", fd);
    setBusy("");
    if (redirectLoginIf401(res)) return;
    if (res.status >= 400 || !res.ok) {
      toast(res.status === 403 ? COPY.actionPermission : COPY.genericFail, "dang");
      return;
    }
    toast(COPY.genericOk, "ok");
    reload();
  }

  async function submitCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const nextErrors: FieldErrors = {};
    if (!name.trim()) nextErrors.name = "Nama layanan wajib diisi.";
    if (!category.trim()) nextErrors.category = "Kategori wajib diisi.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      focusFirstError(nextErrors, event.currentTarget);
      return;
    }
    const appName = name.trim();
    setBusy("create");

    // 1) createAppAction (satu objek arg; ticketId menautkan tiket asal §8.4).
    const r1 = await callAction("desk-apps", "createAppAction", {
      name: appName,
      category: category.trim(),
      ticketId: ticket.id,
    });
    if (redirectLoginIf401(r1)) return;
    const v1 = deskInner(r1);
    const appId = typeof v1?.value === "string" ? v1.value : "";
    if (r1.status >= 400 || v1?.ok !== true || !appId) {
      setBusy("");
      toast(
        r1.status === 403
          ? COPY.actionPermission
          : r1.status === 0
            ? COPY.networkFail
            : "Layanan gagal dibuat. Coba lagi.",
        "dang",
      );
      return;
    }

    // 2) updateAppAction(visible) — hanya bila checkbox dicentang.
    // SA-0025: tanpa langkah tier; layanan 0 tier tetap bisa diminta.
    if (showVisible) {
      const r3 = await callAction("desk-apps", "updateAppAction", {
        __args: [appId, { visible: true }],
      });
      if (redirectLoginIf401(r3)) return;
      if (r3.status >= 400 || deskInner(r3)?.ok !== true) {
        setBusy("");
        setModal("none");
        setCreated({ appId, name: appName, stage: "partial-visible" });
        setNotice({
          text: `Layanan ${appName} dibuat tetapi masih tersembunyi. Tampilkan dari katalog.`,
          partial: true,
        });
        reload();
        return;
      }
    }

    setBusy("");
    setModal("none");
    setCreated({ appId, name: appName, stage: "done" });
    setReplyBody(replyCreated(appName));
    setNotice({
      text: `Layanan ${appName} dibuat. ${showVisible ? "Tampil di portal." : "Masih tersembunyi (bisa ditampilkan dari katalog)."}`,
      partial: false,
    });
    reload();
  }

  async function submitCreatedReply() {
    if (busy) return;
    if (!replyBody.trim()) {
      setErrors({ body: COPY.replyRequired });
      return;
    }
    setErrors({});
    setBusy("reply");
    const ok = await sendReplyResolved(replyBody.trim());
    setBusy("");
    if (!ok) {
      toast("Layanan dibuat, tetapi balasan tiket gagal. Balas manual dari tiket.", "dang");
      return;
    }
    toast(`Tiket #${ticket.number} dibalas dan ditutup.`, "ok");
    reload();
  }

  async function submitReject(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const nextErrors: FieldErrors = {};
    if (rejectReason.trim().length < 10) nextErrors.reason = "Alasan wajib diisi (min. 10 karakter).";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      focusFirstError(nextErrors, event.currentTarget);
      return;
    }
    setBusy("reject");
    const ok = await sendReplyResolved(replyRejected(rejectReason.trim()));
    setBusy("");
    if (!ok) {
      toast("Balasan gagal dikirim. Coba lagi.", "dang");
      return;
    }
    toast("Permintaan alat ditolak dan tiket dibalas.", "ok");
    setModal("none");
    setRejectReason("");
    reload();
  }

  return (
    <section className="nh-tool-panel">
      <h2>Permintaan alat baru</h2>
      <p className="nh-muted">
        Pemohon mengajukan alat yang belum ada di katalog. Tinjau keamanan, anggaran, dan
        kebutuhan sebelum mewujudkannya menjadi layanan.
      </p>
      {linkedApps.length ? (
        <p className="nh-muted">
          Terhubung ke layanan:{" "}
          {linkedApps.map((a) => `${a.name} (${a.visible ? "Tampil" : "Tersembunyi"})`).join(", ")}
        </p>
      ) : null}
      {notice ? (
        <p className={notice.partial ? "nh-rpt-alert" : "nh-note"} role="status">
          {notice.text}
        </p>
      ) : null}

      {closed ? (
        <p className="nh-muted">Tiket ini sudah selesai.</p>
      ) : (
        <>
          <form className="nh-form" noValidate onSubmit={saveProps}>
            <label>
              Penerima tugas
              <select name="assigneeId" defaultValue={ticket.assigneeId ?? ""}>
                <option value="">Belum ditugaskan</option>
                {(detail.agents ?? []).map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Prioritas
              <select name="priority" defaultValue={ticket.priority}>
                <option value="low">Rendah</option>
                <option value="normal">Normal</option>
                <option value="high">Tinggi</option>
                <option value="urgent">Mendesak</option>
              </select>
            </label>
            <div className="nh-form-foot">
              <button type="submit" className="nh-btn nh-btn-secondary" disabled={!!busy}>
                Simpan properti
              </button>
            </div>
          </form>

          <div className="nh-form-foot">
            <button
              type="button"
              className="nh-btn nh-btn-primary"
              disabled={!canManage || !!busy}
              onClick={() => {
                setErrors({});
                setModal("create");
              }}
            >
              Wujudkan jadi layanan
            </button>
            <button
              type="button"
              className="nh-btn nh-btn-secondary"
              disabled={!!busy}
              onClick={() => {
                setErrors({});
                setModal("reject");
              }}
            >
              Tolak permintaan
            </button>
          </div>
          {!canManage ? <p className="nh-note">{COPY.catalogPermission}</p> : null}
        </>
      )}

      {created && created.stage === "done" && !closed ? (
        <div>
          <p>
            <Link to="/app/desk" className="nh-btn nh-btn-secondary">
              Buka katalog
            </Link>
          </p>
          <form
            className="nh-form"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void submitCreatedReply();
            }}
          >
            <label>
              Balasan ke pemohon
              <textarea
                name="body"
                rows={4}
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                aria-invalid={errors.body ? true : undefined}
                aria-describedby={errors.body ? "nh-tool-reply-err" : undefined}
              />
              {errors.body ? (
                <p id="nh-tool-reply-err" className="nh-field-error" role="alert">
                  {errors.body}
                </p>
              ) : null}
            </label>
            <div className="nh-form-foot">
              <button type="submit" className="nh-btn nh-btn-primary" disabled={!!busy}>
                Kirim balasan &amp; selesaikan
              </button>
            </div>
          </form>
        </div>
      ) : created && created.stage !== "done" ? (
        <p>
          <Link to="/app/desk" className="nh-btn nh-btn-secondary">
            Buka katalog
          </Link>
        </p>
      ) : null}

      {modal === "create" ? (
        <Modal title="Wujudkan jadi layanan" onClose={() => setModal("none")}>
          <form className="nh-form" noValidate onSubmit={submitCreate}>
            <label>
              Nama layanan
              <input
                name="name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={errors.name ? true : undefined}
                aria-describedby={errors.name ? "nh-tool-name-err" : undefined}
                autoFocus
              />
              {errors.name ? (
                <p id="nh-tool-name-err" className="nh-field-error" role="alert">{errors.name}</p>
              ) : null}
            </label>
            <label>
              Kategori
              <input
                name="category"
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                aria-invalid={errors.category ? true : undefined}
                aria-describedby={errors.category ? "nh-tool-category-err" : undefined}
              />
              {errors.category ? (
                <p id="nh-tool-category-err" className="nh-field-error" role="alert">{errors.category}</p>
              ) : null}
            </label>
            <label className="nh-check">
              <input
                name="visible"
                type="checkbox"
                checked={showVisible}
                onChange={(e) => setShowVisible(e.target.checked)}
              />
              Tampilkan di portal setelah dibuat
            </label>
            <div className="nh-form-foot">
              <button type="button" className="nh-btn nh-btn-secondary" onClick={() => setModal("none")}>
                Batal
              </button>
              <button type="submit" className="nh-btn nh-btn-primary" disabled={busy === "create"}>
                Buat layanan
              </button>
            </div>
          </form>
        </Modal>
      ) : null}

      {modal === "reject" ? (
        <Modal title="Tolak permintaan alat" onClose={() => setModal("none")}>
          <form className="nh-form" noValidate onSubmit={submitReject}>
            <label>
              Alasan penolakan
              <textarea
                name="reason"
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                aria-invalid={errors.reason ? true : undefined}
                aria-describedby={errors.reason ? "nh-tool-reason-err" : undefined}
                autoFocus
              />
              {errors.reason ? (
                <p id="nh-tool-reason-err" className="nh-field-error" role="alert">{errors.reason}</p>
              ) : null}
            </label>
            <p className="nh-muted">Alasan ini dikirim ke pemohon lewat email dan tercatat di tiket.</p>
            <div className="nh-form-foot">
              <button type="button" className="nh-btn nh-btn-secondary" onClick={() => setModal("none")}>
                Batal
              </button>
              <button type="submit" className="nh-btn nh-btn-primary" disabled={busy === "reject"}>
                Kirim penolakan
              </button>
            </div>
          </form>
        </Modal>
      ) : null}
    </section>
  );
}

function dateOf(value: string | null | undefined): string {
  if (!value) return "—";
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return "—";
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" }).format(time);
}

/**
 * SA-0027 §4.3 — panel status akses untuk tiket `access_request`: status
 * kanonis + alasan (bila ditolak) + link ke Desk. Read-only: keputusan
 * Setujui/Tolak dilakukan di halaman Desk; form balasan tiket generik di
 * bawah TIDAK diubah dan tidak mengubah status akses.
 */
function AccessRequestPanel({ detail }: { detail: Detail }) {
  const r = detail.linkedAccessRequest;
  if (detail.ticket.type !== "access_request" || !r) return null;
  const badge = accessStateOf(r.state);
  return (
    <section className="nh-tool-panel">
      <h2>Permintaan akses</h2>
      <p className="nh-muted">
        {r.appName}{r.tierName ? ` · ${r.tierName}` : ""} ·{" "}
        <span className={`nh-pill nh-tone-${badge.tone}`}>{badge.label}</span>
        {r.decidedAt ? ` · ${dateOf(r.decidedAt)}` : ""}
      </p>
      {r.state === "refused" ? <p>Alasan penolakan: {r.reason ?? "—"}</p> : null}
      {r.state === "active" ? <p>Akses sudah disetujui dan diserahkan.</p> : null}
      {r.state === "provisioning" || r.state === "provisioning_failed" ? (
        <p>Menunggu keputusan admin HelpDesk.</p>
      ) : null}
      <p className="nh-muted">
        Keputusan (Setujui/Tolak) dan penyerahan akses dilakukan dari halaman Desk; balasan
        tiket di bawah tidak mengubah status akses.
      </p>
      <p>
        <Link to="/app/desk/requests/$id" params={{ id: r.id }} className="nh-btn nh-btn-secondary">
          Buka di Desk
        </Link>
      </p>
    </section>
  );
}

/** Detail tiket — loader → GET /v1/loaders/tickets/$number, reply → action. */
export function TicketDetailPage() {
  const { number } = useParams({ strict: false }) as { number: string };
  const { toast } = useToast();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const load = () => {
    getLoader<Detail>(`/tickets/${encodeURIComponent(number)}`).then((res) => {
      if (res.ok && res.data) setDetail(res.data);
      else if (res.status === 401) window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
      else if (res.status === 403) window.location.assign("/403");
      else setNotice(COPY.ticketNotFound);
    });
  };
  useEffect(load, [number]);

  const reply = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!detail || busy) return;
    const element = event.currentTarget;
    const fd = new FormData(element);
    const errors: FieldErrors = {};
    if (!String(fd.get("body") ?? "").trim()) errors.body = COPY.replyRequired;
    const fileInput = element.elements.namedItem("files");
    const files = fileInput instanceof HTMLInputElement ? fileInput.files : null;
    const fileMessage = fileError(files);
    if (fileMessage) errors.files = fileMessage;
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstError(errors, element);
      return;
    }

    fd.set("ticketId", detail.ticket.id);
    setBusy(true);
    callAction("tickets", "sendReply", fd).then((res) => {
      setBusy(false);
      if (!res.ok) {
        setNotice(res.error?.message ?? COPY.replyAgentFail);
        toast(COPY.replyAgentFail, "dang");
        return;
      }
      const attached = fileCount(files);
      toast(
        attached > 0 ? `${COPY.replySent} ${COPY.attachment(attached)}` : COPY.replySent,
        "ok",
      );
      element.reset();
      setFieldErrors({});
      load();
    });
  };

  return (
    <section className="nh-page">
      <p className="nh-eyebrow">Nathara HelpDesk · Tiket</p>
      {notice ? <p className="nh-error" role="alert">{notice}</p> : null}
      {detail ? (
        <>
          <h1 className="nh-title">#{detail.ticket.number} — {detail.ticket.subject}</h1>
          <p className="nh-muted">Status: {detail.ticket.status} · Prioritas: {detail.ticket.priority}</p>
          <ToolRequestPanel detail={detail} reload={load} />
          <AccessRequestPanel detail={detail} />
          <div className="nh-thread">
            {detail.messages.map((m) => (
              <article key={m.id} className="nh-message">
                <p className="nh-muted">{m.authorType} · {m.kind}</p>
                <p>{m.bodyText}</p>
                {(detail.attachmentsByMessage?.[m.id] ?? []).length > 0 ? (
                  <ul className="nh-attachments">
                    {(detail.attachmentsByMessage?.[m.id] ?? []).map((a) => (
                      <li key={a.id}>
                        <a href={`/v1/attachments/${encodeURIComponent(a.id)}`}>
                          {a.filename} · {a.sizeBytes} B
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </article>
            ))}
          </div>
          <form className="nh-form" onSubmit={reply} noValidate>
            <label>
              Balasan
              <textarea
                name="body"
                required
                aria-invalid={fieldErrors.body ? true : undefined}
                aria-describedby={fieldErrors.body ? "nh-reply-body-err" : undefined}
              />
              {fieldErrors.body ? (
                <p id="nh-reply-body-err" className="nh-field-error" role="alert">{fieldErrors.body}</p>
              ) : null}
            </label>
            <label>
              Lampiran (R2)
              <input
                name="files"
                type="file"
                multiple
                aria-invalid={fieldErrors.files ? true : undefined}
                aria-describedby={fieldErrors.files ? "nh-reply-files-err" : undefined}
              />
              {fieldErrors.files ? (
                <p id="nh-reply-files-err" className="nh-field-error" role="alert">{fieldErrors.files}</p>
              ) : null}
            </label>
            <label>Jenis
              <select name="kind" defaultValue="public_reply">
                <option value="public_reply">Balasan publik</option>
                <option value="internal_note">Catatan internal</option>
              </select>
            </label>
            <label>Status berikutnya
              <select name="nextStatus" defaultValue="">
                <option value="">Tetap</option>
                <option value="open">Buka</option>
                <option value="waiting">Menunggu</option>
                <option value="resolved">Selesai</option>
              </select>
            </label>
            <button type="submit" className="nh-btn nh-btn-primary" disabled={busy}>Kirim balasan</button>
          </form>
        </>
      ) : null}
    </section>
  );
}
