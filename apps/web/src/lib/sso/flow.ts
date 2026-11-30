/**
 * Alur login OIDC/PKCE generik (env-driven, tanpa dependency baru).
 *
 * - `/api/auth/login` → redirect ke `SSO_AUTHORIZATION_URL` (atau
 *   `${SUPABASE_URL}/auth/v1/authorize` standar Supabase) + PKCE S256 + state.
 * - `/api/auth/callback` → tukar `code` via `${SUPABASE_URL}/auth/v1/token`
 *   (grant PKCE + anon key publik) → access_token JWT → verifikasi RS256.
 */

import { createHash, randomBytes } from "node:crypto";
import { getSsoConfig, ssoCallbackUrl } from "./config";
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

/** URL authorize: env eksplisit atau endpoint standar Supabase Auth. */
export function buildAuthorizeUrl(input: {
  state: string;
  codeChallenge: string;
  redirectUri?: string;
}): string {
  const config = getSsoConfig();
  const endpoint =
    config.authorizationUrl || `${config.supabaseUrl}/auth/v1/authorize`;
  const params = new URLSearchParams({
    response_type: "code",
    client_id: process.env.SSO_CLIENT_ID?.trim() || "helpdesk",
    redirect_uri: input.redirectUri ?? ssoCallbackUrl(),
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

/**
 * Tukar authorization `code` (PKCE) via Supabase Auth + anon key publik →
 * access_token JWT prod → verifikasi penuh RS256.
 */
export async function exchangeAuthCode(input: {
  code: string;
  codeVerifier: string;
  redirectUri?: string;
}): Promise<CodeExchangeResult> {
  const config = getSsoConfig();
  if (!config.anonKey) {
    throw new SsoJwtError("SUPABASE_ANON_KEY belum dikonfigurasi");
  }
  const res = await fetch(`${config.supabaseUrl}/auth/v1/token?grant_type=pkce`, {
    method: "POST",
    headers: { apikey: config.anonKey, "content-type": "application/json" },
    body: JSON.stringify({ auth_code: input.code, code_verifier: input.codeVerifier }),
  });
  if (!res.ok) throw new SsoJwtError(`pertukaran code HTTP ${res.status}`);
  const data = (await res.json()) as {
    access_token?: unknown;
    user?: { id?: unknown; email?: unknown };
  };
  if (typeof data.access_token !== "string" || !data.access_token) {
    throw new SsoJwtError("pertukaran code tanpa access_token");
  }
  const claims = await verifySupabaseJwt(data.access_token);
  const exchangeUser = (data.user ?? {}) as { id?: unknown; email?: unknown };
  if (typeof exchangeUser.id === "string" && exchangeUser.id && exchangeUser.id !== claims.sub) {
    throw new SsoJwtError("sub hasil exchange tidak cocok dengan sub JWT");
  }
  const exchangeEmail = typeof exchangeUser.email === "string" ? exchangeUser.email : "";
  // Kanonis = klaim JWT terverifikasi signature; email respons token-endpoint
  // hanya fallback (keduanya terbitan IdP via TLS + cek `sub` di atas).
  return { claims, email: claims.email || exchangeEmail };
}
