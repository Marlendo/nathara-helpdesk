/**
 * SA-HelpDesk 0011 §5 — ekstraksi klaim role/scope multi-akses.
 * Murni unit: tidak menyentuh JWKS/jaringan/DB, tidak ada secret di sini.
 * Kontrak: normalisasi selalu `{role:"admin", scope:"HELPDESK"}` dan guard
 * hilir tetap exact (token-boundary, bukan substring).
 */
import { describe, expect, it } from "vitest";
import {
  checkRoleScope,
  extractEmail,
  extractStringList,
  normalizeAdminClaims,
  normalizeEmail,
} from "./verify";

const check = (payload: Record<string, unknown>) =>
  checkRoleScope(payload, "role", "scope");

const normalized = { ok: true as const, role: "admin", scope: "HELPDESK" };

describe("extractStringList — pemisah [\s,;|]+", () => {
  it("memecah koma, spasi, titik koma, pipa, dan elemen array multi", () => {
    expect(extractStringList("CMS,SIMRS HELPDESK")).toEqual(["CMS", "SIMRS", "HELPDESK"]);
    expect(extractStringList("CMS;SIMRS|HELPDESK")).toEqual(["CMS", "SIMRS", "HELPDESK"]);
    expect(extractStringList(["CMS,SIMRS", "HELPDESK"])).toEqual([
      "CMS",
      "SIMRS",
      "HELPDESK",
    ]);
  });

  it("membuang elemen non-string dan menjaga case", () => {
    expect(extractStringList(["CMS", 1, null, "HELPDESK"])).toEqual(["CMS", "HELPDESK"]);
    expect(extractStringList("helpdesk")).toEqual(["helpdesk"]);
    expect(extractStringList(42)).toEqual([]);
  });
});

describe("checkRoleScope — yang BOLEH lolos", () => {
  it("single-akses lama tidak regresi", () => {
    expect(check({ role: "admin", scope: "HELPDESK" })).toEqual(normalized);
  });

  it("multi-akses: CSV / spasi / titik koma / pipa", () => {
    expect(check({ role: "admin", scope: "CMS,SIMRS,HELPDESK" })).toEqual(normalized);
    expect(check({ role: "admin", scope: "CMS SIMRS HELPDESK" })).toEqual(normalized);
    expect(check({ role: "admin", scope: "CMS;SIMRS;HELPDESK" })).toEqual(normalized);
    expect(check({ role: "admin", scope: "CMS|SIMRS|HELPDESK" })).toEqual(normalized);
  });

  it("multi-akses: array (termasuk elemen multi-nilai)", () => {
    expect(check({ role: "admin", scope: ["CMS", "SIMRS", "HELPDESK"] })).toEqual(normalized);
    expect(check({ role: "admin", scope: ["CMS,SIMRS", "HELPDESK"] })).toEqual(normalized);
  });

  it("multi-akses: scopes plural + nested app_metadata/user_metadata", () => {
    expect(check({ role: "admin", scopes: ["CMS", "HELPDESK"] })).toEqual(normalized);
    expect(check({ role: "admin", app_metadata: { scope: "CMS,SIMRS,HELPDESK" } })).toEqual(
      normalized,
    );
    expect(check({ role: "admin", user_metadata: { scope: ["CMS", "HELPDESK"] } })).toEqual(
      normalized,
    );
  });

  it("role di nested metadata + trim whitespace", () => {
    expect(check({ app_metadata: { role: "admin" }, scope: "HELPDESK" })).toEqual(normalized);
    expect(check({ user_metadata: { role: " admin " }, scope: "HELPDESK" })).toEqual(normalized);
  });

  it("nama klaim dari env tetap jadi prioritas pertama", () => {
    expect(
      checkRoleScope(
        { akses: "admin", daftar: "CMS,HELPDESK", role: "user", scope: "CMS" },
        "akses",
        "daftar",
      ),
    ).toEqual(normalized);
  });

  it("kandidat pertama yang ada menang (top-level scope mengalahkan nested)", () => {
    expect(
      check({ role: "admin", scope: "HELPDESK", app_metadata: { scope: "CMS" } }),
    ).toEqual(normalized);
  });
});

