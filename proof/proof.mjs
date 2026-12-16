#!/usr/bin/env node
// Proof: look at the running product the way a person meets it.
//
//   node proof/proof.mjs [shots|a11y|conditions|all] [--label <name>] [--config <file>] [--route <path>] [--base <url>]
//
// It needs the product running at config.baseUrl, or a "serve" command in the
// config so that it starts the build itself. It writes screenshots, an
// accessibility scan and a report to <out>/<label>/. See proof/README.md.
//
// Every result is one of:
//   pass         checked by the tool, nothing found
//   fail         checked by the tool, something is wrong
//   look         the tool took the picture; a person or a fresh critic must judge it
//   not covered  the tool could not check this, and says why
// "pass" never means "looks good". Only a look at the pictures says that.

import { execSync, spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(join(process.cwd(), "package.json"));
const need = (names, why) => {
  for (const name of names) {
    try {
      return require(name);
    } catch {}
  }
  console.error(`Missing ${names.join(" or ")} (${why}). Run: npm i -D ${names[0]}`);
  process.exit(2);
};

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const command = args.find((a, i) => !a.startsWith("--") && !(args[i - 1] ?? "").startsWith("--")) ?? "all";
if (!["shots", "a11y", "conditions", "all"].includes(command)) {
  console.error(`Unknown command "${command}". Use shots, a11y, conditions or all.`);
  process.exit(2);
}

const DEFAULTS = {
  baseUrl: "http://localhost:3000",
  out: "evidence/proof",
  capture: "full", // "steps" takes one viewport at a time, for pages with fixed or sticky parts
  maxSteps: 12,
  settleMs: 600,
  scale: 2,
  themes: ["light"],
  sizes: { phone: [390, 844], desktop: [1440, 900] },
  narrow: [320, 640],
  tabStops: 60,
  serve: null, // { "command": "npm start" }: start the build here, so the run knows which build it saw
  setup: null, // a module that signs in and makes sample data before the run. See proof/README.md
  routes: [{ path: "/", name: "home" }],
};

const configPath = resolve(flag("config", "proof.config.json"));
let config;
try {
  config = { ...DEFAULTS, ...JSON.parse(await readFile(configPath, "utf8")) };
} catch (error) {
  if (error.code !== "ENOENT") throw error;
  console.error(`No config at ${configPath}. Copy proof/proof.config.example.json to proof.config.json.`);
  process.exit(2);
}
// --base points the same config at another address, such as the live site.
// The build there is somebody else's to start, so "serve" is dropped.
const base = flag("base");
if (base) {
  config.baseUrl = base;
  config.serve = null;
}
const onlyRoute = flag("route");
let routes = config.routes
  .map((r) => (typeof r === "string" ? { path: r } : r))
  .map((r) => ({ ...r, name: r.name ?? (r.path === "/" ? "home" : r.path.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "")) }))
  .filter((r) => !onlyRoute || r.path === onlyRoute);
if (routes.length === 0) {
  console.error(`No route matches ${onlyRoute}.`);
  process.exit(2);
}

const label = flag("label", new Date().toISOString().slice(0, 10));
const outDir = resolve(config.out, label);
await mkdir(outDir, { recursive: true });

