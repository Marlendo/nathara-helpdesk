/**
 * Regresi tombol "← Kembali" (HelpPortalShell + DeskPortalShell): hanya boleh
 * memanggil history.back() bila ada riwayat, kalau tidak → fallback ke /user
 * supaya pengguna tidak keluar aplikasi saat membuka bookmark/tab baru.
 */
import { describe, expect, it } from "vitest";
import { hasPreviousHistory } from "./portal-back";

describe("tombol ← Kembali — keputusan history vs fallback", () => {
  it("dibuka langsung (bookmark/tab baru) → fallback /user", () => {
    expect(hasPreviousHistory(0)).toBe(false);
    expect(hasPreviousHistory(1)).toBe(false);
  });

  it("navigasi di dalam aplikasi → history.back()", () => {
    expect(hasPreviousHistory(2)).toBe(true);
    expect(hasPreviousHistory(7)).toBe(true);
  });

  it("nilai tak wajar → anggap tidak ada riwayat", () => {
    expect(hasPreviousHistory(Number.NaN)).toBe(false);
  });
});
