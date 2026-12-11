/**
 * SA-HelpDesk 0016 §4 — dashboard non-admin `/user`.
 *
 * SATU fetch: `portal/help/requests?scope=mine` — loader yang SUDAH ada di H5
 * (NOL key loader/BE baru). Rumus terbuka-vs-selesai memakai `OPEN_STATUSES`
 * yang SAMA dengan `HelpRequestsPage` (R5). Angka organisasi TIDAK tampil (R6).
 * Tidak ada fetch `portal-me` tambahan: nama diambil dari context shell (R7).
 *
 * Gaya memakai ulang token `.surface-portal` + kelas `pt-*` yang ada —
 * NOL inline style, NOL token warna baru (CSP style-src 'self').
 */
import { Link } from "@tanstack/react-router";
import {
  OPEN_STATUSES,
  pickField,
  usePortalResource,
  type PortalRequestRow,
} from "./HelpPortalPages";
import { usePortalViewerContext } from "./PortalShell";

/** Sapaan memakai nama depan; placeholder shell belum terisi → "User". */
function greetingName(name: string): string {
  const value = name.trim() === "Pusat Bantuan" ? "" : name.trim();
  const first = value.split(/\s+/)[0] ?? "";
  return first.length > 20 ? `${first.slice(0, 19)}\u2026` : first || "User";
}

export function UserDashboardPage() {
  const viewer = usePortalViewerContext();
  const { body, notice, reload } = usePortalResource(
    "/resource/portal/help/requests?scope=mine",
  );
  const rows = pickField<PortalRequestRow[]>(body, "rows") ?? [];
  const diproses = rows.filter((row) => OPEN_STATUSES.has(row.status)).length;
  const selesai = rows.filter(
    (row) => row.status === "resolved" || row.status === "closed",
  ).length;

  return (
    <div className="pt-rise-hero">
      <div className="pt-hero">
        <div className="pt-hero-inner">
          <p className="pt-hero-eyebrow">Nathara HelpDesk</p>
          <div className="pt-hero-copy">
            <h1 className="pt-title pt-hero-title">Halo, {greetingName(viewer.name)}</h1>
            <p className="pt-hero-subtitle">
              Pantau tiket Anda dan pilih layanan di bawah ini.
            </p>
          </div>
        </div>
      </div>

      <div className="pt-content">
        <section className="pt-section">
          <h2 className="pt-eyebrow">Ringkasan tiket</h2>
          {notice ? (
            <p className="nh-error" role="alert">
              Ringkasan tiket tidak tersedia. Coba muat ulang.
            </p>
          ) : null}
          {!body && !notice ? <p className="nh-muted">Memuat tiket…</p> : null}

          {body && !notice ? (
            <div className="pt-category-grid">
              <div className="pt-card-cat">
                <span className="pt-stat-value">{diproses}</span>
                <span className="pt-card-name">Tiket sedang diproses</span>
                <a className="pt-link" href="/user/help/requests?tab=open">Lihat →</a>
              </div>
              <div className="pt-card-cat">
                <span className="pt-stat-value">{selesai}</span>
                <span className="pt-card-name">Tiket selesai</span>
                <a className="pt-link" href="/user/help/requests?tab=solved">Lihat →</a>
              </div>
            </div>
          ) : null}

          {notice ? (
            <button type="button" className="pt-outline pt-reload" onClick={reload}>
              Muat ulang
            </button>
          ) : null}
        </section>

        <section className="pt-section">
          <h2 className="pt-eyebrow">Layanan</h2>
          <div className="pt-category-grid">
            <Link to="/user/help" className="pt-card-cat">
              <span className="pt-card-icon" aria-hidden="true">◆</span>
              <span className="pt-card-name">Bantuan</span>
              <span className="pt-card-desc">
                Panduan, artikel, ajukan dan lacak tiket bantuan.
              </span>
            </Link>
            <Link to="/user/desk" className="pt-card-cat">
              <span className="pt-card-icon" aria-hidden="true">✳</span>
              <span className="pt-card-name">Permintaan akses layanan</span>
              <span className="pt-card-desc">
                Katalog akses, persetujuan, dan riwayat permintaan Anda.
              </span>
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
