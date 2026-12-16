/**
 * Addendum 0021 — renderer KHUSUS `/app/contacts`, `/app/organizations`, `/app/kb`.
 *
 * Mengikuti preseden `DeskDataView`: `DataView` generik TIDAK diubah (dipakai
 * 40+ rute lain). Halaman ini memakai `renderData` yang sudah ada di
 * `ResourcePage` — loader, guard A1, modal-per-row, validasi inline dan toast
 * SA-0017 tidak bergeser.
 *
 * Kolom bersifat EKSPLISIT (bukan `Object.keys` 5 baris pertama): NOL uuid,
 * tenant, internal, body HTML, atau heading "Rows"/"Detail" mentah. Badge untuk
 * boolean/enum, tanggal id-ID, array domain digabung ", ". Panel detail hanya
 * dirender bila URL memuat `?selected=` DAN id itu masih ada di `rows` (R4).
 *
 * FIX BONUS: aksi baris organizations dibaca dari `rowActions.organizations`
 * (kunci `form.table`), bukan dari kunci section `rows` — jadi tombol
 * Tambah/Hapus domain, Catatan dan Tiket bersama yang sebelumnya mati kini
 * tampil lagi. Tabel kontak sengaja tanpa kolom Aksi (keputusan human);
 * ketiga aksi baris kontak dihapus permanen dari UI, form, dan backend.
 */
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import type { Row, RowAction } from "./DataView";
import { ActionForm } from "./ActionForm";
import { Modal } from "./Modal";
import { KB_ARTICLE_FORMS } from "../pages/forms";
import { COPY } from "../lib/form-copy";
import {
  ambil,
  gabungDomain,
  hitungArtikel,
  lencanaArtikel,
  lencanaKontak,
  petaKategori,
  tanggal,
} from "../lib/directory-list";

export type DirectoryDataViewProps = {
  value: unknown;
  rowActions: Record<string, RowAction[]>;
};

function obj(value: unknown): Row {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Row)
    : {};
}

function rows(value: unknown): Row[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is Row => item !== null && typeof item === "object" && !Array.isArray(item),
  );
}

function teks(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  return String(value);
}

function angka(value: unknown): string {
  if (value === null || value === undefined || value === "") return "0";
  const n = Number(value);
  return Number.isFinite(n) ? String(n) : "0";
}

function badge(label: string, tone: "ok" | "dang" | "sunk") {
  return <span className={`nh-desk-badge nh-tone-${tone}`}>{label}</span>;
}

/** `?selected=` = satu-satunya pemicu panel detail (R7 — tidak auto baris pertama). */
function gunakanSelected() {
  const search = useLocation({ select: (location) => location.searchStr });
  const pathname = useLocation({ select: (location) => location.pathname });
  const navigate = useNavigate();
  const selected = new URLSearchParams(search).get("selected") ?? "";

  /**
   * Router code-based ini TIDAK punya `validateSearch`, jadi opsi `search`
   * diketik `never`. `href` (didukung router-core) tetap navigasi client-side
   * tanpa reload dan tanpa mengubah kontrak query loader.
   */
  const href = (id?: string) => {
    const query = new URLSearchParams(search);
    if (id) query.set("selected", id);
    else query.delete("selected");
    const suffix = query.toString();
    return `${pathname}${suffix ? `?${suffix}` : ""}`;
  };

  const pilih = (id: unknown) => {
    const value = String(id ?? "");
    if (value) void navigate({ href: href(value), resetScroll: false });
  };

  const tutup = () => {
    void navigate({ href: href(), resetScroll: false });
  };

  return { selected, pilih, tutup };
}

function aksiRow(actions: RowAction[], row: Row, label?: (action: RowAction) => string) {
  // Addendum 0022: aksi bersyarat (Terbitkan/Nonaktifkan) hanya dirender bila
  // predicate `hidden` mengizinkan status baris ini.
  return actions.filter((a) => !a.hidden?.(row)).map((action) => (
    <button
      key={action.key}
      type="button"
      className={`nh-btn-mini${action.tone === "dang" ? " nh-tone-dang" : ""}`}
      onClick={() => action.onClick(row)}
    >
      {label ? label(action) : action.label}
    </button>
  ));
}

function DetailPanel({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <section className="nh-dir-detail">
      <div className="nh-dir-detail-head">
        <h2 className="nh-dir-detail-title">{title}</h2>
        <button type="button" className="nh-btn-mini" onClick={onClose}>
          {COPY.tutup}
        </button>
      </div>
      {children}
    </section>
  );
}

