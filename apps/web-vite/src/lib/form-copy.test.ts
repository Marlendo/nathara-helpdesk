import { describe, expect, it } from "vitest";
import { COPY, actionFieldError, normalizeActionResult, type ActionLike } from "./form-copy";

const http200 = (result: unknown): ActionLike => ({ ok: true, status: 200, result });

const layanan = {
  failureMessage: COPY.serviceFail,
  permissionMessage: COPY.catalogPermission,
};

describe("normalizeActionResult — addendum 0018 R1 (anti toast palsu)", () => {
  it("HTTP 200 dengan DeskActionResult ok:false Gagal = toast merah", () => {
    const out = normalizeActionResult(
      http200({ ok: false, error: "Only admins and owners can change the catalogue." }),
      layanan,
    );
    expect(out.failed).toBe(true);
    expect(out.message).toBe(COPY.catalogPermission);
  });

  it("HTTP 200 dengan error desk biasa pakai failureMessage form", () => {
    const out = normalizeActionResult(http200({ ok: false, error: "slug bentrok" }), layanan);
    expect(out.failed).toBe(true);
    expect(out.message).toBe(COPY.serviceFail);
  });

  it("HTTP 403 memakai copy akses ditolak, bukan teks mentah", () => {
    const out = normalizeActionResult(
      { ok: false, status: 403, error: { code: "forbidden", message: "rahasia" } },
      layanan,
    );
    expect(out.failed).toBe(true);
    expect(out.message).toBe(COPY.accessDenied);
  });

  it("duplikat nama organisasi memetakan ke field name", () => {
    const out = normalizeActionResult(
      http200({ ok: false, code: "duplicate-name", error: "Organisasi dengan nama ini sudah ada." }),
      { failureMessage: COPY.orgFail },
    );
    expect(out.failed).toBe(true);
    expect(out.message).toBe(COPY.orgDuplicate);
    expect(out.field).toBe("name");
  });

  it("SA-0028 anggota duplikat memetakan ke field contactId", () => {
    const out = normalizeActionResult(
      http200({ ok: false, code: "duplicate-member", error: "sudah anggota" }),
      { failureMessage: COPY.orgMemberAddFail },
    );
    expect(out.failed).toBe(true);
    expect(out.field).toBe("contactId");
    expect(out.message).toBe(COPY.orgMemberDuplicate);
  });

  it("SA-0028 anggota invalid memetakan ke field contactId", () => {
    const out = normalizeActionResult(
      http200({ ok: false, code: "invalid-member", error: "tidak ditemukan" }),
      { failureMessage: COPY.orgMemberAddFail },
    );
    expect(out.failed).toBe(true);
    expect(out.field).toBe("contactId");
    expect(out.message).toBe(COPY.orgMemberInvalid);
  });

  it("SA-0028 anggota tidak ditemukan → pesan muat ulang, tanpa field", () => {
    const out = normalizeActionResult(
      http200({ ok: false, code: "member-not-found", error: "hilang" }),
      { failureMessage: COPY.orgMemberRemoveFail },
    );
    expect(out.failed).toBe(true);
    expect(out.field).toBeUndefined();
    expect(out.message).toBe(COPY.orgMemberNotFound);
  });

  it("SA-0028 contactId kosong → pesan pilih kontak (validasi inline)", () => {
    expect(
      actionFieldError({ name: "contactId", label: "Kontak", type: "select", required: true }, ""),
    ).toBe(COPY.orgMemberPick);
  });

  it("sukses create mengembalikan id untuk ?selected=", () => {
    const out = normalizeActionResult(http200({ id: "org-123" }), {
      failureMessage: COPY.orgFail,
      selectCreated: true,
    });
    expect(out.failed).toBe(false);
    expect(out.createdId).toBe("org-123");
  });

  it("form tanpa selectCreated tidak menyisipkan ?selected=", () => {
    const out = normalizeActionResult(http200({ id: "other-123" }), layanan);
    expect(out.failed).toBe(false);
    expect(out.createdId).toBeUndefined();
  });

  it("sukses createAppAction (id string) tetap hijau tanpa createdId", () => {
    const out = normalizeActionResult(http200("app-42"), layanan);
    expect(out.failed).toBe(false);
    expect(out.createdId).toBeUndefined();
  });
});

describe("Addendum 0022 — status artikel: anti toast hijau palsu", () => {
  const form = { failureMessage: "Artikel gagal diterbitkan. Coba lagi." };

  for (const code of ["invalid-status", "not-found", "no-change"]) {
    it(`HTTP 200 + { ok:false, code:"${code}" } wajib toast merah`, () => {
      const out = normalizeActionResult(http200({ ok: false, code }), form);
      expect(out.failed).toBe(true);
      expect(out.message).toBe(form.failureMessage);
    });
  }

  it("{ ok:true, status } tetap hijau", () => {
    const out = normalizeActionResult(http200({ ok: true, status: "published" }), form);
    expect(out.failed).toBe(false);
  });
});
