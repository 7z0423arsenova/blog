# 这个博客是怎么搭的

这个博客照着 [matklad 的博客](https://matklad.github.io/) 的路子搭：纯静态页面，不带客户端 JavaScript；生成器是仓库里几个 TypeScript 文件，用 Deno 直接跑，没有框架，也没有主题。

## 写一篇文章

文章是 `content/posts/` 下的一个 Markdown 文件，文件名里带日期和 slug，正文第一行是一级标题：

```console
$ deno task new io-uring-notes
content/posts/2026-12-14-io-uring-notes.md
```

不需要 front matter：发布日期和地址都从文件名推出来，`2026-12-14-io-uring-notes.md` 会生成 `/2026/12/14/io-uring-notes.html`；第一段正文顺便当摘要，用在搜索结果和订阅源里[^1]。

## 代码高亮

代码在构建时就高亮好了，浏览器拿到的是现成的 HTML。生成器把每一行包进一个 `<span>`，行号由 CSS 计数器画出来，所以复制代码时不会带上行号。跨行的注释要在行尾关掉、到下一行再打开：

```ts title="src/highlight.ts" hl=4-6
export function splitLines(highlighted: string): string[] {
  const open: string[] = [];
  return highlighted.replace(/<span[^>]*>|<\/span>|\n/g, (m) => {
    if (m === "\n") {
      return "</span>".repeat(open.length) + "\n" + open.join("");
    }
    if (m === "</span>") open.pop();
    else open.push(m);
    return m;
  }).split("\n");
}
```

> [!NOTE]
> 本地预览用 `deno task dev`：它监视 `content/` 和 `static/`，保存文件后浏览器自动刷新，草稿也会显示出来。

[^1]: 想单独写摘要，就在文件开头加一段 front matter，里面写一行 `description: 一句话摘要`。
