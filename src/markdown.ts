// Markdown -> HTML: CommonMark with tables, footnotes and smart quotes, plus a
// few blog-specific rules (see README "写作语法").
import markdownit, { type Env, type StateCore, type Token } from "markdown-it";
// @ts-types="./markdown-it-footnote.d.ts"
import footnote from "markdown-it-footnote";
import { parseInfo, renderCode } from "./highlight.ts";
import { escape } from "./html.ts";
import { type Lang, link } from "./site.ts";

export interface Rendered {
  html: string;
  /** The leading `# Title`, which is not part of `html`. */
  title?: { text: string; html: string };
  /** Plain text of the first top-level paragraph. */
  summary: string;
  /** The file name suffix, else front matter `lang`, else guessed from the text. */
  lang: Lang;
  /** Optional front matter (`key: value` lines); unknown keys are ignored. */
  meta: Record<string, string>;
  /** Problems worth reporting that do not fail the build. */
  warnings: string[];
}

interface BlogEnv extends Env {
  ids: Map<string, number>;
  warnings: string[];
  lang: Lang;
}

const md = markdownit({
  html: true,
  linkify: true,
  typographer: true,
  quotes: "“”‘’",
});
// Keep smart quotes only: `--force` and `(c)` must stay as written.
md.disable("replacements");
md.use(footnote);
md.core.ruler.after("block", "blog_blocks", blocks);

export function render(
  source: string,
  options: { requireTitle: boolean; lang?: Lang },
): Rendered {
  const [meta, body] = frontMatter(source.replace(/^\ufeff/, ""));
  const env: BlogEnv = { ids: new Map(), warnings: [], lang: "zh" };
  const tokens = md.parse(body, env);
  const lang = options.lang ?? parseLang(meta.lang) ?? detectLang(tokens);
  env.lang = lang;

  let title: Rendered["title"];
  if (tokens[0]?.type === "heading_open" && tokens[0].tag === "h1") {
    const children = tokens[1].children ?? [];
    title = {
      text: plainText(children),
      html: md.renderer.renderInline(children, md.options, env),
    };
    tokens.splice(0, 3);
  } else if (options.requireTitle) {
    throw new Error("第一行必须是一级标题，例如：# 文章标题");
  }
  if (options.requireTitle && !title?.text) {
    throw new Error("标题是空的，第一行要写成：# 文章标题");
  }

  let summary = "";
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.type === "heading_open") {
      const children = tokens[i + 1].children ?? [];
      token.meta = {
        id: uniqueId(env.ids, slugify(plainText(children))),
        // A heading that already contains a link cannot be wrapped in one.
        anchor: !children.some((c) => c.type === "link_open"),
      };
    } else if (
      token.type === "paragraph_open" && !token.hidden && !token.meta
    ) {
      const children = tokens[i + 1].children ?? [];
      const image = loneImage(children);
      if (image) {
        const caption = image.attrGet("title");
        image.attrs = (image.attrs ?? []).filter(([name]) => name !== "title");
        token.meta = { figure: true };
        tokens[i + 2].meta = { figure: true, caption: String(caption ?? "") };
      } else if (!summary && token.level === 0) {
        summary = plainText(children);
      }
    }
  }

  const html = md.renderer.render(tokens, md.options, env);
  return { html, title, summary, lang, meta, warnings: env.warnings };
}

// ---------------------------------------------------------------------------
// Block rewrites, run after block parsing and before inline parsing, so they
// can edit the raw text of paragraphs.

const CALLOUT = /^\[!([A-Za-z]+)\]([+-]?)[ \t]*(.*)$/;

// GitHub's alert icons (Octicons), see static/icons.svg.
const ICONS: Record<string, string> = {
  tip: "light-bulb",
  hint: "light-bulb",
  important: "report",
  question: "report",
  warning: "alert",
  attention: "alert",
  bug: "alert",
  caution: "stop",
  danger: "stop",
  error: "stop",
  failure: "stop",
};

const LABELS: Record<string, string> = {
  note: "注",
  info: "说明",
  tip: "提示",
  hint: "提示",
  important: "重要",
  warning: "警告",
  caution: "当心",
  danger: "危险",
  bug: "Bug",
  example: "示例",
  question: "问题",
  todo: "待办",
  abstract: "摘要",
  summary: "摘要",
  success: "完成",
  failure: "失败",
};
const WARN = new Set([
  "warning",
  "caution",
  "danger",
  "bug",
  "failure",
  "error",
  "attention",
]);

function blocks(state: StateCore): void {
  const tokens = state.tokens;
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type !== "blockquote_open") continue;
    if (!callout(tokens, i)) attribution(tokens, i);
  }
}

function closing(tokens: Token[], open: number): number {
  let depth = 0;
  for (let i = open; i < tokens.length; i++) {
    depth += tokens[i].nesting;
    if (depth === 0) return i;
  }
  throw new Error("unbalanced block tokens");
}

