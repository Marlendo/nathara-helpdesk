/**
 * Halaman portal Help — port 1:1 dari `apps/web/src/app/help/(portal)/*`.
 *
 * Data tetap dari loader Hono same-origin (`/v1/loaders/resource/portal/help*`),
 * tidak ada DB/secret di FE. Seluruh gaya lewat kelas `.pt-*` di styles.css:
 * NOL inline style, tidak ada HTML artikel mentah (parser light markup dipakai
 * ulang dari `lib/article-format.ts`), sehingga CSP tidak perlu unsafe-inline.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useParams } from "@tanstack/react-router";
import { callAction, getLoader, unwrapResource, type ActionResult } from "../lib/api";
import { fetchPortalMe } from "../lib/auth";
import { labelShortcutK } from "../lib/help-search";
import { excerpt, parseArticle, parseInline, readingMinutes } from "../lib/article-format";
import {
  COPY,
  fileCount,
  fileError,
  focusFirstError,
  isAttachmentFailure,
  validEmail,
  type FieldErrors,
} from "../lib/form-copy";
import { useToast } from "./ToastStack";

type Category = {
  id?: string;
  slug: string;
  name: string;
  description?: string | null;
  icon?: string | null;
  articleCount?: number;
};
type Popular = { slug: string; title: string; viewCount?: number };
type SearchRow = { title: string; slug: string; category?: string | null };
type HomePayload = { categories: Category[]; popular: Popular[] };
type SearchPayload = { rows: SearchRow[] };
type ArticleItem = { title: string; slug: string; bodyHtml?: string | null };
type ArticlePayload = {
  data: {
    article: ArticleItem & { id: string; updatedAt?: string; slug: string; title: string };
    related?: { title: string; slug: string }[];
    root?: { name: string; slug: string } | null;
    section?: { name: string; slug: string } | null;
  } | null;
};
type CategoryPayload = {
  data: {
    category: { id: string; name: string; description?: string | null; slug: string };
    sections: { id: string; name: string; articles: ArticleItem[] }[];
    directArticles: ArticleItem[];
    allCategories: { id: string; name: string; slug: string }[];
  } | null;
};

/** Satu pola loader untuk semua halaman portal: 401/403 → guard FE, 404 → pesan. */
function useResource<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [notice, setNotice] = useState("");
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setNotice("");
    getLoader<T>(path, { signal: controller.signal })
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
          setData(res.data);
          return;
        }
        setData(null);
        setNotice(
          res.status === 404
            ? "Data untuk halaman ini tidak tersedia."
            : "Data gagal dimuat. Coba muat ulang.",
        );
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setData(null);
        setNotice("Data gagal dimuat. Periksa koneksi lalu muat ulang.");
      });
    return () => controller.abort();
  }, [path, nonce]);

  return { data, notice, reload: () => setNonce((n) => n + 1) };
}

