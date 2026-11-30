/**
 * SSO config — Nathara HelpDesk (SSO Supabase PROD, satu-satunya jalan masuk).
 *
 * SEMUA nilai env-driven dari file VPS (keputusan PM 2026-11-26). DILARANG
 * hardcode iss/aud di kode; `service_role` prod DILARANG muncul di mana pun.
 *
 * Env:
 * - SUPABASE_URL          (default https://api.nathara.ac.id — nilai prod resmi PM)
 * - SUPABASE_JWKS_URL     (WAJIB di production — tanpa default karangan)
 * - SUPABASE_JWT_ISSUER   (WAJIB di production — exact match `iss`)
 * - SUPABASE_JWT_AUD      (WAJIB di production — exact match `aud`)
 * - SSO_ROLE_CLAIM        (default `role` — nama klaim, bukan nilai)
 * - SSO_SCOPE_CLAIM       (default `scope` — nama klaim, bukan nilai)
 * - SSO_AUTHORIZATION_URL (opsional — endpoint authorize OIDC/portal)
 * - SUPABASE_ANON_KEY     (public anon key, via file VPS — untuk tukar code PKCE)
 * - SSO_SESSION_SECRET    (secret HMAC sesi app; fallback ENCRYPTION_KEY)
 * - APP_URL               (base URL app, untuk callback + cookie Secure)
 */

export const SSO_REQUIRED_ROLE = "admin";
export const SSO_REQUIRED_SCOPE = "HELPDESK";

/** Cache JWKS: 10 menit memori proses (jangan hantam prod tiap request). */
export const JWKS_CACHE_TTL_MS = 10 * 60 * 1000;

/** Floor TTL cache JWKS: 60 dtk (operator tak boleh set lebih rendah). */
export const JWKS_CACHE_TTL_MIN_MS = 60 * 1000;

/** Toleransi clock-skew validasi JWT: ±60 detik. */
export const CLOCK_SKEW_S = 60;

/** Umur sesi aplikasi: sliding, maks 24 jam. */
export const SSO_SESSION_MAX_AGE_S = 24 * 60 * 60;

export type SsoConfig = {
  supabaseUrl: string;
  jwksUrl: string;
  issuer: string;
  audience: string;
  roleClaim: string;
  scopeClaim: string;
  authorizationUrl: string | null;
  callbackUrl: string;
  anonKey: string;
  sessionSecret: string;
  jwksTtlMs: number;
};

function trimSlash(v: string): string {
  return v.replace(/\/+$/, "");
}

function appBase(): string {
  const raw =
    process.env.APP_URL?.trim() ||
    (process.env.BASE_DOMAIN?.trim() ? `https://${process.env.BASE_DOMAIN.trim()}` : "");
  return raw ? trimSlash(raw) : "http://localhost:3000";
}

/**
 * Basis URL publik untuk redirect auth (OBS-002).
 *
 * `new URL(path, request.url)` membocorkan host internal (`0.0.0.0:3000`)
 * saat app berjalan di belakang proxy — redirect error/sukses auth WAJIB
 * memakai host publik. Urutan: `APP_URL` → `https://BASE_DOMAIN`
 * (env-driven, tanpa hardcode host di kode); header proxy
 * (`x-forwarded-host` + `x-forwarded-proto`, lalu `host`) hanya dipakai bila
 * env tak terisi (dev lokal). Host header divalidasi polanya agar tak jadi
 * injeksi redirect.
 */
function isSafePublicHost(host: string): boolean {
  return host.length > 0 && host.length <= 253 && /^[a-z0-9.-]+(?::\d+)?$/i.test(host);
}

export function publicAppBase(request?: {
  headers: { get(name: string): string | null };
}): string {
  const envBase = appBase();
  const isLocalEnv =
    envBase.startsWith("http://localhost") ||
    envBase.startsWith("http://127.") ||
    envBase.startsWith("http://0.0.0.0");
  if (!isLocalEnv) return envBase;
  const headers = request?.headers;
  const forwardedHost = headers?.get("x-forwarded-host")?.trim() || "";
  const host = forwardedHost || headers?.get("host")?.trim() || "";
  if (!isSafePublicHost(host)) return envBase;
  const forwardedProto = headers?.get("x-forwarded-proto")?.trim().toLowerCase();
  const proto = forwardedProto === "http" ? "http" : "https";
  return `${proto}://${host}`;
}

