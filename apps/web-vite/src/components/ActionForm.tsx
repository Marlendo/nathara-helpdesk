import { useEffect, useRef, useState, type FormEvent } from "react";
import { callAction } from "../lib/api";
import {
  actionFieldError,
  COPY,
  fileError,
  focusFirstError,
  normalizeActionResult,
  type FieldErrors,
} from "../lib/form-copy";
import { useToast } from "./ToastStack";

export type FieldSpec = {
  name: string;
  label?: string;
  type?: "text" | "email" | "textarea" | "select" | "number" | "checkbox" | "file" | "hidden";
  options?: readonly string[];
  /** Addendum 0019: nilai nyata tiap opsi select (label ≠ value, mis. Tampil → true). */
  values?: readonly string[];
  /** Addendum 0019: kirim nilai field sebagai boolean (bukan string). */
  boolean?: boolean;
  /**
   * Addendum 0021: opsi select diambil dari array di payload loader,
   * mis. "tables.kbCategories". Tanpa ini, select statis perilaku lama persis.
   */
  optionsFrom?: string;
  /** Kunci label tiap opsi dinamis (default "name"). */
  optionLabel?: string;
  /** Kunci value tiap opsi dinamis (default "id"). */
  optionValue?: string;
  value?: string;
  bind?: string;
  required?: boolean;
  multiple?: boolean;
};

export type FormSpec = {
  domain: string;
  name: string;
  title: string;
  fields: FieldSpec[];
  submit?: string;
  /** Send the fields as a positional argument array for multi-arg actions. */
  jsonArgs?: boolean;
  /** Parse this field's JSON text and send it as the action's object argument. */
  jsonField?: string;
  /** Loader-bundle table whose rows get an "Aksi" button (addendum 0017). */
  table?: string;
  /** Label for the header primer button (create forms). */
  buttonLabel?: string;
  /** Short label for the per-row "Aksi" button. */
  rowLabel?: string;
  /** Toast copy — verbatim from addendum 0017 §5. */
  successMessage?: string;
  failureMessage?: string;
  /** Addendum 0018: copy aman bila BE menolak karena izin (desk manage). */
  permissionMessage?: string;
  /** Addendum 0018: auto-seleksi detail dari `{ id }` (organisasi baru). */
  selectCreated?: boolean;
  /** Destruktif: konfirmasi di modal kecil dengan tone merah. */
  confirm?: boolean;
  /**
   * Form dibuka sebagai modal lewat state tombol di renderer khusus
   * (mis. "Ubah artikel" di `/app/kb/$id`) — BUKAN dirender inline oleh
   * ResourcePage dan BUKAN lewat URL/query. Renderer pemilik modal yang
   * me-render `<Modal>` + `<ActionForm>` untuk form ini.
   */
  modal?: boolean;
  /**
   * Addendum 0022: tampil hanya bila nilai di `path` sama dengan `equals`.
   * Row action: dievaluasi terhadap baris. Inline: terhadap payload loader.
   */
  visibleWhen?: { path: string; equals: string };
  /**
   * Addendum 0019: aksi `object` multi-arg (`updateAppAction(appId, patch)`).
   * Field hidden pertama = arg 0, semua field tampil = arg 1 (objek patch).
   * Dikirim sebagai `{__args:[id, patch]}` — kontrak bridge yang sudah ada.
   */
  idPatchArgs?: boolean;
};

/** Resolve `detail.contact.id` against a loader payload. */
export function resolveBind(root: unknown, path: string | undefined): string {
  if (!path) return "";
  let value: unknown = root;
  for (const part of path.split(".")) {
    if (value === null || value === undefined || typeof value !== "object") return "";
    value = (value as Record<string, unknown>)[part];
  }
  return value === null || value === undefined ? "" : String(value);
}

/** Ambil array baris dari path payload (dipakai `optionsFrom`, addendum 0021). */
function barisDari(root: unknown, path: string): Record<string, unknown>[] {
  let value: unknown = root;
  for (const part of path.split(".")) {
    if (value === null || value === undefined || typeof value !== "object") return [];
    value = (value as Record<string, unknown>)[part];
  }
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is Record<string, unknown> =>
      typeof item === "object" && item !== null && !Array.isArray(item),
  );
}