/** Hanya skema aman untuk tautan/gambar dari konten artikel. */
function safeHref(href: string): string {
  return /^(https?:\/\/|\/|#|mailto:)/i.test(href) ? href : "#";
}

function Inline({ text }: { text: string }) {
  return (
    <>
      {parseInline(text).map((token, i) => {
        switch (token.kind) {
          case "bold": return <strong key={i}>{token.text}</strong>;
          case "italic": return <em key={i}>{token.text}</em>;
          case "code": return <code key={i}>{token.text}</code>;
          case "link": return <a key={i} href={safeHref(token.href)}>{token.text}</a>;
          default: return <span key={i}>{token.text}</span>;
        }
      })}
    </>
  );
}

/** PT-03 — isi artikel 66ch, TANPA innerHTML. */
export function ArticleBody({ body }: { body: string }) {
  const blocks = useMemo(() => parseArticle(body), [body]);
  return (
    <div className="pt-prose">
      {blocks.map((block, i) => {
        switch (block.type) {
          case "h2":
            return <h2 key={i} id={block.id} className="pt-h2 pt-title">{block.text}</h2>;
          case "h3":
            return <h3 key={i} id={block.id}>{block.text}</h3>;
          case "callout":
            return (
              <div key={i} className="pt-callout">
                <span className="pt-callout-icon" aria-hidden="true">i</span>
                <span><Inline text={block.text} /></span>
              </div>
            );
          case "code":
            return (
              <div key={i} className="pt-code">
                {block.title ? <div className="pt-code-title">{block.title}</div> : null}
                <pre><code>{block.body}</code></pre>
              </div>
            );
          case "list":
            return block.ordered ? (
              <ol key={i} className="pt-steps">
                {block.items.map((item, j) => (
                  <li key={j}><span className="pt-step-no">{j + 1}</span><span><Inline text={item} /></span></li>
                ))}
              </ol>
            ) : (
              <ul key={i} className="pt-bullets">
                {block.items.map((item, j) => (
                  <li key={j}><span className="pt-bullet-dot" aria-hidden="true" /><span><Inline text={item} /></span></li>
                ))}
              </ul>
            );
          case "image":
            return /^(https?:\/\/|\/)/i.test(block.src)
              ? <img key={i} className="pt-article-image" src={block.src} alt={block.alt} />
              : null;
          default:
            return <p key={i}><Inline text={block.text} /></p>;
        }
      })}
    </div>
  );
}

/** PT-01 — hero search bar (h58, pill, hint ⌘K/Ctrl+K sesuai platform) dengan typeahead dari loader search. */
export function PortalSearchBar({ initial = "" }: { initial?: string }) {
  const [shortcutLabel] = useState(() =>
    labelShortcutK(
      typeof navigator === "undefined" ? "" : navigator.platform || navigator.userAgent || "",
    ),
  );
  const [q, setQ] = useState(initial);
  const [suggestions, setSuggestions] = useState<SearchRow[] | null>(null);
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) {
      setSuggestions(null);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await getLoader<SearchPayload>(
          `/resource/portal/help/search?q=${encodeURIComponent(query)}`,
          { signal: controller.signal },
        );
        if (res.ok && res.data) setSuggestions(res.data.rows ?? []);
      } catch {
        /* request dibatalkan */
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const showDropdown = open && q.trim().length >= 2 && suggestions !== null;

  return (
    <div
      className="pt-search"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <form className="pt-search-form" action="/user/help/search" role="search">
        <svg className="pt-search-icon" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
        <input
          ref={inputRef}
          className="pt-search-input"
          name="q"
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          placeholder="Cari di pusat bantuan…"
          autoComplete="off"
          aria-label="Cari di pusat bantuan"
        />
        <kbd className="pt-kbd" aria-hidden="true">{shortcutLabel}</kbd>
      </form>
      {showDropdown ? (
        <div className="pt-search-dropdown">
          {suggestions.length > 0 ? (
            suggestions.map((s) => (
              <Link key={s.slug} to="/user/help/articles/$slug" params={{ slug: s.slug }} className="pt-row pt-suggestion">
                <svg className="pt-suggestion-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                  <path d="M14 3v5h5" />
                  <path d="M19 8v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7z" />
                </svg>
                <span className="pt-suggestion-title">{s.title}</span>
                {s.category ? <span className="pt-suggestion-category">{s.category}</span> : null}
              </Link>
            ))
          ) : (
            <div className="pt-empty pt-empty-dropdown">
              <p className="pt-title pt-empty-title">Tidak ada hasil untuk “{q.trim()}”</p>
              <p className="pt-empty-body">Coba kata kunci yang lebih umum, atau jelaskan situasi Anda kepada tim kami.</p>
              <Link to="/user/help/requests/new" className="pt-solid-btn">Ajukan Tiket</Link>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Kartu CTA "Ajukan tiket" mengambang. Dibuat lewat portal ke <body> supaya
 * `position: fixed` benar-benar relatif ke viewport (lepas dari ancestor
 * berttransform/overflow). Default MAXIMIZE setiap kali halaman dimuat;
 * tombol di header men-minimize jadi bar kecil yang bisa diklik untuk buka.
 * Semua gaya lewat kelas `.pt-float-*` — NOL inline style (CSP style-src self).
 */
function FloatingTicketCard() {
  const [minimized, setMinimized] = useState(false);

  return createPortal(
    <aside
      className={minimized ? "pt-float-card pt-float-card--min" : "pt-float-card"}
      aria-label="Bantuan dan tiket"
    >
      <div
        className="pt-float-head"
        onClick={minimized ? () => setMinimized(false) : undefined}
      >
        <span className="pt-float-title">Tidak menemukan yang Anda cari?</span>
        <button
          type="button"
          className="pt-float-toggle"
          aria-expanded={!minimized}
          aria-controls="pt-float-body"
          aria-label={minimized ? "Buka kartu bantuan" : "Minimize kartu bantuan"}
          onClick={(event) => {
            event.stopPropagation();
            setMinimized((value) => !value);
          }}
        >
          <svg
            className="pt-float-chevron"
            viewBox="0 0 24 24"
            width="14"
            height="14"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      </div>
      <div className="pt-float-body" id="pt-float-body" hidden={minimized}>
        <p className="pt-cta-body">Tim kami rata-rata membalas dalam 34 menit pada jam kerja.</p>
        <Link to="/user/help/requests/new" className="pt-cta-button">Ajukan Tiket</Link>
      </div>
    </aside>,
    document.body,
  );
}

/** PT-01 — home: gradient hero, typeahead, categories, top articles, CTA card. */
export function HelpHomePage() {
  const { data, notice, reload } = useResource<HomePayload>("/resource/portal/help");
  // BE mengirim `{ key, data: { categories, popular } }` — bongkar envelope dulu.
  const body = unwrapResource<HomePayload>(data);
  const categories = body?.categories ?? [];
  const popular = body?.popular ?? [];

  return (
    <div className="pt-rise-hero">
      <div className="pt-hero">
        <div className="pt-hero-inner">
          <p className="pt-hero-eyebrow">PUSAT BANTUAN</p>
          <div className="pt-hero-copy">
            <h1 className="pt-title pt-hero-title">Ada yang bisa kami bantu?</h1>
            <p className="pt-hero-subtitle">
              Jelajahi panduan, atau hubungi tim kami Senin–Jumat, 09.00–18.00.
            </p>
          </div>
          <PortalSearchBar />
        </div>
      </div>

      <div className="pt-content">
        {notice ? <p className="nh-error" role="alert">{notice}</p> : null}
        {!data && !notice ? <p className="nh-muted">Memuat data…</p> : null}

        {categories.length > 0 ? (
          <section className="pt-section">
            <h2 className="pt-eyebrow">KATEGORI</h2>
            <div className="pt-category-grid">
              {categories.map((c) => (
                <Link key={c.id ?? c.slug} to="/user/help/categories/$slug" params={{ slug: c.slug }} className="pt-card-cat">
                  <span className="pt-card-icon">{c.icon ?? "◆"}</span>
                  <span className="pt-card-name">{c.name}</span>
                  {c.description ? <span className="pt-card-desc">{c.description}</span> : null}
                  <span className="pt-card-count">
                    <span className="pt-card-dot" aria-hidden="true" />
                    {c.articleCount ?? 0} artikel
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        <div className="pt-columns">
          {popular.length > 0 ? (
            <section className="pt-section pt-section-main">
              <h2 className="pt-eyebrow">PALING DILIHAT</h2>
              <div className="pt-list-card">
                {popular.map((a, i) => (
                  <Link key={a.slug} to="/user/help/articles/$slug" params={{ slug: a.slug }} className="pt-row pt-popular-row">
                    <span className="pt-title pt-popular-rank">{i + 1}</span>
                    <span className="pt-popular-title">{a.title}</span>
                    <span className="pt-popular-views">
                      {a.viewCount ?? 0} dilihat
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}

        </div>

        {notice ? <button type="button" className="pt-outline pt-reload" onClick={reload}>Muat ulang</button> : null}
      </div>
      <FloatingTicketCard />
    </div>
  );
}

/** PT-01 — hasil pencarian + state kosong identik dengan mockup. */
export function HelpSearchPage() {
  const search = useLocation({ select: (l) => l.searchStr });
  const q = useMemo(() => new URLSearchParams(search).get("q")?.trim() ?? "", [search]);
  const { data, notice } = useResource<SearchPayload>(
    q.length >= 2 ? `/resource/portal/help/search?q=${encodeURIComponent(q)}` : "/resource/portal/help/search",
  );
  const rows = unwrapResource<SearchPayload>(data)?.rows ?? [];

  return (
    <div className="pt-rise pt-page">
      <div className="pt-narrow">
        <nav className="pt-breadcrumb" aria-label="Jejak navigasi">
          <Link to="/user/help" className="pt-crumb-link">Bantuan</Link>
          <span>/</span>
          <span className="pt-crumb-current">Pencarian</span>
        </nav>
        <div className="pt-search-page-bar"><PortalSearchBar initial={q} /></div>
        {notice ? <p className="nh-error" role="alert">{notice}</p> : null}
        {!data && !notice ? <p className="nh-muted">Memuat data…</p> : null}

        {data && rows.length === 0 ? (
          <div className="pt-empty">
            <p className="pt-title pt-empty-title">Tidak ada hasil untuk “{q}”</p>
            <p className="pt-empty-body">Coba kata kunci yang lebih umum, atau jelaskan situasi Anda kepada tim kami.</p>
            <Link to="/user/help/requests/new" className="pt-solid-btn">Ajukan Tiket</Link>
          </div>
        ) : null}

        {rows.length > 0 ? (
          <>
            <h1 className="pt-search-results-title">Hasil untuk “{q}”</h1>
            <div className="pt-list-card">
              {rows.map((a) => (
                <Link key={a.slug} to="/user/help/articles/$slug" params={{ slug: a.slug }} className="pt-row pt-search-row">
                  <svg className="pt-suggestion-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                    <path d="M14 3v5h5" />
                    <path d="M19 8v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7z" />
                  </svg>
                  <span className="pt-search-row-title">{a.title}</span>
                  {a.category ? <span className="pt-suggestion-category">{a.category}</span> : null}
                </Link>
              ))}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}

/** PT-03 — artikel: breadcrumb, meta, isi 66ch, vote, terkait, TOC. */
export function HelpArticlePage() {
  const { slug = "" } = useParams({ strict: false }) as { slug?: string };
  const { data, notice } = useResource<ArticlePayload>(
    `/resource/portal/help/article?slug=${encodeURIComponent(slug)}`,
  );
  // Envelope loader `{ key, data }` → payload SPECIAL `{ data }` → isi artikel.
  // `data?.data` saja berhenti di `{ data }`, jadi `payload.article` selalu
  // undefined dan halaman salah mengatakan "Artikel tidak ditemukan.".
  const payload = unwrapResource<ArticlePayload>(data)?.data ?? null;
  const article = payload?.article ?? null;
  const body = article?.bodyHtml ?? "";
  const blocks = useMemo(() => parseArticle(body), [body]);
  const toc = blocks.filter((b) => b.type === "h2");

  return (
    <div className="pt-rise pt-page">
      {notice ? <p className="nh-error" role="alert">{notice}</p> : null}
      {!data && !notice ? <p className="nh-muted">Memuat data…</p> : null}
      {data && !article ? <p className="nh-muted">Artikel tidak ditemukan.</p> : null}
      {article ? (
        <div className="pt-article-grid">
          <div className="pt-article-main">
            <nav className="pt-breadcrumb" aria-label="Breadcrumb">
              <Link to="/user/help" className="pt-crumb-link">Help</Link>
              {payload?.root ? (
                <>
                  <span>/</span>
                  <Link to="/user/help/categories/$slug" params={{ slug: payload.root.slug }} className="pt-crumb-link">
                    {payload.root.name}
                  </Link>
                </>
              ) : null}
              <span>/</span>
              <span className="pt-crumb-current">{article.title}</span>
            </nav>
            <header className="pt-article-header">
              <h1 className="pt-title pt-article-title">{article.title}</h1>
              <p className="pt-article-meta">
                Updated {article.updatedAt ? new Date(article.updatedAt).toLocaleDateString() : "—"} · {readingMinutes(body)} min read
              </p>
            </header>
            <ArticleBody body={body} />
            <section className="pt-related-section">
              <h2 className="pt-eyebrow">Was this article helpful?</h2>
              <div className="pt-vote-row">
                <Link to="/user/help/requests/new" className="pt-outline pt-vote-btn">Yes</Link>
                <Link to="/user/help/requests/new" className="pt-outline pt-vote-btn">No</Link>
              </div>
            </section>
            {(payload?.related ?? []).length > 0 ? (
              <section className="pt-related-section">
                <h2 className="pt-eyebrow">Related articles</h2>
                {(payload?.related ?? []).map((r) => (
                  <Link key={r.slug} to="/user/help/articles/$slug" params={{ slug: r.slug }} className="pt-related">
                    <span className="pt-related-title">{r.title}</span>
                    <span aria-hidden="true" className="pt-related-arrow">→</span>
                  </Link>
                ))}
              </section>
            ) : null}
          </div>
          {toc.length > 0 ? (
            <aside className="pt-toc">
              <p className="pt-eyebrow pt-toc-head">On this page</p>
              {toc.map((h, i) => (
                <a key={h.id} href={`#${h.id}`} className={i === 0 ? "pt-toc-link pt-toc-active" : "pt-toc-link"}>
                  {h.type === "h2" ? h.text : null}
                </a>
              ))}
            </aside>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** PT-02 — kategori: accordion seksi, artikel, sidebar kategori lain. */
function ArticleRow({ article }: { article: ArticleItem }) {
  const summary = excerpt(article.bodyHtml ?? null);
  return (
    <Link to="/user/help/articles/$slug" params={{ slug: article.slug }} className="pt-row pt-category-row">
      <span className="pt-category-article-title">{article.title}</span>
      {summary ? <span className="pt-category-excerpt">{summary}</span> : null}
    </Link>
  );
}

export function HelpCategoryPage() {
  const { slug = "" } = useParams({ strict: false }) as { slug?: string };
  const { data, notice } = useResource<CategoryPayload>(
    `/resource/portal/help/category?slug=${encodeURIComponent(slug)}`,
  );
  // Sama seperti artikel: dua lapis envelope harus dibongkar (unwrapResource
  // untuk `{ key, data }`, lalu `.data` dari SPECIAL), bukan `data?.data` saja.
  const payload = unwrapResource<CategoryPayload>(data)?.data ?? null;
  const category = payload?.category ?? null;
  const sections = (payload?.sections ?? []).filter((s) => s.articles.length > 0);
  const direct = payload?.directArticles ?? [];

  return (
    <div className="pt-rise pt-page">
      {notice ? <p className="nh-error" role="alert">{notice}</p> : null}
      {!data && !notice ? <p className="nh-muted">Memuat data…</p> : null}
      {data && !category ? <p className="nh-muted">Kategori tidak ditemukan.</p> : null}
      {category ? (
        <div className="pt-article-grid">
          <div className="pt-article-main">
            <nav className="pt-breadcrumb" aria-label="Breadcrumb">
              <Link to="/user/help" className="pt-crumb-link">Help</Link>
              <span>/</span>
              <span className="pt-crumb-current">{category.name}</span>
            </nav>
            <header className="pt-category-header">
              <h1 className="pt-title pt-page-title">{category.name}</h1>
              {category.description ? <p className="pt-category-desc">{category.description}</p> : null}
            </header>
            {sections.length === 0 && direct.length > 0 ? (
              <div className="pt-list-card">{direct.map((a) => <ArticleRow key={a.slug} article={a} />)}</div>
            ) : (
              <div className="pt-accordion-list">
                {sections.map((s, i) => (
                  <details key={s.id} className="pt-acc pt-acc-card" open={i === 0}>
                    <summary className="pt-acc-summary">
                      <span className="pt-caret" aria-hidden="true">
                        <span className="pt-caret-o">▼</span><span className="pt-caret-c">▶</span>
                      </span>
                      <span className="pt-acc-name">{s.name}</span>
                      <span className="pt-acc-count">{s.articles.length} {s.articles.length === 1 ? "article" : "articles"}</span>
                    </summary>
                    <div className="pt-acc-body">
                      {s.articles.map((a) => <ArticleRow key={a.slug} article={a} />)}
                    </div>
                  </details>
                ))}
                {direct.length > 0 ? (
                  <details className="pt-acc pt-acc-card">
                    <summary className="pt-acc-summary">
                      <span className="pt-caret" aria-hidden="true">
                        <span className="pt-caret-o">▼</span><span className="pt-caret-c">▶</span>
                      </span>
                      <span className="pt-acc-name">Other articles</span>
                      <span className="pt-acc-count">{direct.length} {direct.length === 1 ? "article" : "articles"}</span>
                    </summary>
                    <div className="pt-acc-body">
                      {direct.map((a) => <ArticleRow key={a.slug} article={a} />)}
                    </div>
                  </details>
                ) : null}
              </div>
            )}
          </div>
          <aside className="pt-sidebar">
            <p className="pt-eyebrow pt-toc-head">Other categories</p>
            {(payload?.allCategories ?? []).map((c) => (
              <Link
                key={c.id}
                to="/user/help/categories/$slug"
                params={{ slug: c.slug }}
                className={c.id === category.id ? "pt-row pt-side-link pt-side-active" : "pt-row pt-side-link"}
              >
                {c.name}
              </Link>
            ))}
          </aside>
        </div>
      ) : null}
    </div>
  );
}

/* ========================================================================
 * Addendum 0015 — PT-04/05/06 (H5/H6/H7). Port bespoke dari Next lama;
 * TIDAK memakai ResourcePage/DataView/HELP_FORMS. Data tetap dari loader
 * same-origin, akses tetap via action bridge (guard askli ada di Hono).
 * ====================================================================== */

/** Dibagikan ke `UserDashboardPage` — satu definisi baris tiket (SA-0016 §4). */
export type PortalRequestRow = {
  number: number;
  subject: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string | null;
  closedAt?: string | null;
  lastMessage?: { authorType: string; authorName: string | null; createdAt: string } | null;
  messageCount?: number;
};
type MessageRow = {
  id: string;
  ticketId: string;
  authorType: string;
  authorId: string | null;
  bodyText: string;
  createdAt: string;
  /** Dibaca hanya bila sudah ada di payload — TANPA fetch/loader/BE baru. */
  authorEmail?: string | null;
  author?: { email?: string | null } | null;
};
/** `agentsById` dari BE berupa nama (string); bila suatu hari membawa objek, email ikut dibaca. */
type AgentRow = string | { name?: string | null; email?: string | null } | null | undefined;
type AttachmentRow = {
  id: string;
  messageId: string | null;
  filename: string;
  /** Dikirim loader portal (`portal-data.ts`); bila kosong, ukuran disembunyikan. */
  sizeBytes?: number | null;
};

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i;
function isImageFile(filename: string): boolean {
  return IMAGE_EXT.test(filename);
}
function formatBytes(size?: number | null): string {
  if (typeof size !== "number" || !Number.isFinite(size) || size < 0) return "";
  if (size < 1024) return `${size} B`;
  const units = ["KB", "MB", "GB"];
  let value = size / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${value.toLocaleString("id-ID", { maximumFractionDigits: value < 10 ? 1 : 0 })} ${units[unit]}`;
}
/**
 * Rute Hono same-origin `/v1/attachments/:id`: sesi portal dibawa browser
 * lewat cookie (credentials same-origin, sama seperti `getLoader`/`callAction`).
 * TIDAK ada token/email di URL — jangan pakai query string untuk auth.
 */
function attachmentUrl(id: string): string {
  return `/v1/attachments/${encodeURIComponent(id)}`;
}
type TicketRow = {
  id: string;
  number: number;
  subject: string;
  status: string;
  requesterId: string;
  createdAt: string;
};
type RequestDetail = {
  ticket: TicketRow;
  messages: MessageRow[];
  attachmentsByMessage?: unknown;
  agentsById?: unknown;
  requester?: { id: string; name: string | null; email: string } | null;
  csatSig?: { good?: string; bad?: string } | null;
};
type ActionBody = Record<string, unknown>;

/** Loader BE membungkus jawaban sebagai `{ key, data: … }` (`clean()`);
 *  beberapa SPECIAL membungkus satu level lagi (`{ data: detail }`). Ambil
 *  kontainer pertama yang memuat field yang diminta agar FE kebal terhadap
 *  kedua bentuk tanpa mengubah BE. */
function findContainer(body: unknown, field: string): ActionBody | null {
  let current: unknown = body;
  for (let depth = 0; depth < 4 && current && typeof current === "object" && !Array.isArray(current); depth += 1) {
    const object = current as ActionBody;
    if (field in object) return object;
    current = object.data;
  }
  return null;
}
export function pickField<T>(body: unknown, field: string): T | undefined {
  const container = findContainer(body, field);
  return container ? (container[field] as T) : undefined;
}
/** Map dari BE tiba sebagai object polos (atau pasangan `[k, v]`). */
function asRecord<T>(value: unknown): Record<string, T> {
  const out: Record<string, T> = {};
  if (!value) return out;
  if (Array.isArray(value)) {
    for (const entry of value) {
      if (Array.isArray(entry) && typeof entry[0] === "string") out[entry[0]] = entry[1] as T;
    }
    return out;
  }
  if (typeof value === "object") return value as Record<string, T>;
  return out;
}

/**
 * Loader portal dengan 401 → login (next terjaga) dan 403 → /403.
 * `soft403`: untuk prefetch scope opsional (organisasi) — 403 ditampilkan
 * sebagai notice lokal, TIDAK mengirim user keluar dari halaman daftar tiket.
 */
export function usePortalResource(path: string, soft403 = false) {
  const [body, setBody] = useState<unknown>(null);
  const [notice, setNotice] = useState("");
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setNotice("");
    setBody(null);
    getLoader<unknown>(path, { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        if (res.status === 401) {
          const next = window.location.pathname + window.location.search;
          window.location.assign(`/login?next=${encodeURIComponent(next)}`);
          return;
        }
        if (res.status === 403) {
          if (soft403) {
            setNotice("Tiket organisasi tidak tersedia.");
            return;
          }
          window.location.assign("/403");
          return;
        }
        if (res.ok && res.data) {
          setBody(res.data);
          return;
        }
        setNotice("Daftar tiket tidak tersedia. Coba muat ulang.");
      })
      .catch(() => {
        if (!controller.signal.aborted) setNotice("Daftar tiket tidak tersedia. Coba muat ulang.");
      });
    return () => controller.abort();
  }, [path, nonce, soft403]);
  return { body, notice, reload: () => setNonce((n) => n + 1) };
}

/** Email P1 untuk field read-only + `?e=` konfirmasi (bukan keputusan auth). */
function usePortalEmail(): string {
  const [email, setEmail] = useState("");
  useEffect(() => {
    let alive = true;
    fetchPortalMe().then((result) => {
      if (!alive || result.status !== 200) return;
      setEmail(result.portalMe?.user?.email ?? "");
    });
    return () => { alive = false; };
  }, []);
  return email;
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}
function relativeId(value?: string | null): string {
  if (!value) return "";
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return "";
  const minutes = Math.max(0, Math.round((Date.now() - time) / 60000));
  if (minutes < 1) return "baru saja";
  if (minutes < 60) return `${minutes} menit lalu`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} jam lalu`;
  return `${Math.floor(minutes / 1440)} hari lalu`;
}

const REQUEST_STATUS: Record<string, { label: string; tone: string }> = {
  new: { label: "Baru", tone: "new" },
  open: { label: "Terbuka", tone: "open" },
  waiting: { label: "Menunggu balasan Anda", tone: "wait" },
  on_hold: { label: "Ditunda", tone: "hold" },
  resolved: { label: "Selesai", tone: "ok" },
  closed: { label: "Ditutup", tone: "closed" },
};
function statusOf(status: string): { label: string; tone: string } {
  return REQUEST_STATUS[status] ?? { label: status, tone: "open" };
}
function activityLabel(row: PortalRequestRow): string {
  if (row.status === "resolved") return `Selesai ${relativeId(row.resolvedAt ?? row.updatedAt)}`;
  if (row.status === "closed") return `Ditutup ${relativeId(row.closedAt ?? row.updatedAt)}`;
  if (row.status === "waiting") return `Menunggu balasan Anda sejak ${relativeId(row.lastMessage?.createdAt ?? row.updatedAt)}`;
  const last = row.lastMessage;
  if (last?.authorType === "agent" && last.authorName) {
    return `${firstName(last.authorName)} membalas ${relativeId(last.createdAt)}`;
  }
  if (last && (row.messageCount ?? 0) > 1) return `Anda membalas ${relativeId(last.createdAt)}`;
  return `Dibuat ${relativeId(row.createdAt)}`;
}

const REQUEST_TABS = [
  { key: "open", label: "Terbuka" },
  { key: "solved", label: "Selesai" },
  { key: "all", label: "Semua" },
  { key: "org", label: "Organisasi saya" },
] as const;
type RequestTab = (typeof REQUEST_TABS)[number]["key"];
/** Satu-satunya definisi terbuka-vs-selesai, dipakai H5 + dashboard /user (R5). */
export const OPEN_STATUSES = new Set(["new", "open", "waiting", "on_hold"]);

/**
 * H5 /user/help/requests — PT-05: daftar Tiket Saya (bukan tabel generik/DataView).
 *
 * Tab Terbuka/Selesai/Semua/Organisasi saya = state LOKAL, bukan route. `?tab=`
 * dibaca sekali sebagai initial state; klik tab hanya setState → ganti panel
 * dengan transisi CSS. Kedua scope di-prefetch sekali di mount sehingga ganti
 * tab tidak memicu fetch/loader baru (3 tab memakai `mine`, 1 `organization`).
 */
export function HelpRequestsPage() {
  const search = useLocation({ select: (l) => l.searchStr });
  const [tab, setTab] = useState<RequestTab>(() => {
    const raw = new URLSearchParams(search).get("tab");
    return REQUEST_TABS.find((t) => t.key === raw)?.key ?? "open";
  });

  // Prefetch sekali di mount — path konstan, tidak bergantung pada `tab`.
  const mine = usePortalResource("/resource/portal/help/requests?scope=mine");
  const org = usePortalResource("/resource/portal/help/requests?scope=organization", true);
  const active = tab === "org" ? org : mine;
  const { body, notice, reload } = active;
  const rows = pickField<PortalRequestRow[]>(body, "rows") ?? [];
  const visible =
    tab === "open"
      ? rows.filter((r) => OPEN_STATUSES.has(r.status))
      : tab === "solved"
        ? rows.filter((r) => r.status === "resolved" || r.status === "closed")
        : rows;

  return (
    <div className="pt-rise pt-page">
      <div className="pt-narrow">
        <div className="pt-request-head">
          <h1 className="pt-title pt-page-title">Tiket Saya</h1>
          <Link to="/user/help/requests/new" className="pt-solid-btn">Ajukan Tiket</Link>
        </div>

        <nav className="pt-tabs" aria-label="Filter tiket">
          {REQUEST_TABS.map((t) => (
            <button
              type="button"
              key={t.key}
              onClick={() => setTab(t.key)}
              className={tab === t.key ? "pt-tab pt-tab-active" : "pt-tab"}
              aria-pressed={tab === t.key}
            >
              {t.label}
            </button>
          ))}
        </nav>

        {/* key={tab} → panel masuk (fade/geser) via CSS, tanpa navigate/loader. */}
        <div key={tab} className="pt-tab-panel">
          {notice ? <p className="nh-error" role="alert">{notice}</p> : null}
          {!body && !notice ? <p className="nh-muted">Memuat tiket…</p> : null}

          {body && visible.length === 0 && !notice ? (
            <div className="pt-empty">
              <svg viewBox="0 0 64 64" width="76" height="76" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <rect x="12" y="8" width="40" height="48" rx="6" />
                <path d="M22 22h20M22 32h20M22 42h12" className="pt-empty-mark" />
              </svg>
              <p className="pt-title pt-empty-title">Belum ada tiket</p>
              <p className="pt-empty-body">
                Tiket yang Anda ajukan akan tampil di sini. Jika butuh bantuan, ajukan tiket baru.
              </p>
              <Link to="/user/help/requests/new" className="pt-solid-btn">Ajukan Tiket</Link>
            </div>
          ) : null}

          {visible.length > 0 ? (
            <div className="pt-list-card">
              {visible.map((row) => {
                const status = statusOf(row.status);
                return (
                  <Link
                    key={row.number}
                    to="/user/help/requests/$number"
                    params={{ number: String(row.number) }}
                    className="pt-row pt-request-row"
                  >
                    <span className="pt-request-ref">#{row.number}</span>
                    <span className="pt-request-main">
                      <span className="pt-request-subject">{row.subject}</span>
                      <span className="pt-request-activity">{activityLabel(row)}</span>
                    </span>
                    {row.status === "waiting" ? (
                      <span className="pt-badge pt-badge-wait">Menunggu balasan Anda</span>
                    ) : null}
                    <span className={`pt-badge pt-badge-${status.tone}`}>
                      <span className="pt-badge-dot" aria-hidden="true" />{status.label}
                    </span>
                  </Link>
                );
              })}
            </div>
          ) : null}

          {notice ? <button type="button" className="pt-outline pt-reload" onClick={reload}>Muat ulang</button> : null}
        </div>
      </div>
    </div>
  );
}

/** HelpDesk IT — jenis tiket: Teknis + Fitur saja. */
const REQUEST_TYPES = [
  { value: "technical", label: "Teknis", desc: "Masalah penggunaan, akses, atau gangguan sistem." },
  { value: "feature", label: "Fitur", desc: "Usulan peningkatan atau tiket fitur baru." },
] as const;
const URGENCIES = [
  { value: "low", label: "Rendah" },
  { value: "normal", label: "Normal" },
  { value: "high", label: "Tinggi" },
] as const;

/** Nomor tiket hanya dibacakan oleh BE (redirect action); FE jangan menebak. */
function referenceOf(result: ActionResult): string {
  const value = result.result as { number?: unknown } | undefined;
  if (value && typeof value.number === "number" && Number.isFinite(value.number)) return String(value.number);
  const match = result.redirect?.match(/\/user\/help\/requests\/(\d+)/);
  return match?.[1] ?? "";
}

/** H6 /user/help/requests/new — PT-04: form Ajukan Tiket (field lengkap). */
export function HelpRequestNewPage() {
  const { body, notice } = usePortalResource("/resource/portal/help/requests/new");
  const modules = pickField<string[]>(body, "modules") ?? [];
  const email = usePortalEmail();
  const { redirectWithToast, toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [submitNotice, setSubmitNotice] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [summary, setSummary] = useState("");

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const element = event.currentTarget;
    const form = new FormData(element);
    if (email) form.set("email", email);

    // Validasi client: JANGAN panggil BE bila ada field kosong/tidak valid.
    const errors: FieldErrors = {};
    if (!email) {
      const raw = String(form.get("email") ?? "").trim();
      if (!raw) errors.email = COPY.emailRequired;
      else if (!validEmail(raw)) errors.email = COPY.emailInvalid;
    }
    if (!String(form.get("subject") ?? "").trim()) errors.subject = COPY.subjectRequired;
    const description = String(form.get("body") ?? "").trim();
    if (description.length < 10) errors.body = COPY.descriptionMin;
    const fileInput = element.elements.namedItem("files");
    const files = fileInput instanceof HTMLInputElement ? fileInput.files : null;
    const fileMessage = fileError(files);
    if (fileMessage) errors.files = fileMessage;

    setFieldErrors(errors);
    const count = Object.keys(errors).length;
    setSummary(count > 1 ? COPY.summary(count) : "");
    if (count > 0) {
      focusFirstError(errors, element);
      return;
    }

    setBusy(true);
    setSubmitNotice("");
    const res = await callAction("help", "submitRequest", form);
    setBusy(false);
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        window.location.assign("/login?next=/user/help/requests/new");
        return;
      }
      setSubmitNotice(res.error?.message ?? COPY.ticketFail);
      toast(isAttachmentFailure(res.error) ? COPY.attachmentFail : COPY.ticketFail, "dang");
      return;
    }

    const params = new URLSearchParams();
    const number = referenceOf(res);
    if (number) params.set("n", number);
    params.set("e", email || String(form.get("email") ?? ""));
    const attached = fileCount(files);
    const message = attached > 0
      ? `${COPY.ticketSent} ${COPY.attachment(attached)}`
      : COPY.ticketSent;
    redirectWithToast(`/user/help/requests/submitted?${params.toString()}`, message);
  };

  return (
    <div className="pt-rise pt-page">
      <div className="pt-form-narrow">
        <header className="pt-request-intro">
          <h1 className="pt-title pt-page-title">Ajukan Tiket</h1>
          <p className="pt-request-subtitle">
            Ceritakan kendala Anda — tim HelpDesk menindaklanjuti sesuai SLA.
          </p>
        </header>

        {notice ? <p className="nh-error" role="alert">{notice}</p> : null}
        {summary ? <p className="nh-form-summary" role="alert">{summary}</p> : null}
        {submitNotice ? <p className="nh-error" role="alert">{submitNotice}</p> : null}

        <form className="pt-request-form" onSubmit={submit} noValidate>
          <fieldset className="pt-request-fieldset">
            <legend className="pt-label">Jenis tiket</legend>
            <div className="pt-request-cards">
              {REQUEST_TYPES.map((type, i) => (
                <label key={type.value} className="pt-choice pt-request-choice">
                  <input type="radio" name="type" value={type.value} defaultChecked={i === 0} />
                  <span className="pt-choice-name">{type.label}</span>
                  <span className="pt-request-choice-desc">{type.desc}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="pt-request-field">
            <label htmlFor="pt-email" className="pt-label">Email</label>
            {email ? (
              <>
                <div id="pt-email" className="pt-input pt-request-readonly">{email}</div>
                <input type="hidden" name="email" value={email} />
              </>
            ) : (
              <>
                <input
                  id="pt-email"
                  name="email"
                  type="email"
                  required
                  className="pt-input pt-request-input"
                  aria-invalid={fieldErrors.email ? true : undefined}
                  aria-describedby={fieldErrors.email ? "pt-email-err" : undefined}
                />
                {fieldErrors.email ? (
                  <p id="pt-email-err" className="nh-field-error" role="alert">{fieldErrors.email}</p>
                ) : null}
              </>
            )}
          </div>

          <div className="pt-request-field">
            <label htmlFor="pt-subject" className="pt-label">Subjek</label>
            <input
              id="pt-subject"
              name="subject"
              type="text"
              required
              className="pt-input pt-request-input"
              aria-invalid={fieldErrors.subject ? true : undefined}
              aria-describedby={fieldErrors.subject ? "pt-subject-err" : undefined}
            />
            {fieldErrors.subject ? (
              <p id="pt-subject-err" className="nh-field-error" role="alert">{fieldErrors.subject}</p>
            ) : null}
          </div>

          <div className={modules.length > 1 ? "pt-request-pair" : "pt-request-field"}>
            {modules.length > 0 ? (
              <div className="pt-request-field">
                <label htmlFor="pt-module" className="pt-label">Modul terkait</label>
                <select id="pt-module" name="module" className="pt-input pt-request-input">
                  {modules.map((module) => <option key={module} value={module}>{module}</option>)}
                </select>
              </div>
            ) : null}
            <div className="pt-request-field">
              <label htmlFor="pt-urgency" className="pt-label">Urgensi</label>
              <select id="pt-urgency" name="urgency" defaultValue="normal" className="pt-input pt-request-input">
                {URGENCIES.map((urgency) => (
                  <option key={urgency.value} value={urgency.value}>{urgency.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="pt-request-field">
            <label htmlFor="pt-body" className="pt-label">Deskripsi</label>
            <textarea
              id="pt-body"
              name="body"
              required
              className="pt-input pt-request-textarea"
              aria-invalid={fieldErrors.body ? true : undefined}
              aria-describedby={fieldErrors.body ? "pt-body-err" : undefined}
            />
            {fieldErrors.body ? (
              <p id="pt-body-err" className="nh-field-error" role="alert">{fieldErrors.body}</p>
            ) : null}
          </div>

          <div className="pt-request-field">
            <label htmlFor="pt-files" className="pt-label">Lampiran</label>
            <input
              id="pt-files"
              name="files"
              type="file"
              multiple
              className="pt-input pt-request-file"
              aria-invalid={fieldErrors.files ? true : undefined}
              aria-describedby={fieldErrors.files ? "pt-files-err" : undefined}
            />
            {fieldErrors.files ? (
              <p id="pt-files-err" className="nh-field-error" role="alert">{fieldErrors.files}</p>
            ) : null}
          </div>

          <button type="submit" className="pt-solid-btn pt-request-send" disabled={busy}>
            {busy ? "Mengirim…" : "Kirim tiket"}
          </button>
        </form>
      </div>
    </div>
  );
}

/** H7 /user/help/requests/$number — PT-06: thread + balasan + CSAT + sidebar. */
export function HelpRequestDetailPage() {
  const { number = "" } = useParams({ strict: false }) as { number?: string };
  const { body, notice, reload } = usePortalResource(
    `/resource/portal/help/requests/number?number=${encodeURIComponent(number)}`,
  );
  const detail = findContainer(body, "ticket") as unknown as RequestDetail | null;
  const ticket = detail?.ticket ?? null;
  const messages = detail?.messages ?? [];
  const agents = asRecord<AgentRow>(detail?.agentsById);
  const attachments = asRecord<AttachmentRow[]>(detail?.attachmentsByMessage);
  const hasAttachments = Object.values(attachments).some((list) => list.length > 0);
  const requester = detail?.requester ?? null;
  const email = usePortalEmail();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [actionNotice, setActionNotice] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [preview, setPreview] = useState<{ id: string; name: string } | null>(null);
  const previewTriggerRef = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!preview) return;
    // Lock scroll lewat kelas CSS (bukan inline style) — CSP style-src 'self'.
    document.body.classList.add("pt-lightbox-open");
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPreview(null);
        return;
      }
      // Jaga fokus tetap di dialog walau halaman di balik overlay bisa di-tab.
      if (event.key !== "Tab") return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusables = Array.from(
        dialog.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), [tabindex]:not([tabindex='-1'])"),
      );
      if (focusables.length === 0) return;
      const first = focusables.at(0);
      const last = focusables.at(-1);
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.classList.remove("pt-lightbox-open");
      previewTriggerRef.current?.focus();
      previewTriggerRef.current = null;
    };
  }, [preview]);

  // BE sudah menyaring kepemilikan (data null untuk orang lain). Email dipakai
  // hanya untuk membedakan tiket organisasi dari tiket milik-sendiri.
  const isMine = email && requester?.email
    ? email.toLowerCase() === requester.email.toLowerCase()
    : true;
  const canReply = ticket ? isMine && ticket.status !== "closed" : false;
  const showCsat = ticket ? isMine && ticket.status === "resolved" : false;
  const status = ticket ? statusOf(ticket.status) : null;

  const run = async (
    action: string,
    fields: FormData | Record<string, unknown>,
    okMessage: string,
    failMessage: string,
    onSuccess?: () => void,
  ) => {
    setBusy(true);
    setActionNotice("");
    const res = await callAction("help", action, fields);
    setBusy(false);
    if (!res.ok) {
      const failure = isAttachmentFailure(res.error) ? COPY.attachmentFail : failMessage;
      setActionNotice(res.error?.message ?? failure);
      toast(failure, "dang");
      return;
    }
    toast(okMessage, "ok");
    onSuccess?.();
    reload();
  };
  const reply = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ticket || busy) return;
    const element = event.currentTarget;
    const form = new FormData(element);
    const errors: FieldErrors = {};
    const text = String(form.get("body") ?? "").trim();
    if (!text) errors.body = COPY.replyRequired;
    else if (text.length < 10) errors.body = COPY.replyMin;
    const fileInput = element.elements.namedItem("files");
    const files = fileInput instanceof HTMLInputElement ? fileInput.files : null;
    const fileMessage = fileError(files);
    if (fileMessage) errors.files = fileMessage;
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstError(errors, element);
      return;
    }
    const attached = fileCount(files);
    const ok = attached > 0 ? `${COPY.replySent} ${COPY.attachment(attached)}` : COPY.replySent;
    void run("replyToRequest", form, ok, COPY.replyFail, () => {
      element.reset();
      setFieldErrors({});
    });
  };
  const toggle = () => {
    if (!ticket || busy) return;
    const wasResolved = ticket.status === "resolved";
    void run(
      "toggleRequestResolved",
      { number: ticket.number },
      wasResolved ? COPY.ticketReopened : COPY.ticketResolved,
      COPY.genericFail,
    );
  };

  return (
    <div className="pt-rise pt-page">
      {notice ? <p className="nh-error" role="alert">{notice}</p> : null}
      {!body && !notice ? <p className="nh-muted">Memuat tiket…</p> : null}
      {body && !ticket ? <p className="pt-title pt-empty-title">Tiket tidak ditemukan.</p> : null}
      {actionNotice ? <p className="nh-error" role="alert">{actionNotice}</p> : null}

      {ticket ? (
        <div className="pt-request-detail-grid">
          <div className="pt-request-thread">
            <nav className="pt-breadcrumb" aria-label="Breadcrumb">
              <Link to="/user/help/requests" className="pt-crumb-link">Tiket Saya</Link>
              <span>/</span>
              <span className="pt-crumb-current">#{ticket.number}</span>
            </nav>
            <h1 className="pt-title pt-request-title">Detail Tiket #{ticket.number}</h1>
            <p className="pt-request-h1">{ticket.subject}</p>

            <div className="pt-request-messages">
              {messages.map((message) => {
                const isAgent = message.authorType === "agent";
                const agent = isAgent && message.authorId ? agents[message.authorId] : null;
                const agentName = typeof agent === "string" ? agent : agent?.name ?? "";
                const agentEmail = typeof agent === "object" && agent ? agent.email ?? "" : "";
                const isMe = message.authorType === "contact" && !!requester && message.authorId === requester.id;
                const author = isAgent
                  ? `${agentName || "Tim HelpDesk"} · Nathara HelpDesk`
                  : isMe ? "Anda" : requester?.name || requester?.email || "Peminta";
                // Email diambil hanya dari payload yang sudah ada; kosong → tanpa kurung.
                const authorEmail = (
                  (isAgent ? agentEmail : "") ||
                  message.authorEmail ||
                  message.author?.email ||
                  (isMe ? requester?.email ?? email : "")
                ).trim();
                const files = attachments[message.id] ?? [];
                return (
                  <article key={message.id} className="pt-thread-item pt-request-message">
                    <div className="pt-msg-card">
                      <div className="pt-msg-head">
                        <span className="pt-msg-author">
                          {author}
                          {authorEmail ? <span className="pt-msg-email"> ({authorEmail})</span> : null}
                        </span>
                        <time className="pt-msg-time" dateTime={message.createdAt}>
                          {new Date(message.createdAt).toLocaleString("id-ID")}
                        </time>
                      </div>
                      <p className="pt-msg-body">{message.bodyText}</p>
                      {files.length > 0 ? (
                        <div className="pt-msg-files">
                          {files.map((file) => {
                            const url = attachmentUrl(file.id);
                            const size = formatBytes(file.sizeBytes);
                            return (
                              <span key={file.id} className="pt-msg-file">
                                {isImageFile(file.filename) ? (
                                  <button
                                    type="button"
                                    className="pt-msg-file-thumb-btn"
                                    onClick={(event) => {
                                      previewTriggerRef.current = event.currentTarget;
                                      setPreview({ id: file.id, name: file.filename });
                                    }}
                                    aria-label={`Lihat gambar ${file.filename}`}
                                  >
                                    <img className="pt-msg-file-thumb" src={url} alt={file.filename} loading="lazy" />
                                  </button>
                                ) : null}
                                <a
                                  className="pt-msg-file-link"
                                  href={url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={file.filename}
                                >
                                  📎 <span className="pt-msg-file-name">{file.filename}</span>
                                  {size ? <span className="pt-msg-file-size">{size}</span> : null}
                                </a>
                              </span>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Loader BE mengirim `attachmentsByMessage` sebagai Map → JSON `{}`.
                Jangan diam: beri tahu user bila tidak ada lampiran yang bisa dibaca. */}
            {detail && !hasAttachments ? (
              <p className="pt-msg-files-empty" role="status">Lampiran tidak tersedia.</p>
            ) : null}

            {showCsat ? (
              <section className="pt-csat">
                <p className="pt-title pt-csat-title">Apakah artikel/penanganan ini membantu?</p>
                <div className="pt-csat-actions">
                  <a
                    className="pt-outline pt-csat-btn"
                    href={`/api/csat?t=${encodeURIComponent(ticket.id)}&s=good&sig=${encodeURIComponent(detail?.csatSig?.good ?? "")}`}
                  >
                    😊 Puas
                  </a>
                  <a
                    className="pt-outline pt-csat-btn"
                    href={`/api/csat?t=${encodeURIComponent(ticket.id)}&s=bad&sig=${encodeURIComponent(detail?.csatSig?.bad ?? "")}`}
                  >
                    😕 Tidak puas
                  </a>
                </div>
              </section>
            ) : null}

            {canReply ? (
              <form className="pt-reply" onSubmit={reply} noValidate>
                <input type="hidden" name="number" value={ticket.number} />
                <textarea
                  name="body"
                  required
                  placeholder="Tulis balasan…"
                  className="pt-input pt-reply-input"
                  aria-invalid={fieldErrors.body ? true : undefined}
                  aria-describedby={fieldErrors.body ? "pt-reply-body-err" : undefined}
                />
                {fieldErrors.body ? (
                  <p id="pt-reply-body-err" className="nh-field-error" role="alert">{fieldErrors.body}</p>
                ) : null}
                <div className="pt-reply-foot">
                  <input
                    name="files"
                    type="file"
                    multiple
                    className="pt-reply-file"
                    aria-invalid={fieldErrors.files ? true : undefined}
                    aria-describedby={fieldErrors.files ? "pt-reply-files-err" : undefined}
                  />
                  <button type="submit" className="pt-solid-btn pt-reply-send" disabled={busy}>Kirim</button>
                </div>
                {fieldErrors.files ? (
                  <p id="pt-reply-files-err" className="nh-field-error" role="alert">{fieldErrors.files}</p>
                ) : null}
              </form>
            ) : null}
          </div>

          <aside className="pt-request-side">
            <div className="pt-list-card">
              <div className="pt-row pt-meta-row">
                <span className="pt-meta-label">Status</span>
                <span className={`pt-badge pt-badge-${status?.tone ?? "open"}`}>{status?.label ?? ticket.status}</span>
              </div>
              <div className="pt-row pt-meta-row">
                <span className="pt-meta-label">Dibuat</span>
                <span>{new Date(ticket.createdAt).toLocaleDateString("id-ID")}</span>
              </div>
              <div className="pt-row pt-meta-row">
                <span className="pt-meta-label">Referensi</span>
                <span className="pt-meta-ref">#{ticket.number}</span>
              </div>
            </div>
            {isMine && ticket.status !== "closed" ? (
              <button type="button" className="pt-outline pt-request-toggle" disabled={busy} onClick={toggle}>
                {ticket.status === "resolved" ? "Buka kembali" : "Tandai selesai"}
              </button>
            ) : null}
          </aside>
        </div>
      ) : null}

      {preview
        ? createPortal(
            <div
              ref={dialogRef}
              className="pt-lightbox"
              role="dialog"
              aria-modal="true"
              aria-label={`Pratinjau ${preview.name}`}
              onClick={() => setPreview(null)}
            >
              <div className="pt-lightbox-panel" onClick={(event) => event.stopPropagation()}>
                <div className="pt-lightbox-bar">
                  <span className="pt-lightbox-name">{preview.name}</span>
                  <a
                    className="pt-outline pt-lightbox-open"
                    href={attachmentUrl(preview.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Buka tab baru
                  </a>
                  <button type="button" className="pt-outline pt-lightbox-close" autoFocus onClick={() => setPreview(null)}>
                    Tutup
                  </button>
                </div>
                <img className="pt-lightbox-img" src={attachmentUrl(preview.id)} alt={preview.name} />
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
