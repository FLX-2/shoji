import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { RuntimeEvent } from "../src/events";
import { BudgetExceeded, Meter } from "../src/meter";
import { Claims, lightSeat, needsIn, partsOf } from "../src/parts";
import { runThread, type ThreadInput } from "../src/pipeline";
import type { ModelRequest } from "../src/provider";
import { STACKS } from "../src/stack";
import { SteerBox } from "../src/steer";
import { Workspace } from "../src/workspace";
import { reply, roleOf, ScriptedProvider, tempRepo } from "./helpers";

const PLAN = `Prices get a cache and the page gets a badge.
1. src/rates.js exports getRate(code).
2. src/badge.js exports badge(rate).
DONE WHEN: the tests pass.
PARTS:
- Keep the rates | src/rates.js, test/rates.test.js | full
- Show a badge | \`src/badge.js\` | light`;

describe("a plan's parts", () => {
  it("reads each part's name, files and weight, and gives back the plan without them", () => {
    const { plan, parts } = partsOf(PLAN);
    expect(plan.endsWith("DONE WHEN: the tests pass.")).toBe(true);
    expect(parts).toEqual([
      { name: "Keep the rates", files: ["src/rates.js", "test/rates.test.js"], light: false },
      { name: "Show a badge", files: ["src/badge.js"], light: true },
    ]);
  });

  it("reads them however the planner dresses them, and keeps what comes after", () => {
    const { plan, parts } = partsOf("Do it.\n\n**PARTS:**\n1. **Styles** | ./src/a.css | Light\n2. Logic | src\\\\b.ts | full\n\nDONE WHEN: it works.");
    expect(parts.map((p) => [p.name, p.files, p.light])).toEqual([
      ["Styles", ["src/a.css"], true],
      ["Logic", ["src/b.ts"], false],
    ]);
    expect(plan).toBe("Do it.\n\nDONE WHEN: it works.");
  });

  it("joins parts that share a file or a folder, and leaves one builder when fewer than two are left", () => {
    expect(partsOf("PARTS:\n- A | src/a.ts, src/b.ts | light\n- B | src/b.ts | full\n- C | src/c.ts | light").parts).toEqual([
      { name: "A", files: ["src/a.ts", "src/b.ts"], light: false },
      { name: "C", files: ["src/c.ts"], light: true },
    ]);
    expect(partsOf("PARTS:\n- A | src/ui/ | full\n- B | src/ui/b.ts | full").parts).toEqual([]);
    expect(partsOf("PARTS:\n- A | src/a.ts | full").parts).toEqual([]);
    expect(partsOf("PARTS: none needed here").parts).toEqual([]);
    expect(partsOf("Nothing of the sort.").parts).toEqual([]);
    // Outside the project isn't a file any builder can have.
    expect(partsOf("PARTS:\n- A | ../a.ts | full\n- B | b.ts | full").parts).toEqual([]);
  });

  it("gives a file nobody listed to the first who writes it", () => {
    const claims = new Claims(partsOf(PLAN).parts);
    expect(claims.other(0, "src/rates.js")).toBeUndefined();
    expect(claims.other(1, "./src/rates.js")).toBe("Keep the rates");
    expect(claims.other(1, "src/new.js")).toBeUndefined();
    expect(claims.other(0, "src/new.js")).toBe("Show a badge");
  });

  it("reads what a builder needs from another, and nothing from one that needs nothing", () => {
    expect(needsIn("Done.\n\n**NEEDS:** src/a.ts has to export b.")).toBe("src/a.ts has to export b.");
    expect(needsIn("Done.\n\nNEEDS: none")).toBeUndefined();
    expect(needsIn("Done.\nNEEDS: None from other files.")).toBeUndefined();
    expect(needsIn("It needs: care")).toBeUndefined();
  });

  it("puts a light part on Scout's model only when that costs less", () => {
    expect(lightSeat(STACKS.balanced)).toEqual({ model: "claude-haiku-5-5", effort: "medium" });
    expect(lightSeat(STACKS.opus)).toEqual(STACKS.opus.build);
  });
});

