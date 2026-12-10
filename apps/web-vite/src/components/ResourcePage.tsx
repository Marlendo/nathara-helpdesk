import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "@tanstack/react-router";
import { getLoader } from "../lib/api";
import { ActionForm, resolveBind, type FormSpec } from "./ActionForm";
import { DataView } from "./DataView";

type Payload = { key?: string; data?: unknown; redirect?: string; error?: { message?: string } };

export type ResourcePageProps = {
  title: string;
  section?: string;
  description?: string;
  resourceKey: string;
  forms?: FormSpec[];
  /** Append route params (id / number / slug) to the loader query. */
  paramNames?: readonly string[];
};

/**
 * A formerly-stubbed route, now backed by a guarded BE loader plus the
 * original server actions. The FE only knows `/v1/*` URLs and plain data.
 */
export function ResourcePage({
  title,
  section,
  description,
  resourceKey,
  forms = [],
  paramNames = ["id", "slug", "number"],
}: ResourcePageProps) {
  const navigate = useNavigate();
  const search = useLocation({ select: (l) => l.searchStr });
  const params = useParams({ strict: false }) as Record<string, string | undefined>;
  const [payload, setPayload] = useState<Payload | null>(null);
  const [notice, setNotice] = useState("");

  const query = () => {
    const q = new URLSearchParams(search);
    for (const name of paramNames) {
      const value = params[name];
      if (value) q.set(name, value);
    }
    const suffix = q.toString();
    return suffix ? `?${suffix}` : "";
  };

  const load = useCallback(() => {
    setNotice("");
    getLoader<Payload>(`/resource/${resourceKey}${query()}`).then((res) => {
      if (res.status === 401) navigate({ to: "/login" });
      else if (res.status === 403) navigate({ to: "/403" });
      else if (res.ok && res.data) setPayload(res.data);
      else setNotice(res.data?.error?.message ?? "Data tidak dapat dimuat.");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resourceKey, search, JSON.stringify(params)]);

  useEffect(load, [load]);

  const data = payload?.data ?? payload;

  return (
    <section className="nh-page nh-resource">
      <p className="nh-eyebrow">{section ?? "Nathara HelpDesk"}</p>
      <h1>{title}</h1>
      {description ? <p className="nh-muted">{description}</p> : null}
      {notice ? <p className="nh-error" role="alert">{notice}</p> : null}

      {payload?.redirect ? (
        <p className="nh-note"><a href={payload.redirect}>Lanjut ke halaman berikutnya</a></p>
      ) : null}

      {payload ? <DataView value={data} /> : <p className="nh-muted">Memuat data…</p>}

      {forms.length > 0 ? (
        <div className="nh-data-forms">
          <h2 className="nh-forms-heading">Aksi</h2>
          <div className="nh-forms-grid">
            {forms.map((form, i) => (
              <ActionForm
                key={`${form.domain}/${form.name}/${i}`}
                form={form}
                values={(data ?? {}) as Record<string, unknown>}
                onDone={load}
              />
            ))}
          </div>
        </div>
      ) : null}

      <button type="button" className="nh-btn nh-btn-secondary nh-reload" onClick={load}>
        Muat ulang
      </button>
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
) {
  return () => (
    <ResourcePage
      title={title}
      section={section}
      description={description}
      resourceKey={resourceKey}
      forms={forms}
    />
  );
}

export { resolveBind };
