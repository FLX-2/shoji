import type { DevTools } from "./devtools";

const LOAD_MS = 15_000;
/** Time after a load, or after something is pressed, for a page's scripts to draw what comes of it. */
const SETTLE_MS = 800;
/** Most console errors kept from one page. */
const MOST_PROBLEMS = 20;
/** Most controls named for a page. */
const MOST_PARTS = 60;

/** What a page showed: a PNG of it, its title, and the errors its console and network reported. */
export interface Look {
  png: string;
  title: string;
  problems: string[];
}

/** Something on a page a person could use: a button, a link, a field. */
export interface Part {
  /** What it is, such as button, switch or textbox. */
  kind: string;
  /** Its name, as a person or a screen reader would read it. Empty when it has none. */
  name: string;
  /** How it stands: on, off, checked, disabled, what a field holds. */
  state: string[];
  /** Below or above what the window shows. Using it scrolls to it. */
  away?: "below" | "above";
  /** Where a link leads when that's out of the app. */
  leaves?: string;
}

/** What a step did, in words for the person, and why it couldn't when it couldn't. */
export interface Used {
  did: string;
  problem?: string;
}

/** Names of controls that spend money, stop the computer or change how it starts. A review never presses these, whatever it's told. */
const NEVER =
  /\b(pay|buy|purchase|donate|place (the |your )?order|check ?out|subscribe|uninstall|shut ?down|restart (the |this |your )?(computer|pc)|log ?off|factory reset|(start|open|launch|run)( \w+)? (with|at|on) (windows|start-?up|log-?in|sign-?in|boot)|auto-?start)\b/i;

/** Why a review may not press this, if it may not. */
function notPressed({ name, leaves }: Pick<Part, "name" | "leaves">): string | undefined {
  if (leaves) return `It leads out of the app, to ${leaves}, so it wasn't pressed.`;
  if (NEVER.test(name)) return "Shoji never presses a control that spends money, stops the computer or changes how it starts.";
}

