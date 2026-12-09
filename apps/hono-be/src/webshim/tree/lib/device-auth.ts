/**
 * Per-device sessions (mobile MO-xx) — DINONAKTIFKAN FASE-1 (Nathara HelpDesk,
 * keputusan PM 2026-11-26).
 *
 * Login mobile via password Better Auth + `device_sessions`/`device_auth_codes`
 * non-aktif (tanpa kredensial APNs/FCM; adaptasi SSO handover = scope susulan).
 * Seluruh fungsi fail-closed agar endpoint mobile tidak pernah menerbitkan
 * kredensial — tanpa akses DB auth lokal.
 *
 * Migrasi: mobile password dimatikan, diganti SSO (fase-1 nonaktif).
 */
import { createHash } from "node:crypto";
import type { contacts, users } from "@openhelpdesk/db";

export const DEVICE_TOKEN_RE = /^ohd_app_[a-f0-9]{48}$/;
export const PORTAL_TOKEN_RE = /^ohd_ptl_[a-f0-9]{48}$/;
export const DEVICE_SESSION_TTL_MS = 90 * 24 * 3600 * 1000;

export type DevicePlatform = "ios" | "android";

export type DeviceInfo = {
  deviceName: string | null;
  platform: DevicePlatform | null;
  appVersion: string | null;
};

export function hashSecret(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function readDeviceInfo(_raw?: unknown): DeviceInfo {
  return { deviceName: null, platform: null, appVersion: null };
}

export type MintedSession = { token: string; id: string; expiresAt: Date };

export type SessionOwner =
  | { kind: "agent"; userId: string }
  | { kind: "contact"; contactId: string };

export async function createDeviceSession(..._args: unknown[]): Promise<never> {
  throw new Error("[device-auth] DINONAKTIFKAN fase-1 — diganti SSO.");
}

export async function revokeDeviceSession(..._args: unknown[]): Promise<void> {
  return;
}

export function isValidChallenge(_value?: unknown): boolean {
  return false;
}

export async function createAuthCode(..._args: unknown[]): Promise<never> {
  throw new Error("[device-auth] DINONAKTIFKAN fase-1 — diganti SSO.");
}

export async function consumeAuthCode(..._args: unknown[]): Promise<null> {
  return null;
}

export function scopesForRole(_role?: unknown): string[] {
  return [];
}

export async function sessionAgent(
  ..._args: unknown[]
): Promise<typeof users.$inferSelect | null> {
  return null;
}

export async function sessionContact(
  ..._args: unknown[]
): Promise<typeof contacts.$inferSelect | null> {
  return null;
}
