/**
 * SSO config — Nathara HelpDesk (SSO Supabase PROD, satu-satunya jalan masuk).
 *
 * SEMUA nilai env-driven dari file VPS (keputusan PM 2026-11-26 / TODO-SSO OPSI A).
 * DILARANG hardcode iss / JWKS / URL edge / allowlist identitas di kode;
 * `service_role` prod DILARANG muncul di mana pun (anon/publishable key sah).
 *
 * Model B FINAL (0008): initiate 302 ke `SSO_LOGIN_URL` sentral, callback
 * `/auth/callback`, tukar code via edge `SSO_TOKEN_URL`. TIDAK ADA validasi AUD
 * — otorisasi = guard `role==admin && scope==HELPDESK` + sesi HMAC.
 * Interim (Model A) dipertahankan via flag `SSO_MODEL_B_ENABLED` sampai
 * allowlist callback FINAL + edge terdaftar (rollback = matikan flag).
 *
 * Env (nama saja; nilai HANYA via file VPS chmod 600):
 * - SUPABASE_URL           (default https://api.nathara.ac.id)
 * - SUPABASE_JWKS_URL      (WAJIB, exact token edge — TODO-SSO-1)
 * - SUPABASE_JWT_ISSUER    (WAJIB, exact `iss` — TODO-SSO-1)
 * - SSO_ROLE_CLAIM / SSO_SCOPE_CLAIM (default `role` / `scope` — TODO-SSO-2)
 * - SSO_CLIENT_ID          (WAJIB di Model B — `helpdesk`)
 * - SSO_LOGIN_URL          (WAJIB di Model B — UI sentral `/login`)
 * - SSO_TOKEN_URL          (WAJIB di Model B — edge `functions/v1/sso-token`)
 * - SSO_LOGOUT_URL         (opsional — logout IdP; kosong = cukup hapus sesi)
 * - SUPABASE_ANON_KEY      (anon, untuk header `apikey` edge — TODO-SSO-5)
 * - SSO_SESSION_SECRET     (WAJIB ≥32 char; TANPA fallback ENCRYPTION_KEY)
 * - SSO_MODEL_B_ENABLED    (`true`/`1` = pakai Model B; default off = interim)
 * - APP_URL / BASE_DOMAIN  (basis publik untuk redirect + cookie Secure)
 */

export const SSO_REQUIRED_ROLE = "admin";
export const SSO_REQUIRED_SCOPE = "HELPDESK";

/** Callback FINAL (Model B). Interim memakai `/api/auth/callback`. */
export const CALLBACK_PATH_FINAL = "/auth/callback";
export const CALLBACK_PATH_INTERIM = "/api/auth/callback";

export const LOGIN_PATH = "/login";

/** Cache JWKS: 10 menit memori proses (jangan hantam prod tiap request). */
export const JWKS_CACHE_TTL_MS = 10 * 60 * 1000;

/** Floor TTL cache JWKS: 60 dtk (operator tak boleh set lebih rendah). */
export const JWKS_CACHE_TTL_MIN_MS = 60 * 1000;

/** Toleransi clock-skew validasi JWT: ±60 detik. */
export const CLOCK_SKEW_S = 60;

/** Umur sesi aplikasi: sliding, maks 24 jam. */
export const SSO_SESSION_MAX_AGE_S = 24 * 60 * 60;

/** Secret sesi HMAC minimum (temuan Medium sec_0008 / pelajaran SIMRS-e). */
export const SSO_SESSION_SECRET_MIN = 32;