/** Runs in the page: finds what can be used on it and keeps the elements for `POINT` and the rest to use. */
const FIND = `(() => {
  const most = ${MOST_PARTS};
  const tidy = (s) => (s || "").replace(/\\s+/g, " ").trim().slice(0, 80);
  // A label around a list would otherwise be read with every choice in it.
  const labelled = (label) => {
    const words = label.cloneNode(true);
    for (const field of words.querySelectorAll("select,textarea,button,script,style")) field.remove();
    return words.textContent;
  };
  const all = [];
  const walk = (root) => {
    for (const el of root.querySelectorAll("*")) {
      all.push(el);
      if (el.shadowRoot) walk(el.shadowRoot);
    }
  };
  walk(document);
  const USES = "a[href],button,input:not([type=hidden]),select,textarea,summary,[contenteditable=''],[contenteditable=true],[role=button],[role=link],[role=switch],[role=checkbox],[role=radio],[role=tab],[role=menuitem],[role=menuitemcheckbox],[role=menuitemradio],[role=option],[role=combobox],[role=slider],[role=treeitem]";
  const shown = (el) => {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return box.width > 1 && box.height > 1 && style.visibility !== "hidden" && style.opacity !== "0";
  };
  // A checkbox drawn by its label is there for the person, though the box itself is hidden.
  const seenAs = (el) => shown(el) ? el : [...(el.labels || [])].find(shown);
  // A dialog that takes over the page leaves the rest of it out of reach.
  const over = all.filter((el) => { try { return el.matches(":modal"); } catch { return false; } }).at(-1);
  const listed = [];
  for (const el of all) {
    const uses = el.matches(USES);
    // A plain element that only takes clicks from a script says so by its pointer.
    const points = !uses && getComputedStyle(el).cursor === "pointer" && el.parentElement && getComputedStyle(el.parentElement).cursor !== "pointer" && el.tagName !== "LABEL" && !el.querySelector(USES) && !el.closest(USES);
    if (!uses && !points) continue;
    const at = seenAs(el);
    if (!at || el.closest("[inert]") || (over && !over.contains(el))) continue;
    listed.push({ el, at });
    if (listed.length >= most) break;
  }
  window.__shojiParts = listed;
  return listed.map(({ el, at }) => {
    const tag = el.tagName.toLowerCase();
    const type = (el.getAttribute("type") || "").toLowerCase();
    const kind = el.getAttribute("role") ||
      (tag === "a" ? "link" : tag === "summary" ? "disclosure" : tag === "select" ? "list" : tag === "button" ? "button"
        : tag === "input" ? ({ checkbox: "checkbox", radio: "radio", range: "slider", button: "button", submit: "button", reset: "button", file: "file picker", color: "colour picker" }[type] || "textbox")
        : tag === "textarea" || el.isContentEditable ? "textbox" : "item");
    const by = (el.getAttribute("aria-labelledby") || "").split(/\\s+/).filter(Boolean).map((id) => document.getElementById(id)?.innerText).join(" ");
    const field = tag === "input" || tag === "select" || tag === "textarea";
    const name = tidy(by) || tidy(el.getAttribute("aria-label")) || tidy(field && [...(el.labels || [])].map(labelled).join(" ")) ||
      tidy(["button", "submit", "reset"].includes(type) && tag === "input" ? el.value : "") || tidy(field ? el.placeholder || el.name : el.innerText) ||
      tidy(el.title) || tidy(el.querySelector && el.querySelector("img[alt],svg title")?.getAttribute?.("alt"));
    const state = [];
    const aria = (n) => el.getAttribute("aria-" + n);
    if (el.disabled || aria("disabled") === "true") state.push("disabled");
    if (type === "checkbox" || type === "radio") state.push(el.checked ? "on" : "off");
    else for (const n of ["checked", "pressed"]) if (aria(n) !== null) state.push(aria(n) === "true" ? "on" : aria(n) === "false" ? "off" : aria(n));
    if (aria("selected") === "true" || (aria("current") && aria("current") !== "false")) state.push("current");
    if (aria("expanded") !== null) state.push(aria("expanded") === "true" ? "open" : "closed");
    if (tag === "select") state.push("holds " + JSON.stringify(tidy(el.selectedOptions[0]?.text)), "offers " + [...el.options].slice(0, 8).map((o) => JSON.stringify(tidy(o.text))).join(", "));
    else if (kind === "textbox" && type !== "password" && tidy(el.value)) state.push("holds " + JSON.stringify(tidy(el.value).slice(0, 40)));
    else if (kind === "slider" && (el.value || aria("valuenow"))) state.push("at " + (el.value || aria("valuenow")));
    const box = at.getBoundingClientRect();
    const away = box.top >= innerHeight ? "below" : box.bottom <= 0 ? "above" : undefined;
    let leaves;
    if (tag === "a") try { const to = new URL(el.href); if (to.origin !== location.origin || !/^https?:$/.test(to.protocol)) leaves = to.origin === "null" ? to.protocol : to.origin; } catch {}
    return { kind, name, state, ...(away && { away }), ...(leaves && { leaves }) };
  });
})()`;

/** Runs in the page: scrolls to a control and says where to press it, or what lies over it. */
const POINT = (index: number) => `(() => {
  const part = window.__shojiParts?.[${index}];
  if (!part || !part.el.isConnected) return { gone: true };
  const { el, at } = part;
  at.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
  const box = at.getBoundingClientRect();
  const x = Math.min(Math.max(box.x + box.width / 2, 1), innerWidth - 1), y = Math.min(Math.max(box.y + box.height / 2, 1), innerHeight - 1);
  let top = document.elementFromPoint(x, y);
  while (top?.shadowRoot?.elementFromPoint(x, y) && top.shadowRoot.elementFromPoint(x, y) !== top) top = top.shadowRoot.elementFromPoint(x, y);
  const inside = (a, b) => { for (let n = b; n; n = n.parentNode || n.host) if (n === a) return true; return false; };
  const label = top?.closest?.("label");
  const over = top && !inside(at, top) && !inside(el, top) && !inside(top, at) && label?.control !== el;
  return { x, y, ...(over && { over: ((top.innerText || top.getAttribute("aria-label") || top.tagName) + "").replace(/\\s+/g, " ").trim().slice(0, 60) }) };
})()`;

/** Runs in the page: the control that Enter or Space would press now, by its place among the parts and its words. */
const HELD = (enter: boolean) => `(() => {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  // Enter in a form's field presses the form's first submit button.
  if (${enter} && el?.form && el.matches("input:not([type=button]):not([type=submit]):not([type=reset]):not([type=image]),select"))
    el = [...el.form.elements].find((e) => e.type === "submit") || [...el.form.querySelectorAll("input[type=image]")][0];
  if (!el || el === document.body) return null;
  const words = el.matches("input:not([type=button]):not([type=submit]):not([type=image]),textarea,[contenteditable]") ? "" : el.getAttribute("aria-label") || el.innerText || el.value || el.alt || "";
  return { at: (window.__shojiParts || []).findIndex((p) => p.el === el), words: String(words).replace(/\\s+/g, " ").trim().slice(0, 80) };
})()`;

