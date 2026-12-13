// Reads content/, renders every page and writes the whole site to out/<name>/.
//
// File names decide URLs: content/posts/2026-12-14-slug.md becomes
// /2026/12/14/slug.html, and its translation 2026-12-14-slug.en.md becomes
// /2026/12/14/slug.en.html. Files that differ only in that language suffix are
// versions of one document, and the language switch links them. Every
// language gets its own front page and feed (/ and /zh/), listing each
// document once, in that language when a version exists.
import { render, type Rendered } from "./markdown.ts";
import { absolute, type Lang, langPrefix, LANGS, link } from "./site.ts";
import * as templates from "./templates.ts";

export interface Doc {
  /** Versions of one document share a key: "2026-12-14-hello", "page:about". */
  key: string;
  lang: Lang;
  /** Site path, e.g. /2026/12/14/hello.html. */
  path: string;
  /** Repository path of the Markdown file. */
  source: string;
  title: string;
  titleHtml: string;
  summary: string;
  description: string;
  html: string;
  /** Site paths of all language versions, this one included. */
  versions: Partial<Record<Lang, string>>;
}

export interface Post extends Doc {
  /** YYYY-MM-DD, taken from the file name. */
  date: string;
  slug: string;
  draft: boolean;
}

export interface Page extends Doc {
  /** content/<name>.md */
  name: string;
}

export interface BuildOptions {
  /** Output directory, must be out/<name>; it is wiped first. */
  out: string;
  /** Also render content/drafts/. */
  drafts: boolean;
}

export interface BuildResult {
  posts: number;
  drafts: number;
  pages: number;
  warnings: string[];
  ms: number;
}

/** Problems in the content, reported together so they can be fixed in one go. */
export class BuildError extends Error {
  constructor(readonly problems: string[]) {
    super(problems.join("\n"));
  }
}

const POST_FILE =
  /^(\d{4})-(\d{2})-(\d{2})-([a-z0-9]+(?:-[a-z0-9]+)*)(?:\.(en|zh))?\.md$/;
const NAME_FILE = /^([a-z0-9]+(?:-[a-z0-9]+)*)(?:\.(en|zh))?\.md$/;
const RESERVED = new Set([
  "index",
  "404",
  "feed",
  "sitemap",
  "robots",
  "drafts",
  "en",
  "zh",
]);

export async function build(options: BuildOptions): Promise<BuildResult> {
  const start = performance.now();
  const problems: string[] = [];
  const warnings: string[] = [];

  const posts = await readPosts(problems, warnings);
  const drafts = options.drafts ? await readDrafts(problems, warnings) : [];
  const pages = await readPages(problems, warnings);
  for (const docs of [posts, drafts, pages]) linkVersions(docs, problems);
  if (problems.length > 0) throw new BuildError(problems);

  await resetDir(options.out);
  await copyDir("static", options.out);
  const ctx: templates.Context = {
    css: `${link("/style.css")}?v=${await shortHash("static/style.css")}`,
    pageHref: (name, lang) =>
      (pages.find((p) => p.name === name && p.lang === lang) ??
        pages.find((p) => p.name === name))?.path,
  };

  const write = async (path: string, text: string) => {
    const file = options.out + path;
    await Deno.mkdir(file.slice(0, file.lastIndexOf("/")), { recursive: true });
    await Deno.writeTextFile(file, text);
  };

  for (const lang of LANGS) {
    const prefix = langPrefix(lang);
    const listed = pick([...drafts, ...posts], lang);
    await write(`${prefix}/index.html`, templates.index(lang, listed, ctx));
    await write(`${prefix}/feed.xml`, templates.feed(lang, pick(posts, lang)));
  }
  for (const post of [...posts, ...drafts]) {
    await write(post.path, templates.post(post, ctx));
  }
  for (const page of pages) await write(page.path, templates.page(page, ctx));
  await write("/404.html", templates.notFound(ctx));
  await write("/sitemap.xml", templates.sitemap([...posts, ...pages]));
  await write(
    "/robots.txt",
    `User-agent: *\nAllow: /\n\nSitemap: ${absolute("/sitemap.xml")}\n`,
  );

  return {
    posts: posts.length,
    drafts: drafts.length,
    pages: pages.length,
    warnings,
    ms: performance.now() - start,
  };
}

