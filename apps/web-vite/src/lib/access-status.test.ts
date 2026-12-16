import { describe, expect, it } from "vitest";
import { ACCESS_STATE, accessStateOf, rejectReasonError } from "./access-status";
import { COPY } from "./form-copy";

/** SA-0027 §4/§8 — label kanonis + validasi client alasan penolakan. */
describe("accessStateOf — label kanonis 8 state (SA-0027)", () => {
  it("provisioning → Menunggu admin, active → Disetujui, refused → Ditolak, cancelled → Dibatalkan", () => {
    expect(accessStateOf("provisioning")).toEqual({ label: "Menunggu admin", tone: "open" });
    expect(accessStateOf("active")).toEqual({ label: "Disetujui", tone: "ok" });
    expect(accessStateOf("refused")).toEqual({ label: "Ditolak", tone: "viol" });
    expect(accessStateOf("cancelled")).toEqual({ label: "Dibatalkan", tone: "sunk" });
  });

  it("awaiting_* + provisioning_failed tetap deskriptif", () => {
    expect(accessStateOf("awaiting_manager").label).toBe("Menunggu manajer");
    expect(accessStateOf("awaiting_owner").label).toBe("Menunggu pemilik akses");
    expect(accessStateOf("awaiting_extra").label).toBe("Menunggu persetujuan tambahan");
    expect(accessStateOf("provisioning_failed")).toEqual({ label: "Perlu tindakan admin", tone: "viol" });
  });

  it("state asing → fallback Menunggu (fail-soft tampilan)", () => {
    expect(accessStateOf("tidak-dikenal")).toEqual({ label: "Menunggu", tone: "wait" });
    expect(accessStateOf("")).toEqual({ label: "Menunggu", tone: "wait" });
    expect(Object.keys(ACCESS_STATE)).toHaveLength(8);
  });
});

describe("rejectReasonError — alasan 5–500 (cermin domain)", () => {
  it("kurang dari 5 karakter setelah trim → required", () => {
    expect(rejectReasonError("abc")).toBe(COPY.rejectReasonRequired);
    expect(rejectReasonError("   ")).toBe(COPY.rejectReasonRequired);
    expect(rejectReasonError("  ab  ")).toBe(COPY.rejectReasonRequired);
  });

  it("lebih dari 500 karakter → too long", () => {
    expect(rejectReasonError("x".repeat(501))).toBe(COPY.rejectReasonTooLong);
  });

  it("alasan sah (termasuk dengan spasi pinggir) → null", () => {
    expect(rejectReasonError(" alasan ")).toBeNull();
    expect(rejectReasonError("x".repeat(500))).toBeNull();
    expect(rejectReasonError("Balai tidak tersedia minggu ini")).toBeNull();
  });
});
