import { type ChildProcess, spawn } from "node:child_process";
import net from "node:net";
import type Anthropic from "@anthropic-ai/sdk";
import type { Browser, Look } from "./browser";
import { commandEnv, stopTree } from "./commands";
import type { Page } from "./page";

/** How long a dev server may take to print its address. */
const SERVER_MS = 60_000;
export const WIDTHS = [360, 768, 1280];

const LOOK_AT_PAGE: Anthropic.Tool = {
  name: "look_at_page",
  description:
    "See a page of the project as the person would: open it from the project's dev server in a headless browser and get a screenshot, its title and any errors in its console. The dev server starts the first time, from the work as it is now, and is yours alone: it stops when you finish, so never tell the person that it's running or give them its address. Use it to check a change to what a page shows.",
  strict: true,
  input_schema: {
    type: "object",
    properties: {
      path: { type: "string", description: "The page's path on the dev server, such as / or /pricing" },
      width: { type: "string", description: "The window's width in pixels: 360, 768 or 1280" },
    },
    required: ["path", "width"],
    additionalProperties: false,
  },
};

export const OPEN_PREVIEW: Anthropic.Tool = {
  name: "open_preview",
  description:
    "Start the project's dev server for the person and show it in Preview, beside this conversation. It starts as soon as you finish and stays up until they stop it. Use it when they ask to run, start or open the app, the site or the dev server, or to see it. Never start a server with a command.",
  strict: true,
  input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
};

/** What a step that asked for Preview is told. */
export const PREVIEW_OPENS =
  "The dev server starts in Preview, beside this conversation, as soon as you finish, and stays up until the person stops it. Tell them it opens there, and give no address.";

/** Commands that start a server, which never ends, so a step would wait on it for nothing. */
export const STARTS_SERVER =
  /^\s*((npm|pnpm|yarn|bun)(\s+run)?\s+(dev|serve|start|tauri\s+dev)|((npx|pnpm|bunx)\s+)?(vite(\s+(dev|serve|preview))?|(next|astro|nuxt)\s+dev))(\s+-.*)?\s*$/;

type Content = Exclude<Anthropic.ToolResultBlockParam["content"], undefined>;

/** The project's pages, which Build can look at. */
export interface Preview {
  tools: Anthropic.Tool[];
  owns(tool: string): boolean;
  look(path: string, width: string): Promise<Content>;
  /** The paths looked at so far, each once, in the order first seen. */
  looked(): string[];
  /** A page at a width, as a PNG, for the person rather than a role. Throws when the page can't be shown. */
  shoot(path: string, width: number): Promise<Look>;
  /** A page to use, with cookies and storage of its own. Close it after. Throws when the page can't be shown. */
  open(path: string, width: number): Promise<Page>;
  /** The dev server's address, starting it if it isn't up. Throws when it can't start. */
  address(): Promise<string>;
  /** Stops the dev server until the next look, so another can have its port. False when it isn't this one's to stop. */
  rest(): Promise<boolean>;
  close(): Promise<void>;
}

export const NO_PREVIEW: Preview = {
  tools: [],
  owns: () => false,
  look: async () => "Error: there is no preview.",
  looked: () => [],
  shoot: async () => {
    throw new Error("There is no preview.");
  },
  open: async () => {
    throw new Error("There is no preview.");
  },
  address: async () => {
    throw new Error("There is no preview.");
  },
  rest: async () => false,
  close: async () => {},
};

const COLOURS = new RegExp(String.raw`\u001b\[[0-9;]*m`, "g");

/** The first local address a line of a dev server's output names, as Preview reads it. */
export function localUrl(line: string): string | undefined {
  const found = line.replace(COLOURS, "").match(/https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?[^\s'")\]]*/);
  return found?.[0].replace(/[.,;]+$/, "");
}

/** What a dev server says when another holds the port it wants. */
export const PORT_TAKEN = /EADDRINUSE|(address|port)\b.{0,40}\b(already )?(in use|being used|taken|occupied)/i;

export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as net.AddressInfo;
      server.close(() => resolve(port));
    });
  });
}

/** Runs the dev command in the project and resolves to the address it prints. The port it's given can be taken
 *  before the command gets to it, so then it's run once more with another. */
async function startServer(command: string, cwd: string): Promise<{ child: ChildProcess; url: string }> {
  const port = await freePort();
  try {
    return await serve(command, cwd, port);
  } catch (error) {
    const says = error instanceof Error ? error.message : String(error);
    // A project with a port of its own would only fail again.
    if (!PORT_TAKEN.test(says) || !new RegExp(`\\b${port}\\b`).test(says)) throw error;
    return serve(command, cwd, await freePort());
  }
}