function DetailFields({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <div className="nh-dir-detail-grid">
      {items.map((item) => (
        <div className="nh-dir-detail-item" key={item.label}>
          <span>{item.label}</span>
          <strong>{item.value}</strong>
        </div>
      ))}
    </div>
  );
}

/** Tabel tiket terkurasi — Number/Subjek/Status/Prioritas/Diperbarui, NOL requesterId uuid. */
function TiketTable({ tickets }: { tickets: unknown }) {
  const daftar = rows(tickets);
  return (
    <>
      <h3 className="nh-dir-subtitle">Tiket</h3>
      <div className="nh-table-wrap">
        <table className="nh-data-table">
          <thead>
            <tr>
              <th>No</th>
              <th>Subjek</th>
              <th>Status</th>
              <th>Prioritas</th>
              <th>Diperbarui</th>
            </tr>
          </thead>
          <tbody>
            {daftar.length === 0 ? (
              <tr>
                <td colSpan={5} className="nh-muted">Belum ada tiket.</td>
              </tr>
            ) : (
              daftar.map((ticket, i) => (
                <tr key={`${String(ambil(ticket, "number") ?? "")}-${i}`}>
                  <td>{teks(ambil(ticket, "number"))}</td>
                  <td>{teks(ambil(ticket, "subject"))}</td>
                  <td>{teks(ambil(ticket, "status"))}</td>
                  <td>{teks(ambil(ticket, "priority"))}</td>
                  <td>{tanggal(ambil(ticket, "updatedAt", "updated_at"))}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* ------------------------------- Kontak ---------------------------------- */

export function ContactsDataView({ value }: DirectoryDataViewProps) {
  const data = obj(value);
  const daftar = rows(ambil(data, "rows"));
  const detail = obj(ambil(data, "detail"));
  const kontak = obj(ambil(detail, "contact"));
  const orgs = rows(ambil(detail, "orgs"));
  const tiket = ambil(detail, "tickets");
  const { selected, pilih, tutup } = gunakanSelected();

  const dipilih = daftar.find((row) => String(ambil(row, "id") ?? "") === selected);
  // Detail payload bisa ketinggalan satu render saat ?selected= baru berubah.
  const detailCocok = selected !== "" && String(ambil(kontak, "id") ?? "") === selected;
  const namaOrganisasi = orgs
    .map((org) => teks(ambil(org, "name")))
    .filter((name) => name !== "—")
    .join(", ");

  return (
    <>
      <h2 className="nh-dir-table-title">Daftar kontak</h2>
      <div className="nh-table-wrap">
        <table className="nh-data-table">
          <thead>
            <tr>
              <th>Nama</th>
              <th>Email</th>
              <th>Organisasi</th>
              <th>Status</th>
              <th>Jumlah tiket</th>
              <th>Tiket terakhir</th>
            </tr>
          </thead>
          <tbody>
            {daftar.length === 0 ? (
              <tr>
                <td colSpan={6} className="nh-muted">{COPY.kontakKosong}</td>
              </tr>
            ) : (
              daftar.map((row, i) => {
                const status = lencanaKontak(ambil(row, "blocked"));
                return (
                  <tr key={String(ambil(row, "id") ?? i)}>
                    <td>
                      <button
                        type="button"
                        className="nh-linklike"
                        onClick={() => pilih(ambil(row, "id"))}
                      >
                        {teks(ambil(row, "name") || ambil(row, "email"))}
                      </button>
                    </td>
                    <td>{teks(ambil(row, "email"))}</td>
                    <td className="nh-cell-muted">{teks(ambil(row, "organizationName"))}</td>
                    <td>{badge(status.label, status.tone)}</td>
                    <td>{angka(ambil(row, "ticketCount"))}</td>
                    <td className="nh-cell-muted">{tanggal(ambil(row, "lastTicketAt"))}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {selected && dipilih ? (
        <DetailPanel title={COPY.detailKontak} onClose={tutup}>
          <DetailFields
            items={[
              {
                label: "Nama",
                value: teks(
                  (detailCocok ? ambil(kontak, "name") : "") || ambil(dipilih, "name"),
                ),
              },
              {
                label: "Email",
                value: teks(
                  (detailCocok ? ambil(kontak, "email") : undefined) ?? ambil(dipilih, "email"),
                ),
              },
              {
                label: "Organisasi",
                value: detailCocok
                  ? (namaOrganisasi || teks(ambil(dipilih, "organizationName")))
                  : teks(ambil(dipilih, "organizationName")),
              },
              {
                label: "Status",
                value: badge(
                  lencanaKontak(
                    detailCocok ? ambil(kontak, "blocked") : ambil(dipilih, "blocked"),
                  ).label,
                  lencanaKontak(
                    detailCocok ? ambil(kontak, "blocked") : ambil(dipilih, "blocked"),
                  ).tone,
                ),
              },
              {
                label: "Dibuat",
                value: detailCocok ? tanggal(ambil(kontak, "createdAt", "created_at")) : "—",
              },
            ]}
          />
          <TiketTable tickets={detailCocok ? tiket : []} />
        </DetailPanel>
      ) : null}
    </>
  );
}

/* ----------------------------- Organisasi -------------------------------- */

export function OrganizationsDataView({ value, rowActions }: DirectoryDataViewProps) {
  const data = obj(value);
  const daftar = rows(ambil(data, "rows"));
  const detail = obj(ambil(data, "detail"));
  const org = obj(ambil(detail, "org"));
  const anggota = rows(ambil(detail, "members"));
  const tiket = ambil(detail, "tickets");
  const actions = rowActions.organizations ?? [];
  const { selected, pilih, tutup } = gunakanSelected();

  const dipilih = daftar.find((row) => String(ambil(row, "id") ?? "") === selected);
  const detailCocok = selected !== "" && String(ambil(org, "id") ?? "") === selected;
  const shared = (value: unknown) => value === true || value === "true" || value === 1 || value === "1";

  return (
    <>
      <h2 className="nh-dir-table-title">Daftar organisasi</h2>
      <div className="nh-table-wrap">
        <table className="nh-data-table">
          <thead>
            <tr>
              <th>Nama</th>
              <th>Domain</th>
              <th>Jumlah kontak</th>
              <th>Tiket terbuka</th>
              <th>Tiket bersama</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {daftar.length === 0 ? (
              <tr>
                <td colSpan={6} className="nh-muted">{COPY.organisasiKosong}</td>
              </tr>
            ) : (
              daftar.map((row, i) => {
                const bersama = shared(ambil(row, "sharedTickets", "shared_tickets"));
                return (
                  <tr key={String(ambil(row, "id") ?? i)}>
                    <td>
                      <button
                        type="button"
                        className="nh-linklike"
                        onClick={() => pilih(ambil(row, "id"))}
                      >
                        {teks(ambil(row, "name"))}
                      </button>
                    </td>
                    <td className="nh-cell-muted">{gabungDomain(ambil(row, "emailDomains", "email_domains"))}</td>
                    <td>{angka(ambil(row, "contactCount", "contact_count"))}</td>
                    <td>{angka(ambil(row, "openTickets", "open_tickets"))}</td>
                    <td>{badge(bersama ? "Ya" : "Tidak", bersama ? "ok" : "sunk")}</td>
                    <td className="nh-row-actions">{aksiRow(actions, row)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {selected && dipilih ? (
        <DetailPanel title={COPY.detailOrganisasi} onClose={tutup}>
          <DetailFields
            items={[
              {
                label: "Nama",
                value: teks(
                  (detailCocok ? ambil(org, "name") : undefined) ?? ambil(dipilih, "name"),
                ),
              },
              {
                label: "Domain",
                value: gabungDomain(
                  (detailCocok
                    ? ambil(org, "emailDomains", "email_domains")
                    : undefined) ?? ambil(dipilih, "emailDomains", "email_domains"),
                ),
              },
              (() => {
                const bersama = detailCocok
                  ? shared(ambil(org, "sharedTickets", "shared_tickets"))
                  : shared(ambil(dipilih, "sharedTickets", "shared_tickets"));
                return {
                  label: "Tiket bersama",
                  value: badge(bersama ? "Ya" : "Tidak", bersama ? "ok" : "sunk"),
                };
              })(),
              {
                label: "Catatan",
                value: detailCocok ? teks(ambil(org, "notes")) : "—",
              },
              {
                label: "Dibuat",
                value: detailCocok ? tanggal(ambil(org, "createdAt", "created_at")) : "—",
              },
            ]}
          />
          <h3 className="nh-dir-subtitle">Anggota</h3>
          <div className="nh-table-wrap">
            <table className="nh-data-table">
              <thead>
                <tr>
                  <th>Nama</th>
                  <th>Email</th>
                  <th>Jumlah tiket</th>
                </tr>
              </thead>
              <tbody>
                {anggota.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="nh-muted">Belum ada anggota.</td>
                  </tr>
                ) : (
                  anggota.map((member, i) => (
                    <tr key={`${String(ambil(member, "email") ?? "")}-${i}`}>
                      <td>{teks(ambil(member, "name"))}</td>
                      <td>{teks(ambil(member, "email"))}</td>
                      <td>{angka(ambil(member, "ticketCount", "ticket_count"))}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <TiketTable tickets={detailCocok ? tiket : []} />
        </DetailPanel>
      ) : null}
    </>
  );
}

/* ------------------------ Basis pengetahuan (KB) ------------------------- */

/**
 * Detail artikel terkurasi (`/app/kb/$id`, addendum 0021 P2).
 *
 * Loader `kb/article` mengirim `{ article, categories }` dari `select *` —
 * artinya snake_case + seluruh kolom internal (tenant_id, category_id,
 * author_id, body_html, draft_body_html, seo). Di sini FE memilih EKSPLISIT
 * hanya Judul, Slug, Kategori (nama), Status (badge), Isi, dan metadata ringan.
 * NOL uuid/tenant/id yang dirender, NOL heading "Article"/"Detail" mentah.
 *
 * Form ubah artikel dibuka sebagai modal lewat state tombol "Ubah" di header
 * (di sebelah "Kembali") — BUKAN lewat URL/route/query. Isi modal adalah
 * ActionForm yang sama persis seperti inline sebelumnya; simpan sukses →
 * modal tutup (onCancel dari ActionForm) + loader dimuat ulang via
 * `onReload` (controls.reload ResourcePage). Form Terbitkan tetap inline
 * di bawah halaman; Nonaktifkan tidak ada di detail (redundan — tetap ada
 * sebagai row action di daftar artikel).
 */
function teksIsi(value: unknown): string {
  const mentah = ambil(value, "body_html", "bodyHtml", "draft_body_html", "draftBodyHtml");
  if (mentah === null || mentah === undefined || mentah === "") return "—";
  const bersih = String(mentah)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return bersih || "—";
}

export function ArticleDetailView({
  value,
  onReload,
}: {
  value: unknown;
  /** Muat ulang loader setelah simpan sukses (controls.reload ResourcePage). */
  onReload?: () => void;
}) {
  const [modalUbahTerbuka, setModalUbahTerbuka] = useState(false);
  const data = obj(value);
  const article = obj(ambil(data, "article"));
  const categories = rows(ambil(data, "categories"));
  const peta = petaKategori(categories);
  const formUbah = KB_ARTICLE_FORMS.find((f) => f.name === "saveArticle" && f.modal);

  if (Object.keys(article).length === 0) {
    return (
      <section className="nh-dir-detail">
        <h2 className="nh-dir-detail-title">{COPY.detailArtikel}</h2>
        <p className="nh-muted">{COPY.artikelKosong}</p>
      </section>
    );
  }

  const statusMentah = String(ambil(article, "status") ?? "");
  const status = lencanaArtikel(statusMentah);
  const kategoriId = String(ambil(article, "category_id", "categoryId") ?? "");

  return (
    <>
    <section className="nh-dir-detail">
      <div className="nh-dir-detail-head">
        <h2 className="nh-dir-detail-title">{COPY.detailArtikel}</h2>
        <span className="nh-dir-detail-actions">
          {formUbah ? (
            <button
              type="button"
              className="nh-btn-mini"
              onClick={() => setModalUbahTerbuka(true)}
            >
              Ubah
            </button>
          ) : null}
          <a className="nh-linklike" href="/app/kb">Kembali ke daftar artikel</a>
        </span>
      </div>
      {/* Addendum 0022 — hint status; Terbitkan tetap form inline di bawah,
          sedangkan Ubah membuka modal form artikel (state lokal).
          Nonaktifkan hanya ada di daftar artikel, bukan di detail. */}
      <p className="nh-note">
        {statusMentah === "published" ? COPY.artikelPublishedHint : COPY.artikelDraftHint}
      </p>
      <DetailFields
        items={[
          { label: "Judul", value: teks(ambil(article, "title")) },
          { label: "Slug", value: teks(ambil(article, "slug")) },
          { label: "Kategori", value: peta.get(kategoriId) ?? "—" },
          { label: "Status", value: badge(status.label, status.tone) },
          { label: "Dilihat", value: angka(ambil(article, "view_count", "viewCount")) },
          { label: "Diperbarui", value: tanggal(ambil(article, "updated_at", "updatedAt")) },
        ]}
      />
      <h3 className="nh-dir-subtitle">Isi artikel</h3>
      <p className="nh-isi-artikel">{teksIsi(article)}</p>
    </section>
    {modalUbahTerbuka && formUbah ? (
      <Modal title={COPY.ubahArtikel} onClose={() => setModalUbahTerbuka(false)}>
        <ActionForm
          form={formUbah}
          values={data}
          onDone={() => onReload?.()}
          onCancel={() => setModalUbahTerbuka(false)}
          hideTitle
          focusOnMount
        />
      </Modal>
    ) : null}
    </>
  );
}

export function KbDataView({ value, rowActions }: DirectoryDataViewProps) {
  /**
   * Tab Artikel | Kategori — FE-only, state lokal, NOL navigasi/query (pola
   * addendum 0020 di `DeskDataView`). Payload `tables` tetap utuh; hanya
   * perenderan yang dibatasi ke panel aktif. Counter memakai panjang baris.
   */
  const [tab, setTab] = useState<"articles" | "categories">("articles");
  const tables = obj(ambil(obj(value), "tables"));
  const artikel = rows(ambil(tables, "kbArticles"));
  const kategori = rows(ambil(tables, "kbCategories"));
  const peta = petaKategori(kategori);
  const aksiArtikel = rowActions.kbArticles ?? [];
  const aksiKategori = rowActions.kbCategories ?? [];

  return (
    <>
      <div className="nh-dir-tabs" role="tablist" aria-label="Daftar basis pengetahuan">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "articles"}
          aria-current={tab === "articles" ? "true" : undefined}
          className={`nh-dir-tab${tab === "articles" ? " nh-is-active" : ""}`}
          onClick={() => setTab("articles")}
        >
          Artikel ({artikel.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "categories"}
          aria-current={tab === "categories" ? "true" : undefined}
          className={`nh-dir-tab${tab === "categories" ? " nh-is-active" : ""}`}
          onClick={() => setTab("categories")}
        >
          Kategori ({kategori.length})
        </button>
      </div>

      {/* `key={tab}` memasang ulang panel agar animasi masuk berjalan tiap ganti tab. */}
      <div className="nh-dir-tab-panel" key={tab}>
        {tab === "articles" ? (
          <>
            {/* Addendum 0022 — hint hanya bila ada Draf yang belum terbit. */}
            {artikel.some((a) => String(ambil(a, "status") ?? "") === "draft") ? (
              <p className="nh-note">{COPY.artikelDraftHint}</p>
            ) : null}
            <div className="nh-table-wrap">
            <table className="nh-data-table">
              <thead>
                <tr>
                  <th>Judul</th>
                  <th>Kategori</th>
                  <th>Status</th>
                  <th>Dilihat</th>
                  <th>Diperbarui</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {artikel.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="nh-muted">{COPY.artikelKosong}</td>
                  </tr>
                ) : (
                  artikel.map((article, i) => {
                    const status = lencanaArtikel(ambil(article, "status"));
                    const kategoriId = String(ambil(article, "category_id", "categoryId") ?? "");
                    const id = String(ambil(article, "id") ?? "");
                    const detailHref = `/app/kb/${encodeURIComponent(id)}`;
                    return (
                      <tr key={id || i}>
                        <td>
                          <a className="nh-linklike" href={detailHref}>
                            {teks(ambil(article, "title"))}
                          </a>
                        </td>
                        <td className="nh-cell-muted">{peta.get(kategoriId) ?? "—"}</td>
                        <td>{badge(status.label, status.tone)}</td>
                        <td>{angka(ambil(article, "view_count", "viewCount"))}</td>
                        <td className="nh-cell-muted">{tanggal(ambil(article, "updated_at", "updatedAt"))}</td>
                        <td className="nh-row-actions">
                          {/* Jalan eksplisit ke detail; Hapus dari `rowActions` tetap ada. */}
                          <a className="nh-btn-mini nh-dir-detail-btn" href={detailHref}>
                            Detail
                          </a>
                          {aksiRow(aksiArtikel, article)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            </div>
          </>
        ) : (
          <div className="nh-table-wrap">
            <table className="nh-data-table">
              <thead>
                <tr>
                  <th>Nama</th>
                  <th>Jumlah artikel</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {kategori.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="nh-muted">{COPY.kategoriKosong}</td>
                  </tr>
                ) : (
                  kategori.map((category, i) => (
                    <tr key={String(ambil(category, "id") ?? i)}>
                      <td>{teks(ambil(category, "name"))}</td>
                      <td>{hitungArtikel(artikel, String(ambil(category, "id") ?? ""))}</td>
                      <td className="nh-row-actions">{aksiRow(aksiKategori, category)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
