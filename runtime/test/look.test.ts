// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Comparison } from "../src/compare";
import type { RuntimeEvent } from "../src/events";
import { holdToLook, holdToSeen, lookBlocks, LOOKED_THE_SAME, lookScore, unseenIn } from "../src/look";
import { canServe, desktopApp, pagesFor } from "../src/pages";
import { runThread } from "../src/pipeline";
import { NO_PREVIEW, type Preview } from "../src/preview";
import type { ModelRequest } from "../src/provider";
import { STACKS } from "../src/stack";
import { Workspace } from "../src/workspace";
import { CHECK, reply, roleOf, ScriptedProvider, tempRepo } from "./helpers";

/** A tiny PNG file, as the shots on disk would be. Before and after differ, as they do when a change shows. */
function shot(dir: string, name: string, drawn = name): string {
  const file = path.join(dir, name);
  fs.writeFileSync(file, Buffer.concat([Buffer.from("iVBORw0KGgo=", "base64"), Buffer.from(drawn)]));
  return file;
}

function comparison(dir: string): Comparison {
  return {
    pages: [
      {
        path: "/pricing",
        shots: [360, 768, 1280].map((width) => ({
          width,
          before: shot(dir, `before-${width}.png`),
          after: shot(dir, `after-${width}.png`),
        })),
      },
    ],
  };
}

const images = (request: ModelRequest) => {
  const content = request.messages[0].content;
  return Array.isArray(content) ? content.filter((b) => b.type === "image").length : 0;
};

describe("the review's look score", () => {
  it("reads the score on the LOOK line", () => {
    expect(lookScore("VERDICT: APPROVE\nLOOK: 8/10\nFine.")).toBe(8);
    expect(lookScore("VERDICT: FIX\nLOOK: 6.5 out of 10")).toBe(6.5);
    expect(lookScore("VERDICT: APPROVE")).toBeUndefined();
    expect(lookScore("VERDICT: APPROVE\nLOOK: 12/10")).toBeUndefined();
  });

  it("turns an approval with a look under 8 into a request for fixes", () => {
    expect(holdToLook("VERDICT: APPROVE\nLOOK: 6/10\n1. The card overlaps at 360px.")).toBe(
      "VERDICT: FIX\nLOOK: 6/10\n1. The card overlaps at 360px.",
    );
    expect(holdToLook("VERDICT: APPROVE\nLOOK: 8/10")).toBe("VERDICT: APPROVE\nLOOK: 8/10");
    expect(holdToLook("VERDICT: APPROVE")).toBe("VERDICT: APPROVE");
  });

  it("shows Review each page before and after at the narrowest and widest widths", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shoji-look-"));
    const { blocks, same } = lookBlocks(comparison(dir));
    expect(same).toBe(false);
    const labels = blocks.flatMap((b) => (b.type === "text" ? [b.text] : []));
    expect(labels).toEqual([
      "/pricing at 360px, before the change:",
      "/pricing at 360px, after the change:",
      "/pricing at 1280px, before the change:",
      "/pricing at 1280px, after the change:",
    ]);
    expect(blocks.filter((b) => b.type === "image")).toHaveLength(4);
    expect(lookBlocks({ pages: [] })).toEqual({ blocks: [], same: false });
  });
});