// Which code this is. A report that cannot say what it looked at is how a
// stale build gets proved by mistake.
let commit = null;
try {
  const sh = (cmd) => execSync(cmd, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  commit = sh("git rev-parse --short HEAD") + (sh("git status --porcelain") ? ", with uncommitted changes" : "");
} catch {}

const answers = async () => {
  try {
    await fetch(config.baseUrl, { signal: AbortSignal.timeout(2000) });
    return true;
  } catch {
    return false;
  }
};
let server = null;
let teardown = null; // set by setup, below; declared here so a stop signal can reach it
const stopServer = () => {
  if (!server) return;
  try {
    process.kill(-server.pid, "SIGTERM");
  } catch {}
  server = null;
};
if (config.serve?.command) {
  if (await answers()) {
    console.error(`Something is already answering at ${config.baseUrl}. Stop it first: this run starts the build itself ("serve" in the config), so that it knows which build it saw.`);
    process.exit(2);
  }
  server = spawn(config.serve.command, { shell: true, detached: true, stdio: "ignore" });
  const deadline = Date.now() + (config.serve.timeoutMs ?? 90000);
  while (!(await answers())) {
    if (server.exitCode !== null || Date.now() > deadline) {
      console.error(`"${config.serve.command}" did not answer at ${config.baseUrl}${server.exitCode !== null ? ` (it exited with code ${server.exitCode})` : " in time"}.`);
      stopServer();
      process.exit(2);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
}
process.on("exit", stopServer);
// Killed part-way (Ctrl-C, a timeout, a closed terminal): "exit" does not fire
// for a signal, and a build left running serves old files to the next run.
let stopping = false;
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    console.error(`Stopped by ${signal}. Removing sample data and stopping anything this run started.`);
    await Promise.race([Promise.resolve(teardown?.()).catch(() => {}), new Promise((r) => setTimeout(r, 10000))]);
    stopServer();
    process.exit(130);
  });
}

const { chromium } = need(["playwright", "@playwright/test"], "the browser");
const browser = await chromium.launch();

// Setup: only the product knows how to sign in or make sample data. The module
// default-exports an async function and may return { storageState, vars, teardown }.
let session = null;
let sessions = {}; // other signed-in people, by name, for states such as a brand-new account
if (config.setup) {
  try {
    const mod = await import(pathToFileURL(resolve(config.setup)).href);
    const made = (await mod.default({ browser, baseUrl: config.baseUrl, config })) ?? {};
    session = made.storageState ?? null;
    sessions = made.sessions ?? {};
    teardown = made.teardown ?? null;
    const fill = (path) => path.replace(/\{(\w+)\}/g, (whole, key) => made.vars?.[key] ?? whole);
    routes = routes.map((r) => ({ ...r, path: fill(r.path), states: r.states && Object.fromEntries(Object.entries(r.states).map(([k, v]) => [k, typeof v === "string" ? fill(v) : { ...v, path: fill(v.path) }])) }));
  } catch (error) {
    console.error(`Setup (${config.setup}) failed: ${error.message}`);
    await browser.close();
    stopServer();
    process.exit(2);
  }
}
// A state is a path, or { "path": ..., "session": "<name>" } to open it as one of setup's other people.
const stateOf = (v) => (typeof v === "string" ? { path: v } : v);
const allStates = routes.flatMap((r) => Object.values(r.states ?? {}).map(stateOf));
const unfilled = [...routes.map((r) => r.path), ...allStates.map((v) => v.path)].filter((p) => /\{\w+\}/.test(p));
const unsigned = routes.filter((r) => r.signedIn && !session);
const unknown = [...new Set(allStates.filter((v) => v.session && !sessions[v.session]).map((v) => v.session))];
if (unfilled.length || unsigned.length || unknown.length) {
  if (unknown.length) console.error(`These states name a session that setup did not return under "sessions": ${unknown.join(", ")}`);
  if (unfilled.length) console.error(`These paths have a {placeholder} that setup did not fill: ${unfilled.join(", ")}`);
  if (unsigned.length) console.error(`These routes are marked signedIn, and setup returned no storageState: ${unsigned.map((r) => r.name).join(", ")}`);
  await teardown?.().catch(() => {});
  await browser.close();
  stopServer();
  process.exit(2);
}

const results = []; // { route, check, result, note, files }
const record = (route, check, result, note = "", files = []) => {
  results.push({ route: route.name, check, result, note, files });
  console.log(`${result.padEnd(11)} ${route.name.padEnd(16)} ${check}${note ? ` — ${note}` : ""}`);
};
const url = (path) => new URL(path, config.baseUrl).href;

// The route being checked. Its pages open signed in when it says "signedIn".
let current = null;
const newContext = (options, as) => browser.newContext({ ...options, ...(as ? { storageState: sessions[as] } : current?.signedIn ? { storageState: session } : {}) });