/** One entry per document, in `lang` when it has a version in it; keeps order. */
export function pick<T extends Doc>(docs: T[], lang: Lang): T[] {
  const chosen = new Map<string, T>();
  for (const doc of docs) {
    const current = chosen.get(doc.key);
    if (!current || (current.lang !== lang && doc.lang === lang)) {
      chosen.set(doc.key, doc);
    }
  }
  return [...chosen.values()];
}

/** Fills in `versions`. Two files of one document in the same language are an error. */
export function linkVersions(docs: Doc[], problems: string[]): void {
  const groups = new Map<string, Doc[]>();
  for (const doc of docs) {
    groups.set(doc.key, [...(groups.get(doc.key) ?? []), doc]);
  }
  for (const group of groups.values()) {
    const versions: Partial<Record<Lang, string>> = {};
    const sources: Partial<Record<Lang, string>> = {};
    for (const doc of group) {
      const clash = sources[doc.lang];
      if (clash) {
        problems.push(
          `${clash} 和 ${doc.source} 都是 ${doc.lang} 版本：同一篇内容每种语言只能有一个文件`,
        );
      }
      sources[doc.lang] = doc.source;
      versions[doc.lang] = doc.path;
    }
    for (const doc of group) doc.versions = versions;
  }
}

async function readPosts(
  problems: string[],
  warnings: string[],
): Promise<Post[]> {
  const posts: Post[] = [];
  for (const source of await markdownFiles("content/posts", true)) {
    const m = POST_FILE.exec(basename(source));
    if (!m || !validDate(m[1], m[2], m[3])) {
      problems.push(
        `${source}：文件名要写成 YYYY-MM-DD-slug.md，译文写成 YYYY-MM-DD-slug.en.md 或 .zh.md；slug 只用小写字母、数字和连字符`,
      );
      continue;
    }
    const [, y, mo, d, slug, suffix] = m;
    const doc = await renderFile(
      source,
      true,
      suffix as Lang,
      problems,
      warnings,
    );
    if (!doc) continue;
    posts.push({
      key: `${y}-${mo}-${d}-${slug}`,
      date: `${y}-${mo}-${d}`,
      slug,
      draft: false,
      path: `/${y}/${mo}/${d}/${slug}${suffix ? `.${suffix}` : ""}.html`,
      source,
      ...fields(doc),
    });
  }
  return posts.sort((a, b) =>
    b.date.localeCompare(a.date) || b.slug.localeCompare(a.slug)
  );
}

/** Drafts have no date in their name; they show up with today's date. */
async function readDrafts(
  problems: string[],
  warnings: string[],
): Promise<Post[]> {
  const drafts: Post[] = [];
  for (const source of await markdownFiles("content/drafts", false)) {
    const m = NAME_FILE.exec(basename(source));
    if (!m) {
      problems.push(
        `${source}：文件名只用小写字母、数字和连字符，译文加 .en 或 .zh`,
      );
      continue;
    }
    const [, slug, suffix] = m;
    const doc = await renderFile(
      source,
      true,
      suffix as Lang,
      problems,
      warnings,
    );
    if (!doc) continue;
    drafts.push({
      key: `draft:${slug}`,
      date: today(),
      slug,
      draft: true,
      path: `/drafts/${slug}${suffix ? `.${suffix}` : ""}.html`,
      source,
      ...fields(doc),
    });
  }
  return drafts;
}

