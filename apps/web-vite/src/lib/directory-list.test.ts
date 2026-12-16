import { describe, expect, it } from "vitest";
import {
  ambil,
  hitungArtikel,
  lencanaArtikel,
  lencanaKontak,
  petaKategori,
  tanggal,
} from "./directory-list";
import {
  KB_FORMS,
  KB_ARTICLE_FORMS,
  CONTACT_FORMS,
  ORGANIZATION_FORMS,
  ORGANIZATION_DETAIL_FORMS,
  ORG_ADD_MEMBER_FORM,
  ORG_REMOVE_MEMBER_FORM,
} from "../pages/forms";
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
  it("contacts: 0 aksi baris (dihapus permanen), organizations (SA-0028): 0 row action + 0 field domain", () => {
    const baris = (forms: typeof CONTACT_FORMS) => forms.filter((f) => f.table);
    expect(baris(CONTACT_FORMS)).toHaveLength(0);
    expect(baris(ORGANIZATION_FORMS)).toHaveLength(0);
    for (const form of ORGANIZATION_FORMS) {
      expect(form.fields.some((f) => f.name === "domain")).toBe(false);
      expect(isCreateForm(form)).toBe(true);
    }
  });

  it("SA-0028 detail organisasi: tepat 4 form, Id hidden (kecuali select contactId), bind detail.org.*", () => {
    expect(ORGANIZATION_DETAIL_FORMS.map((f) => f.name)).toEqual([
      "updateOrgNotes",
      "toggleOrgSharedTickets",
      "addOrganizationMember",
      "removeOrganizationMember",
    ]);
    for (const form of ORGANIZATION_DETAIL_FORMS) {
      expect(form.table).toBeUndefined();
      expect(form.fields.find((f) => f.name === "organizationId")).toMatchObject({
        type: "hidden",
        bind: "detail.org.id",
      });
      for (const field of form.fields) {
        if (/id$/i.test(field.name) && !(form.name === "addOrganizationMember" && field.name === "contactId")) {
          expect(field.type, `${form.name}.${field.name}`).toBe("hidden");
        }
      }
    }
    expect(ORG_ADD_MEMBER_FORM.fields.find((f) => f.name === "contactId")).toMatchObject({
      type: "select",
      required: true,
      optionsFrom: "contacts",
      optionLabel: "label",
    });
    expect(ORG_REMOVE_MEMBER_FORM.fields.find((f) => f.name === "contactId")).toMatchObject({
      type: "hidden",
      bind: "id",
    });
    const notes = ORGANIZATION_DETAIL_FORMS.find((f) => f.name === "updateOrgNotes")!;
    expect(notes.fields.find((f) => f.name === "notes")).toMatchObject({
      type: "textarea",
      bind: "detail.org.notes",
    });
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

describe("Form 0022 — Terbitkan / Nonaktifkan (status-only, anti truncasi)", () => {
  const statusForms = (forms: typeof KB_FORMS) =>
    forms.filter((f) => f.name === "setArticleStatus");

  it("baris: tepat 2 aksi, targetStatus hidden (BUKAN status), visibleWhen berpasangan", () => {
    const forms = statusForms(KB_FORMS);
    expect(forms).toHaveLength(2);
    for (const form of forms) {
      expect(form.table).toBe("kbArticles");
      expect(isCreateForm(form)).toBe(false);
      expect(form.fields.find((f) => f.name === "articleId")).toMatchObject({
        type: "hidden",
        bind: "id",
      });
      // R2: pakai `targetStatus` agar tidak tertimpa status lama baris.
      expect(form.fields.some((f) => f.name === "status")).toBe(false);
      expect(form.fields.every((f) => f.type === "hidden")).toBe(true);
      // R1: NOL field body — action tidak pernah menulis ulang body_html.
      expect(form.fields.some((f) => f.name === "body")).toBe(false);
    }
    const publish = forms.find((f) => f.visibleWhen?.equals === "draft")!;
    const unpublish = forms.find((f) => f.visibleWhen?.equals === "published")!;
    expect(publish.fields.find((f) => f.name === "targetStatus")?.value).toBe("published");
    expect(publish.visibleWhen).toEqual({ path: "status", equals: "draft" });
    expect(publish.confirm).toBeUndefined();
    expect(unpublish.fields.find((f) => f.name === "targetStatus")?.value).toBe("draft");
    expect(unpublish.visibleWhen).toEqual({ path: "status", equals: "published" });
    expect(unpublish.confirm).toBe(true);
  });

  it("detail: bind article.id/article.status, hanya Terbitkan — Nonaktifkan dihapus dari detail", () => {
    const forms = statusForms(KB_ARTICLE_FORMS);
    // Keputusan human: card "Nonaktifkan artikel" redundan di detail karena
    // sudah ada sebagai row action di daftar (`KB_FORMS`, diuji di atas).
    expect(forms).toHaveLength(1);
    expect(forms.some((f) => f.title === "Nonaktifkan artikel")).toBe(false);
    expect(
      forms.some(
        (f) => f.fields.find((fld) => fld.name === "targetStatus")?.value === "draft",
      ),
    ).toBe(false);
    for (const form of forms) {
      expect(form.fields.find((f) => f.name === "articleId")).toMatchObject({
        type: "hidden",
        bind: "article.id",
      });
      expect(form.fields.some((f) => f.name === "body")).toBe(false);
    }
    expect(
      forms.find((f) => f.visibleWhen?.equals === "draft")?.fields.find(
        (f) => f.name === "targetStatus",
      )?.value,
    ).toBe("published");
    expect(forms.find((f) => f.visibleWhen?.equals === "draft")?.visibleWhen).toEqual({
      path: "article.status",
      equals: "draft",
    });
    expect(forms.find((f) => f.visibleWhen?.equals === "draft")?.confirm).toBeUndefined();
    // Regresi: daftar artikel tetap punya Nonaktifkan (row action published).
    const baris = statusForms(KB_FORMS);
    expect(baris).toHaveLength(2);
    expect(baris.find((f) => f.visibleWhen?.equals === "published")?.confirm).toBe(true);
    expect(
      baris.find((f) => f.visibleWhen?.equals === "published")?.fields.find(
        (f) => f.name === "targetStatus",
      )?.value,
    ).toBe("draft");
  });
});

describe("Form ubah artikel detail KB — modal via tombol Ubah (keputusan human)", () => {
  it("tepat satu form modal: saveArticle, field+bind+validasi sama seperti inline lama", () => {
    const modalForms = KB_ARTICLE_FORMS.filter((f) => f.modal);
    expect(modalForms).toHaveLength(1);

    const ubah = KB_ARTICLE_FORMS.find((f) => f.name === "saveArticle")!;
    expect(ubah.modal).toBe(true);
    expect(ubah.fields.find((f) => f.name === "intent")).toMatchObject({
      type: "hidden",
      value: "update",
    });
    expect(ubah.fields.find((f) => f.name === "articleId")).toMatchObject({
      type: "hidden",
      bind: "article.id",
    });
    expect(ubah.fields.find((f) => f.name === "title")).toMatchObject({
      label: "Judul",
      required: true,
      bind: "article.title",
    });
    expect(ubah.fields.find((f) => f.name === "categoryId")).toMatchObject({
      label: "Kategori",
      type: "select",
      required: true,
      optionsFrom: "categories",
      bind: "article.category_id",
    });
    expect(ubah.fields.find((f) => f.name === "body")).toMatchObject({
      label: "Isi artikel",
      type: "textarea",
      required: true,
      bind: "article.body_html",
    });
    // Toast anti-palsu tidak bergeser.
    expect(ubah.successMessage).toBe("Artikel tersimpan.");
    expect(ubah.failureMessage).toBe("Artikel gagal disimpan. Coba lagi.");
  });

  it("form status tetap inline: Terbitkan bukan form modal, Nonaktifkan tidak ada di detail", () => {
    for (const form of KB_ARTICLE_FORMS.filter((f) => f.name === "setArticleStatus")) {
      expect(form.modal).toBeFalsy();
    }
    expect(KB_ARTICLE_FORMS.filter((f) => f.name === "setArticleStatus")).toHaveLength(1);
  });
});
