/**
 * Helper loader laporan `/app/reports` — MURNI (tanpa React/DB) agar bisa
 * diuji unit, cermin kontrak BE (`SPECIAL["reports"]` di
 * `apps/hono-be/src/routes/resources.ts` + `getReportData`):
 *
 * - Kontrak BARU (sama seperti fix antrean desk 064b5c7): BE
 *   mengembalikan ReportData DATAR `{ ...ReportData, days, teams }`, lalu
 *   handler membungkusnya SATU lapis menjadi
 *   `{ key, data: { ...ReportData, days, teams } }`. FE membongkarnya
 *   dengan helper ini — `current.created` dst. terbaca langsung.
 * - Kontrak LAMA: BE membungkus `{ data: ReportData, days, teams }`
 *   sehingga wire-nya envelope ganda
 *   `{ key, data: { data: ReportData, days, teams } }`. ReportsPage lama
 *   membaca field dari envelope tanpa membongkar sama sekali
 *   (`payload?.data` sebagai ReportData), jadi `current`/`daily`/
 *   `channels`/`heatmap` selalu `undefined` dan halaman menampilkan
 *   semua empty state walau DB berisi tiket dalam periode (3 tiket
 *   10/14/15 Des 2026 pada periode 30 hari). `normalizeReportsPayload`
 *   membongkar bentuk lama maupun baru dan tidak pernah melempar —
 *   payload bukan laporan (redirect/error/breakdown) → `null`, pemanggil
 *   menampilkan notice, bukan laporan palsu.
 * - `days`/`teams` adalah sibling ReportData: pada bentuk lama mereka
 *   hidup di lapisan pembungkus `{ data, days, teams }`, pada bentuk baru
 *   di lapisan yang sama dengan ReportData. Helper mengumpulkan keduanya
 *   dari lapisan mana pun mereka berada.
 * - `reports/breakdown` TIDAK memakai helper ini (payloadnya subset
 *   datar tanpa `current`) dan tidak diubah oleh fix ini.
 */

export type ReportMetric = {
  created: number;
  resolved: number;
  medianFirstReplySec: number | null;
  medianResolveSec: number | null;
  slaCompliancePct: number | null;
};

export type ReportDaily = { day: string; created: number; resolved: number };
export type ReportChannel = { channel: string; count: number };
export type ReportAgent = {
  name: string;
  resolved: number;
  medianFirstReplySec: number | null;
  medianResolveSec: number | null;
  csatPct: number | null;
};

/** Cermin persis bentuk kembalian `getReportData` BE. */
export type ReportData = {
  current: ReportMetric;
  previous: ReportMetric;
  csatCurrent: number | null;
  csatPrevious: number | null;
  csatBreakdown: { total: number; good: number; bad: number };
  daily: ReportDaily[];
  channels: ReportChannel[];
  agents: ReportAgent[];
  heatmap: number[][];
  heatmapHours: number[];
  dataSpanDays: number;
};

export type ReportTeam = { id: string; name: string };