/**
 * `> [!NOTE]` (GitHub alerts) and `> [!tip] 自定义标题` (Obsidian callouts).
 * `[!tip]-` / `[!tip]+` make a collapsed / expanded <details>.
 */
function callout(tokens: Token[], open: number): boolean {
  const inline = tokens[open + 2];
  if (
    tokens[open + 1]?.type !== "paragraph_open" || inline?.type !== "inline"
  ) {
    return false;
  }
  const [head, ...rest] = inline.content.split("\n");
  const m = CALLOUT.exec(head);
  if (!m) return false;
  const meta = { callout: m[1].toLowerCase(), fold: m[2], title: m[3].trim() };
  tokens[open].meta = meta;
  tokens[closing(tokens, open)].meta = meta;
  if (rest.length > 0) inline.content = rest.join("\n");
  else tokens.splice(open + 1, 3);
  return true;
}

/** A quote whose last paragraph is `—— 某人` or a lone link gets a <figcaption>. */
function attribution(tokens: Token[], open: number): void {
  const close = closing(tokens, open);
  const [pOpen, inline, pClose] = tokens.slice(close - 3, close);
  if (
    pOpen?.type !== "paragraph_open" || inline?.type !== "inline" ||
    pClose?.type !== "paragraph_close"
  ) return;
  // Must be a direct child, and not the only one.
  if (pOpen.level !== tokens[open].level + 1 || close - 3 === open + 1) return;
  const text = inline.content.trim();
  if (!/^(?:——|—|--)\s*\S/.test(text) && !/^\[[^\]]+\]\([^)]+\)$/.test(text)) {
    return;
  }
  tokens.splice(close - 3, 3);
  tokens.splice(close - 2, 0, pOpen, inline, pClose); // right after </blockquote>
  tokens[open].meta = { quote: true };
  pOpen.meta = { cite: true };
  pClose.meta = { cite: true };
}

// ---------------------------------------------------------------------------
// Renderer overrides.

const rules = md.renderer.rules;

rules.fence = (tokens, idx, _options, env) => {
  const token = tokens[idx];
  const info = md.utils.unescapeAll(token.info);
  return renderCode(token.content, parseInfo(info), warner(env));
};

rules.code_block = (tokens, idx, _options, env) =>
  renderCode(tokens[idx].content, parseInfo(""), warner(env));

function warner(env: unknown): (message: string) => void {
  return (message) => (env as BlogEnv).warnings.push(message);
}

rules.heading_open = (tokens, idx) => {
  const { tag, meta } = tokens[idx];
  const id = meta?.id as string | undefined;
  if (!id) return `<${tag}>`;
  const anchor = meta?.anchor ? `<a href="#${escape(id)}">` : "";
  return `<${tag} id="${escape(id)}">${anchor}`;
};

rules.heading_close = (tokens, idx) => {
  const anchored = tokens[idx - 2].meta?.anchor;
  return `${anchored ? "</a>" : ""}</${tokens[idx].tag}>\n`;
};

rules.blockquote_open = (tokens, idx, options, env, self) => {
  const meta = tokens[idx].meta;
  if (meta?.callout) {
    const kind = meta.callout as string;
    const cls = `callout ${WARN.has(kind) ? "callout-warn" : "callout-note"}`;
    const english = (env as BlogEnv).lang === "en";
    const label = (!english && LABELS[kind]) ||
      kind[0].toUpperCase() + kind.slice(1);
    // A fresh env: the document's one carries footnote state, and the
    // footnote plugin would append the whole footnote list to the title.
    const title = meta.title ? md.renderInline(meta.title as string, {}) : "";
    if (meta.fold) {
      const open = meta.fold === "+" ? " open" : "";
      return `<details class="${cls}"${open}>\n<summary>${
        title || escape(label)
      }</summary>\n`;
    }
    // Like matklad's admonitions: an icon, a rule, then the text. The label
    // is only shown when the author wrote one; screen readers get it anyway.
    const icon = `<svg class="icon" aria-hidden="true"><use href="${
      link("/icons.svg")
    }#${ICONS[kind] ?? "info"}"></use></svg>`;
    const heading = title ? `<p class="callout-title">${title}</p>\n` : "";
    return `<aside class="${cls}" aria-label="${
      escape(label)
    }">\n${icon}\n<div>\n${heading}`;
  }
  if (meta?.quote) return `<figure class="quote">\n<blockquote>\n`;
  return self.renderToken(tokens, idx, options);
};

rules.blockquote_close = (tokens, idx, options, _env, self) => {
  const meta = tokens[idx].meta;
  if (meta?.callout) return meta.fold ? "</details>\n" : "</div>\n</aside>\n";
  return self.renderToken(tokens, idx, options);
};

rules.paragraph_open = (tokens, idx, options, _env, self) => {
  const meta = tokens[idx].meta;
  if (meta?.cite) return "<figcaption>";
  if (meta?.figure) return `<figure class="image">\n`;
  return self.renderToken(tokens, idx, options);
};

