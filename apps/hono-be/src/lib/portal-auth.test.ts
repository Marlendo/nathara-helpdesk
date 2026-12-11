/**
 * SA-HelpDesk 0013 — unit murni untuk Lapis P1 (portal) vs Lapis A1 (agen).
 * TANPA DB asli, TANPA JWKS/jaringan, TANPA secret asli. Cookie sesi dibuat
 * dengan secret uji ≥32 char; DB di-mock. NOL token/email mentah di log test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";

/* ---------- DB mock (hanya dipakai provisionPortalUser) ---------- */
const state = vi.hoisted(() => ({
  tenantRows: [{ id: "tenant-1", slug: "helpdesk" }] as any[],
  bySubRows: [] as any[],
  byEmailRows: [] as any[],
  lookups: [] as string[],
  updateSets: [] as any[],
  userInserts: [] as any[],
  audits: [] as any[],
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
        const flat = JSON.stringify(cond);
        state.lookups.push(flat.includes("__email__") ? "email" : "sub");
      }
      return sel;
    },
    async limit() {
      if (sel.table === "__tenants__") return state.tenantRows;
      return state.lookups[state.lookups.length - 1] === "email" ? state.byEmailRows : state.bySubRows;
    },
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

import { extractRoleScope } from "./verify";
import {
  classifyNext,
  createSsoFlowCookies,
  isDetectNext,
  isPortalNext,
  readSsoFlowCookies,
  safeNext,
  SSO_ADMIN_DASHBOARD,
  SSO_DETECT_NEXT,
  SSO_PORTAL_DASHBOARD,
  createSsoSessionCookie,
  type SsoSession,
} from "./session";
import { requirePortalSession, requireSso } from "../middlewares/auth";
import { provisionPortalUser, SSO_PORTAL_ROLE, type ProvisionInput } from "./provision";

const cookieFor = (over: Partial<SsoSession> = {}): string => {
  const session: SsoSession = {
    userId: "u1",
    supabaseSub: "s-1",
    email: "asli@example.com",
    name: "Asli",
    role: "user",
    scope: "CMS",
    ...over,
  };
  return createSsoSessionCookie(session).split(";")[0] ?? "";
};

beforeEach(() => {
  process.env.SSO_SESSION_SECRET = "x".repeat(48);
  delete process.env.APP_URL;
  state.tenantRows = [{ id: "tenant-1", slug: "helpdesk" }];
  state.bySubRows = [];
  state.byEmailRows = [];
  state.lookups = [];
  state.updateSets = [];
  state.userInserts = [];
  state.audits = [];
  process.env.DEFAULT_TENANT_SLUG = "helpdesk";
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.SSO_SESSION_SECRET;
  delete process.env.DEFAULT_TENANT_SLUG;
});

/* ---------- R7 — redirect aman ---------- */
describe("safeNext / isPortalNext — allowlist internal", () => {
  it("mempertahankan path portal dan agen", () => {
    for (const next of [
      "/app",
      "/app/tickets/42",
      "/user",
      "/user/help/requests",
      "/user/desk/mine",
      "/desk",
      "/desk/mine",
      "/help",
      "/help/requests/new",
      "/help/requests/7",
    ]) {
      expect(safeNext(next)).toBe(next);
    }
  });

  it("menolak skema, // host, dan path luar → fallback /app", () => {
    for (const bad of [
      "https://evil.example",
      "http://evil",
      "//evil.example",
      "/etc/passwd",
      "/settings/api",
      "/api/admin",
      "",
      null,
      undefined,
    ]) {
      expect(safeNext(bad)).toBe("/app");
    }
  });

  it("isPortalNext mencakup /user (+ /desk dan /help lama), BUKAN /app", () => {
    expect(isPortalNext("/user")).toBe(true);
    expect(isPortalNext("/user/help/requests")).toBe(true);
    expect(isPortalNext("/user/desk/mine")).toBe(true);
    expect(isPortalNext("/help")).toBe(true);
    expect(isPortalNext("/help/requests/new")).toBe(true);
    expect(isPortalNext("/desk/mine")).toBe(true);
    expect(isPortalNext("/app")).toBe(false);
    expect(isPortalNext("//user")).toBe(false);
    expect(isPortalNext("//help")).toBe(false);
    expect(isPortalNext("https://evil/help")).toBe(false);
  });

  it("SA-0016: /user dipertahankan safeNext; //user + https://evil ditolak", () => {
    expect(safeNext("/user")).toBe("/user");
    expect(safeNext("/user/help/requests?tab=open")).toBe("/user/help/requests?tab=open");
    expect(safeNext("//user")).toBe("/app");
    expect(safeNext("https://evil.example/user")).toBe("/app");
  });
});

/* ---------- SA-0014 — 3 kelas next + sentinel signed (R2/R3) ---------- */
describe("classifyNext — eksplisit A/B vs generik C (sentinel, bukan /app)", () => {
  it("A portal & B agen deep-link dipertahankan apa adanya", () => {
    for (const next of [
      "/user",
      "/user/help/requests",
      "/help",
      "/help/requests/new",
      "/desk/mine",
      "/app/tickets/42",
    ]) {
      expect(classifyNext(next)).toBe(next);
      expect(isDetectNext(classifyNext(next))).toBe(false);
    }
  });

  it("C generik (absen, /app polos, /, valor ditolak) → sentinel", () => {
    for (const bad of [
      undefined,
      null,
      "",
      "/app",
      "/app/",
      "/",
      "https://evil.example",
      "//evil.example",
      "/etc/passwd",
      "/settings/api",
      "__detect__",
    ]) {
      expect(classifyNext(bad)).toBe(SSO_DETECT_NEXT);
      expect(isDetectNext(classifyNext(bad))).toBe(true);
    }
  });

  it("sentinel ikut ditandatangani + terikat state; pemalsuan cookie ditolak", () => {
    const state = "state-u14";
    const cookies = createSsoFlowCookies({ state, verifier: "verifier-u14", next: classifyNext(null) });
    const jar = cookies.map((cookie) => cookie.split(";")[0] ?? "").join("; ");
    expect(readSsoFlowCookies(jar)).toEqual({
      state,
      verifier: "verifier-u14",
      next: SSO_DETECT_NEXT,
    });

    // Ubah 1 char tanda tangan cookie next → seluruh flow gugur (fail-closed).
    const nextPart = cookies[2]?.split(";")[0] ?? "";
    const [name, value = ""] = nextPart.split("=");
    const parts = value.split(".");
    if (parts.length === 3 && parts[2]) {
      parts[2] = parts[2].slice(0, -1) + (parts[2].endsWith("A") ? "B" : "A");
    }
    const tampered = cookies
      .slice(0, 2)
      .map((cookie) => cookie.split(";")[0] ?? "")
      .concat(`${name ?? ""}=${parts.join(".")}`)
      .join("; ");
    expect(readSsoFlowCookies(tampered)).toBeNull();
  });

  it("dashboard generik adalah konstanta internal", () => {
    expect(SSO_ADMIN_DASHBOARD).toBe("/app/tickets");
    expect(SSO_PORTAL_DASHBOARD).toBe("/user");
  });
});

/* ---------- P1 — ekstraksi klaim asli, tanpa normalisasi admin ---------- */
describe("extractRoleScope — klaim asli untuk portal", () => {
  it("tidak pernah mengubah user/CMS menjadi admin/HELPDESK", () => {
    expect(extractRoleScope({ role: "user", scope: "CMS" }, "role", "scope")).toEqual({
      role: "user",
      scope: "CMS",
    });
    expect(extractRoleScope({ role: "admin", scope: "OTHER" }, "role", "scope")).toEqual({
      role: "admin",
      scope: "OTHER",
    });
    expect(extractRoleScope({}, "role", "scope")).toEqual({ role: "", scope: "" });
  });

  it("admin/HELPDESK asli tetap terbaca apa adanya", () => {
    expect(extractRoleScope({ role: "admin", scope: "HELPDESK" }, "role", "scope")).toEqual({
      role: "admin",
      scope: "HELPDESK",
    });
  });
});

/* ---------- Matriks guard — 401 / 403 / 200 ---------- */
describe("requirePortalSession vs requireSso — dua lapis", () => {
  const app = new Hono();
  app.get("/portal", requirePortalSession, (c) => c.json({ ok: true }));
  app.get("/agent", requireSso, (c) => c.json({ ok: true }));

  it("anonymous → 401 di kedua lapis", async () => {
    expect((await app.request("/portal")).status).toBe(401);
    expect((await app.request("/agent")).status).toBe(401);
  });

  it("non-admin lolos portal, 403 di agen", async () => {
    const cookie = cookieFor();
    const portal = await app.request("/portal", { headers: { cookie } });
    expect(portal.status).toBe(200);
    const agent = await app.request("/agent", { headers: { cookie } });
    expect(agent.status).toBe(403);
    const body = (await agent.json()) as any;
    expect(body.error.code).toBe("forbidden");
  });

  it("email/sub kosong → 403 berkode di kedua lapis", async () => {
    const noEmail = cookieFor({ email: "" });
    const portal = await app.request("/portal", { headers: { cookie: noEmail } });
    expect(portal.status).toBe(403);
    expect(((await portal.json()) as any).error.details.reason).toBe("email-missing");
    expect(((await app.request("/agent", { headers: { cookie: noEmail } })).status)).toBe(403);

    const noSub = await app.request("/portal", {
      headers: { cookie: cookieFor({ supabaseSub: "" }) },
    });
    expect(noSub.status).toBe(403);
    expect(((await noSub.json()) as any).error.details.reason).toBe("sub-missing");
  });

  it("admin/HELPDESK lolos keduanya", async () => {
    const cookie = cookieFor({ role: "admin", scope: "HELPDESK" });
    expect((await app.request("/portal", { headers: { cookie } })).status).toBe(200);
    expect((await app.request("/agent", { headers: { cookie } })).status).toBe(200);
  });
});

/* ---------- Provision portal — tanpa guard role, tanpa upgrade ---------- */
describe("provisionPortalUser — fail-closed identitas, NOL eskalasi", () => {
  const input = (over: Partial<ProvisionInput> = {}): ProvisionInput => ({
    sub: "s-new",
    email: "Baru@Example.COM",
    name: null,
    role: "user",
    scope: "CMS",
    ...over,
  });

  it("non-admin lolos, baris baru role viewer (bukan admin), audit portal-login tanpa PII", async () => {
    const user = await provisionPortalUser(input());
    expect(user.email).toBe("baru@example.com");
    expect(state.userInserts[0]).toMatchObject({
      email: "baru@example.com",
      role: SSO_PORTAL_ROLE,
      status: "active",
      supabaseSub: "s-new",
      ssoScope: "CMS",
    });
    expect(SSO_PORTAL_ROLE).not.toBe("admin");
    expect(state.audits[0].after).toEqual({ sub: "s-new", reason: "portal-login" });
    expect(JSON.stringify(state.audits[0].after)).not.toContain("example.com");
  });

  it("email kosong / sub kosong → deny, NOL tulis DB", async () => {
    await expect(provisionPortalUser(input({ email: "" }))).rejects.toMatchObject({
      reason: "email-missing",
    });
    await expect(provisionPortalUser(input({ sub: "" }))).rejects.toMatchObject({
      reason: "sub-missing",
    });
    expect(state.userInserts).toHaveLength(0);
    expect(state.updateSets).toHaveLength(0);
  });

  it("baris existing: role TIDAK pernah di-upgrade", async () => {
    state.bySubRows = [
      { id: "old", email: "old@example.com", status: "active", tenantId: "tenant-1", role: "viewer" },
    ];
    await provisionPortalUser(input());
    expect(state.updateSets).toHaveLength(1);
    expect(state.updateSets[0]).not.toHaveProperty("role");
    expect(state.updateSets[0]).not.toHaveProperty("ssoScope");
    expect(state.userInserts).toHaveLength(0);
  });

  it("akun disabled ditolak account-disabled", async () => {
    state.bySubRows = [
      { id: "old", email: "old@example.com", status: "disabled", tenantId: "tenant-1" },
    ];
    await expect(provisionPortalUser(input())).rejects.toMatchObject({
      reason: "account-disabled",
    });
    expect(state.updateSets).toHaveLength(0);
  });
});
