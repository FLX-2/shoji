// @vitest-environment node
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { Browser, findBrowser } from "../src/browser";
import { compareBeforeAndAfter } from "../src/compare";
import type { RuntimeEvent } from "../src/events";
import { runThread } from "../src/pipeline";
import { localUrl, NO_PREVIEW, type Preview, previewFor, STARTS_SERVER } from "../src/preview";
import type { ModelRequest } from "../src/provider";
import { STACKS } from "../src/stack";
import { Workspace } from "../src/workspace";
import { CHECK, reply, roleOf, ScriptedProvider, team, tempRepo } from "./helpers";

// The browser Playwright keeps in some containers, when no Chrome is installed.
const BUNDLED = "/opt/pw-browsers/chromium";
const browser = process.env.SHOJI_BROWSER || (fs.existsSync(BUNDLED) ? BUNDLED : findBrowser());

/** A dev server that serves one page, prints its address as Vite does, and logs what it was asked for. */
const SERVER = `
const http = require("http");
http.createServer((req, res) => {
  require("fs").appendFileSync("asked.log", req.url + "\\n");
  if (req.url === "/favicon.ico") { res.statusCode = 404; return res.end(); }
  res.setHeader("content-type", "text/html");
  res.end('<title>Pricing</title><h1 style="font:40px sans-serif">Plans</h1><script>console.error("price missing")</script>');
}).listen(process.env.PORT, () => console.log("  \\u001b[32m➜\\u001b[0m  Local:   http://localhost:" + process.env.PORT + "/"));
`;

describe("reading a dev server's address", () => {
  it("finds the local address in coloured output", () => {
    expect(localUrl("  \u001b[32m➜\u001b[0m  Local:   http://localhost:5173/")).toBe("http://localhost:5173/");
    expect(localUrl("ready on http://127.0.0.1:3000.")).toBe("http://127.0.0.1:3000");
    expect(localUrl("Network: http://192.168.1.4:5173/")).toBeUndefined();
  });
});

describe.skipIf(!browser)("looking at a page in a headless browser", () => {
  it("starts the dev server once and shows the page, its title and its console errors", async () => {
    const root = tempRepo({ "server.js": SERVER });
    const preview = previewFor(root, "node server.js", () => Browser.launch(browser!));
    try {
      const seen = await preview.look("/pricing", "768");
      expect(Array.isArray(seen)).toBe(true);
      const [text, image] = seen as [{ type: "text"; text: string }, { type: "image"; source: { data: string } }];
      expect(text.text).toMatch(/^\/pricing at 768px wide\. Title: Pricing\n/);
      expect(text.text).toContain("- console.error: price missing");
      expect(image.source.data.startsWith("iVBORw0KGgo")).toBe(true);
      // A second look uses the same server.
      await preview.look("/", "1280");
      expect(fs.readFileSync(`${root}/asked.log`, "utf8")).toMatch(/^\/pricing\n(\/favicon\.ico\n)*\/\n/);
    } finally {
      await preview.close();
    }
    // A real browser and a real server: on a busy machine the two looks have taken over the usual 20 seconds.
  }, 90_000);
});

describe("a dev server that can't start", () => {
  it("tells the role why, and tries again on the next look", async () => {
    const root = tempRepo({ "a.txt": "a" });
    let launched = 0;
    const preview = previewFor(root, `node -e "console.log('Missing script: dev'); process.exit(3)"`, async () => {
      launched++;
      throw new Error("no browser");
    });
    const seen = await preview.look("/", "1280");
    expect(seen).toMatch(/ended \(exit code 3\) before it served a page:\nMissing script: dev/);
    expect(await preview.look("/", "1280")).toMatch(/exit code 3/);
    expect(launched).toBe(0);
    await preview.close();
  });
});

