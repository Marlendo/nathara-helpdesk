import { useEffect, useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";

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

/**
 * H8 — konfirmasi pasca-submit (port PT-04). Murni query-string `?n=&e=`,
 * NOL loader. P1 dipertahankan lewat `_help_portal` di route-tree.
 */
export function SubmittedPage() {
  const search = useLocation({ select: (l) => l.searchStr });
  const params = new URLSearchParams(search);
  const number = params.get("n")?.trim() ?? "";
  const email = params.get("e")?.trim() ?? "";

  return (
    <div className="pt-rise pt-page">
      <div className="pt-submitted">
        <span className="pt-submitted-check" aria-hidden="true">✓</span>
        <h1 className="pt-title pt-submitted-title">Permintaan Terkirim</h1>
        <p className="pt-submitted-body">
          {number ? (
            <>
              Permintaan Anda sudah tercatat dengan nomor{" "}
              <span className="pt-submitted-ref">#{number}</span>.
            </>
          ) : (
            "Nomor referensi tidak tersedia."
          )}
        </p>
        {email ? (
          <p className="pt-submitted-banner">Tautan verifikasi dikirim ke {email}.</p>
        ) : null}
        <div className="pt-submitted-actions">
          {number ? (
            <Link to="/help/requests/$number" params={{ number }} className="pt-solid-btn">
              Lacak permintaan
            </Link>
          ) : null}
          <Link to="/help/requests" className="pt-outline pt-submitted-back">
            Lihat Permintaan Saya
          </Link>
          <Link to="/help" className="pt-outline pt-submitted-back">
            Kembali ke Pusat Bantuan
          </Link>
        </div>
      </div>
    </div>
  );
}
