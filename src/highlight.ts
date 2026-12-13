// Code blocks are highlighted at build time; the pages ship no JavaScript.
import hljs from "highlight.js";
import { escape } from "./html.ts";

hljs.configure({ classPrefix: "hl-" });

const PLAIN = new Set(["", "text", "txt", "plain", "plaintext"]);
const CONSOLE = new Set(["console", "shell-session"]);

export interface CodeBlock {
  lang: string;
  title?: string;
  /** 1-based numbers of the lines to emphasize. */
  marked: Set<number>;
  numbers: boolean;
}

/**
 * Parses a fence info string. The language comes first, then optional
 * attributes: `rust title="src/main.rs" hl=2-3,7 nonum`.
 */
export function parseInfo(info: string): CodeBlock {
  const trimmed = info.trim();
  const space = trimmed.search(/\s/);
  const lang = (space === -1 ? trimmed : trimmed.slice(0, space)).toLowerCase();
  const rest = space === -1 ? "" : trimmed.slice(space);
  const block: CodeBlock = {
    lang,
    marked: new Set(),
    numbers: !PLAIN.has(lang) && !CONSOLE.has(lang),
  };
  for (const m of rest.matchAll(/([\w-]+)(?:=(?:"([^"]*)"|(\S+)))?/g)) {
    const [, key, quoted, bare] = m;
    const value = quoted ?? bare;
    switch (key) {
      case "title":
        block.title = value;
        break;
      case "hl":
        block.marked = parseLines(value ?? "");
        break;
      case "num":
        block.numbers = true;
        break;
      case "nonum":
        block.numbers = false;
        break;
      default:
        throw new Error(
          `代码块属性 "${key}" 不认识（支持 title=…、hl=…、num、nonum）`,
        );
    }
  }
  return block;
}

function parseLines(spec: string): Set<number> {
  const result = new Set<number>();
  for (const part of spec.split(",")) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part.trim());
    if (!m) throw new Error(`hl=${spec} 写法不对，应该像 hl=2-3,7`);
    const lo = Number(m[1]);
    const hi = Number(m[2] ?? m[1]);
    for (let i = lo; i <= hi; i++) result.add(i);
  }
  return result;
}

/** Renders a code block; `warn` receives problems that should not fail the build. */
export function renderCode(
  source: string,
  block: CodeBlock,
  warn: (message: string) => void = () => {},
): string {
  const text = source.endsWith("\n") ? source.slice(0, -1) : source;
  const body = splitLines(spans(text, block.lang, warn))
    .map((line, i) => {
      const cls = block.marked.has(i + 1) ? "line marked" : "line";
      return `<span class="${cls}">${line}</span>`;
    })
    .join("\n");
  const cls = block.numbers ? "code numbered" : "code";
  const caption = block.title
    ? `<figcaption>${escape(block.title)}</figcaption>\n`
    : "";
  return `<figure class="${cls}">\n${caption}<pre><code>${body}</code></pre>\n</figure>\n`;
}

function spans(text: string, lang: string, warn: (m: string) => void): string {
  if (PLAIN.has(lang)) return escape(text);
  if (CONSOLE.has(lang)) return consoleSpans(text);
  if (!hljs.getLanguage(lang)) {
    warn(
      `highlight.js 不认识语言 "${lang}"，按纯文本输出（不需要高亮就写 text）`,
    );
    return escape(text);
  }
  return hljs.highlight(text, { language: lang, ignoreIllegals: true }).value;
}

// `$ cmd`, `# cmd` (root), `user@host:~/dir$ cmd`, `[root@host ~]# cmd`, `(venv) $ cmd`.
const PROMPT =
  /^((?:\([\w.-]+\) )?(?:\[[^\]]+\]|[\w.-]+@[\w.-]+(?::\S*)?)?\s?[$#] )(.*)$/;

/** Shell sessions: prompts are dimmed and not copyable, output is muted. */
export function consoleSpans(text: string): string {
  let continued = false;
  return text.split("\n").map((line) => {
    if (continued) {
      continued = line.endsWith("\\");
      return escape(line);
    }
    const m = PROMPT.exec(line);
    if (m) {
      continued = m[2].endsWith("\\");
      return `<span class="hl-prompt">${escape(m[1])}</span>${escape(m[2])}`;
    }
    return line && `<span class="hl-output">${escape(line)}</span>`;
  }).join("\n");
}

/**
 * Splits highlighted HTML into lines. A span that crosses a line break (say, a
 * multi-line comment) is closed at the end of the line and reopened on the next.
 */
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
