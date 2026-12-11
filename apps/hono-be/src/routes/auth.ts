/**
 * Domain auth — port 1:1 dari BFF Next ke Hono (SA-0010 §4 Model B FINAL).
 * PKCE/verifier/anon key TETAP di server; FE hanya memegang code+state di URL
 * yang dibuang segera. TANPA retry exchange, TANPA AUD, TANPA decision cache.
 */
import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { exchangeSchema } from "../schemas/auth";
import { requirePortalSession, requireSso } from "../middlewares/auth";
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
  exchangeAuthCodeForPortal,
} from "../lib/flow";
import {
  normalizeAdminClaims,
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
  classifyNext,
  isDetectNext,
  isPortalNext,
  SSO_ADMIN_DASHBOARD,
  SSO_PORTAL_DASHBOARD,
  withSlidingSsoSession,
  type SsoSession,
} from "../lib/session";
import { claimState, isClaimed } from "../lib/replay";
import { provisionPortalUser, provisionSsoUser } from "../lib/provision";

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
  // SA-HelpDesk 0014 §3.2: 3 kelas next. Initiate TIDAK memilih tujuan —
  // kelas C disimpan sebagai sentinel signed (bukan `/app`, yang tabrakan
  // dengan deep-link agen). Keputusan admin/portal baru di exchange.
  const next = classifyNext(c.req.query("next"));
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

    // Cookie flow bertanda-tangan + terikat state. Sentinel kelas C TIDAK
    // melewati safeNext (keluaran jalan generik adalah konstanta §3.3 butir 5).
    const detect = isDetectNext(flow.next);
    const next = detect ? "" : safeNext(flow.next);
    // SA-HelpDesk 0013 §4.4 + 0014 §3.2 + 0016 §7.2: eksplisit portal
    // (`/user*`, `/help*`, `/desk*`) → portal; eksplisit agen → agen;
    // generik → diputuskan dari KLAIM di bawah (non-admin → SSO_PORTAL_DASHBOARD).
    const portal = !detect && isPortalNext(next);

    // Idempotensi: state terklaim + sesi masih sah → lanjut TANPA exchange kedua.
    if (isClaimed(state)) {
      const existing = safeSession(cookieHeader);
      if (existing) {
        const res = c.json({
          next: detect
            ? normalizeAdminClaims(existing.role, existing.scope)
              ? SSO_ADMIN_DASHBOARD
              : SSO_PORTAL_DASHBOARD
            : next,
        });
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
      // Jalur portal memakai verifier JWT yang SAMA secara kriptografi, tanpa
      // guard role/scope — role/scope asli tetap dibawa ke cookie (anti-eskalasi).
      const exchangeInput = {
        code,
        codeVerifier: flow.verifier,
        redirectUri: config.callbackUrl,
      };
      // SA-HelpDesk 0014 §3.3 butir 3: kelas C belum tahu peran, jadi WAJIB
      // pakai verifier portal (kripto identik, tanpa guard role) — kalau pakai
      // verifier agen, non-admin ditolak 403 SEBELUM sempat diputuskan.
      const { claims, email } = portal || detect
        ? await exchangeAuthCodeForPortal(exchangeInput)
        : await exchangeAuthCode(exchangeInput);
      // Provision DIPILIH DARI KLAIM, bukan dari `next` (R4). Verifier portal
      // mengembalikan role/scope MENTAH: admin multi-akses membawa scope
      // "CMS,SIMRS,HELPDESK" (array/`;`/`|`/`scopes` plural pun sama), sehingga
      // isSsoAdmin exact salah mengira non-admin → provision portal + /user.
      // Normalkan DULU dengan token-boundary exact (SA 0011 §4.1/§4.2).
      const adminClaims = detect ? normalizeAdminClaims(claims.role, claims.scope) : null;
      const adminByClaim = adminClaims !== null;
      const usePortal = detect ? !adminByClaim : portal;
      // Sesi HANYA menyimpan nilai ternormalisasi: provisionSsoUser (guardOk)
      // DAN guard A1 (isSsoAdmin) keduanya exact `admin`/`HELPDESK`. Jalur portal
      // tetap membawa klaim asli — P1 tidak memeriksa role/scope.
      const effectiveRole = adminClaims ? adminClaims.role : claims.role;
      const effectiveScope = adminClaims ? adminClaims.scope : claims.scope;
      const provisionInput = {
        sub: claims.sub,
        email,
        name: claims.name,
        role: effectiveRole,
        scope: effectiveScope,
        // Pembeda audit untuk dasbor (tetap { sub, reason }, tanpa PII).
        ...(detect && adminByClaim ? { auditReason: "admin-login" } : {}),
      };
      const user = usePortal
        ? await provisionPortalUser(provisionInput)
        : await provisionSsoUser(provisionInput);

      const session: SsoSession = {
        userId: user.id,
        supabaseSub: claims.sub,
        email: user.email,
        name: user.name,
        role: effectiveRole,
        scope: effectiveScope,
      };
      // §3.3 butir 5: baca peran dari sesi yang BARU terbit. Konstanta internal,
      // bukan gema input user → kebal open-redirect by construction.
      const responseNext = detect
        ? adminClaims
          ? SSO_ADMIN_DASHBOARD
          : SSO_PORTAL_DASHBOARD
        : next;
      const res = c.json({ next: responseNext });
      // URUTAN WAJIB: clear flow DULU, baru cookie sesi.
      for (const cookie of clearSsoFlowCookies()) res.headers.append("set-cookie", cookie);
      res.headers.append("set-cookie", createSsoSessionCookie(session));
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

/**
 * GET /v1/auth/portal-me — guard tipis FE untuk `/help/*` + `/desk/*` (SA-0013).
 * Lapis P1 saja: TIDAK memakai `/me` (admin-only). Respons sengaja minimal —
 * TANPA role agen / workspace agen. Sliding cookie tetap berlaku.
 */
authRoutes.get("/portal-me", requirePortalSession, (c) => {
  const session = c.get("session");
  const res = c.json({
    user: { id: session.userId, email: session.email, name: session.name },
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
