import { describe, expect, it } from "vitest";
import { DESK_TABS, deskActiveTab } from "./desk-tabs";

/** Jumlah tab yang diberi `aria-current` — harus selalu 0 atau 1. */
function activeCount(pathname: string): number {
  const active = deskActiveTab(pathname);
  return DESK_TABS.filter((tab) => tab.to === active).length;
}

describe("deskActiveTab — satu tab aktif", () => {
  it("memetakan keempat rute ke tab yang tepat", () => {
    expect(deskActiveTab("/user/desk")).toBe("/user/desk");
    expect(deskActiveTab("/user/desk/mine")).toBe("/user/desk/mine");
    expect(deskActiveTab("/user/desk/approvals")).toBe("/user/desk/approvals");
    expect(deskActiveTab("/user/desk/history")).toBe("/user/desk/history");
  });

  it("/user/desk/approvals = Persetujuan SAJA, bukan Katalog", () => {
    expect(deskActiveTab("/user/desk/approvals")).toBe("/user/desk/approvals");
    expect(activeCount("/user/desk/approvals")).toBe(1);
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
    expect(deskActiveTab("/user/desk/approvals/")).toBe("/user/desk/approvals");
    expect(deskActiveTab("/user/desk/approvals?x=1#y")).toBe("/user/desk/approvals");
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
