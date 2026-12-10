/**
 * Alur login SSO — dua model, satu modul (flag `SSO_MODEL_B_ENABLED`).
 *
 * Model B FINAL (0008):
 * - `/login` → 302 murni ke `SSO_LOGIN_URL` sentral dengan konteks penuh
 *   (client_id + redirect_uri `/auth/callback` sama-persis + PKCE S256 + state),
 *   TANPA scope, TANPA response_type buatan app.
 * - `/auth/callback` → tukar `code` SEKALI-PAKAI via EDGE RESMI
 *   `POST SSO_TOKEN_URL` (apikey anon, TANPA service_role) → JWT → verifikasi.
 *
 * Interim (Model A) dipertahankan untuk rollback: authorize `SUPABASE_URL`
 * + exchange `/auth/v1/token`. DILARANG retry code yang sama pada kedua model.
 */

import { createHash, randomBytes } from "node:crypto";
import { getSsoConfig, ssoCallbackUrl } from "./config";
import { ssoAuthReject } from "./reject-log";
import {
  extractEmail,
  normalizeEmail,
  SsoJwtError,
  verifySupabaseJwt,
  verifySupabaseJwtForPortal,
  type VerifiedClaims,
} from "./verify";

function b64url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

export function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = b64url(randomBytes(64));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

export function createState(): string {
  return b64url(randomBytes(32));
}

/**
 * URL initiate. Model B = host UI sentral (env), konteks penuh, scope KOSONG.
 * Interim = endpoint Supabase (dipertahankan sementara via flag).
 */
export function buildAuthorizeUrl(input: {
  state: string;
  codeChallenge: string;
  redirectUri?: string;
}): string {
  const config = getSsoConfig();
  const redirectUri = input.redirectUri ?? ssoCallbackUrl();
  if (config.modelBEnabled) {
    const params = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: redirectUri,
      code_challenge: input.codeChallenge,
      code_challenge_method: "S256",
      state: input.state,
    });
    // `?` selalu ada: kontrak sentral menerima query even bila kosong.
    return `${config.loginUrl}?${params.toString()}`;
  }
  const endpoint = `${config.supabaseUrl}/auth/v1/authorize`;
  const params = new URLSearchParams({
    response_type: "code",
    client_id: config.clientId || process.env.SSO_CLIENT_ID?.trim() || "helpdesk",
    redirect_uri: redirectUri,
    scope: "openid profile email",
    state: input.state,
    code_challenge: input.codeChallenge,
    code_challenge_method: "S256",
  });
  return `${endpoint}?${params.toString()}`;
}

export type CodeExchangeResult = {
  claims: VerifiedClaims;
  email: string;
};

function accessTokenFrom(data: unknown): string {
  if (!data || typeof data !== "object") return "";
  const obj = data as Record<string, unknown>;
  for (const key of ["access_token", "token", "id_token"]) {
    if (typeof obj[key] === "string" && obj[key]) return obj[key] as string;
  }
  return "";
}

function exchangeSubFrom(data: unknown): string {
  if (!data || typeof data !== "object") return "";
  const obj = data as Record<string, unknown>;
  if (typeof obj.sub === "string") return obj.sub;
  const user = obj.user;
  if (user && typeof user === "object" && typeof (user as Record<string, unknown>).id === "string") {
    return (user as Record<string, unknown>).id as string;
  }
  return "";
}

/** Timeout keras Lapis B — ±5 dtk, TANPA retry. */
const USERINFO_TIMEOUT_MS = 5_000;

/**
 * Lapis B (SA-HelpDesk 0012 §4.3): userinfo self
 * `GET {SUPABASE_URL}/auth/v1/user` dengan `apikey: anonKey` + Bearer token
 * milik user yang baru di-exchange. TANPA kunci istimewa/privilese, TANPA
 * apikey lain, SATU GET, `cache: no-store`, timeout 5 dtk, TANPA retry.
 *
 * Gagal / timeout / non-200 / JSON tanpa email valid → `""` (provision yang
 * memutuskan Fallback E). sub respons bila ada WAJIB cocok — mismatch → tolak
 * `sub-mismatch`, provisioning tidak boleh dipanggil. Satu baris
 * `sso-auth-reject` berkode per kegagalan, TANPA email/sub/token mentah.
 */
