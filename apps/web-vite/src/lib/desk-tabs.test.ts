import { describe, expect, it } from "vitest";
import { DESK_TABS, deskActiveTab } from "./desk-tabs";

/** Jumlah tab yang diberi `aria-current` — harus selalu 0 atau 1. */
function activeCount(pathname: string): number {
  const active = deskActiveTab(pathname);
  return DESK_TABS.filter((tab) => tab.to === active).length;
}

describe("deskActiveTab — satu tab aktif", () => {
  it("SA-0026: hanya dua tab (Katalog + Akses Saya)", () => {
    expect(DESK_TABS).toEqual([
      { to: "/user/desk", label: "Katalog" },
      { to: "/user/desk/mine", label: "Akses Saya" },
    ]);
  });

  it("memetakan rute yang tersisa ke tab yang tepat", () => {
    expect(deskActiveTab("/user/desk")).toBe("/user/desk");
    expect(deskActiveTab("/user/desk/mine")).toBe("/user/desk/mine");
  });

  it("SA-0026: /user/desk/approvals & /history tidak mengaktifkan tab apa pun (route lama di-redirect)", () => {
    expect(deskActiveTab("/user/desk/approvals")).toBeNull();
    expect(deskActiveTab("/user/desk/history")).toBeNull();
    expect(activeCount("/user/desk/approvals")).toBe(0);
    expect(activeCount("/user/desk/history")).toBe(0);
  });

  it("tidak pernah dua tab aktif pada path mana pun", () => {
    const paths = [
      "/user/desk",
      "/user/desk/",
      "/user/desk/mine",
      "/user/desk/mine/detail",
      "/user/desk/approvals",
      "/user/desk/approvals/x",
      "/user/desk/history",
      "/user/desk/history/x",
      "/user/desk/approvals?tab=x#y",
      "/user/desk/unknown",
      "/user",
    ];
    for (const path of paths) expect(activeCount(path)).toBeLessThanOrEqual(1);
  });

  it("trailing slash, query dan hash tidak menggandakan aktif", () => {
    expect(deskActiveTab("/user/desk/mine/")).toBe("/user/desk/mine");
    expect(deskActiveTab("/user/desk/mine?x=1#y")).toBe("/user/desk/mine");
    expect(deskActiveTab("/user/desk/")).toBe("/user/desk");
  });

  it("form minta akses (SA-0023) menghitung tab Katalog, bukan tab lain", () => {
    expect(deskActiveTab("/user/desk/request")).toBe("/user/desk");
    expect(deskActiveTab("/user/desk/request/app-123")).toBe("/user/desk");
    expect(activeCount("/user/desk/request/app-123")).toBe(1);
  });

  it("path di luar desk tidak mengaktifkan tab apa pun", () => {
    expect(deskActiveTab("/user")).toBeNull();
    expect(deskActiveTab("/user/help/requests")).toBeNull();
    expect(deskActiveTab("/user/deskother")).toBeNull();
  });
});
