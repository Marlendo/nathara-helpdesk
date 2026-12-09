/**
 * /login — SATU tombol SSO. TANPA input kredensial, TANPA magic-link.
 * Tombol menuju endpoint BE yang melakukan PKCE + state + 3 cookie flow.
 */
function query(name: string): string {
  return new URLSearchParams(window.location.search).get(name) ?? "";
}

export function LoginPage() {
  const next = query("next");
  const error = query("error");
  const href = `/v1/auth/login${next ? `?next=${encodeURIComponent(next)}` : ""}`;

  return (
    <section className="auth-page">
      <div className="auth-card">
        <p className="eyebrow">Nathara</p>
        <h1>Nathara HelpDesk</h1>
        <p className="muted">Masuk dengan akun SSO Nathara Anda.</p>
        {error ? (
          <p className="error" role="alert">
            {error === "forbidden"
              ? "Akun Anda tidak memiliki akses HelpDesk — hubungi admin HelpDesk."
              : "Masuk gagal. Silakan coba lagi atau hubungi admin HelpDesk."}
          </p>
        ) : null}
        <a className="primary-button" href={href}>
          Lanjut dengan SSO Nathara
        </a>
        <p className="fineprint">Registrasi mandiri dinonaktifkan.</p>
      </div>
    </section>
  );
}