const roots: string[] = [];
afterEach(() => roots.splice(0).forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

const CHECK = `node -e "const r=require('fs').readFileSync;process.exit(r('src/rates.js','utf8').includes('getRate')&&r('src/badge.js','utf8').includes('badge(')?0:1)"`;
const task = (request: ModelRequest) => JSON.stringify(request.messages[0].content);
const answered = (request: ModelRequest) => request.messages.some((m) => Array.isArray(m.content) && m.content.some((b) => b.type === "tool_result"));

function start(provider: ScriptedProvider, more: Partial<ThreadInput> = {}) {
  const root = tempRepo({ "src/rates.js": "// rates\n", "src/badge.js": "// badge\n" });
  roots.push(root);
  const events: RuntimeEvent[] = [];
  const run = runThread({
    task: "Keep the rates and show a badge",
    stack: STACKS.balanced,
    provider,
    workspace: new Workspace(root),
    checks: [CHECK],
    cap: 5,
    emit: (e) => events.push(e),
    parts: true,
    ...more,
  });
  return { root, events, run };
}

/** A team whose planner splits the work. `part` answers for each builder, by the part it was given. */
const team = (part: (which: "rates" | "badge" | "whole", request: ModelRequest) => ReturnType<typeof reply>, plan = PLAN) =>
  new ScriptedProvider((request) => {
    switch (roleOf(request)) {
      case "scout":
        return reply([{ text: "TITLE: Rates\nFILES: src/rates.js" }]);
      case "planner":
        return reply([{ text: plan }]);
      case "builder": {
        const said = task(request);
        return part(said.includes("Build only your part: Keep the rates") ? "rates" : said.includes("Build only your part: Show a badge") ? "badge" : "whole", request);
      }
      default:
        return reply([{ text: "VERDICT: APPROVE" }]);
    }
  });

const write = (file: string, content: string) => reply([{ tool: "write_file", input: { path: file, content } }]);
const good = (which: string, request: ModelRequest) =>
  answered(request)
    ? reply([{ text: which === "rates" ? "Rates are kept." : "The badge shows." }])
    : which === "rates"
      ? write("src/rates.js", "export const getRate = 1;\n")
      : write("src/badge.js", "export function badge() {}\n");

describe("building a plan's parts at once", () => {
  it("gives each builder its own part and model, checks once, and reviews the whole", async () => {
    const provider = team(good);
    const { events, run } = start(provider);
    const result = await run;
    expect(result.status).toBe("ready");
    expect(events.find((e) => e.type === "parts")).toEqual({
      type: "parts",
      step: "build",
      parts: [
        { step: "part-1", name: "Keep the rates", files: ["src/rates.js", "test/rates.test.js"], model: "claude-sonnet-5-6" },
        { step: "part-2", name: "Show a badge", files: ["src/badge.js"], model: "claude-haiku-5-5" },
      ],
    });
    // Both are at work before either has finished.
    const order = events.filter((e) => e.type === "tool" || e.type === "part").map((e) => `${e.type} ${e.step}`);
    expect(order.slice(0, 2)).toEqual(["tool part-1", "tool part-2"]);
    const builders = provider.requests.filter((r) => roleOf(r) === "builder");
    expect(builders).toHaveLength(4);
    // They can write, and run nothing.
    expect(builders[0].tools!.map((t) => t.name)).toContain("write_file");
    expect(builders[0].tools!.map((t) => t.name)).not.toContain("run_command");
    expect(task(builders[0])).not.toContain("PARTS:");
    // Once before the work, on the project as it was, and once after it.
    expect(events.filter((e) => e.type === "command" && e.status === "running" && !e.before)).toHaveLength(1);
    expect(events.filter((e) => e.type === "checks")).toHaveLength(1);
    const review = provider.requests.find((r) => roleOf(r) === "reviewer")!;
    expect(task(review)).toContain("**Keep the rates.** Rates are kept.");
    expect(task(review)).toContain("getRate");
    expect(task(review)).toContain("badge()");
    expect(result.costByRole.build).toBeGreaterThan(0);
  });

  it("keeps a builder out of another's file, and has what it still needs tied up after", async () => {
    let refused = "";
    const provider = team((which, request) => {
      if (which === "whole") return answered(request) ? reply([{ text: "Tied up." }]) : write("src/rates.js", "export const getRate = 2;\n");
      if (which === "badge") {
        if (!answered(request)) return write("src/rates.js", "mine now\n");
        refused ||= JSON.stringify(request.messages.at(-1));
        return request.messages.length < 5
          ? write("src/badge.js", "export function badge() {}\n")
          : reply([{ text: "The badge shows.\n\nNEEDS: src/rates.js has to export getRate twice." }]);
      }
      return good(which, request);
    });
    const { root, events, run } = start(provider);
    const result = await run;
    expect(refused).toContain('belongs to the builder of \\"Keep the rates\\"');
    expect(result.status).toBe("ready");
    expect(events.flatMap((e) => (e.type === "step" && e.status === "running" ? [e.step] : []))).toEqual(["scout", "plan", "build", "join", "review"]);
    expect(fs.readFileSync(path.join(root, "src/rates.js"), "utf8")).toContain("getRate = 2");
    const join = provider.requests.find((r) => roleOf(r) === "builder" && task(r).includes("still loose"))!;
    expect(task(join)).toContain("Show a badge needs: src/rates.js has to export getRate twice.");
    expect(events.find((e) => e.type === "part" && e.step === "part-2")).toMatchObject({ output: "The badge shows." });
  });

  it("builds a plan the person approved in its parts too, and with one builder when it's turned off", async () => {
    const split = start(team(good), { approved: PLAN });
    await split.run;
    expect(split.events.some((e) => e.type === "parts")).toBe(true);

    const provider = team((_, request) => (answered(request) ? reply([{ text: "Done." }]) : write("src/rates.js", "getRate\n")));
    const one = start(provider, { approved: PLAN, parts: false, checks: [] });
    expect((await one.run).status).toBe("ready");
    expect(one.events.some((e) => e.type === "parts")).toBe(false);
    expect(task(provider.requests[0])).not.toContain("PARTS:");
  });

  it("tells the planner about parts only when it may split", async () => {
    const systems = async (more: Partial<ThreadInput>) => {
      const provider = team(good);
      await start(provider, { planOnly: true, ...more }).run;
      return provider.requests.find((r) => roleOf(r) === "planner")!.system;
    };
    expect(await systems({})).toContain("PARTS:");
    expect(await systems({ parts: false })).not.toContain("PARTS:");
  });

  it("tells every builder what the person writes", async () => {
    const box = new SteerBox();
    const provider = team((which, request) => {
      if (!answered(request)) box.add(which === "rates" ? "Use tabs" : "");
      return good(which, request);
    });
    const { events, run } = start(provider, { steering: box });
    await run;
    expect(events.filter((e) => e.type === "steered")).toEqual([{ type: "steered", step: "build", said: "Use tabs" }]);
    const heard = provider.requests.filter((r) => roleOf(r) === "builder" && JSON.stringify(r.messages).includes("Use tabs"));
    expect(new Set(heard.map((r) => (task(r).includes("only your part: Keep") ? "rates" : "badge"))).size).toBe(2);
  });

  it("keeps what the others made when one can't go on", async () => {
    const provider = team((which, request) => {
      if (which === "badge") throw new Error("The connection dropped.");
      return good(which, request);
    });
    const { root, events, run } = start(provider);
    const result = await run;
    expect(result).toMatchObject({ status: "failed", reason: "The connection dropped." });
    expect(fs.readFileSync(path.join(root, "src/rates.js"), "utf8")).toContain("getRate");
    expect(events.filter((e) => e.type === "part")).toHaveLength(2);
  });
});

describe("the cap, with several builders at once", () => {
  const ask = (): ModelRequest => ({ model: "claude-sonnet-5-6", effort: "medium", system: "You are the builder.", messages: [{ role: "user", content: "Go." }], maxTokens: 16_000 });

  it("holds a call back until another says what it cost, rather than let the two pass the limit", async () => {
    // A whole answer can cost $0.16 on Sonnet, so $0.25 has room for one at its worst.
    let out = 0;
    let most = 0;
    const provider = {
      send: async () => {
        most = Math.max(most, ++out);
        await new Promise((r) => setTimeout(r, 5));
        out--;
        return reply([{ text: "Done." }]);
      },
    };
    const meter = new Meter(provider, () => {}, 0.25);
    await Promise.all(["part-1", "part-2", "part-3"].map((step) => meter.send("build", step, ask())));
    expect(most).toBe(1);
    expect(meter.calls).toHaveLength(3);
    const roomy = new Meter(provider, () => {}, 1);
    most = 0;
    await Promise.all(["part-1", "part-2", "part-3"].map((step) => roomy.send("build", step, ask())));
    expect(most).toBe(3);
  });

  it("stops the ones that waited when there's no room left after all", async () => {
    const provider = { send: async () => reply([{ text: "Done." }], { output_tokens: 15_000 }) };
    const meter = new Meter(provider, () => {}, 0.18);
    const ended = await Promise.allSettled(["part-1", "part-2"].map((step) => meter.send("build", step, ask())));
    expect(ended.map((e) => e.status)).toEqual(["fulfilled", "rejected"]);
    expect((ended[1] as PromiseRejectedResult).reason).toBeInstanceOf(BudgetExceeded);
    expect(meter.spent).toBeLessThanOrEqual(0.18);
  });
});
