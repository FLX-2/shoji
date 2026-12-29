// Walks the installed app through a real first task on Windows or a Mac: installs it from the file people download,
// sets it up, runs the practice project's task, answers its question, accepts, and looks in git for the commit.
//
//   node scripts/installed/check.mjs fresh  --new <installer>
//   node scripts/installed/check.mjs update --old <installer> --new <installer>
//
// `update` starts on a published version, lets the app update itself to the latest one, does the task there, then
// installs --new over it as the updater does, and checks that the thread and the setup are still there.
// The model is scripts/installed/model.mjs. It's meant for a machine that is thrown away afterwards.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const [kind] = process.argv.slice(2);
const option = (name) => process.argv[process.argv.indexOf(`--${name}`) + 1];
const windows = process.platform === "win32";
const out = "installed-check";
mkdirSync(out, { recursive: true });

const run = (command, args, options = {}) => execFileSync(command, args, { encoding: "utf8", timeout: 180_000, ...options }).trim();
const powershell = (script) => run("powershell", ["-NoProfile", "-Command", script]);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const started = Date.now();
const say = (text) => console.log(`${((Date.now() - started) / 1000).toFixed(0).padStart(4)}s  ${text}`);

/** Windows: the window is a browser's, so it's driven through its debugging port. */
function onWindows() {
  const folder = join(process.env.LOCALAPPDATA, "Shoji");
  const exe = () => join(folder, readdirSync(folder).find((f) => /^shoji\.exe$/i.test(f)) ?? "shoji.exe");
  let browser = null;
  let chromium;
  const page = async () => {
    chromium ??= (await import("playwright-core")).chromium;
    if (!browser?.isConnected()) browser = await chromium.connectOverCDP("http://127.0.0.1:9333", { timeout: 5000 });
    const found = browser.contexts()[0]?.pages()[0];
    if (!found) throw new Error("no window yet");
    return found;
  };
  return {
    data: join(process.env.APPDATA, "app.shoji.desktop"),
    prepare: () =>
      // Actions runs as an administrator, where WebView2 takes this setting from a machine policy alone.
      powershell(
        "$k='HKLM:\\Software\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments'; New-Item -Force $k | Out-Null; Set-ItemProperty $k 'shoji.exe' '--remote-debugging-port=9333'",
      ),
    install: (file, over) => run(file, over ? ["/S", "/UPDATE"] : ["/S"]),
    version: () => powershell(`(Get-Item '${exe()}').VersionInfo.ProductVersion`),
    open: () => void spawn(exe(), { detached: true, stdio: "ignore" }).unref(),
    close: async () => {
      powershell("Get-Process shoji -ErrorAction SilentlyContinue | ForEach-Object { $_.CloseMainWindow() | Out-Null }");
      await browser?.close().catch(() => {});
      browser = null;
    },
    text: async () => (await page()).evaluate(() => document.body.innerText),
    press: async (name) => {
      const view = await page();
      const exact = view.getByRole("button", { name, exact: true });
      await ((await exact.count()) ? exact : view.getByRole("button", { name })).first().click({ timeout: 5000 });
    },
    shot: async (file) => (await page()).screenshot({ path: file }),
    /** Picks the nth choice in the menu that's open, and says its name. */
    pick: async (n) => {
      const choice = (await page()).getByRole("menuitemradio").nth(n);
      const name = await choice.innerText({ timeout: 5000 });
      await choice.click({ timeout: 5000 });
      return name.split("\n")[0];
    },
  };
}

/** A Mac: the window is WebKit's, so it's read and pressed as VoiceOver would. */
function onMac() {
  const app = "/Applications/Shoji.app";
  const ax = join(process.cwd(), out, "ax");
  // Read while it opens, the window can stay blank, in 0.7.2 as much as now, so until it has drawn it's only looked at.
  const settled = async () => {
    const [file, end] = [join(out, "opening.png"), Date.now() + 60_000];
    for (let drawn = false; !drawn && Date.now() < end; ) {
      await wait(1500);
      run("screencapture", ["-x", file]);
      drawn = spawnSync(ax, ["Shoji", "drawn", file]).status === 0;
    }
    rmSync(file, { force: true });
    await wait(1500);
  };
  return {
    data: join(homedir(), "Library/Application Support/app.shoji.desktop"),
    prepare: () => run("swiftc", ["-O", join(here, "ax.swift"), "-o", ax]),
    install: (file) => {
      const volume = run("hdiutil", ["attach", "-nobrowse", "-readonly", file]).split("\t").at(-1).trim();
      run("ditto", [join(volume, "Shoji.app"), app]);
      run("hdiutil", ["detach", volume]);
    },
    version: () => run("defaults", ["read", `${app}/Contents/Info.plist`, "CFBundleShortVersionString"]),
    open: async () => {
      run("open", [app]);
      await settled();
    },
    settled,
    close: async () => void run("osascript", ["-e", 'tell application "Shoji" to quit']),
    text: async () => run(ax, ["Shoji", "text"]),
    press: async (name) => run(ax, ["Shoji", "press", name]),
    shot: async (file) => run("screencapture", ["-x", file]),
    /** The words can be read from a window that shows nothing, so the picture is looked at too. */
    drawn: (file) => run(ax, ["Shoji", "drawn", file]),
  };
}