async function open(path, { size, theme = config.themes[0], scale = config.scale, reducedMotion = "no-preference", before, as } = {}) {
  const context = await newContext({
    viewport: { width: size[0], height: size[1] },
    deviceScaleFactor: scale,
    colorScheme: theme,
    reducedMotion,
  }, as);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (before) await before(page, context);
  await page.goto(url(path), { waitUntil: "load" });
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(config.settleMs);
  return { page, context, errors };
}

async function shoot(page, name, size) {
  if (config.capture !== "steps") {
    const file = `${name}.jpg`;
    await page.screenshot({ path: join(outDir, file), fullPage: true, type: "jpeg", quality: 85 });
    return [file];
  }
  await page.addStyleTag({ content: "html { scroll-behavior: auto !important; }" });
  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  const step = Math.round(size[1] * 0.9);
  const files = [];
  for (let y = 0, i = 0; y < total && i < config.maxSteps; y += step, i++) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(250);
    const file = `${name}-${String(i).padStart(2, "0")}.jpg`;
    await page.screenshot({ path: join(outDir, file), type: "jpeg", quality: 85 });
    files.push(file);
  }
  return files;
}

// Elements that push the page wider than the screen. Sideways scroll is the
// most common way a layout breaks on a small screen or at large text.
const overflow = (page) =>
  page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth <= width + 1) return [];
    const describe = (el) =>
      el.tagName.toLowerCase() + (el.id ? `#${el.id}` : "") + (typeof el.className === "string" && el.className ? `.${el.className.trim().split(/\s+/).slice(0, 2).join(".")}` : "");
    const wide = [...document.body.querySelectorAll("*")].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.right > width + 1 && getComputedStyle(el).position !== "fixed";
    });
    // Report the innermost offenders, not every ancestor they stretch.
    return wide.filter((el) => !wide.some((other) => other !== el && el.contains(other))).slice(0, 5).map(describe);
  });

// Parts pinned to the screen (a dock, a sticky bar). A full-page picture draws
// them once, wherever they happened to be, which is not what a person sees.
const pinned = (page) =>
  page.evaluate(() =>
    [...document.body.querySelectorAll("*")]
      .filter((el) => {
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return (s.position === "fixed" || s.position === "sticky") && s.visibility !== "hidden" && r.width > 40 && r.height > 20;
      })
      .slice(0, 3)
      .map((el) => el.tagName.toLowerCase() + (el.id ? `#${el.id}` : "") + (typeof el.className === "string" && el.className ? `.${el.className.trim().split(/\s+/)[0]}` : "")),
  );

// Controls a person cannot fully get at: running off the side of the screen
// with nothing to scroll, or sitting under something else. Neither makes the
// page scroll sideways, so the check above misses both.
const controls = (page) =>
  page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const height = window.innerHeight;
    const name = (el) => {
      const text = (el.innerText || el.getAttribute("aria-label") || el.getAttribute("placeholder") || "").trim().replace(/\s+/g, " ").slice(0, 30);
      return el.tagName.toLowerCase() + (text ? ` "${text}"` : el.id ? `#${el.id}` : "");
    };
    // Inside something that scrolls sideways on purpose (a row of cards), being past the edge is fine.
    const inScroller = (el) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const o = getComputedStyle(p).overflowX;
        if ((o === "auto" || o === "scroll") && p.scrollWidth > p.clientWidth + 1) return true;
      }
      return false;
    };
    const cut = new Set();
    const covered = new Set();
    for (const el of document.querySelectorAll('a[href], button, input:not([type="hidden"]), select, textarea, [role="button"], [role="link"], [role="tab"]')) {
      const s = getComputedStyle(el);
      if (s.visibility === "hidden" || s.opacity === "0" || s.pointerEvents === "none" || (el.checkVisibility && !el.checkVisibility())) continue;
      // Where its words are actually drawn, which can be outside its own box.
      const range = document.createRange();
      range.selectNodeContents(el);
      const words = [...range.getClientRects()].filter((r) => r.width > 2 && r.height > 2);
      const boxes = [el.getBoundingClientRect(), ...words].filter((r) => r.width >= 8 && r.height >= 8 && r.bottom > 0 && r.top < height && r.right > 0 && r.left < width);
      if (!boxes.length) continue; // not on the screen now
      if (boxes.some((r) => r.right > width + 1 || r.left < -1)) {
        if (!inScroller(el)) cut.add(name(el));
        continue;
      }
      for (const r of (words.length ? boxes.slice(1) : boxes).slice(0, 3)) {
        const inset = Math.min(3, r.width / 4);
        const over = [r.left + inset, r.left + r.width / 2, r.right - inset]
          .map((x) => document.elementFromPoint(x, r.top + r.height / 2))
          .find((hit) => hit && hit !== el && !el.contains(hit) && !hit.contains(el) && !hit.closest("dialog, [role='dialog'], [aria-modal='true']") && !(el.closest("label") && el.closest("label") === hit.closest("label")));
        if (over) {
          covered.add(`${name(el)} under ${name(over)}`);
          break;
        }
      }
    }
    return { cut: [...cut].slice(0, 5), covered: [...covered].slice(0, 5) };
  });

