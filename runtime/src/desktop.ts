import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { commandEnv, type Hear, stopTree } from "./commands";
import { DevTools } from "./devtools";
import { Page } from "./page";
import { freePort } from "./preview";
import { plain } from "./teller";

/** A first Rust build takes minutes; later ones take seconds. */
const BUILD_MS = 15 * 60_000;
/** How long a built app may take to put its page in a window. */
const WINDOW_MS = 45_000;
/** Time for a window's page to draw once it's there. */
const SETTLE_MS = 2_000;

/** The command that opens a Tauri project's own app, as the person is asked about it. */
export function tauriCommand(root: string): string {
  let own = false;
  try {
    own = fs.readFileSync(path.join(root, "package.json"), "utf8").includes('"@tauri-apps/cli"');
  } catch {
    // A project with no package.json has Tauri's tool from cargo.
  }
  return own ? "npx tauri dev" : "cargo tauri dev";
}

/** Whether Shoji can see into a desktop app's window here. Tauri draws with WebView2 on Windows, which can be
 *  connected to as a browser can. The webviews it uses on macOS and Linux have no such door. */
export const canOpenWindow = (kind: "Tauri" | "Electron" | undefined, platform: NodeJS.Platform = process.platform) =>
  kind === "Tauri" && platform === "win32";

interface OpenOptions {
  root: string;
  /** The dev server the window's page comes from, which is already up. */
  url: string;
  /** Hears what the build and the app print. */
  hear?: Hear;
  buildMs?: number;
  windowMs?: number;
}

/**
 * Builds a Tauri project's app as it is now and opens its window, to be seen and used through WebView2's DevTools
 * port. It runs under an identifier of its own, so an installed copy that's open, its settings and its data are
 * left alone, and starts each time as if it had never run.
 */
export async function openTauriWindow({ root, url, hear, buildMs = BUILD_MS, windowMs = WINDOW_MS }: OpenOptions): Promise<Page> {
  const port = await freePort();
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "shoji-window-"));
  const identifier = `app.shoji.look.p${createHash("sha256").update(root).digest("hex").slice(0, 12)}`;
  const forget = () => {
    for (const data of [process.env.APPDATA, process.env.LOCALAPPDATA])
      if (data) fs.rmSync(path.join(data, identifier), { recursive: true, force: true, maxRetries: 5 });
  };
  const config = path.join(temp, "tauri.json");
  // The preview's own server is up, so Tauri starts none. Null takes a setting out.
  fs.writeFileSync(config, JSON.stringify({ identifier, build: { beforeDevCommand: null, devUrl: url } }));
  forget();
  const asItWas = keep(path.join(root, "src-tauri"));
  const child = spawn(`${tauriCommand(root)} --no-watch --config "${config}"`, {
    cwd: root,
    shell: true,
    windowsHide: true,
    detached: process.platform !== "win32",
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...commandEnv(),
      CI: "true",
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
      WEBVIEW2_USER_DATA_FOLDER: path.join(temp, "webview"),
    },
  });
  let said = "";
  let ended: number | null | undefined;
  let running = 0;
  const listen = (chunk: Buffer) => {
    const text = String(chunk);
    hear?.(text);
    said = (said + text).slice(-20_000);
    // Cargo says so once the build is over and the app starts. Tauri has it print in colour.
    if (!running && /^\s*Running `/m.test(plain(said))) running = Date.now();
  };
  child.stdout!.on("data", listen);
  child.stderr!.on("data", listen);
  child.on("error", () => (ended = -1));
  child.on("exit", (code) => (ended = code));
  const close = async () => {
    stopTree(child);
    asItWas();
    // WebView2 lets go of its folder a moment after its window is gone.
    await new Promise((resolve) => setTimeout(resolve, 500));
    try {
      fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
      forget();
    } catch {
      // What's left is in the system's own temporary folder, or under an identifier no app of the person's has.
    }
  };
  try {
    const late = Date.now() + buildMs;
    for (;;) {
      const address = await pageAt(port, new URL(url).origin);
      if (address) {
        const devtools = await DevTools.connect(address);
        const page = await Page.on(devtools, undefined, async () => {
          devtools.close();
          await close();
        });
        await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
        return page;
      }
      if (ended !== undefined) throw new Error(running ? "The app closed as soon as it opened." : `The app didn't build:\n${tail(said)}`);
      if (running && Date.now() - running > windowMs) throw new Error(`The app started, but Shoji couldn't connect to its window.${process.platform === "win32" ? " If Shoji is running as administrator, open it as usual instead: Windows shuts that connection for administrators." : ""}`);
      if (Date.now() > late) throw new Error(`The app hadn't finished building after ${Math.round(buildMs / 60_000)} minutes.`);
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  } catch (error) {
    await close();
    throw error;
  }
}

/** Tauri's tool rewrites a project's Cargo files as it starts, and its build writes schemas. Neither is part of the
 *  thread's change, so this returns a way to put them back. */
function keep(dir: string): () => void {
  const files = ["Cargo.toml", "Cargo.lock"].map((name) => {
    const file = path.join(dir, name);
    return { file, held: fs.existsSync(file) ? fs.readFileSync(file) : undefined };
  });
  const schemas = path.join(dir, "gen");
  const hadSchemas = fs.existsSync(schemas);
  return () => {
    for (const { file, held } of files) {
      if (!held) fs.rmSync(file, { force: true });
      else if (!fs.existsSync(file) || !fs.readFileSync(file).equals(held)) fs.writeFileSync(file, held);
    }
    if (!hadSchemas) fs.rmSync(schemas, { recursive: true, force: true });
  };
}

/** The app's page behind a DevTools port, once it's there. */
async function pageAt(port: number, origin: string): Promise<string | undefined> {
  try {
    const answer = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2000) });
    const pages = (await answer.json()) as { type: string; url: string; webSocketDebuggerUrl: string }[];
    return pages.find((p) => p.type === "page" && p.url.startsWith(origin))?.webSocketDebuggerUrl;
  } catch {
    return undefined;
  }
}

const tail = (said: string) => plain(said).trim().split(/\r?\n/).slice(-12).join("\n");
