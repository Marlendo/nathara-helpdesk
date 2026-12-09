/**
 * Domain auth — port 1:1 dari BFF Next ke Hono (SA-0010 §4 Model B FINAL).
 * PKCE/verifier/anon key TETAP di server; FE hanya memegang code+state di URL
 * yang dibuang segera. TANPA retry exchange, TANPA AUD, TANPA decision cache.
 */
import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { exchangeSchema } from "../schemas/auth";
import { requireSso } from "../middlewares/auth";
import { csrfGuard } from "../middlewares/csrf";
import { errorResponse } from "../lib/errors";
import { auditReject } from "../lib/audit";
import { ssoAuthReject } from "../lib/reject-log";
import { getSsoConfig, requireSsoConfig } from "../lib/config";
import {
  buildAuthorizeUrl,
  createPkcePair,
  createState,
  exchangeAuthCode,
} from "../lib/flow";
import {
  SsoAccessDeniedError,
  SSO_EMAIL_MISSING_MESSAGE,
  SSO_FORBIDDEN_MESSAGE,
} from "../lib/verify";
import {
  clearSsoFlowCookies,
  clearSsoSessionCookie,
  createSsoFlowCookies,
  createSsoSessionCookie,
  readSsoFlowCookies,
  readSsoSession,
  safeNext,
  withSlidingSsoSession,
  type SsoSession,
} from "../lib/session";
import { claimState, isClaimed } from "../lib/replay";
import { provisionSsoUser } from "../lib/provision";

export const authRoutes = new Hono();

function notConfigured(c: Parameters<typeof errorResponse>[0], message: string) {
  auditReject("idp-reject", { reason: "not-configured" });
  return errorResponse(c, 503, "sso_not_configured", message);
}

function safeSession(header: string | null): SsoSession | null {
  try {
    return readSsoSession(header);
  } catch {
    return null;
  }
}

/** GET /v1/auth/login — initiate SSO 1 tombol (302 ke UI sentral + 3 cookie flow). */
authRoutes.get("/login", (c) => {
  const config = getSsoConfig();
  try {
    requireSsoConfig(config);
  } catch (err) {
    return notConfigured(c, err instanceof Error ? err.message : String(err));
  }
  const state = createState();
  const { verifier, challenge } = createPkcePair();
  const next = safeNext(c.req.query("next"));
  const url = buildAuthorizeUrl({ state, codeChallenge: challenge });

  const res = new Response(null, {
    status: 302,
    headers: { location: url, "cache-control": "no-store" },
  });
  // Urutan: cookie flow DULU, tidak ada cookie sesi di initiate.
  for (const cookie of createSsoFlowCookies({ state, verifier, next })) {
    res.headers.append("set-cookie", cookie);
  }
  return res;
});

/** POST /v1/auth/exchange — callback mesin (code sekali pakai). */
authRoutes.post(
  "/exchange",
  csrfGuard,
  zValidator("json", exchangeSchema, (result, c) => {
    if (!result.success) return errorResponse(c, 400, "invalid_body", "Body harus { code, state }.");
  }),
  async (c) => {
    const { code, state } = c.req.valid("json");
    const config = getSsoConfig();
    try {
      requireSsoConfig(config);
    } catch (err) {
      return notConfigured(c, err instanceof Error ? err.message : String(err));
    }

    const cookieHeader = c.req.header("cookie") ?? null;
    const flow = readSsoFlowCookies(cookieHeader);
    if (!flow || flow.state !== state) {
      auditReject("state-mismatch");
      return errorResponse(c, 400, "sso_state", "State tidak cocok. Mulai masuk kembali.");
    }

    const next = safeNext(flow.next);

    // Idempotensi: state terklaim + sesi masih sah → lanjut TANPA exchange kedua.
    if (isClaimed(state)) {
      if (safeSession(cookieHeader)) {
        const res = c.json({ next });
        for (const cookie of clearSsoFlowCookies()) res.headers.append("set-cookie", cookie);
        return res;
      }
      auditReject("state-mismatch", { reason: "claimed" });
      return errorResponse(c, 400, "sso_state", "State sudah dipakai. Mulai masuk kembali.");
    }
    if (!claimState(state)) {
      auditReject("state-mismatch", { reason: "claimed" });
      return errorResponse(c, 400, "sso_state", "State sudah dipakai. Mulai masuk kembali.");
    }

    try {
      // Satu code = SATU POST edge. TANPA service_role, TANPA retry.
      const { claims, email } = await exchangeAuthCode({
        code,
        codeVerifier: flow.verifier,
        redirectUri: config.callbackUrl,
      });
      const agent = await provisionSsoUser({
        sub: claims.sub,
        email,
        name: claims.name,
        role: claims.role,
        scope: claims.scope,
      });

      const res = c.json({ next });
      // URUTAN WAJIB: clear flow DULU, baru cookie sesi.
      for (const cookie of clearSsoFlowCookies()) res.headers.append("set-cookie", cookie);
      res.headers.append(
        "set-cookie",
        createSsoSessionCookie({
          userId: agent.id,
          supabaseSub: claims.sub,
          email: agent.email,
          name: agent.name,
          role: claims.role,
          scope: claims.scope,
        }),
      );
      res.headers.set("cache-control", "no-store");
      return res;
    } catch (err) {
      if (err instanceof SsoAccessDeniedError) {
        // Jamin satu baris log juga untuk throw site baru yang lupa mencatat.
        if (!err.logged) {
          ssoAuthReject("provision-reject", { status: 403, reason: err.reason });
        }
        // reason ikut ke body → FE CallbackPage meneruskannya ke ?reason=...
        // email-missing dapat copy spesifik: admin harus melengkapi email SSO.
        return errorResponse(
          c,
          403,
          "forbidden",
          err.reason === "email-missing" ? SSO_EMAIL_MISSING_MESSAGE : SSO_FORBIDDEN_MESSAGE,
          { reason: err.reason },
        );
      }
      auditReject("jwt-invalid", { reason: "exchange-failed" });
      return errorResponse(c, 401, "sso_failed", "Pertukaran SSO gagal. Silakan coba lagi.");
    }
  },
);

/** GET /v1/auth/me — guard tipis FE; 401 jujur, 403 jelas. */
authRoutes.get("/me", requireSso, (c) => {
  const session = c.get("session");
  const res = c.json({
    agent: {
      id: session.userId,
      email: session.email,
      name: session.name,
      role: session.role,
    },
    workspace: { slug: c.get("tenantSlug") || "helpdesk", name: "Nathara HelpDesk" },
    session: { id: "sso" },
  });
  return withSlidingSsoSession(res, c.req.header("cookie") ?? null);
});

/** POST /v1/auth/logout — hapus sesi app + flow cookie. */
authRoutes.post("/logout", csrfGuard, (c) => {
  const res = c.json({ ok: true });
  res.headers.append("set-cookie", clearSsoSessionCookie());
  for (const cookie of clearSsoFlowCookies()) res.headers.append("set-cookie", cookie);
  res.headers.set("cache-control", "no-store");
  return res;
});

/** GET /v1/auth/logout — dipakai tombol keluar di shell FE. */
authRoutes.get("/logout", (c) => {
  const res = new Response(null, {
    status: 302,
    headers: { location: "/login", "cache-control": "no-store" },
  });
  res.headers.append("set-cookie", clearSsoSessionCookie());
  for (const cookie of clearSsoFlowCookies()) res.headers.append("set-cookie", cookie);
  return res;
});