describe("a dev server whose port is taken", () => {
  /** Ends as Node does when the port is held: always for a project with its own port, else on the first start only. */
  const busy = (own?: number) => `
const fs = require("fs");
const port = ${own ?? "process.env.PORT"};
fs.appendFileSync("starts.log", port + "\\n");
if (${own ? "true" : 'fs.readFileSync("starts.log", "utf8").split("\\n").length === 2'})
  require("net").createServer().emit("error", Object.assign(new Error("listen EADDRINUSE: address already in use :::" + port), { code: "EADDRINUSE", port }));
else {
  console.log("Local: http://localhost:" + port + "/");
  setInterval(() => {}, 1000);
}`;
  const none = { look: async () => ({ title: "Plans", problems: [], png: "iVBORw0KGgo" }), close: async () => {} } as unknown as Browser;
  const starts = (root: string) => fs.readFileSync(`${root}/starts.log`, "utf8").trim().split("\n");

  it("is started once more on another port", async () => {
    const root = tempRepo({ "server.js": busy() });
    const preview = previewFor(root, "node server.js", async () => none);
    try {
      const url = await preview.address();
      expect(starts(root)).toHaveLength(2);
      expect(url).toBe(`http://localhost:${starts(root)[1]}/`);
    } finally {
      await preview.close();
    }
  });

  it("isn't tried again when the port is the project's own", async () => {
    const root = tempRepo({ "server.js": busy(3000) });
    const preview = previewFor(root, "node server.js", async () => none);
    await expect(preview.address()).rejects.toThrow(/EADDRINUSE[^]*\b3000\b/);
    expect(starts(root)).toEqual(["3000"]);
  });
});

describe("Build looking at its work", () => {
  it("gets the look_at_page tool and sees the screenshot", async () => {
    const looks: string[] = [];
    const preview: Preview = {
      ...NO_PREVIEW,
      tools: previewFor(".", "x", async () => {
        throw new Error();
      }).tools,
      owns: (tool) => tool === "look_at_page",
      look: async (path, width) => {
        looks.push(`${path}@${width}`);
        return [
          { type: "text", text: "The greeting reads hello, shoji." },
          { type: "image", source: { type: "base64", media_type: "image/png", data: "iVBORw0KGgo" } },
        ];
      },
    };
    const scripted = team(() => true);
    const results = (r: ModelRequest) => r.messages.filter((m) => m.role === "user" && Array.isArray(m.content)).length;
    const provider = new ScriptedProvider((request, index) => {
      if (roleOf(request) === "builder" && results(request) === 1) {
        return reply([{ tool: "look_at_page", input: { path: "/", width: "360" } }]);
      }
      return scripted.answer(request, index);
    });
    const events: RuntimeEvent[] = [];
    const result = await runThread({
      task: "Make the greeting say hello to Shoji.",
      stack: STACKS.balanced,
      provider,
      workspace: new Workspace(tempRepo({ "src/hello.js": "export default 'hello';\n" })),
      checks: [CHECK],
      cap: 1,
      emit: (e) => events.push(e),
      preview,
    });
    expect(result.status).toBe("ready");
    expect(looks).toEqual(["/@360"]);
    const builder = provider.requests.find((r) => roleOf(r) === "builder")!;
    expect(builder.tools?.map((t) => t.name)).toContain("look_at_page");
    expect(provider.requests.find((r) => roleOf(r) === "scout")!.tools?.map((t) => t.name)).not.toContain(
      "look_at_page",
    );
    expect(events).toContainEqual({ type: "tool", step: "build", tool: "look_at_page", target: "/ at 360px", at: expect.any(Number) });
    const sawImage = provider.requests.some((r) => JSON.stringify(r.messages).includes('"media_type":"image/png"'));
    expect(sawImage).toBe(true);
  });
});

/** A dev server that always takes the port in port.txt, as Vite does with strictPort. */
const FIXED = `
const port = Number(require("fs").readFileSync("port.txt", "utf8"));
require("http").createServer((req, res) => { res.setHeader("content-type", "text/html"); res.end("<title>Fixed</title>"); })
  .on("error", () => { console.error("Error: Port " + port + " is already in use"); process.exit(1); })
  .listen(port, () => console.log("Local: http://localhost:" + port + "/"));
`;

/** A browser that only fetches the page, for what doesn't need a picture. */
const fetching = async () =>
  ({
    look: async (url: string) => ({ title: (await (await fetch(url)).text()).match(/<title>(.*)</)![1], png: "iVBORw0KGgo", problems: [] }),
    close: async () => {},
  }) as unknown as Browser;

const portFree = async () => {
  const { createServer } = await import("node:net");
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, () => resolve()));
  const { port } = server.address() as { port: number };
  await new Promise((resolve) => server.close(resolve));
  return port;
};