/** Every content/<name>.md is a standalone page at /<name>.html. */
async function readPages(
  problems: string[],
  warnings: string[],
): Promise<Page[]> {
  const pages: Page[] = [];
  for (const source of await markdownFiles("content", false)) {
    const m = NAME_FILE.exec(basename(source));
    if (!m || RESERVED.has(m[1])) {
      problems.push(
        `${source}：页面文件名只用小写字母、数字和连字符，译文加 .en 或 .zh，且不能叫 ${
          [...RESERVED].join("、")
        }`,
      );
      continue;
    }
    const [, name, suffix] = m;
    const doc = await renderFile(
      source,
      false,
      suffix as Lang,
      problems,
      warnings,
    );
    if (!doc) continue;
    pages.push({
      key: `page:${name}`,
      name,
      path: `/${name}${suffix ? `.${suffix}` : ""}.html`,
      source,
      ...fields(doc),
    });
  }
  return pages;
}

async function renderFile(
  source: string,
  requireTitle: boolean,
  lang: Lang | undefined,
  problems: string[],
  warnings: string[],
): Promise<Rendered | undefined> {
  try {
    const doc = render(await Deno.readTextFile(source), { requireTitle, lang });
    warnings.push(...doc.warnings.map((w) => `${source}：${w}`));
    return doc;
  } catch (e) {
    problems.push(`${source}：${e instanceof Error ? e.message : String(e)}`);
    return undefined;
  }
}

function fields(doc: Rendered) {
  const title = doc.title?.text ?? "";
  return {
    lang: doc.lang,
    title,
    titleHtml: doc.title?.html ?? "",
    summary: doc.summary,
    description: doc.meta.description ?? (truncate(doc.summary, 120) || title),
    html: doc.html,
    versions: {},
  };
}

async function markdownFiles(
  dir: string,
  recursive: boolean,
): Promise<string[]> {
  const found: string[] = [];
  try {
    for await (const entry of Deno.readDir(dir)) {
      if (entry.name.startsWith(".")) continue;
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory && recursive) {
        found.push(...await markdownFiles(path, true));
      } else if (entry.isFile && entry.name.endsWith(".md")) {
        found.push(path);
      }
    }
  } catch (e) {
    if (!(e instanceof Deno.errors.NotFound)) throw e;
  }
  return found.sort();
}

async function resetDir(dir: string): Promise<void> {
  if (!/^out\/[\w-]+$/.test(dir)) {
    throw new Error(`不清空 ${dir}：输出目录必须是 out/<名字>`);
  }
  try {
    await Deno.remove(dir, { recursive: true });
  } catch (e) {
    if (!(e instanceof Deno.errors.NotFound)) throw e;
  }
  await Deno.mkdir(dir, { recursive: true });
}

async function copyDir(from: string, to: string): Promise<void> {
  await Deno.mkdir(to, { recursive: true });
  for await (const entry of Deno.readDir(from)) {
    if (entry.name.startsWith(".")) continue;
    const src = `${from}/${entry.name}`;
    const dst = `${to}/${entry.name}`;
    if (entry.isDirectory) await copyDir(src, dst);
    else if (entry.isFile) await Deno.copyFile(src, dst);
  }
}

async function shortHash(file: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    await Deno.readFile(file),
  );
  return Array.from(new Uint8Array(digest).slice(0, 4))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function validDate(y: string, m: string, d: string): boolean {
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  return date.getUTCFullYear() === Number(y) &&
    date.getUTCMonth() === Number(m) - 1 && date.getUTCDate() === Number(d);
}

/** Today in the machine's local time zone, as YYYY-MM-DD. */
export function today(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${
    pad(now.getDate())
  }`;
}

function truncate(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length > max
    ? `${chars.slice(0, max).join("").trimEnd()}…`
    : text;
}

function basename(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

export function describe(result: BuildResult, out: string): string {
  const drafts = result.drafts > 0 ? `、${result.drafts} 篇草稿` : "";
  return `构建完成：${result.posts} 篇文章${drafts}、${result.pages} 个页面 → ${out}（${
    Math.round(result.ms)
  } ms）`;
}

export function errorMessage(e: unknown): string {
  if (e instanceof BuildError) {
    return `构建失败：\n${e.problems.map((p) => `  - ${p}`).join("\n")}`;
  }
  return e instanceof Error ? (e.stack ?? e.message) : String(e);
}
