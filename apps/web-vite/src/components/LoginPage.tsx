/**
 * /login — SATU tombol SSO. TANPA input kredensial, TANPA magic-link.
 * Tombol menuju endpoint BE yang melakukan PKCE + state + 3 cookie flow.
 *
 * Visual dipulihkan 1:1 dari Next lama (`apps/web/src/app/login/page.tsx` +
 * `login-form.tsx`): kolom 400 px terpusat di atas gradient brand, identitas
 * workspace di atas kartu radius-16, tombol SSO bertanda jam, footer
 * "Powered by". Seluruh gaya ada di `styles.css` (CSP `script-src 'self'`
 * tetap tanpa `unsafe-inline`, NOL inline style / NOL inline script).
 * URL, query `next`/`error`, dan alur SSO TIDAK diubah.
 */
function query(name: string): string {
  return new URLSearchParams(window.location.search).get(name) ?? "";
}

/**
 * Sama PERSIS seperti ERROR_COPY di Next lama (`apps/web/src/app/login/login-form.tsx`)
 * — satu bahasa (EN) di seluruh copy /login, tidak campur ID/EN. Kode error tetap
 * dari BE; reason (bila ada) ditampilkan terpisah sebagai petunjuk berkode.
 */
const ERROR_COPY: Record<string, string> = {
  "not-a-member": "Your account has no access to this workspace.",
  forbidden: "Your account has no HelpDesk access — contact the HelpDesk admin.",
  "sso-failed": "SSO sign-in failed — please try again.",
  "sso-state": "SSO session expired — please try again.",
  "sso-cancelled": "SSO sign-in was cancelled.",
  "sso-not-configured": "SSO is not configured yet — contact the HelpDesk admin.",
  "sso-model-b-disabled":
    "The final sign-in route is not active yet — contact the HelpDesk admin.",
  "sso-interim-disabled":
    "The interim sign-in route has been retired — please start again at Sign in.",
};

/**
 * Revisi human 0012: bila SSO tidak membawa email (Lapis A+B kosong), BE
 * menolak `email-missing` — tampilkan petunjuk spesifik di /login. Alasan
 * tetap berkode (safeReason), TANPA email/token/sub di UI maupun log.
 */
const REASON_COPY: Record<string, string> = {
  "email-missing":
    "Your SSO account has no email — contact the HelpDesk admin to complete your SSO email.",
};

function SsoMark() {
  return (
    <svg
      className="nh-login-sso-mark"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3v9l6 3" />
    </svg>
  );
}

export function LoginPage() {
  const next = query("next");
  const error = query("error");
  const reason = query("reason");
  const safeReason =
    /^[a-z0-9_.-]{1,64}$/i.test(reason) && reason !== "undefined" ? reason : "";
  const href = `/v1/auth/login${next ? `?next=${encodeURIComponent(next)}` : ""}`;
  const host = window.location.host;
  const errorCopy = error ? (REASON_COPY[safeReason] ?? ERROR_COPY[error] ?? error) : null;

  return (
    <main className="nh-login-page">
      <div className="nh-login-column">
        <div className="nh-login-identity">
          <div className="nh-login-mark" aria-hidden="true">
            N
          </div>
          <h1 className="nh-login-title">Nathara HelpDesk</h1>
          <p className="nh-login-host">{host}</p>
        </div>

        <div className="nh-login-card">
          {errorCopy ? (
            <p className="nh-login-error" role="alert">
              {errorCopy}
            </p>
          ) : null}
          {safeReason ? (
            <p className="nh-login-reason" aria-label="SSO rejection reason">
              Reason: {safeReason}
            </p>
          ) : null}
          <a className="nh-login-sso" href={href}>
            <SsoMark />
            Sign in with Nathara SSO
          </a>
          <p className="nh-login-hint">The only way in — no password.</p>
        </div>

        <p className="nh-login-powered">Powered by Nathara HelpDesk</p>
      </div>
    </main>
  );
}
