"use client";

/**
 * Login SSO Nathara — satu tombol, tanpa password (Better Auth dimatikan).
 *
 * Navigasi penuh ke /api/auth/login (route handler + redirect IdP): client
 * router tidak dipakai agar redirect eksternal ke IdP prod berjalan.
 */
import { useT } from "@/i18n/client";

const ssoButton: React.CSSProperties = {
  height: 44,
  border: "1px solid var(--line)",
  borderRadius: 10,
  background: "var(--panel)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 9,
  fontSize: 14,
  fontWeight: 600,
  width: "100%",
  cursor: "pointer",
};

function SsoMark() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="var(--brand)" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3v9l6 3" />
    </svg>
  );
}

const ERROR_COPY: Record<string, { en: string }> = {
  "not-a-member": { en: "Your account has no access to this workspace." },
  forbidden: { en: "Your account has no HelpDesk access — contact the HelpDesk admin." },
  "sso-failed": { en: "SSO sign-in failed — please try again." },
  "sso-state": { en: "SSO session expired — please try again." },
  "sso-cancelled": { en: "SSO sign-in was cancelled." },
  "sso-not-configured": { en: "SSO is not configured yet — contact the HelpDesk admin." },
  "sso-model-b-disabled": { en: "The final sign-in route is not active yet — contact the HelpDesk admin." },
  "sso-interim-disabled": { en: "The interim sign-in route has been retired — please start again at Sign in." },
};

export function LoginForm({
  initialError,
  next,
}: {
  initialError?: string;
  next?: string;
}) {
  const t = useT();
  const destination = next ?? "/app";
  const loginUrl = `/api/auth/login?next=${encodeURIComponent(destination)}`;
  const errorCopy =
    (initialError && ERROR_COPY[initialError]?.en) || (initialError ? initialError : null);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {errorCopy && (
        <p
          role="alert"
          style={{
            padding: "10px 14px",
            borderRadius: 10,
            fontSize: 13,
            background: "var(--dang-t)",
            color: "var(--dang)",
            margin: 0,
          }}
        >
          {errorCopy}
        </p>
      )}
      <a href={loginUrl} style={{ ...ssoButton, textDecoration: "none", color: "inherit" }}>
        <SsoMark />
        {t("app.login.sso")}
      </a>
      <p style={{ fontSize: 12.5, color: "var(--ink-3)", margin: 0, textAlign: "center" }}>
        {t("app.login.ssoHint")}
      </p>
    </div>
  );
}
