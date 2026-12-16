"use client";

/** AG-07 — Drawer for contact creation. */
import { useState } from "react";
import { useT } from "@/i18n/client";
import { createContact } from "./actions";

function Drawer({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-40 flex justify-end"
      style={{ background: "var(--scrim-drawer)" }}
      onClick={onClose}
    >
      <div
        className="ohd-rise-fast flex h-full w-full max-w-sm flex-col border-l p-5 shadow-xl"
        style={{ background: "var(--panel)", borderColor: "var(--line)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <p className="text-[15px] font-semibold">{title}</p>
          <button type="button" onClick={onClose} style={{ color: "var(--ink-3)" }}>
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const fieldStyle = {
  height: 34,
  borderRadius: 6,
  border: "1px solid var(--line)",
  background: "var(--bg)",
  fontSize: 13,
  padding: "0 10px",
  width: "100%",
} as const;

export function NewContactButton() {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center font-semibold"
        style={{
          color: "var(--on-brand)",
          height: 30,
          padding: "0 12px",
          borderRadius: 6,
          background: "var(--acc)",
          fontSize: 12.5,
        }}
      >
        {t("app.contacts.newContactButton")}
      </button>
      {open && (
        <Drawer title={t("app.contacts.newContactTitle")} onClose={() => setOpen(false)}>
          <form action={createContact} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-[12.5px] font-medium">
              {t("app.contacts.fieldEmail")}
              <input name="email" type="email" required style={fieldStyle} />
            </label>
            <label className="flex flex-col gap-1 text-[12.5px] font-medium">
              {t("app.contacts.name")}
              <input name="name" style={fieldStyle} />
            </label>
            <button
              type="submit"
              className="mt-1 rounded-md px-4 py-2 text-[13px] font-semibold"
              style={{ color: "var(--on-brand)", background: "var(--acc)" }}
            >
              {t("app.contacts.createSubmit")}
            </button>
          </form>
        </Drawer>
      )}
    </>
  );
}
