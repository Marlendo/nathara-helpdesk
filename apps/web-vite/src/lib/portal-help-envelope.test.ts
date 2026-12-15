/**
 * Regresi dua defect portal help:
 *  1. `/user/help/articles/password-wifi` → "Artikel tidak ditemukan."
 *  2. `/user/help/categories/wifi` → "Kategori tidak ditemukan."
 *
 * Data DB valid (slug + status published), jadi root cause di FE: loader
 * membalas `{ key, data: <payload SPECIAL> }` dan SPECIAL `{ data: <isi> }`.
 * Halaman lama membaca `data?.data` (satu lapis) → dapat `{ data }`, bukan
 * `{ article }` / `{ category }`. Tes ini membuktikan pembongkaran dua lapis
 * via `unwrapResource(...).data`, tanpa DB/JWKS/secret.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { getLoader, unwrapResource } from "./api";

const ARTICLE = {
  article: {
    id: "a-1",
    slug: "password-wifi",
    title: "Password Wifi",
    bodyHtml: "<p>Cara mengganti password wifi.</p>",
    updatedAt: "2026-12-10T00:00:00.000Z",
  },
  related: [],
  root: { name: "Wifi", slug: "wifi" },
  section: null,
};

const CATEGORY = {
  category: { id: "c-1", slug: "wifi", name: "Wifi", description: null },
  sections: [],
  directArticles: [{ slug: "password-wifi", title: "Password Wifi" }],
  allCategories: [{ id: "c-1", slug: "wifi", name: "Wifi" }],
};

afterEach(() => vi.restoreAllMocks());

describe("portal help — envelope loader dua lapis", () => {
  it("slug artikel valid → konten tampil", () => {
    const response = { key: "portal/help/article", data: { data: ARTICLE } };
    const payload = unwrapResource<{ data: typeof ARTICLE }>(response)?.data ?? null;
    expect(payload?.article?.slug).toBe("password-wifi");
    expect(payload?.article?.title).toBe("Password Wifi");
    expect(payload?.root?.slug).toBe("wifi");
  });

  it("slug kategori valid → konten tampil", () => {
    const response = { key: "portal/help/category", data: { data: CATEGORY } };
    const payload = unwrapResource<{ data: typeof CATEGORY }>(response)?.data ?? null;
    expect(payload?.category?.slug).toBe("wifi");
    expect(payload?.directArticles?.[0]?.slug).toBe("password-wifi");
  });

  it("slug tak ada → payload null, pesan 'tidak ditemukan' tetap jadi fallback", () => {
    const article = { key: "portal/help/article", data: { data: null } };
    const category = { key: "portal/help/category", data: { data: null } };
    expect(unwrapResource<{ data: unknown }>(article)?.data ?? null).toBeNull();
    expect(unwrapResource<{ data: unknown }>(category)?.data ?? null).toBeNull();
  });

  it("anon 401 → getLoader mengembalikan status 401 (FE alihkan ke /login)", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: "unauthorized" }), {
        status: 401,
        headers: { "content-type": "application/json" },
      }),
    );
    const res = await getLoader("/resource/portal/help/article?slug=password-wifi");
    expect(res.status).toBe(401);
    expect(res.ok).toBe(false);
  });
});
