/**
 * SA-0027 §8 + SEC-0027 §2 — guard action Tolak admin (`rejectAccessRequestAction`):
 * (1) signature manifest `object` agar bridge membaca `__args` positional;
 * (2) BUKAN portal action (guard A1 `requireSso`, bukan P1) — user portal
 *     tidak bisa memanggilnya;
 * (3) `requireSso` tanpa sesi menolak anon 401 sebelum action jalan.
 *
 * Registrasi nyata ada di `actions.ts` (export modul → rute bridge), tetapi
 * modul webshim tidak bisa dimuat vitest (alias `@/` khusus runtime Bun),
 * sehingga — seperti `actions-portal-guard.test.ts` — guard yang dipasang
 * bridge dipin terpisah. Murni unit: NOL DB/JWKS/secret.
 */
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { requireSso, type AuthEnv } from "../middlewares/auth";
import { ACTION_SIGNATURES } from "../webshim/action-manifest";

const KEY = "desk-requests/rejectAccessRequestAction";

describe("guard action Tolak admin (SA-0027)", () => {
  it("manifest: signature `object` (bridge meneruskan __args positional)", () => {
    expect(ACTION_SIGNATURES[KEY]).toBe("object");
  });

  it("BUKAN portal action — guard A1, bukan P1 (SEC-0027: dilarang menambahkannya)", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { PORTAL_ACTIONS } = await import("./actions");
      expect(PORTAL_ACTIONS.has(KEY)).toBe(false);
    } finally {
      errSpy.mockRestore();
    }
  });

  it("POST tanpa sesi → 401 (guard A1 bridge)", async () => {
    const app = new Hono<AuthEnv>();
    app.post("/desk-requests/rejectAccessRequestAction", requireSso, (c) => c.json({ ok: true }));
    const res = await app.request("/desk-requests/rejectAccessRequestAction", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ __args: ["11111111-1111-4111-8111-111111111111", "Alasan penolakan"] }),
    });
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("unauthorized");
  });
});
