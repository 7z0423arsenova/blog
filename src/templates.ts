// deno-fmt-ignore-file -- deno fmt would re-indent the HTML inside html``.
// Page templates, modeled on matklad.github.io. Every page is plain HTML and
// CSS: no JavaScript. The chrome (navigation, footer, dates) follows the
// language of the page.
import type { Page, Post } from "./build.ts";
import { type Html, html, lines, raw } from "./html.ts";
import { absolute, editUrl, htmlLang, type Lang, LANGS, langPrefix, link, otherLang, site } from "./site.ts";

export interface Context {
  /** Stylesheet URL with a cache-busting hash. */
  css: string;
  /** Path of the standalone page `name` in `lang`, else in another language. */
  pageHref(name: string, lang: Lang): string | undefined;
}

const STRINGS: Record<Lang, Record<string, string>> = {
  en: {
    about: "About",
    fixTypo: "Fix typo",
    subscribe: "Subscribe",
    allPosts: "All posts",
    contact: "Get in touch",
    empty: "No posts yet.",
    draft: "draft",
    draftNote: "Draft: only visible in deno task dev, never published.",
  },
  zh: {
    about: "关于",
    fixTypo: "纠错",
    subscribe: "订阅",
    allPosts: "全部文章",
    contact: "写信",
    empty: "还没有文章。",
    draft: "草稿",
    draftNote: "草稿：只在 deno task dev 里可见，正式构建不会发布。",
  },
};

/** Each language named in itself: the switch link and the badges use these. */
const NATIVE: Record<Lang, string> = { en: "English", zh: "中文" };

interface Layout {
  lang: Lang;
  /** Contents of <title>. */
  title: string;
  /** Title for link previews (Open Graph), defaults to `title`. */
  shareTitle?: string;
  description: string;
  /** Site path of this page, for the canonical URL. */
  path: string;
  /** Repository path of the source file, for the "Fix typo" link. */
  source?: string;
  article?: boolean;
  /** Paths of this page in every language it exists in. */
  versions?: Partial<Record<Lang, string>>;
  body: Html;
}

function layout(p: Layout, ctx: Context): string {
  const s = STRINGS[p.lang];
  const home = `${langPrefix(p.lang)}/`;
  const feed = `${langPrefix(p.lang)}/feed.xml`;
  const other = otherLang(p.lang);
  const switchTo = p.versions?.[other] ?? `${langPrefix(other)}/`;
  const about = ctx.pageHref("about", p.lang);
  const canonical = absolute(p.path);
  const alternates = LANGS.flatMap((lang) => {
    const path = p.versions?.[lang];
    return path ? [html`<link rel="alternate" hreflang="${htmlLang(lang)}" href="${absolute(path)}">`] : [];
  });
  return `<!doctype html>\n${html`<html lang="${htmlLang(p.lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${p.title}</title>
<meta name="description" content="${p.description}">
<link rel="canonical" href="${canonical}">
${lines(alternates)}
<link rel="alternate" type="application/atom+xml" title="${site.title}" href="${absolute(feed)}">
<link rel="icon" href="${link("/favicon.svg")}" type="image/svg+xml">
<link rel="preload" href="${link("/fonts/eb-garamond-latin-400-normal.woff2")}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${ctx.css}">
<meta name="theme-color" content="#ffffff">
<meta property="og:type" content="${p.article ? "article" : "website"}">
<meta property="og:site_name" content="${site.title}">
<meta property="og:title" content="${p.shareTitle ?? p.title}">
<meta property="og:description" content="${p.description}">
<meta property="og:url" content="${canonical}">
<meta name="twitter:card" content="summary">
</head>
<body>
<header>
<nav><a class="title" href="${link(home)}">${site.title}</a>${about && html`<a href="${link(about)}">${s.about}</a>`}<a href="${link(feed)}">RSS</a><a href="${link(switchTo)}" lang="${htmlLang(other)}" hreflang="${htmlLang(other)}">${NATIVE[other]}</a></nav>
</header>
<main>
${p.body}
</main>
<footer>
<p>
${p.source && html`<a href="${editUrl(p.source)}">${s.fixTypo}</a>`}
<a href="${link(feed)}">${icon("rss")}${s.subscribe}</a>
<a href="${link(home)}">${s.allPosts}</a>
${site.email && html`<a href="mailto:${site.email}">${icon("mail")}${s.contact}</a>`}
<a href="${site.github}">${icon("mark-github")}GitHub</a>
</p>
</footer>
</body>
</html>`}\n`;
}

function icon(name: string): Html {
  return html`<svg class="icon" aria-hidden="true"><use href="${link("/icons.svg")}#${name}"></use></svg>`;
}

