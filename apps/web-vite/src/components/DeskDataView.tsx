/**
 * Addendum 0019 — renderer KHUSUS `/app/desk`.
 *
 * DataView generik tetap dipakai 40+ rute lain. Rute ini hanya menampilkan
 * ringkasan 1 baris dari `nav` + SATU tabel layanan (`tables.deskApps`) dengan
 * 6 kolom kontrak §2 dan aksi per baris §3. Seluruh section agregat lama
 * (navigasi, antrean, dan 9 tabel non-layanan) sengaja TIDAK dirender —
 * detailnya sudah punya rute sendiri.
 */
import type { Row, RowAction } from "./DataView";
import {
  deskRequestCount,
  deskStatusBadge,
  deskStripText,
  deskVisibleApps,
} from "../lib/desk-list";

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
  const data: Row = value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Row)
    : {};
  const tables: Row =
    data.tables !== null && typeof data.tables === "object" && !Array.isArray(data.tables)
      ? (data.tables as Row)
      : {};
  const requests = tables.accessRequests;
  const apps = deskVisibleApps(tables.deskApps);
  const actions = rowActions.deskApps ?? [];

  return (
    <>
      <p className="nh-muted nh-desk-strip">{deskStripText(data.nav)}</p>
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
                  Belum ada layanan. Klik &quot;+ Tambah layanan&quot;.
                </td>
              </tr>
            ) : (
              apps.map((app, i) => {
                const visible = deskStatusBadge(app.visible);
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
