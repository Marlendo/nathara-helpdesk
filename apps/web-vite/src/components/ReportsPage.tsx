/**
 * Nathara HelpDesk — /app/reports.
 *
 * Port 1:1 tampilan `apps/web/src/app/app/reports/page.tsx` (Next lama) ke SPA.
 * Data tetap datang dari loader BE yang sama (`/v1/loaders/resource/reports` →
 * `getReportData`). Envelope loader dibongkar `normalizeReportsPayload`
 * (`lib/reports`): BE kini mengembalikan ReportData datar + `days`/`teams`
 * (satu lapis, pola fix desk/requests 064b5c7); bentuk lama yang ter-bungkus
 * ganda `{data: ReportData}` tetap terbaca agar halaman tak pernah kosong
 * palsu. SEBELUMnya halaman ini memakai `DataView` generik:
 * objek `current`/`previous`/`csatBreakdown`/`daily` jatuh ke `JSON.stringify`
 * (depth ≥ 3) dan heatmap only diwarnai memakai NILAI MENTAH, bukan skala.
 *
 * Di sini setiap field dirender dengan formatnya sendiri: angka pakai
 * Intl.NumberFormat, durasi median dalam menit/jam/hari, persen SLA & CSAT,
 * tabel harian, bar breakdown, dan heatmap 7×12 dengan skala warna normalisasi.
 * TIDAK ada JSON mentah yang sampai ke pengguna.
 */
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { getLoader } from "../lib/api";
import {
  normalizeReportsPayload,
  type ReportDaily as Daily,
  type ReportData as Report,
} from "../lib/reports";
type Delta = { text: string; tone: "good" | "bad" | "neutral" };
type Bucket = { day: string; created: number; resolved: number };

const PERIODS = [7, 30, 90] as const;
const DAYS_LABEL = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"] as const;
const CHANNEL_TONE: Record<string, string> = {
  email: "email",
  portal: "portal",
  widget: "widget",
  api: "api",
};
const CHANNEL_LABEL: Record<string, string> = {
  email: "Email",
  portal: "Portal",
  widget: "Widget",
  api: "API",
};

const numberFormat = new Intl.NumberFormat("id-ID");
const decimalFormat = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short" });

/** Angka dari BE sudah number, tapi pertahankan toleransi terhadap string. */
function num(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function nullableNum(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  return num(value);
}

function fmtCount(value: unknown): string {
  return numberFormat.format(num(value));
}

function fmtPct(value: unknown): string {
  const n = nullableNum(value);
  return n === null ? "—" : `${decimalFormat.format(n)}%`;
}

/** Sama seperti `duration(t, sec * 1000)` di `apps/web/src/lib/format.ts`. */
function fmtDuration(seconds: unknown): string {
  const sec = nullableNum(seconds);
  if (sec === null) return "—";
  if (sec < 60) return "1 mnt";
  if (sec < 3_600) return `${Math.floor(sec / 60)} mnt`;
  if (sec >= 48 * 3_600) return `${Math.floor(sec / 86_400)} h`;
  const hours = Math.floor(sec / 3_600);
  const minutes = Math.floor((sec % 3_600) / 60);
  return minutes > 0 ? `${hours} j ${String(minutes).padStart(2, "0")} mnt` : `${hours} j`;
}

function fmtDay(day: string): string {
  const time = Date.parse(day.length === 10 ? `${day}T00:00:00` : day);
  return Number.isFinite(time) ? dateFormat.format(new Date(time)) : day;
}

function pctDelta(current: unknown, previous: unknown, goodWhen: "up" | "down" | "none"): Delta | null {
  const cur = nullableNum(current);
  const prev = nullableNum(previous);
  if (cur === null || prev === null || prev === 0) return null;
  const change = ((cur - prev) / prev) * 100;
  const rise = change >= 0;
  const tone: Delta["tone"] =
    goodWhen === "none"
      ? "neutral"
      : (goodWhen === "up" ? rise : !rise)
        ? "good"
        : "bad";
  return { text: `${rise ? "+" : "−"}${decimalFormat.format(Math.abs(change))}%`, tone };
}

function durationDelta(current: unknown, previous: unknown): Delta | null {
  const cur = nullableNum(current);
  const prev = nullableNum(previous);
  if (cur === null || prev === null) return null;
  const diff = cur - prev;
  if (Math.abs(diff) < 30) return { text: "stabil", tone: "neutral" };
  return {
    text: `${diff >= 0 ? "+" : "−"}${fmtDuration(Math.abs(diff))}`,
    tone: diff <= 0 ? "good" : "bad",
  };
}

/** 7 harian untuk ≤7 hari, else 7 mingguan — seperti `bucketDaily` Next lama. */
function bucketDaily(daily: Daily[], perBucket: number): Bucket[] {
  if (perBucket <= 1) return daily;
  const out: Bucket[] = [];
  for (let end = daily.length; end > 0; end -= perBucket) {
    const slice = daily.slice(Math.max(0, end - perBucket), end);
    out.unshift({
      day: slice[0]?.day ?? "",
      created: slice.reduce((sum, d) => sum + d.created, 0),
      resolved: slice.reduce((sum, d) => sum + d.resolved, 0),
    });
  }
  return out;
}

/** 0…5 untuk tinggi batang; 0 = tidak ada batang. */
function barLevel(value: number, max: number): number {
  if (value <= 0) return 0;
  return Math.min(5, Math.max(1, Math.ceil((value / Math.max(max, 1)) * 5)));
}

/** 0…4 untuk skala warna heatmap; 0 = sel kosong. */
function heatLevel(value: number, max: number): number {
  if (value <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((value / Math.max(max, 1)) * 4)));
}