/** The front page of `lang`: every post once, in `lang` when there is a version in it. */
export function index(lang: Lang, posts: Post[], ctx: Context): string {
  const s = STRINGS[lang];
  const items = posts.map((post) => {
    const foreign = post.lang !== lang;
    return html`<li>
<p class="meta"><time datetime="${post.date}">${humanDate(post.date, lang)}</time>${post.draft && html` <span class="badge">${s.draft}</span>`}${foreign && html` <span class="badge" lang="${htmlLang(post.lang)}">${NATIVE[post.lang]}</span>`}</p>
<h2${foreign && html` lang="${htmlLang(post.lang)}"`}><a href="${link(post.path)}">${raw(unlinked(post.titleHtml))}</a></h2>
</li>`;
  });
  const body = posts.length > 0
    ? html`<ul class="post-list">\n${lines(items)}\n</ul>`
    : html`<p class="empty">${s.empty}</p>`;
  const versions = Object.fromEntries(LANGS.map((l) => [l, `${langPrefix(l)}/`]));
  return layout({ lang, title: site.title, description: site.description[lang], path: `${langPrefix(lang)}/`, versions, body }, ctx);
}

export function post(post: Post, ctx: Context): string {
  const body = html`<article>
<header>
<h1>${raw(post.titleHtml)}</h1>
<p class="meta"><time datetime="${post.date}">${humanDate(post.date, post.lang)}</time></p>
</header>
${post.draft && html`<p class="draft-note">${STRINGS[post.lang].draftNote}</p>`}
${raw(post.html)}
</article>`;
  return layout({
    lang: post.lang,
    title: `${post.title} · ${site.title}`,
    shareTitle: post.title,
    description: post.description,
    path: post.path,
    source: post.source,
    article: true,
    versions: post.versions,
    body,
  }, ctx);
}

export function page(page: Page, ctx: Context): string {
  const body = html`<article class="page">
${page.titleHtml && html`<h1>${raw(page.titleHtml)}</h1>`}
${raw(page.html)}
</article>`;
  return layout({
    lang: page.lang,
    title: page.title ? `${page.title} · ${site.title}` : site.title,
    shareTitle: page.title || undefined,
    description: page.description,
    path: page.path,
    source: page.source,
    versions: page.versions,
    body,
  }, ctx);
}

/** GitHub Pages serves one 404.html for every language, so it speaks both. */
export function notFound(ctx: Context): string {
  const body = html`<article class="page">
<h1>404</h1>
<p>This page does not exist. <a href="${link(`${langPrefix("en")}/`)}">Back to the front page</a>.</p>
<p lang="zh-CN">这个页面不存在。<a href="${link(`${langPrefix("zh")}/`)}">回到首页</a>。</p>
</article>`;
  return layout({ lang: site.defaultLang, title: `404 · ${site.title}`, description: site.description[site.defaultLang], path: "/404.html", body }, ctx);
}

/** Atom feed of a front page: the full text of its latest 20 posts. */
export function feed(lang: Lang, posts: Post[]): string {
  const prefix = langPrefix(lang);
  const entries = posts.slice(0, 20).map((post) => html`<entry xml:lang="${htmlLang(post.lang)}">
<title>${post.title}</title>
<link rel="alternate" type="text/html" href="${absolute(post.path)}"/>
<id>${absolute(post.path)}</id>
<published>${timestamp(post.date)}</published>
<updated>${timestamp(post.date)}</updated>
<summary>${post.summary}</summary>
<content type="html" xml:base="${absolute(post.path)}">${post.html}</content>
</entry>`);
  const updated = posts.length > 0 ? timestamp(posts[0].date) : new Date().toISOString();
  return `<?xml version="1.0" encoding="utf-8"?>\n${html`<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${htmlLang(lang)}">
<title>${site.title}</title>
<subtitle>${site.description[lang]}</subtitle>
<link rel="self" type="application/atom+xml" href="${absolute(`${prefix}/feed.xml`)}"/>
<link rel="alternate" type="text/html" href="${absolute(`${prefix}/`)}"/>
<id>${absolute(`${prefix}/`)}</id>
<updated>${updated}</updated>
<author><name>${site.author}</name></author>
${lines(entries)}
</feed>`}\n`;
}

export function sitemap(docs: (Post | Page)[]): string {
  const urls = [
    ...LANGS.map((lang) => html`<url><loc>${absolute(`${langPrefix(lang)}/`)}</loc></url>`),
    ...docs.map((doc) =>
      "date" in doc
        ? html`<url><loc>${absolute(doc.path)}</loc><lastmod>${doc.date}</lastmod></url>`
        : html`<url><loc>${absolute(doc.path)}</loc></url>`
    ),
  ];
  return `<?xml version="1.0" encoding="utf-8"?>\n${html`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${lines(urls)}
</urlset>`}\n`;
}

/** "Dec 14, 2026" like matklad, or 2026年12月14日 (text-autospace adds the gaps). */
function humanDate(date: string, lang: Lang): string {
  const [y, m, d] = date.split("-").map(Number);
  if (lang === "zh") return `${y}年${m}月${d}日`;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function timestamp(date: string): string {
  return `${date}T00:00:00${site.utcOffset}`;
}

/** A title inside a link must not contain links itself. */
function unlinked(titleHtml: string): string {
  return titleHtml.replace(/<\/?a\b[^>]*>/g, "");
}
