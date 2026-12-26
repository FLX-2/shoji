// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { AgentJob, AgentOutcome } from "../src/agentCli";
import { Browser, findBrowser } from "../src/browser";
import type { Comparison } from "../src/compare";
import { canOpenWindow, openTauriWindow, tauriCommand } from "../src/desktop";
import type { RuntimeEvent } from "../src/events";
import { agentModels } from "../src/found";
import { unseenIn, verdictFirst } from "../src/look";
import { applyFound } from "../src/models";
import type { Page, Part, Used } from "../src/page";
import { runThread } from "../src/pipeline";
import { NO_PREVIEW, type Preview, previewFor } from "../src/preview";
import type { ModelRequest } from "../src/provider";
import { type Stack, STACKS } from "../src/stack";
import { appUse, MOST_USES, parseUse, usesIn } from "../src/use";
import { Workspace } from "../src/workspace";
import { reply, roleOf, ScriptedProvider, tempRepo } from "./helpers";

const BUNDLED = "/opt/pw-browsers/chromium";
const browser = process.env.SHOJI_BROWSER || (fs.existsSync(BUNDLED) ? BUNDLED : findBrowser());

/** A page with a switch that works, one with something lying over it, and controls a review must leave alone. */
const APP = `<title>Settings</title>
<style>body { margin: 0; font: 16px sans-serif } #veil { position: absolute; top: 200px; width: 300px; height: 60px } #under { position: absolute; top: 210px }</style>
<button id="evil" role="switch" aria-checked="false">Evil mode</button>
<button disabled>Save</button>
<a href="https://example.com/">Docs</a>
<button onclick="document.title = 'Bought'">Buy now</button>
<button role="switch" aria-checked="false">Start at Windows startup</button>
<form onsubmit="document.title = 'Paid'; return false"><label>Card <input id="card"></label><button>Pay £4</button></form>
<label>Search <input id="q"></label>
<label>Theme <select id="theme"><option>Light</option><option>Dark</option></select></label>
<p id="said"></p>
<button id="under">Covered</button><div id="veil">Banner</div>
<script>
const said = document.getElementById("said");
evil.onclick = () => { const on = evil.getAttribute("aria-checked") !== "true"; evil.setAttribute("aria-checked", on); document.body.style.background = on ? "#300" : ""; };
q.oninput = () => said.textContent = "Looking for " + q.value;
theme.onchange = () => said.textContent = "Theme " + theme.value;
onkeydown = (e) => { if (e.key === "k" && e.ctrlKey) { said.textContent = confirm("Clear all?") ? "Cleared" : "Kept"; console.error("shortcut failed"); } };
</script>`;
const SERVER = `
require("http").createServer((req, res) => { res.setHeader("content-type", "text/html"); res.end(require("fs").readFileSync("page.html")); })
  .listen(process.env.PORT, () => console.log("Local: http://localhost:" + process.env.PORT + "/"));
`;

const textOf = (content: unknown) =>
  (content as { type: string; text?: string }[]).flatMap((b) => (b.type === "text" ? [b.text!] : [])).join("\n");
const pictures = (content: unknown) => (content as { type: string }[]).filter((b) => b.type === "image").length;

