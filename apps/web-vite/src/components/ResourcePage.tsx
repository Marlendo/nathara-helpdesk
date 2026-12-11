import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "@tanstack/react-router";
import { getLoader } from "../lib/api";
import { ActionForm, resolveBind, type FormSpec } from "./ActionForm";
import { DataView } from "./DataView";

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
  const pathname = useLocation({ select: (l) => l.pathname });
  const params = useParams({ strict: false }) as Record<string, string | undefined>;
  const loaderKey = resolveLoaderKey(resourceKey, pathname);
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
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    setNotice("");
    getLoader<Payload>(`/resource/${loaderKey}${query()}`, { signal: controller.signal })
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
      ) : payload ? (
        <DataView value={data} />
      ) : notice ? null : (
        <p className="nh-muted">Memuat data…</p>
      )}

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