/** 0…20 (5 % per langkah) — lebar bar tanpa inline style. */
function shareStep(value: number, total: number): number {
  if (value <= 0 || total <= 0) return 0;
  return Math.min(20, Math.max(1, Math.ceil((value / total) * 20)));
}

function Sparkline({ values, bad }: { values: number[]; bad: boolean }) {
  if (values.length < 2) return null;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const points = values
    .map((value, i) => {
      const x = (i / (values.length - 1)) * 56;
      const y = 18 - ((value - min) / span) * 15 - 1.5;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg
      className={bad ? "nh-rpt-spark nh-rpt-spark-bad" : "nh-rpt-spark"}
      viewBox="0 0 56 18"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <polyline points={points} fill="none" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

function Kpi({ label, value, delta, spark }: { label: string; value: string; delta: Delta | null; spark: number[] }) {
  const bad = delta?.tone === "bad";
  return (
    <div className="nh-rpt-kpi">
      <div className="nh-rpt-kpi-label">{label}</div>
      <div className="nh-rpt-kpi-value">{value}</div>
      <div className="nh-rpt-kpi-foot">
        <span className="nh-rpt-delta" data-tone={delta?.tone ?? "neutral"}>
          {delta?.text ?? ""}
        </span>
        <Sparkline values={spark} bad={bad} />
      </div>
    </div>
  );
}

function BarChart({ buckets, compare }: { buckets: Bucket[]; compare: boolean }) {
  const max = Math.max(...buckets.flatMap((b) => [b.created, b.resolved]), 1);
  if (buckets.length === 0) return <p className="nh-rpt-empty">Belum ada tiket pada periode ini.</p>;
  return (
    <>
      <div className="nh-rpt-bars" role="img" aria-label="Grafik tiket dibuat versus selesai">
        {buckets.map((bucket) => (
          <div className="nh-rpt-bucket" key={bucket.day}>
            <div className="nh-rpt-bucket-pair">
              <div
                className="nh-rpt-bar"
                data-kind="created"
                data-level={barLevel(bucket.created, max)}
                title={`${fmtDay(bucket.day)} · dibuat ${fmtCount(bucket.created)}`}
              />
              <div
                className="nh-rpt-bar"
                data-kind="solved"
                data-level={barLevel(bucket.resolved, max)}
                title={`${fmtDay(bucket.day)} · selesai ${fmtCount(bucket.resolved)}`}
              />
            </div>
            <span className="nh-rpt-bucket-label">{fmtDay(bucket.day)}</span>
          </div>
        ))}
      </div>
      <div className="nh-rpt-legend">
        <span><i data-kind="created" />Dibuat</span>
        <span><i data-kind="solved" />Selesai</span>
        {compare ? <span className="nh-rpt-legend-note">dibanding periode sebelumnya</span> : null}
      </div>
    </>
  );
}

function Meter({ label, value, total, tone }: { label: string; value: number; total: number; tone?: "bad" }) {
  return (
    <div className="nh-rpt-meter-row">
      <span className="nh-rpt-meter-label">{label}</span>
      <span className="nh-rpt-meter-track">
        <span className="nh-rpt-fill" data-share={shareStep(value, total)} data-tone={tone ?? "good"} />
      </span>
      <span className="nh-rpt-meter-count">{fmtCount(value)}</span>
    </div>
  );
}

function Heatmap({ report }: { report: Report }) {
  const hours = report.heatmapHours?.length ? report.heatmapHours : Array.from({ length: 12 }, (_, i) => 7 + i);
  const grid = Array.isArray(report.heatmap) ? report.heatmap : [];
  const max = Math.max(...grid.flatMap((row) => (Array.isArray(row) ? row : [])), 1);
  if (grid.length === 0) return <p className="nh-rpt-empty">Belum ada aktivitas tiket.</p>;
  return (
    <>
      <div className="nh-rpt-heat-wrap">
        <div className="nh-rpt-heat" role="img" aria-label="Volume tiket per jam dan per hari">
          <div className="nh-rpt-heat-row">
            <span className="nh-rpt-heat-corner" />
            {hours.map((hour, i) => (
              <span className="nh-rpt-heat-label nh-rpt-heat-hour" key={`${hour}-${i}`}>
                {i % 2 === 0 ? `${hour}:00` : ""}
              </span>
            ))}
          </div>
          {grid.map((row, r) => (
            <div className="nh-rpt-heat-row" key={`row-${r}`}>
              <span className="nh-rpt-heat-label">{DAYS_LABEL[r] ?? `H${r + 1}`}</span>
              {(Array.isArray(row) ? row : []).map((value, c) => (
                <span
                  className="nh-rpt-heat-cell"
                  data-level={heatLevel(num(value), max)}
                  key={`cell-${r}-${c}`}
                  title={`${DAYS_LABEL[r] ?? ""} ${hours[c] ?? ""}:00 — ${fmtCount(value)} tiket`}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="nh-rpt-legend-scale">
        <span>Sedikit</span>
        {[0, 1, 2, 3, 4].map((level) => <i key={level} data-level={level} />)}
        <span>Banyak</span>
      </div>
    </>
  );
}

/** Pesan tetap generik: TIDAK menampilkan teks error mentah / identitas pengguna. */
function loadErrorMessage(status: number): string {
  if (status === 404) return "Data laporan tidak tersedia.";
  if (status === 0) return "Data gagal dimuat. Periksa koneksi lalu muat ulang.";
  return "Data laporan gagal dimuat. Coba muat ulang.";
}

export function ReportsPage() {
  const navigate = useNavigate();
  const search = useLocation({ select: (l) => l.searchStr });
  const query = new URLSearchParams(search);
  const rawDays = Number(query.get("days"));
  const days = PERIODS.find((d) => d === rawDays) ?? 30;
  const teamId = query.get("teamId") ?? "";
  const showCompare = query.get("compare") !== "0";
  const [payload, setPayload] = useState<unknown>(null);
  const [notice, setNotice] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ days: String(days) });
    if (teamId) params.set("teamId", teamId);
    setNotice("");
    getLoader<unknown>(`/resource/reports?${params.toString()}`)
      .then((res) => {
        if (!active) return;
        if (res.status === 401) {
          navigate({ to: "/login" });
          return;
        }
        if (res.status === 403) {
          navigate({ to: "/403" });
          return;
        }
        if (res.ok && res.data) {
          setPayload(res.data);
          return;
        }
        setPayload(null);
        setNotice(loadErrorMessage(res.status));
      })
      .catch(() => {
        if (!active) return;
        setPayload(null);
        setNotice(loadErrorMessage(0));
      });
    return () => {
      active = false;
    };
  }, [days, teamId, navigate, reloadKey]);

  const buildUrl = (patch: { days?: number; teamId?: string; compare?: boolean }): string => {
    const next = new URLSearchParams();
    next.set("days", String(patch.days ?? days));
    const team = patch.teamId === undefined ? teamId : patch.teamId;
    if (team) next.set("teamId", team);
    const compare = patch.compare === undefined ? showCompare : patch.compare;
    if (!compare) next.set("compare", "0");
    return `/app/reports?${next.toString()}`;
  };

  // Bongkar envelope loader di sini (bukan hanya `payload.data`):
  // wire BE `{ key, data: <hasil SPECIAL> }` — bentuk lama hasil SPECIAL
  // sendiri `{ data: ReportData, days, teams }` sehingga `payload.data`
  // lama adalah objek pembungkus tanpa `current`/`daily` dan halaman
  // selalu tampil kosong. Helper membongkar bentuk lama maupun baru
  // (kontrak BE baru: ReportData datar + sibling `days`/`teams`) dan
  // menjamin array/objek laporan selalu ada bentuknya. Lihat lib/reports.
  const normalized = normalizeReportsPayload(payload);
  const report = normalized?.report ?? null;
  const teams = normalized?.teams ?? [];
  const redirect =
    payload && typeof payload === "object" && !Array.isArray(payload) &&
    typeof (payload as { redirect?: unknown }).redirect === "string"
      ? (payload as { redirect: string }).redirect
      : null;
  // Loader sukses tapi payload bukan laporan (dan bukan redirect) →
  // tampilkan error muat yang sama, jangan terjebak "Memuat data…"
  // selamanya (pola desk/requests 064b5c7).
  const displayNotice =
    notice || (payload != null && !report && !redirect ? loadErrorMessage(500) : "");
  const current = report?.current;
  const previous = report?.previous;
  const breakdown = report?.csatBreakdown;

  const kpis =
    current && previous && report
      ? ([
          {
            label: "Tiket dibuat",
            value: fmtCount(current.created),
            delta: showCompare ? pctDelta(current.created, previous.created, "none") : null,
            spark: report.daily.map((d) => d.created),
          },
          {
            label: "Tiket selesai",
            value: fmtCount(current.resolved),
            delta: showCompare ? pctDelta(current.resolved, previous.resolved, "up") : null,
            spark: report.daily.map((d) => d.resolved),
          },
          {
            label: "Median balasan pertama",
            value: fmtDuration(current.medianFirstReplySec),
            delta: showCompare ? durationDelta(current.medianFirstReplySec, previous.medianFirstReplySec) : null,
            spark: [],
          },
          {
            label: "Median penyelesaian",
            value: fmtDuration(current.medianResolveSec),
            delta: showCompare ? durationDelta(current.medianResolveSec, previous.medianResolveSec) : null,
            spark: [],
          },
        ] satisfies { label: string; value: string; delta: Delta | null; spark: number[] }[])
      : [];

  const buckets = report ? bucketDaily(report.daily ?? [], days <= 7 ? 1 : 7) : [];
  const totalCsat = num(breakdown?.total);

  return (
    <section className="nh-page nh-rpt">
      <header className="nh-rpt-head">
        <div>
          <p className="nh-eyebrow">Nathara HelpDesk</p>
          <h1 className="nh-rpt-title">Laporan</h1>
          <p className="nh-rpt-sub">Volume, waktu respons, dan kepuasan pada periode yang dipilih.</p>
        </div>
        <div className="nh-rpt-actions">
          <div className="nh-rpt-seg">
            {PERIODS.map((period) => (
              <a key={period} href={buildUrl({ days: period })} data-active={period === days}>
                {period} hari
              </a>
            ))}
          </div>
          <select
            className="nh-rpt-select"
            aria-label="Filter tim"
            value={teamId}
            onChange={(event) => window.location.assign(buildUrl({ teamId: event.target.value }))}
          >
            <option value="">Semua tim</option>
            {teams.map((team) => (
              <option key={team.id} value={team.id}>
                {team.name}
              </option>
            ))}
          </select>
          <a className="nh-rpt-btn" data-active={showCompare} href={buildUrl({ compare: !showCompare })}>
            Bandingkan periode sebelumnya
          </a>
          <button className="nh-rpt-btn" type="button" onClick={() => setReloadKey((key) => key + 1)}>
            Muat ulang
          </button>
        </div>
      </header>

      {displayNotice ? <p className="nh-error" role="alert">{displayNotice}</p> : null}
      {redirect ? (
        <p className="nh-note"><a href={redirect}>Lanjut ke halaman berikutnya</a></p>
      ) : null}

      {!report ? (
        displayNotice || redirect ? null : <p className="nh-muted">Memuat data…</p>
      ) : (
        <>
          {num(report.dataSpanDays) < 7 ? (
            <p className="nh-rpt-alert">
              Kurang dari 7 hari data — tren akan lebih akurat seiring penggunaan.
            </p>
          ) : null}

          <div className="nh-rpt-kpis">
            {kpis.map((kpi) => <Kpi key={kpi.label} {...kpi} />)}
          </div>

          <div className="nh-rpt-grid-2">
            <section className="nh-rpt-card">
              <h2 className="nh-rpt-card-head">Dibuat vs selesai</h2>
              <BarChart buckets={buckets} compare={showCompare} />
            </section>
            <section className="nh-rpt-card nh-rpt-card-flex">
              <h2 className="nh-rpt-card-head">Kepuasan pelanggan (CSAT)</h2>
              {totalCsat === 0 ? (
                <p className="nh-rpt-empty">Belum ada respons kepuasan pada periode ini.</p>
              ) : (
                <>
                  <div className="nh-rpt-csat-figure">
                    <strong className="nh-rpt-csat-num">{fmtPct(report.csatCurrent ?? 0)}</strong>
                    <span className="nh-rpt-csat-count">{fmtCount(totalCsat)} respons</span>
                  </div>
                  <Meter label="Puas" value={num(breakdown?.good)} total={totalCsat} />
                  <Meter label="Tidak puas" value={num(breakdown?.bad)} total={totalCsat} tone="bad" />
                </>
              )}
              <p className="nh-rpt-footline">
                Kepatuhan SLA balasan pertama: <strong>{fmtPct(current?.slaCompliancePct)}</strong>
              </p>
            </section>
          </div>

          <div className="nh-rpt-grid-equal">
            <section className="nh-rpt-card">
              <h2 className="nh-rpt-card-head">Distribusi per kanal</h2>
              {(report.channels ?? []).length === 0 ? (
                <p className="nh-rpt-empty">Belum ada tiket pada periode ini.</p>
              ) : (
                (report.channels ?? []).map((channel) => (
                  <div className="nh-rpt-channel-row" key={channel.channel}>
                    <div className="nh-rpt-channel-top">
                      <span>{CHANNEL_LABEL[channel.channel] ?? channel.channel}</span>
                      <span>{fmtCount(channel.count)}</span>
                    </div>
                    <div className="nh-rpt-channel-track">
                      <div
                        className="nh-rpt-fill"
                        data-share={shareStep(channel.count, report.channels.reduce((sum, c) => sum + c.count, 0))}
                        data-tone={CHANNEL_TONE[channel.channel] ?? "brand"}
                      />
                    </div>
                  </div>
                ))
              )}
            </section>
            <section className="nh-rpt-card">
              <h2 className="nh-rpt-card-head">Volume per jam dan hari</h2>
              <Heatmap report={report} />
            </section>
          </div>

          <section className="nh-rpt-card">
            <h2 className="nh-rpt-card-head">Volume harian</h2>
            {(report.daily ?? []).length === 0 ? (
              <p className="nh-rpt-empty">Belum ada data harian pada periode ini.</p>
            ) : (
              <div className="nh-rpt-table-wrap">
                <table className="nh-rpt-table">
                  <thead>
                    <tr>
                      <th scope="col">Tanggal</th>
                      <th scope="col" className="nh-rpt-num">Dibuat</th>
                      <th scope="col" className="nh-rpt-num">Selesai</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(report.daily ?? []).map((day) => (
                      <tr key={day.day}>
                        <td>{fmtDay(day.day)}</td>
                        <td className="nh-rpt-num">{fmtCount(day.created)}</td>
                        <td className="nh-rpt-num">{fmtCount(day.resolved)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="nh-rpt-card">
            <h2 className="nh-rpt-card-head">Kinerja per agen</h2>
            {(report.agents ?? []).length === 0 ? (
              <p className="nh-rpt-empty">Belum ada aktivitas agen pada periode ini.</p>
            ) : (
              <div className="nh-rpt-table-wrap">
                <table className="nh-rpt-table">
                  <thead>
                    <tr>
                      <th scope="col">Agen</th>
                      <th scope="col" className="nh-rpt-num">Selesai</th>
                      <th scope="col" className="nh-rpt-num">Balasan pertama</th>
                      <th scope="col" className="nh-rpt-num">Median selesai</th>
                      <th scope="col" className="nh-rpt-num">CSAT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(report.agents ?? []).map((agent) => (
                      <tr key={agent.name}>
                        <td><span className="nh-rpt-agent">{agent.name}</span></td>
                        <td className="nh-rpt-num">{fmtCount(agent.resolved)}</td>
                        <td className="nh-rpt-num">{fmtDuration(agent.medianFirstReplySec)}</td>
                        <td className="nh-rpt-num">{fmtDuration(agent.medianResolveSec)}</td>
                        <td className="nh-rpt-num">{fmtPct(agent.csatPct)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </section>
  );
}
