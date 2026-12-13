// A tiny HTML templating layer: `html` is a tagged template that escapes every
// interpolated value unless it is already an `Html`.

/** A string that is already valid HTML and must not be escaped again. */
export class Html {
  constructor(readonly value: string) {}
  toString(): string {
    return this.value;
  }
}

export function raw(value: string): Html {
  return new Html(value);
}

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escape(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

export type Value =
  | Html
  | string
  | number
  | boolean
  | null
  | undefined
  | Value[];

/** `false`, `null` and `undefined` render as nothing, so `${cond && html`...`}` works. */
export function html(strings: TemplateStringsArray, ...values: Value[]): Html {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) {
    out += render(values[i]) + strings[i + 1];
  }
  return new Html(out);
}

/** Joins fragments one per line. */
export function lines(items: Html[]): Html {
  return new Html(items.map((it) => it.value).join("\n"));
}

function render(value: Value): string {
  if (value === null || value === undefined || typeof value === "boolean") {
    return "";
  }
  if (value instanceof Html) return value.value;
  if (Array.isArray(value)) return value.map(render).join("");
  return escape(String(value));
}
