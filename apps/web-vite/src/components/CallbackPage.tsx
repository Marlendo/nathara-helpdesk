import { useEffect } from "react";

/**
 * /auth/callback — client route TIPIS (SA-0010 §4).
 * Kode + state dikirim ke BE (`POST /v1/auth/exchange`) yang memegang verifier
 * di cookie httpOnly. Token/code/verifier TIDAK disimpan di browser dan
 * TIDAK dicetak ke log. Query sensitif dibuang segera via replaceState.
 */
export function CallbackPage() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code") ?? "";
    const state = params.get("state") ?? "";
    const error = params.get("error") ?? "";
    // Buang ?code&state dari URL & history SEGERA (R8).
    window.history.replaceState({}, document.title, "/auth/callback");

    // reason berkode dari BE (details.reason) — dipakai untuk ?reason= di /login
    // supaya laporan/user bisa menyebut cabang deny tanpa membaca docker logs.
    const safeReason = (value: unknown): string =>
      typeof value === "string" && /^[a-z0-9_.-]{1,64}$/i.test(value) ? value : "";

    const fail = (why: string, reason = "") => {
      const query = new URLSearchParams({ error: why });
      if (why === "forbidden" && reason) query.set("reason", reason);
      window.location.assign(`/login?${query.toString()}`);
    };

    if (error || !code || !state) {
      fail(error || "sso-state");
      return;
    }

    let settled = false;
    fetch("/v1/auth/exchange", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ code, state }),
    })
      .then(async (res) => {
        if (settled) return;
        settled = true;
        if (!res.ok) {
          let why = "sso-failed";
          let reason = "";
          try {
            const body = (await res.json()) as {
              error?: {
                code?: string;
                reason?: string;
                details?: { reason?: string };
              };
            };
            if (body.error?.code === "forbidden") {
              why = "forbidden";
              reason = safeReason(body.error.details?.reason ?? body.error.reason);
            }
          } catch {
            /* respons bukan JSON */
          }
          fail(why, reason);
          return;
        }
        const body = (await res.json()) as { next?: string };
        // SA-HelpDesk 0013/0014:FE tetap validasi allowlist (defense-in-depth),
        // TIDAK membaca role. 0014 §3.4/R9: fallback tak-valid → /login
        // (BUKAN /app) agar non-admin tidak dilempar ke 403 agen.
        // 0016: prefix `/user` ikut diizinkan (dashboard + anak help/desk);
        // `/help`/`/desk` lama tetap diterima lalu di-redirect FE ke `/user`.
        const next =
          typeof body.next === "string" && /^\/(app|user|desk|help)(\/|$)/.test(body.next)
            ? body.next
            : "/login";
        window.location.assign(next);
      })
      .catch(() => {
        if (!settled) fail("sso-failed");
      });
  }, []);

  return <section className="page"><h1>Memproses masuk…</h1></section>;
}
