"use client";

/**
 * Formulir penerimaan undangan — TANPA password (Better Auth dimatikan).
 * Nama tampilan saja; masuk workspace tetap via SSO Nathara.
 */
import { useT } from "@/i18n/client";
import { acceptInvite } from "../actions";

export function AcceptInviteForm({
  token,
  defaultName,
  initialError,
}: {
  token: string;
  defaultName: string;
  initialError?: string;
}) {
  const t = useT();
  const error = initialError ? t("app.invite.failed") : null;

  const inputStyle = {
    height: 36,
    borderRadius: 6,
    borderColor: "var(--line)",
    background: "var(--bg)",
    color: "var(--ink)",
  } as const;

  return (
    <div
      className="rounded-[10px] border p-6"
      style={{ background: "var(--panel)", borderColor: "var(--line)" }}
    >
      <form action={acceptInvite} className="flex flex-col gap-3">
        <input type="hidden" name="token" value={token} />
        <label className="flex flex-col gap-1 text-[13px] font-medium">
          {t("app.invite.nameLabel")}
          <input
            name="name"
            type="text"
            defaultValue={defaultName}
            autoComplete="name"
            className="border px-3 text-sm font-normal outline-none focus:ring-2"
            style={inputStyle}
          />
        </label>

        {error && (
          <p
            className="rounded-md border px-3 py-2 text-[13px]"
            style={{ background: "var(--dang-t)", borderColor: "var(--dang)", color: "var(--dang)" }}
          >
            {error}
          </p>
        )}

        <button
          type="submit"
          className="rounded-md font-semibold"
          style={{ color: "var(--on-brand)", height: 38, fontSize: 13.5, background: "var(--acc)" }}
        >
          {t("app.invite.submit")}
        </button>
      </form>

      <p className="mt-3 text-center text-[12.5px]" style={{ color: "var(--ink-3)" }}>
        {t("app.login.ssoHint")}
      </p>
    </div>
  );
}
