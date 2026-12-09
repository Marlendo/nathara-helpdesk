import { Link } from "@tanstack/react-router";

/**
 * Copy disamakan dengan Next lama (`app.forbidden.*` di dictionaries/en.ts):
 * satu bahasa (EN) di seluruh halaman error akses, tidak campur ID/EN.
 */
export function ForbiddenPage() {
  return (
    <section className="auth-page">
      <div className="auth-card nh-panel">
        <p className="nh-eyebrow">Nathara HelpDesk</p>
        <h1 className="nh-title">No HelpDesk access</h1>
        <p className="nh-muted">
          Your SSO sign-in is valid, but this account has no HelpDesk access — contact the
          HelpDesk admin.
        </p>
        <Link to="/login" className="nh-btn nh-btn-primary">Back to sign in</Link>
      </div>
    </section>
  );
}
