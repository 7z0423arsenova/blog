import assert from "node:assert/strict";
import {
  consoleSpans,
  parseInfo,
  renderCode,
  splitLines,
} from "../src/highlight.ts";
import { escape, html, raw } from "../src/html.ts";
import { type Doc, linkVersions, pick } from "../src/build.ts";
import { render, slugify } from "../src/markdown.ts";
import { link, site } from "../src/site.ts";

const post = (source: string) => render(source, { requireTitle: true });

Deno.test("title, summary, and line breaks inside Chinese text", () => {
  const r = post("# 标题 `x`\n\n第一段\n第二行，English\nwords。\n\n第二段");
  assert.equal(r.title?.text, "标题 x");
  assert.equal(r.title?.html, "标题 <code>x</code>");
  assert.equal(r.summary, "第一段第二行，English words。");
  assert.match(r.html, /^<p>第一段第二行，English\nwords。<\/p>/);
  assert.equal(r.lang, "zh");
});

Deno.test("a post must start with a level-1 heading", () => {
  assert.throws(() => post("正文"), /一级标题/);
  assert.throws(() => post("# \n\n正文"), /标题是空的/);
  assert.equal(render("正文", { requireTitle: false }).title, undefined);
});

Deno.test("front matter is stripped, lang and description are read", () => {
  const r = post(
    '---\ntags: [a]\nlang: en\ndescription: "摘要"\n---\n# T\n\nx',
  );
  assert.equal(r.title?.text, "T");
  assert.equal(r.lang, "en");
  assert.equal(r.meta.description, "摘要");
});

Deno.test("the language is guessed from the text", () => {
  assert.equal(
    post("# T\n\nAn English paragraph with several words.").lang,
    "en",
  );
  assert.equal(post("# T\n\n一段中文，夹了几个 English words。").lang, "zh");
  // A file name suffix beats both front matter and the guess.
  assert.equal(
    render("# T\n\n中文", { requireTitle: true, lang: "en" }).lang,
    "en",
  );
  assert.throws(
    () => post("---\nlang: fr\n---\n# T\n\nx"),
    /lang 只能是 en 或 zh/,
  );
});

Deno.test("language versions are linked and front pages pick one each", () => {
  const doc = (key: string, lang: "en" | "zh", path: string): Doc => ({
    key,
    lang,
    path,
    source: `content/${path}.md`,
    title: path,
    titleHtml: path,
    summary: "",
    description: "",
    html: "",
    versions: {},
  });
  const a = doc("2026-12-15-a", "zh", "/2026/12/15/a.html");
  const aEn = doc("2026-12-15-a", "en", "/2026/12/15/a.en.html");
  const b = doc("2026-12-14-b", "zh", "/2026/12/14/b.html");
  const problems: string[] = [];
  linkVersions([a, aEn, b], problems);
  assert.deepEqual(problems, []);
  assert.deepEqual(a.versions, {
    zh: "/2026/12/15/a.html",
    en: "/2026/12/15/a.en.html",
  });
  assert.equal(aEn.versions, a.versions);
  assert.deepEqual(b.versions, { zh: "/2026/12/14/b.html" });
  // English front page: the English version of a, and b in Chinese.
  assert.deepEqual(pick([a, aEn, b], "en").map((d) => d.path), [
    aEn.path,
    b.path,
  ]);
  assert.deepEqual(pick([a, aEn, b], "zh").map((d) => d.path), [
    a.path,
    b.path,
  ]);
  // Two Chinese files of one post are an error.
  const clash = doc("2026-12-15-a", "zh", "/2026/12/15/a.zh.html");
  linkVersions([a, clash], problems);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /都是 zh 版本/);
});

Deno.test("headings get unique ids that keep Chinese", () => {
  const r = post(
    "# T\n\n## 为什么 io_uring 快？\n\n## 为什么 io_uring 快？\n\n## [link](x)",
  );
  assert.match(
    r.html,
    /<h2 id="为什么-io_uring-快"><a href="#为什么-io_uring-快">/,
  );
  assert.match(r.html, /<h2 id="为什么-io_uring-快-2">/);
  assert.match(r.html, /<h2 id="link"><a href="x">link<\/a><\/h2>/);
  assert.equal(slugify("Hello, World!"), "hello-world");
  assert.equal(slugify("？！"), "section");
});

Deno.test("callouts: GitHub alerts and Obsidian callouts", () => {
  const r = post(
    "# T\n\n> [!WARNING]\n> 小心\n\n> [!tip]- 点开\n> 内容\n\n> [!NOTE]\n>\n> 段落",
  );
  assert.match(
    r.html,
    /<aside class="callout callout-warn" aria-label="警告">\n<svg class="icon" aria-hidden="true"><use href="\/icons.svg#alert"><\/use><\/svg>\n<div>\n<p>小心<\/p>\n<\/div>\n<\/aside>/,
  );
  assert.match(
    r.html,
    /<details class="callout callout-note">\n<summary>点开<\/summary>\n<p>内容<\/p>\n<\/details>/,
  );
  assert.match(
    r.html,
    /aria-label="注">\n<svg[^\n]*#info"><\/use><\/svg>\n<div>\n<p>段落<\/p>/,
  );
  assert.match(
    post("# T\n\n> [!tip] 标题\n> 内容").html,
    /<div>\n<p class="callout-title">标题<\/p>\n<p>内容<\/p>/,
  );
});

