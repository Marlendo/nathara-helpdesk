/**
 * Regresi katalog portal `/user/desk` (defect: layanan Wifi TAMPIL di
 * `/app/desk`, tetapi katalog portal "Belum ada aplikasi yang tersedia.").
 *
 * Root cause: `portalCatalogue` dulu return [] bila viewer SSO tidak punya
 * baris `app.people`; provision P1 hanya menulis `app.users`. Tes MURNI ini
 * tidak memakai DB/JWKS/secret — hanya memetakan baris ke kartu katalog.
 */
import { describe, expect, it } from "vitest";
import {
  appVisibleWithTier,
  catalogueView,
  visibleCatalogueApps,
  type CatalogueAppRow,
  type CatalogueTierRow,
  type CatalogueViewContext,
} from "./catalogue-view";

const app = (over: Partial<CatalogueAppRow> = {}): CatalogueAppRow => ({
  id: "app-wifi",
  name: "Wifi",
  category: "IT",
  description: "Akses wifi kampus",
  iconKey: "wifi",
  logoAttachmentId: null,
  color: "#123456",
  ownerPersonId: null,
  approvalLevels: 1,
  visible: true,
  deletedAt: null,
  ...over,
});

const context = (over: Partial<CatalogueViewContext> = {}): CatalogueViewContext => ({
  managerId: null,
  department: null,
  memberOf: new Set(),
  autoRules: [],
  held: new Set(),
  pending: new Set(),
  ownerNames: new Map(),
  ...over,
});

const TIERS: CatalogueTierRow[] = [
  { id: "tier-1", appId: "app-wifi", name: "Standar", monthlyCostCents: 0, privileged: false },
];

describe("katalog portal — layanan Tampil", () => {
  it("menampilkan aplikasi visible & tidak terarsip", () => {
    const cards = catalogueView([app()], TIERS, context());
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ id: "app-wifi", name: "Wifi", levels: 1, held: false });
    expect(cards[0].tiers).toEqual([
      { id: "tier-1", name: "Standar", monthlyCostCents: 0, privileged: false },
    ]);
  });

  it("TIDAK menampilkan aplikasi tersembunyi (visible = false)", () => {
    const cards = catalogueView([app({ visible: false })], TIERS, context());
    expect(cards).toEqual([]);
  });

  it("TIDAK menampilkan aplikasi yang diarsipkan (deleted_at IS NOT NULL)", () => {
    const cards = catalogueView([app({ deletedAt: new Date("2026-01-01T00:00:00Z") })], TIERS, context());
    expect(cards).toEqual([]);
  });

  it("hanya yang visible lolos filter, hidden/arsip tetap tertinggal", () => {
    const rows = [
      app(),
      app({ id: "app-hidden", name: "Hidden", visible: false }),
      app({ id: "app-old", name: "Old", deletedAt: new Date() }),
    ];
    expect(visibleCatalogueApps(rows).map((r) => r.id)).toEqual(["app-wifi"]);
    expect(catalogueView(rows, TIERS, context()).map((c) => c.id)).toEqual(["app-wifi"]);
  });

  it("viewer SSO tanpa app.people tetap melihat katalog visible", () => {
    // personId = "" → manager/department/group/grant kosong, katalog TETAP ada.
    const cards = catalogueView([app(), app({ id: "app-vpn", name: "VPN" })], [], context());
    expect(cards.map((c) => c.id)).toEqual(["app-wifi", "app-vpn"]);
    expect(cards.every((c) => c.held === false && c.pending === false)).toBe(true);
  });

  it("auto rule 'everyone' menurunkan level menjadi 0 tanpa people", () => {
    const cards = catalogueView(
      [app()],
      [],
      context({ autoRules: [{ appId: "app-wifi", groupId: "grp-everyone", kind: "everyone" }] }),
    );
    expect(cards[0].levels).toBe(0);
  });

  it("rule department tidak aktif tanpa department (viewer belum terpetakan)", () => {
    const cards = catalogueView(
      [app()],
      [],
      context({ autoRules: [{ appId: "app-wifi", groupId: "grp-it", kind: "department:IT" }] }),
    );
    expect(cards[0].levels).toBe(1);
  });
});

describe("appVisibleWithTier — SA-0025 tanpa tier", () => {
  it("app visible 0 tier + tierId null → boleh diminta", () => {
    const cards = catalogueView([app()], [], context());
    expect(cards).toHaveLength(1);
    expect(cards[0].tiers).toEqual([]);
    expect(appVisibleWithTier(cards, "app-wifi", null)).toBe(true);
  });

  it("app visible bertier + tierId null → boleh (alur baru tanpa tier)", () => {
    const cards = catalogueView([app()], TIERS, context());
    expect(appVisibleWithTier(cards, "app-wifi", null)).toBe(true);
  });

  it("backward-compat: tier dikenal tetap boleh, tier asing tetap ditolak", () => {
    const cards = catalogueView([app()], TIERS, context());
    expect(appVisibleWithTier(cards, "app-wifi", "tier-1")).toBe(true);
    expect(appVisibleWithTier(cards, "app-wifi", "tier-asing")).toBe(false);
  });

  it("app hidden/arsip tetap ditolak walau tierId null (lookup dari katalog visible)", () => {
    const cards = catalogueView(
      [app(), app({ id: "app-hidden", name: "Hidden", visible: false }), app({ id: "app-old", name: "Old", deletedAt: new Date() })],
      TIERS,
      context(),
    );
    expect(cards.map((c) => c.id)).toEqual(["app-wifi"]);
    expect(appVisibleWithTier(cards, "app-hidden", null)).toBe(false);
    expect(appVisibleWithTier(cards, "app-old", null)).toBe(false);
    expect(appVisibleWithTier(cards, "app-tidak-ada", null)).toBe(false);
  });
});
