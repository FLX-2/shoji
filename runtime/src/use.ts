import fs from "node:fs";
import path from "node:path";
import type Anthropic from "@anthropic-ai/sdk";
import { FAVICON, type Page, partsList, type Used } from "./page";

/** Most things Review may do in the app in one review. */
export const MOST_USES = 10;

const ACTIONS = ["open", "press", "type", "key", "hover", "width"] as const;
type Action = (typeof ACTIONS)[number];

export const USE_APP: Anthropic.Tool = {
  name: "use_app",
  description:
    "Do one thing in the running app, as a person would, and see the window after it: a screenshot, what can be used on the page now, and any new errors. The app is as the change left it.",
  strict: true,
  input_schema: {
    type: "object",
    properties: {
      action: {
        type: "string",
        enum: [...ACTIONS],
        description:
          "press: press a control. type: replace what a field holds, or pick a choice in a list. key: press a key, such as Escape, Enter, ArrowDown or Control+K. hover: point at a control. open: go to a page by its path. width: set the window's width to 360, 768 or 1280.",
      },
      target: { type: "string", description: "For press, type and hover: the control's number in the latest list, or its name. Otherwise empty." },
      text: { type: "string", description: "For type: the text or the choice. For key: the key. For open: the path. For width: the width. Otherwise empty." },
    },
    required: ["action", "target", "text"],
    additionalProperties: false,
  },
};

type Content = Exclude<Anthropic.ToolResultBlockParam["content"], undefined>;

/** One thing Review did in the app, for the person: in words, with the screenshot after it. */
export interface Tried {
  did: string;
  problem?: string;
  /** The window after it, as a PNG file. */
  shot?: string;
}

/** The app as Review can use it: one window, open for the length of a review. */
export interface AppUse {
  tools: Anthropic.Tool[];
  owns(tool: string): boolean;
  /** The window as it stands before anything is done in it. */
  start(): Promise<Exclude<Content, string>>;
  use(input: Record<string, string>): Promise<Content>;
  /** Lines such as `USE: press "Evil mode"`, from a role that can't be given tools, done in turn. */
  script(lines: string[]): Promise<Exclude<Content, string>>;
  /** What was done and worked. */
  tried(): Tried[];
  close(): Promise<void>;
}

interface UseOptions {
  /** Opens the app's window. Called once. */
  open: () => Promise<Page>;
  /** The address the app is served from, for `open`. Without it, as in a desktop app, pages can't be opened by path. */
  paths?: boolean;
  /** Where the screenshots are kept for the person. */
  dir?: string;
  /** Told as each thing is done. */
  onUse?: (tried: Tried) => void;
}

export function appUse({ open, paths = true, dir, onUse }: UseOptions): AppUse {
  let page: Page | undefined;
  let last = "";
  let uses = 0;
  const tried: Tried[] = [];

  /** The window now: what changed in words, and its picture when it isn't the one just shown. */
  const see = async (after?: Used): Promise<Exclude<Content, string>> => {
    const look = await page!.look();
    const parts = await page!.usable();
    const problems = look.problems.filter((p) => !FAVICON.test(p));
    const same = look.png === last;
    last = look.png;
    const lines = [
      ...(after ? [after.problem ? `${after.did}: that didn't work. ${after.problem}` : `${after.did}.`] : []),
      ...page!.said(),
      ...(after && !after.problem && same ? ["The window looks exactly as it did before that."] : []),
      ...(problems.length ? [`${after ? "New errors" : "Errors"}:\n${problems.map((p) => `- ${p}`).join("\n")}`] : []),
      partsList(parts),
    ];
    if (after && !after.problem) {
      const shot = dir && path.join(dir, `used-${Date.now()}-${tried.length + 1}.png`);
      if (shot) {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(shot, Buffer.from(look.png, "base64"));
      }
      const one = { did: after.did, ...(shot && { shot }) };
      tried.push(one);
      onUse?.(one);
    }
    return [
      { type: "text", text: lines.join("\n") },
      ...(same && after ? [] : [{ type: "image" as const, source: { type: "base64" as const, media_type: "image/png" as const, data: look.png } }]),
    ];
  };

  const act = async (action: Action, target: string, text: string): Promise<Used> => {
    switch (action) {
      case "press":
        return page!.press(target);
      case "hover":
        return page!.hover(target);
      case "type":
        return page!.type(target, text);
      case "key":
        return page!.key(text || target);
      case "width": {
        const width = Number(text || target);
        if (![360, 768, 1280].includes(width)) return { did: `Set the width to ${text || target}`, problem: "It can be 360, 768 or 1280." };
        await page!.size(width);
        await new Promise((resolve) => setTimeout(resolve, 400));
        return { did: `Made the window ${width}px wide` };
      }
      case "open": {
        const to = text || target;
        if (!paths) return { did: `Opened ${to}`, problem: "This app's window has no pages to open by path. Use its own controls." };
        const here = new URL(await page!.address());
        const url = new URL(to || "/", here);
        if (url.origin !== here.origin) return { did: `Opened ${to}`, problem: "That's outside the app." };
        await page!.go(url.href);
        return { did: `Opened ${url.pathname}${url.search}${url.hash}` };
      }
    }
  };

  const once = async (input: Record<string, string>): Promise<Exclude<Content, string>> => {
    const action = input.action as Action;
    if (!ACTIONS.includes(action)) return [{ type: "text", text: `Error: there's no action called ${input.action}.` }];
    if (uses >= MOST_USES) return [{ type: "text", text: "Error: that was the last thing you may do in the app. Give your review from what you've seen." }];
    uses++;
    try {
      return await see(await act(action, input.target ?? "", input.text ?? ""));
    } catch (error) {
      return [{ type: "text", text: `Error: ${error instanceof Error ? error.message : String(error)}` }];
    }
  };

  return {
    tools: [USE_APP],
    owns: (tool) => tool === USE_APP.name,
    async start() {
      page ??= await open();
      return see();
    },
    use: once,
    async script(lines) {
      const said: Exclude<Content, string> = [];
      for (const line of lines) said.push(...(await once(parseUse(line))));
      return said;
    },
    tried: () => [...tried],
    async close() {
      await page?.close();
    },
  };
}

/** Lines that ask for something to be done in the app, from a reply that holds them. */
export const usesIn = (reply: string): string[] => [...reply.matchAll(/^[ \t*`-]*USE:[ \t]*(.+?)[`*]*$/gim)].map((m) => m[1].trim());

/** One such line as the tool's input: `press "Evil mode"`, `type "Search" = "notes"`, `key Escape`. */
export function parseUse(line: string): Record<string, string> {
  const [, action = "", rest = ""] = line.match(/^(\w+)\s*([\s\S]*)$/) ?? [];
  const bare = (s: string) => s.trim().replace(/^["“]([\s\S]*)["”]$/, "$1");
  if (action.toLowerCase() === "type") {
    const [, target = rest, text = ""] = rest.match(/^("[^"]*"|“[^”]*”|[^=]*?)\s*=\s*([\s\S]*)$/) ?? [];
    return { action: "type", target: bare(target), text: bare(text) };
  }
  const named = ["press", "hover"].includes(action.toLowerCase());
  return { action: action.toLowerCase(), target: named ? bare(rest) : "", text: named ? "" : bare(rest) };
}
