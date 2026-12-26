import { type ChildProcess, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DevTools } from "./devtools";
import { type Look, Page } from "./page";

export type { Look } from "./page";

/** How long a browser may take to start. */
const START_MS = 20_000;

/** Where Chrome, Edge, Chromium and Brave install themselves on each system. */
function candidates(): string[] {
  if (process.platform === "darwin") {
    return [
      "Google Chrome.app/Contents/MacOS/Google Chrome",
      "Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "Chromium.app/Contents/MacOS/Chromium",
      "Brave Browser.app/Contents/MacOS/Brave Browser",
    ].flatMap((app) => ["/Applications", path.join(os.homedir(), "Applications")].map((dir) => path.join(dir, app)));
  }
  if (process.platform === "win32") {
    const roots = [process.env["PROGRAMFILES(X86)"], process.env.PROGRAMFILES, process.env.LOCALAPPDATA].filter(
      (r): r is string => !!r,
    );
    return [
      "Microsoft\\Edge\\Application\\msedge.exe",
      "Google\\Chrome\\Application\\chrome.exe",
      "BraveSoftware\\Brave-Browser\\Application\\brave.exe",
    ].flatMap((exe) => roots.map((root) => path.join(root, exe)));
  }
  const names = [
    "google-chrome",
    "google-chrome-stable",
    "chromium",
    "chromium-browser",
    "microsoft-edge",
    "brave-browser",
  ];
  const dirs = (process.env.PATH ?? "").split(path.delimiter).filter(Boolean);
  return names.flatMap((name) => dirs.map((dir) => path.join(dir, name)));
}

/** A Chromium browser on this computer, or the one SHOJI_BROWSER names, or null when there's none. */
export function findBrowser(): string | null {
  const named = process.env.SHOJI_BROWSER;
  if (named) return fs.existsSync(named) ? named : null;
  return candidates().find((file) => fs.existsSync(file)) ?? null;
}

/** A headless browser, driven through the DevTools protocol, with a profile of its own that's deleted after. */
export class Browser {
  private constructor(
    private child: ChildProcess,
    private devtools: DevTools,
    private profile: string,
  ) {}

  static async launch(executable: string): Promise<Browser> {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), "shoji-browser-"));
    const args = [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--disable-gpu",
      "--hide-scrollbars",
      "--mute-audio",
      // Chrome's sandbox refuses to start as root, as in a container.
      ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []),
      "about:blank",
    ];
    const child = spawn(executable, args, { stdio: ["ignore", "ignore", "pipe"] });
    try {
      const address = await new Promise<string>((resolve, reject) => {
        let said = "";
        const timer = setTimeout(() => reject(new Error("The browser took too long to start.")), START_MS);
        child.stderr!.on("data", (chunk) => {
          said += chunk;
          const found = said.match(/DevTools listening on (ws:\/\/\S+)/);
          if (found) {
            clearTimeout(timer);
            resolve(found[1]);
          }
        });
        child.on("error", (e) => (clearTimeout(timer), reject(e)));
        child.on(
          "exit",
          () => (
            clearTimeout(timer),
            reject(new Error(`The browser closed as it started. ${said.trim().slice(-300)}`))
          ),
        );
      });
      const devtools = await DevTools.connect(address);
      child.stderr!.resume();
      return new Browser(child, devtools, profile);
    } catch (error) {
      child.kill();
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
      throw error;
    }
  }

  /** Opens a page at a width, waits for it to load and draw, and shows it. */
  async look(url: string, width: number, height = 800): Promise<Look> {
    const page = await this.open(url, width, height);
    try {
      return await page.look();
    } finally {
      await page.close();
    }
  }

  /** Opens a page to use. With `apart`, it keeps its own cookies and storage, so what's done there leaves no trace
   *  in the browser's other pages. Close it after. */
  async open(url: string, width: number, height = 800, apart = false): Promise<Page> {
    const context = apart ? (await this.devtools.send("Target.createBrowserContext")).browserContextId : undefined;
    const { targetId } = await this.devtools.send("Target.createTarget", {
      url: "about:blank",
      ...(context && { browserContextId: context }),
    });
    const { sessionId } = await this.devtools.send("Target.attachToTarget", { targetId, flatten: true });
    const page = await Page.on(this.devtools, sessionId, () =>
      context
        ? this.devtools.send("Target.disposeBrowserContext", { browserContextId: context })
        : this.devtools.send("Target.closeTarget", { targetId }),
    );
    await page.size(width, height);
    await page.go(url);
    return page;
  }

  async close() {
    this.devtools.close();
    this.child.kill();
    await new Promise((resolve) =>
      this.child.exitCode !== null || this.child.signalCode !== null ? resolve(null) : this.child.once("exit", resolve),
    );
    // The browser's helpers can still be writing to it for a moment after it exits.
    fs.rmSync(this.profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}
