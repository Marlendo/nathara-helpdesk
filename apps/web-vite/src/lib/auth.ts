/**
 * Guard tipis client. Guard SEJATI ada di BE Hono (default-deny admin/HELPDESK).
 * FE hanya menerjemahkan 401 → /login?next= dan 403 → /403.
 * TIDAK menyimpan token/code/verifier di localStorage/sessionStorage.
 */
export type MeResponse = {
  agent: { id: string; email: string; name: string; role: string };
  workspace: { slug: string; name: string };
  session: { id: string };
};

export type MeResult = { status: number; me?: MeResponse };

export async function fetchMe(): Promise<MeResult> {
  try {
    const res = await fetch("/v1/auth/me", {
      credentials: "same-origin",
      headers: { accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return { status: res.status };
    return { status: res.status, me: (await res.json()) as MeResponse };
  } catch {
    return { status: 0 };
  }
}
