/**
 * SA-HelpDesk 0012 (revisi human) — provision HANYA email asli.
 * Murni unit: `@openhelpdesk/db` di-mock, NOL koneksi DB, NOL secret asli.
 * Fallback E DIBATALKAN: email kosong → 403 `email-missing`, NOL tulis DB.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  tenantRows: [{ id: "tenant-1", slug: "helpdesk" }] as any[],
  bySubRows: [] as any[],
  byEmailRows: [] as any[],
  updateSets: [] as any[],
  userInserts: [] as any[],
  audits: [] as any[],
  lastUserLookup: "sub" as "sub" | "email",
}));

vi.mock("@openhelpdesk/db", () => {
  const sel = {
    table: "",
    from(table: any) {
      sel.table = table?.__table ?? "";
      return sel;
    },
    where(cond: any) {
      if (sel.table === "__users__") {
        state.lastUserLookup = Array.isArray(cond?.and)
          ? cond.and.some((c: any) => c?.col === "__email__")
            ? "email"
            : "sub"
          : cond?.col === "__email__"
            ? "email"
            : "sub";
      }
      return sel;
    },
    async limit() {
      if (sel.table === "__tenants__") return state.tenantRows;
      return state.lastUserLookup === "sub" ? state.bySubRows : state.byEmailRows;
    },
    // Tenant lookup di-await langsung setelah `.where()` (tanpa `.limit()`),
    // jadi builder harus thenable seperti query Drizzle.
    then(resolve: any, reject?: any) {
      return Promise.resolve(state.tenantRows).then(resolve, reject);
    },
  };

  const upd = {
    set(values: any) {
      state.updateSets.push(values);
      return upd;
    },
    async where() {
      return undefined;
    },
  };

  const ins: any = {
    table: "",
    values(values: any) {
      if (ins.table === "__audit__") state.audits.push(values);
      else state.userInserts.push(values);
      return ins;
    },
    async returning() {
      const last = state.userInserts[state.userInserts.length - 1];
      return last ? [{ ...last, id: "created-user" }] : [];
    },
    then(resolve: any, reject?: any) {
      return Promise.resolve().then(resolve, reject);
    },
  };

  return {
    db: {
      select: () => sel,
      update: () => upd,
      insert: (table: any) => {
        ins.table = table?.__table ?? "";
        return ins;
      },
    },
    tenants: { __table: "__tenants__", slug: "__slug__" },
    users: {
      __table: "__users__",
      supabaseSub: "__sub__",
      email: "__email__",
      tenantId: "__tenant__",
      id: "__id__",
    },
    auditEvents: { __table: "__audit__" },
    eq: (col: unknown, value: unknown) => ({ col, value }),
    and: (...parts: unknown[]) => ({ and: parts }),
  };
});

import { provisionSsoUser, type ProvisionInput } from "./provision";

const input = (over: Partial<ProvisionInput> = {}): ProvisionInput => ({
  sub: "d3f-9a",
  email: "asli@example.com",
  name: null,
  role: "admin",
  scope: "HELPDESK",
  ...over,
});

beforeEach(() => {
  state.tenantRows = [{ id: "tenant-1", slug: "helpdesk" }];
  state.bySubRows = [];
  state.byEmailRows = [];
  state.updateSets = [];
  state.userInserts = [];
  state.audits = [];
  state.lastUserLookup = "sub";
  process.env.DEFAULT_TENANT_SLUG = "helpdesk";
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.DEFAULT_TENANT_SLUG;
});

describe("email-missing fail-closed (TANPA fallback)", () => {
  it("A+B kosong → 403 email-missing, NOL tulis DB, NOL akun", async () => {
    await expect(provisionSsoUser(input({ email: "" }))).rejects.toMatchObject({
      name: "SsoAccessDeniedError",
      reason: "email-missing",
    });
    expect(state.userInserts).toHaveLength(0);
    expect(state.updateSets).toHaveLength(0);
    expect(state.audits).toHaveLength(0);
  });

  it("email tak valid juga ditolak (NOL alamat palsu masuk NOT NULL)", async () => {
    for (const email of ["  ", "bukan-email", "a@b", "x@y.z q"]) {
      await expect(provisionSsoUser(input({ email }))).rejects.toMatchObject({
        reason: "email-missing",
      });
    }
    expect(state.userInserts).toHaveLength(0);
  });

  it("non-HELPDESK + email kosong → email-missing (email dicek lebih dulu)", async () => {
    await expect(
      provisionSsoUser(input({ email: "", scope: "CMS,SIMRS" })),
    ).rejects.toMatchObject({ reason: "email-missing" });
    expect(state.userInserts).toHaveLength(0);
  });

  it("log penolakan berkode, TANPA sub/email mentah", async () => {
    vi.mocked(console.log).mockClear();
    await expect(provisionSsoUser(input({ email: "" }))).rejects.toMatchObject({
      reason: "email-missing",
    });
    const lines = vi
      .mocked(console.log)
      .mock.calls.map((args) => args.map(String).join(" "))
      .join("\n");
    expect(lines).toContain("reason=email-missing");
    expect(lines).not.toContain("d3f-9a");
    expect(lines).not.toContain("example.com");
    expect(state.audits).toHaveLength(0);
  });
});

describe("provision HANYA dengan email asli", () => {
  it("create: email asli ternormalisasi, role admin/HELPDESK, audit tanpa PII", async () => {
    const agent = await provisionSsoUser(input({ email: "  Baru@Example.COM  " }));
    expect(agent.email).toBe("baru@example.com");
    expect(state.userInserts[0]).toMatchObject({
      email: "baru@example.com",
      role: "admin",
      status: "active",
      ssoScope: "HELPDESK",
    });
    expect(state.audits[0].after).toEqual({
      sub: "d3f-9a",
      reason: "auto-provision admin/HELPDESK pertama",
    });
    expect(JSON.stringify(state.audits[0].after)).not.toContain("example.com");
  });

  it("sub sudah terpetakan → update email asli", async () => {
    state.bySubRows = [
      {
        id: "u1",
        email: "lama@example.com",
        status: "active",
        tenantId: "tenant-1",
      },
    ];
    const agent = await provisionSsoUser(input({ email: "baru@example.com", name: "Ardhana" }));
    expect(state.updateSets[0]).toMatchObject({ email: "baru@example.com", name: "Ardhana" });
    expect(agent.email).toBe("baru@example.com");
    expect(state.userInserts).toHaveLength(0);
  });

  it("email asli belum tertaut → linking byEmail sekali saja", async () => {
    state.byEmailRows = [
      {
        id: "u2",
        email: "real@example.com",
        status: "active",
        tenantId: "tenant-1",
        supabaseSub: null,
      },
    ];
    const agent = await provisionSsoUser(input({ email: "real@example.com" }));
    expect(state.lastUserLookup).toBe("email");
    expect(state.userInserts).toHaveLength(0);
    expect(state.updateSets[0]).toMatchObject({ supabaseSub: "d3f-9a", ssoScope: "HELPDESK" });
    expect(agent.email).toBe("real@example.com");
  });

  it("guard tetap default-deny walau email asli ada", async () => {
    await expect(provisionSsoUser(input({ scope: "CMS,SIMRS" }))).rejects.toMatchObject({
      reason: "scope-missing",
    });
    await expect(provisionSsoUser(input({ scope: "HELPDESKX" }))).rejects.toMatchObject({
      reason: "scope-missing",
    });
    await expect(provisionSsoUser(input({ role: "user" }))).rejects.toMatchObject({
      reason: "role-mismatch",
    });
    expect(state.userInserts).toHaveLength(0);
  });

  it("sub kosong → sub-missing", async () => {
    await expect(provisionSsoUser(input({ sub: "" }))).rejects.toMatchObject({
      reason: "sub-missing",
    });
    expect(state.userInserts).toHaveLength(0);
  });
});