const app = windows ? onWindows() : onMac();
let pictures = 0;
async function picture(name) {
  const file = join(out, `${String(++pictures).padStart(2, "0")}-${name}.png`);
  const taken = await app.shot(file).then(() => true, (e) => say(`no picture: ${e.message.split("\n")[0]}`));
  if (!taken || name === "failed" || !app.drawn) return;
  try {
    app.drawn(file);
  } catch (e) {
    throw new Error(`The window shows nothing at "${name}": ${e.stdout ?? e.message}`);
  }
}

/** Waits until something is on the screen, and says what was there instead if it never comes. */
async function until(wanted, seconds = 60) {
  const end = Date.now() + seconds * 1000;
  let seen = "";
  while (Date.now() < end) {
    seen = await app.text().catch((e) => `(${e.message.split("\n")[0]} ${e.stdout ?? ""})`);
    if (seen.includes(wanted)) return seen;
    await wait(700);
  }
  throw new Error(`"${wanted}" never came. On the screen: ${seen.slice(0, 1500)}`);
}

/** Presses a button once it's there. */
async function press(name, seconds = 30) {
  const end = Date.now() + seconds * 1000;
  for (;;) {
    try {
      await app.press(name);
      return say(`pressed ${name}`);
    } catch (error) {
      if (Date.now() > end) throw new Error(`Couldn't press "${name}": ${error.message.split("\n")[0]} ${error.stdout ?? ""}\n${await app.text().catch(() => "")}`);
      await wait(700);
    }
  }
}

async function setUp() {
  await until("Connect your models");
  await until("haiku-5.5-recorded");
  await picture("setup");
  await press("Use a practice project");
  await press("Start using Shoji");
  await until("Make the failing tests");
  await picture("home");
}

/** A preset is picked and put back, and stack.lock stays as it was. On Windows only: a Mac's menus aren't read here. */
async function stackMenu() {
  if (!app.pick) return;
  const saved = () => readFileSync(join(app.data, "stack.lock"), "utf8");
  const before = saved();
  await press("Stack: Your stack");
  await until("Presets");
  await picture("stack-menu");
  const preset = await app.pick(1);
  await press(`Stack: ${preset}`);
  await until("Presets");
  await picture("preset-picked");
  await app.pick(0);
  await press("Stack: Your stack");
  await app.pick(0);
  await wait(1000);
  if (saved() !== before) throw new Error(`Picking ${preset} changed stack.lock.`);
  say(`picked ${preset} and went back, and stack.lock is unchanged`);
}

async function task() {
  await press("Make the failing tests in test/basket.test.js pass.");
  await press("Start now");
  await until("Build it", 120);
  await picture("plan");
  await press("Build it");
  await until("wants to run", 120);
  await picture("asks");
  await press("Allow");
  await until("Accept and commit", 180);
  await wait(1000);
  await picture("ready");
}

const practice = join(app.data, "practice");
const git = (...args) => run("git", args, { cwd: practice });

async function accept() {
  const before = git("rev-list", "--all", "--count");
  await press("Accept and commit");
  const end = Date.now() + 30_000;
  while (git("rev-list", "--all", "--count") === before && Date.now() < end) await wait(500);
  const [subject, files] = [git("log", "--all", "-1", "--format=%h %s"), git("log", "--all", "-1", "--name-only", "--format=")];
  if (git("rev-list", "--all", "--count") === before || !files.includes("src/basket.js")) throw new Error(`No commit was made: ${subject} ${files}`);
  await wait(1000);
  await picture("committed");
  say(`git has ${subject}, changing ${files}`);
}

/** What's new shows on the first open of a new minor release, and never for a point release. */
async function news(from, to) {
  const minor = (version) => version.split(".").slice(0, 2).join(".");
  if (minor(from) === minor(to)) return;
  await until(`Shoji ${minor(to)} `);
  await picture("whats-new");
}

const steps = {
  async fresh() {
    app.install(option("new"));
    say(`installed ${app.version()}`);
    await app.open();
    await setUp();
    await stackMenu();
    await task();
    await accept();
  },
  async update() {
    app.install(option("old"));
    const old = app.version();
    say(`installed ${old}`);
    await app.open();
    await setUp();
    // The app's own update, from the published release, with its real signature.
    await until("is ready.", 60);
    await picture("update-offered");
    await press("Restart to update");
    const end = Date.now() + 180_000;
    while (app.version() === old && Date.now() < end) await wait(2000);
    if (app.version() === old) throw new Error(`Still ${old} after "Restart to update".`);
    say(`the app updated itself to ${app.version()}`);
    // It closes and opens itself again now.
    await wait(6000);
    await app.settled?.();
    await until("Make the failing tests", 90);
    await news(old, app.version());
    await picture("after-own-update");
    await task();
    // The next version, put in place as the updater puts it.
    await app.close();
    await wait(3000);
    const own = app.version();
    app.install(option("new"), true);
    say(`installed ${app.version()} over it`);
    await app.open();
    await news(own, app.version());
    // It opens on the thread that was left waiting, so there's nothing to look for.
    await until("Accept and commit");
    await accept();
  },
};

const model = spawn(process.execPath, [join(here, "model.mjs")], { stdio: "inherit" });
let failed = null;
try {
  app.prepare();
  await steps[kind]();
  say("passed");
} catch (error) {
  failed = error;
  await picture("failed");
  writeFileSync(join(out, "failed.txt"), String(error.message));
  console.log(`::error::${String(error.message).slice(0, 600).replaceAll("\n", "%0A")}`);
}
model.kill();
if (existsSync(practice)) console.log(git("log", "--all", "--oneline"));
process.exit(failed ? 1 : 0);