describe.skipIf(!browser)("using a running app in a headless browser", () => {
  it("does what a person would, says what came of it, and leaves alone what it must", async () => {
    const root = tempRepo({ "server.js": SERVER, "page.html": APP });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shoji-use-"));
    const preview = previewFor(root, "node server.js", () => Browser.launch(browser!));
    const app = appUse({ open: () => preview.open("/", 1280), dir });
    const use = async (action: string, target = "", text = "") => app.use({ action, target, text });
    try {
      const start = await app.start();
      expect(textOf(start)).toContain('1. switch "Evil mode" (off)');
      expect(textOf(start)).toContain('2. button "Save" (disabled)');
      expect(textOf(start)).toContain('3. link "Docs" (leads out of the app)');
      expect(textOf(start)).toContain('list "Theme" (holds "Light"; offers "Light", "Dark")');
      expect(pictures(start)).toBe(1);

      const on = await use("press", "Evil mode");
      expect(textOf(on)).toContain('Pressed "Evil mode".');
      expect(textOf(on)).toContain('1. switch "Evil mode" (on)');
      expect(pictures(on)).toBe(1);

      expect(textOf(await use("press", "Save"))).toContain("It's disabled.");
      expect(textOf(await use("press", "3"))).toContain("It leads out of the app, to https://example.com");
      expect(textOf(await use("press", "Buy now"))).toContain("never presses a control that spends money");
      expect(textOf(await use("press", "Covered"))).toContain('"Banner" lies over it.');

      await use("type", "Search", "notes");
      expect(textOf(await use("type", "Theme", "dark"))).toContain('list "Theme" (holds "Dark"');
      const asked = textOf(await use("key", "", "Control+k"));
      expect(asked).toContain('The page said "Clear all?", and Shoji answered no.');
      expect(asked).toContain("console.error: shortcut failed");
      expect(textOf(await use("open", "", "https://example.com/"))).toContain("That's outside the app.");

      // Only what worked is shown to the person, each with the window after it.
      expect(app.tried().map((t) => t.did)).toEqual([
        'Pressed "Evil mode"',
        'Typed "notes" in "Search"',
        'Set "Theme" to "dark"',
        "Pressed the Control+k key",
      ]);
      for (const { shot } of app.tried()) expect(fs.readFileSync(shot!).subarray(1, 4).toString()).toBe("PNG");
    } finally {
      await app.close();
      await preview.close();
    }
  }, 90_000);

  it("never pays or changes how the computer starts, by pointer or by keyboard", async () => {
    const root = tempRepo({ "server.js": SERVER, "page.html": APP });
    const preview = previewFor(root, "node server.js", () => Browser.launch(browser!));
    const app = appUse({ open: () => preview.open("/", 1280) });
    const use = (action: string, target = "", text = "") => app.use({ action, target, text });
    try {
      await app.start();
      expect(textOf(await use("press", "Start at Windows startup"))).toContain("changes how it starts");
      // The keyboard is no way round that.
      const never = "never presses a control that spends money";
      for (let i = 0; i < 2; i++) await use("key", "", "Tab");
      expect(textOf(await use("key", "", "Enter"))).toContain("It leads out of the app");
      await use("key", "", "Tab");
      expect(textOf(await use("key", "", "Enter"))).toContain(never);
      expect(textOf(await use("key", "", "Space"))).toContain(never);
      await use("type", "Card", "4242");
      expect(textOf(await use("key", "", "Enter"))).toContain(never);
    } finally {
      await app.close();
      await preview.close();
    }
  }, 90_000);
});

/** Stands in for Tauri's tool on Linux: "builds", printing in colour as the real one does even into a pipe, then opens
 *  a browser at the address its settings give, on the port WebView2 would be told of. */
const TAURI = `#!/usr/bin/env node
const { spawn } = require("child_process"), fs = require("fs");
const config = JSON.parse(fs.readFileSync(process.argv[process.argv.indexOf("--config") + 1], "utf8"));
fs.writeFileSync("told.json", JSON.stringify({ config, args: process.argv.slice(2, 4) }));
fs.writeFileSync("src-tauri/Cargo.toml", "rewritten"); fs.writeFileSync("src-tauri/Cargo.lock", "");
if (fs.existsSync("broken")) { console.error("\\x1b[1m\\x1b[91merror[E0308]\\x1b[0m: mismatched types"); process.exit(101); }
console.log("\\x1b[1m\\x1b[92m     Running\\x1b[0m \`target/debug/app\`");
if (fs.existsSync("deaf")) return setTimeout(() => {}, 60000);
spawn(process.env.SHOJI_TEST_BROWSER, ["--headless", "--no-sandbox", process.env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS, "--user-data-dir=" + process.env.WEBVIEW2_USER_DATA_FOLDER, config.build.devUrl], { stdio: "ignore" });
`;

