/**
 * Regresi loader `/app/contacts` + `/app/organizations` (defect: "Data gagal
 * dimuat", 16x `resource-error contacts|organizations Error` di log BE).
 *
 * Root cause: SPECIAL memanggil `getContact(tenantId, rows[0]?.id ?? "")`.
 * Saat tenant belum punya baris, `""` dikirim ke kolom `uuid` Drizzle/Postgres
 * → `invalid input syntax for type uuid: ""` → 500. Tes ini murni unit
 * (tanpa DB/JWKS/secret): dependency `@/lib/directory` disuntikkan dengan fake
 * yang meniru penolakan uuid kosong oleh Postgres.
 */
import { describe, expect, it, vi } from "vitest";
import {
  loadContactDetail,
  loadContacts,
  loadOrganizationDetail,
  loadOrganizations,
  pickDetailId,
} from "./resources";
import { errorTrace } from "../lib/errors";

const TENANT = "11111111-1111-4111-8111-111111111111";
const CONTACT_ID = "22222222-2222-4222-8222-222222222222";
const ORG_ID = "33333333-3333-4333-8333-333333333333";

type Row = { id?: string; name?: string };

/** Fake `@/lib/directory` — uuid kosong ditolak seperti Postgres. */
function directoryFake(rows: Row[] = []) {
  const calls: string[] = [];
  const uuid = (id: string) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      throw new Error(`invalid input syntax for type uuid: "${id}"`);
    }
    calls.push(id);
    return { id };
  };
  return {
    calls,
    listContacts: vi.fn(async (_tenantId: string, _q?: string) => rows),
    listOrganizations: vi.fn(async (_tenantId: string, _q?: string) => rows),
    getContact: vi.fn(async (_tenantId: string, id: string) => uuid(id)),
    getOrganization: vi.fn(async (_tenantId: string, id: string) => uuid(id)),
  };
}

describe("pickDetailId — tidak pernah mengirim string kosong ke kolom uuid", () => {
  it("mengembalikan '' untuk tenant kosong", () => {
    expect(pickDetailId(undefined, [])).toBe("");
    expect(pickDetailId("", [])).toBe("");
    expect(pickDetailId("   ", [])).toBe("");
  });

  it("memakai id pertama dari daftar bila tidak ada seleksi", () => {
    expect(pickDetailId(undefined, [{ id: CONTACT_ID }])).toBe(CONTACT_ID);
  });

  it("seleksi eksplisit menang dan dipangkas", () => {
    expect(pickDetailId(`  ${ORG_ID}  `, [{ id: CONTACT_ID }])).toBe(ORG_ID);
  });
});

describe("loader contacts — 200 dengan data nyata tenant-scoped", () => {
  it("tenant kosong → rows [] + detail null, TANPA query uuid kosong", async () => {
    const dir = directoryFake([]);
    const out = await loadContacts(TENANT, {}, dir);
    expect(out).toEqual({ rows: [], detail: null, tenantTimezone: "" });
    expect(dir.getContact).not.toHaveBeenCalled();
    expect(dir.listContacts).toHaveBeenCalledWith(TENANT, undefined);
  });

  it("ada baris → detail diambil dengan id baris pertama", async () => {
    const dir = directoryFake([{ id: CONTACT_ID, name: "Marie" }]);
    const out = await loadContacts(TENANT, {}, dir);
    expect(out.detail).toEqual({ id: CONTACT_ID });
    expect(dir.getContact).toHaveBeenCalledWith(TENANT, CONTACT_ID);
  });

  it("query pencarian diteruskan, selected mengalahkan baris pertama", async () => {
    const dir = directoryFake([{ id: CONTACT_ID }]);
    const out = await loadContacts(TENANT, { q: "nathara", selected: ORG_ID, tz: "Asia/Jakarta" }, dir);
    expect(dir.listContacts).toHaveBeenCalledWith(TENANT, "nathara");
    expect(dir.getContact).toHaveBeenCalledWith(TENANT, ORG_ID);
    expect(out.tenantTimezone).toBe("Asia/Jakarta");
  });

  it("contacts/id dengan id kosong → detail null (bukan 500)", async () => {
    const dir = directoryFake();
    expect(await loadContactDetail(TENANT, { id: "" }, dir)).toEqual({ detail: null });
    expect(dir.getContact).not.toHaveBeenCalled();
  });

  it("contacts/id dengan id valid → detail tenant-scoped", async () => {
    const dir = directoryFake();
    expect(await loadContactDetail(TENANT, { id: CONTACT_ID }, dir)).toEqual({
      detail: { id: CONTACT_ID },
    });
    expect(dir.getContact).toHaveBeenCalledWith(TENANT, CONTACT_ID);
  });
});

