import { useEffect, useState } from "react";
import { Link, useParams } from "@tanstack/react-router";
import { callAction, getLoader } from "../lib/api";
import { accessStateOf } from "../lib/access-status";
import {
  COPY,
  fileCount,
  fileError,
  focusFirstError,
  type FieldErrors,
} from "../lib/form-copy";
import { messageHeaderLabel } from "../lib/message-labels";
import { useToast } from "./ToastStack";

type Attachment = { id: string; filename: string; contentType: string; sizeBytes: number };
type Message = {
  id: string;
  kind: string;
  bodyText: string;
  createdAt: string;
  authorType: string;
  /** Nama akun penulis dari loader (null bila tak ditemukan → fallback label). */
  authorName?: string | null;
};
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
          <AccessRequestPanel detail={detail} />
          <div className="nh-thread">
            {detail.messages.map((m) => (
              <article key={m.id} className="nh-message">
                <p className="nh-muted">{messageHeaderLabel(m)}</p>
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