describe("checkRoleScope — yang DITOLAK (default deny)", () => {
  it("token-boundary: substring/heuruf kecil/digit tidak lolos", () => {
    const bad = ["HELPDESKX", "XHELPDESK", "HELPDESK2", "helpdesk", "CMS,HELPDESKX"];
    for (const scope of bad) {
      expect(check({ role: "admin", scope })).toEqual({ ok: false, reason: "scope-missing" });
    }
  });

  it("scope tanpa HELPDESK → scope-missing", () => {
    expect(check({ role: "admin", scope: "CMS,SIMRS" })).toEqual({
      ok: false,
      reason: "scope-missing",
    });
  });

  it("role bukan admin / tidak ada → role-mismatch", () => {
    expect(check({ role: "Admin", scope: "HELPDESK" })).toEqual({
      ok: false,
      reason: "role-mismatch",
    });
    expect(check({ role: "ADMIN", scope: "HELPDESK" })).toEqual({
      ok: false,
      reason: "role-mismatch",
    });
    expect(check({ role: "user", scope: "HELPDESK" })).toEqual({
      ok: false,
      reason: "role-mismatch",
    });
    expect(check({ scope: "HELPDESK" })).toEqual({ ok: false, reason: "role-mismatch" });
  });

  it("bentuk klaim tak dikenal → claim-shape, jangan jatuh ke kandidat lain", () => {
    expect(check({ role: ["admin"], scope: "HELPDESK" })).toEqual({
      ok: false,
      reason: "claim-shape",
    });
    expect(check({ role: { a: "admin" }, scope: "HELPDESK" })).toEqual({
      ok: false,
      reason: "claim-shape",
    });
    expect(check({ role: "admin" })).toEqual({ ok: false, reason: "claim-shape" });
    expect(check({ role: "admin", scope: 7 })).toEqual({ ok: false, reason: "claim-shape" });
    expect(check({ role: "admin", scope: ["CMS", 7, "HELPDESK"] })).toEqual({
      ok: false,
      reason: "claim-shape",
    });
  });
});

/* ---------- SA-0012 Lapis A — ekstraksi email tanpa network ---------- */

describe("normalizeEmail — validasi kandidat (§4.2)", () => {
  it("trim + lowercase untuk email sah", () => {
    expect(normalizeEmail("  Ardhana332@Example.COM  ")).toBe("ardhana332@example.com");
  });

  it("kandidat tak valid jadi '' (tidak melempar, tidak dicatat)", () => {
    expect(normalizeEmail("ardhana332")).toBe("");
    expect(normalizeEmail("a@b")).toBe("");
    expect(normalizeEmail("a b@example.com")).toBe("");
    expect(normalizeEmail("a@@example.com")).toBe("");
    expect(normalizeEmail(42)).toBe("");
    expect(normalizeEmail(null)).toBe("");
    expect(normalizeEmail({})).toBe("");
  });

  it("batas panjang 320 (inklusif), 321 ditolak", () => {
    expect(normalizeEmail(`${"a".repeat(316)}@b.c`)).toHaveLength(320);
    expect(normalizeEmail(`${"a".repeat(317)}@b.c`)).toBe("");
  });
});

