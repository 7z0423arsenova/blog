// Site-wide settings. Change these before the first deploy.
export const site = {
  title: "arsenova",
  description: "arsenova 的技术博客",
  author: "Arsenova",
  lang: "zh-CN",

  /** Where the site is deployed, without a trailing slash. */
  url: "https://a7snv.com",
  /** Path prefix when the site lives in a subdirectory, e.g. "/blog/". */
  base: "/",
  /** UTC offset of the post dates (used by the feed and the sitemap). */
  utcOffset: "+08:00",

  /** The "纠错" link on every post opens `${repo}/edit/${branch}/<source file>`. */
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
