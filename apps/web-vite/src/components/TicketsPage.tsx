import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { callAction, getLoader } from "../lib/api";
import { COPY, focusFirstError, validEmail, type FieldErrors } from "../lib/form-copy";
import { Modal } from "./Modal";
import { useToast } from "./ToastStack";

type InboxRow = {
  id: string;
  number: number;
  subject: string;
  /** SA-0024 §8.1: tipe tiket untuk badge inbox. */
  type?: string | null;
  excerpt?: string | null;
  priority: string;
  status: string;
  contactName?: string | null;
  orgName?: string | null;
  updatedAt?: string;
  firstReplyDueAt?: string | null;
  resolveDueAt?: string | null;
};
type SavedView = { id: string; name: string; count?: number };
type InboxData = {
  rows: InboxRow[];
  total: number;
  counts?: Record<string, number>;
  savedViews?: SavedView[];
  firstLaunch: boolean;
  loadError: boolean;
};

/** Sama seperti DEFAULT_VIEWS di `apps/web/src/lib/data.ts` (label ID sesuai UI Vite). */
const VIEWS = [
  { key: "mine", label: "Tiket saya" },
  { key: "unassigned", label: "Belum ditugaskan" },
  { key: "breaching", label: "Segera melanggar" },
  { key: "resolved", label: "Baru selesai" },
  { key: "urgent", label: "Mendesak minggu ini" },
  { key: "escalation", label: "Eskalasi" },
] as const;

const STATUS_TONE: Record<string, string> = {
  new: "new",
  open: "open",
  waiting: "open",
  on_hold: "pause",
  resolved: "ok",
  closed: "closed",
};
const STATUS_LABEL: Record<string, string> = {
  new: "Baru",
  open: "Buka",
  waiting: "Menunggu",
  on_hold: "Ditunda",
  resolved: "Selesai",
  closed: "Ditutup",
};
const PRIORITY_TONE: Record<string, string> = {
  low: "closed",
  normal: "open",
  high: "wait",
  urgent: "dang",
};
const PRIORITY_LABEL: Record<string, string> = {
  low: "Rendah",
  normal: "Normal",
  high: "Tinggi",
  urgent: "Mendesak",
};
const PRIORITY_FLAGGED = new Set(["high", "urgent"]);

/** SA-0024 §8.1 — badge tipe di inbox; tipe lain/null tanpa badge. */
const TYPE_BADGE: Record<string, string> = {
  tool_request: "Alat baru",
  access_request: "Permintaan akses",
  hardware_problem: "Masalah perangkat",
};

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0] ?? "").join("").toUpperCase();
}