async function serve(command: string, cwd: string, port: number): Promise<{ child: ChildProcess; url: string }> {
  const child = spawn(command, {
    cwd,
    shell: true,
    windowsHide: true,
    // Its own process group, so stopping it stops what it started.
    detached: process.platform !== "win32",
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...commandEnv(), PORT: String(port), BROWSER: "none" },
  });
  const said: string[] = [];
  try {
    const url = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`${command} printed no local address within ${SERVER_MS / 1000} seconds.`)),
        SERVER_MS,
      );
      const hear = (chunk: Buffer) => {
        for (const line of String(chunk).split(/\r?\n/)) {
          if (line.trim()) said.push(line);
          const found = localUrl(line);
          if (found) {
            clearTimeout(timer);
            resolve(found);
          }
        }
      };
      child.stdout!.on("data", hear);
      child.stderr!.on("data", hear);
      child.on("error", (e) => (clearTimeout(timer), reject(e)));
      child.on("exit", (code) => {
        clearTimeout(timer);
        reject(
          new Error(`${command} ended (exit code ${code}) before it served a page:\n${said.slice(-15).join("\n")}`),
        );
      });
    });
    return { child, url };
  } catch (error) {
    stopTree(child);
    throw error;
  }
}

/** Stops a server and waits until it's gone, so its port is free for the next one. */
async function stopped(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const ended = new Promise((resolve) => child.once("close", resolve));
  stopTree(child);
  await Promise.race([ended, new Promise((resolve) => setTimeout(resolve, 5000).unref())]);
}

/** Whether a server answers at an address, whatever it says. */
const answers = (url: string) =>
  fetch(url, { signal: AbortSignal.timeout(5000) }).then(
    () => true,
    () => false,
  );

/** What a look returns to the role: what it found in words, then the screenshot. The page goes by its path, since the
 *  server's address is no use to the person once the run ends. */
function shown(page: string, width: number, look: Look): Content {
  const problems = look.problems.length
    ? `Errors:\n${look.problems.map((p) => `- ${p}`).join("\n")}`
    : "No errors in the console.";
  return [
    { type: "text", text: `${page} at ${width}px wide. Title: ${look.title || "(none)"}\n${problems}` },
    { type: "image", source: { type: "base64", media_type: "image/png", data: look.png } },
  ];
}

/**
 * The preview of the project in `root`: its dev command starts once, the first time a role looks, and the browser
 * with it. A failure to start is told to the role, which carries on without it. `running` is a server the person
 * already has up in the same folder, which is used as it is and never stopped.
 */
export function previewFor(root: string, devCommand: string, launch: () => Promise<Browser>, running?: string): Preview {
  let started: Promise<{ child?: ChildProcess; url: string; browser: Browser }> | undefined;
  const start = async () => {
    const server: { child?: ChildProcess; url: string } =
      running && (await answers(running)) ? { url: running } : await startServer(devCommand, root);
    try {
      return { ...server, browser: await launch() };
    } catch (error) {
      if (server.child) stopTree(server.child);
      throw error;
    }
  };
  // A server that couldn't start is tried again next time, once Build may have fixed it.
  const ready = () =>
    (started ??= start().catch((error) => {
      started = undefined;
      throw error;
    }));
  const looked: string[] = [];
  return {
    tools: [LOOK_AT_PAGE],
    owns: (tool) => tool === LOOK_AT_PAGE.name,
    async look(path, width) {
      const px = WIDTHS.includes(Number(width)) ? Number(width) : 1280;
      const wanted = path || "/";
      if (!looked.includes(wanted)) looked.push(wanted);
      try {
        const { url, browser } = await ready();
        return shown(wanted, px, await browser.look(new URL(wanted, url).href, px));
      } catch (error) {
        return `Error: ${error instanceof Error ? error.message : String(error)}`;
      }
    },
    looked: () => [...looked],
    async shoot(path, width) {
      const { url, browser } = await ready();
      return browser.look(new URL(path || "/", url).href, width);
    },
    async open(path, width) {
      const { url, browser } = await ready();
      return browser.open(new URL(path || "/", url).href, width, 800, true);
    },
    address: async () => (await ready()).url,
    async rest() {
      const live = await started?.catch(() => null);
      if (!live?.child) return false;
      started = undefined;
      await live.browser.close().catch(() => {});
      await stopped(live.child);
      return true;
    },
    async close() {
      if (!started) return;
      const live = await started.catch(() => null);
      if (!live) return;
      await live.browser.close().catch(() => {});
      if (live.child) await stopped(live.child);
    },
  };
}
