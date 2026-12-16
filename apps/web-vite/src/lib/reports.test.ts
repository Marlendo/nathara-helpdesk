/**
 * Regresi /app/reports selalu empty state walau DB berisi 3 tiket
 * (created 10/14/15 Des 2026, dalam periode 30 hari).
 *
 * Root cause: SPECIAL BE `reports` mengembalikan
 * `{ data: ReportData, days, teams }`, lalu handler membungkusnya lagi
 * menjadi `{ key, data: { data: ReportData, days, teams } }`.
 * ReportsPage membaca `payload?.data` LANGSUNG sebagai ReportData —
 * objek pembungkus tanpa `current`/`daily`/`channels`/`heatmap` —
 * sehingga semua seksi jatuh ke empty state ("Belum ada tiket pada
 * periode ini", "Belum ada respons kepuasan", "Belum ada aktivitas
 * tiket") dan dropdown tim kosong. Pola sama dengan bug antrean desk
 * (064b5c7) dan portal dulu (unwrapResource).
 *
 * Fix mengikuti 064b5c7: BE mengembalikan ReportData datar
 * `{ ...ReportData, days, teams }` (wire baru SATU lapis envelope) dan
 * FE menormalisasi via `normalizeReportsPayload` yang membongkar
 * bentuk lama maupun baru. Tes ini mengunci keduanya: bentuk BARU
 * terbaca (`current.created` dst.), bentuk LAMA tetap terbaca dan
 * tidak crash, payload bukan laporan → null (bukan laporan palsu).
 */
import { describe, expect, it } from "vitest";
import { normalizeReportsPayload, type ReportData } from "./reports";
import { unwrapResource } from "./api";

