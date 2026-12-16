import { describe, expect, it } from "vitest";
import { nonBlank, resolveAgentAuthorName, resolveContactAuthorName } from "./message-author";

/** Rantai resolusi authorName header pesan: normalisasi + urutan fallback. */
describe("nonBlank — normalisasi string kosong", () => {
  it("trim; kosong/whitespace/null/undefined → null", () => {
    expect(nonBlank("  Budi ")).toBe("Budi");
    expect(nonBlank("")).toBeNull();
    expect(nonBlank("   ")).toBeNull();
    expect(nonBlank(null)).toBeNull();
    expect(nonBlank(undefined)).toBeNull();
  });
});

describe("resolveAgentAuthorName — users.name → users.email → null", () => {
  it("name terisi menang atas email", () => {
    expect(resolveAgentAuthorName("Budi Santoso", "budi@example.id")).toBe("Budi Santoso");
  });

  it("name kosong/whitespace → email", () => {
    expect(resolveAgentAuthorName("", "budi@example.id")).toBe("budi@example.id");
    expect(resolveAgentAuthorName("  ", "budi@example.id")).toBe("budi@example.id");
  });

  it("keduanya kosong → null (FE: Agen)", () => {
    expect(resolveAgentAuthorName(null, null)).toBeNull();
    expect(resolveAgentAuthorName(undefined, "")).toBeNull();
  });
});

describe("resolveContactAuthorName — rantai penulis lalu requester", () => {
  it("contacts.name penulis menang", () => {
    expect(resolveContactAuthorName({ contactName: "Sari", contactEmail: "sari@example.id" })).toBe("Sari");
  });

  it("contacts.name kosong → people.name penulis", () => {
    expect(
      resolveContactAuthorName({ contactName: "", peopleName: "priyaardhana", contactEmail: "p@example.id" }),
    ).toBe("priyaardhana");
  });

  it("name + people.name kosong → contacts.email penulis", () => {
    expect(resolveContactAuthorName({ contactName: " ", peopleName: "", contactEmail: "p@example.id" })).toBe(
      "p@example.id",
    );
  });

  it("rantai penulis kosong → nama requester tiket", () => {
    expect(
      resolveContactAuthorName({ contactName: "", peopleName: null, contactEmail: "", requesterName: "Rani" }),
    ).toBe("Rani");
  });

  it("kasus live tiket: requester contacts.name kosong → people.name requester", () => {
    // authorId null (portal-write): hanya rantai requester yang terisi.
    expect(
      resolveContactAuthorName({
        requesterName: "",
        requesterPeopleName: "priyaardhana",
        requesterEmail: "priyaardhana@gmail.com",
      }),
    ).toBe("priyaardhana");
  });

  it("requester tanpa nama/people → email requester; semua kosong → null (FE: Peminta)", () => {
    expect(resolveContactAuthorName({ requesterEmail: "r@example.id" })).toBe("r@example.id");
    expect(resolveContactAuthorName({})).toBeNull();
    expect(
      resolveContactAuthorName({
        contactName: "",
        peopleName: " ",
        contactEmail: null,
        requesterName: undefined,
        requesterPeopleName: "",
        requesterEmail: "  ",
      }),
    ).toBeNull();
  });
});
