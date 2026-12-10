import { useState } from "react";
import { callAction } from "../lib/api";

export type FieldSpec = {
  name: string;
  label?: string;
  type?: "text" | "email" | "textarea" | "select" | "number" | "checkbox" | "file" | "hidden";
  options?: readonly string[];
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

export function ActionForm({
  form,
  values,
  onDone,
}: {
  form: FormSpec;
  values: Record<string, unknown>;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const fd = new FormData(event.currentTarget);
    const args: unknown[] = [];

    for (const field of form.fields) {
      if (field.type === "hidden" || field.type === "file") continue;
      const raw = field.bind ? resolveBind(values, field.bind) : field.value ?? "";
      args.push(raw);
    }

    let send: ReturnType<typeof callAction>;
    if (form.jsonField) {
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

    send.then((res) => {
      setBusy(false);
      if (!res.ok) {
        setMessage(res.error?.message ?? "Aksi gagal.");
        return;
      }
      setMessage("Tersimpan.");
      onDone();
      if (res.redirect) window.location.assign(res.redirect);
    });
  };

  const hidden = form.fields.filter((f) => f.type === "hidden");
  const visible = form.fields.filter((f) => f.type !== "hidden");

  return (
    <form className="nh-action-form" onSubmit={submit}>
      <h3 className="nh-action-title">{form.title}</h3>
      {hidden.map((field) => (
        <input
          key={field.name}
          type="hidden"
          name={field.name}
          value={field.bind ? resolveBind(values, field.bind) : (field.value ?? "")}
          readOnly
        />
      ))}
      {visible.map((field) => {
        const initial = field.bind ? resolveBind(values, field.bind) : (field.value ?? "");
        if (field.type === "textarea") {
          return (
            <label key={field.name}>
              <span>{field.label ?? field.name}</span>
              <textarea name={field.name} required={field.required} defaultValue={initial} />
            </label>
          );
        }
        if (field.type === "select") {
          return (
            <label key={field.name}>
              <span>{field.label ?? field.name}</span>
              <select name={field.name} defaultValue={initial}>
                {(field.options ?? []).map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            </label>
          );
        }
        if (field.type === "checkbox") {
          return (
            <label key={field.name} className="nh-check">
              <input name={field.name} type="checkbox" value={field.value ?? "1"} defaultChecked={initial === (field.value ?? "1")} />
              <span>{field.label ?? field.name}</span>
            </label>
          );
        }
        return (
          <label key={field.name}>
            <span>{field.label ?? field.name}</span>
            <input
              name={field.name}
              type={field.type ?? "text"}
              required={field.required}
              multiple={field.multiple}
              defaultValue={field.type === "file" ? undefined : initial}
            />
          </label>
        );
      })}
      <button type="submit" className="nh-btn nh-btn-primary" disabled={busy}>
        {busy ? "Menyimpan…" : (form.submit ?? "Simpan")}
      </button>
      {message ? <p className="nh-action-msg" role="status">{message}</p> : null}
    </form>
  );
}
