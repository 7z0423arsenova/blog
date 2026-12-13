// `deno task dev`: builds with drafts into out/dev, serves it on 127.0.0.1 and
// reloads open pages after every rebuild. Edits under content/ and static/
// rebuild in place; edits under src/ restart the process (`deno run --watch`).
import { build, describe, errorMessage } from "./build.ts";
import { site } from "./site.ts";

const OUT = "out/dev";

const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  xml: "application/xml; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  json: "application/json",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  ico: "image/x-icon",
  woff2: "font/woff2",
  pdf: "application/pdf",
  mp4: "video/mp4",
  webm: "video/webm",
};

// The server streams the id of the latest build; a new id means "reload".
// After a restart the browser reconnects, sees a new id and reloads too.
const RELOAD = `<script type="module">
let seen;
new EventSource("/__reload").onmessage = (e) => {
  if (seen === undefined) seen = e.data;
  else if (e.data !== seen) location.reload();
};
</script>`;

export async function dev(port: number): Promise<void> {
  const encoder = new TextEncoder();
  const clients = new Set<ReadableStreamDefaultController<Uint8Array>>();
  let version = "";

  const rebuild = async () => {
    try {
      const result = await build({ out: OUT, drafts: true });
      console.log(describe(result, OUT));
      for (const w of result.warnings) console.warn(`警告：${w}`);
      version = String(Date.now());
      for (const client of clients) {
        try {
          client.enqueue(encoder.encode(`data: ${version}\n\n`));
        } catch {
          clients.delete(client);
        }
      }
    } catch (e) {
      console.error(errorMessage(e));
    }
  };
  await rebuild();

  Deno.serve({
    hostname: "127.0.0.1",
    port,
    onListen: () => console.log(`预览：http://127.0.0.1:${port}${site.base}`),
  }, (req) => {
    const { pathname } = new URL(req.url);
    if (pathname !== "/__reload") return serve(pathname);
    let self: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        self = controller;
        clients.add(controller);
        controller.enqueue(encoder.encode(`retry: 500\ndata: ${version}\n\n`));
      },
      cancel() {
        clients.delete(self);
      },
    });
    return new Response(stream, {
      headers: {
        "content-type": "text/event-stream",
        "cache-control": "no-store",
      },
    });
  });

  let timer: ReturnType<typeof setTimeout> | undefined;
  let queue = Promise.resolve();
  for await (const event of Deno.watchFs(["content", "static"])) {
    if (event.kind === "access") continue;
    clearTimeout(timer);
    timer = setTimeout(() => {
      queue = queue.then(rebuild);
    }, 50);
  }
}

/** Maps a URL path to a file the way GitHub Pages does: dir/index.html, then .html. */
async function serve(pathname: string): Promise<Response> {
  const prefix = site.base.replace(/\/$/, "");
  if (prefix && pathname !== prefix && !pathname.startsWith(`${prefix}/`)) {
    return new Response(null, {
      status: 302,
      headers: { location: site.base },
    });
  }
  let rel: string;
  try {
    rel = decodeURIComponent(pathname.slice(prefix.length));
  } catch {
    return new Response("bad path", { status: 400 });
  }
  const parts = rel.split("/").filter((p) => p !== "" && p !== ".");
  if (parts.includes("..")) return new Response("bad path", { status: 400 });
  const file = [OUT, ...parts].join("/");
  for (const candidate of [file, `${file}/index.html`, `${file}.html`]) {
    const info = await Deno.stat(candidate).catch(() => null);
    if (info?.isFile) return respond(candidate, 200);
  }
  return respond(`${OUT}/404.html`, 404);
}

async function respond(file: string, status: number): Promise<Response> {
  let body: Uint8Array<ArrayBuffer>;
  try {
    body = await Deno.readFile(file);
  } catch {
    return new Response("not found", { status: 404 });
  }
  const ext = file.slice(file.lastIndexOf(".") + 1);
  const headers = {
    "content-type": TYPES[ext] ?? "application/octet-stream",
    "cache-control": "no-store",
  };
  if (ext !== "html") return new Response(body, { status, headers });
  const text = new TextDecoder().decode(body).replace(
    "</body>",
    `${RELOAD}\n</body>`,
  );
  return new Response(text, { status, headers });
}
