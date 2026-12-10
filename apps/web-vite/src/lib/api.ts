/**
 * Pemanggil API same-origin `/v1/*`. Semua secret (anon key, session secret,
 * PKCE verifier) HANYA ada di BE — FE tidak pernah mengirim atau menyimpannya.
 */
export type ApiResult<T> = { ok: boolean; status: number; data: T | null };

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(`/v1${path.startsWith("/") ? path : `/${path}`}`, {
      credentials: "same-origin",
      cache: "no-store",
      ...init,
      headers: {
        accept: "application/json",
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...(init.headers ?? {}),
      },
    });
    let data: T | null = null;
    try {
      data = (await res.json()) as T;
    } catch {
      /* response bukan JSON */
    }
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

/** A ported server action — identical FormData/JSON body, guard di BE. */
export type ActionResult<T = unknown> = {
  ok: boolean;
  status: number;
  result?: T;
  redirect?: string;
  revalidated?: string[];
  error?: { code: string; message: string };
};

export async function callAction<T = unknown>(
  domain: string,
  name: string,
  body: FormData | Record<string, unknown>,
): Promise<ActionResult<T>> {
  const isForm = body instanceof FormData;
  try {
    const res = await fetch(`/v1/actions/${domain}/${name}`, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      body: isForm ? body : JSON.stringify(body),
      headers: isForm ? { accept: "application/json" } : { "content-type": "application/json", accept: "application/json" },
    });
    const data = (await res.json().catch(() => null)) as Partial<ActionResult<T>> | null;
    return { ok: res.ok, status: res.status, ...(data ?? {}) };
  } catch {
    return { ok: false, status: 0, error: { code: "network", message: "Jaringan tidak tersedia." } };
  }
}

/** A ported RSC loader — every fetch is same-origin /v1, no DB in the FE. */
export async function getLoader<T>(
  path: string,
  init: RequestInit = {},
): Promise<{ ok: boolean; status: number; data: T | null }> {
  return apiFetch<T>(`/loaders${path.startsWith("/") ? path : `/${path}`}`, init);
}
