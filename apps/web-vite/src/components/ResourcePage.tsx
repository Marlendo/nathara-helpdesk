import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate, useParams } from "@tanstack/react-router";
import { getLoader } from "../lib/api";
import { ActionForm, resolveBind, type FormSpec } from "./ActionForm";
import { DataView, type Row, type RowAction } from "./DataView";
import { Modal } from "./Modal";
import { SharedPageHeader } from "./SharedPageHeader";

type Payload = { key?: string; data?: unknown; redirect?: string; error?: { message?: string } };

/**
 * Kontrak BE: `/v1/loaders/resource/<key>`. Key TIDAK boleh kosong — jika kosong,
 * BE menjawab 404 dan halaman terjebak pada "Memuat data…". Turunkan key dari
 * path bila prop salah, dan selalu kirim parameter rute sebagai query.
 */
function resolveLoaderKey(resourceKey: string | undefined, pathname: string): string {
  const key = (resourceKey ?? "").trim().replace(/^\/+|\/+$/g, "");
  if (key) return key;
  if (/^\/user\/desk(\/|$)/.test(pathname)) {
    return `portal${pathname.replace(/^\/user(?=\/|$)/, "").replace(/\/+$/, "")}`;
  }
  return pathname.replace(/^\/app\/?/, "").replace(/^\/+|\/+$/g, "");
}

/** Pesan tetap generik: TIDAK menampilkan teks error mentah / identitas pengguna. */
function loadErrorMessage(status: number): string {
  if (status === 404) return "Data untuk halaman ini tidak tersedia.";
  if (status === 0) return "Data gagal dimuat. Periksa koneksi lalu muat ulang.";
  return "Data gagal dimuat. Coba muat ulang.";
}

/** Form create = tidak ada bind/ID wajib; tampil sebagai tombol primer di header. */
export function isCreateForm(form: FormSpec): boolean {
  return !form.fields.some(
    (f) =>
      f.bind ||
      // Addendum 0021: select kategori dinamis BERNAMA `categoryId` tetapi
      // dipilih dari opsi, bukan ID yang diketik — tetap form create.
      (f.required && !f.optionsFrom && /id$/i.test(f.name)),
  );
}

type Active = { form: FormSpec; row?: Row; title: string; create: boolean };

function modalTitle(form: FormSpec, create: boolean): string {
  if (create) return form.buttonLabel ?? `+ ${form.title}`;
  if (form.confirm) return `${form.title} (konfirmasi)`;
  const hasInput = form.fields.some((f) => f.type !== "hidden");
  return hasInput ? `Ubah ${form.title}` : form.title;
}

export type ResourceChrome = "generic" | "modal-per-row" | "inline";

/**
 * Kontrol halaman untuk renderer khusus (`renderData`). `reload` memuat ulang
 * loader halaman ini — dipakai modal milik renderer (mis. modal "Ubah artikel"
 * di `/app/kb/$id`) agar setelah simpan sukses modal tutup dan artikel terbaru
 * tampil, tanpa navigasi/URL apa pun.
 */
export type ResourceRenderControls = {
  reload: () => void;
};

export type ResourcePageProps = {
  title: string;
  section?: string;
  description?: string;
  resourceKey: string;
  forms?: FormSpec[];
  /** Append route params (id / number / slug) to the loader query. */
  paramNames?: readonly string[];
  /** addendum 0017: pola penempatan form. Default = generik (settings). */
  chrome?: ResourceChrome;
  /**
   * Addendum 0019: renderer data khusus (`/app/desk`). Bila tidak diberikan,
   * DataView generik tetap dipakai semua rute lain. Header, guard, loader,
   * `rowActions` dan modal-per-row TIDAK berubah.
   */
  renderData?: (
    value: unknown,
    rowActions: Record<string, RowAction[]>,
    controls: ResourceRenderControls,
  ) => ReactNode;
  /**
   * Opsi header bersama (4 halaman: desk/contacts/organizations/kb). Bila true,
   * eyebrow dan `.nh-inbox-head` diganti `SharedPageHeader` — judul + sub kiri,
   * tombol create kanan. Rute lain memakai header generik apa adanya.
   */
  sharedHeader?: boolean;
};

