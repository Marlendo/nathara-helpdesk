/**
 * Generic renderer for loader data. Every value comes from a guarded BE
 * loader; the FE never touches the DB. No inline style — all presentation
 * lives in styles.css (SA-0010 §14).
 *
 * Addendum 0017: `rowActions` menambahkan kolom "Aksi" per baris untuk form
 * admin (ID tidak lagi diketik manual). NOL aksi → tampilan persis seperti
 * sebelumnya.
 */
export type Row = Record<string, unknown>;

const MAX_ROWS = 30;
const MAX_COLS = 8;

export type RowAction = {
  key: string;
  label: string;
  tone?: "dang";
  onClick: (row: Row) => void;
  /** Addendum 0022: tombol disembunyikan bila predicate mengembalikan true. */
  hidden?: (row: Row) => boolean;
};

function isObject(value: unknown): value is Row {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function humanLabel(key: string): string {
  const spaced = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .trim();
  return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : key;
}

function text(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Ya" : "Tidak";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") return JSON.stringify(value).slice(0, 180);
  return String(value);
}

export function DataTable({ rows, actions }: { rows: Row[]; actions?: RowAction[] }) {
  if (rows.length === 0) return <p className="nh-muted">Belum ada data.</p>;
  const keys: string[] = [];
  for (const row of rows.slice(0, 5)) {
    for (const key of Object.keys(row)) {
      if (!keys.includes(key)) keys.push(key);
    }
  }
  const hasActions = (actions?.length ?? 0) > 0;
  const columns = keys.slice(0, hasActions ? MAX_COLS - 1 : MAX_COLS);
  return (
    <div className="nh-table-wrap">
      <table className="nh-data-table">
        <thead>
          <tr>
            {columns.map((key) => <th key={key}>{humanLabel(key)}</th>)}
            {hasActions ? <th>Aksi</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, MAX_ROWS).map((row, i) => (
            <tr key={String(row.id ?? i)}>
              {columns.map((key) => (
                <td key={key} title={text(row[key])}>{text(row[key])}</td>
              ))}
              {hasActions ? (
                <td className="nh-row-actions">
                  {actions?.filter((a) => !a.hidden?.(row)).map((action) => (
                    <button
                      key={action.key}
                      type="button"
                      className={`nh-btn-mini${action.tone === "dang" ? " nh-tone-dang" : ""}`}
                      onClick={() => action.onClick(row)}
                    >
                      {action.label}
                    </button>
                  ))}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > MAX_ROWS ? (
        <p className="nh-note">Menampilkan {MAX_ROWS} dari {rows.length} baris.</p>
      ) : null}
    </div>
  );
}

function Heatmap({ rows, hours }: { rows: unknown; hours: unknown }) {
  const matrix = Array.isArray(rows)
    ? rows.filter(Array.isArray).map((r) => r as number[])
    : [];
  const labels = Array.isArray(hours) ? hours.map(String) : [];
  const days = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
  return (
    <div className="nh-heat-wrap">
      <div className="nh-heat-grid">
        <span className="nh-heat-corner" />
        {labels.map((h) => <span key={h} className="nh-heat-label">{h}</span>)}
        {matrix.map((row, r) => (
          <div className="nh-heat-row" key={r}>
            <span className="nh-heat-label">{days[r] ?? `H${r + 1}`}</span>
            {row.map((n, c) => (
              <span
                key={c}
                className={`nh-heat-cell nh-heat-${Math.min(4, Math.max(0, Number(n) || 0))}`}
                title={`${labels[c] ?? c}: ${Number(n) || 0}`}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Renders a loader payload recursively, with a bounded depth. */
export function DataView({
  value,
  depth = 0,
  rowActions,
  sectionKey,
}: {
  value: unknown;
  depth?: number;
  rowActions?: Record<string, RowAction[]>;
  sectionKey?: string;
}) {
  if (value === null || value === undefined) return <p className="nh-muted">Belum ada data.</p>;
  if (typeof value !== "object") return <p className="nh-data-value">{text(value)}</p>;

  if (Array.isArray(value)) {
    if (value.every((v) => typeof v !== "object" || v === null)) {
      return (
        <ul className="nh-data-list">
          {value.slice(0, MAX_ROWS).map((v, i) => <li key={i}>{text(v)}</li>)}
        </ul>
      );
    }
    return (
      <DataTable
        rows={value as Row[]}
        actions={sectionKey ? rowActions?.[sectionKey] : undefined}
      />
    );
  }

  const obj = value as Row;
  if (Array.isArray(obj.heatmap) && depth < 3) {
    const rest = { ...obj };
    delete rest.heatmap;
    delete rest.heatmapHours;
    return (
      <>
        <Heatmap rows={obj.heatmap} hours={obj.heatmapHours} />
        <DataView value={rest} depth={depth + 1} rowActions={rowActions} />
      </>
    );
  }
  if (depth >= 3) return <p className="nh-data-value">{text(obj)}</p>;

  const entries = Object.entries(obj).filter(([, v]) => v !== null && v !== undefined);
  if (entries.length === 0) return <p className="nh-muted">Belum ada data.</p>;

  return (
    <div className="nh-data-sections">
      {entries.map(([key, v]) => (
        <section className="nh-data-section" key={key}>
          <h3 className="nh-data-heading">{humanLabel(key)}</h3>
          {isObject(v) || Array.isArray(v) ? (
            <DataView value={v} depth={depth + 1} rowActions={rowActions} sectionKey={key} />
          ) : (
            <p className="nh-data-value">{text(v)}</p>
          )}
        </section>
      ))}
    </div>
  );
}
