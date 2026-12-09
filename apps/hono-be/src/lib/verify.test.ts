/**
 * SA-HelpDesk 0011 §5 — ekstraksi klaim role/scope multi-akses.
 * Murni unit: tidak menyentuh JWKS/jaringan/DB, tidak ada secret di sini.
 * Kontrak: normalisasi selalu `{role:"admin", scope:"HELPDESK"}` dan guard
 * hilir tetap exact (token-boundary, bukan substring).
 */
import { describe, expect, it } from "vitest";
import { checkRoleScope, extractStringList } from "./verify";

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
