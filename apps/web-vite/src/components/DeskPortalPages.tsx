/**
 * Katalog portal Desk (SD-E1) + form minta akses sendiri (SA-HelpDesk 0023) —
 * port tampilan dari `apps/web/src/components/desk/portal/catalogue.tsx`.
 *
 * Data dari loader `portal/desk` (Hono). Kartu yang belum dimiliki membuka
 * form akses sendiri `/user/desk/request/$appId` (BUKAN form tiket umum);
 * kartu held/pending tetap ke /user/desk/mine.
 * "Minta alat baru" membuka modal `portal/requestToolAction` (tetap tiket
 * bertipe `tool_request` — alat baru belum punya app/tier). Seluruh
 * presentasi di styles.css via kelas `.sd-*`, tanpa inline style.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { callAction, getLoader, unwrapResource, type ActionResult } from "../lib/api";
import { COPY, focusFirstError, type FieldErrors } from "../lib/form-copy";
import { Modal } from "./Modal";
import { useToast } from "./ToastStack";

type CatalogueTier = {
  id: string;
  name: string;
  monthlyCostCents: number;
  privileged: boolean;
};
type CatalogueApp = {
  id: string;
  name: string;
  category: string;
  description: string;
  levels: number;
  held: boolean;
  pending: boolean;
  iconKey?: string | null;
  logoUrl?: string | null;
  color?: string | null;
  ownerName?: string | null;
  tiers?: CatalogueTier[];
};
type DeskPayload = {
  catalogue: CatalogueApp[];
  access?: unknown;
  settings?: { reminderDays?: number; defaultTemporaryDays?: number } | null;
  personId?: string;
};

const BADGES = [
  { label: "Langsung", tone: "ok" },
  { label: "1 persetujuan", tone: "open" },
  { label: "2 persetujuan", tone: "viol" },
] as const;

type ToolRequestResult =
  | { ok: true; ticketNumber: number }
  | { ok: false; error?: string };

/** Modal "Minta alat baru" (SA-0023 §6.4/§13): form SENDIRI 2 field lewat
 *  `portal/requestToolAction`. Hasilnya tetap tiket `tool_request` (alat baru
 *  belum punya app/tier sehingga tidak bisa menjadi access request) — itu
 *  dijelaskan terang-terangan di intro modal. Toast sukses HANYA bila
 *  `result.ok === true` dan `ticketNumber` ada; gagal selalu merah. */
