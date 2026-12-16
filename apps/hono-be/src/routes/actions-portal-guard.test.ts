/**
 * Regresi guard anon pada action portal desk (preview/submit access):
 * tanpa sesi SSO, bridge menolak 401 di `requirePortalSession` SEBELUM
 * action (dan pemetaan `app.people`) tercapai.
 *
 * Registrasi nyata ada di `actions.ts` (`PORTAL_ACTIONS` → middleware
 * `requirePortalSession`), tetapi modul webshim tidak bisa dimuat oleh
 * vitest (alias `@/` khusus runtime Bun), sehingga di sini dua hal
 * dipin secara terpisah: (1) kedua action terdaftar sebagai portal
 * action, (2) guard yang dipasang bridge itu menolak anon dengan 401.
 * Murni unit: NOL DB/JWKS/secret.
 */
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { requirePortalSession, type AuthEnv } from "../middlewares/auth";
import { ACTION_SIGNATURES } from "../webshim/action-manifest";

const PORTAL_ACCESS_ACTIONS = ["portal/previewAccessAction", "portal/submitAccessAction"] as const;

describe("guard action portal — anon 401", () => {
  it("preview & submit terdaftar sebagai PORTAL_ACTIONS (guard P1 di bridge)", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { PORTAL_ACTIONS } = await import("./actions");
      for (const key of PORTAL_ACCESS_ACTIONS) {
        expect(PORTAL_ACTIONS.has(key), key).toBe(true);
      }
    } finally {
      errSpy.mockRestore();
    }
  });

  it("portal/decideAction TIDAK terdaftar sebagai portal action (SA-0026: kill atomik, export dicabut)", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { PORTAL_ACTIONS } = await import("./actions");
      expect(PORTAL_ACTIONS.has("portal/decideAction")).toBe(false);
    } finally {
      errSpy.mockRestore();
    }
  });

  it("portal/requestToolAction DICABUT total — bukan portal action, tanpa entri manifest (fitur minta alat baru dihapus)", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { PORTAL_ACTIONS } = await import("./actions");
      expect(PORTAL_ACTIONS.has("portal/requestToolAction")).toBe(false);
    } finally {
      errSpy.mockRestore();
    }
    expect(ACTION_SIGNATURES["portal/requestToolAction"]).toBeUndefined();
  });

  it.each(PORTAL_ACCESS_ACTIONS)(
    "POST %s tanpa sesi → 401 (guard bridge)",
    async (key) => {
      const [, name] = key.split("/");
      const app = new Hono<AuthEnv>();
      app.post(`/portal/${name}`, requirePortalSession, (c) => c.json({ ok: true }));
      const res = await app.request(`/portal/${name}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ __args: ["app-x", "tier-x"] }),
      });
      expect(res.status).toBe(401);
      const body = (await res.json()) as { error: { code: string } };
      expect(body.error.code).toBe("unauthorized");
    },
  );
});