Deno.test("callout titles do not pick up the footnote list", () => {
  const r = post("# T\n\n> [!tip]- 标题\n> 内容[^1]\n\n[^1]: 脚注");
  assert.match(r.html, /<summary>标题<\/summary>/);
  assert.equal(r.html.match(/class="footnotes"/g)?.length, 1);
});

Deno.test("a quote attribution becomes a figcaption", () => {
  const r = post("# T\n\n> 引文\n>\n> —— 某人");
  assert.match(
    r.html,
    /<figure class="quote">\n<blockquote>\n<p>引文<\/p>\n<\/blockquote>\n<figcaption>—— 某人<\/figcaption>\n<\/figure>/,
  );
  assert.match(post("# T\n\n> —— 只有这一行").html, /^<blockquote>/);
});

Deno.test("an image alone in a paragraph becomes a figure", () => {
  const r = post('# T\n\n![替代](/a.png "图注")\n\n文字 ![行内](/b.png)');
  assert.match(
    r.html,
    /<figure class="image">\n<img src="\/a.png" alt="替代" loading="lazy" decoding="async">\n<figcaption>图注<\/figcaption>\n<\/figure>/,
  );
  assert.match(r.html, /<p>文字 <img src="\/b.png" alt="行内"/);
});

Deno.test("footnotes, tables, smart quotes and bare URLs", () => {
  const r = post(
    '# T\n\n"引号" 和 --force[^1]，见 https://example.com/a。\n\n| a |\n|---|\n| 1 |\n\n[^1]: 注',
  );
  assert.match(
    r.html,
    /“引号” 和 --force<sup class="footnote-ref"><a href="#fn1" id="fnref1">1<\/a><\/sup>/,
  );
  assert.match(
    r.html,
    /<a href="https:\/\/example.com\/a" class="url">https:\/\/example.com\/a<\/a>。/,
  );
  assert.match(r.html, /<div class="table">\n<table>/);
  assert.match(r.html, /<section class="footnotes">\n<ol>/);
  assert.doesNotMatch(r.html, /footnotes-sep/);
});

Deno.test("site-root links follow site.base", () => {
  const saved = site.base;
  site.base = "/blog/";
  try {
    assert.equal(link("/feed.xml"), "/blog/feed.xml");
    assert.equal(link("https://x.org/a"), "https://x.org/a");
    assert.equal(link("//cdn.example/a"), "//cdn.example/a");
    const r = post("# T\n\n[a](/about.html) ![b](/img/b.png)");
    assert.match(r.html, /href="\/blog\/about.html"/);
    assert.match(r.html, /src="\/blog\/img\/b.png"/);
  } finally {
    site.base = saved;
  }
});

Deno.test("fence info: language, title, marked lines, numbering", () => {
  const b = parseInfo('rust title="src/main.rs" hl=2-3,7 nonum');
  assert.equal(b.lang, "rust");
  assert.equal(b.title, "src/main.rs");
  assert.deepEqual([...b.marked], [2, 3, 7]);
  assert.equal(b.numbers, false);
  assert.equal(parseInfo("c").numbers, true);
  assert.equal(parseInfo("console").numbers, false);
  assert.equal(parseInfo("").numbers, false);
  assert.throws(() => parseInfo("c titel=x"), /titel/);
  assert.throws(() => parseInfo("c hl=a-b"), /hl=/);
});

Deno.test("spans crossing a line break are closed and reopened", () => {
  assert.deepEqual(splitLines('<span class="c">/* a\nb */</span> x'), [
    '<span class="c">/* a</span>',
    '<span class="c">b */</span> x',
  ]);
});

Deno.test("console blocks: prompts, continuation lines, output", () => {
  const lines = consoleSpans(
    "$ echo a \\\n  b\na b\nroot@host:~# id\n[root@fedora ~]# ls\n(venv) $ pip",
  ).split("\n");
  assert.deepEqual(lines, [
    '<span class="hl-prompt">$ </span>echo a \\',
    "  b",
    '<span class="hl-output">a b</span>',
    '<span class="hl-prompt">root@host:~# </span>id',
    '<span class="hl-prompt">[root@fedora ~]# </span>ls',
    '<span class="hl-prompt">(venv) $ </span>pip',
  ]);
});

Deno.test("code blocks: a span per line; unknown languages warn", () => {
  const warnings: string[] = [];
  const out = renderCode(
    "a\nb\n",
    { lang: "nosuchlang", marked: new Set([2]), numbers: true },
    (w) => warnings.push(w),
  );
  assert.equal(
    out,
    '<figure class="code numbered">\n<pre><code><span class="line">a</span>\n<span class="line marked">b</span></code></pre>\n</figure>\n',
  );
  assert.equal(warnings.length, 1);
});

Deno.test("html escapes interpolated values unless they are Html", () => {
  const out = html`<p title="${'"x"'}">${"<b>"}${
    raw("<i>ok</i>")
  }${false}${null}</p>`;
  assert.equal(out.value, '<p title="&quot;x&quot;">&lt;b&gt;<i>ok</i></p>');
  assert.equal(escape("a & 'b'"), "a &amp; &#39;b&#39;");
});