/**
 * A formerly-stubbed route, now backed by a guarded BE loader plus the
 * original server actions. The FE only knows `/v1/*` URLs and plain data.
 *
 * `chrome="modal-per-row"` (4 rute addendum 0017): blok "Aksi" bawah DIHAPUS,
 * create → tombol primer header + modal, update/hapus → tombol per baris,
 * konfirmasi destruktif → modal kecil bertone merah.
 */
export function ResourcePage({
  title,
  section,
  description,
  resourceKey,
  forms = [],
  paramNames = ["id", "slug", "number"],
  chrome = "generic",
  renderData,
  sharedHeader = false,
}: ResourcePageProps) {
  const navigate = useNavigate();
  const search = useLocation({ select: (l) => l.searchStr });
  const pathname = useLocation({ select: (l) => l.pathname });
  const params = useParams({ strict: false }) as Record<string, string | undefined>;
  const loaderKey = resolveLoaderKey(resourceKey, pathname);
  const [payload, setPayload] = useState<Payload | null>(null);
  const [notice, setNotice] = useState("");
  const [active, setActive] = useState<Active | null>(null);
  /** Addendum 0018: `{id}` dari create → `?selected=<id>` + detail terpilih. */
  const selectedRef = useRef<string | null>(null);

  const query = (selected?: string | null) => {
    const q = new URLSearchParams(search);
    for (const name of paramNames) {
      const value = params[name];
      if (value) q.set(name, value);
    }
    const id = selected ?? selectedRef.current;
    if (id) q.set("selected", id);
    const suffix = q.toString();
    return suffix ? `?${suffix}` : "";
  };

  const load = useCallback((selected?: string | null) => {
    if (selected) {
      selectedRef.current = selected;
      const url = new URL(window.location.href);
      url.searchParams.set("selected", selected);
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    setNotice("");
    getLoader<Payload>(`/resource/${loaderKey}${query(selected)}`, { signal: controller.signal })
      .then((res) => {
        if (res.status === 401) {
          navigate({ to: "/login" });
          return;
        }
        if (res.status === 403) {
          navigate({ to: "/403" });
          return;
        }
        if (res.ok && res.data) {
          setPayload(res.data);
          return;
        }
        setPayload(null);
        setNotice(loadErrorMessage(res.status));
      })
      .catch(() => {
        setPayload(null);
        setNotice(loadErrorMessage(0));
      })
      .finally(() => clearTimeout(timer));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaderKey, search, JSON.stringify(params), navigate]);

  useEffect(() => { load(); }, [load]);

  const data = payload?.data ?? payload;
  const values = (data ?? {}) as Record<string, unknown>;
  const createForms = chrome === "modal-per-row" ? forms.filter(isCreateForm) : [];
  const rowForms = chrome === "modal-per-row" ? forms.filter((f) => !isCreateForm(f)) : [];
  const hasCreateButton = createForms.length > 0;

  const rowActions: Record<string, RowAction[]> = {};
  for (const form of rowForms) {
    if (!form.table) continue;
    const bucket = rowActions[form.table] ?? [];
    bucket.push({
      key: `${form.domain}/${form.name}`,
      label: form.rowLabel ?? form.submit ?? form.title,
      tone: form.confirm ? "dang" : undefined,
      // Addendum 0022: satu tombol per baris — publish hanya di Draf,
      // nonaktifkan hanya di Terbit (R3: key sama, predicate beda).
      hidden: form.visibleWhen
        ? (row: Row) => resolveBind(row, form.visibleWhen!.path) !== form.visibleWhen!.equals
        : undefined,
      onClick: (row: Row) =>
        setActive({ form, row, title: modalTitle(form, false), create: false }),
    });
    rowActions[form.table] = bucket;
  }

  // Tombol create dipakai dua-duanya: header generik (rute lain) dan header
  // bersama (4 halaman). Satu sumber render agar perilaku modal tidak beda.
  const createButtons = createForms.map((form) => (
    <button
      key={`${form.domain}/${form.name}`}
      type="button"
      className="nh-btn nh-btn-primary"
      onClick={() => setActive({ form, title: modalTitle(form, true), create: true })}
    >
      {form.buttonLabel ?? `+ ${form.title}`}
    </button>
  ));

  return (
    <section className="nh-page nh-resource">
      {sharedHeader ? (
        <SharedPageHeader
          title={title}
          description={description}
          actions={createButtons.length ? createButtons : undefined}
        />
      ) : (
        <div className={hasCreateButton ? "nh-inbox-head" : undefined}>
          <p className="nh-eyebrow">{section ?? "Nathara HelpDesk"}</p>
          <h1>{title}</h1>
          {description ? <p className="nh-muted">{description}</p> : null}
          {hasCreateButton ? <span className="nh-head-spacer" /> : null}
          {createButtons}
        </div>
      )}
      {notice ? <p className="nh-error" role="alert">{notice}</p> : null}

      {payload?.redirect ? (
        <p className="nh-note"><a href={payload.redirect}>Lanjut ke halaman berikutnya</a></p>
      ) : payload ? (
        renderData ? (
          renderData(data, rowActions, { reload: () => load() })
        ) : (
          <DataView value={data} rowActions={rowActions} />
        )
      ) : notice ? null : (
        <p className="nh-muted">Memuat data…</p>
      )}

      {/* Form `modal: true` dilewati di semua chrome otomatis: ia dirender
          renderer khusus sebagai modal (mis. "Ubah artikel"), bukan inline. */}
      {chrome === "generic" && forms.length > 0 ? (
        <div className="nh-data-forms">
          <h2 className="nh-forms-heading">Aksi</h2>
          <div className="nh-forms-grid">
            {forms.filter((form) => !form.modal).map((form, i) => (
              <ActionForm
                key={`${form.domain}/${form.name}/${i}`}
                form={form}
                values={values}
                onDone={load}
              />
            ))}
          </div>
        </div>
      ) : null}

      {chrome === "inline" && forms.length > 0 ? (
        <div className="nh-inline-forms">
          {forms
            .filter(
              (form) =>
                !form.modal &&
                (!form.visibleWhen ||
                  resolveBind(values, form.visibleWhen.path) === form.visibleWhen.equals),
            )
            .map((form, i) => (
              <ActionForm
                key={`${form.domain}/${form.name}/${i}`}
                form={form}
                values={values}
                onDone={load}
              />
            ))}
        </div>
      ) : null}

      <button type="button" className="nh-btn nh-btn-secondary nh-reload" onClick={() => load()}>
        Muat ulang
      </button>

      {active ? (
        <Modal
          title={active.title}
          tone={active.form.confirm ? "dang" : undefined}
          onClose={() => setActive(null)}
        >
          <ActionForm
            form={active.form}
            values={values}
            row={active.row}
            onDone={load}
            onCancel={() => setActive(null)}
            hideTitle
            focusOnMount
          />
        </Modal>
      ) : null}

    </section>
  );
}

/** Convenience factory used by the route tree. */
export function resourcePage(
  title: string,
  resourceKey: string,
  section?: string,
  forms?: FormSpec[],
  description?: string,
  chrome?: ResourceChrome,
  sharedHeader?: boolean,
) {
  return () => (
    <ResourcePage
      title={title}
      section={section}
      description={description}
      resourceKey={resourceKey}
      forms={forms}
      chrome={chrome}
      sharedHeader={sharedHeader}
    />
  );
}

export { resolveBind };