/** Runs in the page: sets a control whose value isn't typed letter by letter. Null for one that is. */
const SET = (index: number, text: string) => `(() => {
  const { el } = window.__shojiParts[${index}];
  const text = ${JSON.stringify(text)};
  const say = () => { for (const type of ["input", "change"]) el.dispatchEvent(new Event(type, { bubbles: true })); };
  if (el.tagName === "SELECT") {
    const same = (o) => o.text.replace(/\\s+/g, " ").trim().toLowerCase();
    const wanted = text.trim().toLowerCase();
    const option = [...el.options].find((o) => same(o) === wanted) || [...el.options].find((o) => o.value === text) || [...el.options].find((o) => same(o).includes(wanted));
    if (!option) return { problem: "It has no choice called " + JSON.stringify(text) + "." };
    el.value = option.value;
    say();
    return { set: true };
  }
  if (el.tagName === "INPUT" && /^(date|time|month|week|datetime-local|range|color)$/.test(el.type)) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, text);
    say();
    return el.value === text ? { set: true } : { problem: "It doesn't take " + JSON.stringify(text) + "." };
  }
  if (el.tagName !== "INPUT" && el.tagName !== "TEXTAREA" && !el.isContentEditable && el.getAttribute("role") !== "combobox") return { problem: "Nothing can be typed there." };
  el.focus();
  if (el.select) el.select(); else document.getSelection().selectAllChildren(el);
  return null;
})()`;

const KEYS: Record<string, { code: string; keyCode: number; text?: string }> = {
  Enter: { code: "Enter", keyCode: 13, text: "\r" },
  Escape: { code: "Escape", keyCode: 27 },
  Tab: { code: "Tab", keyCode: 9 },
  Space: { code: "Space", keyCode: 32, text: " " },
  Backspace: { code: "Backspace", keyCode: 8 },
  Delete: { code: "Delete", keyCode: 46 },
  ArrowUp: { code: "ArrowUp", keyCode: 38 },
  ArrowDown: { code: "ArrowDown", keyCode: 40 },
  ArrowLeft: { code: "ArrowLeft", keyCode: 37 },
  ArrowRight: { code: "ArrowRight", keyCode: 39 },
  Home: { code: "Home", keyCode: 36 },
  End: { code: "End", keyCode: 35 },
  PageUp: { code: "PageUp", keyCode: 33 },
  PageDown: { code: "PageDown", keyCode: 34 },
};
/** A browser asks for this by itself, once and whenever it likes, so a project without one isn't at fault. */
export const FAVICON = /\/favicon\.ico\)?$/;

const MODIFIERS: Record<string, number> = { alt: 1, control: 2, ctrl: 2, meta: 4, cmd: 4, command: 4, shift: 8 };

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** One open page, seen and used as a person would, over the DevTools protocol. */
export class Page {
  private problems: string[] = [];
  private asked: string[] = [];
  private parts: Part[] = [];
  private loads = 0;
  private loading = false;
  private unlisten: () => void;

  private constructor(
    private devtools: DevTools,
    private sessionId: string | undefined,
    private closing: () => Promise<unknown>,
  ) {
    this.unlisten = devtools.listen((m) => {
      if (m.sessionId !== sessionId || !m.params) return;
      const p = m.params;
      if (m.method === "Page.loadEventFired") {
        this.loads++;
        this.loading = false;
      } else if (m.method === "Page.frameStartedLoading") this.loading = true;
      else if (m.method === "Page.frameStoppedLoading") this.loading = false;
      else if (m.method === "Page.javascriptDialogOpening") {
        // Nobody is there to answer, so a question is answered no, and leaving the page is let through.
        if (p.type !== "beforeunload") this.asked.push(`The page said "${String(p.message).slice(0, 200)}"${p.type === "alert" ? "" : ", and Shoji answered no"}.`);
        this.send("Page.handleJavaScriptDialog", { accept: p.type === "beforeunload" || p.type === "alert" }).catch(() => {});
      } else if (m.method === "Runtime.exceptionThrown") {
        this.note(`Uncaught: ${p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "an error"}`);
      } else if (m.method === "Runtime.consoleAPICalled" && (p.type === "error" || p.type === "assert")) {
        const said = (p.args ?? []).map((a: { value?: unknown; description?: string }) => a.description ?? String(a.value ?? ""));
        this.note(`console.error: ${said.join(" ")}`);
      } else if (m.method === "Log.entryAdded" && p.entry?.level === "error") {
        this.note(`${p.entry.text}${p.entry.url ? ` (${p.entry.url})` : ""}`);
      }
    });
  }

