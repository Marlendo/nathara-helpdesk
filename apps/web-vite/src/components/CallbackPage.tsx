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

    const fail = (why: string) => {
      window.location.assign(`/login?error=${encodeURIComponent(why)}`);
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
          try {
            const body = (await res.json()) as { error?: { code?: string } };
            if (body.error?.code === "forbidden") why = "forbidden";
          } catch {
            /* respons bukan JSON */
          }
          fail(why);
          return;
        }
        const body = (await res.json()) as { next?: string };
        const next = typeof body.next === "string" && /^\/app(\/|$)/.test(body.next)
          ? body.next
          : "/app";
        window.location.assign(next);
      })
      .catch(() => {
        if (!settled) fail("sso-failed");
      });
  }, []);

  return <section className="page"><h1>Memproses masuk…</h1></section>;
}