function relative(value?: string): string {
  if (!value) return "";
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return "";
  const minutes = Math.max(0, Math.round((Date.now() - time) / 60000));
  if (minutes < 1) return "baru";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}j`;
  return `${Math.floor(minutes / 1440)}h`;
}

function slaOf(row: InboxRow): { text: string; tone: string } | null {
  if (["resolved", "closed"].includes(row.status)) return null;
  const due = row.firstReplyDueAt ?? row.resolveDueAt;
  if (!due) return null;
  const time = Date.parse(due);
  if (!Number.isFinite(time)) return null;
  const minutes = Math.round((time - Date.now()) / 60000);
  if (minutes < 0) return { text: "Terlambat", tone: "dang" };
  if (minutes < 30) return { text: "< 30m", tone: "wait" };
  return { text: relative(new Date(time).toISOString()) || "SLA", tone: "sunk" };
}

/**
 * Daftar tiket — loader RSC → GET /v1/loaders/tickets/inbox (query diteruskan
 * apa adanya, sama seperti Next lama). Satu-satunya tombol primer "Buat tiket
 * (intake manual)" membuka modal client di atas daftar — manual intake /
 * on-behalf: agen mencatat laporan peminta, bukan self-service. Halaman penuh
 * /app/tickets/new tetap terdaftar sebagai route, tetapi tombol gandanya di
 * header dan di sini sudah dibuang agar tidak ada duplikasi.
 */
export function TicketsPage() {
  const navigate = useNavigate();
  const search = useLocation({ select: (l) => l.searchStr });
  const params = new URLSearchParams(search);
  const view = params.get("view") ?? "mine";
  const teamViewId = params.get("tv") ?? "";
  const { toast } = useToast();
  const [modal, setModal] = useState<null | "new" | "view">(null);
  const [data, setData] = useState<InboxData | null>(null);
  const [notice, setNotice] = useState("");
  const [formErrors, setFormErrors] = useState<FieldErrors>({});
  const [viewErrors, setViewErrors] = useState<FieldErrors>({});

  const load = () => {
    getLoader<InboxData>(`/tickets/inbox${search || ""}`).then((res) => {
      if (res.ok && res.data) {
        setData(res.data);
        setNotice("");
      } else if (res.status === 401) navigate({ to: "/login" });
      else if (res.status === 403) navigate({ to: "/403" });
      else setNotice("Tiket tidak dapat dimuat.");
    });
  };
  useEffect(load, [search]);

  const submitTicket = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const element = event.currentTarget;
    const fd = new FormData(element);
    const errors: FieldErrors = {};
    const rawEmail = String(fd.get("email") ?? "").trim();
    if (!rawEmail) errors.email = COPY.emailRequired;
    else if (!validEmail(rawEmail)) errors.email = "Email peminta tidak valid.";
    if (!String(fd.get("subject") ?? "").trim()) errors.subject = COPY.subjectRequired;
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstError(errors, element);
      return;
    }
    callAction("tickets", "createTicket", fd).then((res) => {
      if (!res.ok) {
        setNotice(res.error?.message ?? "Tiket gagal dibuat.");
        toast("Tiket gagal dibuat.", "dang");
        return;
      }
      toast("Tiket dibuat.", "ok");
      setFormErrors({});
      setModal(null);
      if (res.redirect) window.location.assign(res.redirect);
      else load();
    });
  };

  const submitView = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const element = event.currentTarget;
    const fd = new FormData(element);
    const errors: FieldErrors = {};
    if (!String(fd.get("name") ?? "").trim()) errors.name = COPY.namaRequired;
    setViewErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstError(errors, element);
      return;
    }
    callAction("tickets-new", "createView", fd).then((res) => {
      if (!res.ok) {
        setNotice(res.error?.message ?? "Tampilan gagal dibuat.");
        toast("Tampilan gagal dibuat.", "dang");
        return;
      }
      toast("Tampilan dibuat.", "ok");
      setViewErrors({});
      setModal(null);
      if (res.redirect) window.location.assign(res.redirect);
      else load();
    });
  };

  const rows = data?.rows ?? [];
  const activeName = teamViewId
    ? (data?.savedViews?.find((v) => v.id === teamViewId)?.name ?? "Tampilan tim")
    : (VIEWS.find((v) => v.key === view)?.label ?? "Tiket saya");

  return (
    <div className="nh-inbox">
      {/* Views panel — 232 px, seperti Next lama */}
      <nav className="nh-views" aria-label="Tampilan tiket">
        <div className="nh-views-group">Tampilan</div>
        {VIEWS.map((v) => (
          <a
            key={v.key}
            href={`/app/tickets?view=${v.key}`}
            className={`nh-view${!teamViewId && view === v.key ? " active" : ""}`}
          >
            <span className="nh-view-name">{v.label}</span>
            <span className="nh-view-count">{data?.counts?.[v.key] ?? 0}</span>
          </a>
        ))}
        {(data?.savedViews?.length ?? 0) > 0 ? (
          <>
            <div className="nh-view-rule" />
            <div className="nh-views-group">Tampilan tim</div>
            {data?.savedViews?.map((v) => (
              <a
                key={v.id}
                href={`/app/tickets?tv=${encodeURIComponent(v.id)}`}
                className={`nh-view${teamViewId === v.id ? " active" : ""}`}
              >
                <span className="nh-view-name">{v.name}</span>
                <span className="nh-view-count">{v.count ?? 0}</span>
              </a>
            ))}
          </>
        ) : null}
        <span className="nh-rail-spacer" />
        <button type="button" className="nh-view-new" onClick={() => setModal("view")}>+ Tampilan baru</button>
      </nav>

      <section className="nh-inbox-main">
        <div className="nh-inbox-head">
          <h1 className="nh-inbox-title">{activeName}</h1>
          <span className="nh-count-pill">{data?.total ?? 0}</span>
          <span className="nh-head-spacer" />
          <button type="button" className="nh-filter-btn" onClick={() => setModal("new")}>Buat tiket (intake manual)</button>
        </div>

        {notice ? <p className="nh-error nh-inline-alert" role="alert">{notice}</p> : null}

        <div className="nh-cards">
          {data?.loadError ? (
            <div className="nh-empty">
              <div className="nh-empty-card">
                <p className="nh-empty-title">Daftar tiket tidak tersedia</p>
                <p className="nh-muted">Coba muat ulang halaman ini.</p>
                <button type="button" className="nh-btn nh-btn-primary" onClick={load}>Coba lagi</button>
              </div>
            </div>
          ) : data?.firstLaunch ? (
            <div className="nh-empty">
              <div className="nh-empty-card">
                <span className="nh-empty-icon" aria-hidden="true">
                  <svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="5" width="18" height="14" rx="2.5" />
                    <path d="M3.5 7.5 12 13l8.5-5.5" />
                  </svg>
                </span>
                <p className="nh-empty-title">Belum ada tiket di workspace ini.</p>
                <p className="nh-muted">Buat tiket pertama untuk peminta (mis. laporan via telepon/WA/email).</p>
                <button type="button" className="nh-btn nh-btn-primary" onClick={() => setModal("new")}>Buat tiket untuk peminta</button>
              </div>
            </div>
          ) : rows.length === 0 && data ? (
            <div className="nh-empty">
              <div className="nh-empty-card">
                <p className="nh-empty-title">Tidak ada tiket di tampilan ini.</p>
                <p className="nh-muted">Ubah tampilan atau filter untuk melihat tiket lain.</p>
              </div>
            </div>
          ) : (
            rows.map((row) => {
              const sla = slaOf(row);
              const tone = STATUS_TONE[row.status] ?? "open";
              return (
                <Link
                  key={row.id}
                  to="/app/tickets/$number"
                  params={{ number: String(row.number) }}
                  className="nh-card"
                >
                  <span className="nh-avatar" aria-hidden="true">{initials(row.contactName ?? "?")}</span>
                  <span className="nh-card-body">
                    <span className="nh-card-line">
                      <span className="nh-card-num">#{row.number}</span>
                      <span className="nh-card-subject">{row.subject}</span>
                    </span>
                    <span className="nh-card-excerpt">
                      {[row.contactName, row.orgName, row.excerpt].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  {row.type && TYPE_BADGE[row.type] ? (
                    <span className="nh-pill nh-tone-open">{TYPE_BADGE[row.type]}</span>
                  ) : null}
                  {PRIORITY_FLAGGED.has(row.priority) ? (
                    <span className={`nh-pill nh-tone-${PRIORITY_TONE[row.priority] ?? "wait"}`}>
                      <span className="nh-pill-dot" />{PRIORITY_LABEL[row.priority] ?? row.priority}
                    </span>
                  ) : null}
                  {sla ? <span className={`nh-pill nh-tone-${sla.tone}`}>{sla.text}</span> : null}
                  <span className={`nh-pill nh-tone-${tone}`}>
                    <span className="nh-pill-dot" />{STATUS_LABEL[row.status] ?? row.status}
                  </span>
                  <span className="nh-activity">{relative(row.updatedAt)}</span>
                </Link>
              );
            })
          )}
        </div>

        <div className="nh-shortcuts">
          <span><kbd>j</kbd><kbd>k</kbd> navigasi</span>
          <span><kbd>↵</kbd> buka</span>
          <span><kbd>x</kbd> pilih</span>
          <span className="nh-kbd-spacer" />
          <span><i className="nh-live-dot" /> data tersinkron</span>
        </div>
      </section>

      {modal === "new" ? (
        <Modal
          title="Tiket baru — untuk peminta"
          onClose={() => { setModal(null); setFormErrors({}); }}
        >
          <p className="nh-muted nh-modal-hint">
            Tiket dibuat atas nama peminta (email di bawah), bukan atas nama Anda.
          </p>
          <form className="nh-form" onSubmit={submitTicket} noValidate>
            <label>
              Email peminta
              <input
                name="email"
                type="email"
                required
                aria-invalid={formErrors.email ? true : undefined}
                aria-describedby={formErrors.email ? "nh-ticket-email-err" : undefined}
              />
              {formErrors.email ? (
                <p id="nh-ticket-email-err" className="nh-field-error" role="alert">{formErrors.email}</p>
              ) : null}
            </label>
            <label>Nama<input name="name" type="text" /></label>
            <label>
              Subjek
              <input
                name="subject"
                type="text"
                required
                aria-invalid={formErrors.subject ? true : undefined}
                aria-describedby={formErrors.subject ? "nh-ticket-subject-err" : undefined}
              />
              {formErrors.subject ? (
                <p id="nh-ticket-subject-err" className="nh-field-error" role="alert">{formErrors.subject}</p>
              ) : null}
            </label>
            <label>Penjelasan<textarea name="body" /></label>
            <label>Prioritas
              <select name="priority" defaultValue="normal">
                <option value="low">Rendah</option>
                <option value="normal">Normal</option>
                <option value="high">Tinggi</option>
                <option value="urgent">Mendesak</option>
              </select>
            </label>
            <div className="nh-form-foot">
              <button type="button" className="nh-btn nh-btn-secondary" onClick={() => { setModal(null); setFormErrors({}); }}>Batal</button>
              <button type="submit" className="nh-btn nh-btn-primary">Simpan</button>
            </div>
          </form>
        </Modal>
      ) : null}
      {modal === "view" ? (
        <Modal title="Tampilan baru" onClose={() => { setModal(null); setViewErrors({}); }}>
          <form className="nh-form" onSubmit={submitView} noValidate>
            <label>
              Nama tampilan
              <input
                name="name"
                type="text"
                required
                aria-invalid={viewErrors.name ? true : undefined}
                aria-describedby={viewErrors.name ? "nh-view-name-err" : undefined}
              />
              {viewErrors.name ? (
                <p id="nh-view-name-err" className="nh-field-error" role="alert">{viewErrors.name}</p>
              ) : null}
            </label>
            <label className="nh-check"><input name="shared" type="checkbox" value="team" /> Bagikan ke tim</label>
            <div className="nh-form-foot">
              <button type="button" className="nh-btn nh-btn-secondary" onClick={() => { setModal(null); setViewErrors({}); }}>Batal</button>
              <button type="submit" className="nh-btn nh-btn-primary">Simpan</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
