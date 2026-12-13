// Page templates. Every page is plain HTML and CSS: no JavaScript.
import type { Page, Post } from "./build.ts";
import { type Html, html, lines, raw } from "./html.ts";
import { absolute, editUrl, link, site } from "./site.ts";

interface Layout {
  /** Contents of <title>. */
  title: string;
  /** Title for link previews (Open Graph), defaults to `title`. */
  shareTitle?: string;
  description: string;
  /** Site path of this page, for the canonical URL. */
  path: string;
  /** Repository path of the source file, for the "纠错" link. */
  source?: string;
  article?: boolean;
  css: string;
  body: Html;
}

function layout(p: Layout): string {
  const canonical = absolute(p.path);
  return `<!doctype html>\n${html`
    <html lang="${site.lang}">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>${p.title}</title>
        <meta name="description" content="${p.description}">
        <link rel="canonical" href="${canonical}">
        <link rel="alternate" type="application/atom+xml" title="${site.title}"
          href="${absolute("/feed.xml")}">
        <link rel="icon" href="${link("/favicon.svg")}" type="image/svg+xml">
        <link rel="preload" href="${link(
          "/fonts/source-serif-4-latin-400-normal.woff2",
        )}" as="font" type="font/woff2"
          crossorigin>
        <link rel="stylesheet" href="${p.css}">
        <meta name="color-scheme" content="light dark">
        <meta name="theme-color" media="(prefers-color-scheme: light)"
          content="#fbfaf6">
        <meta name="theme-color" media="(prefers-color-scheme: dark)"
          content="#1a1917">
        <meta property="og:type" content="${p.article ? "article" : "website"}">
        <meta property="og:site_name" content="${site.title}">
        <meta property="og:title" content="${p.shareTitle ?? p.title}">
        <meta property="og:description" content="${p.description}">
        <meta property="og:url" content="${canonical}">
        <meta name="twitter:card" content="summary">
      </head>
      <body>
        <header>
          <nav>
            <a class="title" href="${link("/")}">${site.title}</a>
            <a href="${link("/about.html")}">关于</a>
            <a href="${link("/feed.xml")}">RSS</a>
          </nav>
        </header>
        <main>
    ${p.body}
        </main>
        <footer>
    ${p.source && html`<a href="${editUrl(p.source)}">纠错</a>`}
    <a href="${link("/feed.xml")}">订阅</a>
    <a href="${link("/")}">全部文章</a>
    ${site.email && html`<a href="mailto:${site.email}">写信</a>`}
    <a href="${site.github}">GitHub</a>
        </footer>
      </body>
    </html>
  `}\n`;
}

export function index(posts: Post[], css: string): string {
  const items = posts.map((post) =>
    html`
      <li>
        <p class="meta"><time datetime="${post.date}">${post
          .date}</time>${post.draft && html`
          <span class="badge">草稿</span>
        `}</p>
        <h2><a href="${link(post.path)}">${raw(
          unlinked(post.titleHtml),
        )}</a></h2>
      </li>
    `
  );
  const body = posts.length > 0
    ? html`<ul class="post-list">\n${lines(items)}\n</ul>`
    : html`<p class="empty">还没有文章。</p>`;
  return layout({
    title: site.title,
    description: site.description,
    path: "/",
    css,
    body,
  });
}

export function post(post: Post, css: string): string {
  const lang = post.lang === site.lang ? "" : html`
    lang="${post.lang}"
  `;
  const body = html`<article${lang}>
<header>
<h1>${raw(post.titleHtml)}</h1>
<p class="meta"><time datetime="${post.date}">${post.date}</time></p>
</header>
${
    post.draft &&
    html`<p class="draft-note">草稿：只在 deno task dev 里可见，正式构建不会发布。</p>`
  }
${raw(post.html)}
</article>`;
  return layout({
    title: `${post.title} · ${site.title}`,
    shareTitle: post.title,
    description: post.description,
    path: post.path,
    source: post.source,
    article: true,
    css,
    body,
  });
}

export function page(page: Page, css: string): string {
  const lang = page.lang === site.lang ? "" : html`
    lang="${page.lang}"
  `;
  const body = html`
    <article class="page" ${lang}>
    ${page.titleHtml && html`<h1>${raw(page.titleHtml)}</h1>`}
    ${raw(page.html)}
    </article>
  `;
  return layout({
    title: page.title ? `${page.title} · ${site.title}` : site.title,
    shareTitle: page.title,
    description: page.description,
    path: page.path,
    source: page.source,
    css,
    body,
  });
}

export function notFound(css: string): string {
  const body = html`
    <article class="page">
      <h1>404</h1>
      <p>这个页面不存在，可能是链接写错了，也可能是文章换了地址。</p>
      <p><a href="${link("/")}">回到首页</a></p>
    </article>
  `;
  return layout({
    title: `404 · ${site.title}`,
    description: site.description,
    path: "/404.html",
    css,
    body,
  });
}

/** Atom feed with the full text of the latest 20 posts. */
export function feed(posts: Post[]): string {
  const entries = posts.slice(0, 20).map((post) =>
    html`
      <entry>
        <title>${post.title}</title>
        <link rel="alternate" type="text/html" href="${absolute(post.path)}" />
        <id>${absolute(post.path)}</id>
        <published>${timestamp(post.date)}</published>
        <updated>${timestamp(post.date)}</updated>
        <summary>${post.summary}</summary>
        <content type="html" xml:base="${absolute(post.path)}">${post
          .html}</content>
      </entry>
    `
  );
  const updated = posts.length > 0
    ? timestamp(posts[0].date)
    : new Date().toISOString();
  return `<?xml version="1.0" encoding="utf-8"?>\n${html`<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${site.lang}">
<title>${site.title}</title>
<subtitle>${site.description}</subtitle>
<link rel="self" type="application/atom+xml" href="${absolute("/feed.xml")}"/>
<link rel="alternate" type="text/html" href="${absolute("/")}"/>
<id>${absolute("/")}</id>
<updated>${updated}</updated>
<author><name>${site.author}</name></author>
${lines(entries)}
</feed>`}\n`;
}

export function sitemap(posts: Post[], pages: Page[]): string {
  const urls = [
    html`
      <url>
        <loc>${absolute("/")}</loc>
      </url>
    `,
    ...pages.map((page) =>
      html`
        <url>
          <loc>${absolute(page.path)}</loc>
        </url>
      `
    ),
    ...posts.map((post) =>
      html`
        <url>
          <loc>${absolute(post.path)}</loc>
          <lastmod>${post.date}</lastmod>
        </url>
      `
    ),
  ];
  return `<?xml version="1.0" encoding="utf-8"?>\n${html`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${lines(urls)}
</urlset>`}\n`;
}

function timestamp(date: string): string {
  return `${date}T00:00:00${site.utcOffset}`;
}

/** A title inside a link must not contain links itself. */
function unlinked(titleHtml: string): string {
  return titleHtml.replace(/<\/?a\b[^>]*>/g, "");
}
