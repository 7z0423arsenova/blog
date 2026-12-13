// Site-wide settings. Change these before the first deploy.

export type Lang = "en" | "zh";
export const LANGS: readonly Lang[] = ["en", "zh"];

export const site = {
  title: "arsenova",
  author: "Arsenova",
  /** The front page at / is in this language; the other one is at /<lang>/. */
  defaultLang: "en" as Lang,
  description: {
    en: "arsenova's blog",
    zh: "arsenova 的博客",
  } as Record<Lang, string>,

  /** Where the site is deployed, without a trailing slash. */
  url: "https://a7snv.com",
  /** Path prefix when the site lives in a subdirectory, e.g. "/blog/". */
  base: "/",
  /** UTC offset of the post dates (used by the feed and the sitemap). */
  utcOffset: "+08:00",

  /** The "Fix typo" link on every post opens `${repo}/edit/${branch}/<source file>`. */
  repo: "https://github.com/7z0423arsenova/blog",
  branch: "main",

  /** Footer links. Set `email` to "" to hide it. */
  email: "arsenova@a7snv.com",
  github: "https://github.com/7z0423arsenova",
};

/** Prefixes a site-root path with `site.base`; other URLs pass through. */
export function link(path: string): string {
  if (!path.startsWith("/") || path.startsWith("//")) return path;
  return site.base.replace(/\/$/, "") + path;
}

export function absolute(path: string): string {
  return site.url + link(path);
}

export function editUrl(source: string): string {
  return `${site.repo}/edit/${site.branch}/${source}`;
}

/** Where a language's front page and feed live: "" for the default, "/zh" otherwise. */
export function langPrefix(lang: Lang): string {
  return lang === site.defaultLang ? "" : `/${lang}`;
}

/** The value for the HTML `lang` attribute. */
export function htmlLang(lang: Lang): string {
  return lang === "zh" ? "zh-CN" : "en";
}

export function otherLang(lang: Lang): Lang {
  return lang === "en" ? "zh" : "en";
}
