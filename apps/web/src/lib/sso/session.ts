/**
 * Sesi aplikasi SSO — cookie HMAC-SHA256 `ohd-sso` (httpOnly, SameSite=Lax,
 * Secure bila APP_URL https). Sliding expiry maks 24 jam; tanpa sesi tamu.
 *
 * Format: `v1.<body base64url>.<sig base64url>` — body = {userId, sub, email,
 * name, role, scope, iat, exp}. Pembacaan: verifikasi signature + expiry.
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import { SSO_SESSION_MAX_AGE_S, getSsoConfig } from "./config";

export const SSO_SESSION_COOKIE = "ohd-sso";
export const SSO_STATE_COOKIE = "ohd-sso-state";
export const SSO_VERIFIER_COOKIE = "ohd-sso-verifier";

export type SsoSession = {
  userId: string;
  supabaseSub: string;
  email: string;
  name: string;
  role: string;
  scope: string;
};

function secret(): string {
  const s = getSsoConfig().sessionSecret;
  if (!s) throw new Error("[sso] SSO_SESSION_SECRET/ENCRYPTION_KEY kosong");
  return s;
}

function b64url(bytes: Uint8Array | string): string {
  return Buffer.from(bytes).toString("base64url");
}

function sign(bodyB64: string): string {
  return b64url(createHmac("sha256", secret()).update(bodyB64).digest());
}

function encode(payload: Record<string, unknown>): string {
  const body = b64url(JSON.stringify(payload));
  return `v1.${body}.${sign(body)}`;
}

function decode<T>(signed: string): T | null {
  const parts = signed.split(".");
  if (parts.length !== 3 || parts[0] !== "v1" || !parts[1] || !parts[2]) return null;
  let sig: Buffer;
  let expected: Buffer;
  try {
    sig = Buffer.from(parts[2], "base64url");
    expected = Buffer.from(sign(parts[1]), "base64url");
  } catch {
    return null;
  }
  if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}

function useSecureCookies(): boolean {
  const appUrl = process.env.APP_URL ?? "";
  if (appUrl.startsWith("https://")) return true;
  if (appUrl.startsWith("http://")) return false;
  return process.env.NODE_ENV === "production";
}

function flags(maxAgeS: number): string {
  return `Path=/; Max-Age=${maxAgeS}; HttpOnly; SameSite=Lax${useSecureCookies() ? "; Secure" : ""}`;
}

/** Terbitkan cookie sesi aplikasi (sliding 24 jam). */
export function createSsoSessionCookie(session: SsoSession): string {
  const nowS = Math.floor(Date.now() / 1000);
  const value = encode({ ...session, iat: nowS, exp: nowS + SSO_SESSION_MAX_AGE_S });
  return `${SSO_SESSION_COOKIE}=${value}; ${flags(SSO_SESSION_MAX_AGE_S)}`;
}

/** Baca + validasi cookie sesi. Null bila tidak ada/kedaluwarsa/rusak. */
export function readSsoSession(cookieHeader: string | null): SsoSession | null {
  const raw = parseCookies(cookieHeader).get(SSO_SESSION_COOKIE);
  if (!raw) return null;
  const payload = decode<{
    userId: unknown;
    supabaseSub: unknown;
    email: unknown;
    name: unknown;
    role: unknown;
    scope: unknown;
    exp: unknown;
  }>(raw);
  if (
    !payload ||
    typeof payload.userId !== "string" ||
    typeof payload.supabaseSub !== "string" ||
    typeof payload.email !== "string" ||
    typeof payload.exp !== "number"
  ) {
    return null;
  }
  if (payload.exp * 1000 <= Date.now()) return null;
  return {
    userId: payload.userId,
    supabaseSub: payload.supabaseSub,
    email: payload.email,
    name: typeof payload.name === "string" ? payload.name : "",
    role: typeof payload.role === "string" ? payload.role : "",
    scope: typeof payload.scope === "string" ? payload.scope : "",
  };
}

/** Hapus cookie sesi (logout). */
export function clearSsoSessionCookie(): string {
  return `${SSO_SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${useSecureCookies() ? "; Secure" : ""}`;
}

/* ---------- Cookie flow sementara (state + PKCE verifier, 10 menit) ---------- */

export function createSsoFlowCookies(input: {
  state: string;
  verifier: string;
}): string[] {
  const maxAge = 10 * 60;
  return [
    `${SSO_STATE_COOKIE}=${encode({ state: input.state, iat: Date.now() })}; ${flags(maxAge)}`,
    `${SSO_VERIFIER_COOKIE}=${encode({ verifier: input.verifier, state: input.state, iat: Date.now() })}; ${flags(maxAge)}`,
  ];
}

export function readSsoFlowCookies(cookieHeader: string | null): {
  state: string;
  verifier: string;
} | null {
  const jar = parseCookies(cookieHeader);
  const stateRaw = jar.get(SSO_STATE_COOKIE);
  const verifierRaw = jar.get(SSO_VERIFIER_COOKIE);
  if (!stateRaw || !verifierRaw) return null;
  const s = decode<{ state: string; iat: number }>(stateRaw);
  const v = decode<{ verifier: string; state: string; iat: number }>(verifierRaw);
  if (!s || !v || s.state !== v.state) return null;
  if (Date.now() - s.iat > 10 * 60 * 1000) return null;
  return { state: s.state, verifier: v.verifier };
}

export function clearSsoFlowCookies(): string[] {
  const clear = (name: string) =>
    `${name}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${useSecureCookies() ? "; Secure" : ""}`;
  return [SSO_STATE_COOKIE, SSO_VERIFIER_COOKIE].map(clear);
}

export function parseCookies(header: string | null): Map<string, string> {
  const jar = new Map<string, string>();
  if (!header) return jar;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i <= 0) continue;
    jar.set(part.slice(0, i).trim(), part.slice(i + 1).trim());
  }
  return jar;
}