function NewToolModal({ prefillName, onClose }: { prefillName: string; onClose: () => void }) {
  const { toast } = useToast();
  const [name, setName] = useState(prefillName);
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [noPeople, setNoPeople] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const nextErrors: FieldErrors = {};
    if (!name.trim()) nextErrors.name = "Nama alat wajib diisi.";
    if (why.trim().length < 10) nextErrors.why = "Jelaskan alasan kebutuhan (min. 10 karakter).";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      focusFirstError(nextErrors, event.currentTarget);
      return;
    }
    setBusy(true);
    const res = await callAction<ToolRequestResult>("portal", "requestToolAction", {
      __args: [name.trim(), why.trim()],
    });
    setBusy(false);
    if (res.status === 401) {
      window.location.assign(`/login?next=${encodeURIComponent("/user/desk")}`);
      return;
    }
    if (res.redirect) {
      // requireEmployee mengarahkan identitas yang tidak bisa dipetakan ke
      // people ke login — jangan navigasi (loop); tampilkan notice direktori.
      setNoPeople(true);
      return;
    }
    const result = res.result;
    if (res.status === 403) {
      toast(COPY.accessDenied, "dang");
      return;
    }
    if (res.ok && result?.ok === true && typeof result.ticketNumber === "number") {
      toast(`Permintaan alat baru terkirim. Nomor tiket #${result.ticketNumber}.`, "ok");
      onClose();
      return;
    }
    toast("Permintaan gagal dikirim. Coba lagi.", "dang");
  }

  return (
    <Modal title="Minta alat baru" onClose={onClose}>
      <p className="nh-muted nh-modal-hint">
        Belum ada di katalog? Ajukan alat baru. Tim IT meninjau keamanan, anggaran, dan kebutuhan sebelum menambahkannya. Permintaan ini akan dicatat sebagai permintaan alat baru.
      </p>
      {noPeople ? (
        <p className="nh-error" role="alert">
          Akun Anda belum terdaftar di direktori karyawan. Hubungi admin HelpDesk.
        </p>
      ) : null}
      <form className="nh-form" onSubmit={submit} noValidate>
        <label>
          Nama alat
          <input
            name="name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? "sd-tool-name-err" : undefined}
          />
          {errors.name ? (
            <p id="sd-tool-name-err" className="nh-field-error" role="alert">{errors.name}</p>
          ) : null}
        </label>
        <label>
          Kenapa Anda membutuhkannya?
          <textarea
            name="why"
            rows={4}
            value={why}
            onChange={(e) => setWhy(e.target.value)}
            aria-invalid={errors.why ? true : undefined}
            aria-describedby={errors.why ? "sd-tool-why-err" : undefined}
          />
          {errors.why ? (
            <p id="sd-tool-why-err" className="nh-field-error" role="alert">{errors.why}</p>
          ) : null}
        </label>
        <div className="nh-form-foot">
          <button type="button" className="nh-btn nh-btn-secondary" onClick={onClose} disabled={busy}>
            Batal
          </button>
          <button type="submit" className="nh-btn nh-btn-primary" disabled={busy}>
            {busy ? "Mengirim…" : "Kirim permintaan"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function DeskCataloguePage() {
  const [payload, setPayload] = useState<DeskPayload | null>(null);
  const [notice, setNotice] = useState("");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [showNewTool, setShowNewTool] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getLoader<DeskPayload>("/resource/portal/desk", { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        if (res.status === 401) {
          window.location.assign(`/login?next=${encodeURIComponent("/user/desk")}`);
          return;
        }
        if (res.status === 403) {
          window.location.assign("/403");
          return;
        }
        if (res.ok && res.data) {
          // BE mengirim `{ key, data: { catalogue, … } }` — bongkar envelope dulu.
          setPayload(unwrapResource<DeskPayload>(res.data));
          return;
        }
        setNotice("Data untuk halaman ini tidak tersedia.");
      })
      .catch(() => {
        if (!controller.signal.aborted) setNotice("Data gagal dimuat. Coba muat ulang.");
      });
    return () => controller.abort();
  }, []);

  const apps = payload?.catalogue ?? [];
  const categories = useMemo(() => [...new Set(apps.map((a) => a.category))], [apps]);
  const needle = q.trim().toLocaleLowerCase();
  const shown = apps.filter(
    (a) =>
      (!cat || a.category === cat) &&
      (!needle || `${a.name} ${a.description} ${a.category}`.toLocaleLowerCase().includes(needle)),
  );

  return (
    <div className="sd-rise sd-page">
      <div className="sd-page-head">
        <h1 className="sd-title sd-page-title">Permintaan Akses Layanan</h1>
        <p className="sd-page-intro">
          Temukan alat dan akses yang Anda butuhkan. Ajukan dalam beberapa klik, lalu pantau progres di Akses Saya.
        </p>
      </div>

      <label className="sd-search">
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
        <span className="sr-only">Cari katalog</span>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cari aplikasi, alat, akses…"
          className="sd-search-input"
        />
      </label>

      {categories.length > 1 ? (
        <div className="sd-chips">
          {[null, ...categories].map((c) => (
            <button
              key={c ?? "*"}
              type="button"
              aria-pressed={cat === c}
              onClick={() => setCat(c)}
              className="sd-chip"
            >
              {c ?? "Semua"}
            </button>
          ))}
        </div>
      ) : null}

      {notice ? <p className="nh-error" role="alert">{notice}</p> : null}
      {!payload && !notice ? <p className="nh-muted">Memuat data…</p> : null}

      {shown.length > 0 ? (
        <div className="sd-card-grid">
          {shown.map((a) => {
            const badge = a.held
              ? { label: "Ditunda", tone: "sunk" }
              : a.pending
                ? { label: "Menunggu", tone: "wait" }
                : (BADGES[Math.min(a.levels, 2)] ?? BADGES[0]);
            const cta = a.held ? "Lihat akses saya" : a.pending ? "Lihat permintaan" : "Minta akses";
            const card = (
              <>
                <span className="sd-app-head">
                  <span className="sd-app-icon" aria-hidden="true">{(a.name[0] ?? "?").toUpperCase()}</span>
                  <span className="sd-app-id">
                    <span className="sd-app-name">{a.name}</span>
                    <span className="sd-app-category">{a.category}</span>
                  </span>
                </span>
                <span className="sd-app-desc">{a.description}</span>
                <span className="sd-app-foot">
                  <span className={`sd-badge sd-badge-${badge.tone}`}>{badge.label}</span>
                  <span className="sd-app-cta">{cta}</span>
                </span>
              </>
            );
            // SA-0023 §6.1: "Minta akses" → form akses SENDIRI; held/pending → mine.
            return a.held || a.pending ? (
              <Link key={a.id} to="/user/desk/mine" className="sd-card sd-app-card">
                {card}
              </Link>
            ) : (
              <Link
                key={a.id}
                to="/user/desk/request/$appId"
                params={{ appId: a.id }}
                className="sd-card sd-app-card"
              >
                {card}
              </Link>
            );
          })}
        </div>
      ) : null}

      {payload && shown.length === 0 ? (
        <p className="sd-empty">
          {apps.length === 0 ? "Belum ada aplikasi yang tersedia." : "Tidak ada aplikasi yang cocok dengan pencarian Anda."}
        </p>
      ) : null}

      <button
        type="button"
        className="sd-link sd-new-tool"
        onClick={() => setShowNewTool(true)}
      >
        Minta alat baru
      </button>

      {showNewTool ? (
        <NewToolModal prefillName={q.trim()} onClose={() => setShowNewTool(false)} />
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SA-HelpDesk 0023 — form MINTA AKSES sendiri (/user/desk/request/$appId).   */
/* Alur access request yang SUDAH ADA (portal/previewAccessAction +           */
/* portal/submitAccessAction) — BUKAN form tiket umum portal Help.           */
/* Toast sukses HANYA bila result.ok === true dan ticketNumber ada.           */
/* -------------------------------------------------------------------------- */

type CircuitStepPreview = {
  step: StepName;
  approverPersonId: string | null;
  onBehalfOfPersonId: string | null;
  mergedSteps: StepName[];
};
type DrawerPreviewData = {
  preview: {
    effectiveLevels: number;
    autoRule: string | null;
    steps: CircuitStepPreview[];
    provisioning: { kind: string; automatic: boolean };
    budget: { department: string; spendCents: number; budgetCents: number; overCents: number; mode: string } | null;
    sodConflict: { ruleId: string; reason: string } | null;
    blocked: string | null;
    durations: Array<number | null>;
    justificationRequired: boolean;
  };
  names: Record<string, string>;
  connectorName: string | null;
  autoGroupName: string | null;
  managerId: string | null;
};
type PreviewResult =
  | { ok: true; data: DrawerPreviewData }
  | { ok: false; error?: string };
type SubmitAccessResult =
  | { ok: true; ticketNumber: number; state: string; firstApprover: string | null; automatic: boolean }
  | { ok: false; error?: string };

function monthlyLabel(cents: number): string {
  if (!cents) return "";
  const amount = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(cents / 100);
  return `Rp${amount}/bulan`;
}
function durationOptionLabel(days: number | null): string {
  return days === null ? "Permanen" : `${days} hari`;
}
function previewRoleLabel(step: CircuitStepPreview): string {
  if (step.mergedSteps.includes("manager") && step.mergedSteps.includes("owner")) {
    return "Manajer + Pemilik akses";
  }
  return stepLabel(step.step);
}
function isPreviewActionResult(res: ActionResult<PreviewResult>): res is ActionResult<PreviewResult> & { result: PreviewResult } {
  return !!res.result;
}

export function DeskRequestAccessPage() {
  const { appId = "" } = useParams({ strict: false }) as { appId?: string };
  const { body, notice, reload } = useDeskLoader<DeskPayload>("portal/desk");
  const { toast } = useToast();
  const navigate = useNavigate();

  const app = body?.catalogue?.find((a) => a.id === appId) ?? null;
  const tiers = app?.tiers ?? [];
  const [tierId, setTierId] = useState("");
  const effectiveTierId = tiers.some((t) => t.id === tierId) ? tierId : (tiers[0]?.id ?? "");

  const [preview, setPreview] = useState<DrawerPreviewData | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [noPeopleRedirect, setNoPeopleRedirect] = useState(false);

  const [duration, setDuration] = useState<number | null>(null);
  const [durationTouched, setDurationTouched] = useState(false);
  const [alasan, setAlasan] = useState("");
  const [catatan, setCatatan] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitNotice, setSubmitNotice] = useState("");
  const [busy, setBusy] = useState(false);

  // JANGAN gate pada `body.personId` loader: user portal sah bisa belum
  // punya baris `app.people` (provision P1 hanya `app.users`+`app.contacts`).
  // Preview action adalah otoritas pemetaan — BE memetakan identitas sesi ke
  // `people` secara idempoten; redirect dari action berarti identitas
  // benar-benar tidak bisa dipetakan (notice direktori di bawah). Anon tetap
  // 401 dari loader/guard sebelum halaman ini sempat memanggil preview.
  const readyForPreview = !!body && !!app && tiers.length > 0 && !!effectiveTierId;

  useEffect(() => {
    if (!readyForPreview) return;
    let live = true;
    setPreview(null);
    setPreviewError(false);
    setPreviewLoading(true);
    callAction<PreviewResult>("portal", "previewAccessAction", {
      __args: [appId, effectiveTierId],
    })
      .then((res) => {
        if (!live) return;
        setPreviewLoading(false);
        if (res.status === 401) {
          window.location.assign(
            `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`,
          );
          return;
        }
        if (res.status === 403) {
          window.location.assign("/403");
          return;
        }
        if (res.redirect) {
          // requireEmployee → /login hanya untuk identitas yang benar-benar
          // tidak bisa dipetakan ke people: JANGAN navigasi (loop) —
          // tampilkan notice direktori. User portal biasa tanpa people
          // dipetakan BE saat preview, jadi tidak sampai ke sini.
          setNoPeopleRedirect(true);
          return;
        }
        const result = isPreviewActionResult(res) ? res.result : undefined;
        if (res.ok && result?.ok === true && result.data) {
          setPreview(result.data);
          return;
        }
        setPreviewError(true);
      })
      .catch(() => {
        if (!live) return;
        setPreviewLoading(false);
        setPreviewError(true);
      });
    return () => {
      live = false;
    };
    // effectiveTierId diturunkan dari tierId+tiers; appId dari URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readyForPreview, appId, effectiveTierId, previewNonce]);

  const durations = preview?.preview.durations ?? [];
  const defaultTemporaryDays = body?.settings?.defaultTemporaryDays;
  const fallbackDuration: number | null | undefined =
    typeof defaultTemporaryDays === "number" && durations.includes(defaultTemporaryDays)
      ? defaultTemporaryDays
      : durations.includes(null)
        ? null
        : (durations.find((d) => d != null) ?? durations[0]);
  const effectiveDuration: number | null | undefined =
    durationTouched && durations.includes(duration) ? duration : fallbackDuration;
  const budgetBlocked = !!preview?.preview.budget && preview.preview.budget.mode === "block" && preview.preview.budget.overCents > 0;
  const blocked = !!preview?.preview.blocked || budgetBlocked;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !app) return;
    const nextErrors: FieldErrors = {};
    if (!effectiveTierId || !tiers.some((t) => t.id === effectiveTierId)) {
      nextErrors.tier = "Pilih tingkat akses.";
    }
    if (!preview || effectiveDuration === undefined || !preview.preview.durations.includes(effectiveDuration)) {
      nextErrors.duration = "Pilih masa akses.";
    }
    if (alasan.trim().length < 10) {
      nextErrors.justification = "Alasan wajib diisi (min. 10 karakter).";
    }
    setErrors(nextErrors);
    setSubmitNotice("");
    if (Object.keys(nextErrors).length > 0) {
      const targetId = nextErrors.tier
        ? "sd-tier-first"
        : nextErrors.duration
          ? "sd-duration-first"
          : "sd-justification";
      document.getElementById(targetId)?.focus();
      return;
    }

    const justification = catatan.trim()
      ? `${alasan.trim()}\n\nCatatan: ${catatan.trim()}`
      : alasan.trim();
    setBusy(true);
    const res = await callAction<SubmitAccessResult>("portal", "submitAccessAction", {
      appId,
      tierId: effectiveTierId,
      durationDays: effectiveDuration ?? null,
      justification,
      extendsGrantId: null,
    });
    setBusy(false);

    if (res.status === 401) {
      window.location.assign(
        `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`,
      );
      return;
    }
    if (res.status === 403) {
      setSubmitNotice(COPY.accessDenied);
      toast(COPY.accessDenied, "dang");
      return;
    }
    if (res.redirect) {
      setNoPeopleRedirect(true);
      return;
    }

    const result = res.result;
    if (res.ok && result?.ok === true && typeof result.ticketNumber === "number") {
      const awaiting = ["awaiting_manager", "awaiting_owner", "awaiting_extra"].includes(result.state);
      const message = awaiting
        ? result.firstApprover
          ? `Permintaan akses terkirim. Nomor #${result.ticketNumber} menunggu persetujuan ${result.firstApprover}.`
          : `Permintaan akses terkirim. Nomor #${result.ticketNumber} menunggu persetujuan.`
        : result.automatic
          ? `Akses ${app.name} disiapkan otomatis.`
          : `Akses ${app.name} menunggu penyediaan oleh IT.`;
      toast(message, "ok");
      void navigate({ to: "/user/desk/mine" });
      return;
    }

    const code = result && result.ok === false ? result.error : undefined;
    if (code === "justification") {
      const message = "Alasan wajib diisi.";
      setErrors({ justification: "Alasan wajib diisi (min. 10 karakter)." });
      setSubmitNotice(message);
      toast(message, "dang");
      document.getElementById("sd-justification")?.focus();
      return;
    }
    if (code === "blocked") {
      const message = "Permintaan ini tidak dapat diajukan saat ini. Hubungi admin HelpDesk.";
      setSubmitNotice(message);
      toast(message, "dang");
      return;
    }
    if (code === "not_yours") {
      setSubmitNotice(COPY.accessDenied);
      toast(COPY.accessDenied, "dang");
      return;
    }
    setSubmitNotice("Permintaan gagal dikirim. Coba lagi.");
    toast("Permintaan gagal dikirim. Coba lagi.", "dang");
  }

  const backLink = (
    <Link to="/user/desk" className="sd-back-link">
      ← Kembali ke katalog
    </Link>
  );

  if (body && !app) {
    return (
      <div className="sd-rise sd-page">
        {backLink}
        <div className="sd-page-head">
          <h1 className="sd-title sd-page-title">Minta akses</h1>
        </div>
        <p className="sd-empty" role="alert">Layanan tidak ditemukan.</p>
      </div>
    );
  }

  if (body && app && noPeopleRedirect) {
    return (
      <div className="sd-rise sd-page">
        {backLink}
        <div className="sd-page-head">
          <span className="sd-eyebrow">Minta akses</span>
          <h1 className="sd-title sd-page-title">{app.name}</h1>
        </div>
        <p className="nh-error" role="alert">
          Akun Anda belum terdaftar di direktori karyawan. Hubungi admin HelpDesk.
        </p>
      </div>
    );
  }

  const badge = app ? (BADGES[Math.min(app.levels, 2)] ?? BADGES[0]) : BADGES[0];

  return (
    <div className="sd-rise sd-page">
      {backLink}
      <div className="sd-page-head">
        <span className="sd-eyebrow">Minta akses</span>
        <h1 className="sd-title sd-page-title">{app?.name ?? "Minta akses"}</h1>
        {app ? (
          <p className="sd-page-intro">
            {app.category} · Pemilik: {app.ownerName ?? "—"}{" "}
            <span className={`sd-badge sd-badge-${badge.tone}`}>{badge.label}</span>
          </p>
        ) : null}
        <p className="sd-page-intro">
          Pilih layanan, tingkat akses, dan masa pakai. Permintaan akan diperiksa penyetuju sebelum akses diberikan.
        </p>
      </div>

      {notice ? <p className="nh-error" role="alert">{notice}</p> : null}
      {!body && !notice ? <p className="nh-muted">Memuat data…</p> : null}

      {body && app && tiers.length === 0 ? (
        <p className="nh-error" role="alert">
          Layanan ini belum memiliki tingkat akses. Hubungi admin HelpDesk.
        </p>
      ) : null}

      {body && app && tiers.length > 0 ? (
        <form className="sd-card sd-request-card" onSubmit={submit} noValidate>
          <div className="sd-request-field">
            <span className="sd-request-label">Layanan</span>
            <div className="sd-request-readonly">
              {app.name} · {app.category}
            </div>
            {app.description ? <p className="sd-item-note">{app.description}</p> : null}
          </div>

          <fieldset className="sd-request-field">
            <legend className="sd-request-label">Tingkat akses</legend>
            <div className="sd-request-options">
              {tiers.map((tier, i) => (
                <label key={tier.id} className="sd-request-option">
                  <input
                    id={i === 0 ? "sd-tier-first" : undefined}
                    type="radio"
                    name="tier"
                    value={tier.id}
                    checked={tier.id === effectiveTierId}
                    onChange={() => setTierId(tier.id)}
                    aria-invalid={errors.tier ? true : undefined}
                  />
                  <span className="sd-request-option-name">{tier.name}</span>
                  {monthlyLabel(tier.monthlyCostCents) ? (
                    <span className="sd-request-option-meta">{monthlyLabel(tier.monthlyCostCents)}</span>
                  ) : null}
                </label>
              ))}
            </div>
            {errors.tier ? (
              <p id="sd-tier-err" className="nh-field-error" role="alert">{errors.tier}</p>
            ) : null}
          </fieldset>

          <fieldset className="sd-request-field">
            <legend className="sd-request-label">Masa akses</legend>
            {preview ? (
              <div className="sd-request-options">
                {durations.map((d, i) => (
                  <label key={String(d)} className="sd-request-option">
                    <input
                      id={i === 0 ? "sd-duration-first" : undefined}
                      type="radio"
                      name="duration"
                      value={d === null ? "permanent" : String(d)}
                      checked={d === effectiveDuration}
                      onChange={() => {
                        setDuration(d);
                        setDurationTouched(true);
                      }}
                      aria-invalid={errors.duration ? true : undefined}
                    />
                    <span className="sd-request-option-name">{durationOptionLabel(d)}</span>
                  </label>
                ))}
              </div>
            ) : (
              <p className="nh-muted">{previewError ? "" : "Memuat masa akses…"}</p>
            )}
            {errors.duration ? (
              <p id="sd-duration-err" className="nh-field-error" role="alert">{errors.duration}</p>
            ) : null}
          </fieldset>

          <div className="sd-request-field">
            <label htmlFor="sd-justification" className="sd-request-label">
              Alasan permohonan
            </label>
            <p id="sd-justification-help" className="sd-request-help">
              Jelaskan kebutuhan Anda (min. 10 karakter). Alasan ini dibaca penyetuju.
            </p>
            <textarea
              id="sd-justification"
              name="justification"
              rows={4}
              value={alasan}
              onChange={(e) => setAlasan(e.target.value)}
              className="pt-input sd-request-textarea"
              aria-invalid={errors.justification ? true : undefined}
              aria-describedby={errors.justification ? "sd-justification-err" : "sd-justification-help"}
            />
            {errors.justification ? (
              <p id="sd-justification-err" className="nh-field-error" role="alert">{errors.justification}</p>
            ) : null}
          </div>

          <div className="sd-request-field">
            <label htmlFor="sd-notes" className="sd-request-label">
              Catatan tambahan (opsional)
            </label>
            <p id="sd-notes-help" className="sd-request-help">
              Ikut dikirim ke penyetuju sebagai catatan.
            </p>
            <textarea
              id="sd-notes"
              name="notes"
              rows={3}
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              className="pt-input sd-request-textarea"
              aria-describedby="sd-notes-help"
            />
          </div>

          <section className="sd-request-field" aria-label="Alur persetujuan">
            <span className="sd-request-label">Alur persetujuan</span>
            {previewLoading ? <p className="nh-muted">Memuat pratinjau…</p> : null}
            {previewError ? (
              <>
                <p className="nh-error" role="alert">Pratinjau persetujuan gagal dimuat.</p>
                <button
                  type="button"
                  className="sd-btn sd-btn-refuse sd-request-reload"
                  onClick={() => setPreviewNonce((n) => n + 1)}
                >
                  Muat ulang
                </button>
              </>
            ) : null}
            {preview ? (
              <>
                {preview.preview.sodConflict ? (
                  <p className="nh-error" role="alert">
                    Permintaan ini bentrok dengan aturan pemisahan tugas.
                  </p>
                ) : budgetBlocked ? (
                  <p className="nh-error" role="alert">
                    Anggaran departemen tidak mencukupi untuk permintaan ini.
                  </p>
                ) : preview.preview.blocked ? (
                  <p className="nh-error" role="alert">
                    Permintaan ini tidak dapat diajukan saat ini. Hubungi admin HelpDesk.
                  </p>
                ) : null}
                {preview.preview.effectiveLevels === 0 ? (
                  <p className="sd-result" role="status">
                    {preview.preview.autoRule?.startsWith("group:") && preview.autoGroupName
                      ? `Disetujui otomatis untuk grup ${preview.autoGroupName}.`
                      : "Disetujui otomatis tanpa persetujuan manual."}
                  </p>
                ) : null}
                <div className="sd-request-circuit">
                  {preview.preview.steps.map((step, i) => {
                    const approverName = step.approverPersonId
                      ? (preview.names[step.approverPersonId] ?? "—")
                      : "—";
                    const behalf = step.onBehalfOfPersonId ? preview.names[step.onBehalfOfPersonId] : null;
                    const role = behalf ? `${previewRoleLabel(step)} (mewakili ${behalf})` : previewRoleLabel(step);
                    return (
                      <div className="sd-request-step" key={i}>
                        <span className="sd-request-step-num" aria-hidden="true">{i + 1}</span>
                        <span className="sd-request-step-id">
                          <span className="sd-request-step-name">{approverName}</span>
                          <span className="sd-request-step-role">{role}</span>
                        </span>
                      </div>
                    );
                  })}
                  <div className="sd-request-step">
                    <span className="sd-request-step-num" aria-hidden="true">→</span>
                    <span className="sd-request-step-id">
                      <span className="sd-request-step-name">
                        {preview.preview.provisioning.automatic
                          ? `Dibuat otomatis oleh ${preview.connectorName ?? "konektor"}`
                          : "Dibuat manual oleh IT"}
                      </span>
                    </span>
                  </div>
                </div>
              </>
            ) : null}
          </section>

          {submitNotice ? (
            <p className="nh-error" role="alert">{submitNotice}</p>
          ) : null}

          <div className="sd-request-foot">
            <Link to="/user/desk" className="sd-btn sd-btn-refuse">
              Batal
            </Link>
            <button
              type="submit"
              className="sd-btn sd-btn-approve"
              disabled={busy || previewLoading || !preview || blocked}
            >
              {busy ? "Mengirim…" : "Kirim permintaan"}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SD-E2 / SD-M1 / SD-M2 — tiga halaman desktop yang SALING BERBEDA.          */
/* Loader BE `portal/desk/{mine,approvals,history}` sudah memisahkan data;     */
/* FE hanya merender bentuknya. TANPA `ResourcePage`/`DataView`, TANPA form    */
/* generik, dan TANPA label mentah bawaan renderer umum.                      */
/* -------------------------------------------------------------------------- */

type RequestState =
  | "awaiting_manager" | "awaiting_owner" | "awaiting_extra"
  | "provisioning" | "active" | "refused" | "cancelled" | "provisioning_failed";
type StepName = "manager" | "owner" | "privileged" | "finance";

type TimelineStep = {
  kind: string;
  merged: StepName[];
  state: "done" | "current" | "todo" | "refused" | "cancelled";
  who: string | null;
  at: string | null;
};
type MyRequest = {
  id: string;
  ticketNumber: number;
  appName: string;
  tierName: string;
  state: RequestState;
  durationDays: number | null;
  createdAt: string;
  steps: TimelineStep[];
};
type MyGrant = {
  id: string;
  appName: string;
  tierName: string;
  grantedAt: string;
  expiresOn: string | null;
};
type MyHardware = { id: string; tag: string; model: string; type: string; status: string };
type MinePayload = { access: MyAccess | null; catalogue?: unknown };
type MyAccess = { requests: MyRequest[]; grants: MyGrant[]; hardware: MyHardware[] };

type ApprovalItem = {
  approvalId: string;
  ticketNumber: number;
  step: StepName;
  merged: StepName[];
  onBehalfOfName: string | null;
  requester: { name: string; title: string | null; department: string | null };
  app: { name: string; provisioning: string };
  tier: { name: string; monthlyCostCents: number; privileged: boolean };
  durationDays: number | null;
  justification: string | null;
  createdAt: string;
  after: Array<{ step: StepName; name: string | null }>;
  peers: { holding: number; total: number } | null;
};
type ApprovalsPayload = { items: ApprovalItem[] };

type DecisionRow = {
  approvalId: string;
  ticketNumber: number;
  requesterName: string;
  appName: string;
  tierName: string;
  decision: "approved" | "refused";
  step: StepName;
  merged: StepName[];
  via: string | null;
  comment: string | null;
  decidedAt: string | null;
  state: RequestState;
};
type HistoryPayload = { rows: DecisionRow[] };

/** Satu loader portal yang sama untuk ketiga halaman: 401 → login, 403 → /403. */
function useDeskLoader<T>(key: string) {
  const [body, setBody] = useState<T | null>(null);
  const [notice, setNotice] = useState("");
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setBody(null);
    setNotice("");
    getLoader<T>(`/resource/${key}`, { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        if (res.status === 401) {
          const next = window.location.pathname + window.location.search;
          window.location.assign(`/login?next=${encodeURIComponent(next)}`);
          return;
        }
        if (res.status === 403) {
          window.location.assign("/403");
          return;
        }
        if (res.ok && res.data) {
          setBody(unwrapResource<T>(res.data));
          return;
        }
        setNotice("Data tidak tersedia. Coba muat ulang.");
      })
      .catch(() => {
        if (!controller.signal.aborted) setNotice("Data gagal dimuat. Coba muat ulang.");
      });
    return () => controller.abort();
  }, [key, nonce]);

  return { body, notice, reload: useCallback(() => setNonce((n) => n + 1), []) };
}

const REQUEST_STATE: Record<RequestState, { label: string; tone: string }> = {
  awaiting_manager: { label: "Menunggu manajer", tone: "wait" },
  awaiting_owner: { label: "Menunggu pemilik akses", tone: "wait" },
  awaiting_extra: { label: "Menunggu persetujuan tambahan", tone: "wait" },
  provisioning: { label: "Diproses", tone: "open" },
  active: { label: "Aktif", tone: "ok" },
  refused: { label: "Ditolak", tone: "viol" },
  cancelled: { label: "Dibatalkan", tone: "sunk" },
  provisioning_failed: { label: "Gagal diproses", tone: "viol" },
};
const STEP_LABEL: Record<StepName, string> = {
  manager: "Manajer",
  owner: "Pemilik akses",
  privileged: "Persetujuan istimewa",
  finance: "Keuangan",
};

function stateOf(value: RequestState): { label: string; tone: string } {
  return REQUEST_STATE[value] ?? { label: "Menunggu", tone: "wait" };
}
function stepLabel(step: StepName): string {
  return STEP_LABEL[step] ?? step;
}
function dateOf(value: string | null | undefined): string {
  if (!value) return "—";
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return "—";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric", month: "short", year: "numeric",
  }).format(time);
}
function durationOf(days: number | null): string {
  return days === null || days === undefined ? "Tanpa batas" : `${days} hari`;
}
function currentStep(request: MyRequest): string {
  if (request.state === "refused" || request.state === "cancelled") return "Selesai";
  if (request.state === "active") return "Aktif";
  const active = request.steps.find((step) => step.state === "current" && step.kind !== "provisioning");
  return active ? stepLabel(active.kind as StepName) : "Menunggu";
}

/** SD-E2 — daftar akses SAYA: permintaan, akses aktif, perangkat. Tanpa form persetujuan. */
export function DeskMyAccessPage() {
  const { body, notice } = useDeskLoader<MinePayload>("portal/desk/mine");
  const { toast } = useToast();
  const toasted = useRef("");
  useEffect(() => {
    if (notice && toasted.current !== notice) {
      toasted.current = notice;
      toast(COPY.dataUnavailable, "dang");
    }
  }, [notice, toast]);
  const access = body?.access ?? null;
  const requests = access?.requests ?? [];
  const grants = access?.grants ?? [];
  const hardware = access?.hardware ?? [];

  return (
    <div className="sd-rise sd-page">
      <div className="sd-page-head">
        <h1 className="sd-title sd-page-title">Akses Saya</h1>
        <p className="sd-page-intro">
          Pantau permintaan, akses yang sedang Anda gunakan, dan perangkat yang terdaftar atas nama Anda.
        </p>
      </div>
      <div className="sd-page-cta">
        <Link to="/user/desk" className="sd-primary-btn">Minta akses</Link>
        <Link to="/user/desk" className="sd-link">Jelajahi katalog akses</Link>
      </div>
      {notice ? <p className="nh-error" role="alert">{notice}</p> : null}
      {!body && !notice ? <p className="nh-muted">Memuat data…</p> : null}

      {body ? (
        <>
          <section className="sd-section">
            <h2 className="sd-section-title">Permintaan saya</h2>
            {requests.length ? (
              <div className="sd-list">
                {requests.map((request) => {
                  const badge = stateOf(request.state);
                  return (
                    <article className="sd-item-card" key={request.id}>
                      <div className="sd-item-head">
                        <span className="sd-app-icon" aria-hidden="true">
                          {(request.appName[0] ?? "?").toUpperCase()}
                        </span>
                        <span className="sd-item-id">
                          <h3 className="sd-item-title">{request.appName}</h3>
                          <span className="sd-item-meta">
                            {request.tierName} · Tiket #{request.ticketNumber} · Diajukan {dateOf(request.createdAt)}
                          </span>
                        </span>
                        <span className={`sd-badge sd-badge-${badge.tone}`}>{badge.label}</span>
                      </div>
                      <p className="sd-item-note">
                        Tahap saat ini: {currentStep(request)} · {durationOf(request.durationDays)}
                      </p>
                      <div className="sd-item-foot">
                        <Link
                          to="/user/help/requests/$number"
                          params={{ number: String(request.ticketNumber) }}
                          className="sd-link"
                        >
                          Lihat tiket
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <p className="sd-empty">Anda belum memiliki permintaan akses.</p>
            )}
          </section>

          <section className="sd-section">
            <h2 className="sd-section-title">Akses aktif</h2>
            {grants.length ? (
              <div className="sd-list">
                {grants.map((grant) => (
                  <article className="sd-item-card" key={grant.id}>
                    <div className="sd-item-head">
                      <span className="sd-app-icon" aria-hidden="true">
                        {(grant.appName[0] ?? "?").toUpperCase()}
                      </span>
                      <span className="sd-item-id">
                        <h3 className="sd-item-title">{grant.appName}</h3>
                        <span className="sd-item-meta">{grant.tierName} · Diberikan {dateOf(grant.grantedAt)}</span>
                      </span>
                      <span className="sd-badge sd-badge-ok">Aktif</span>
                    </div>
                    <p className="sd-item-note">
                      Berlaku sampai {dateOf(grant.expiresOn)}
                    </p>
                  </article>
                ))}
              </div>
            ) : (
              <p className="sd-empty">Belum ada akses aktif atas nama Anda.</p>
            )}
          </section>

          <section className="sd-section">
            <h2 className="sd-section-title">Perangkat saya</h2>
            {hardware.length ? (
              <div className="sd-list">
                {hardware.map((device) => (
                  <article className="sd-item-card" key={device.id}>
                    <div className="sd-item-head">
                      <span className="sd-item-id">
                        <h3 className="sd-item-title">{device.model}</h3>
                        <span className="sd-item-meta">
                          {device.type} · {device.tag}
                        </span>
                      </span>
                      <span className="sd-badge sd-badge-open">{device.status}</span>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="sd-empty">Belum ada perangkat yang terdaftar.</p>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}

/**
 * SD-M1 — antrean persetujuan milik SAYA. Kosong → pesan eksplisit.
 * SA-0024 §6.1/§7.2: `portal/decideAction` kini terbuka untuk P1 (own-check
 * tetap); Setuju lewat dialog konfirmasi, Tolak lewat modal komentar
 * opsional. Sukses HANYA bila HTTP ok DAN `result.ok === true` (§9.3).
 */
export function DeskApprovalsPage() {
  const { body, notice, reload } = useDeskLoader<ApprovalsPayload>("portal/desk/approvals");
  const { toast } = useToast();
  const items = body?.items ?? [];
  const [busyId, setBusyId] = useState("");
  const [result, setResult] = useState("");
  const [confirmItem, setConfirmItem] = useState<ApprovalItem | null>(null);
  const [rejectItem, setRejectItem] = useState<ApprovalItem | null>(null);
  const [rejectComment, setRejectComment] = useState("");

  async function decide(item: ApprovalItem, choice: "approved" | "refused", comment = "") {
    setBusyId(item.approvalId);
    setResult("");
    const res = await callAction("portal", "decideAction", {
      __args: [item.approvalId, choice, comment],
    });
    setBusyId("");
    if (res.status === 401) {
      const next = window.location.pathname + window.location.search;
      window.location.assign(`/login?next=${encodeURIComponent(next)}`);
      return;
    }
    const inner = res.result as { ok?: unknown; error?: unknown } | undefined;
    if (res.status >= 400 || !res.ok || inner?.ok !== true) {
      const code =
        typeof inner?.error === "string" ? inner.error : (res.error?.code ?? "");
      let failure: string = COPY.decisionFail;
      if (res.status === 403 || code === "not_yours") failure = COPY.permission;
      else if (code === "withdrawn" || code === "decided") failure = COPY.decisionDecided;
      else if (res.status === 0) failure = COPY.networkFail;
      setResult(failure);
      toast(failure, "dang");
      if (code === "withdrawn" || code === "decided") reload();
      return;
    }
    const success = choice === "approved" ? COPY.approved : COPY.refused;
    setResult(success);
    toast(success, "ok");
    setConfirmItem(null);
    setRejectItem(null);
    setRejectComment("");
    reload();
  }

  return (
    <div className="sd-rise sd-page">
      <div className="sd-page-head">
        <h1 className="sd-title sd-page-title">Persetujuan</h1>
        <p className="sd-page-intro">
          Permintaan akses berikut menunggu keputusan Anda. Periksa pemohon dan akses yang diminta sebelum memutus.
        </p>
      </div>
      {notice ? <p className="nh-error" role="alert">{notice}</p> : null}
      {result ? <p className="sd-result" role="status">{result}</p> : null}
      {!body && !notice ? <p className="nh-muted">Memuat data…</p> : null}

      {body && items.length === 0 ? (
        <p className="sd-empty">Tidak ada persetujuan menunggu.</p>
      ) : null}

      {items.length ? (
        <div className="sd-list">
          {items.map((item) => {
            const steps = [item.step, ...item.merged].map(stepLabel).join(" + ");
            return (
              <article className="sd-item-card" key={item.approvalId}>
                <div className="sd-item-head">
                  <span className="sd-app-icon" aria-hidden="true">
                    {(item.app.name[0] ?? "?").toUpperCase()}
                  </span>
                  <span className="sd-item-id">
                    <h3 className="sd-item-title">{item.app.name}</h3>
                    <span className="sd-item-meta">
                      {item.tier.name} · Tiket #{item.ticketNumber} · Diajukan {dateOf(item.createdAt)}
                    </span>
                  </span>
                  <span className="sd-badge sd-badge-wait">Menunggu Anda</span>
                </div>
                <dl className="sd-item-details">
                  <div><dt>Pemohon</dt><dd>{item.requester.name}{item.onBehalfOfName ? ` ( diwakili ${item.onBehalfOfName} )` : ""}</dd></div>
                  <div><dt>Bagian</dt><dd>{item.requester.department ?? "—"}{item.requester.title ? ` · ${item.requester.title}` : ""}</dd></div>
                  <div><dt>Tahap</dt><dd>{steps}{item.after.length ? ` · setelahnya: ${item.after.map((a) => stepLabel(a.step)).join(", ")}` : ""}</dd></div>
                  <div><dt>Masa akses</dt><dd>{durationOf(item.durationDays)}</dd></div>
                  {item.peers ? <div><dt>Rekan sejawat</dt><dd>{item.peers.holding} dari {item.peers.total} memiliki akses ini</dd></div> : null}
                </dl>
                {item.justification ? <p className="sd-item-note">Alasan: {item.justification}</p> : null}
                <div className="sd-item-foot sd-decision-actions">
                  {/* SA-0024 §6.1 (G2): tautan tiket sering 404 untuk approver
                      non-pemilik — diganti catatan non-taut. */}
                  <span className="sd-item-note">Rincian permintaan ditampilkan di kartu ini.</span>
                  <span className="sd-decision-buttons">
                    <button
                      type="button"
                      className="sd-btn sd-btn-approve"
                      disabled={busyId === item.approvalId}
                      onClick={() => setConfirmItem(item)}
                    >
                      Setuju
                    </button>
                    <button
                      type="button"
                      className="sd-btn sd-btn-refuse"
                      disabled={busyId === item.approvalId}
                      onClick={() => {
                        setRejectComment("");
                        setRejectItem(item);
                      }}
                    >
                      Tolak
                    </button>
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}

      {confirmItem ? (
        <Modal title="Setujui permintaan?" onClose={() => setConfirmItem(null)}>
          <p>
            Setujui {confirmItem.app.name} — {confirmItem.tier.name} untuk{" "}
            {confirmItem.requester.name}?
          </p>
          <div className="nh-form-foot">
            <button
              type="button"
              className="nh-btn nh-btn-secondary"
              onClick={() => setConfirmItem(null)}
            >
              Batal
            </button>
            <button
              type="button"
              className="nh-btn nh-btn-primary"
              disabled={busyId === confirmItem.approvalId}
              onClick={() => decide(confirmItem, "approved", "")}
            >
              Ya, setujui
            </button>
          </div>
        </Modal>
      ) : null}

      {rejectItem ? (
        <Modal title="Tolak permintaan" onClose={() => setRejectItem(null)}>
          <form
            className="nh-form"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              decide(rejectItem, "refused", rejectComment.trim());
            }}
          >
            <label>
              Alasan penolakan (opsional)
              <textarea
                name="comment"
                rows={3}
                value={rejectComment}
                onChange={(e) => setRejectComment(e.target.value)}
                placeholder="Contoh: akses ini sudah tercakup layanan lain."
                autoFocus
              />
            </label>
            <p className="nh-muted">Alasan ini dibaca pemohon dan tercatat di riwayat.</p>
            <div className="nh-form-foot">
              <button
                type="button"
                className="nh-btn nh-btn-secondary"
                onClick={() => setRejectItem(null)}
              >
                Batal
              </button>
              <button
                type="submit"
                className="nh-btn nh-btn-primary"
                disabled={busyId === rejectItem.approvalId}
              >
                Kirim keputusan
              </button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

/** SD-M2 — riwayat keputusan. Read-only: TANPA tombol aksi. */
export function DeskHistoryPage() {
  const { body, notice } = useDeskLoader<HistoryPayload>("portal/desk/history");
  const rows = body?.rows ?? [];

  return (
    <div className="sd-rise sd-page">
      <div className="sd-page-head">
        <h1 className="sd-title sd-page-title">Riwayat</h1>
        <p className="sd-page-intro">
          Catatan keputusan yang sudah Anda ambil, beserta status akhir permintaannya. Halaman ini hanya untuk dilihat.
        </p>
      </div>
      {notice ? <p className="nh-error" role="alert">{notice}</p> : null}
      {!body && !notice ? <p className="nh-muted">Memuat data…</p> : null}

      {body && rows.length === 0 ? (
        <p className="sd-empty">Belum ada riwayat keputusan.</p>
      ) : null}

      {rows.length ? (
        <div className="sd-list">
          {rows.map((row) => {
            const approved = row.decision === "approved";
            const badge = stateOf(row.state);
            return (
              <article className="sd-item-card" key={row.approvalId}>
                <div className="sd-item-head">
                  <span className="sd-app-icon" aria-hidden="true">
                    {(row.appName[0] ?? "?").toUpperCase()}
                  </span>
                  <span className="sd-item-id">
                    <h3 className="sd-item-title">{row.appName}</h3>
                    <span className="sd-item-meta">
                      {row.tierName} · Tiket #{row.ticketNumber} · Diputus {dateOf(row.decidedAt)}
                    </span>
                  </span>
                  <span className={`sd-badge sd-badge-${approved ? "ok" : "viol"}`}>
                    {approved ? "Disetujui" : "Ditolak"}
                  </span>
                </div>
                <dl className="sd-item-details">
                  <div><dt>Pemohon</dt><dd>{row.requesterName}</dd></div>
                  <div><dt>Tahap</dt><dd>{stepLabel(row.step)}{row.merged.length ? ` + ${row.merged.map((m) => stepLabel(m)).join(" + ")}` : ""}</dd></div>
                  {row.via ? <div><dt>Cara</dt><dd>{row.via}</dd></div> : null}
                  <div><dt>Status akhir</dt><dd>{badge.label}</dd></div>
                </dl>
                {row.comment ? <p className="sd-item-note">Catatan: {row.comment}</p> : null}
                <div className="sd-item-foot">
                  <Link
                    to="/user/help/requests/$number"
                    params={{ number: String(row.ticketNumber) }}
                    className="sd-link"
                  >
                    Lihat tiket
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
