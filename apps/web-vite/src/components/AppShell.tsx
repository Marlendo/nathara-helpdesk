import { Link, Outlet } from "@tanstack/react-router";

/** Shell bersama untuk semua rute /app/* (pathless appLayout). */
export function AppShell() {
  return (
    <div className="app-shell">
      <header className="app-header">
        <Link to="/app/tickets" className="brand">
          Nathara HelpDesk
        </Link>
        <nav aria-label="Navigasi utama">
          <Link to="/app/tickets">Tiket</Link>
          <Link to="/app/contacts">Kontak</Link>
          <Link to="/app/kb">Basis Pengetahuan</Link>
          <Link to="/app/reports">Laporan</Link>
          <a href="/v1/auth/logout">Keluar</a>
        </nav>
      </header>
      <main className="app-main">
        <Outlet />
      </main>
      <footer className="app-footer">Nathara HelpDesk · AGPL-3.0-only</footer>
    </div>
  );
}
