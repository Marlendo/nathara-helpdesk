/**
 * Regresi D1 (0027): grant untuk request yang masih "Diproses admin HelpDesk"
 * TIDAK boleh tampil sebagai "Akses aktif" di `/user/desk/mine`, walau grant
 * sudah dibuat saat submit (`approval_levels = 0`).
 *
 * Tes MURNI — tanpa DB/JWKS/secret: hanya memetakan (grant.requestId, state
 * request) → tampil/tidak. Grant langsung admin (tanpa request) tetap aktif;
 * grant terikat request hanya tampil bila state-nya persis `active`.
 */
import { describe, expect, it } from "vitest";
import { filterShownActiveGrants, isShownAsActiveGrant } from "./my-access-grants";

const states = (entries: Array<[string, string]>) => new Map(entries);

const grantWifi = { id: "grant-wifi", requestId: "req-wifi" };
const grantDirect = { id: "grant-direct", requestId: null };

describe("Akses aktif — grant terikat request", () => {
  it("request masih provisioning (diproses admin) → TIDAK tampil aktif", () => {
    expect(isShownAsActiveGrant(grantWifi, states([["req-wifi", "provisioning"]]))).toBe(false);
  });

  it("request awaiting_* → TIDAK tampil aktif", () => {
    for (const state of ["awaiting_manager", "awaiting_owner", "awaiting_extra"]) {
      expect(isShownAsActiveGrant(grantWifi, states([["req-wifi", state]]))).toBe(false);
    }
  });

  it("provisioning_failed / refused / cancelled → TIDAK tampil aktif", () => {
    for (const state of ["provisioning_failed", "refused", "cancelled"]) {
      expect(isShownAsActiveGrant(grantWifi, states([["req-wifi", state]]))).toBe(false);
    }
  });

  it("request active (provisioning selesai) → tampil aktif", () => {
    expect(isShownAsActiveGrant(grantWifi, states([["req-wifi", "active"]]))).toBe(true);
  });

  it("request terikat tidak ditemukan → TIDAK tampil (fail-closed tampilan)", () => {
    expect(isShownAsActiveGrant(grantWifi, states([]))).toBe(false);
    expect(isShownAsActiveGrant(grantWifi, states([["req-lain", "active"]]))).toBe(false);
  });
});

describe("Akses aktif — direct grant admin (tanpa request)", () => {
  it("selalu tampil aktif, apa pun isi peta state", () => {
    expect(isShownAsActiveGrant(grantDirect, states([]))).toBe(true);
    expect(isShownAsActiveGrant(grantDirect, states([["req-wifi", "provisioning"]]))).toBe(true);
  });
});

describe("filterShownActiveGrants — campuran", () => {
  it("hanya direct grant + grant ber-request active yang lolos, urutan tetap", () => {
    const rows = [
      { id: "g-provisioning", requestId: "r1" },
      { id: "g-active", requestId: "r2" },
      { id: "g-direct", requestId: null },
      { id: "g-refused", requestId: "r3" },
    ];
    const visible = filterShownActiveGrants(
      rows,
      states([
        ["r1", "provisioning"],
        ["r2", "active"],
        ["r3", "refused"],
      ]),
    );
    expect(visible.map((g) => g.id)).toEqual(["g-active", "g-direct"]);
  });

  it("daftar kosong → kosong", () => {
    expect(filterShownActiveGrants([], states([["r1", "active"]]))).toEqual([]);
  });
});
