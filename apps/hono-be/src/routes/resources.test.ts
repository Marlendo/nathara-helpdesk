/**
 * Regresi loader `/app/desk` (defect: fetch `desk` → 400 "Data gagal dimuat").
 *
 * Root cause: Hono 5 tidak mengisi `c.req.param("*")` pada rute wildcard
 * trailing, sehingga key selalu kosong dan jatuh ke validasi 400. Tes ini
 * murni unit (tanpa DB/JWKS/secret) dan membuktikan ekstraksi key lewat
 * `c.req.path` tetap benar untuk `desk` maupun key namespaced.
 */
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { resolveResourceKey } from "./resource-key";

const ROUTE = "/loaders/resource/*";

/** Aplikasi kecil dengan pola rute yang SAMA persis dengan resourceRoutes. */
function probeApp() {
  const app = new Hono();
  app.get(ROUTE, (c) => {
    const key = resolveResourceKey(c.req.path);
    if (!key) return c.json({ error: "invalid_resource" }, 400);
    return c.json({ key });
  });
  return app;
}

describe("resolveResourceKey — key desk (/app/desk)", () => {
  it("mengembalikan 'desk' dari path terpasang /v1", () => {
    expect(resolveResourceKey("/v1/loaders/resource/desk")).toBe("desk");
  });

  it("mengembalikan 'desk' lewat rute Hono 5 (param('*') kosong)", async () => {
    const res = await probeApp().request("/loaders/resource/desk");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ key: "desk" });
  });

  it("tahan trailing slash dan spasi", () => {
    expect(resolveResourceKey("/loaders/resource/desk/")).toBe("desk");
    expect(resolveResourceKey("/loaders/resource/  desk  ")).toBe("desk");
  });

  it("menolak key kosong dengan 400 generik (tanpa PII)", async () => {
    const res = await probeApp().request("/loaders/resource/");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_resource" });
  });
});

describe("resolveResourceKey — semua key SPECIAL", () => {
  /** Kontrak SPECIAL di routes/resources.ts + DESK_LOADER_KEY di route-tree. */
  const SPECIAL_KEYS = [
    "desk",
    "desk/apps",
    "desk/config",
    "desk/hardware",
    "desk/people",
    "desk/people/id",
    "desk/requests",
    "desk/requests/id",
    "contacts",
    "contacts/id",
    "organizations",
    "organizations/id",
    "kb/article",
    "reports",
    "reports/breakdown",
    "portal/desk",
    "portal/desk/approvals",
    "portal/desk/history",
    "portal/desk/mine",
    "portal/help",
    "portal/help/article",
    "portal/help/category",
    "portal/help/search",
    "portal/help/requests/new",
    "portal/help/requests",
    "portal/help/requests/number",
    "portal/help/organization",
  ] as const;

  it.each(SPECIAL_KEYS)("mempertahankan key namespaced '%s'", (key) => {
    expect(resolveResourceKey(`/v1/loaders/resource/${key}`)).toBe(key);
  });

  it("tidak menganggap path di luar prefiks sebagai resource", () => {
    expect(resolveResourceKey("/v1/loaders/me")).toBe("");
    expect(resolveResourceKey("/v1/loaders/resource")).toBe("");
    expect(resolveResourceKey("")).toBe("");
  });
});
