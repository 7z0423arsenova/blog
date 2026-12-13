# arsenova 的博客

照着 [matklad.github.io](https://matklad.github.io/) 的思路搭的静态博客：一千多行 TypeScript（Deno）把 `content/` 里的 Markdown 变成纯 HTML 和 CSS，页面不带任何 JavaScript。

## 用法

```console
$ deno task dev                  # 本地预览 http://127.0.0.1:8080/，含草稿，保存即刷新
$ deno task new io-uring-notes   # 新建 content/posts/<今天>-io-uring-notes.md
$ deno task build                # 生成 out/www/，也就是要部署的整个站点
$ deno task check                # 格式、lint、类型检查和单元测试，CI 也跑这个
```

需要 Deno 2（本机是 2.9.9）。依赖只有三个 npm 包：markdown-it、markdown-it-footnote 和 highlight.js，版本锁在 `deno.lock` 里。

## 内容

| 源文件                             | 生成                                              |
| ---------------------------------- | ------------------------------------------------- |
| `content/posts/2026-12-14-slug.md` | `/2026/12/14/slug.html`，进首页、订阅源和 sitemap |
| `content/drafts/slug.md`           | `/drafts/slug.html`，只在 `deno task dev` 里出现  |
| `content/about.md` 等              | `/about.html`，独立页面                           |
| `content/about.zh.md`              | `/about.zh.html`，`about.md` 的中文版             |
| `static/`                          | 原样复制到站点根目录：CSS、字体、图片             |

- 文章第一行必须是一级标题 `# 标题`。日期和地址来自文件名，第一段正文就是摘要，`<meta name="description">` 和订阅源都用它。
- 不需要 front matter。有的话（比如 Obsidian 的属性）会被剥掉，只认其中两个键：`description` 是自定义摘要，`lang` 是 `zh-CN` 或 `en`。不写 `lang` 时按正文里汉字和英文单词的比例判断。
- 图片放在 `static/img/` 下，用 `/img/...` 引用。
- 文件名不对、缺标题、代码块属性写错都会让构建失败，所有问题一次列出来。

## 中英文

- 英文首页在 `/`，中文首页在 `/zh/`。界面文字和日期跟着页面语言变，导航栏里的“中文 / English”用来切换。
- 一篇内容的另一种语言版本，就是加了 `.en` 或 `.zh` 后缀的同名文件：`about.md` 和 `about.zh.md`、`2026-12-14-slug.md` 和 `2026-12-14-slug.en.md`。地址同样由文件名决定，分别是 `/about.zh.html` 和 `/2026/12/14/slug.en.html`。
- 有译文时，切换链接直接跳到译文；没有译文时，跳到另一种语言的首页。
- 两个首页都列出全部文章。某篇有当前语言的版本就链到它，没有就链到另一种语言的版本，并加一个“中文”或“English”标签。订阅源 `/feed.xml` 和 `/zh/feed.xml` 也按同样的规则选文章。
- 没有后缀的文件，语言取 front matter 里的 `lang`，没写就按正文判断。

## 写作语法

标准 CommonMark，加上表格、脚注、删除线和弯引号。弯引号只转换引号，`--force`、`(c)` 保持原样。另外：

- 代码块的语言后面可以跟属性：`title=` 是文件名标题，`hl=` 标出某几行，`num` 和 `nonum` 控制行号。默认写了语言就有行号。

  ````md
  ```c title="ring.c" hl=3-4,9
  ...
  ```
  ````

- `console` 代码块是终端会话。以 `$`、`#`、`user@host:~$`、`[root@host ~]#` 加一个空格开头的行是命令，提示符不会被复制；行尾的 `\` 表示续行；其余行是输出，颜色变淡。
- `diff` 代码块的增删行有整行底色，适合贴补丁。
- 提示块，GitHub 和 Obsidian 的写法都行：`> [!NOTE]`、`> [!WARNING]`、`> [!tip] 自定义标题`。`> [!example]- 标题` 默认折叠，`+` 则默认展开。
- 引文的最后一段以 `——` 开头，或者只有一个链接时，会变成右对齐的出处。
- 单独成段的图片变成 `<figure>`，图注写在 title 里：`![替代文字](/img/a.png "图注")`。
- 中文段落里的 `*强调*` 显示为着重号，英文文章里是斜体。
- 可以直接写 HTML，比如 `<kbd>Ctrl</kbd>`、`<details>`。

`content/drafts/style.md` 把上面这些元素都用了一遍，改样式时可以开着它对照。

## 配置与部署

站点信息都在 `src/site.ts`：标题、描述、`url`、`base`、仓库地址（“纠错”链接用）、邮箱和 GitHub。

本站部署在 GitHub Pages，域名是 a7snv.com，DNS 在 Cloudflare：

1. 仓库 `7z0423arsenova/blog` 要设为公开：免费账号的 Pages 只支持公开仓库，“纠错”链接也需要仓库公开。在 Settings → Pages → Source 里选 GitHub Actions，之后每次推送到 `main`，`.github/workflows/deploy.yml` 都会检查、构建并发布 `out/www/`。
2. 在同一页的 Custom domain 里填 `a7snv.com`。用 Actions 发布时 GitHub 不读仓库里的 `CNAME` 文件，域名只在这里设置。要先填好域名再改 DNS，否则域名可能被别人的 Pages 抢先占用。
3. 在 Cloudflare 里给 `a7snv.com` 加 4 条 A 记录（`185.199.108.153`、`185.199.109.153`、`185.199.110.153`、`185.199.111.153`）和 4 条 AAAA 记录（`2606:50c0:8000::153`、`2606:50c0:8001::153`、`2606:50c0:8002::153`、`2606:50c0:8003::153`），再加一条 CNAME：`www` → `7z0423arsenova.github.io`，`www` 会自动跳转到根域名。这些记录的代理状态都选“仅 DNS”（灰色云朵），这样 GitHub 能直接验证域名并签发证书。邮件用的 MX 和 TXT 记录不用动。
4. 证书签好后，在 Pages 设置里勾选 Enforce HTTPS。

换域名时，要同时改 `src/site.ts` 里的 `url` 和 Pages 设置里的 Custom domain。如果不用自定义域名，站点会在 `<用户名>.github.io/<仓库名>/` 下，这时要把 `site.base` 改成 `"/<仓库名>/"`。

`out/www/` 是纯静态文件，放到 Cloudflare Pages、Netlify 或任何 Web 服务器上都可以。CI 里的 Deno 版本固定在 `deploy.yml` 中，本机升级 Deno 后记得一起改。

## 设计说明

- 字体和版式照搬 matklad：正文和导航用 EB Garamond，标题和日期用 Open Sans Light 配红色，代码用 JetBrains Mono；正文栏宽 55ch，代码和图片可以占满 80ch；首页只列日期和标题，每篇文章底部有指向源文件的“纠错”链接，Atom 订阅源输出全文。和 matklad 一样只有浅色。
- 中文正文用读者系统里的宋体（思源宋体、Noto Serif CJK、Songti），标题用系统黑体的细体。matklad 用 `font-size-adjust` 放大 Garamond，但 Chrome 会把中文回退字体也放到同样大，所以这里改用 `@font-face` 的 `size-adjust` 只放大 Garamond：西文还是他那种约 21px 的效果，中文保持 17px，行距单独给到约 1.8 倍。
- 中文页面的 Garamond 和 Open Sans 声明排除了 `·—‘’“”…` 这几个字符，所以中文里的引号、破折号和省略号由中文字体显示，保持全角。英文文章用完整字符集。
- 中文段落两端对齐，窄屏上改为左对齐，避免夹杂英文时出现大空隙。中英文之间没写空格的地方，支持 `text-autospace` 的浏览器会自动加一点间距。中文的强调用着重号，中文图注不用斜体。
- 源文件里两个汉字之间的换行不会变成空格。Chrome 默认会把这种换行显示成空格。
- 代码行号和终端提示符由 CSS 生成，复制时不会带上。

## 目录

```text
src/
├── main.ts       命令入口：build / dev / new
├── build.ts      读 content/，写 out/<name>/
├── markdown.ts   markdown-it 的配置和本站的语法扩展
├── highlight.ts  构建时的代码高亮和 console 会话
├── templates.ts  页面、Atom 订阅源和 sitemap 的模板
├── html.ts       自动转义的 html`` 模板标签
├── dev.ts        本地预览服务器，保存即刷新
└── site.ts       站点配置
```

## 致谢与许可

- 样式表的字体搭配、配色和大部分版式规则改编自 [matklad/matklad.github.io](https://github.com/matklad/matklad.github.io)（MIT OR Apache-2.0），构建时把高亮结果按行拆成 span、给终端会话着色的思路也来自那里。生成器代码是重新写的。
- EB Garamond、Open Sans、JetBrains Mono：SIL Open Font License 1.1，许可证在 `static/fonts/` 下。
- 页脚和提示块的图标来自 [Octicons](https://github.com/primer/octicons)：MIT，版权声明在 `static/icons.svg` 里。
- markdown-it、markdown-it-footnote：MIT；highlight.js：BSD-3-Clause。
