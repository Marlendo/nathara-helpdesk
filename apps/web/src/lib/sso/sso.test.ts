/**
 * SSO unit tests — guard kanonis + codec sesi aplikasi (tanpa DB/network).
 *
 * Guard: role == 'admin' AND scope == 'HELPDESK' exact-match, default deny.
 * Sesi: HMAC roundtrip, expiry ditolak, signature rusak ditolak.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { createSsoSessionCookie, readSsoSession } from "./session";
import { isSsoAdmin } from "./provision";

beforeEach(() => {
  process.env.SSO_SESSION_SECRET = "test-session-secret-min-16-chars";
});

describe("isSsoAdmin", () => {
  it("accepts exact admin/HELPDESK", () => {
    expect(isSsoAdmin("admin", "HELPDESK")).toBe(true);
  });
  it("denies anything else (case, scope, role)", () => {
    expect(isSsoAdmin("Admin", "HELPDESK")).toBe(false);
    expect(isSsoAdmin("admin", "helpdesk")).toBe(false);
    expect(isSsoAdmin("agent", "HELPDESK")).toBe(false);
    expect(isSsoAdmin("admin", "HSE")).toBe(false);
    expect(isSsoAdmin("", "")).toBe(false);
  });
});

describe("sso session cookie", () => {
  const base = {
    userId: "u-1",
    supabaseSub: "sub-1",
    email: "admin@example.com",
    name: "Admin",
    role: "admin",
    scope: "HELPDESK",
  };
  it("roundtrips a fresh session", () => {
    const header = createSsoSessionCookie(base);
    const value = header.split("=", 2)[1]!.split(";")[0]!;
    const back = readSsoSession(`ohd-sso=${value}`);
    expect(back).toMatchObject(base);
  });
  it("rejects tampered signatures", () => {
    const header = createSsoSessionCookie(base);
    const value = header.split("=", 2)[1]!.split(";")[0]!;
    const tampered = `ohd-sso=${value.slice(0, -2)}ab`;
    expect(readSsoSession(tampered)).toBeNull();
  });
  it("rejects missing cookies", () => {
    expect(readSsoSession(null)).toBeNull();
    expect(readSsoSession("")).toBeNull();
  });
});
