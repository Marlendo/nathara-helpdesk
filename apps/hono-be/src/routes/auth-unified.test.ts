/**
 * SA-HelpDesk 0014 — matriks U4–U11 di lapis ROUTE (BE-otoritatif).
 * Flow/JWKS/DB di-mock: satu-satunya yang diuji ialah KEPUTUSAN tujuan setelah
 * exchange + jalur provision + isi cookie sesi. NOL jaringan, NOL DB asli,
 * NOL secret/token/email mentah di log test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";

const mocks = vi.hoisted(() => ({
  agentExchange: vi.fn(),
  portalExchange: vi.fn(),
  agentProvision: vi.fn(),
  portalProvision: vi.fn(),
  authorize: vi.fn(() => "https://idp.example.test/authorize"),
  pkce: vi.fn(() => ({ verifier: "verifier-u14", challenge: "challenge-u14" })),
  state: vi.fn(() => "state-u14"),
}));

vi.mock("../lib/flow", () => ({
  buildAuthorizeUrl: mocks.authorize,
  createPkcePair: mocks.pkce,
  createState: mocks.state,
  exchangeAuthCode: mocks.agentExchange,
  exchangeAuthCodeForPortal: mocks.portalExchange,
}));

vi.mock("../lib/provision", () => ({
  // Guard kanonis yang sama dengan implementasi (exact, default deny).
  isSsoAdmin: (role: string, scope: string) => role === "admin" && scope === "HELPDESK",
  provisionSsoUser: mocks.agentProvision,
  provisionPortalUser: mocks.portalProvision,
}));

import { authRoutes } from "./auth";
import { SsoAccessDeniedError, type VerifiedClaims } from "../lib/verify";
import {
  classifyNext,
  createSsoFlowCookies,
  readSsoFlowCookies,
  readSsoSession,
  SSO_DETECT_NEXT,
} from "../lib/session";

const app = new Hono();
app.route("/v1/auth", authRoutes);

let seq = 0;

function claims(over: Partial<VerifiedClaims> = {}): VerifiedClaims {
  const now = Math.floor(Date.now() / 1000);
  return {
    sub: "sub-u14",
    email: "asli@example.com",
    name: "Asli",
    role: "user",
    scope: "CMS",
    iat: now,
    exp: now + 3600,
    ...over,
  };
}

function flowFor(rawNext: string | undefined, state = `state-u14-${++seq}`) {
  const next = classifyNext(rawNext ?? null);
  const cookies = createSsoFlowCookies({ state, verifier: "verifier-u14", next });
  return { state, next, cookie: cookies.map((c) => c.split(";")[0] ?? "").join("; ") };
}

function post(state: string, cookie: string, code = `code-u14-${seq}`) {
  return app.request("/v1/auth/exchange", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ code, state }),
  });
}

function sessionCookie(headers: Headers): string {
  const raw = headers.get("set-cookie") ?? "";
  const match = raw.match(/(?:^|,\s*)ohd-sso=([^;]+)/);
  return match?.[1] ? `ohd-sso=${match[1]}` : "";
}

beforeEach(() => {
  process.env.SSO_SESSION_SECRET = "x".repeat(48);
  process.env.SUPABASE_JWKS_URL = "https://api.nathara.ac.id/auth/v1/keys";
  process.env.SUPABASE_JWT_ISSUER = "https://api.nathara.ac.id";
  process.env.APP_URL = "https://help-desk.nathara.ac.id";
  delete process.env.SSO_MODEL_B_ENABLED;
  vi.clearAllMocks();
  mocks.state.mockReturnValue(`state-init-${++seq}`);
  mocks.portalExchange.mockResolvedValue({ claims: claims(), email: "asli@example.com" });
  mocks.agentExchange.mockResolvedValue({ claims: claims(), email: "asli@example.com" });
  mocks.portalProvision.mockResolvedValue({
    id: "u-portal",
    email: "asli@example.com",
    name: "Asli",
  });
  mocks.agentProvision.mockResolvedValue({
    id: "u-admin",
    email: "asli@example.com",
    name: "Asli",
  });
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.SSO_SESSION_SECRET;
  delete process.env.SUPABASE_JWKS_URL;
  delete process.env.SUPABASE_JWT_ISSUER;
  delete process.env.APP_URL;
});

describe("U4/U5 — generik: exchange dulu, baru putuskan dari sesi", () => {
  it("U4 admin/HELPDESK → /app/tickets, provision agen, audit admin-login", async () => {
    mocks.portalExchange.mockResolvedValue({
      claims: claims({ role: "admin", scope: "HELPDESK" }),
      email: "asli@example.com",
    });
    const flow = flowFor(undefined);
    const res = await post(flow.state, flow.cookie);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ next: "/app/tickets" });
    expect(mocks.portalExchange).toHaveBeenCalledTimes(1);
    expect(mocks.agentExchange).not.toHaveBeenCalled();
    expect(mocks.agentProvision).toHaveBeenCalledWith(
      expect.objectContaining({ sub: "sub-u14", auditReason: "admin-login" }),
    );
    expect(mocks.portalProvision).not.toHaveBeenCalled();
    expect(readSsoSession(sessionCookie(res.headers))).toMatchObject({
      role: "admin",
      scope: "HELPDESK",
    });
  });

  it("U4b generik admin multi-akses (CMS,SIMRS,HELPDESK) → /app/tickets (regresi 0014)", async () => {
    // Bug human: ardhana332 (admin + CMS,SIMRS,HELPDESK) mendarat di dashboard
    // non-admin. Verifier portal mengembalikan scope MULTI MENTAH; isSsoAdmin
    // exact mengira non-admin → portal provision + next /user.
    mocks.portalExchange.mockResolvedValue({
      claims: claims({ role: "admin", scope: "CMS,SIMRS,HELPDESK" }),
      email: "asli@example.com",
    });
    const flow = flowFor(undefined);
    const res = await post(flow.state, flow.cookie);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ next: "/app/tickets" });
    expect(mocks.portalExchange).toHaveBeenCalledTimes(1);
    expect(mocks.agentProvision).toHaveBeenCalledWith(
      expect.objectContaining({
        role: "admin",
        scope: "HELPDESK",
        auditReason: "admin-login",
      }),
    );
    expect(mocks.portalProvision).not.toHaveBeenCalled();
    // Sesi HANYA menyimpan nilai ternormalisasi (SA 0011 §4.1) — A1 exact lolos.
    expect(readSsoSession(sessionCookie(res.headers))).toMatchObject({
      role: "admin",
      scope: "HELPDESK",
    });
  });

  it("U4c multi-akses dengan ';' / '|' / array juga terdeteksi admin", async () => {
    for (const scope of ["CMS;SIMRS;HELPDESK", "CMS|SIMRS|HELPDESK", "CMS SIMRS HELPDESK"]) {
      mocks.portalExchange.mockResolvedValue({
        claims: claims({ role: "admin", scope }),
        email: "asli@example.com",
      });
      const flow = flowFor(undefined);
      const res = await post(flow.state, flow.cookie);
      expect(await res.json()).toEqual({ next: "/app/tickets" });
      expect(readSsoSession(sessionCookie(res.headers))).toMatchObject({
        role: "admin",
        scope: "HELPDESK",
      });
    }
  });

  it("U4d anti-bypass: HELPDESKX / lowercase / role bukan admin → /user", async () => {
    for (const over of [
      { role: "admin", scope: "CMS,HELPDESKX,XHELPDESK,HELPDESK2" },
      { role: "admin", scope: "cms,simrs,helpdesk" },
      { role: "Admin", scope: "HELPDESK" },
      { role: "agent", scope: "HELPDESK" },
    ]) {
      mocks.portalExchange.mockResolvedValue({
        claims: claims(over),
        email: "asli@example.com",
      });
      const flow = flowFor(undefined);
      const res = await post(flow.state, flow.cookie);
      expect(await res.json()).toEqual({ next: "/user" });
      expect(mocks.agentProvision).not.toHaveBeenCalled();
      expect(mocks.portalProvision).toHaveBeenCalled();
    }
  });

  it("U5 non-admin → /user (BUKAN /app), provision portal, role asli di cookie", async () => {
    const flow = flowFor(undefined);
    const res = await post(flow.state, flow.cookie);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ next: "/user" });
    expect(mocks.portalExchange).toHaveBeenCalledTimes(1);
    expect(mocks.agentProvision).not.toHaveBeenCalled();
    expect(mocks.portalProvision).toHaveBeenCalledTimes(1);
    expect(readSsoSession(sessionCookie(res.headers))).toMatchObject({
      role: "user",
      scope: "CMS",
    });
  });

  it("?next=/app polos tetap generik (tak tabrakan dengan deep-link)", async () => {
    const flow = flowFor("/app");
    expect(flow.next).toBe(SSO_DETECT_NEXT);
    const res = await post(flow.state, flow.cookie);
    expect(await res.json()).toEqual({ next: "/user" });
  });
});

describe("U6–U9 — eksplisit dihormati; agen deep fail-closed", () => {
  it("U6 admin via portal deep-link → tujuan eksplisit, jalur portal", async () => {
    mocks.portalExchange.mockResolvedValue({
      claims: claims({ role: "admin", scope: "HELPDESK" }),
      email: "asli@example.com",
    });
    const flow = flowFor("/help/requests/new");
    const res = await post(flow.state, flow.cookie);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ next: "/help/requests/new" });
    expect(mocks.portalProvision).toHaveBeenCalledTimes(1);
    expect(readSsoSession(sessionCookie(res.headers))).toMatchObject({
      role: "admin",
      scope: "HELPDESK",
    });
  });

  it("U14 admin multi-akses buka /help manual → 200 portal (default tetap /app/tickets)", async () => {
    mocks.portalExchange.mockResolvedValue({
      claims: claims({ role: "admin", scope: "CMS,SIMRS,HELPDESK" }),
      email: "asli@example.com",
    });
    const flow = flowFor("/help");
    const res = await post(flow.state, flow.cookie);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ next: "/help" });
    expect(mocks.portalProvision).toHaveBeenCalledTimes(1);
    // Sesi admin masih penuh sesuai klaim aslinya (P1 lolos, A1 tidak melemah).
    expect(readSsoSession(sessionCookie(res.headers))).toMatchObject({
      role: "admin",
      scope: "CMS,SIMRS,HELPDESK",
    });

    // Kontras: /login generik untuk klaim SAMA → dashboard admin.
    const generic = flowFor(undefined);
    const resGeneric = await post(generic.state, generic.cookie);
    expect(await resGeneric.json()).toEqual({ next: "/app/tickets" });
  });

  it("U7 non-admin via portal deep-link → tujuan eksplisit, jalur portal", async () => {
    const flow = flowFor("/help/requests/new");
    const res = await post(flow.state, flow.cookie);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ next: "/help/requests/new" });
    expect(mocks.portalProvision).toHaveBeenCalledTimes(1);
    expect(mocks.agentProvision).not.toHaveBeenCalled();
  });

  it("U8 admin via agen deep-link → tujuan eksplisit, jalur agen", async () => {
    mocks.agentExchange.mockResolvedValue({
      claims: claims({ role: "admin", scope: "HELPDESK" }),
      email: "asli@example.com",
    });
    const flow = flowFor("/app/tickets/42");
    const res = await post(flow.state, flow.cookie);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ next: "/app/tickets/42" });
    expect(mocks.agentExchange).toHaveBeenCalledTimes(1);
    expect(mocks.agentProvision).toHaveBeenCalledTimes(1);
  });

  it("U9 non-admin via agen deep-link → 403 forbidden (TANPA fallback /user)", async () => {
    const err = new SsoAccessDeniedError("role-mismatch", "sub-u14");
    err.logged = true;
    mocks.agentExchange.mockRejectedValue(err);
    const flow = flowFor("/app/tickets/42");
    const res = await post(flow.state, flow.cookie);

    expect(res.status).toBe(403);
    const body = (await res.json()) as {
      error: { code: string; details?: { reason?: string } };
    };
    expect(body.error.code).toBe("forbidden");
    expect(body.error.details?.reason).toBe("role-mismatch");
    expect(mocks.portalProvision).not.toHaveBeenCalled();
    expect(mocks.agentProvision).not.toHaveBeenCalled();
  });
});

describe("U10/U11/loop — redirect aman, fail-closed, idempotensi", () => {
  it("U10 next jahat → sentinel saat initiate; tujuan akhir konstanta internal", async () => {
    for (const bad of ["https://evil.example", "//evil.example", "/etc/passwd"]) {
      // state unik per iterasi — replay guard (`claimState`) tetap satu pintu.
      mocks.state.mockReturnValue(`state-evil-${++seq}`);
      const init = await app.request(`/v1/auth/login?next=${encodeURIComponent(bad)}`);
      expect(init.status).toBe(302);
      const jar = (init.headers.get("set-cookie") ?? "")
        .split(/,(?=\s*ohd-sso-)/)
        .map((c) => c.split(";")[0]?.trim() ?? "")
        .join("; ");
      expect(readSsoFlowCookies(jar)?.next).toBe(SSO_DETECT_NEXT);

      // Pakai cookie dari initiate yang sah, exchange dengan state yang sama.
      const state = readSsoFlowCookies(jar)?.state ?? "";
      const res = await post(state, jar);
      expect(res.status).toBe(200);
      const body = (await res.json()) as { next: string };
      expect(body).toEqual({ next: "/user" });
      expect(new URL(`https://help-desk.nathara.ac.id${body.next}`).host).toBe(
        "help-desk.nathara.ac.id",
      );
    }
  });

  it("R3 sentinel palsu (tanda tangan next cookie diubah) → 400 sso_state", async () => {
    const flow = flowFor(undefined);
    const parts = flow.cookie.split("; ");
    const nextIndex = parts.findIndex((p) => p.startsWith("ohd-sso-next="));
    const [name, value = ""] = parts[nextIndex]?.split("=") ?? [];
    const segments = value.split(".");
    if (segments.length === 3 && segments[2]) {
      segments[2] = segments[2].slice(0, -1) + (segments[2].endsWith("A") ? "B" : "A");
    }
    parts[nextIndex] = `${name ?? ""}=${segments.join(".")}`;
    const res = await post(flow.state, parts.join("; "));

    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("sso_state");
    expect(mocks.portalExchange).not.toHaveBeenCalled();
  });

  it("U11 email kosong → 403 email-missing, NOL sesi", async () => {
    const err = new SsoAccessDeniedError("email-missing", "sub-u14");
    err.logged = true;
    mocks.portalProvision.mockRejectedValue(err);
    const flow = flowFor(undefined);
    const res = await post(flow.state, flow.cookie);

    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: { code: string; details?: { reason?: string } } };
    expect(body.error.code).toBe("forbidden");
    expect(body.error.details?.reason).toBe("email-missing");
    expect(sessionCookie(res.headers)).toBe("");
  });

  it("R7 state dipakai ulang → next generik tetap dari sesi, bukan /app", async () => {
    const flow = flowFor(undefined);
    const first = await post(flow.state, flow.cookie);
    expect(await first.json()).toEqual({ next: "/user" });
    const session = sessionCookie(first.headers);

    const second = await app.request("/v1/auth/exchange", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: `${session}; ${flow.cookie}` },
      body: JSON.stringify({ code: `code-u14-${seq}`, state: flow.state }),
    });
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ next: "/user" });
    expect(mocks.portalExchange).toHaveBeenCalledTimes(1);
  });
});
