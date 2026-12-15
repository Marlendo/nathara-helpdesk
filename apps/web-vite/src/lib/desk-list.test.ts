import { describe, expect, it } from "vitest";
import {
  deskArchivedApps,
  deskRequestCount,
  deskStatusBadge,
  deskStripText,
  deskVisibleApps,
} from "./desk-list";
import { DESK_PEOPLE_FORMS, DESK_ROW_FORMS } from "../pages/forms";

const apps = [
  { id: "b", name: "B", category: "SaaS", slug: "b-2", visible: true },
  { id: "a", name: "A", category: "Perangkat", slug: "a", visible: false },
  { id: "z", name: "Z", category: "Arsip", slug: "z", visible: true, deletedAt: "2026-01-01T00:00:00.000Z" },
  { id: "y", name: "Y", category: "Arsip", slug: "y", visible: true, deleted_at: null },
  { id: "x", name: "X", category: "Arsip", slug: "x", visible: false, deleted_at: "2026-02-01T00:00:00.000Z" },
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

describe("deskArchivedApps — komplemen deskVisibleApps, urut nama", () => {
  it("hanya arsip (deletedAt/deleted_at) dan urut name ASC", () => {
    expect(deskArchivedApps(apps).map((a) => a.id)).toEqual(["x", "z"]);
    // Komplemen: gabungannya = semua baris, tanpa irisan.
    const visibleIds = deskVisibleApps(apps).map((a) => a.id);
    const archivedIds = deskArchivedApps(apps).map((a) => a.id);
    expect([...visibleIds, ...archivedIds].sort()).toEqual(apps.map((a) => a.id).sort());
    expect(visibleIds.filter((id) => archivedIds.includes(id))).toEqual([]);
  });

  it("payload bukan array → kosong", () => {
    expect(deskArchivedApps({ deskApps: apps })).toEqual([]);
    expect(deskArchivedApps(null)).toEqual([]);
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

describe("DESK_ROW_FORMS — 3 aksi menarget deskApps (0020)", () => {
  it("Ubah-gabungan, Arsip, Pulihkan — urutan sesuai kontrak", () => {
    expect(DESK_ROW_FORMS).toHaveLength(3);
    expect(DESK_ROW_FORMS.map((f) => `${f.domain}/${f.name}`)).toEqual([
      "desk-apps/updateAppAction",
      "desk-apps/archiveAppAction",
      "desk-apps/unarchiveAppAction",
    ]);
    expect(DESK_ROW_FORMS.map((f) => f.rowLabel)).toEqual(["Ubah", "Arsip", "Pulihkan"]);
    for (const f of DESK_ROW_FORMS) {
      expect(f.table).toBe("deskApps");
      expect(f.fields.some((field) => field.bind === "deskApps.id" && field.type === "hidden")).toBe(true);
      expect(f.permissionMessage).toBeTruthy();
    }
  });

  it("Ubah = 1 modal Nama + Kategori + Status boolean TANPA tiers (SA-0025, NOL form Visibilitas)", () => {
    const edit = DESK_ROW_FORMS[0]!;
    expect(edit.fields.map((field) => field.name)).toEqual(["appId", "name", "category", "visible"]);
    expect(edit.fields.find((f) => f.name === "name")?.required).toBe(true);
    expect(edit.fields.find((f) => f.name === "category")?.required).toBe(true);
    const status = edit.fields.find((f) => f.name === "visible");
    expect(status?.type).toBe("select");
    expect(status?.options).toEqual(["Tampil", "Tersembunyi"]);
    expect(status?.values).toEqual(["true", "false"]);
    expect(status?.boolean).toBe(true);
    // SA-0025: editor tier dihapus — tidak ada field `tiers` dan tidak ada
    // panggilan action tiers dari ActionForm untuk modal ini.
    expect(edit.fields.some((f) => f.name === "tiers")).toBe(false);
    expect(edit.domain).toBe("desk-apps");
    expect(edit.idPatchArgs).toBe(true);
    expect(edit.confirm).toBeFalsy();
    expect(DESK_ROW_FORMS.some((f) => f.rowLabel === "Visibilitas")).toBe(false);
  });

  it("Berikan akses (SA-0025) = personId + appId + durasi + keterangan, TANPA tierId", () => {
    const grant = DESK_PEOPLE_FORMS.find((f) => f.name === "directGrantAction");
    expect(grant).toBeTruthy();
    expect(grant!.domain).toBe("desk-people");
    expect(grant!.jsonArgs).toBe(true);
    expect(grant!.fields.map((field) => field.name)).toEqual(["personId", "appId", "durationDays", "deliveryNote"]);
    expect(grant!.fields.some((field) => field.name === "tierId")).toBe(false);
    const note = grant!.fields.find((f) => f.name === "deliveryNote");
    expect(note?.label).toBe("Keterangan akses");
    expect(note?.type).toBe("textarea");
    expect(note?.required).toBeFalsy();
  });

  it("Arsip = satu-satunya confirm:true; Pulihkan aman + copy restorasi", () => {
    const confirmed = DESK_ROW_FORMS.filter((f) => f.confirm);
    expect(confirmed).toHaveLength(1);
    expect(confirmed[0]!.name).toBe("archiveAppAction");
    const restore = DESK_ROW_FORMS[2]!;
    expect(restore.name).toBe("unarchiveAppAction");
    expect(restore.confirm).toBeFalsy();
    expect(restore.successMessage).toBe("Layanan dipulihkan.");
    expect(DESK_ROW_FORMS.filter((f) => f.idPatchArgs)).toHaveLength(1);
  });
});