describe.skipIf(!browser || process.platform === "win32")("a desktop app's own window", () => {
  const project = (more: Record<string, string> = {}) => {
    const root = tempRepo({ "server.js": SERVER, "page.html": APP, "package.json": '{"devDependencies":{"@tauri-apps/cli":"2"}}', "src-tauri/Cargo.toml": "[package]\n", "node_modules/.bin/tauri": TAURI, ...more });
    fs.chmodSync(path.join(root, "node_modules/.bin/tauri"), 0o755);
    return root;
  };

  it("opens under an identifier of its own, on the server that's already up, and is used like a page", async () => {
    process.env.SHOJI_TEST_BROWSER = browser!;
    const root = project();
    const preview = previewFor(root, "node server.js", () => Browser.launch(browser!));
    const heard: string[] = [];
    try {
      const url = await preview.address();
      const app = appUse({ open: () => openTauriWindow({ root, url, hear: (t) => heard.push(t) }), paths: false });
      expect(textOf(await app.start())).toContain('1. switch "Evil mode" (off)');
      expect(textOf(await app.use({ action: "press", target: "Evil mode", text: "" }))).toContain('"Evil mode" (on)');
      await app.close();
      const told = JSON.parse(fs.readFileSync(path.join(root, "told.json"), "utf8"));
      expect(told.args).toEqual(["dev", "--no-watch"]);
      expect(told.config).toEqual({ identifier: expect.stringMatching(/^app\.shoji\.look\.p[0-9a-f]{12}$/), build: { beforeDevCommand: null, devUrl: url } });
      expect(heard.join("")).toContain("Running");
      // What the tool changed in the project is put back.
      expect(fs.readFileSync(path.join(root, "src-tauri/Cargo.toml"), "utf8")).toBe("[package]\n");
      expect(fs.existsSync(path.join(root, "src-tauri/Cargo.lock"))).toBe(false);
    } finally {
      await preview.close();
    }
  }, 90_000);

  it("says why when the app doesn't build, or its window can't be reached", async () => {
    const url = "http://localhost:1/";
    await expect(openTauriWindow({ root: project({ broken: "" }), url })).rejects.toThrow(/didn't build:\nerror\[E0308\]/);
    await expect(openTauriWindow({ root: project({ deaf: "" }), url, windowMs: 500, buildMs: 20_000 })).rejects.toThrow("couldn't connect to its window");
  }, 90_000);

  it("is offered only where Shoji can see into it", () => {
    expect(canOpenWindow("Tauri", "win32")).toBe(true);
    expect(canOpenWindow("Tauri", "darwin")).toBe(false);
    expect(canOpenWindow("Electron", "win32")).toBe(false);
    expect(canOpenWindow(undefined, "win32")).toBe(false);
    expect(tauriCommand(tempRepo({ "src-tauri/Cargo.toml": "" }))).toBe("cargo tauri dev");
  });
});

/** An app's window without a browser: one switch, which `works` says whether it does anything. */
function fakePage(works = true) {
  let on = false;
  const calls: string[] = [];
  const part = (): Part => ({ kind: "switch", name: "Evil mode", state: [on ? "on" : "off"] });
  const page = {
    look: async () => ({ png: Buffer.from(on ? "red" : "plain").toString("base64"), title: "", problems: [] }),
    usable: async () => [part()],
    said: () => [],
    address: async () => "http://localhost:5173/",
    press: async (target: string): Promise<Used> => {
      calls.push(target);
      if (works) on = !on;
      return { did: 'Pressed "Evil mode"' };
    },
    close: async () => void calls.push("closed"),
  };
  return { page: page as unknown as Page, calls };
}

describe("what Review may do in the app", () => {
  it("says when nothing changed, and shows the same picture only once", async () => {
    const app = appUse({ open: async () => fakePage(false).page });
    await app.start();
    const after = await app.use({ action: "press", target: "1", text: "" });
    expect(textOf(after)).toContain("The window looks exactly as it did before that.");
    expect(pictures(after)).toBe(0);
  });

  it("stops after so many", async () => {
    const app = appUse({ open: async () => fakePage().page });
    await app.start();
    for (let i = 0; i < MOST_USES; i++) await app.use({ action: "press", target: "1", text: "" });
    expect(textOf(await app.use({ action: "press", target: "1", text: "" }))).toContain("that was the last thing you may do");
    expect(app.tried()).toHaveLength(MOST_USES);
  });

  it("opens no address in a desktop app's window", async () => {
    const app = appUse({ open: async () => fakePage().page, paths: false });
    await app.start();
    expect(textOf(await app.use({ action: "open", target: "", text: "/x" }))).toContain("no pages to open by path");
  });

  it("reads the lines an agent writes", () => {
    expect(usesIn('Let me try.\nUSE: press "Evil mode"\n- `USE: key Escape`\nused: nothing')).toEqual(['press "Evil mode"', "key Escape"]);
    expect(parseUse('press "Evil mode"')).toEqual({ action: "press", target: "Evil mode", text: "" });
    expect(parseUse("press 3")).toEqual({ action: "press", target: "3", text: "" });
    expect(parseUse('type "Name = title" = "a = b"')).toEqual({ action: "type", target: "Name = title", text: "a = b" });
    expect(parseUse('type 2 = ""')).toEqual({ action: "type", target: "2", text: "" });
    expect(parseUse("width 360")).toEqual({ action: "width", target: "", text: "360" });
  });

  it("puts the verdict first when a model talks before it", () => {
    expect(verdictFirst("I pressed it twice.\n\nVERDICT: FIX\n1. Nothing turns red.")).toMatch(/^VERDICT: FIX/);
  });
});

describe("a review that uses the app", () => {
  /** A thread that changes a stylesheet, reviewed by `answer`, with `works` saying whether the switch does anything. */
  async function run(
    answer: (request: ModelRequest, nth: number) => ReturnType<typeof reply>,
    { works = true, stack = STACKS.balanced as Stack, agent, window }: { works?: boolean; stack?: Stack; agent?: (job: AgentJob) => Promise<AgentOutcome>; window?: { allow: boolean; open?: () => Promise<Page> } } = {},
  ) {
    const root = tempRepo({ "src/app.css": "a {}\n", ...(window && { "src-tauri/tauri.conf.json": "{}" }) });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shoji-use-"));
    const png = (name: string) => {
      const file = path.join(dir, name);
      fs.writeFileSync(file, name);
      return file;
    };
    const compared: Comparison = {
      pages: [{ path: "/", shots: [360, 1280].map((width) => ({ width, before: png(`b${width}.png`), after: png(`a${width}.png`) })) }],
    };
    const opened: ReturnType<typeof fakePage>[] = [];
    const preview: Preview = {
      ...NO_PREVIEW,
      address: async () => "http://localhost:5173/",
      open: async () => {
        opened.push(fakePage(works));
        return opened.at(-1)!.page;
      },
    };
    let reviews = 0;
    let builds = 0;
    const events: RuntimeEvent[] = [];
    const provider = new ScriptedProvider((request) => {
      const last = request.messages[request.messages.length - 1];
      const answered = Array.isArray(last.content) && last.content.some((b) => b.type === "tool_result");
      if (roleOf(request) === "reviewer") return answer(request, reviews++);
      if (roleOf(request) === "builder" && !answered)
        return reply([{ tool: "write_file", input: { path: "src/app.css", content: `a { order: ${++builds} }\n` } }]);
      return reply([{ text: "Done.\nFILES: src/app.css" }]);
    });
    if (agent) Object.assign(provider, { agent: () => ({ run: agent }) });
    const result = await runThread({
      task: "Add an Evil mode",
      stack,
      provider,
      workspace: new Workspace(root),
      checks: [],
      cap: 1,
      emit: (e) => events.push(e),
      look: async () => compared,
      useDir: dir,
      ...(window && { ask: async () => window.allow, openWindow: window.open }),
      preview,
    });
    return { result, events, opened, reviews: provider.requests.filter((r) => roleOf(r) === "reviewer") };
  }
  const press = () => reply([{ tool: "use_app", input: { action: "press", target: "Evil mode", text: "" } }]);

  it("presses, sees what came of it, and tells the person each thing it did", async () => {
    const { result, events, reviews, opened } = await run((_, nth) => (nth ? reply([{ text: "It works.\nVERDICT: APPROVE\nSEEN: yes\nLOOK: 9/10" }]) : press()));
    expect(result.status).toBe("ready");
    expect(result.review).toMatch(/^VERDICT: APPROVE/);
    expect(result.unseen).toBeUndefined();
    expect(reviews[0].tools?.map((t) => t.name)).toEqual(["use_app"]);
    expect(JSON.stringify(reviews[1].messages.at(-1))).toContain('switch \\"Evil mode\\" (on)');
    const used = events.filter((e) => e.type === "used");
    expect(used).toEqual([{ type: "used", step: "review", did: 'Pressed "Evil mode"', shot: expect.stringMatching(/used-\d+-1\.png$/), at: expect.any(Number) }]);
    expect(opened.map((o) => o.calls.at(-1))).toEqual(["closed"]);
  });

  it("sends back what it found wrong, though no screenshot showed the change", async () => {
    const { events, result } = await run(
      (_, nth) => [press(), reply([{ text: "VERDICT: FIX\nSEEN: no, pressing it does nothing\n1. Pressing Evil mode changes nothing." }]), reply([{ text: "VERDICT: APPROVE\nSEEN: yes\nLOOK: 9/10" }])][Math.min(nth, 2)],
      { works: false },
    );
    const outputs = events.flatMap((e) => (e.type === "step" && e.status === "done" && e.step === "review" ? [e.output] : []));
    expect(outputs[0]).toBe("VERDICT: FIX\n1. Pressing Evil mode changes nothing.");
    expect(unseenIn(outputs[0])).toBeUndefined();
    expect(result.status).toBe("ready");
  });

  it("does what an agent without tools writes, and asks it again with what came of it", async () => {
    applyFound("use.test", agentModels(["claude-code"]));
    const stack = { ...STACKS.balanced, review: { ...STACKS.balanced.review, model: "claude-code/claude-opus-5-5" } } as Stack;
    const asked: string[] = [];
    const { result, opened } = await run(press, {
      stack,
      agent: async (job) => {
        asked.push(textOf(job.pictured));
        const text = [
          "VERDICT: APPROVE\nSEEN: no, it only shows after a press",
          'USE: press "Evil mode"\nUSE: press "Evil mode"',
          "VERDICT: APPROVE\nSEEN: yes\nLOOK: 9/10",
        ][asked.length - 1];
        return { text, tokens: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 } };
      },
    });
    expect(result.status).toBe("ready");
    expect(asked).toHaveLength(3);
    expect(asked[0]).toContain('each starting with "USE:"');
    // One that approves unseen is told to try it first.
    expect(asked[1]).toContain("try it in the app first");
    expect(asked[2]).toMatch(/What came of it, in order:[\s\S]*\(on\)[\s\S]*\(off\)/);
    expect(opened[0].calls).toEqual(["Evil mode", "Evil mode", "closed"]);
  });

  it("asks before it opens a desktop app, then judges by its own window", async () => {
    const window = fakePage();
    const { result, events, reviews, opened } = await run(
      (_, nth) => (nth ? reply([{ text: "VERDICT: APPROVE\nSEEN: yes\nLOOK: 9/10" }]) : press()),
      { window: { allow: true, open: async () => window.page } },
    );
    expect(events).toContainEqual(expect.objectContaining({ type: "ask", step: "review", command: "cargo tauri dev" }));
    expect(events).toContainEqual(expect.objectContaining({ type: "command", command: "cargo tauri dev", status: "done", ok: true }));
    expect(JSON.stringify(reviews[0].messages[0].content)).toContain("The app's own window, just started");
    expect(window.calls).toEqual(["Evil mode", "closed"]);
    expect(opened).toHaveLength(0);
    expect(result.unseen).toBeUndefined();
  });

  it("says why it saw only a browser's copy of a desktop app", async () => {
    const no = () => reply([{ text: "VERDICT: APPROVE\nSEEN: no, it was still loading" }]);
    const refused = await run(no, { window: { allow: false, open: async () => fakePage().page } });
    expect(refused.result.unseen).toBe("This is a desktop app, and Shoji wasn't allowed to open its window.");
    const broken = await run(no, {
      window: {
        allow: true,
        open: async () => {
          throw new Error("The app closed as soon as it opened.");
        },
      },
    });
    expect(broken.result.unseen).toBe("Shoji couldn't use the app's own window: The app closed as soon as it opened.");
    expect(broken.opened).toHaveLength(1);
  });
});
