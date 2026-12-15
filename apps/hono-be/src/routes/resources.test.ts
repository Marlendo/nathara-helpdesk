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
import { clean, personOf, resourceRoutes } from "./resources";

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

/**
 * Regresi temuan FE 90878fd: `attachmentsByMessage` / `agentsById` dikirim
 * loader portal sebagai Map. `Object.entries(new Map()) === []`, jadi FE dulu
 * menerima `{}` dan lampiran tidak tampil. Tes ini murni unit (tanpa DB/JWKS).
 */
describe("clean — serialisasi Map untuk loader portal", () => {
  it("mengubah Map attachmentsByMessage jadi objek berisi array lampiran", () => {
    const messageId = "msg-1";
    const raw = new Map([
      [
        messageId,
        [
          {
            id: "att-1",
            messageId,
            filename: "bukti.png",
            sizeBytes: 2048,
            createdAt: new Date("2026-12-10T00:00:00.000Z"),
          },
        ],
      ],
    ]);

    // Bug lama: JSON.stringify(Map) = "{}" → kunci messageId hilang.
    expect(JSON.stringify(raw)).toBe("{}");

    const result = clean(raw) as Record<string, unknown>;
    expect(result).toEqual({
      [messageId]: [
        {
          id: "att-1",
          messageId,
          filename: "bukti.png",
          sizeBytes: 2048,
          createdAt: "2026-12-10T00:00:00.000Z",
        },
      ],
    });
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
  });

  it("mengubah Map agentsById (id → nama) jadi objek polos", () => {
    const result = clean(
      new Map([
        ["user-1", "Marie"],
        ["user-2", null],
      ]),
    );
    expect(result).toEqual({ "user-1": "Marie", "user-2": null });
  });

  it("membersihkan Map bersarang di objek dan array secara rekursif", () => {
    const result = clean({
      data: {
        attachmentsByMessage: new Map([["m1", [{ id: "a1", secretToken: "jangan-kirim" }]]]),
        agentsById: new Map([["u1", new Map([["name", "Marie"]])]]),
        rows: [new Map([["n", 7n]])],
      },
    });
    expect(result).toEqual({
      data: {
        attachmentsByMessage: { m1: [{ id: "a1" }] },
        agentsById: { u1: { name: "Marie" } },
        rows: [{ n: 7 }],
      },
    });
  });

  it("Map kosong tetap menjadi objek kosong", () => {
    expect(clean(new Map())).toEqual({});
  });

  it("kunci sensitif pada Map ikut dibuang seperti pada objek biasa", () => {
    expect(clean(new Map([["api_key", "rahasia"], ["filename", "bukti.png"]]))).toEqual({
      filename: "bukti.png",
    });
  });

  it("objek biasa dan perilaku clean lama tidak berubah", () => {
    expect(clean({ filename: "a".repeat(2001), createdAt: new Date("2026-01-01T00:00:00.000Z") })).toEqual({
      filename: "a".repeat(2000),
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    expect(clean(null)).toBeNull();
    expect(clean([1, "dua"])).toEqual([1, "dua"]);
  });
});

/**
 * Regresi guard P1: katalog portal TAMPIL untuk sesi SSO valid, tetapi anon
 * TETAP 401. Sesi uji tidak dibuat di sini — tanpa cookie, `readSsoSession`
 * mengembalikan null dan `requirePortalSession` menolak sebelum handler.
 * Murni unit: NOL DB, NOL JWKS, NOL secret.
 */
describe("guard loader portal — anon 401", () => {
  function probe() {
    const app = new Hono();
    app.route("/v1", resourceRoutes);
    return app;
  }

  it.each(["portal/desk", "portal/desk/mine", "portal/desk/approvals", "portal/desk/history"])(
    "GET /v1/loaders/resource/%s tanpa sesi → 401",
    async (key) => {
      const res = await probe().request(`/v1/loaders/resource/${key}`);
      expect(res.status).toBe(401);
      const body = (await res.json()) as { error: { code: string } };
      expect(body.error.code).toBe("unauthorized");
    },
  );

  it("kunci portal yang tidak dikenal tetap 404 (bukan jatuh ke agen)", async () => {
    const res = await probe().request("/v1/loaders/resource/portal/tidak-ada");
    expect(res.status).toBe(404);
  });
});

/**
 * Regresi IDOR sec_helpdesk_0025 F1 (High): `personOf()` dulu menerima
 * `personId` dari query string klien (`?personId=<uuid-orang-lain>`) untuk
 * loader portal desk — user P1 mana pun bisa membaca akses orang lain.
 * Identitas WAJIB selalu dari sesi. Resolver sesi disuntikkan (tanpa DB):
 * sesi B + query personId=A ⇒ jawaban B; sesi tak terpetakan ⇒ "" (kosong),
 * TIDAK PERNAH A. Bila override query ditambahkan lagi, tes ini merah.
 */
describe("personOf — IDOR: query personId diabaikan, identitas selalu dari sesi (F1)", () => {
  const TENANT = "11111111-1111-4111-8111-111111111111";
  const PERSON_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const PERSON_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const sessionB = async () => PERSON_B;
  const sessionUnmapped = async () => "";

  it.each(["portal/desk", "portal/desk/mine", "portal/desk/approvals", "portal/desk/history"])(
    "%s: sesi B + ?personId=A ⇒ person B (bukan A)",
    async () => {
      const got = await personOf({ personId: PERSON_A }, TENANT, "agent-b", "b@contoh.ac.id", sessionB);
      expect(got).toBe(PERSON_B);
      expect(got).not.toBe(PERSON_A);
    },
  );

  it("sesi tak terpetakan + ?personId=A ⇒ kosong (bukan data A)", async () => {
    const got = await personOf({ personId: PERSON_A }, TENANT, "agent-b", "b@contoh.ac.id", sessionUnmapped);
    expect(got).toBe("");
  });

  it("tanpa query personId pun jawaban tetap dari sesi", async () => {
    expect(await personOf({}, TENANT, "agent-b", "b@contoh.ac.id", sessionB)).toBe(PERSON_B);
    expect(await personOf({ personId: "" }, TENANT, "agent-b", "b@contoh.ac.id", sessionB)).toBe(PERSON_B);
  });
});