export type SsoConfig = {
  modelBEnabled: boolean;
  supabaseUrl: string;
  jwksUrl: string;
  issuer: string;
  roleClaim: string;
  scopeClaim: string;
  clientId: string;
  loginUrl: string;
  tokenUrl: string;
  logoutUrl: string;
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

/** Flag dual-run: true/1 saja; apa pun lain = interim (fail-closed ke Model A). */
export function isModelBEnabled(): boolean {
  const raw = process.env.SSO_MODEL_B_ENABLED?.trim().toLowerCase() ?? "";
  return raw === "true" || raw === "1";
}

/**
 * Basis URL publik untuk redirect auth (OBS-002).
 *
 * `new URL(path, request.url)` membocorkan host internal (`0.0.0.0:3000`)
 * saat app berjalan di belakang proxy — redirect error/sukses auth WAJIB
 * memakai host publik. Urutan: `APP_URL` → `https://BASE_DOMAIN`
 * (env-driven, tanpa hardcode host di kode); header proxy hanya dipakai bila
 * env tak terisi (dev lokal).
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

/**
 * redirect_uri — SAMA-PERSIS di initiate (authorize) dan body exchange edge.
 * Path berasal dari kontrak, host dari env (BUKAN hardcode allowlist identitas).
 * `SSO_CALLBACK_URL` = override operator bila diperlukan.
 */
export function ssoCallbackUrl(): string {
  const override = process.env.SSO_CALLBACK_URL?.trim();
  if (override) return trimSlash(override);
  const path = isModelBEnabled() ? CALLBACK_PATH_FINAL : CALLBACK_PATH_INTERIM;
  return `${appBase()}${path}`;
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
  return parsed;
}

export function getSsoConfig(): SsoConfig {
  const supabaseUrl = trimSlash(
    process.env.SUPABASE_URL?.trim() || "https://api.nathara.ac.id",
  );
  // TANPA fallback ENCRYPTION_KEY (sec_0008 Medium-1): secret sesi khusus.
  const sessionSecret = process.env.SSO_SESSION_SECRET?.trim() || "";
  return {
    modelBEnabled: isModelBEnabled(),
    supabaseUrl,
    jwksUrl: process.env.SUPABASE_JWKS_URL?.trim() || "",
    issuer: process.env.SUPABASE_JWT_ISSUER?.trim() || "",
    roleClaim: process.env.SSO_ROLE_CLAIM?.trim() || "role",
    scopeClaim: process.env.SSO_SCOPE_CLAIM?.trim() || "scope",
    clientId: process.env.SSO_CLIENT_ID?.trim() || "",
    loginUrl:
      process.env.SSO_LOGIN_URL?.trim() || process.env.SSO_AUTHORIZATION_URL?.trim() || "",
    tokenUrl: process.env.SSO_TOKEN_URL?.trim() || "",
    logoutUrl: process.env.SSO_LOGOUT_URL?.trim() || "",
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

/**
 * Validasi konfigurasi wajib. FAIL-FAST jelas bila kosong/lemah.
 * Model B FINAL TIDAK memakai AUD — `SUPABASE_JWT_AUD` sengaja tidak diminta.
 */
export function requireSsoConfig(config: SsoConfig): void {
  const missing: string[] = [];
  if (!config.jwksUrl) missing.push("SUPABASE_JWKS_URL");
  if (!config.issuer) missing.push("SUPABASE_JWT_ISSUER");
  if (!config.sessionSecret) missing.push("SSO_SESSION_SECRET");
  if (config.modelBEnabled) {
    if (!config.loginUrl) missing.push("SSO_LOGIN_URL");
    if (!config.tokenUrl) missing.push("SSO_TOKEN_URL");
    if (!config.clientId) missing.push("SSO_CLIENT_ID");
  }
  if (missing.length > 0) {
    throw new SsoNotConfiguredError(`env hilang: ${missing.join(", ")}`);
  }
  if (config.sessionSecret.length < SSO_SESSION_SECRET_MIN) {
    throw new SsoNotConfiguredError(
      `SSO_SESSION_SECRET minimal ${SSO_SESSION_SECRET_MIN} karakter`,
    );
  }
  if (config.jwksTtlMs < JWKS_CACHE_TTL_MIN_MS) {
    throw new SsoNotConfiguredError("jwksTtlMs di bawah floor 60 dtk");
  }
}
