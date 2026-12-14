/**
 * Katalog portal Desk (SD-E1) — port tampilan dari
 * `apps/web/src/components/desk/portal/catalogue.tsx`.
 *
 * Data dari loader `portal/desk` (Hono). Tidak ada business logic baru: kartu
 * mengarah ke /user/desk/mine (sudah dimiliki/diproses) atau /user/help/requests/new.
 * Seluruh presentasi di styles.css via kelas `.sd-*`, tanpa inline style.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { callAction, getLoader, unwrapResource } from "../lib/api";
import { COPY } from "../lib/form-copy";
import { useToast } from "./ToastStack";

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

export function DeskCataloguePage() {
  const [payload, setPayload] = useState<DeskPayload | null>(null);
  const [notice, setNotice] = useState("");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string | null>(null);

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
            const to = a.held || a.pending ? "/user/desk/mine" : "/user/help/requests/new";
            return (
              <Link key={a.id} to={to} className="sd-card sd-app-card">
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

      <Link to="/user/help/requests/new" className="sd-link sd-new-tool">Minta alat baru</Link>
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
        <Link to="/user/help/requests/new" className="sd-primary-btn">Minta akses</Link>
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

/** SD-M1 — antrean persetujuan milik SAYA. Kosong → pesan eksplisit. */
export function DeskApprovalsPage() {
  const { body, notice, reload } = useDeskLoader<ApprovalsPayload>("portal/desk/approvals");
  const { toast } = useToast();
  const items = body?.items ?? [];
  const [busyId, setBusyId] = useState("");
  const [result, setResult] = useState("");

  async function decide(item: ApprovalItem, choice: "approved" | "refused") {
    setBusyId(item.approvalId);
    setResult("");
    const res = await callAction("portal", "decideAction", {
      __args: [item.approvalId, choice, ""],
    });
    setBusyId("");
    if (!res.ok) {
      const failure = res.status === 403 ? COPY.permission : COPY.decisionFail;
      setResult(failure);
      toast(failure, "dang");
      return;
    }
    const success = choice === "approved" ? COPY.approved : COPY.refused;
    setResult(success);
    toast(success, "ok");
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
                  <Link
                    to="/user/help/requests/$number"
                    params={{ number: String(item.ticketNumber) }}
                    className="sd-link"
                  >
                    Lihat tiket
                  </Link>
                  <span className="sd-decision-buttons">
                    <button
                      type="button"
                      className="sd-btn sd-btn-approve"
                      disabled={busyId === item.approvalId}
                      onClick={() => decide(item, "approved")}
                    >
                      Setuju
                    </button>
                    <button
                      type="button"
                      className="sd-btn sd-btn-refuse"
                      disabled={busyId === item.approvalId}
                      onClick={() => decide(item, "refused")}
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