describe("a thread whose review judges the look", () => {
  /** A team whose builder writes the greeting and looks at /pricing, and whose reviewer answers `verdicts` in turn. */
  function lookingTeam(verdicts: string[]) {
    let reviews = 0;
    return new ScriptedProvider((request) => {
      const last = request.messages[request.messages.length - 1];
      const answered = Array.isArray(last.content) && last.content.some((b) => b.type === "tool_result");
      switch (roleOf(request)) {
        case "scout":
          return reply([{ text: "src/hello.js\nFILES: src/hello.js" }]);
        case "planner":
          return reply([{ text: "Change the greeting." }]);
        case "builder":
          return answered
            ? reply([{ text: "Changed the greeting." }])
            : reply([{ tool: "write_file", input: { path: "src/hello.js", content: "export default 'hello, shoji';\n" } }]);
        default:
          return reply([{ text: verdicts[Math.min(reviews++, verdicts.length - 1)] }]);
      }
    });
  }

  async function run(provider: ScriptedProvider, withLook: boolean) {
    const root = tempRepo({ "src/hello.js": "export default 'hello';\n" });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shoji-look-"));
    const preview: Preview = { ...NO_PREVIEW, looked: () => ["/pricing"] };
    let taken = 0;
    const events: RuntimeEvent[] = [];
    const result = await runThread({
      task: "Say hello to Shoji on the pricing page",
      stack: STACKS.balanced,
      provider,
      workspace: new Workspace(root),
      checks: [CHECK],
      cap: 1,
      emit: (e) => events.push(e),
      preview,
      ...(withLook && {
        look: async () => {
          taken++;
          return comparison(dir);
        },
      }),
    });
    return { result, events, taken: () => taken };
  }

  it("shows Review the pages and approves a look at the bar", async () => {
    const provider = lookingTeam(["VERDICT: APPROVE\nLOOK: 9/10"]);
    const { result, taken } = await run(provider, true);

    expect(result.status).toBe("ready");
    const review = provider.requests.find((r) => roleOf(r) === "reviewer")!;
    expect(images(review)).toBe(4);
    expect(JSON.stringify(review.messages[0].content)).toContain("before the change and after it");
    expect(review.system).toContain("LOOK: 8/10");
    expect(taken()).toBe(1);
  });

  it("sends a look under the bar back to Build, then reviews the pages again", async () => {
    const provider = lookingTeam([
      "VERDICT: APPROVE\nLOOK: 6/10\n1. The price wraps at 360px.",
      "VERDICT: APPROVE\nLOOK: 8/10",
    ]);
    const { result, events, taken } = await run(provider, true);

    expect(result.status).toBe("ready");
    const outputs = events.flatMap((e) => (e.type === "step" && e.status === "done" && e.step === "review" ? [e.output] : []));
    expect(outputs[0]).toMatch(/^VERDICT: FIX\nLOOK: 6\/10/);
    const fix = provider.requests.filter((r) => roleOf(r) === "builder").at(-2)!;
    expect(JSON.stringify(fix.messages[0].content)).toContain("The price wraps at 360px.");
    expect(taken()).toBe(2);
  });

  it("keeps the review to the diff when the look isn't asked for", async () => {
    const provider = lookingTeam(["VERDICT: APPROVE"]);
    const { result } = await run(provider, false);

    expect(result.status).toBe("ready");
    expect(images(provider.requests.find((r) => roleOf(r) === "reviewer")!)).toBe(0);
  });
});