/** URL absolut di bawah basis publik — untuk redirect auth (callback/logout). */
export function publicAppUrl(
  request: { headers: { get(name: string): string | null } },
  path: string,
): URL {
  return new URL(path, publicAppBase(request));
}

export function ssoCallbackUrl(): string {
  const override = process.env.SSO_CALLBACK_URL?.trim();
  if (override) return override;
  return `${appBase()}/api/auth/callback`;
}

function resolveJwksTtlMs(): number {
  const raw = process.env.SSO_JWKS_TTL_MS?.trim();
  if (!raw) return JWKS_CACHE_TTL_MS;
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    console.warn("[sso] SSO_JWKS_TTL_MS tidak valid — memakai default.");
    return JWKS_CACHE_TTL_MS;
  }
  if (parsed < JWKS_CACHE_TTL_MIN_MS) {
    console.warn("[sso] SSO_JWKS_TTL_MS di bawah floor 60 dtk — memakai floor.");
    return JWKS_CACHE_TTL_MIN_MS;
  }
  if (parsed !== JWKS_CACHE_TTL_MS) {
    console.warn("[sso] SSO_JWKS_TTL_MS override dipakai.");
  }
  return parsed;
}

export function getSsoConfig(): SsoConfig {
  const supabaseUrl = trimSlash(
    process.env.SUPABASE_URL?.trim() || "https://api.nathara.ac.id",
  );
  const sessionSecret =
    process.env.SSO_SESSION_SECRET?.trim() || process.env.ENCRYPTION_KEY?.trim() || "";
  return {
    supabaseUrl,
    jwksUrl: process.env.SUPABASE_JWKS_URL?.trim() || "",
    issuer: process.env.SUPABASE_JWT_ISSUER?.trim() || "",
    audience: process.env.SUPABASE_JWT_AUD?.trim() || "",
    roleClaim: process.env.SSO_ROLE_CLAIM?.trim() || "role",
    scopeClaim: process.env.SSO_SCOPE_CLAIM?.trim() || "scope",
    authorizationUrl: process.env.SSO_AUTHORIZATION_URL?.trim() || null,
    callbackUrl: ssoCallbackUrl(),
    anonKey: process.env.SUPABASE_ANON_KEY?.trim() || "",
    sessionSecret,
    jwksTtlMs: resolveJwksTtlMs(),
  };
}

export class SsoNotConfiguredError extends Error {
  constructor(detail: string) {
    super(`[sso] belum dikonfigurasi: ${detail}. Hubungi admin HelpDesk.`);
    this.name = "SsoNotConfiguredError";
  }
}

/** Validasi konfigurasi wajib. Di production: FAIL-FAST jelas bila kosong. */
export function requireSsoConfig(config: SsoConfig): void {
  const missing: string[] = [];
  if (!config.jwksUrl) missing.push("SUPABASE_JWKS_URL");
  if (!config.issuer) missing.push("SUPABASE_JWT_ISSUER");
  if (!config.audience) missing.push("SUPABASE_JWT_AUD");
  if (!config.sessionSecret) missing.push("SSO_SESSION_SECRET (atau ENCRYPTION_KEY)");
  if (missing.length > 0) {
    throw new SsoNotConfiguredError(`env hilang: ${missing.join(", ")}`);
  }
  // Samakan packages/crypto: HMAC sesi lemah bila secret < 16 char.
  if (config.sessionSecret.length < 16) {
    throw new SsoNotConfiguredError(
      "SSO_SESSION_SECRET (atau ENCRYPTION_KEY) minimal 16 karakter",
    );
  }
  if (config.jwksTtlMs < JWKS_CACHE_TTL_MIN_MS) {
    throw new SsoNotConfiguredError("jwksTtlMs di bawah floor 60 dtk");
  }
}
