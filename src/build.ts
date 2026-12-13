// Reads content/, renders every page and writes the whole site to out/<name>/.
import { render, type Rendered } from "./markdown.ts";
import { absolute, link } from "./site.ts";
import * as templates from "./templates.ts";

export interface Post {
  /** YYYY-MM-DD, taken from the file name. */
  date: string;
  slug: string;
  /** Site path, e.g. /2026/12/14/hello.html. */
  path: string;
  /** Repository path of the Markdown file. */
  source: string;
  title: string;
  titleHtml: string;
  summary: string;
  description: string;
  lang: string;
  html: string;
  draft: boolean;
}

export interface Page {
  path: string;
  source: string;
  title: string;
  titleHtml: string;
  description: string;
  lang: string;
  html: string;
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

const POST_FILE = /^(\d{4})-(\d{2})-(\d{2})-([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RESERVED = new Set([
  "index",
  "404",
  "feed",
  "sitemap",
  "robots",
  "drafts",
]);

export async function build(options: BuildOptions): Promise<BuildResult> {
  const start = performance.now();
  const problems: string[] = [];
  const warnings: string[] = [];

  const posts = await readPosts(problems, warnings);
  const drafts = options.drafts ? await readDrafts(problems, warnings) : [];
  const pages = await readPages(problems, warnings);
  if (problems.length > 0) throw new BuildError(problems);

  await resetDir(options.out);
  await copyDir("static", options.out);
  const css = `${link("/style.css")}?v=${await shortHash("static/style.css")}`;

  const write = async (path: string, text: string) => {
    const file = options.out + path;
    await Deno.mkdir(file.slice(0, file.lastIndexOf("/")), { recursive: true });
    await Deno.writeTextFile(file, text);
  };

  await write("/index.html", templates.index([...drafts, ...posts], css));
  for (const post of [...posts, ...drafts]) {
    await write(post.path, templates.post(post, css));
  }
  for (const page of pages) await write(page.path, templates.page(page, css));
  await write("/404.html", templates.notFound(css));
  await write("/feed.xml", templates.feed(posts));
  await write("/sitemap.xml", templates.sitemap(posts, pages));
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

async function readPosts(
  problems: string[],
  warnings: string[],
): Promise<Post[]> {
  const posts: Post[] = [];
  for (const source of await markdownFiles("content/posts", true)) {
    const m = POST_FILE.exec(basename(source));
    if (!m || !validDate(m[1], m[2], m[3])) {
      problems.push(
        `${source}：文件名要写成 YYYY-MM-DD-slug.md，slug 只用小写字母、数字和连字符`,
      );
      continue;
    }
    const [, y, mo, d, slug] = m;
    const doc = await renderFile(source, true, problems, warnings);
    if (!doc) continue;
    posts.push({
      date: `${y}-${mo}-${d}`,
      slug,
      path: `/${y}/${mo}/${d}/${slug}.html`,
      source,
      draft: false,
      ...fields(doc),
    });
  }
  const seen = new Map<string, string>();
  for (const post of posts) {
    const other = seen.get(post.path);
    if (other) {
      problems.push(`${post.source} 和 ${other} 会生成同一个地址 ${post.path}`);
    }
    seen.set(post.path, post.source);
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
    const slug = basename(source).replace(/\.md$/, "");
    if (!SLUG.test(slug)) {
      problems.push(`${source}：文件名只用小写字母、数字和连字符`);
      continue;
    }
    const doc = await renderFile(source, true, problems, warnings);
    if (!doc) continue;
    drafts.push({
      date: today(),
      slug,
      path: `/drafts/${slug}.html`,
      source,
      draft: true,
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
    const name = basename(source).replace(/\.md$/, "");
    if (!SLUG.test(name) || RESERVED.has(name)) {
      problems.push(
        `${source}：页面文件名只用小写字母、数字和连字符，且不能叫 ${name}`,
      );
      continue;
    }
    const doc = await renderFile(source, false, problems, warnings);
    if (!doc) continue;
    const { titleHtml, ...rest } = fields(doc);
    pages.push({ path: `/${name}.html`, source, titleHtml, ...rest });
  }
  return pages;
}

async function renderFile(
  source: string,
  requireTitle: boolean,
  problems: string[],
  warnings: string[],
): Promise<Rendered | undefined> {
  try {
    const doc = render(await Deno.readTextFile(source), { requireTitle });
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
    title,
    titleHtml: doc.title?.html ?? "",
    summary: doc.summary,
    description: doc.meta.description ?? (truncate(doc.summary, 120) || title),
    lang: doc.lang,
    html: doc.html,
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
