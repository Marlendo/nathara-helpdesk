/**
 * Regresi `/user/desk/request/<appId>` — "Akun Anda belum terdaftar di
 * direktori karyawan." padahal user portal valid (sesi P1, email asli,
 * `app.contacts` ADA, `app.people` TIDAK ada).
 *
 * Akar: provision P1 hanya menulis `app.users` (+ `app.contacts` implisit),
 * sedangkan preview/submit access request mensyaratkan baris `app.people`.
 * Fix: planner murni ini memutuskan pemetaan identitas sesi → `people`
 * (pakai yang ada / buat sekali / unmappable). Tes ini NOL DB/JWKS/secret —
 * store di memori meniru unique index tenant+contact/email/external.
 */
import { describe, expect, it } from "vitest";
import {
  planPortalPerson,
  type ExistingPortalPerson,
  type PortalPersonIdentity,
} from "./portal-person";
import {
  appVisibleWithTier,
  catalogueView,
  type CatalogueAppRow,
  type CatalogueTierRow,
} from "./catalogue-view";

const TENANT = "11111111-1111-1111-1111-111111111111";
const CONTACT = "22222222-2222-2222-2222-222222222222";
const OTHER_CONTACT = "33333333-3333-3333-3333-333333333333";
const USER = "44444444-4444-4444-4444-444444444444";
const PERSON = "55555555-5555-5555-5555-555555555555";

const identity = (over: Partial<PortalPersonIdentity> = {}): PortalPersonIdentity => ({
  tenantId: TENANT,
  contactId: CONTACT,
  email: "  Warga.Portal@Contoh.AC.ID ",
  contactName: "  Warga Portal ",
  sub: "sub-portal-1",
  userId: USER,
  ...over,
});

const existing = (over: Partial<ExistingPortalPerson> = {}): ExistingPortalPerson => ({
  id: PERSON,
  contactId: CONTACT,
  email: "warga.portal@contoh.ac.id",
  externalId: "sub-portal-1",
  ...over,
});

describe("planPortalPerson — user portal tanpa people", () => {
  it("membuat baris people dari identitas sesi (email ternormalisasi)", () => {
    const plan = planPortalPerson(identity(), {});
    expect(plan).toEqual({
      action: "create",
      values: {
        tenantId: TENANT,
        contactId: CONTACT,
        userId: USER,
        email: "warga.portal@contoh.ac.id",
        name: "Warga Portal",
        title: null,
        department: null,
        managerId: null,
        externalId: "sub-portal-1",
        status: "active",
        source: "manual",
      },
    });
  });

  it("nama jatuh ke klaim lalu ke bagian lokal email; userId non-uuid dibuang", () => {
    const fromClaim = planPortalPerson(identity({ contactName: null, name: " Nama Klaim " }), {});
    expect(fromClaim.action).toBe("create");
    if (fromClaim.action === "create") expect(fromClaim.values.name).toBe("Nama Klaim");

    const fromEmail = planPortalPerson(
      identity({ contactName: " ", name: null, userId: "bukan-uuid", sub: " " }),
      {},
    );
    expect(fromEmail.action).toBe("create");
    if (fromEmail.action === "create") {
      expect(fromEmail.values.name).toBe("warga.portal");
      expect(fromEmail.values.userId).toBeNull();
      expect(fromEmail.values.externalId).toBeNull();
    }
  });

  it("memakai people yang sudah terpasang ke contact sesi (jalur lama utuh)", () => {
    expect(planPortalPerson(identity(), { byContact: existing() })).toEqual({
      action: "use",
      personId: PERSON,
    });
    // Email beda case di baris lama tidak masalah: pairing contact yang utama.
    expect(
      planPortalPerson(identity(), {
        byContact: existing({ email: "Warga.Portal@CONTOH.AC.ID" }),
      }),
    ).toEqual({ action: "use", personId: PERSON });
  });

  it("memakai people dengan email sama bila contact-nya contact sesi", () => {
    expect(planPortalPerson(identity(), { byEmail: existing() })).toEqual({
      action: "use",
      personId: PERSON,
    });
  });
});

describe("planPortalPerson — identitas yang benar-benar tidak bisa dipetakan", () => {
  it("email/sub terikat contact lain → unmappable (bukan menebak gabung)", () => {
    expect(
      planPortalPerson(identity(), { byEmail: existing({ contactId: OTHER_CONTACT }) }),
    ).toEqual({ action: "unmappable", reason: "identity_conflict" });
    expect(
      planPortalPerson(identity(), { byExternalId: existing({ contactId: OTHER_CONTACT }) }),
    ).toEqual({ action: "unmappable", reason: "identity_conflict" });
  });

  it("tanpa tenant/contact atau email tidak valid → unmappable", () => {
    expect(planPortalPerson(identity({ contactId: "" }), {})).toEqual({
      action: "unmappable",
      reason: "missing_identity",
    });
    expect(planPortalPerson(identity({ tenantId: "" }), {})).toEqual({
      action: "unmappable",
      reason: "missing_identity",
    });
    expect(planPortalPerson(identity({ email: "bukan-email" }), {})).toEqual({
      action: "unmappable",
      reason: "missing_identity",
    });
    expect(planPortalPerson(identity({ email: "" }), {})).toEqual({
      action: "unmappable",
      reason: "missing_identity",
    });
  });
});

