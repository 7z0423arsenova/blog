// deno task build            -> out/www, what gets deployed
// deno task dev [--port N]   -> local preview with drafts and live reload
// deno task new <slug>       -> content/posts/<today>-<slug>.md
import { build, describe, errorMessage, today } from "./build.ts";
import { dev } from "./dev.ts";

const USAGE =
  "用法：deno task build [--drafts] | deno task dev [--port 8080] | deno task new <slug>";

async function main(args: string[]): Promise<number> {
  const [command, ...rest] = args;
  switch (command) {
    case "build": {
      const out = "out/www";
      const result = await build({ out, drafts: rest.includes("--drafts") });
      console.log(describe(result, out));
      for (const w of result.warnings) console.warn(`警告：${w}`);
      return 0;
    }
    case "dev": {
      const i = rest.indexOf("--port");
      const port = i === -1 ? 8080 : Number(rest[i + 1]);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        console.error(USAGE);
        return 2;
      }
      await dev(port);
      return 0;
    }
    case "new":
      return await newPost(rest[0]);
    default:
      console.error(USAGE);
      return 2;
  }
}

async function newPost(slug: string | undefined): Promise<number> {
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    console.error(
      "用法：deno task new <slug>，slug 只用小写字母、数字和连字符，例如 io-uring-notes",
    );
    return 2;
  }
  const path = `content/posts/${today()}-${slug}.md`;
  try {
    await Deno.writeTextFile(path, "# \n", { createNew: true });
  } catch (e) {
    if (e instanceof Deno.errors.AlreadyExists) {
      console.error(`${path} 已经存在`);
      return 1;
    }
    throw e;
  }
  console.log(path);
  return 0;
}

if (import.meta.main) {
  try {
    Deno.exit(await main(Deno.args));
  } catch (e) {
    console.error(errorMessage(e));
    Deno.exit(1);
  }
}