// What the layout checks found on a page: what fails it, and what a person should look at.
async function layout(page) {
  const wide = await overflow(page);
  const { cut, covered } = await controls(page);
  const fail = [];
  if (wide.length) fail.push(`scrolls sideways: ${wide.join(", ")}`);
  if (cut.length) fail.push(`runs off the side of the screen, with nothing to scroll: ${cut.join(", ")}`);
  const look = covered.length ? [`may be covered: ${covered.join(", ")}`] : [];
  return { fail, look, result: fail.length ? "fail" : "look", note: [...fail, ...look].join("; ") };
}

// With one theme there is nothing to tell apart, so pictures and rows do not name it.
const themed = (theme, joiner) => (config.themes.length > 1 ? `${joiner}${theme}` : "");

async function shots(route) {
  for (const [sizeName, size] of Object.entries(config.sizes)) {
    for (const theme of config.themes) {
      const { page, context } = await open(route.path, { size, theme });
      const stuck = config.capture === "steps" ? [] : await pinned(page);
      const taller = await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight + 1);
      const seen = await layout(page);
      const files = await shoot(page, `${route.name}-${sizeName}${themed(theme, "-")}`, size);
      const notes = seen.note ? [seen.note] : [];
      if (stuck.length && taller) notes.push(`${stuck.join(", ")} is pinned to the screen, and a full-page picture misplaces it. Set "capture" to "steps" to see what a person sees`);
      record(route, `screen at ${sizeName}${themed(theme, ", ")}`, seen.result, notes.join("; "), files);
      await context.close();
    }
  }
}

async function a11y(route) {
  need(["axe-core"], "the accessibility scan");
  const axe = await readFile(require.resolve("axe-core/axe.min.js"), "utf8");
  for (const [sizeName, size] of Object.entries(config.sizes)) {
    for (const theme of config.themes) {
      const { page, context } = await open(route.path, { size, theme, scale: 1 });
      await page.addScriptTag({ content: axe });
      const found = await page.evaluate(async () => {
        const run = await window.axe.run(document, { resultTypes: ["violations"] });
        return run.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, count: v.nodes.length, first: v.nodes[0]?.target?.join(" ") }));
      });
      const blocking = found.filter((v) => v.impact === "serious" || v.impact === "critical");
      const note = found.map((v) => `${v.impact} ${v.id} ×${v.count} (${v.first})`).join("; ");
      record(route, `accessibility scan at ${sizeName}${themed(theme, ", ")}`, blocking.length ? "fail" : found.length ? "look" : "pass", note);
      await context.close();
    }
  }
}

