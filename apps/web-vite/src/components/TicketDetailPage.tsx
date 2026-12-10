import { useEffect, useState } from "react";
import { useParams } from "@tanstack/react-router";
import { callAction, getLoader } from "../lib/api";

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
  const [detail, setDetail] = useState<Detail | null>(null);
  const [notice, setNotice] = useState("");

  const load = () => {
    getLoader<Detail>(`/tickets/${encodeURIComponent(number)}`).then((res) => {
      if (res.ok && res.data) setDetail(res.data);
      else if (res.status === 401) window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
      else if (res.status === 403) window.location.assign("/403");
      else setNotice("Tiket tidak ditemukan.");
    });
  };
  useEffect(load, [number]);

  const reply = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!detail) return;
    const fd = new FormData(event.currentTarget);
    fd.set("ticketId", detail.ticket.id);
    callAction("tickets", "sendReply", fd).then((res) => {
      if (!res.ok) {
        setNotice(res.error?.message ?? "Balasan gagal disimpan.");
        return;
      }
      (event.currentTarget as HTMLFormElement).reset();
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
          <form className="nh-form" onSubmit={reply}>
            <label>Balasan<textarea name="body" required /></label>
            <label>Lampiran (R2)<input name="files" type="file" multiple /></label>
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
            <button type="submit" className="nh-btn nh-btn-primary">Kirim balasan</button>
          </form>
        </>
      ) : null}
    </section>
  );
}
