import { Link, Outlet, useLocation } from "@tanstack/react-router";

/**
 * Shell bersama untuk semua rute /app/* (pathless appLayout).
 *
 * Struktur + token mengikuti 1:1 `apps/web/src/components/app-shell.tsx`
 * (V2 Next lama): topbar 56 px penuh lebar, rail 60 px di bawahnya, then
 * konten. Self-host font + seluruh gaya ada di `styles.css` — TANPA inline
 * style, TANPA `unsafe-inline` di `script-src`, TANPA dependensi baru.
 */
const RAIL = [
  { to: "/app/tickets", label: "Tiket", d: "M22 12h-6l-2 3h-4l-2-3H2 M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" },
  { to: "/app/desk", label: "Desk", d: "M15 7a2 2 0 0 1 2 2 M21 9a6 6 0 0 1-7.74 5.74L11 17H9v2H7v2H4a1 1 0 0 1-1-1v-2.59a1 1 0 0 1 .29-.7l6-6A6 6 0 1 1 21 9z" },
  { to: "/app/contacts", label: "Kontak", d: "M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M23 21v-2a4 4 0 0 0-3-3.87" },
  { to: "/app/organizations", label: "Organisasi", d: "M3 21h18 M5 21V7l7-4v18 M19 21V11l-7-4 M9 9h.01M9 13h.01M9 17h.01" },
  { to: "/app/reports", label: "Laporan", d: "M18 20V10 M12 20V4 M6 20v-6" },
  { to: "/app/kb", label: "Basis Pengetahuan", d: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20 M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" },
] as const;

function Asterisk() {
  return (
    <svg className="nh-brand-mark" viewBox="0 0 48 48" aria-hidden="true">
      <g stroke="var(--brand)" strokeWidth={8} strokeLinecap="round">
        <path d="M24 8v32" />
        <path d="M10.1 16l27.8 16" />
        <path d="M37.9 16L10.1 32" />
      </g>
    </svg>
  );
}

function RailIcon({ d }: { d: string }) {
  return (
    <svg width={19} height={19} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

function crumbFor(pathname: string): string {
  if (pathname.startsWith("/app/contacts")) return "Kontak";
  if (pathname.startsWith("/app/organizations")) return "Organisasi";
  if (pathname.startsWith("/app/reports")) return "Laporan";
  if (pathname.startsWith("/app/kb")) return "Basis Pengetahuan";
  if (pathname.startsWith("/app/settings")) return "Pengaturan";
  if (pathname.startsWith("/app/desk")) return "Desk";
  return "Tiket";
}

export function AppShell() {
  const pathname = useLocation({ select: (l) => l.pathname });

  return (
    <div className="nh-app ohd">
      <header className="nh-topbar">
        <Link to="/app/tickets" className="nh-brand">
          <Asterisk />
          <span>Nathara<span className="nh-brand-accent">*</span>HelpDesk</span>
        </Link>
        <div className="nh-crumb">
          <strong>{crumbFor(pathname)}</strong>
          <span className="nh-crumb-sep">/</span>
          <span>{pathname.replace(/^\/app\/?/, "") || "tickets"}</span>
        </div>
        <form className="nh-search" action="/app/tickets" method="get" role="search">
          <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          <input className="nh-search-input" name="q" type="search" placeholder="Cari tiket…" aria-label="Cari tiket" />
          <kbd className="nh-kbd">↵</kbd>
        </form>
        <Link to="/app/tickets/new" className="nh-new-ticket">+ Tiket baru</Link>
        <div className="nh-topbar-end">
          <a className="nh-signout" href="/v1/auth/logout" title="Keluar" aria-label="Keluar">
            <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <path d="M16 17l5-5-5-5M21 12H9" />
            </svg>
          </a>
        </div>
      </header>
      <div className="nh-workspace">
        <nav className="nh-rail" aria-label="Navigasi utama">
          {RAIL.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              title={item.label}
              aria-label={item.label}
              className="nh-rail-link"
            >
              <RailIcon d={item.d} />
            </Link>
          ))}
          <span className="nh-rail-spacer" />
        </nav>
        <main className="nh-main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