async function conditions(route) {
  const phone = config.sizes.phone ?? Object.values(config.sizes)[0];
  const desktop = config.sizes.desktop ?? Object.values(config.sizes).at(-1);

  // 1 and 2. No data, too much data. Only the product knows how to reach these,
  // so the route declares them: "states": { "empty": "/inbox?fixture=empty" }.
  for (const [state, title] of [["empty", "no data"], ["overload", "too much data"]]) {
    if (!route.states?.[state]) {
      record(route, title, "not covered", `no "${state}" state declared for this route in proof.config.json`);
      continue;
    }
    const { path, session: as } = stateOf(route.states[state]);
    const { page, context } = await open(path, { size: phone, as });
    const seen = await layout(page);
    const files = await shoot(page, `${route.name}-${state}-phone`, phone);
    record(route, title, seen.result, seen.note, files);
    await context.close();
  }
  for (const [state, declared] of Object.entries(route.states ?? {})) {
    if (state === "empty" || state === "overload") continue;
    const { path, session: as } = stateOf(declared);
    const { page, context } = await open(path, { size: phone, as });
    record(route, `state: ${state}`, "look", "", await shoot(page, `${route.name}-${state}-phone`, phone));
    await context.close();
  }

  // 3. Slow connection. What a person sees while waiting, and for how long.
  {
    const context = await newContext({ viewport: { width: phone[0], height: phone[1] }, deviceScaleFactor: config.scale, colorScheme: config.themes[0] });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 400, downloadThroughput: (400 * 1024) / 8, uploadThroughput: (400 * 1024) / 8 });
    const started = Date.now();
    const loaded = page.goto(url(route.path), { waitUntil: "load", timeout: 60000 }).then(() => Date.now() - started, () => null);
    await page.waitForTimeout(3000);
    const text = await page.evaluate(() => document.body?.innerText.trim().length ?? 0).catch(() => 0);
    const file = `${route.name}-slow-3s.jpg`;
    await page.screenshot({ path: join(outDir, file), type: "jpeg", quality: 85 }).catch(() => {});
    const ms = await loaded;
    const note = `${text ? "content" : "a blank screen"} at 3 s; ${ms === null ? "not loaded after 60 s" : `loaded in ${(ms / 1000).toFixed(1)} s`} on a 400 kbit/s link`;
    record(route, "slow connection", ms === null ? "fail" : "look", note, [file]);
    await context.close();
  }

  // 4. Failed request. Data requests made while the page loads are refused.
  {
    let refused = 0;
    const { page, context, errors } = await open(route.path, {
      size: phone,
      before: (p) => p.route("**/*", (r) => (["fetch", "xhr"].includes(r.request().resourceType()) ? (refused++, r.abort()) : r.continue())),
    });
    if (refused === 0) {
      // With an "act" declared, the row below covers this condition.
      if (!route.act) record(route, "failed request", "not covered", "the page makes no data requests while loading, and the route declares no \"act\" to try a failure after a click");
    } else {
      const files = await shoot(page, `${route.name}-failed-phone`, phone);
      record(route, "failed request", errors.length ? "fail" : "look", `${refused} request${refused > 1 ? "s" : ""} refused${errors.length ? `; uncaught error: ${errors[0]}` : ""}`, files);
    }
    await context.close();
  }

  // 4b. Failed request after a click. The route's "act" module does the main
  // action as a person would (type, press send) while every request it causes
  // is refused. The page should say what went wrong and keep what was typed.
  if (route.act) {
    const { page, context, errors } = await open(route.path, { size: phone });
    let refused = 0;
    await page.route("**/*", (r) => {
      const request = r.request();
      return ["fetch", "xhr"].includes(request.resourceType()) || request.method() !== "GET" ? (refused++, r.abort("internetdisconnected")) : r.continue();
    });
    // The module may return { message: "<selector>" }, the element that must
    // appear to say what went wrong, and { typed: false } when the action
    // involves no typing (a status change, a toggle).
    let stuck = null;
    let asked = {};
    try {
      const mod = await import(pathToFileURL(resolve(route.act)).href);
      asked = (await mod.default({ page, baseUrl: config.baseUrl })) ?? {};
    } catch (error) {
      stuck = error.message.split("\n")[0];
    }
    const said = !asked.message || stuck ? true : await page.locator(asked.message).first().waitFor({ state: "visible", timeout: 8000 }).then(() => true, () => false);
    await page.waitForTimeout(Math.max(config.settleMs, 1500));
    const held = await page.evaluate(() => [...document.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]), textarea")].filter((el) => el.value.trim()).length).catch(() => 0);
    const file = `${route.name}-failed-action-phone.jpg`;
    await page.screenshot({ path: join(outDir, file), type: "jpeg", quality: 85 }).catch(() => {});
    const check = "failed request after the action";
    if (stuck) record(route, check, "fail", `the action could not be carried out: ${stuck}`, [file]);
    else if (refused === 0) record(route, check, "not covered", "the action sent no request", [file]);
    else if (errors.length) record(route, check, "fail", `${refused} refused; uncaught error: ${errors[0]}`, [file]);
    else if (!said) record(route, check, "fail", `${refused} refused, and nothing appeared to say so (waited 8 s for ${asked.message})`, [file]);
    else if (asked.typed === false) record(route, check, "look", `${refused} refused${asked.message ? "; a message appeared" : ""}. Check the picture says what went wrong and shows the state as it really is`, [file]);
    else record(route, check, held ? "look" : "fail", `${refused} refused; ${held ? `${held} field${held > 1 ? "s" : ""} still hold${held > 1 ? "" : "s"} text${asked.message ? " and a message appeared" : ""}. Check the picture says what went wrong` : "no field holds text any more, so what was typed is gone"}`, [file]);
    await context.close();
  }

  // 5. Keyboard only. Tab through the page and see what can be reached.
  {
    const { page, context } = await open(route.path, { size: desktop, scale: 1 });
    const mark = "data-proof-reached";
    let firstShot = null;
    let unstyled = [];
    let stops = 0;
    for (; stops < config.tabStops; stops++) {
      await page.keyboard.press("Tab");
      const stop = await page.evaluate((attr) => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        if (el.hasAttribute(attr)) return "again";
        el.setAttribute(attr, "");
        const s = getComputedStyle(el);
        const ring = (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== "none";
        const name = (el.getAttribute("aria-label") || el.innerText || el.getAttribute("name") || el.tagName).trim().slice(0, 40);
        return { name, ring };
      }, mark);
      if (!stop || stop === "again") break;
      if (!stop.ring) unstyled.push(stop.name);
      if (!firstShot) {
        firstShot = `${route.name}-keyboard-first-stop.jpg`;
        await page.screenshot({ path: join(outDir, firstShot), type: "jpeg", quality: 85 });
      }
    }
    const missed = await page.evaluate((attr) => {
      const visible = (el) => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && !el.closest("[inert], [aria-hidden='true']");
      };
      return [...document.querySelectorAll("a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=tab], [onclick]")]
        .filter((el) => !el.disabled && visible(el) && !el.hasAttribute(attr))
        // A radio group or a tab list is one stop; arrow keys move inside it.
        .filter((el) => !(el.type === "radio" || el.getAttribute("role") === "tab") || !el.closest("form, [role=tablist], [role=radiogroup], fieldset")?.querySelector(`[${attr}]`))
        .slice(0, 8)
        .map((el) => (el.getAttribute("aria-label") || el.innerText || el.tagName).trim().slice(0, 40));
    }, mark);
    const capped = stops >= config.tabStops;
    const notes = [`${stops} stops`];
    if (missed.length && !capped) notes.push(`not reachable: ${missed.join(", ")}`);
    if (capped) notes.push(`stopped at the ${config.tabStops}-stop limit, so reachability is unchecked`);
    if (unstyled.length) notes.push(`no focus style detected on: ${[...new Set(unstyled)].slice(0, 6).join(", ")} (check by eye)`);
    record(route, "keyboard only", missed.length && !capped ? "fail" : unstyled.length || capped ? "look" : "pass", notes.join("; "), firstShot ? [firstShot] : []);
    await context.close();
  }

  // 6. Larger text. The page zoomed to 200%, which is how resizing text is
  // usually tested. Text scaling set in a phone's own settings is not covered.
  {
    const zoomed = [Math.round(desktop[0] / 2), Math.round(desktop[1] / 2)];
    const { page, context } = await open(route.path, { size: zoomed, scale: 2 });
    const seen = await layout(page);
    const files = await shoot(page, `${route.name}-zoom-200`, zoomed);
    record(route, "larger text (200% zoom)", seen.result, seen.note, files);
    await context.close();
  }

  // 7. Reduced motion. Anything still moving is listed for a person to judge:
  // a spinner may stay, decorative travel may not.
  {
    const { page, context } = await open(route.path, { size: phone, reducedMotion: "reduce" });
    const moving = await page.evaluate(() =>
      document.getAnimations().filter((a) => a.playState === "running").map((a) => {
        const el = a.effect?.target;
        return el ? el.tagName.toLowerCase() + (el.id ? `#${el.id}` : "") + (typeof el.className === "string" && el.className ? `.${el.className.trim().split(/\s+/)[0]}` : "") : "unknown";
      }),
    );
    const files = await shoot(page, `${route.name}-reduced-motion`, phone);
    const note = moving.length ? `still animating: ${[...new Set(moving)].slice(0, 6).join(", ")}; canvas and script-driven motion is not detected` : "no CSS or Web Animations running; canvas and script-driven motion is not detected";
    record(route, "reduced motion", "look", note, files);
    await context.close();
  }

  // 8. Narrowest phone.
  {
    const { page, context } = await open(route.path, { size: config.narrow });
    const seen = await layout(page);
    const files = await shoot(page, `${route.name}-narrow-${config.narrow[0]}`, config.narrow);
    record(route, `narrowest phone (${config.narrow[0]}px)`, seen.result, seen.note, files);
    await context.close();
  }
}

