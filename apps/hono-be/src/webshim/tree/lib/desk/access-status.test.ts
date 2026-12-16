import { describe, expect, it } from "vitest";
import { refusalReasonOf } from "./access-status";

/** SA-0027 §5.3/§8 — alasan penolakan dari payload jurnal (`after`). */
describe("refusalReasonOf — alasan dari jurnal (SA-0027)", () => {
  it("`reason` menang atas `comment` bila keduanya ada", () => {
    expect(refusalReasonOf({ reason: "Alasan admin", comment: "Komentar lain" })).toBe("Alasan admin");
  });

  it("fallback ke `comment` (penolakan sirkuit lama)", () => {
    expect(refusalReasonOf({ comment: "Not for sales reps" })).toBe("Not for sales reps");
  });

  it("nilai di-trim; kosong/spasi saja → null", () => {
    expect(refusalReasonOf({ reason: "  Alasan jelas  " })).toBe("Alasan jelas");
    expect(refusalReasonOf({ reason: "   ", comment: "cadangan" })).toBe("cadangan");
    expect(refusalReasonOf({ reason: "   " })).toBeNull();
    expect(refusalReasonOf({})).toBeNull();
  });

  it("bukan string / bukan objek / null → null (tidak pernah melempar)", () => {
    expect(refusalReasonOf({ reason: 42 })).toBeNull();
    expect(refusalReasonOf(null)).toBeNull();
    expect(refusalReasonOf("alasan")).toBeNull();
    expect(refusalReasonOf(undefined)).toBeNull();
  });
});