describe("a review that couldn't see the change", () => {
  const shots = (dir: string, drawn?: string): Comparison => ({
    pages: [
      {
        path: "/",
        shots: [360, 1280].map((width) => ({
          width,
          before: shot(dir, `before-${width}.png`, drawn),
          after: shot(dir, `after-${width}.png`, drawn),
        })),
      },
    ],
  });

  /** A thread that changes a stylesheet, whose reviewer answers `verdict`. Build opens no page itself. */
  async function styled(
    verdict: string | ((request: ModelRequest) => string),
    look: (pages: string[], dir: string) => Promise<Comparison>,
    more: { file?: string; files?: Record<string, string> } = {},
  ) {
    const file = more.file ?? "src/app.css";
    const root = tempRepo({ [file]: "a {}\n", ...more.files });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shoji-look-"));
    const asked: string[][] = [];
    const events: RuntimeEvent[] = [];
    const provider = new ScriptedProvider((request) => {
      const last = request.messages[request.messages.length - 1];
      const answered = Array.isArray(last.content) && last.content.some((b) => b.type === "tool_result");
      if (roleOf(request) === "builder" && !answered)
        return reply([{ tool: "write_file", input: { path: file, content: "a { color: red }\n" } }]);
      if (roleOf(request) !== "reviewer") return reply([{ text: "Done.\nFILES: src/app.css" }]);
      return reply([{ text: typeof verdict === "string" ? verdict : verdict(request) }]);
    });
    const result = await runThread({
      task: "Make the links red",
      stack: STACKS.balanced,
      provider,
      workspace: new Workspace(root),
      checks: [],
      cap: 1,
      emit: (e) => events.push(e),
      look: (pages) => {
        asked.push(pages);
        return look(pages, dir);
      },
    });
    const reviews = provider.requests.filter((r) => roleOf(r) === "reviewer");
    return { result, events, asked, reviews };
  }

  it("opens the front page itself when a visual change went unopened, and says it's doing so", async () => {
    const { result, asked, events, reviews } = await styled("VERDICT: APPROVE\nSEEN: yes\nLOOK: 9/10", async (_, dir) => shots(dir));
    expect(asked).toEqual([["/"]]);
    expect(images(reviews[0])).toBe(4);
    expect(events).toContainEqual({ type: "doing", step: "review", what: "opening", at: expect.any(Number) });
    expect(result.status).toBe("ready");
    expect(result.unseen).toBeUndefined();
    expect(result.review).toBe("VERDICT: APPROVE\nSEEN: yes\nLOOK: 9/10");
  });

  it("opens nothing for a change no page shows", async () => {
    const { result, asked } = await styled("VERDICT: APPROVE", async (_, dir) => shots(dir), { file: "src/server.ts" });
    expect(asked).toEqual([]);
    expect(result.unseen).toBeUndefined();
  });

  it("keeps the review's reason, drops a score for a look it didn't see, and starts no fix round over it", async () => {
    const { result, reviews } = await styled(
      "VERDICT: APPROVE\nLOOK: 8/10\nSEEN: no, the page never got past its loading screen\nThe code is right.",
      async (_, dir) => shots(dir),
    );
    expect(result.status).toBe("ready");
    expect(result.unseen).toBe("The page never got past its loading screen.");
    expect(result.review).toBe("VERDICT: APPROVE\nSEEN: no, The page never got past its loading screen.\nThe code is right.");
    expect(reviews).toHaveLength(1);
  });

  it("doesn't take the review's word for it when the pages came out exactly as they were", async () => {
    const { result, reviews } = await styled("VERDICT: APPROVE\nSEEN: yes\nLOOK: 8/10", async (_, dir) => shots(dir, "Loading apps 0%"));
    // One picture of each width, not the same one twice.
    expect(images(reviews[0])).toBe(2);
    expect(JSON.stringify(reviews[0].messages[0].content)).toContain("exactly the same before and after");
    expect(result.unseen).toBe(LOOKED_THE_SAME);
    expect(result.review).not.toContain("LOOK:");
  });

  it("says a desktop app was only opened in a browser", async () => {
    const { result, reviews } = await styled("VERDICT: APPROVE\nSEEN: no, it was still loading.", async (_, dir) => shots(dir), {
      files: { "src-tauri/tauri.conf.json": "{}" },
    });
    expect(JSON.stringify(reviews[0].messages[0].content)).toContain("desktop app built with Tauri");
    expect(result.unseen).toBe("It was still loading. Shoji can only open a desktop app's page in a browser for now.");
  });

  it("says why when the app couldn't be opened, and still judges the code", async () => {
    const { result, reviews } = await styled("VERDICT: APPROVE", async () => ({
      pages: [],
      problem: "Couldn't show the pages as they are now: npm run dev ended (exit code 1) before it served a page:\nboom",
    }));
    expect(result.status).toBe("ready");
    expect(result.unseen).toMatch(/^Couldn't show the pages as they are now: npm run dev ended/);
    expect(result.review).toMatch(/^VERDICT: APPROVE\nSEEN: no, /);
    expect(images(reviews[0])).toBe(0);
  });

  it("reviews the code alone when its model takes no pictures", async () => {
    const { result, reviews } = await styled(
      (request) => {
        if (images(request)) throw new Error("this model is missing data required for image input");
        return "VERDICT: APPROVE";
      },
      async (_, dir) => shots(dir),
    );
    expect(reviews).toHaveLength(2);
    expect(result.status).toBe("ready");
    expect(result.unseen).toBe("The model on the Review step couldn't read the pictures.");
  });

  it("passes on errors the page only reports since the change", async () => {
    const { reviews } = await styled("VERDICT: APPROVE\nSEEN: yes\nLOOK: 9/10", async (_, dir) => {
      const compared = shots(dir);
      return { pages: [{ ...compared.pages[0], errors: ["Uncaught: evil is not defined"] }] };
    });
    expect(JSON.stringify(reviews[0].messages[0].content)).toContain("Uncaught: evil is not defined");
  });

  it("reads the SEEN line however a model marks it up", () => {
    expect(unseenIn("VERDICT: APPROVE\n**SEEN: no** — blank page")).toBe("Blank page.");
    expect(unseenIn("VERDICT: APPROVE\nSEEN: No")).toBe("The pages it was shown don't show the change.");
    expect(unseenIn("VERDICT: APPROVE\nSEEN: yes, nothing is off")).toBeUndefined();
    expect(unseenIn("VERDICT: APPROVE")).toBeUndefined();
    expect(holdToSeen("VERDICT: APPROVE\nSEEN: yes\nLOOK: 6/10", undefined)).toMatch(/^VERDICT: FIX/);
  });
});

describe("which pages a change shows on", () => {
  const diff = (...files: string[]) => files.map((f) => `diff --git a/${f} b/${f}\n`).join("");
  const project = (pkg: object) => tempRepo({ "package.json": JSON.stringify(pkg) });

  it("is the front page for a visual file, and none for tests, docs or a server's code", () => {
    const root = project({});
    expect(pagesFor(root, diff("src/Button.tsx"))).toEqual(["/"]);
    expect(pagesFor(root, diff("src/pages/Pricing.tsx"))).toEqual(["/"]);
    expect(pagesFor(root, diff("src/Button.test.tsx", "README.md", "src/api.ts"))).toEqual([]);
  });

  it("is the page's own address where the framework names pages by their files", () => {
    const next = project({ dependencies: { next: "16" } });
    expect(pagesFor(next, diff("app/(shop)/pricing/page.tsx", "app/globals.css"))).toEqual(["/pricing"]);
    expect(pagesFor(next, diff("app/page.tsx"))).toEqual(["/"]);
    expect(pagesFor(next, diff("app/blog/[slug]/page.tsx"))).toEqual(["/"]);
    expect(pagesFor(next, diff("pages/docs/index.tsx"))).toEqual(["/docs"]);
    expect(pagesFor(project({ devDependencies: { astro: "6" } }), diff("src/pages/about.astro"))).toEqual(["/about"]);
    expect(pagesFor(project({ devDependencies: { "@sveltejs/kit": "3" } }), diff("src/routes/+page.svelte"))).toEqual(["/"]);
  });

  it("knows a dev command the project has no script for, and a desktop app", () => {
    const root = project({ scripts: { dev: "vite" } });
    expect(canServe(root, "npm run dev")).toBe(true);
    expect(canServe(root, "pnpm dev")).toBe(true);
    expect(canServe(root, "npm run start")).toBe(false);
    expect(canServe(root, "node server.js")).toBe(true);
    expect(desktopApp(root)).toBeUndefined();
    expect(desktopApp(project({ devDependencies: { electron: "42" } }))).toBe("Electron");
  });
});