let crashed = null;
try {
  for (const route of routes) {
    current = route;
    if (command === "shots" || command === "all") await shots(route);
    if (command === "a11y" || command === "all") await a11y(route);
    if (command === "conditions" || command === "all") await conditions(route);
  }
} catch (error) {
  crashed = error;
} finally {
  if (teardown) await teardown().catch((error) => console.error(`Teardown failed, so sample data may be left behind: ${error.message}`));
  await browser.close();
  stopServer();
}

const count = (r) => results.filter((x) => x.result === r).length;
const summary = `${count("fail")} fail, ${count("look")} to look at, ${count("pass")} pass, ${count("not covered")} not covered`;
const lines = [
  `# Proof: ${label}`,
  "",
  `Run against ${config.baseUrl} on ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC. Command: ${command}.`,
  "",
  `Code: ${commit ? `commit ${commit}` : "not a git checkout"}. ${config.serve?.command ? `This run started the build itself with \`${config.serve.command}\`.` : "This run did not start the build, so it cannot say which build was answering."}`,
  "",
  `**${summary}.**`,
  "",
  "A row marked look has a picture that nobody has judged yet. A pass from this tool means it found nothing, not that the screen is good.",
  "",
  "| Route | Check | Result | Note | Pictures |",
  "| --- | --- | --- | --- | --- |",
  ...results.map((r) => `| ${r.route} | ${r.check} | ${r.result} | ${r.note.replaceAll("|", "\\|")} | ${r.files.map((f) => `[${f}](${f})`).join(" ")} |`),
  "",
];
if (crashed) lines.push(`The run stopped early: ${crashed.message}`, "");
await writeFile(join(outDir, "report.md"), lines.join("\n"));
await writeFile(join(outDir, "report.json"), JSON.stringify({ label, baseUrl: config.baseUrl, commit, startedBuild: Boolean(config.serve?.command), command, results }, null, 2));
console.log(`\n${summary}\nReport: ${join(outDir, "report.md")}`);
if (crashed) {
  console.error(crashed);
  process.exit(2);
}
process.exit(count("fail") ? 1 : 0);
