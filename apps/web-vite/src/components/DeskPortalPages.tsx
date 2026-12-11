/**
 * Katalog portal Desk (SD-E1) — port tampilan dari
 * `apps/web/src/components/desk/portal/catalogue.tsx`.
 *
 * Data dari loader `portal/desk` (Hono). Tidak ada business logic baru: kartu
 * mengarah ke /user/desk/mine (sudah dimiliki/diproses) atau /user/help/requests/new.
 * Seluruh presentasi di styles.css via kelas `.sd-*`, tanpa inline style.
 */
import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { getLoader } from "../lib/api";

type CatalogueApp = {
  id: string;
  name: string;
  category: string;
  description: string;
  levels: number;
  held: boolean;
  pending: boolean;
  iconKey?: string | null;
  logoUrl?: string | null;
};
type DeskPayload = {
  catalogue: CatalogueApp[];
  access?: unknown;
  settings?: { reminderDays?: number; defaultTemporaryDays?: number } | null;
  personId?: string;
};

const BADGES = [
  { label: "Langsung", tone: "ok" },
  { label: "1 persetujuan", tone: "open" },
  { label: "2 persetujuan", tone: "viol" },
] as const;

export function DeskCataloguePage() {
  const [payload, setPayload] = useState<DeskPayload | null>(null);
  const [notice, setNotice] = useState("");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getLoader<DeskPayload>("/resource/portal/desk", { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        if (res.status === 401) {
          window.location.assign(`/login?next=${encodeURIComponent("/user/desk")}`);
          return;
        }
        if (res.status === 403) {
          window.location.assign("/403");
          return;
        }
        if (res.ok && res.data) {
          setPayload(res.data);
          return;
        }
        setNotice("Data untuk halaman ini tidak tersedia.");
      })
      .catch(() => {
        if (!controller.signal.aborted) setNotice("Data gagal dimuat. Coba muat ulang.");
      });
    return () => controller.abort();
  }, []);

  const apps = payload?.catalogue ?? [];
  const categories = useMemo(() => [...new Set(apps.map((a) => a.category))], [apps]);
  const needle = q.trim().toLocaleLowerCase();
  const shown = apps.filter(
    (a) =>
      (!cat || a.category === cat) &&
      (!needle || `${a.name} ${a.description} ${a.category}`.toLocaleLowerCase().includes(needle)),
  );

  return (
    <div className="sd-rise sd-page">
      <div className="sd-page-head">
        <h1 className="sd-title sd-page-title">Permintaan Akses Layanan</h1>
        <p className="sd-page-intro">
          Temukan alat dan akses yang Anda butuhkan. Ajukan dalam beberapa klik, lalu pantau progres di Akses Saya.
        </p>
      </div>

      <label className="sd-search">
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
        <span className="sr-only">Cari katalog</span>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cari aplikasi, alat, akses…"
          className="sd-search-input"
        />
      </label>

      {categories.length > 1 ? (
        <div className="sd-chips">
          {[null, ...categories].map((c) => (
            <button
              key={c ?? "*"}
              type="button"
              aria-pressed={cat === c}
              onClick={() => setCat(c)}
              className="sd-chip"
            >
              {c ?? "Semua"}
            </button>
          ))}
        </div>
      ) : null}

      {notice ? <p className="nh-error" role="alert">{notice}</p> : null}
      {!payload && !notice ? <p className="nh-muted">Memuat data…</p> : null}

      {shown.length > 0 ? (
        <div className="sd-card-grid">
          {shown.map((a) => {
            const badge = a.held
              ? { label: "Ditunda", tone: "sunk" }
              : a.pending
                ? { label: "Menunggu", tone: "wait" }
                : (BADGES[Math.min(a.levels, 2)] ?? BADGES[0]);
            const cta = a.held ? "Lihat akses saya" : a.pending ? "Lihat permintaan" : "Minta akses";
            const to = a.held || a.pending ? "/user/desk/mine" : "/user/help/requests/new";
            return (
              <Link key={a.id} to={to} className="sd-card sd-app-card">
                <span className="sd-app-head">
                  <span className="sd-app-icon" aria-hidden="true">{(a.name[0] ?? "?").toUpperCase()}</span>
                  <span className="sd-app-id">
                    <span className="sd-app-name">{a.name}</span>
                    <span className="sd-app-category">{a.category}</span>
                  </span>
                </span>
                <span className="sd-app-desc">{a.description}</span>
                <span className="sd-app-foot">
                  <span className={`sd-badge sd-badge-${badge.tone}`}>{badge.label}</span>
                  <span className="sd-app-cta">{cta}</span>
                </span>
              </Link>
            );
          })}
        </div>
      ) : null}

      {payload && shown.length === 0 ? (
        <p className="sd-empty">
          {apps.length === 0 ? "Belum ada aplikasi yang tersedia." : "Tidak ada aplikasi yang cocok dengan pencarian Anda."}
        </p>
      ) : null}

      <Link to="/user/help/requests/new" className="sd-link sd-new-tool">Minta alat baru</Link>
    </div>
  );
}
