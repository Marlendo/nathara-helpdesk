import { describe, expect, it } from "vitest";
import { messageAuthorLabel, messageHeaderLabel, messageKindLabel } from "./message-labels";

/** Header pesan tiket admin: nama akun penulis + label jenis (Indonesia). */
describe("messageKindLabel — label Indonesia per kind", () => {
  it("public_reply → Balasan publik, internal_note → Catatan internal, system_event → Peristiwa sistem", () => {
    expect(messageKindLabel("public_reply")).toBe("Balasan publik");
    expect(messageKindLabel("internal_note")).toBe("Catatan internal");
    expect(messageKindLabel("system_event")).toBe("Peristiwa sistem");
  });

  it("kind asing dipertahankan; kosong/null → Pesan", () => {
    expect(messageKindLabel("custom_kind")).toBe("custom_kind");
    expect(messageKindLabel("")).toBe("Pesan");
    expect(messageKindLabel(null)).toBe("Pesan");
    expect(messageKindLabel(undefined)).toBe("Pesan");
  });
});

describe("messageAuthorLabel — nama akun + fallback per authorType", () => {
  it("authorName terisi dipakai apa adanya (di-trim)", () => {
    expect(messageAuthorLabel("agent", "Budi Santoso")).toBe("Budi Santoso");
    expect(messageAuthorLabel("contact", "  Sari  ")).toBe("Sari");
    expect(messageAuthorLabel("system", "Sistem")).toBe("Sistem");
  });

  it("nama kosong/null/undefined → fallback: agent=Agen, contact=Peminta, system=Sistem", () => {
    expect(messageAuthorLabel("agent", null)).toBe("Agen");
    expect(messageAuthorLabel("agent", "   ")).toBe("Agen");
    expect(messageAuthorLabel("contact", null)).toBe("Peminta");
    expect(messageAuthorLabel("contact", undefined)).toBe("Peminta");
    expect(messageAuthorLabel("system", null)).toBe("Sistem");
  });

  it("authorType tak dikenal tanpa nama → Sistem (fail-soft tampilan)", () => {
    expect(messageAuthorLabel("tidak-dikenal", null)).toBe("Sistem");
    expect(messageAuthorLabel(null, null)).toBe("Sistem");
    expect(messageAuthorLabel(undefined, undefined)).toBe("Sistem");
  });
});

describe("messageHeaderLabel — gabungan penulis · jenis", () => {
  it("agent bernama + public_reply → 'Budi Santoso · Balasan publik'", () => {
    expect(
      messageHeaderLabel({ authorType: "agent", authorName: "Budi Santoso", kind: "public_reply" }),
    ).toBe("Budi Santoso · Balasan publik");
  });

  it("contact tanpa nama + internal_note → 'Peminta · Catatan internal'", () => {
    expect(messageHeaderLabel({ authorType: "contact", authorName: null, kind: "internal_note" })).toBe(
      "Peminta · Catatan internal",
    );
  });

  it("system_event → 'Sistem · Peristiwa sistem'", () => {
    expect(messageHeaderLabel({ authorType: "system", authorName: "Sistem", kind: "system_event" })).toBe(
      "Sistem · Peristiwa sistem",
    );
  });
});
