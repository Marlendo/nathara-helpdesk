/**
 * Chrome portal Help/Desk — port 1:1 dari
 * `apps/web/src/app/help/(portal)/layout.tsx` + `.../desk/(portal)/layout.tsx`
 * dan `components/desk/portal/shell.tsx`.
 *
 * SA-HelpDesk 0016: seluruh portal non-admin kini di bawah `/user` — shell
 * dashboard `UserPortalShell` (`/user`), `HelpPortalShell` (`/user/help*`),
 * `DeskPortalShell` (`/user/desk*`). Guard P1 tetap sekali di `_user_portal`.
 *
 * Seluruh warna lewat token `.surface-portal` / `:root`; SEMUA gaya ada di
 * `styles.css` (NOL inline style, CSP script-src/style-src 'self'). Identitas
 * pembaca diambil dari endpoint P1 `/v1/auth/portal-me` — FE tidak menyimpan
 * token dan tidak mengambil keputusan auth (guard sejati ada di Hono).
 */
import { createContext, useContext, useEffect, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { fetchPortalMe } from "../lib/auth";
import { DESK_TABS, deskActiveTab } from "../lib/desk-tabs";
import { hasPreviousHistory } from "../lib/portal-back";

export type PortalViewer = { name: string; email: string };

/**
 * SA-0016 §8-R7 — satu `portal-me` per navigasi. `UserPortalShell` mengambil
 * identitas sekali lalu membagikannya ke `UserDashboardPage` lewat context;
 * dashboard TIDAK memanggil `fetchPortalMe()` sendiri.
 */
export const PortalViewerContext = createContext<PortalViewer>({ name: "Pusat Bantuan", email: "" });
export function usePortalViewerContext(): PortalViewer {
  return useContext(PortalViewerContext);
}

type Viewer = PortalViewer;

function usePortalViewer(): Viewer {
  const [viewer, setViewer] = useState<Viewer>({ name: "Pusat Bantuan", email: "" });
  useEffect(() => {
    let alive = true;
    fetchPortalMe().then((result) => {
      if (!alive || result.status !== 200 || !result.portalMe) return;
      const user = result.portalMe.user;
      setViewer({
        name: user?.name || user?.email || "Pusat Bantuan",
        email: user?.email ?? "",
      });
    });
    return () => {
      alive = false;
    };
  }, []);
  return viewer;
}

/**
 * Tombol "← Kembali" bersama Help/Desk. Mundur via riwayat browser bila ada
 * entri sebelumnya di sesi tab ini; kalau tidak (bookmark/tab baru) fallback
 * ke /user agar pengguna tidak keluar dari aplikasi. NOL inline style —
 * tampilan memakai kelas `.pt-back-link` / `.sd-back-link` yang sudah ada.
 */
function PortalBackButton({ className }: { className: string }) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className={className}
      aria-label="Kembali ke halaman sebelumnya"
      onClick={() => {
        if (hasPreviousHistory(window.history.length)) {
          window.history.back();
          return;
        }
        void navigate({ to: "/user" });
      }}
    >
      ← Kembali
    </button>
  );
}

function shortName(name: string, email: string): string {
  const value = name.trim() || email.trim();
  if (!value) return "User";
  const first = value.split(/\s+/)[0] ?? value;
  return first.length > 20 ? `${first.slice(0, 19)}\u2026` : first;
}

function initials(name: string, email: string): string {
  const value = name.trim() || email.trim();
  const parts = value.split(/\s+/).filter(Boolean);
  const a = parts[0]?.[0] ?? value[0] ?? "?";
  const b = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return (a + b).toUpperCase();
}

/** Pill + menu use SSO: email dari klaim, keluar lewat endpoint sesi Hono. */
function UserMenu({ viewer, label }: { viewer: Viewer; label?: string }) {
  return (
    <details className="pt-menu">
      <summary className="pt-menu-summary">
        <span className="pt-user-name">
          {label ?? shortName(viewer.name, viewer.email)}
        </span>
        <span className="pt-avatar">{initials(viewer.name, viewer.email)}</span>
      </summary>
      <div className="pt-menu-card">
        {viewer.email ? <p className="pt-menu-email">{viewer.email}</p> : null}
        <a className="pt-menu-item" href="/v1/auth/logout">Keluar</a>
      </div>
    </details>
  );
}

/**
 * SA-0016 §5 — payung dashboard `/user`. Chrome `pt-portal surface-portal`
 * 66 px (mark + name + 2 kartu via halaman + UserMenu), `pt-main`, footer
 * Nathara. `UserMenu` dipakai ulang; identitas dibagikan ke dashboard via
 * `PortalViewerContext` (satu fetch `portal-me`).
 */
export function UserPortalShell() {
  const viewer = usePortalViewer();
  return (
    <PortalViewerContext.Provider value={viewer}>
      <div className="pt-portal surface-portal">
        <header className="pt-chrome">
          <div className="pt-chrome-inner">
            <Link to="/user" className="pt-brand">
              <span className="pt-brand-mark pt-title">N</span>
              <span className="pt-brand-name pt-title">Nathara HelpDesk</span>
            </Link>
            <span className="pt-chrome-spacer" />
            <nav className="pt-nav" aria-label="Navigasi Nathara HelpDesk">
              <Link to="/user/help" className="pt-navlink pt-nav-label">Bantuan</Link>
              <Link to="/user/desk" className="pt-navlink pt-nav-label">Permintaan akses layanan</Link>
            </nav>
            <UserMenu viewer={viewer} />
          </div>
          <nav className="pt-mobile-nav" aria-label="Navigasi Nathara HelpDesk">
            <Link to="/user/help" className="pt-mobile-link">Bantuan</Link>
            <Link to="/user/desk" className="pt-mobile-link">Permintaan akses layanan</Link>
          </nav>
        </header>
        <main className="pt-main"><Outlet /></main>
        <footer className="pt-footer">
          <div className="pt-footer-inner">
            <span>© {new Date().getFullYear()} Nathara</span>
            <span className="pt-chrome-spacer" />
            <span>
              Powered by <a className="pt-link" href="https://help-desk.nathara.ac.id">Nathara HelpDesk</a>
            </span>
          </div>
        </footer>
      </div>
    </PortalViewerContext.Provider>
  );
}

