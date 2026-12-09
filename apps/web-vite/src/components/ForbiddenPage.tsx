import { Link } from "@tanstack/react-router";

export function ForbiddenPage() {
  return (
    <section className="auth-page">
      <div className="auth-card">
        <p className="eyebrow">Nathara HelpDesk</p>
        <h1>Akses ditolak</h1>
        <p>
          Akun Anda tidak memiliki akses HelpDesk — hubungi admin HelpDesk.
        </p>
        <Link to="/login">Kembali ke masuk</Link>
      </div>
    </section>
  );
}