describe("extractEmail — prioritas kandidat berurutan (§4.2)", () => {
  it("prioritas 1: payload.email menang", () => {
    expect(
      extractEmail({
        email: " Top@Example.com ",
        upn: "upn@example.com",
        user_metadata: { email: "meta@example.com" },
      }),
    ).toBe("top@example.com");
  });

  it("prioritas 2: user_metadata lalu app_metadata", () => {
    expect(extractEmail({ user_metadata: { email: " U@EX.com " } })).toBe("u@ex.com");
    expect(extractEmail({ app_metadata: { email: "A@EX.com" } })).toBe("a@ex.com");
    expect(
      extractEmail({
        user_metadata: { email: "u@ex.com" },
        app_metadata: { email: "a@ex.com" },
      }),
    ).toBe("u@ex.com");
  });

  it("prioritas 3: emails[] — elemen string valid pertama", () => {
    expect(extractEmail({ emails: ["invalid", "  SECOND@EX.com  ", "third@ex.com"] })).toBe(
      "second@ex.com",
    );
    expect(extractEmail({ emails: [42, null, "x@ex.com"] })).toBe("x@ex.com");
    expect(extractEmail({ emails: "bukan-array" })).toBe("");
  });

  it("prioritas 4/5: upn, lalu preferred_username yang berbentuk email saja", () => {
    expect(extractEmail({ upn: "UPN@EX.com", preferred_username: "p@ex.com" })).toBe(
      "upn@ex.com",
    );
    expect(extractEmail({ preferred_username: "  P@EX.com " })).toBe("p@ex.com");
    // preferred_username non-email dilewati → lanjut ke kandidat berikutnya.
    expect(
      extractEmail({ preferred_username: "ardhana332" }, { user: { email: "edge@ex.com" } }),
    ).toBe("edge@ex.com");
  });

  it("prioritas 6: data.user.email terakhir (fallback lama flow.ts)", () => {
    expect(extractEmail({}, { user: { email: " EDGE@EX.com " } })).toBe("edge@ex.com");
    expect(extractEmail({}, { user: { email: "invalid" } })).toBe("");
    expect(extractEmail({}, null)).toBe("");
    expect(extractEmail({}, { user: null })).toBe("");
  });

  it("kandidat atas invalid → jatuh ke kandidat valid berikutnya", () => {
    expect(
      extractEmail({ email: "tidak-email", user_metadata: { email: "fallback@ex.com" } }),
    ).toBe("fallback@ex.com");
  });

  it("semua kandidat gagal → '' (provision yang putuskan Fallback E)", () => {
    expect(extractEmail({ email: "x", upn: "y" }, { user: { email: "z" } })).toBe("");
  });
});

/**
 * SA-HelpDesk 0014 fix — cabang detect-role memakai verifier portal yang TIDAK
 * menormalkan klaim. Helper ini yang menutup regresi admin multi-akses.
 */
describe("normalizeAdminClaims — detect-role, token-boundary exact", () => {
  const canon = { role: "admin", scope: "HELPDESK" };

  it("single + multi akses (CSV/spasi/;/|/array) → kanonik", () => {
    expect(normalizeAdminClaims("admin", "HELPDESK")).toEqual(canon);
    expect(normalizeAdminClaims("admin", "CMS,SIMRS,HELPDESK")).toEqual(canon);
    expect(normalizeAdminClaims("admin", "CMS SIMRS HELPDESK")).toEqual(canon);
    expect(normalizeAdminClaims("admin", "CMS;SIMRS;HELPDESK")).toEqual(canon);
    expect(normalizeAdminClaims("admin", "CMS|SIMRS|HELPDESK")).toEqual(canon);
    expect(normalizeAdminClaims("admin", ["CMS,SIMRS", "HELPDESK"])).toEqual(canon);
    expect(normalizeAdminClaims(" admin ", "HELPDESK")).toEqual(canon);
  });

  it("substring/lower-case/role salah → null (default deny, bukan includes mentah)", () => {
    expect(normalizeAdminClaims("admin", "CMS,HELPDESKX,XHELPDESK,HELPDESK2")).toBeNull();
    expect(normalizeAdminClaims("admin", "cms,simrs,helpdesk")).toBeNull();
    expect(normalizeAdminClaims("Admin", "HELPDESK")).toBeNull();
    expect(normalizeAdminClaims("agent", "HELPDESK")).toBeNull();
    expect(normalizeAdminClaims(["admin"], "HELPDESK")).toBeNull();
    expect(normalizeAdminClaims("admin", null)).toBeNull();
    expect(normalizeAdminClaims("admin", 42)).toBeNull();
  });
});
