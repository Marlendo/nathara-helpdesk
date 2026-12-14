import { describe, expect, it } from "vitest";
import {
  deskRequestCount,
  deskStatusBadge,
  deskStripText,
  deskVisibleApps,
} from "./desk-list";
import { DESK_ROW_FORMS } from "../pages/forms";

const apps = [
  { id: "b", name: "B", category: "SaaS", slug: "b-2", visible: true },
  { id: "a", name: "A", category: "Perangkat", slug: "a", visible: false },
  { id: "z", name: "Z", category: "Arsip", slug: "z", visible: true, deletedAt: "2026-01-01T00:00:00.000Z" },
  { id: "y", name: "Y", category: "Arsip", slug: "y", visible: true, deleted_at: null },
];
const requests = [
  { id: "r1", appId: "a" },
  { id: "r2", app_id: "a" },
  { id: "r3", appId: "b" },
  { id: "r4", app_id: "missing" },
];

describe("deskStripText — strip 1 baris, bukan section", () => {
  it("memakai nav apa adanya + Reviu bila ada", () => {
    expect(
      deskStripText({ openRequests: 0, apps: 1, hardware: 0, newShadow: 0, reviewPct: 42 }),
    ).toBe("Permintaan terbuka 0 · Layanan 1 · Perangkat keras 0 · Shadow baru 0 · Reviu 42%");
  });

  it("tanpa reviu → NOL segmen Reviu; payload kosong → semua nol", () => {
    expect(deskStripText({ openRequests: 2, apps: 3, hardware: 4, newShadow: 5 })).toBe(
      "Permintaan terbuka 2 · Layanan 3 · Perangkat keras 4 · Shadow baru 5",
    );
    expect(deskStripText(undefined)).toBe(
      "Permintaan terbuka 0 · Layanan 0 · Perangkat keras 0 · Shadow baru 0",
    );
  });
});

describe("deskVisibleApps — daftar = deskApps belum arsip, urut nama", () => {
  it("membuang arsip (deletedAt/deleted_at) dan mengurutkan name ASC", () => {
    expect(deskVisibleApps(apps).map((a) => a.id)).toEqual(["a", "b", "y"]);
  });

  it("payload bukan array → kosong", () => {
    expect(deskVisibleApps({ deskApps: apps })).toEqual([]);
    expect(deskVisibleApps(null)).toEqual([]);
  });
});

describe("deskRequestCount — hitung FE dari tables.accessRequests", () => {
  it("menghitung appId (camel) dan app_id (snake)", () => {
    expect(deskRequestCount(requests, apps[1]!)).toBe(2);
    expect(deskRequestCount(requests, apps[0]!)).toBe(1);
  });

  it("layanan tanpa request / id kosong → 0", () => {
    expect(deskRequestCount(requests, { id: "none", name: "N" })).toBe(0);
    expect(deskRequestCount(requests, { name: "N" })).toBe(0);
    expect(deskRequestCount(undefined, apps[0]!)).toBe(0);
  });
});

describe("deskStatusBadge — badge jujur", () => {
  it("true/\"true\" → Tampil, false/\"false\"/null → Tersembunyi", () => {
    expect(deskStatusBadge(true)).toBe("Tampil");
    expect(deskStatusBadge("true")).toBe("Tampil");
    for (const v of [false, "false", null, undefined, 1]) {
      expect(deskStatusBadge(v)).toBe("Tersembunyi");
    }
  });
});

describe("DESK_ROW_FORMS — 3 aksi menarget deskApps", () => {
  it("Edit + Visibilitas reuse updateAppAction, Arsip = archiveAppAction", () => {
    expect(DESK_ROW_FORMS).toHaveLength(3);
    expect(DESK_ROW_FORMS.map((f) => `${f.domain}/${f.name}`)).toEqual([
      "desk-apps/updateAppAction",
      "desk-apps/updateAppAction",
      "desk-apps/archiveAppAction",
    ]);
    for (const f of DESK_ROW_FORMS) {
      expect(f.table).toBe("deskApps");
      expect(f.fields.some((field) => field.bind === "deskApps.id" && field.type === "hidden")).toBe(true);
      expect(f.permissionMessage).toBeTruthy();
    }
    expect(DESK_ROW_FORMS.filter((f) => f.confirm)).toHaveLength(1);
    expect(DESK_ROW_FORMS.filter((f) => f.idPatchArgs)).toHaveLength(2);
  });
});