/**
 * Help centre: header 66 px (mark + name + dua tautan + pill), baris navigasi
 * mobile, main, dan footer "© {year} Nathara / Powered by Nathara HelpDesk".
 */
export function HelpPortalShell() {
  const viewer = usePortalViewer();
  return (
    <div className="pt-portal surface-portal">
      <header className="pt-chrome">
        <div className="pt-chrome-inner">
          <Link to="/user/help" className="pt-brand">
            <span className="pt-brand-mark pt-title">N</span>
            <span className="pt-brand-name pt-title">Nathara HelpDesk</span>
          </Link>
          <span className="pt-chrome-spacer" />
          <nav className="pt-nav" aria-label="Navigasi Pusat Bantuan">
            <Link to="/user/help/requests/new" className="pt-navlink pt-nav-label">Ajukan Tiket</Link>
            <Link to="/user/help/requests" className="pt-navlink pt-nav-label">Tiket Saya</Link>
          </nav>
          <UserMenu viewer={viewer} />
        </div>
        <nav className="pt-mobile-nav" aria-label="Navigasi Pusat Bantuan">
          <Link to="/user/help/requests/new" className="pt-mobile-link">Ajukan Tiket</Link>
          <Link to="/user/help/requests" className="pt-mobile-link">Tiket Saya</Link>
        </nav>
      </header>
      <main className="pt-main">
        {/* Satu tombol kembali ke halaman sebelumnya; fallback /user tanpa riwayat. */}
        <div className="pt-back-bar">
          <PortalBackButton className="pt-back-link" />
        </div>
        <Outlet />
      </main>
      <footer className="pt-footer">
        <div className="pt-footer-inner">
          <span>© {new Date().getFullYear()} Nathara</span>
          <span className="pt-chrome-spacer" />
          <span>
            Powered by <a className="pt-link" href="https://help-desk.nathara.ac.id">Nathara HelpDesk</a>
          </span>
        </div>
      </footer>
    </div>
  );
}

/**
 * Employee desk: header 60 px dengan tab, sticky. `deskActiveTab()` adalah
 * SATU-SATUNYA penentu aktif — mengembalikan paling banyak satu `to`, sehingga
 * persis satu tab yang memakai `aria-current="page"` (garis bawah). Hover
 * hanya mengubah warna via CSS; tidak ada garis bawah kedua.
 *
 * Penting: `Link` TanStack Router menyetel `aria-current="page"` dan
 * `data-status="active"` SENDIRI untuk link aktif (lihat `applyLinkState` di
 * `@tanstack/react-router/dist/esm/link.js`), dan `isActive` default-nya
 * memakai pencocokan awalan. Tanpa `activeOptions={{ exact: true }}`, Katalog
 * (`/user/desk`) ikut ber-`aria-current` di `/user/desk/approvals` sehingga
 * DUA tab bergaris bawah. Dengan `exact`, status otomatis router hanya menyentuh
 * tab yang benar-benar persis (yang juga dipilih `deskActiveTab`); untuk rute
 * turunan (mis. `/user/desk/approvals/x`) garis bawah tetap berasal dari
 * `aria-current` manual `deskActiveTab`. Satu-satunya sumber garis bawah di CSS
 * tetap `[aria-current="page"]` — bukan `.active`/`data-status` bawaan router.
 */
export function DeskPortalShell() {
  const viewer = usePortalViewer();
  const pathname = useLocation({ select: (l) => l.pathname });
  const activeTo = deskActiveTab(pathname);
  const tabs = DESK_TABS.map((tab) => (
    <Link
      key={tab.to}
      to={tab.to}
      activeOptions={{ exact: true }}
      className="sd-tab"
      aria-current={activeTo === tab.to ? "page" : undefined}
    >
      {tab.label}
    </Link>
  ));

  return (
    <div className="sd-portal">
      <header className="sd-chrome">
        <div className="sd-chrome-inner">
          <Link to="/user/desk" className="sd-brand">
            <span className="sd-brand-mark" aria-hidden="true">✳</span>
            <span className="sd-title sd-brand-name">Nathara HelpDesk</span>
            <span className="sd-brand-rule" />
            <span className="sd-brand-product">Service desk</span>
          </Link>
          <nav className="sd-nav" aria-label="Desk navigation">{tabs}</nav>
          <span className="pt-chrome-spacer" />
          <UserMenu viewer={viewer} label={shortName(viewer.name, viewer.email)} />
        </div>
        <nav className="sd-mobile-nav" aria-label="Desk navigation">{tabs}</nav>
      </header>
      <main className="sd-main">
        {/* Satu tombol kembali ke halaman sebelumnya; fallback /user tanpa riwayat. */}
        <div className="sd-back-bar">
          <PortalBackButton className="sd-back-link" />
        </div>
        <Outlet />
      </main>
    </div>
  );
}