describe("loader organizations — 200 dengan data nyata tenant-scoped", () => {
  it("tenant kosong → rows [] + detail null, TANPA query uuid kosong", async () => {
    const dir = directoryFake([]);
    const out = await loadOrganizations(TENANT, {}, dir);
    expect(out).toEqual({ rows: [], detail: null });
    expect(dir.getOrganization).not.toHaveBeenCalled();
    expect(dir.listOrganizations).toHaveBeenCalledWith(TENANT, undefined);
  });

  it("ada baris → detail diambil dengan id baris pertama", async () => {
    const dir = directoryFake([{ id: ORG_ID, name: "Nathara" }]);
    const out = await loadOrganizations(TENANT, {}, dir);
    expect(out.detail).toEqual({ id: ORG_ID });
    expect(dir.getOrganization).toHaveBeenCalledWith(TENANT, ORG_ID);
  });

  it("query pencarian diteruskan ke listOrganizations", async () => {
    const dir = directoryFake([]);
    await loadOrganizations(TENANT, { q: "nathara" }, dir);
    expect(dir.listOrganizations).toHaveBeenCalledWith(TENANT, "nathara");
  });

  it("organizations/id dengan id kosong → detail null (bukan 500)", async () => {
    const dir = directoryFake();
    expect(await loadOrganizationDetail(TENANT, { id: "" }, dir)).toEqual({ detail: null });
    expect(dir.getOrganization).not.toHaveBeenCalled();
  });

  it("SA-0028 organizations/id dengan id bukan uuid → detail null TANPA query (bukan 500)", async () => {
    const dir = directoryFake();
    expect(await loadOrganizationDetail(TENANT, { id: "abc" }, dir)).toEqual({ detail: null });
    expect(dir.getOrganization).not.toHaveBeenCalled();
  });

  it("organizations/id dengan id valid → detail tenant-scoped", async () => {
    const dir = directoryFake();
    expect(await loadOrganizationDetail(TENANT, { id: ORG_ID }, dir)).toEqual({
      detail: { id: ORG_ID },
    });
    expect(dir.getOrganization).toHaveBeenCalledWith(TENANT, ORG_ID);
  });
});

describe("errorTrace — log stack penuh, bukan hanya nama kelas", () => {
  it("menyertakan frame stack dan cause Postgres", () => {
    const err = new Error('Failed query: select ... from "app"."contacts"');
    err.cause = new Error('invalid input syntax for type uuid: ""');
    const trace = errorTrace(err);
    expect(trace).toContain("Failed query:");
    expect(trace).toContain("at ");
    expect(trace).toContain("CAUSE:");
    expect(trace).toContain('invalid input syntax for type uuid: ""');
  });

  it("menyensor params Drizzle (PII tidak masuk log)", () => {
    const trace = errorTrace(
      new Error('Failed query: select ...\nparams: user@nathara.ac.id, dc1deaf3-623d-4bb4-8600-6b45a0d2366b'),
    );
    expect(trace).toContain("params: [redacted]");
    expect(trace).not.toContain("user@nathara.ac.id");
  });
});