/** 3 tiket 10/14/15 Des 2026 — bentuk persis laporan human (periode 30 hari). */
const REPORT: ReportData = {
  current: {
    created: 3,
    resolved: 1,
    medianFirstReplySec: 120,
    medianResolveSec: 3600,
    slaCompliancePct: 100,
  },
  previous: {
    created: 0,
    resolved: 0,
    medianFirstReplySec: null,
    medianResolveSec: null,
    slaCompliancePct: null,
  },
  csatCurrent: null,
  csatPrevious: null,
  csatBreakdown: { total: 0, good: 0, bad: 0 },
  daily: [
    { day: "2026-12-10", created: 1, resolved: 0 },
    { day: "2026-12-14", created: 1, resolved: 1 },
    { day: "2026-12-15", created: 1, resolved: 0 },
  ],
  channels: [{ channel: "portal", count: 3 }],
  agents: [
    {
      name: "Agen Contoh",
      resolved: 1,
      medianFirstReplySec: 120,
      medianResolveSec: 3600,
      csatPct: null,
    },
  ],
  heatmap: [
    [0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  ],
  heatmapHours: [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18],
  dataSpanDays: 6,
};

const TEAMS = [{ id: "team-1", name: "Tim Satu" }];

/** Wire BARU persis BE setelah fix: handler `{key, data:{...Report, days, teams}}`. */
const NEW_WIRE = { key: "reports", data: { ...REPORT, days: 30, teams: TEAMS } };

/** Wire LAMA persis BE sebelum fix: `{key, data:{data:Report, days, teams}}`. */
const OLD_WIRE = { key: "reports", data: { data: REPORT, days: 30, teams: TEAMS } };

describe("normalizeReportsPayload — envelope loader reports", () => {
  it("payload bentuk BARU terbaca: current.created, daily, channels, heatmap, teams", () => {
    const body = normalizeReportsPayload(NEW_WIRE);
    expect(body?.report.current.created).toBe(3);
    expect(body?.report.current.resolved).toBe(1);
    expect(body?.report.daily.reduce((sum, d) => sum + d.created, 0)).toBe(3);
    expect(body?.report.daily.map((d) => d.day)).toEqual([
      "2026-12-10",
      "2026-12-14",
      "2026-12-15",
    ]);
    expect(body?.report.channels).toEqual([{ channel: "portal", count: 3 }]);
    expect(body?.report.heatmap.flat().reduce((a, b) => a + b, 0)).toBe(3);
    expect(body?.report.csatBreakdown.total).toBe(0);
    expect(body?.days).toBe(30);
    expect(body?.teams).toEqual(TEAMS);
  });

  it("payload datar tanpa envelope (hasil satu unwrapResource wire baru) terbaca", () => {
    const unwrapped = unwrapResource(NEW_WIRE);
    const body = normalizeReportsPayload(unwrapped);
    expect(body?.report.current.created).toBe(3);
    expect(body?.teams).toEqual(TEAMS);
  });

  it("REGRESI bentuk LAMA envelope ganda tetap terbaca (bukan empty state palsu)", () => {
    // Bukti bug lama di ReportsPage: `payload?.data` dibaca sebagai
    // ReportData, padahal itu objek pembungkus `{data, days, teams}` —
    // `current` selalu undefined sehingga semua seksi kosong.
    const asOldPageReadIt = (OLD_WIRE.data ?? null) as unknown as Record<string, unknown>;
    expect(asOldPageReadIt.current).toBeUndefined();
    expect(asOldPageReadIt.daily).toBeUndefined();
    // Satu unwrapResource pun menyisakan pembungkus yang sama.
    const once = unwrapResource<Record<string, unknown>>(OLD_WIRE);
    expect(once?.current).toBeUndefined();

    const body = normalizeReportsPayload(OLD_WIRE);
    expect(body?.report.current.created).toBe(3);
    expect(body?.report.daily).toHaveLength(3);
    expect(body?.report.channels[0]?.count).toBe(3);
    expect(body?.report.heatmap).toHaveLength(7);
    expect(body?.days).toBe(30);
    expect(body?.teams).toEqual(TEAMS);
  });

  it("hasil satu unwrapResource dari wire lama {data:Report,days,teams} juga terbaca", () => {
    const body = normalizeReportsPayload(unwrapResource(OLD_WIRE));
    expect(body?.report.current.created).toBe(3);
    expect(body?.report.current.medianFirstReplySec).toBe(120);
  });

  it("ReportData langsung tanpa days/teams terbaca (days null, teams kosong)", () => {
    const body = normalizeReportsPayload(REPORT);
    expect(body?.report.current.created).toBe(3);
    expect(body?.days).toBeNull();
    expect(body?.teams).toEqual([]);
  });

  it("field parsial/tidak valid tidak crash: default aman untuk render", () => {
    const body = normalizeReportsPayload({
      key: "reports",
      data: { current: { created: "3", resolved: "bukan-angka" } },
    });
    expect(body?.report.current.created).toBe(3);
    expect(body?.report.current.resolved).toBe(0);
    expect(body?.report.current.medianFirstReplySec).toBeNull();
    expect(body?.report.previous.created).toBe(0);
    expect(body?.report.daily).toEqual([]);
    expect(body?.report.daily.map((d) => d.created)).toEqual([]);
    expect(body?.report.channels).toEqual([]);
    expect(body?.report.agents).toEqual([]);
    expect(body?.report.heatmap).toEqual([]);
    expect(body?.report.csatBreakdown).toEqual({ total: 0, good: 0, bad: 0 });
  });

  it("baris rusak pada daily/channels/agents dibuang, baris sah dipertahankan", () => {
    const body = normalizeReportsPayload({
      ...REPORT,
      daily: [REPORT.daily[0], null, "sampah", { day: "2026-12-14", created: 1 }],
      channels: [null, { channel: "email", count: 2 }],
      agents: [42, REPORT.agents[0]],
    });
    expect(body?.report.daily.map((d) => d.day)).toEqual(["2026-12-10", "2026-12-14"]);
    expect(body?.report.channels).toEqual([{ channel: "email", count: 2 }]);
    expect(body?.report.agents).toHaveLength(1);
  });

  it("tim tanpa id dibuang; tanpa name memakai id sebagai label", () => {
    const body = normalizeReportsPayload({
      ...REPORT,
      days: 7,
      teams: [{ name: "Tanpa ID" }, { id: "team-2" }, "sampah"],
    });
    expect(body?.teams).toEqual([{ id: "team-2", name: "team-2" }]);
    expect(body?.days).toBe(7);
  });

  it("payload bukan laporan → null (bukan laporan palsu, bukan crash)", () => {
    expect(normalizeReportsPayload(null)).toBeNull();
    expect(normalizeReportsPayload(undefined)).toBeNull();
    expect(normalizeReportsPayload("teks")).toBeNull();
    expect(normalizeReportsPayload(42)).toBeNull();
    expect(normalizeReportsPayload([REPORT])).toBeNull();
    expect(normalizeReportsPayload({ redirect: "/login" })).toBeNull();
    expect(normalizeReportsPayload({ key: "reports", data: { redirect: "/login" } })).toBeNull();
    expect(normalizeReportsPayload({ error: { message: "gagal" } })).toBeNull();
    // Payload breakdown (subset datar tanpa `current`) BUKAN laporan
    // utama — halaman reports tidak boleh menampilkannya sebagai laporan.
    expect(
      normalizeReportsPayload({
        key: "reports/breakdown",
        data: { heatmap: REPORT.heatmap, daily: REPORT.daily, channels: REPORT.channels, days: 30 },
      }),
    ).toBeNull();
  });
});
