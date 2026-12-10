/**
 * Halaman portal Help — port 1:1 dari `apps/web/src/app/help/(portal)/*`.
 *
 * Data tetap dari loader Hono same-origin (`/v1/loaders/resource/portal/help*`),
 * tidak ada DB/secret di FE. Seluruh gaya lewat kelas `.pt-*` di styles.css:
 * NOL inline style, tidak ada HTML artikel mentah (parser light markup dipakai
 * ulang dari `lib/article-format.ts`), sehingga CSP tidak perlu unsafe-inline.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useParams } from "@tanstack/react-router";
import { getLoader } from "../lib/api";
import { excerpt, parseArticle, parseInline, readingMinutes } from "../lib/article-format";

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

/** PT-01 — hero search bar (h58, pill, ⌘K) dengan typeahead dari loader search. */
export function PortalSearchBar({ initial = "" }: { initial?: string }) {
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
      <form className="pt-search-form" action="/help/search" role="search">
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
          placeholder="Search the help centre…"
          autoComplete="off"
          aria-label="Search the help centre"
        />
        <kbd className="pt-kbd" aria-hidden="true">⌘K</kbd>
      </form>
      {showDropdown ? (
        <div className="pt-search-dropdown">
          {suggestions.length > 0 ? (
            suggestions.map((s) => (
              <Link key={s.slug} to="/help/articles/$slug" params={{ slug: s.slug }} className="pt-row pt-suggestion">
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
              <p className="pt-title pt-empty-title">No results for “{q.trim()}”</p>
              <p className="pt-empty-body">Try broader terms, or describe your situation to our team.</p>
              <Link to="/help/requests/new" className="pt-solid-btn">Submit a request</Link>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** PT-01 — home: gradient hero, typeahead, categories, top articles, CTA card. */
export function HelpHomePage() {
  const { data, notice, reload } = useResource<HomePayload>("/resource/portal/help");
  const categories = data?.categories ?? [];
  const popular = data?.popular ?? [];

  return (
    <div className="pt-rise-hero">
      <div className="pt-hero">
        <div className="pt-hero-inner">
          <p className="pt-hero-eyebrow">Help centre</p>
          <div className="pt-hero-copy">
            <h1 className="pt-title pt-hero-title">How can we help?</h1>
            <p className="pt-hero-subtitle">
              Browse the guides, or contact our team Monday to Friday, 9 am to 6 pm.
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
            <h2 className="pt-eyebrow">Categories</h2>
            <div className="pt-category-grid">
              {categories.map((c) => (
                <Link key={c.id ?? c.slug} to="/help/categories/$slug" params={{ slug: c.slug }} className="pt-card-cat">
                  <span className="pt-card-icon">{c.icon ?? "◆"}</span>
                  <span className="pt-card-name">{c.name}</span>
                  {c.description ? <span className="pt-card-desc">{c.description}</span> : null}
                  <span className="pt-card-count">
                    <span className="pt-card-dot" aria-hidden="true" />
                    {c.articleCount ?? 0} {c.articleCount === 1 ? "article" : "articles"}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        <div className="pt-columns">
          {popular.length > 0 ? (
            <section className="pt-section pt-section-main">
              <h2 className="pt-eyebrow">Most viewed</h2>
              <div className="pt-list-card">
                {popular.map((a, i) => (
                  <Link key={a.slug} to="/help/articles/$slug" params={{ slug: a.slug }} className="pt-row pt-popular-row">
                    <span className="pt-title pt-popular-rank">{i + 1}</span>
                    <span className="pt-popular-title">{a.title}</span>
                    <span className="pt-popular-views">
                      {a.viewCount ?? 0} {a.viewCount === 1 ? "view" : "views"}
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}

          <aside className="pt-cta-card">
            <p className="pt-title pt-cta-title">Can&apos;t find what you&apos;re looking for?</p>
            <p className="pt-cta-body">Our team replies in 34 minutes on average during business hours.</p>
            <Link to="/help/requests/new" className="pt-cta-button">Submit a request</Link>
          </aside>
        </div>

        {notice ? <button type="button" className="pt-outline pt-reload" onClick={reload}>Muat ulang</button> : null}
      </div>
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
  const rows = data?.rows ?? [];

  return (
    <div className="pt-rise pt-page">
      <div className="pt-narrow">
        <nav className="pt-breadcrumb" aria-label="Breadcrumb">
          <Link to="/help" className="pt-crumb-link">Help</Link>
          <span>/</span>
          <span>Search</span>
        </nav>
        <div className="pt-search-page-bar"><PortalSearchBar initial={q} /></div>
        {notice ? <p className="nh-error" role="alert">{notice}</p> : null}
        {!data && !notice ? <p className="nh-muted">Memuat data…</p> : null}

        {data && rows.length === 0 ? (
          <div className="pt-empty">
            <p className="pt-title pt-empty-title">No results for “{q}”</p>
            <p className="pt-empty-body">Try broader terms, or describe your situation to our team.</p>
            <Link to="/help/requests/new" className="pt-solid-btn">Submit a request</Link>
          </div>
        ) : null}

        {rows.length > 0 ? (
          <>
            <h1 className="pt-title pt-page-title">Results for “{q}”</h1>
            <div className="pt-list-card">
              {rows.map((a) => (
                <Link key={a.slug} to="/help/articles/$slug" params={{ slug: a.slug }} className="pt-row pt-search-row">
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
  const payload = data?.data ?? null;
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
              <Link to="/help" className="pt-crumb-link">Help</Link>
              {payload?.root ? (
                <>
                  <span>/</span>
                  <Link to="/help/categories/$slug" params={{ slug: payload.root.slug }} className="pt-crumb-link">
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
                <Link to="/help/requests/new" className="pt-outline pt-vote-btn">Yes</Link>
                <Link to="/help/requests/new" className="pt-outline pt-vote-btn">No</Link>
              </div>
            </section>
            {(payload?.related ?? []).length > 0 ? (
              <section className="pt-related-section">
                <h2 className="pt-eyebrow">Related articles</h2>
                {(payload?.related ?? []).map((r) => (
                  <Link key={r.slug} to="/help/articles/$slug" params={{ slug: r.slug }} className="pt-related">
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
    <Link to="/help/articles/$slug" params={{ slug: article.slug }} className="pt-row pt-category-row">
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
  const payload = data?.data ?? null;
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
              <Link to="/help" className="pt-crumb-link">Help</Link>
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
                to="/help/categories/$slug"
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
