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
import { SsoJwtError, verifySupabaseJwt, type VerifiedClaims } from "./verify";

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
): Promise<CodeExchangeResult> {
  const claims = await verifySupabaseJwt(accessToken);
  const exchangeSub = exchangeSubFrom(data);
  if (exchangeSub && exchangeSub !== claims.sub) {
    ssoAuthReject("sub-mismatch");
    throw new SsoJwtError("sub hasil exchange tidak cocok dengan sub JWT", "sub-mismatch");
  }
  const exchangeEmail =
    data && typeof data === "object"
      ? (() => {
          const user = (data as Record<string, unknown>).user;
          if (user && typeof user === "object") {
            const email = (user as Record<string, unknown>).email;
            return typeof email === "string" ? email : "";
          }
          return "";
        })()
      : "";
  // Kanonis = klaim JWT terverifikasi signature; email respons endpoint hanya
  // fallback (keduanya terbitan IdP via TLS + cek `sub` di atas).
  return { claims, email: claims.email || exchangeEmail };
}

/**
 * Tukar authorization `code` sekali pakai. TANDA-TANDA retry: tidak ada retry
 * otomatis apa pun hasilnya — retry = initiate baru dengan state/code baru.
 */
export async function exchangeAuthCode(input: {
  code: string;
  codeVerifier: string;
  redirectUri?: string;
}): Promise<CodeExchangeResult> {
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
    return verifyExchange(accessToken, res.data);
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
  return verifyExchange(accessToken, res.data);
}

export class SsoNotConfiguredTokenError extends Error {
  constructor(detail: string) {
    super(`[sso] ${detail}. Hubungi admin HelpDesk.`);
    this.name = "SsoNotConfiguredTokenError";
  }
}
