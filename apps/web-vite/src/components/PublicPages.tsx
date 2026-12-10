import { useEffect, useState } from "react";

/** Public widget preview — search hands off to the (SSO-guarded) help portal. */
export function WidgetPage() {
  const [q, setQ] = useState("");
  return (
    <section className="nh-page">
      <p className="nh-eyebrow">Nathara HelpDesk</p>
      <h1>Widget</h1>
      <p className="nh-muted">Basis pengetahuan Nathara HelpDesk untuk portal Anda.</p>
      <form
        className="nh-form nh-widget-form"
        onSubmit={(event) => {
          event.preventDefault();
          window.location.assign(`/help/search?q=${encodeURIComponent(q)}`);
        }}
      >
        <label>
          <span>Cari artikel</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Kata kunci" />
        </label>
        <button type="submit" className="nh-btn nh-btn-primary">Cari</button>
      </form>
    </section>
  );
}

/**
 * Redirect kompatibel (SA-HelpDesk 0014 §3.5) untuk bookmark `/help/login`
 * dan `/desk/login` — BUKAN pintu terpisah, TIDAK diiklankan di UI/nav.
 * Satu-satunya jalan masuk = /login (satu tombol SSO).
 */
export function PortalLoginPage({ next }: { next: string }) {
  useEffect(() => {
    window.location.replace(`/login?next=${encodeURIComponent(next)}`);
  }, [next]);
  return (
    <section className="nh-page">
      <p className="nh-eyebrow">Portal</p>
      <h1>Masuk</h1>
      <p className="nh-muted">Mengalihkan ke SSO Nathara…</p>
    </section>
  );
}

/** Konfirmasi permintaan — halaman akhir alur portal, bukan placeholder. */
export function SubmittedPage() {
  return (
    <section className="nh-page">
      <p className="nh-eyebrow">Portal</p>
      <h1>Permintaan terkirim</h1>
      <p className="nh-muted">
        Permintaan Anda sudah tercatat. Tim HelpDesk akan menindaklanjuti sesuai SLA.
      </p>
      <p><a className="ohd-link" href="/help/requests">Lihat permintaan saya</a></p>
    </section>
  );
}
