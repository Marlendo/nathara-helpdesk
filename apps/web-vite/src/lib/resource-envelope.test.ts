/**
 * Regresi /user/help + /user/desk: halaman portal kosong walau DB berisi.
 *
 * Bukti root cause: `/v1/loaders/resource/*` (apps/hono-be/src/routes/resources.ts)
 * menjawab `{ key, data: <isi loader> }`. Konsumen portal lama membaca field
 * LANGSUNG dari envelope (`data.categories`, `data.rows`, `payload.catalogue`)
 * yang selalu `undefined` — jadi `?? []` mengubahnya jadi daftar kosong.
 * Tes ini mengunci kontrak `unwrapResource()` yang dipakai keempat konsumen
 * (home, search, katalog desk, loader desk lain).
 */
import { describe, expect, it } from "vitest";
import { unwrapResource } from "./api";

describe("unwrapResource — envelope loader resource", () => {
  it("membongkar categories + popular portal/help (artikel published tetap tampil)", () => {
    const envelope = {
      key: "portal/help",
      data: {
        categories: [{ id: "cat-wifi", slug: "wifi", name: "Wifi", articleCount: 1 }],
        popular: [{ slug: "password-wifi", title: "Password Wifi", viewCount: 4 }],
      },
    };

    // Bukti bug lama: akses langsung ke envelope TIDAK pernah menemukan field.
    expect((envelope as unknown as Record<string, unknown>).categories).toBeUndefined();
    expect((envelope as unknown as Record<string, unknown>).popular).toBeUndefined();

    const body = unwrapResource<{ categories: unknown[]; popular: unknown[] }>(envelope);
    expect(body?.categories).toHaveLength(1);
    expect(body?.popular?.[0]).toMatchObject({ slug: "password-wifi" });
  });

  it("membongkar rows portal/help/search", () => {
    const envelope = {
      key: "portal/help/search",
      data: { rows: [{ title: "Password Wifi", slug: "password-wifi", category: "Wifi" }] },
    };
    expect((envelope as unknown as Record<string, unknown>).rows).toBeUndefined();
    const rows = unwrapResource<{ rows: unknown[] }>(envelope)?.rows ?? [];
    expect(rows).toHaveLength(1);
  });

  it("membongkar catalogue portal/desk — hanya app visible dari BE", () => {
    // BE `portalCatalogue` sudah menyaring `visible = true` + `deleted_at IS NULL`;
    // app hidden tidak pernah masuk envelope, dan unwrap tidak menambahkannya.
    const envelope = {
      key: "portal/desk",
      data: {
        catalogue: [{ id: "app-wifi", name: "Wifi", category: "Jaringan", levels: 1 }],
        access: null,
        settings: null,
        personId: "person-1",
      },
    };
    expect((envelope as unknown as Record<string, unknown>).catalogue).toBeUndefined();
    const body = unwrapResource<{ catalogue: { name: string }[] }>(envelope);
    expect(body?.catalogue.map((a) => a.name)).toEqual(["Wifi"]);
  });

  it("membongkar access / items / rows untuk loader desk lainnya", () => {
    expect(unwrapResource<{ access: unknown }>({ key: "portal/desk/mine", data: { access: { id: "a" } } })?.access).toEqual({ id: "a" });
    expect(unwrapResource<{ items: unknown[] }>({ key: "portal/desk/approvals", data: { items: [1] } })?.items).toEqual([1]);
    expect(unwrapResource<{ rows: unknown[] }>({ key: "portal/desk/history", data: { rows: [2] } })?.rows).toEqual([2]);
  });

  it("payload bukan envelope dilewatkan apa adanya (redirect dari guard)", () => {
    const redirect = { redirect: "/login?next=%2Fuser%2Fhelp" };
    expect(unwrapResource(redirect)).toEqual(redirect);
  });

  it("payload kosong atau primitif menjadi null (bukan melempar)", () => {
    expect(unwrapResource(null)).toBeNull();
    expect(unwrapResource(undefined)).toBeNull();
    expect(unwrapResource("teks")).toBeNull();
    expect(unwrapResource(42)).toBeNull();
  });
});
