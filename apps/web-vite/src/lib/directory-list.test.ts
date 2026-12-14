import { describe, expect, it } from "vitest";
import {
  ambil,
  gabungDomain,
  hitungArtikel,
  lencanaArtikel,
  lencanaKontak,
  petaKategori,
  tanggal,
} from "./directory-list";
import { KB_FORMS, CONTACT_FORMS, ORGANIZATION_FORMS } from "../pages/forms";
import { isCreateForm } from "../components/ResourcePage";

describe("ambil — alias snake_case & camelCase", () => {
  it("mengembalikan kunci pertama yang terisi", () => {
    expect(ambil({ category_id: "c1" }, "category_id", "categoryId")).toBe("c1");
    expect(ambil({ categoryId: "c2" }, "category_id", "categoryId")).toBe("c2");
    expect(ambil({ category_id: null, categoryId: "c3" }, "category_id", "categoryId")).toBe("c3");
  });

  it("payload kosong/bukan objek → undefined", () => {
    expect(ambil({}, "id")).toBeUndefined();
    expect(ambil(null, "id")).toBeUndefined();
    expect(ambil([], "id")).toBeUndefined();
  });
});

describe("gabungDomain — text[] jadi teks manusiawi", () => {
  it("array → 'a, b', string → apa adanya", () => {
    expect(gabungDomain(["nathara.ac.id", "divisi.nathara.ac.id"])).toBe(
      "nathara.ac.id, divisi.nathara.ac.id",
    );
    expect(gabungDomain("nathara.ac.id")).toBe("nathara.ac.id");
  });

  it("kosong/null/array berisi string kosong → '—' (bukan JSON)", () => {
    expect(gabungDomain([])).toBe("—");
    expect(gabungDomain(["", "  "])).toBe("—");
    expect(gabungDomain("")).toBe("—");
    expect(gabungDomain(null)).toBe("—");
    expect(gabungDomain(undefined)).toBe("—");
  });
});

describe("tanggal — id-ID, bukan ISO mentah", () => {
  it("tanggal valid diformat id-ID", () => {
    expect(tanggal("2026-12-14T00:00:00.000Z")).toBe("14 Des 2026");
    expect(tanggal(new Date("2026-01-15T09:30:00Z"))).toBe("15 Jan 2026");
  });

  it("invalid/kosong → '—'", () => {
    expect(tanggal("bukan-tanggal")).toBe("—");
    expect(tanggal("")).toBe("—");
    expect(tanggal(null)).toBe("—");
  });
});

describe("lencanaKontak / lencanaArtikel — badge untuk boolean & enum", () => {
  it("blocked → Diblokir/dang, selainnya → Aktif/ok", () => {
    for (const value of [true, "true", 1, "1"]) {
      expect(lencanaKontak(value)).toEqual({ label: "Diblokir", tone: "dang" });
    }
    for (const value of [false, "false", 0, null, undefined]) {
      expect(lencanaKontak(value)).toEqual({ label: "Aktif", tone: "ok" });
    }
  });

  it("published → Terbit/ok, draft → Draf/sunk", () => {
    expect(lencanaArtikel("published")).toEqual({ label: "Terbit", tone: "ok" });
    expect(lencanaArtikel("draft")).toEqual({ label: "Draf", tone: "sunk" });
    expect(lencanaArtikel(null)).toEqual({ label: "Draf", tone: "sunk" });
  });
});

describe("petaKategori + hitungArtikel — FE-only, dua bentuk kunci", () => {
  const kategori = [
    { id: "k1", name: "Umum" },
    { id: "k2", name: "Tagihan" },
    { id: "", name: "Lewati" },
  ];
  const artikel = [
    { id: "a1", category_id: "k1" },
    { id: "a2", categoryId: "k1" },
    { id: "a3", category_id: "k2" },
    { id: "a4" },
  ];

  it("id → name, baris tanpa id dilewati", () => {
    const peta = petaKategori(kategori);
    expect(peta.get("k1")).toBe("Umum");
    expect(peta.get("k2")).toBe("Tagihan");
    expect(peta.has("")).toBe(false);
  });

  it("hitung snake + camel, kategori tanpa artikel → 0", () => {
    expect(hitungArtikel(artikel, "k1")).toBe(2);
    expect(hitungArtikel(artikel, "k2")).toBe(1);
    expect(hitungArtikel([], "k1")).toBe(0);
    expect(hitungArtikel(artikel, "")).toBe(0);
  });
});

describe("Form 0021 — ID baris hidden, kategori select nama, validasi inline", () => {
  it("contacts/organizations: 3 + 4 aksi baris, ID baris selalu hidden", () => {
    const baris = (forms: typeof CONTACT_FORMS) => forms.filter((f) => f.table);
    const kontak = baris(CONTACT_FORMS);
    const org = baris(ORGANIZATION_FORMS);
    expect(kontak).toHaveLength(3);
    expect(org).toHaveLength(4);
    for (const form of [...kontak, ...org]) {
      for (const field of form.fields) {
        // `sourceId` (merge) sengaja tertunda ke P2 — bukan ID baris yang diklik.
        if (/id$/i.test(field.name) && field.name !== "sourceId") {
          expect(field.type).toBe("hidden");
        }
      }
    }
  });

  it("KB rename/delete: ID hidden bind:'id', create: select kategori + isi required", () => {
    const rename = KB_FORMS.find((f) => f.name === "renameCategory")!;
    const hapus = KB_FORMS.find((f) => f.name === "deleteArticle")!;
    const buat = KB_FORMS.find((f) => f.name === "saveArticle")!;
    expect(rename.fields.find((f) => f.name === "categoryId")).toMatchObject({
      type: "hidden",
      bind: "id",
    });
    expect(hapus.fields.find((f) => f.name === "articleId")).toMatchObject({
      type: "hidden",
      bind: "id",
    });
    expect(buat.fields.find((f) => f.name === "categoryId")).toMatchObject({
      type: "select",
      required: true,
      optionsFrom: "tables.kbCategories",
    });
    expect(buat.fields.find((f) => f.name === "body")?.required).toBe(true);
  });

  it("saveArticle tetap form create (select categoryId bukan ID diketik)", () => {
    const buat = KB_FORMS.find((f) => f.name === "saveArticle")!;
    expect(isCreateForm(buat)).toBe(true);
    for (const name of ["renameCategory", "deleteArticle"]) {
      const baris = KB_FORMS.find((f) => f.name === name)!;
      expect(isCreateForm(baris)).toBe(false);
    }
  });
});