export async function fetchUserinfoEmail(
  accessToken: string,
  expectedSub: string,
): Promise<string> {
  const config = getSsoConfig();
  if (!config.anonKey) return "";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), USERINFO_TIMEOUT_MS);
  try {
    const res = await fetch(`${config.supabaseUrl}/auth/v1/user`, {
      method: "GET",
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${accessToken}`,
        accept: "application/json",
      },
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) {
      ssoAuthReject("userinfo-error", { status: res.status, reason: "userinfo-http" });
      return "";
    }

    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null; // response bukan JSON → anggap kosong
    }
    const obj = body && typeof body === "object" ? (body as Record<string, unknown>) : null;

    // Pola sama seperti exchangeSubFrom (flow.ts:83-92) + cek sub-mismatch.
    const returnedSub = exchangeSubFrom(obj);
    if (returnedSub && returnedSub !== expectedSub) {
      ssoAuthReject("sub-mismatch");
      throw new SsoJwtError("sub userinfo tidak cocok dengan sub JWT", "sub-mismatch");
    }

    const userMeta = obj?.user_metadata;
    const fromMeta =
      userMeta && typeof userMeta === "object"
        ? normalizeEmail((userMeta as Record<string, unknown>).email)
        : "";
    const email = obj ? normalizeEmail(obj.email) : "";
    const result = email || fromMeta;
    if (!result) ssoAuthReject("userinfo-empty");
    return result;
  } catch (err) {
    if (err instanceof SsoJwtError) throw err; // mismatch sudah dilog, jangan di-duplikat
    ssoAuthReject("userinfo-error", {
      reason:
        err instanceof Error && err.name === "AbortError"
          ? "userinfo-timeout"
          : "userinfo-network",
    });
    return "";
  } finally {
    clearTimeout(timer);
  }
}

async function postJson(
  url: string,
  headers: Record<string, string>,
  body: Record<string, unknown>,
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    cache: "no-store",
  });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* response bukan JSON — tetap dinilai dari status HTTP */
  }
  return { ok: res.ok, status: res.status, data };
}

/** Validasi JWT hasil exchange (sama untuk kedua model). */
async function verifyExchange(
  accessToken: string,
  data: unknown,
  portal = false,
): Promise<CodeExchangeResult> {
  // PKCE/state/edge TIDAK berubah; yang dibedakan hanya guard role/scope.
  const claims = portal
    ? await verifySupabaseJwtForPortal(accessToken)
    : await verifySupabaseJwt(accessToken);
  const exchangeSub = exchangeSubFrom(data);
  if (exchangeSub && exchangeSub !== claims.sub) {
    ssoAuthReject("sub-mismatch");
    throw new SsoJwtError("sub hasil exchange tidak cocok dengan sub JWT", "sub-mismatch");
  }
  // A: klaim luas (verify.ts) → kandidat #6 `data.user.email` dari body edge,
  // semua tanpa network. `{}` sengaja dipakai agar hanya kandidat #6 yang jalan.
  const fromA = claims.email || extractEmail({}, data);
  // B: userinfo self HANYA bila A masih kosong. Gagal/empty → "" → provision
  // yang memutuskan Fallback E (guard tetap default-deny).
  const email = fromA || (await fetchUserinfoEmail(accessToken, claims.sub));
  return { claims, email };
}

/**
 * Tukar authorization `code` sekali pakai. TANDA-TANDA retry: tidak ada retry
 * otomatis apa pun hasilnya — retry = initiate baru dengan state/code baru.
 */
export async function exchangeAuthCode(
  input: {
    code: string;
    codeVerifier: string;
    redirectUri?: string;
  },
  portal = false,
): Promise<CodeExchangeResult> {
  const config = getSsoConfig();
  const redirectUri = input.redirectUri ?? ssoCallbackUrl();

  if (config.modelBEnabled) {
    if (!config.tokenUrl) {
      throw new SsoNotConfiguredTokenError("SSO_TOKEN_URL belum dikonfigurasi");
    }
    if (!config.anonKey) {
      throw new SsoNotConfiguredTokenError("SUPABASE_ANON_KEY belum dikonfigurasi");
    }
    let res: { ok: boolean; status: number; data: unknown };
    try {
      // Satu code = SATU POST. TANPA service_role, TANPA retry.
      res = await postJson(
        config.tokenUrl,
        { apikey: config.anonKey, "content-type": "application/json" },
        {
          grant_type: "authorization_code",
          client_id: config.clientId,
          redirect_uri: redirectUri,
          code: input.code,
          code_verifier: input.codeVerifier,
        },
      );
    } catch {
      ssoAuthReject("idp-reject", { reason: "network" });
      throw new SsoJwtError("edge sso-token tidak dapat dihubungi", "network");
    }
    if (!res.ok) {
      ssoAuthReject(res.status === 429 ? "throttle-429" : "idp-reject", {
        status: res.status,
      });
      throw new SsoJwtError(`pertukaran code HTTP ${res.status}`, "idp-reject");
    }
    const accessToken = accessTokenFrom(res.data);
    if (!accessToken) {
      ssoAuthReject("idp-reject", { reason: "token-missing" });
      throw new SsoJwtError("pertukaran code tanpa access_token", "token-missing");
    }
    return verifyExchange(accessToken, res.data, portal);
  }

  // ---- Interim (rollback path) ----
  if (!config.anonKey) {
    throw new SsoNotConfiguredTokenError("SUPABASE_ANON_KEY belum dikonfigurasi");
  }
  let res: { ok: boolean; status: number; data: unknown };
  try {
    res = await postJson(
      `${config.supabaseUrl}/auth/v1/token?grant_type=pkce`,
      { apikey: config.anonKey, "content-type": "application/json" },
      { auth_code: input.code, code_verifier: input.codeVerifier },
    );
  } catch {
    ssoAuthReject("idp-reject", { reason: "network" });
    throw new SsoJwtError("token endpoint tidak dapat dihubungi", "network");
  }
  if (!res.ok) {
    ssoAuthReject(res.status === 429 ? "throttle-429" : "idp-reject", {
      status: res.status,
    });
    throw new SsoJwtError(`pertukaran code HTTP ${res.status}`, "idp-reject");
  }
  const accessToken = accessTokenFrom(res.data);
  if (!accessToken) {
    ssoAuthReject("idp-reject", { reason: "token-missing" });
    throw new SsoJwtError("pertukaran code tanpa access_token", "token-missing");
  }
  return verifyExchange(accessToken, res.data, portal);
}

/** SA-HelpDesk 0013 — jalur portal: verifikasi JWT tanpa guard role/scope. */
export async function exchangeAuthCodeForPortal(input: {
  code: string;
  codeVerifier: string;
  redirectUri?: string;
}): Promise<CodeExchangeResult> {
  return exchangeAuthCode(input, true);
}

export class SsoNotConfiguredTokenError extends Error {
  constructor(detail: string) {
    super(`[sso] ${detail}. Hubungi admin HelpDesk.`);
    this.name = "SsoNotConfiguredTokenError";
  }
}
