/**
 * Addendum 0019 + 0020 — renderer KHUSUS `/app/desk`.
 *
 * DataView generik tetap dipakai 40+ rute lain. Rute ini hanya menampilkan
 * SATU tabel layanan (`tables.deskApps`) dengan 6 kolom kontrak §2 dan aksi
 * per baris §3. Strip ringkas `nav` + hint arsip sengaja TIDAK dirender lagi
 * (payload BE tetap utuh). Seluruh section agregat lama
 * (navigasi, antrean, dan 9 tabel non-layanan) sengaja TIDAK dirender —
 * detailnya sudah punya rute sendiri.
 *
 * 0020: tab `Aktif | Arsip` FE-only. `TABLE_SETS.desk` = `select *` mentah,
 * jadi baris arsip SUDAH ada di payload — NOL query/loader BE baru. Bila
 * loader beralih ke `catalogueAdmin` (menyaring `deletedAt`), tab Arsip akan
 * kosong: jaga lewat acceptance butir 2.
 */
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import type { Row, RowAction } from "./DataView";
import { COPY } from "../lib/form-copy";
import {
  deskArchivedApps,
  deskRequestCount,
  deskStatusBadge,
  deskVisibleApps,
} from "../lib/desk-list";

const UNARCHIVE_KEY = "desk-apps/unarchiveAppAction";

function cell(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "object") return JSON.stringify(value).slice(0, 180);
  return String(value);
}

export function DeskDataView({
  value,
  rowActions,
}: {
  value: unknown;
  rowActions: Record<string, RowAction[]>;
}) {
  const [tab, setTab] = useState<"active" | "archive">("active");
  const data: Row = value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Row)
    : {};
  const tables: Row =
    data.tables !== null && typeof data.tables === "object" && !Array.isArray(data.tables)
      ? (data.tables as Row)
      : {};
  const requests = tables.accessRequests;
  const active = deskVisibleApps(tables.deskApps);
  const archived = deskArchivedApps(tables.deskApps);
  const apps = tab === "active" ? active : archived;
  const allActions = rowActions.deskApps ?? [];
  // Tab Aktif: [Ubah] + [Arsip]. Tab Arsip: [Pulihkan] saja.
  const actions =
    tab === "active"
      ? allActions.filter((action) => action.key !== UNARCHIVE_KEY)
      : allActions.filter((action) => action.key === UNARCHIVE_KEY);

  return (
    <>
      {/* SA-0024 §9.1 (GAP-6): /app/desk/requests dulu rute yatim tanpa tautan UI. */}
      <p>
        <Link to="/app/desk/requests" className="nh-btn nh-btn-secondary">
          Antrean permintaan →
        </Link>
      </p>
      <div className="nh-desk-tabs" role="tablist" aria-label="Status layanan">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "active"}
          className={`nh-desk-tab${tab === "active" ? " nh-is-active" : ""}`}
          onClick={() => setTab("active")}
        >
          {COPY.deskTabActive} ({active.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "archive"}
          className={`nh-desk-tab${tab === "archive" ? " nh-is-active" : ""}`}
          onClick={() => setTab("archive")}
        >
          {COPY.deskTabArchived} ({archived.length})
        </button>
      </div>
      <div className="nh-table-wrap">
        <table className="nh-data-table">
          <thead>
            <tr>
              <th>Nama</th>
              <th>Kategori</th>
              <th>Slug</th>
              <th>Status</th>
              <th>Jml. request</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {apps.length === 0 ? (
              <tr>
                <td colSpan={6} className="nh-muted">
                  {tab === "archive"
                    ? COPY.deskArchiveEmpty
                    : 'Belum ada layanan. Klik "+ Tambah layanan".'}
                </td>
              </tr>
            ) : (
              apps.map((app, i) => {
                // Arsip selalu Tersembunyi — pulihkan pun belum tampil di portal.
                const visible = tab === "archive" ? "Tersembunyi" : deskStatusBadge(app.visible);
                return (
                  <tr key={String(app.id ?? i)}>
                    <td title={cell(app.name)}>{cell(app.name)}</td>
                    <td title={cell(app.category)}>{cell(app.category)}</td>
                    <td title={cell(app.slug)}><code className="nh-desk-slug">{cell(app.slug)}</code></td>
                    <td>
                      <span
                        className={`nh-desk-badge ${visible === "Tampil" ? "nh-tone-ok" : "nh-tone-sunk"}`}
                      >
                        {visible}
                      </span>
                    </td>
                    <td>{deskRequestCount(requests, app)}</td>
                    <td className="nh-row-actions">
                      {actions.map((action) => (
                        <button
                          key={action.key}
                          type="button"
                          className={`nh-btn-mini${action.tone === "dang" ? " nh-tone-dang" : ""}`}
                          onClick={() => action.onClick(app)}
                        >
                          {action.label}
                        </button>
                      ))}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