/** Store memori yang meniru pencarian per unique index + insert planner. */
function fakeStore() {
  const rows: Array<ExistingPortalPerson & { userId: string | null }> = [];
  let seq = 0;
  const find = (idn: PortalPersonIdentity) => ({
    byContact: rows.find((r) => r.contactId === idn.contactId.trim()) ?? null,
    byEmail:
      rows.find((r) => r.email.toLowerCase() === idn.email.trim().toLowerCase()) ?? null,
    byExternalId: idn.sub?.trim()
      ? (rows.find((r) => r.externalId === idn.sub!.trim()) ?? null)
      : null,
  });
  const resolve = (idn: PortalPersonIdentity) => {
    const plan = planPortalPerson(idn, find(idn));
    if (plan.action === "create") {
      const row = {
        id: `person-${++seq}`,
        contactId: plan.values.contactId,
        email: plan.values.email,
        externalId: plan.values.externalId,
        userId: plan.values.userId,
      };
      rows.push(row);
      return row.id;
    }
    return plan.action === "use" ? plan.personId : null;
  };
  return { rows, resolve };
}

const wifi = (over: Partial<CatalogueAppRow> = {}): CatalogueAppRow => ({
  id: "app-wifi",
  name: "Wifi",
  category: "IT",
  description: "",
  iconKey: null,
  logoAttachmentId: null,
  color: null,
  ownerPersonId: null,
  approvalLevels: 1,
  visible: true,
  deletedAt: null,
  ...over,
});
const TIERS: CatalogueTierRow[] = [
  { id: "tier-1", appId: "app-wifi", name: "Standar", monthlyCostCents: 0, privileged: false },
  { id: "tier-hidden", appId: "app-hidden", name: "Standar", monthlyCostCents: 0, privileged: false },
];
const CTX = {
  managerId: null,
  department: null,
  memberOf: new Set<string>(),
  autoRules: [],
  held: new Set<string>(),
  pending: new Set<string>(),
  ownerNames: new Map<string, string>(),
};

describe("alur preview/submit — portal tanpa people", () => {
  it("preview lalu submit memakai person hasil pemetaan yang sama (idempoten)", () => {
    const store = fakeStore();
    // Preview pertama: belum ada people → planner CREATES, personId kini ada
    // sehingga `previewCircuit(personId, …)` punya baris untuk dimuat.
    const previewPersonId = store.resolve(identity());
    expect(previewPersonId).toBe("person-1");
    expect(store.rows).toHaveLength(1);
    expect(store.rows[0]).toMatchObject({
      contactId: CONTACT,
      email: "warga.portal@contoh.ac.id",
      externalId: "sub-portal-1",
      userId: USER,
    });

    // App visible + tier dikenal → gerbang preview/submit (helper yang sama
    // dipakai kedua action) membuka jalan menuju previewCircuit/submit.
    const catalogue = catalogueView([wifi()], TIERS, CTX);
    expect(appVisibleWithTier(catalogue, "app-wifi", "tier-1")).toBe(true);

    // Submit: resolve ulang menemukan baris yang sama — tidak ada duplikat.
    const submitPersonId = store.resolve(identity());
    expect(submitPersonId).toBe(previewPersonId);
    expect(store.rows).toHaveLength(1);
  });

  it("aplikasi hidden tetap ditolak preview & submit walau person terpetakan", () => {
    const store = fakeStore();
    expect(store.resolve(identity())).not.toBeNull();
    const catalogue = catalogueView(
      [wifi(), wifi({ id: "app-hidden", name: "Hidden", visible: false })],
      TIERS,
      CTX,
    );
    expect(catalogue.map((c) => c.id)).toEqual(["app-wifi"]);
    expect(appVisibleWithTier(catalogue, "app-hidden", "tier-hidden")).toBe(false);
    expect(appVisibleWithTier(catalogue, "app-wifi", "tier-hidden")).toBe(false);
    expect(appVisibleWithTier(catalogue, "app-wifi", "tier-tidak-ada")).toBe(false);
    // SA-0025: tanpa tier pun app hidden tetap ditolak; app visible lolos.
    expect(appVisibleWithTier(catalogue, "app-hidden", null)).toBe(false);
    expect(appVisibleWithTier(catalogue, "app-wifi", null)).toBe(true);
  });

  it("identitas tak terpetakan tidak pernah menghasilkan personId (anon/gagal)", () => {
    const store = fakeStore();
    expect(store.resolve(identity({ email: "" }))).toBeNull();
    expect(
      store.resolve(identity({ contactId: OTHER_CONTACT, email: "warga.portal@contoh.ac.id" })),
    ).toBe("person-1"); // contact lain + email yang sama → row baru terikat contact itu
    // Kini email terikat ke OTHER_CONTACT; contact sesi asli bentrok → null.
    expect(store.resolve(identity())).toBeNull();
    expect(store.rows).toHaveLength(1);
  });
});