describe("a dev server the person has up", () => {
  it("is looked at as it is and left running", async () => {
    const port = await portFree();
    const root = tempRepo({ "server.js": FIXED, "port.txt": String(port) });
    const theirs = previewFor(root, "node server.js", fetching);
    await theirs.look("/", "1280");
    const url = `http://localhost:${port}/`;
    // Starting another would fail, since the port is fixed.
    const build = previewFor(root, "node server.js", fetching, url);
    try {
      expect(JSON.stringify(await build.look("/", "360"))).toContain("Title: Fixed");
      expect(await build.rest()).toBe(false);
      await build.close();
      expect((await fetch(url)).status).toBe(200);
    } finally {
      await theirs.close();
    }
    // Closing waits for the server to go, so the next one can have its port.
    await expect(fetch(url)).rejects.toThrow();
  });

  it("is started again when it has gone", async () => {
    const port = await portFree();
    const root = tempRepo({ "server.js": FIXED, "port.txt": String(port) });
    const build = previewFor(root, "node server.js", fetching, `http://localhost:${port}/`);
    expect(JSON.stringify(await build.look("/", "360"))).toContain("Title: Fixed");
    await build.close();
  });

  it("makes way for the page as it was before, in a project whose port is fixed, unless it's the person's", async () => {
    const port = await portFree();
    const root = tempRepo({ "server.js": FIXED, "port.txt": String(port) });
    const dir = fs.mkdtempSync(`${root}-shots`);
    const own = previewFor(root, "node server.js", fetching);
    await own.look("/", "1280");
    const compared = await compareBeforeAndAfter({ root, devCommand: "node server.js", after: own, launch: fetching, dir });
    expect(compared.problem).toBeUndefined();
    expect(compared.pages[0].shots.every((s) => s.before && s.after)).toBe(true);

    await own.look("/", "1280");
    const build = previewFor(root, "node server.js", fetching, `http://localhost:${port}/`);
    await build.look("/", "1280");
    const theirs = await compareBeforeAndAfter({ root, devCommand: "node server.js", after: build, launch: fetching, dir });
    expect(theirs.problem).toContain("the dev server you have running holds it");
    await own.close();
  });
});

describe("Build asked to run the app", () => {
  const go = async (canServe: boolean) => {
    const provider = new ScriptedProvider((request) => {
      const last = request.messages.at(-1)!;
      return Array.isArray(last.content) ? reply([{ text: "It opens in Preview." }]) : reply([{ tool: "open_preview", input: {} }]);
    });
    const events: RuntimeEvent[] = [];
    const result = await runThread({
      task: "Make the greeting say hello to Shoji.",
      stack: STACKS.balanced,
      provider,
      workspace: new Workspace(tempRepo({ "src/hello.js": "export default 'hello';\n" })),
      checks: [CHECK],
      cap: 1,
      checkedBefore: true,
      changes: { plan: "Say hello.", notes: "get the thing going so I can poke at it" },
      canServe,
      emit: (e) => events.push(e),
    });
    return { provider, events, result };
  };

  it("has the app open it once the run ends, with no checks or review of work that didn't change", async () => {
    const { provider, events, result } = await go(true);
    expect(events).toContainEqual({ type: "preview", step: "changes" });
    expect(result.status).toBe("answered");
    expect(provider.requests.map(roleOf)).toEqual(["builder", "builder"]);
    expect(JSON.stringify(provider.requests[1].messages)).toContain("stays up until the person stops it");
  });

  it("is pointed there when Build tries to start a server as a command", async () => {
    for (const c of ["npm run dev", "pnpm dev", "npm run dev -- --port 1421", "yarn start", "npx vite", "vite preview", "npm run tauri dev"])
      expect(STARTS_SERVER.test(c), c).toBe(true);
    for (const c of ["npm run build", "npx vite build", "npm run devtools", "pnpm test", "npm run dev:types", "echo npm run dev"])
      expect(STARTS_SERVER.test(c), c).toBe(false);
  });

  it("isn't offered where nothing can show it", async () => {
    const { provider } = await go(false);
    expect(provider.requests[0].tools?.map((t) => t.name)).not.toContain("open_preview");
  });
});
