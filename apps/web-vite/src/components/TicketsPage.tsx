import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Modal } from "./Modal";

/**
 * Daftar tiket + fallback @modal. Tombol "Tiket baru" tetap menuju
 * /app/tickets/new (URL kanonis, deep-link 200), dan tombol yang sama juga
 * membuka modal client di atas daftar (UI identik dengan intercepting route).
 */
export function TicketsPage() {
  const [modal, setModal] = useState<null | "new" | "view">(null);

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
      <p className="muted">
        Daftar tiket tersedia setelah batch port domain-tiket (loader → GET /v1/tickets).
      </p>

      {modal === "new" ? (
        <Modal title="Tiket baru" onClose={() => setModal(null)}>
          <TicketNewForm />
        </Modal>
      ) : null}
      {modal === "view" ? (
        <Modal title="Tampilan baru" onClose={() => setModal(null)}>
          <ViewNewForm />
        </Modal>
      ) : null}
    </section>
  );
}

function TicketNewForm() {
  return (
    <form className="form" onSubmit={(e) => e.preventDefault()}>
      <label>Subjek<input name="subject" type="text" /></label>
      <label>Penjelasan<textarea name="description" /></label>
      <button type="submit" className="primary-button">Simpan</button>
    </form>
  );
}

function ViewNewForm() {
  return (
    <form className="form" onSubmit={(e) => e.preventDefault()}>
      <label>Nama tampilan<input name="name" type="text" /></label>
      <button type="submit" className="primary-button">Simpan</button>
    </form>
  );
}