/** Payload ter-normalisasi yang siap dirender ReportsPage. */
export type NormalizedReportsPayload = {
  report: ReportData;
  days: number | null;
  teams: ReportTeam[];
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function num(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function nullableNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function cleanMetric(v: unknown): ReportMetric {
  const r = isRecord(v) ? v : {};
  return {
    created: Math.trunc(num(r.created)),
    resolved: Math.trunc(num(r.resolved)),
    medianFirstReplySec: nullableNum(r.medianFirstReplySec),
    medianResolveSec: nullableNum(r.medianResolveSec),
    slaCompliancePct: nullableNum(r.slaCompliancePct),
  };
}

function cleanDaily(v: unknown): ReportDaily[] {
  if (!Array.isArray(v)) return [];
  return v.filter(isRecord).map((r) => ({
    day: typeof r.day === "string" ? r.day : String(r.day ?? ""),
    created: Math.trunc(num(r.created)),
    resolved: Math.trunc(num(r.resolved)),
  }));
}

function cleanChannels(v: unknown): ReportChannel[] {
  if (!Array.isArray(v)) return [];
  return v.filter(isRecord).map((r) => ({
    channel: typeof r.channel === "string" ? r.channel : String(r.channel ?? ""),
    count: Math.trunc(num(r.count)),
  }));
}

function cleanAgents(v: unknown): ReportAgent[] {
  if (!Array.isArray(v)) return [];
  return v.filter(isRecord).map((r) => ({
    name: typeof r.name === "string" ? r.name : String(r.name ?? ""),
    resolved: Math.trunc(num(r.resolved)),
    medianFirstReplySec: nullableNum(r.medianFirstReplySec),
    medianResolveSec: nullableNum(r.medianResolveSec),
    csatPct: nullableNum(r.csatPct),
  }));
}

function cleanHeatmap(v: unknown): number[][] {
  if (!Array.isArray(v)) return [];
  return v.map((row) => (Array.isArray(row) ? row.map((c) => Math.trunc(num(c))) : []));
}

function cleanTeams(v: unknown): ReportTeam[] {
  if (!Array.isArray(v)) return [];
  return v.filter(isRecord).flatMap((r) => {
    const id = typeof r.id === "string" && r.id ? r.id : null;
    if (!id) return [];
    return [{ id, name: typeof r.name === "string" && r.name ? r.name : id }];
  });
}

/**
 * Turun lapisan envelope (`{key, data}` lalu — bentuk lama —
 * `{data: ReportData, days, teams}`) sampai menemukan lapisan berisi
 * `current` (ReportData). `days`/`teams` dikumpulkan dari lapisan mana
 * pun yang membawanya (sibling ReportData pada bentuk baru, lapisan
 * pembungkus pada bentuk lama). Mengembalikan `null` bila tak ada
 * lapisan laporan — mis. `{redirect}`, error, atau payload breakdown
 * (subset tanpa `current`) — bukan laporan palsu.
 */
function unwrapReport(
  payload: unknown,
): { report: Record<string, unknown>; days: unknown; teams: unknown } | null {
  let candidate: unknown = payload;
  let days: unknown;
  let teams: unknown;
  for (let depth = 0; depth < 4; depth++) {
    if (!isRecord(candidate)) return null;
    if (days === undefined && candidate.days !== undefined) days = candidate.days;
    if (teams === undefined && candidate.teams !== undefined) teams = candidate.teams;
    if (isRecord(candidate.current)) return { report: candidate, days, teams };
    // Lapisan berikutnya hanya lewat field `data` (envelope handler /
    // pembungkus lama SPECIAL). Field lain tidak pernah diturunkan.
    candidate = candidate.data;
  }
  return null;
}

/**
 * Normalisasi payload loader `reports` (bentuk apa pun dari `getLoader`:
 * envelope penuh, hasil satu `unwrapResource`, bentuk lama `{data, days,
 * teams}`, atau ReportData langsung) menjadi payload aman-render.
 * Mengembalikan `null` hanya untuk payload bukan laporan — pemanggil
 * menampilkan notice/redirect, bukan empty state palsu.
 */
export function normalizeReportsPayload(payload: unknown): NormalizedReportsPayload | null {
  const found = unwrapReport(payload);
  if (!found) return null;
  const r = found.report;
  const breakdown = isRecord(r.csatBreakdown) ? r.csatBreakdown : {};
  const daysNum = nullableNum(found.days);

  return {
    report: {
      current: cleanMetric(r.current),
      previous: cleanMetric(r.previous),
      csatCurrent: nullableNum(r.csatCurrent),
      csatPrevious: nullableNum(r.csatPrevious),
      csatBreakdown: {
        total: Math.trunc(num(breakdown.total)),
        good: Math.trunc(num(breakdown.good)),
        bad: Math.trunc(num(breakdown.bad)),
      },
      daily: cleanDaily(r.daily),
      channels: cleanChannels(r.channels),
      agents: cleanAgents(r.agents),
      heatmap: cleanHeatmap(r.heatmap),
      heatmapHours: Array.isArray(r.heatmapHours) ? r.heatmapHours.map((h) => num(h)) : [],
      dataSpanDays: Math.trunc(num(r.dataSpanDays)),
    },
    days: daysNum === null ? null : Math.trunc(daysNum),
    teams: cleanTeams(found.teams),
  };
}