rules.paragraph_close = (tokens, idx, options, _env, self) => {
  const meta = tokens[idx].meta;
  if (meta?.cite) return "</figcaption>\n</figure>\n";
  if (meta?.figure) {
    const caption = meta.caption as string;
    return caption
      ? `\n<figcaption>${escape(caption)}</figcaption>\n</figure>\n`
      : `\n</figure>\n`;
  }
  return self.renderToken(tokens, idx, options);
};

const defaultImage = rules.image;
rules.image = (tokens, idx, options, env, self) => {
  const token = tokens[idx];
  const src = token.attrGet("src");
  if (typeof src === "string") token.attrSet("src", link(src));
  token.attrSet("loading", "lazy");
  token.attrSet("decoding", "async");
  return defaultImage(tokens, idx, options, env, self);
};

rules.link_open = (tokens, idx, options, _env, self) => {
  const token = tokens[idx];
  const href = token.attrGet("href");
  if (typeof href === "string") token.attrSet("href", link(href));
  if (token.markup === "linkify" || token.markup === "autolink") {
    token.attrJoin("class", "url"); // bare URLs may break anywhere
  }
  return self.renderToken(tokens, idx, options);
};

rules.table_open = () => `<div class="table">\n<table>\n`;
rules.table_close = () => `</table>\n</div>\n`;

// A line break inside a Chinese paragraph must not turn into a space.
rules.softbreak = (tokens, idx) => joinsWide(tokens, idx) ? "" : "\n";

// Footnotes: plain numbers instead of "[1]", no <hr> before the list.
rules.footnote_caption = (tokens, idx) => {
  const { id, subId } = tokens[idx].meta as { id: number; subId?: number };
  return subId ? `${id + 1}:${subId}` : `${id + 1}`;
};
rules.footnote_block_open = () => `<section class="footnotes">\n<ol>\n`;

// ---------------------------------------------------------------------------
// Helpers.

const WIDE_END =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3000-\u303f\uff00-\uffef]$/u;
const WIDE_START =
  /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3000-\u303f\uff00-\uffef]/u;

function joinsWide(tokens: Token[], idx: number): boolean {
  const before = tokens[idx - 1];
  const after = tokens[idx + 1];
  return before?.type === "text" && after?.type === "text" &&
    WIDE_END.test(before.content) && WIDE_START.test(after.content);
}

function plainText(tokens: Token[]): string {
  const visit = (list: Token[]): string => {
    let out = "";
    list.forEach((t, i) => {
      if (t.type === "text" || t.type === "code_inline") out += t.content;
      else if (t.type === "softbreak") out += joinsWide(list, i) ? "" : " ";
      else if (t.type === "hardbreak") out += " ";
      else if (t.children) out += visit(t.children);
    });
    return out;
  };
  return visit(tokens).trim();
}

function loneImage(children: Token[]): Token | undefined {
  const visible = children.filter((c) =>
    c.type !== "softbreak" && !(c.type === "text" && c.content.trim() === "")
  );
  return visible.length === 1 && visible[0].type === "image"
    ? visible[0]
    : undefined;
}

/** Headings become ids that keep Chinese: "为什么 io_uring 快？" -> "为什么-io_uring-快". */
export function slugify(text: string): string {
  const slug = text.normalize("NFKC").toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "");
  return slug || "section";
}

function uniqueId(ids: Map<string, number>, slug: string): string {
  const n = (ids.get(slug) ?? 0) + 1;
  ids.set(slug, n);
  return n === 1 ? slug : `${slug}-${n}`;
}

/** Chinese unless Latin words outnumber Han characters two to one. */
function detectLang(tokens: Token[]): Lang {
  let han = 0;
  let words = 0;
  const visit = (list: Token[]) => {
    for (const t of list) {
      if (t.type === "text") {
        han += t.content.match(/\p{Script=Han}/gu)?.length ?? 0;
        words += t.content.match(/[A-Za-z]+/g)?.length ?? 0;
      } else if (t.children) {
        visit(t.children);
      }
    }
  };
  visit(tokens);
  return han * 2 >= words ? "zh" : "en";
}

function parseLang(value: string | undefined): Lang | undefined {
  if (value === undefined) return undefined;
  if (/^en\b/i.test(value)) return "en";
  if (/^zh\b/i.test(value)) return "zh";
  throw new Error(`front matter 里的 lang 只能是 en 或 zh，现在是 "${value}"`);
}

const FRONT_MATTER = /^---\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/;

/** Optional YAML-ish front matter, e.g. Obsidian properties. Only `key: value` lines are read. */
function frontMatter(source: string): [Record<string, string>, string] {
  const m = FRONT_MATTER.exec(source);
  if (!m) return [{}, source];
  const meta: Record<string, string> = {};
  for (const line of (m[1] ?? "").split(/\r?\n/)) {
    const kv = /^([\w-]+):[ \t]*(.*?)[ \t]*$/.exec(line);
    if (kv) meta[kv[1]] = kv[2].replace(/^(["'])(.*)\1$/, "$2");
  }
  return [meta, source.slice(m[0].length)];
}
