import { useEffect, useState } from "react";
import { useParams } from "@tanstack/react-router";
import { callAction, getLoader } from "../lib/api";
import {
  COPY,
  fileCount,
  fileError,
  focusFirstError,
  type FieldErrors,
} from "../lib/form-copy";
import { useToast } from "./ToastStack";

type Attachment = { id: string; filename: string; contentType: string; sizeBytes: number };
type Message = { id: string; kind: string; bodyText: string; createdAt: string; authorType: string };
type Detail = {
  ticket: { id: string; number: number; subject: string; status: string; priority: string };
  messages: Message[];
  attachmentsByMessage?: Record<string, Attachment[]>;
  taskRows?: unknown[];
};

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
