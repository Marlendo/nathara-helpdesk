import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { callAction, getLoader } from "../lib/api";
import { Modal } from "./Modal";

type InboxRow = {
  id: string;
  number: number;
  subject: string;
  priority: string;
  status: string;
  contactName?: string | null;
};
type InboxData = { rows: InboxRow[]; total: number; firstLaunch: boolean; loadError: boolean };

/**
 * Daftar tiket (loader RSC → GET /v1/loaders/tickets/inbox) + fallback @modal.
 * Tombol "Tiket baru" menuju URL kanonis /app/tickets/new dan juga membuka
 * modal client di atas daftar — UI identik dengan intercepting route Next.
 */
export function TicketsPage() {
  const navigate = useNavigate();
  const [modal, setModal] = useState<null | "new" | "view">(null);
  const [data, setData] = useState<InboxData | null>(null);
  const [notice, setNotice] = useState("");

  const load = () => {
    getLoader<InboxData>("/tickets/inbox").then((res) => {
      if (res.ok && res.data) setData(res.data);
      else if (res.status === 401) navigate({ to: "/login" });
      else if (res.status === 403) navigate({ to: "/403" });
      else setNotice("Tiket tidak dapat dimuat.");
    });
  };
  useEffect(load, []);

  const submitTicket = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fd = new FormData(event.currentTarget);
    callAction("tickets", "createTicket", fd).then((res) => {
      if (!res.ok) {
        setNotice(res.error?.message ?? "Tiket gagal dibuat.");
        return;
      }
      setModal(null);
      if (res.redirect) window.location.assign(res.redirect);
      else load();
    });
  };

  const submitView = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fd = new FormData(event.currentTarget);
    callAction("tickets-new", "createView", fd).then((res) => {
      if (!res.ok) {
        setNotice(res.error?.message ?? "Tampilan gagal dibuat.");
        return;
      }
      setModal(null);
      if (res.redirect) window.location.assign(res.redirect);
      else load();
    });
  };

  return (
    <section className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow">Nathara HelpDesk</p>
          <h1>Tiket</h1>
        </div>
        <div className="page-actions">
          <button type="button" className="primary-button" onClick={() => setModal("new")}>
            Tiket baru
          </button>
          <button type="button" className="secondary-button" onClick={() => setModal("view")}>
            Tampilan baru
          </button>
          <Link to="/app/tickets/new">Buka halaman penuh</Link>
        </div>
      </div>
      {notice ? <p className="error" role="alert">{notice}</p> : null}
      {data?.firstLaunch ? <p className="muted">Belum ada tiket di workspace ini.</p> : null}
      {data?.loadError ? <p className="error">Daftar tiket sementara tidak tersedia.</p> : null}
      {data && data.rows.length > 0 ? (
        <table className="ticket-table">
          <thead>
            <tr><th>#</th><th>Subjek</th><th>Peminta</th><th>Prioritas</th><th>Status</th></tr>
          </thead>
          <tbody>
            {data.rows.map((row) => (
              <tr key={row.id}>
                <td>
                  <Link to="/app/tickets/$number" params={{ number: String(row.number) }}>
                    #{row.number}
                  </Link>
                </td>
                <td>{row.subject}</td>
                <td>{row.contactName ?? "—"}</td>
                <td>{row.priority}</td>
                <td>{row.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      {modal === "new" ? (
        <Modal title="Tiket baru" onClose={() => setModal(null)}>
          <form className="form" onSubmit={submitTicket}>
            <label>Email peminta<input name="email" type="email" required /></label>
            <label>Nama<input name="name" type="text" /></label>
            <label>Subjek<input name="subject" type="text" required /></label>
            <label>Penjelasan<textarea name="body" /></label>
            <label>Prioritas
              <select name="priority" defaultValue="normal">
                <option value="low">Rendah</option>
                <option value="normal">Normal</option>
                <option value="high">Tinggi</option>
                <option value="urgent">Mendesak</option>
              </select>
            </label>
            <button type="submit" className="primary-button">Simpan</button>
          </form>
        </Modal>
      ) : null}
      {modal === "view" ? (
        <Modal title="Tampilan baru" onClose={() => setModal(null)}>
          <form className="form" onSubmit={submitView}>
            <label>Nama tampilan<input name="name" type="text" required /></label>
            <label className="check"><input name="shared" type="checkbox" value="team" /> Bagikan ke tim</label>
            <button type="submit" className="primary-button">Simpan</button>
          </form>
        </Modal>
      ) : null}
    </section>
  );
}
