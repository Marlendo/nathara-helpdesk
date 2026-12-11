import { describe, expect, it } from "vitest";
import { legacyPortalTarget } from "./portal-paths";

/**
 * SA-HelpDesk 0016 §3.2/§3.3 — 15 rute lama pindah ke prefix /user, sub-path
 * + query dipertahankan. Uji negatif menjaga tidak ada double-prefix (R2).
 */
describe("legacyPortalTarget — redirect kompatibel /help* + /desk*", () => {
  it("memetakan seluruh 13 rute portal lama ke padanan /user", () => {
    const pairs: [string, string][] = [
      ["/help", "/user/help"],
      ["/help/search", "/user/help/search"],
      ["/help/articles/panduan-awal", "/user/help/articles/panduan-awal"],
      ["/help/categories/akun", "/user/help/categories/akun"],
      ["/help/organization", "/user/help/organization"],
      ["/help/requests", "/user/help/requests"],
      ["/help/requests/new", "/user/help/requests/new"],
      ["/help/requests/42", "/user/help/requests/42"],
      ["/help/requests/submitted", "/user/help/requests/submitted"],
      ["/desk", "/user/desk"],
      ["/desk/mine", "/user/desk/mine"],
      ["/desk/approvals", "/user/desk/approvals"],
      ["/desk/history", "/user/desk/history"],
    ];
    for (const [oldPath, expected] of pairs) {
      expect(legacyPortalTarget(oldPath)).toBe(expected);
    }
  });

  it("mempertahankan query string apa adanya", () => {
    expect(legacyPortalTarget("/help/requests", "?tab=solved")).toBe(
      "/user/help/requests?tab=solved",
    );
    expect(legacyPortalTarget("/help/requests/submitted", "?n=42&e=user%40x.ac.id")).toBe(
      "/user/help/requests/submitted?n=42&e=user%40x.ac.id",
    );
    expect(legacyPortalTarget("/desk/mine", "?q=akses")).toBe("/user/desk/mine?q=akses");
  });

  it("TIDAK meredirect ulang /user (anti double prefix)", () => {
    for (const path of [
      "/user",
      "/user/help",
      "/user/help/requests",
      "/user/help/requests/42",
      "/user/desk/mine",
    ]) {
      expect(legacyPortalTarget(path, "?tab=open")).toBeNull();
    }
  });

  it("TIDAK menyentuh rute agen/publik atau path yang mirip tapi bukan portal", () => {
    for (const path of ["/", "/login", "/app/tickets", "/helper", "/desktop", "//help"]) {
      expect(legacyPortalTarget(path)).toBeNull();
    }
  });
});