  /** Takes over a page. `closing` puts it away once it's done with. */
  static async on(devtools: DevTools, sessionId: string | undefined, closing: () => Promise<unknown>): Promise<Page> {
    const page = new Page(devtools, sessionId, closing);
    for (const domain of ["Page", "Runtime", "Log"]) await page.send(`${domain}.enable`);
    return page;
  }

  private send(method: string, params: object = {}) {
    return this.devtools.send(method, params, this.sessionId);
  }

  private note(text: string) {
    if (this.problems.length < MOST_PROBLEMS) this.problems.push(text.slice(0, 500));
  }

  private async run<T>(expression: string): Promise<T> {
    const { result, exceptionDetails } = await this.send("Runtime.evaluate", { expression, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text ?? "The page couldn't be read.");
    return result?.value as T;
  }

  async size(width: number, height = 800) {
    await this.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 768 });
  }

  /** Goes to an address and waits for it to load and draw. */
  async go(url: string) {
    const before = this.loads;
    const navigated = await this.send("Page.navigate", { url });
    if (navigated.errorText) return this.note(`Couldn't load ${url}: ${navigated.errorText}`);
    // A change of the part after # loads nothing.
    if (navigated.loaderId) {
      const late = Date.now() + LOAD_MS;
      while (this.loads === before && Date.now() < late) await delay(50);
      if (this.loads === before) this.note(`The page was still loading after ${LOAD_MS / 1000} seconds.`);
    }
    await delay(SETTLE_MS);
  }

  /** Waits for what a press set off: a page that loads, and the drawing after it. */
  private async settle() {
    await delay(SETTLE_MS / 2);
    const late = Date.now() + LOAD_MS;
    while (this.loading && Date.now() < late) await delay(50);
    await delay(SETTLE_MS / 2);
  }

  /** The page as it shows now, with the errors reported since the last look. */
  async look(): Promise<Look> {
    const title = await this.run<string>("document.title");
    const shot = await this.send("Page.captureScreenshot", { format: "png" });
    return { png: shot.data, title: String(title ?? ""), problems: this.problems.splice(0) };
  }

  /** What the page said in a dialog since the last time this was asked. */
  said(): string[] {
    return this.asked.splice(0);
  }

  /** What can be used on the page now. Presses and typing name these by their place in the list, from 1, or by name. */
  async usable(): Promise<Part[]> {
    this.parts = (await this.run<Part[]>(FIND)) ?? [];
    return this.parts;
  }

  async address(): Promise<string> {
    return this.run<string>("location.href");
  }

  /** The part a role means, by number or by name. */
  private find(target: string): number {
    const wanted = target.trim().replace(/^["“]|["”]$/g, "");
    const number = wanted.match(/^#?(\d+)\.?$/);
    if (number && this.parts[Number(number[1]) - 1]) return Number(number[1]) - 1;
    const names = this.parts.map((p) => p.name.toLowerCase());
    const low = wanted.toLowerCase();
    if (!low) return -1;
    const exact = names.indexOf(low);
    return exact >= 0 ? exact : names.findIndex((n) => n.includes(low));
  }

  async press(target: string): Promise<Used> {
    const at = this.find(target);
    const part = this.parts[at];
    const did = `Pressed ${part ? nameOf(part) : target}`;
    if (!part) return { did, problem: "There's nothing by that name or number on the page." };
    if (part.state.includes("disabled")) return { did, problem: "It's disabled." };
    const barred = notPressed(part);
    if (barred) return { did, problem: barred };
    if (part.kind === "file picker") return { did, problem: "Shoji can't choose a file." };
    if (part.kind === "list" && part.state.some((s) => s.startsWith("offers "))) return { did, problem: "Use type with the name of the choice instead." };
    const point = await this.run<{ x: number; y: number; over?: string; gone?: boolean }>(POINT(at));
    if (point.gone) return { did, problem: "It's no longer on the page." };
    if (point.over !== undefined) return { did, problem: `${point.over ? `"${point.over}"` : "Something else"} lies over it.` };
    await this.mouse("mouseMoved", point);
    await this.mouse("mousePressed", point);
    await this.mouse("mouseReleased", point);
    await this.settle();
    return { did };
  }

  async hover(target: string): Promise<Used> {
    const at = this.find(target);
    const part = this.parts[at];
    const did = `Pointed at ${part ? nameOf(part) : target}`;
    if (!part) return { did, problem: "There's nothing by that name or number on the page." };
    const point = await this.run<{ x: number; y: number; gone?: boolean }>(POINT(at));
    if (point.gone) return { did, problem: "It's no longer on the page." };
    await this.mouse("mouseMoved", point);
    await this.settle();
    return { did };
  }

  private mouse(type: string, { x, y }: { x: number; y: number }) {
    return this.send("Input.dispatchMouseEvent", {
      type,
      x,
      y,
      ...(type !== "mouseMoved" && { button: "left", clickCount: 1 }),
      ...(type === "mousePressed" && { buttons: 1 }),
    });
  }

  async type(target: string, text: string): Promise<Used> {
    const at = this.find(target);
    const part = this.parts[at];
    const chosen = part?.kind === "list" || part?.kind === "slider";
    const did = part ? `${chosen ? "Set" : "Typed"} ${chosen ? `${nameOf(part)} to "${text}"` : `"${text}" in ${nameOf(part)}`}` : `Typed "${text}"`;
    if (!part) return { did, problem: "There's nothing by that name or number on the page." };
    if (part.state.includes("disabled")) return { did, problem: "It's disabled." };
    const point = await this.run<{ gone?: boolean }>(POINT(at));
    if (point.gone) return { did, problem: "It's no longer on the page." };
    const set = await this.run<{ set?: true; problem?: string } | null>(SET(at, text));
    if (set?.problem) return { did, problem: set.problem };
    if (!set) await this.send("Input.insertText", { text });
    await this.settle();
    return { did };
  }

  async key(keys: string): Promise<Used> {
    const parts = keys.split("+").map((k) => k.trim()).filter(Boolean);
    const name = parts.pop() ?? "";
    const did = `Pressed the ${keys} key`;
    let modifiers = 0;
    for (const m of parts) {
      const bit = MODIFIERS[m.toLowerCase()];
      if (!bit) return { did, problem: `${m} isn't a key that's held down with another.` };
      modifiers |= bit;
    }
    const known = Object.keys(KEYS).find((k) => k.toLowerCase() === (name.toLowerCase() === "esc" ? "escape" : name.toLowerCase()));
    if (!known && name.length !== 1) return { did, problem: `Shoji doesn't know a key called ${name || "that"}.` };
    const key = known
      ? { key: known === "Space" ? " " : known, code: KEYS[known].code, windowsVirtualKeyCode: KEYS[known].keyCode, text: KEYS[known].text }
      : {
          key: name,
          code: /[a-z]/i.test(name) ? `Key${name.toUpperCase()}` : /\d/.test(name) ? `Digit${name}` : "",
          windowsVirtualKeyCode: name.toUpperCase().charCodeAt(0),
          text: name,
        };
    if (known === "Enter" || known === "Space") {
      // The keyboard presses what a press by name would have been refused.
      await this.usable();
      const held = await this.run<{ at: number; words: string } | null>(HELD(known === "Enter"));
      const barred = held && notPressed(this.parts[held.at] ?? { name: held.words });
      if (barred) return { did, problem: barred };
    }
    // Held with Control, Alt or Command, a letter is a shortcut and types nothing.
    const { text, ...rest } = key;
    await this.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers, ...rest, ...(text && !(modifiers & 7) && { text }) });
    await this.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, ...rest });
    await this.settle();
    return { did };
  }

  async close() {
    this.unlisten();
    await this.closing().catch(() => {});
  }
}

/** A part in words, such as: "Evil mode". One with no name goes by what it is. */
export const nameOf = (part: Part) => (part.name ? `"${part.name}"` : `the unnamed ${part.kind}`);

/** The parts of a page as the numbered list a role reads. */
export function partsList(parts: Part[]): string {
  if (!parts.length) return "Nothing on the page can be used.";
  const lines = parts.map((p, i) => {
    const more = [...p.state, ...(p.away ? [`${p.away} what the window shows`] : []), ...(p.leaves ? ["leads out of the app"] : [])];
    return `${i + 1}. ${p.kind}${p.name ? ` "${p.name}"` : ""}${more.length ? ` (${more.join("; ")})` : ""}`;
  });
  return `What can be used on it:\n${lines.join("\n")}${parts.length >= MOST_PARTS ? "\nThere is more than this list holds." : ""}`;
}
