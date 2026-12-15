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
import {
  deskTierDrafts,
  deskTiersForApp,
  planDeskAppTiers,
  type DeskTierDraft,
} from "../lib/desk-tiers";
import { useToast } from "./ToastStack";

export type FieldSpec = {
  name: string;
  label?: string;
  type?: "text" | "email" | "textarea" | "select" | "number" | "checkbox" | "file" | "hidden" | "tiers";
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

/** ID tidak boleh diketik ulang: ambil dari baris yang diklik (§3.1). */
const NO_ROW_FALLBACK = new Set(["sourceId"]);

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
  if (
    row &&
    field.name.endsWith("Id") &&
    !NO_ROW_FALLBACK.has(field.name) &&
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
  // Editor tier (field type "tiers", khusus modal Ubah layanan /app/desk):
  // baseline = tier tersimpan dari payload loader untuk baris yang dibuka;
  // draft awal = tier tersimpan, atau satu baris "Standar" bila belum ada.
  const [existingTiers] = useState(() =>
    deskTiersForApp(
      (values.tables as Record<string, unknown> | undefined)?.deskAppTiers,
      row?.id !== undefined && row?.id !== null ? String(row.id) : "",
    ),
  );
  const [tierDrafts, setTierDrafts] = useState<DeskTierDraft[]>(() => deskTierDrafts(existingTiers));
  const [tierRowErrors, setTierRowErrors] = useState<Record<number, string>>({});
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

    // Field `tiers` (modal Ubah layanan): validasi planner dulu, lalu
    // `setTiersAction` (BE existing) SEBELUM update layanan — layanan yang
    // diubah jadi Tampil tidak pernah singgah di state "Tampil tanpa tier".
    // Toast hijau hanya bila SEMUA panggilan `result.ok === true` (anti-palsu);
    // kegagalan di tengah jalan dilaporkan apa adanya, modal tetap terbuka.
    if (form.fields.some((f) => f.type === "tiers") && form.idPatchArgs) {
      const idField = form.fields.find((f) => f.type === "hidden");
      const id = idField ? String(fd.get(idField.name) ?? initialFor(idField, values, row)) : "";
      const patch: Record<string, unknown> = {};
      for (const field of form.fields) {
        if (field.type === "hidden" || field.type === "file" || field.type === "tiers") continue;
        const raw = String(fd.get(field.name) ?? initialFor(field, values, row));
        patch[field.name] = field.boolean ? raw === "true" || raw === "Tampil" : raw;
      }
      const plan = planDeskAppTiers({
        visible: patch.visible === true,
        existing: existingTiers,
        drafts: tierDrafts,
      });
      if (!plan.ok) {
        setTierRowErrors(plan.rowErrors);
        setFieldErrors({ tiers: plan.summary });
        setSummary(COPY.summary(1));
        const firstIdx = Math.min(...Object.keys(plan.rowErrors).map(Number));
        const input = element.querySelector<HTMLElement>(`[data-tier-name-index="${firstIdx}"]`);
        if (input) input.focus();
        return;
      }
      setBusy(true);
      setMessage("");
      setTierRowErrors({});
      void (async () => {
        let tiersSaved = false;
        if (plan.tiersChanged) {
          const resTiers = await callAction(form.domain, "setTiersAction", {
            __args: [id, plan.tiers],
          });
          const outTiers = normalizeActionResult(resTiers, {
            failureMessage: COPY.tierSaveFail,
            permissionMessage: form.permissionMessage,
          });
          if (outTiers.failed) {
            setBusy(false);
            setMessage(outTiers.message);
            setFieldErrors({ tiers: outTiers.message });
            toast(outTiers.message, "dang");
            return;
          }
          tiersSaved = true;
        }
        const res = await callAction(form.domain, form.name, { __args: [id, patch] });
        setBusy(false);
        const outcome = normalizeActionResult(res, form);
        if (outcome.failed) {
          const msg = tiersSaved ? COPY.tiersSavedAppFail : outcome.message;
          setMessage(msg);
          const field = outcome.field;
          if (field) setFieldErrors((prev) => ({ ...prev, [field]: outcome.message }));
          toast(msg, "dang");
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
      })();
      return;
    }

    setBusy(true);
    setMessage("");
    const args: unknown[] = [];
    for (const field of form.fields) {
      if (field.type === "hidden" || field.type === "file" || field.type === "tiers") continue;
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
        if (field.type === "hidden" || field.type === "file" || field.type === "tiers") continue;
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

  const updateTier = (i: number, patch: Partial<DeskTierDraft>) => {
    setTierDrafts((cur) => cur.map((d, j) => (j === i ? { ...d, ...patch } : d)));
    setTierRowErrors((prev) => {
      if (!(i in prev)) return prev;
      const next = { ...prev };
      delete next[i];
      return next;
    });
  };
  const moveTier = (i: number, dir: -1 | 1) => {
    setTierDrafts((cur) => {
      const j = i + dir;
      const a = cur[i];
      const b = cur[j];
      if (!a || !b) return cur;
      const next = [...cur];
      next[i] = b;
      next[j] = a;
      return next;
    });
  };
  const removeTier = (i: number) => setTierDrafts((cur) => cur.filter((_, j) => j !== i));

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

        if (field.type === "tiers") {
          return (
            <fieldset key={field.name} id={`${uid}-${field.name}`} className="nh-tiers-field">
              <legend>{field.label ?? "Tingkat akses"}</legend>
              <p className="nh-muted">
                Urutan mengikuti urutan baris. Biaya bulanan dalam rupiah (kosong = 0).
                Layanan yang Tampil wajib minimal 1 tingkat akses.
              </p>
              {tierDrafts.map((draftTier, i) => {
                const rowError = tierRowErrors[i] ?? "";
                const rowLabel = draftTier.name.trim() || `baris ${i + 1}`;
                return (
                  <div className="nh-tier-row" key={draftTier.id ?? i}>
                    <span className="nh-tier-pos" aria-label={`Urutan ${i + 1}`}>{i + 1}</span>
                    <label>
                      <span>Nama *</span>
                      <input
                        name={`tierName-${i}`}
                        data-tier-name-index={i}
                        value={draftTier.name}
                        onChange={(e) => updateTier(i, { name: e.target.value })}
                        aria-invalid={rowError ? true : undefined}
                        aria-label={`Nama tingkat akses ${i + 1}`}
                      />
                    </label>
                    <label>
                      <span>Biaya bulanan (Rp)</span>
                      <input
                        name={`tierCost-${i}`}
                        inputMode="decimal"
                        placeholder="0"
                        value={draftTier.cost}
                        onChange={(e) => updateTier(i, { cost: e.target.value })}
                        aria-invalid={rowError ? true : undefined}
                        aria-label={`Biaya bulanan tingkat akses ${i + 1} (rupiah)`}
                      />
                    </label>
                    <label className="nh-check">
                      <input
                        name={`tierPrivileged-${i}`}
                        type="checkbox"
                        checked={draftTier.privileged}
                        onChange={(e) => updateTier(i, { privileged: e.target.checked })}
                        aria-label={`Istimewa untuk tingkat akses ${i + 1}`}
                      />
                      <span>Istimewa</span>
                    </label>
                    <label>
                      <span>Grup eksternal</span>
                      <input
                        name={`tierGroup-${i}`}
                        placeholder="Opsional"
                        value={draftTier.externalGroup}
                        onChange={(e) => updateTier(i, { externalGroup: e.target.value })}
                        aria-label={`Grup eksternal tingkat akses ${i + 1}`}
                      />
                    </label>
                    <span className="nh-tier-actions">
                      <button
                        type="button"
                        className="nh-btn-mini"
                        disabled={i === 0}
                        onClick={() => moveTier(i, -1)}
                        aria-label={`Pindah ${rowLabel} ke atas`}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="nh-btn-mini"
                        disabled={i === tierDrafts.length - 1}
                        onClick={() => moveTier(i, 1)}
                        aria-label={`Pindah ${rowLabel} ke bawah`}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="nh-btn-mini nh-tone-dang"
                        onClick={() => removeTier(i)}
                        aria-label={`Hapus tingkat akses ${rowLabel}`}
                      >
                        Hapus
                      </button>
                    </span>
                    {rowError ? (
                      <p className="nh-field-error" role="alert">{rowError}</p>
                    ) : null}
                  </div>
                );
              })}
              <button
                type="button"
                className="nh-btn nh-btn-secondary"
                onClick={() =>
                  setTierDrafts((cur) => [
                    ...cur,
                    { name: "", cost: "", privileged: false, externalGroup: "" },
                  ])
                }
              >
                + Tambah tingkat akses
              </button>
              {error ? (
                <p id={errorId} className="nh-field-error" role="alert">{error}</p>
              ) : null}
            </fieldset>
          );
        }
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
