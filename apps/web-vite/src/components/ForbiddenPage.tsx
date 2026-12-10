import { Link } from "@tanstack/react-router";

/**
 * Copy disamakan dengan Next lama (`app.forbidden.*` di dictionaries/en.ts):
 * satu bahasa (EN) di seluruh halaman error akses, tidak campur ID/EN.
 *
 * SA-HelpDesk 0013: portal yang ditolak karena email/sub SSO hilang memakai
 * copy "lengkapi email SSO" — BUKAN copy "no HelpDesk access" (yang dipakai
 * untuk penolakan role/scope agen). Reason berkode, tanpa role/scope bocor.
 */
export function ForbiddenPage() {
  const reason = new URLSearchParams(window.location.search).get("reason") ?? "";
  const safeReason = /^[a-z0-9_.-]{1,64}$/i.test(reason) ? reason : "";
  const identityMissing = safeReason === "email-missing" || safeReason === "sub-missing";
  return (
    <section className="auth-page">
      <div className="auth-card nh-panel">
        <p className="nh-eyebrow">Nathara HelpDesk</p>
        <h1 className="nh-title">{identityMissing ? "SSO identity incomplete" : "No HelpDesk access"}</h1>
        <p className="nh-muted">
          {identityMissing
            ? "Your SSO account has no email — contact the HelpDesk admin to complete your SSO email."
            : "Your SSO sign-in is valid, but this account has no HelpDesk access — contact the HelpDesk admin."}
        </p>
        <Link to="/login" className="nh-btn nh-btn-primary">Back to sign in</Link>
      </div>
    </section>
  );
}