function initialFor(
  field: FieldSpec,
  values: Record<string, unknown>,
  row: Record<string, unknown> | undefined,
): string {
  if (field.bind) {
    if (row) {
      const leaf = field.bind.split(".").at(-1) ?? "";
      const fromRow = row[leaf];
      if (fromRow !== undefined && fromRow !== null) return String(fromRow);
    }
    return resolveBind(values, field.bind);
  }
  if (row && Object.prototype.hasOwnProperty.call(row, field.name)) {
    const value = row[field.name];
    if (value !== undefined && value !== null) return String(value);
  }
  // ID tidak boleh diketik ulang: ambil dari baris yang diklik (§3.1).
  if (
    row &&
    field.name.endsWith("Id") &&
    row.id !== undefined &&
    row.id !== null
  ) {
    return String(row.id);
  }
  return field.value ?? "";
}

export function ActionForm({
  form,
  values,
  onDone,
  onCancel,
  row,
  hideTitle = false,
  focusOnMount = false,
}: {
  form: FormSpec;
  values: Record<string, unknown>;
  /** Dipanggil setelah sukses; `createdId` dari `{id}` dipakai untuk `?selected=`. */
  onDone: (createdId?: string) => void;
  onCancel?: () => void;
  row?: Record<string, unknown>;
  hideTitle?: boolean;
  focusOnMount?: boolean;
}) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [summary, setSummary] = useState("");
  const formRef = useRef<HTMLFormElement | null>(null);
  const refs = useRef<Record<string, HTMLElement | null>>({});
  const uid = useRef(`af${Math.random().toString(36).slice(2, 9)}`).current;

  useEffect(() => {
    if (!focusOnMount) return;
    const first = form.fields.find((f) => f.type !== "hidden" && f.type !== "file");
    if (!first) return;
    refs.current[first.name]?.focus();
  }, [focusOnMount, form.fields]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const element = event.currentTarget;
    const fd = new FormData(element);
    const errors: FieldErrors = {};

    for (const field of form.fields) {
      if (field.type === "hidden") continue;
      if (field.type === "file") {
        const input = element.elements.namedItem(field.name);
        const error = fileError(input instanceof HTMLInputElement ? input.files : null);
        if (error) errors[field.name] = error;
        continue;
      }
      const error = actionFieldError(field, String(fd.get(field.name) ?? ""));
      if (error) errors[field.name] = error;
    }

    setFieldErrors(errors);
    const count = Object.keys(errors).length;
    setSummary(count > 1 ? COPY.summary(count) : "");
    if (count > 0) {
      focusFirstError(errors, element);
      return;
    }

    setBusy(true);
    setMessage("");
    const args: unknown[] = [];
    for (const field of form.fields) {
      if (field.type === "hidden" || field.type === "file") continue;
      if (field.type === "checkbox") {
        args.push(fd.has(field.name) ? (field.value ?? "1") : "");
        continue;
      }
      const value = fd.get(field.name);
      args.push(value === null ? initialFor(field, values, row) : String(value));
    }

    let send: ReturnType<typeof callAction>;
    if (form.idPatchArgs) {
      const idField = form.fields.find((f) => f.type === "hidden");
      const id = idField ? String(fd.get(idField.name) ?? initialFor(idField, values, row)) : "";
      const patch: Record<string, unknown> = {};
      for (const field of form.fields) {
        if (field.type === "hidden" || field.type === "file") continue;
        const raw = String(fd.get(field.name) ?? initialFor(field, values, row));
        patch[field.name] = field.boolean ? raw === "true" || raw === "Tampil" : raw;
      }
      send = callAction(form.domain, form.name, { __args: [id, patch] });
    } else if (form.jsonField) {
      let body: Record<string, unknown> = {};
      try {
        body = JSON.parse(String(fd.get(form.jsonField) ?? "{}")) as Record<string, unknown>;
      } catch {
        body = {};
      }
      send = callAction(form.domain, form.name, body);
    } else if (form.jsonArgs) {
      send = callAction(form.domain, form.name, { __args: args });
    } else {
      send = callAction(form.domain, form.name, fd);
    }

    void send.then((res) => {
      setBusy(false);
      // R1: HTTP 200 + `result.ok === false` (DeskActionResult) HARUS merah.
      const outcome = normalizeActionResult(res, form);
      if (outcome.failed) {
        setMessage(outcome.message);
        const field = outcome.field;
        if (field) setFieldErrors((prev) => ({ ...prev, [field]: outcome.message }));
        toast(outcome.message, "dang");
        return;
      }
      setMessage("");
      setFieldErrors({});
      setSummary("");
      formRef.current?.reset();
      toast(form.successMessage ?? COPY.genericOk, "ok");
      onDone(outcome.createdId);
      if (res.redirect) window.location.assign(res.redirect);
      else onCancel?.();
    });
  };


  const hidden = form.fields.filter((f) => f.type === "hidden");
  const visible = form.fields.filter((f) => f.type !== "hidden");
  const summaryKeys = Object.keys(fieldErrors);

  return (
    <form ref={formRef} className="nh-action-form" onSubmit={submit} noValidate>
      {!hideTitle ? <h3 className="nh-action-title">{form.title}</h3> : null}
      {summary ? (
        <p className="nh-form-summary" role="alert">
          {summary}{" "}
          {summaryKeys.map((key) => (
            <a key={key} href={`#${uid}-${key}`}>#{key}</a>
          ))}
        </p>
      ) : null}
      {hidden.map((field) => (
        <input
          key={field.name}
          type="hidden"
          name={field.name}
          value={initialFor(field, values, row)}
          readOnly
        />
      ))}
      {visible.map((field) => {
        const initial = initialFor(field, values, row);
        const error = fieldErrors[field.name] ?? "";
        const errorId = `${uid}-${field.name}-err`;
        const invalid = error ? true : undefined;
        const describedBy = error ? errorId : undefined;
        const setRef = (el: HTMLElement | null) => {
          refs.current[field.name] = el;
        };
        const fieldError = error ? (
          <p id={errorId} className="nh-field-error" role="alert">{error}</p>
        ) : null;

        if (field.type === "textarea") {
          return (
            <label key={field.name} id={`${uid}-${field.name}`}>
              <span>{field.label ?? field.name}</span>
              <textarea
                ref={setRef}
                name={field.name}
                required={field.required}
                defaultValue={initial}
                aria-invalid={invalid}
                aria-describedby={describedBy}
              />
              {fieldError}
            </label>
          );
        }
        if (field.type === "select") {
          // Addendum 0019: opsi boleh punya label UI dan value BE berbeda.
          let labels: readonly string[] = field.options ?? [];
          let raws: readonly string[] = field.values ?? labels;
          if (field.optionsFrom) {
            // Addendum 0021: opsi dinamis dari payload loader (mis. kategori KB).
            const labelKey = field.optionLabel ?? "name";
            const valueKey = field.optionValue ?? "id";
            const pasangan = barisDari(values, field.optionsFrom)
              .map((item) => ({
                label: String(item[labelKey] ?? ""),
                value: String(item[valueKey] ?? ""),
              }))
              .filter((item) => item.label && item.value);
            labels = pasangan.map((item) => item.label);
            raws = pasangan.map((item) => item.value);
          }
          const index = raws.indexOf(initial);
          // Select dinamis: defaultValue HARUS salah satu `value` option agar
          // FormData selalu berisi categoryId (validasi required + anti no-op).
          // Select statis: NOL perubahan — pakai label seperti addendum 0019.
          const selected = field.optionsFrom
            ? (raws[index >= 0 ? index : 0] ?? "")
            : (index >= 0 ? labels[index] ?? initial : initial);
          return (
            <label key={field.name} id={`${uid}-${field.name}`}>
              <span>{field.label ?? field.name}</span>
              <select
                ref={setRef}
                name={field.name}
                defaultValue={selected}
                aria-invalid={invalid}
                aria-describedby={describedBy}
              >
                {labels.map((label, i) => {
                  const value = raws[i] ?? label;
                  return (
                    <option key={field.optionsFrom ? `${value}-${i}` : label} value={value}>{label}</option>
                  );
                })}
              </select>
              {fieldError}
            </label>
          );
        }
        if (field.type === "checkbox") {
          return (
            <label key={field.name} className="nh-check" id={`${uid}-${field.name}`}>
              <input
                ref={setRef}
                name={field.name}
                type="checkbox"
                value={field.value ?? "1"}
                defaultChecked={initial === (field.value ?? "1")}
              />
              <span>{field.label ?? field.name}</span>
              {fieldError}
            </label>
          );
        }
        return (
          <label key={field.name} id={`${uid}-${field.name}`}>
            <span>{field.label ?? field.name}</span>
            <input
              ref={setRef}
              name={field.name}
              type={field.type ?? "text"}
              required={field.required}
              multiple={field.multiple}
              defaultValue={field.type === "file" ? undefined : initial}
              aria-invalid={invalid}
              aria-describedby={describedBy}
            />
            {fieldError}
          </label>
        );
      })}
      <div className="nh-form-foot">
        {onCancel ? (
          <button type="button" className="nh-btn nh-btn-secondary" onClick={onCancel}>Batal</button>
        ) : null}
        <button type="submit" className="nh-btn nh-btn-primary" disabled={busy}>
          {busy ? "Menyimpan…" : (form.submit ?? "Simpan")}
        </button>
      </div>
      {message ? <p className="nh-error" role="alert">{message}</p> : null}
    </form>
  );
}
