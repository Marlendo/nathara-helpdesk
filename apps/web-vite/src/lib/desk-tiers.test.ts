import { describe, expect, it } from "vitest";
import {
  deskTierDrafts,
  deskTiersForApp,
  planDeskAppTiers,
  rupiahToCents,
  type DeskTierDraft,
  type DeskTierExisting,
} from "./desk-tiers";

const draft = (patch: Partial<DeskTierDraft>): DeskTierDraft => ({
  name: "Standar",
  cost: "0",
  privileged: false,
  externalGroup: "",
  ...patch,
});

const existing: DeskTierExisting[] = [
  { id: "t1", name: "Standar", monthlyCostCents: 0, privileged: false, externalGroup: null, position: 0 },
];

describe("deskTiersForApp — tier tersimpan per layanan dari payload loader", () => {
  it("memfilter appId/app_id, mendukung monthlyCostCents/monthly_cost_cents, urut position", () => {
    const payload = [
      { id: "t2", app_id: "app-1", name: "Premium", monthly_cost_cents: 150050, privileged: true, external_group: "grp-premium", position: 1 },
      { id: "t1", appId: "app-1", name: "Standar", monthlyCostCents: 0, privileged: false, externalGroup: null, position: 0 },
      { id: "t9", app_id: "app-lain", name: "Lain", monthly_cost_cents: 100, privileged: false, external_group: null, position: 0 },
    ];
    expect(deskTiersForApp(payload, "app-1").map((t) => t.id)).toEqual(["t1", "t2"]);
    expect(deskTiersForApp(payload, "app-1")[1]).toMatchObject({
      monthlyCostCents: 150050,
      privileged: true,
      externalGroup: "grp-premium",
    });
  });

  it("payload kosong / appId kosong → kosong (layanan tanpa tier, mis. Wifi)", () => {
    expect(deskTiersForApp(undefined, "app-1")).toEqual([]);
    expect(deskTiersForApp([], "")).toEqual([]);
    expect(deskTiersForApp({ bukan: "array" }, "app-1")).toEqual([]);
  });
});

describe("deskTierDrafts — draft awal editor", () => {
  it("tanpa tier tersimpan → satu baris Standar agar admin tinggal simpan", () => {
    expect(deskTierDrafts([])).toEqual([
      { name: "Standar", cost: "0", privileged: false, externalGroup: "" },
    ]);
  });

  it("tier tersimpan → draft mempertahankan id + rupiah polos dari cents", () => {
    expect(
      deskTierDrafts([
        { id: "t1", name: "Standar", monthlyCostCents: 150050, privileged: true, externalGroup: "g", position: 0 },
      ]),
    ).toEqual([{ id: "t1", name: "Standar", cost: "1500.5", privileged: true, externalGroup: "g" }]);
  });
});

describe("rupiahToCents — rupiah admin → cents BE", () => {
  it("format polos, ribuan titik, desimal koma, dan prefix Rp", () => {
    expect(rupiahToCents("")).toBe(0);
    expect(rupiahToCents("15000")).toBe(1_500_000);
    expect(rupiahToCents("15.000")).toBe(1_500_000);
    expect(rupiahToCents("15000,50")).toBe(1_500_050);
    expect(rupiahToCents("15.000,50")).toBe(1_500_050);
    expect(rupiahToCents("Rp 25.000")).toBe(2_500_000);
    expect(rupiahToCents("0")).toBe(0);
  });

  it("negatif / teks bebas → null (ditolak planner, bukan diam-diam 0)", () => {
    expect(rupiahToCents("-1000")).toBeNull();
    expect(rupiahToCents("gratis")).toBeNull();
    expect(rupiahToCents("1.2.3")).toBeNull();
  });
});

describe("planDeskAppTiers — validasi planner tier", () => {
  it("Tampil + 0 tier → ditolak (layanan belum bisa diminta harus dicegah di sini)", () => {
    const plan = planDeskAppTiers({ visible: true, existing: [], drafts: [] });
    expect(plan.ok).toBe(false);
    expect(plan.summary).toMatch(/minimal memiliki 1 tingkat akses/);
  });

  it("Tersembunyi + belum pernah punya tier + draft kosong → ok, tanpa panggilan setTiers", () => {
    const plan = planDeskAppTiers({ visible: false, existing: [], drafts: [] });
    expect(plan).toMatchObject({ ok: true, tiers: [], tiersChanged: false });
  });

  it("menghapus semua tier yang sudah ada → ditolak walau tersembunyi (kontrak BE setTiers)", () => {
    const plan = planDeskAppTiers({ visible: false, existing, drafts: [] });
    expect(plan.ok).toBe(false);
    expect(plan.summary).toMatch(/minimal memiliki 1 tingkat akses/);
  });

  it("nama kosong / duplikat (case-insensitive) / biaya negatif → error per baris", () => {
    const kosong = planDeskAppTiers({ visible: true, existing: [], drafts: [draft({ name: "  " })] });
    expect(kosong.ok).toBe(false);
    expect(kosong.rowErrors[0]).toMatch(/wajib diisi/);

    const duplikat = planDeskAppTiers({
      visible: true,
      existing: [],
      drafts: [draft({ name: "Standar" }), draft({ name: "standar" })],
    });
    expect(duplikat.ok).toBe(false);
    expect(duplikat.rowErrors[1]).toMatch(/duplikat/);

    const biaya = planDeskAppTiers({ visible: true, existing: [], drafts: [draft({ cost: "-5" })] });
    expect(biaya.ok).toBe(false);
    expect(biaya.rowErrors[0]).toMatch(/minimal 0/);
  });

  it("valid: trim nama, biaya kosong→0, grup kosong→null, urutan array = position BE", () => {
    const plan = planDeskAppTiers({
      visible: true,
      existing: [],
      drafts: [
        draft({ name: " Standar ", cost: "", externalGroup: "  " }),
        draft({ name: "Premium", cost: "25.000", privileged: true, externalGroup: "grp-premium" }),
      ],
    });
    expect(plan.ok).toBe(true);
    expect(plan.tiersChanged).toBe(true);
    expect(plan.tiers).toEqual([
      { name: "Standar", monthlyCostCents: 0, privileged: false, externalGroup: null },
      { name: "Premium", monthlyCostCents: 2_500_000, privileged: true, externalGroup: "grp-premium" },
    ]);
  });

  it("payload sama persis dengan tersimpan → tiersChanged false (tanpa audit baru)", () => {
    const plan = planDeskAppTiers({ visible: true, existing, drafts: deskTierDrafts(existing) });
    expect(plan.ok).toBe(true);
    expect(plan.tiersChanged).toBe(false);
  });

  it("ubah nama/biaya/privileged/grup/urutan saja → tiersChanged true dan id tier lama dipertahankan", () => {
    const plan = planDeskAppTiers({
      visible: true,
      existing,
      drafts: [draft({ id: "t1", name: "Standar Baru", cost: "1000", privileged: true, externalGroup: "g1" })],
    });
    expect(plan.tiersChanged).toBe(true);
    expect(plan.tiers[0]).toEqual({
      id: "t1",
      name: "Standar Baru",
      monthlyCostCents: 100_000,
      privileged: true,
      externalGroup: "g1",
    });
  });
});
