// @vitest-environment node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CARRY_ON, MAX_TOKENS } from "../src/agent";
import type { RuntimeEvent } from "../src/events";
import { commandEnv, runCommand } from "../src/commands";
import { KEY_ENV } from "../src/connect";
import { LEAST_OUTPUT } from "../src/meter";
import { costOf } from "../src/models";
import { runThread } from "../src/pipeline";
import { defaultChecks } from "../src/project";
import { AnthropicProvider, RouteLimitError, type ModelProvider } from "../src/provider";
import { STACKS } from "../src/stack";
import { runTool } from "../src/tools";
import { Workspace } from "../src/workspace";
import { CHECK, reply, roleOf, ScriptedProvider, team, tempRepo, UNBROKEN } from "./helpers";

const usage = (u: object) => ({ input_tokens: 0, output_tokens: 0, ...u }) as Parameters<typeof costOf>[1];

describe("cost", () => {
  it("prices input, output and cache at the listed rates", () => {
    // Opus: 1M in at $4, 100k out at $20/M, 1M cache reads at $0.20, 100k cache writes at 1.25 x $4.
    const cost = costOf(
      "claude-opus-5-5",
      usage({ input_tokens: 1e6, output_tokens: 1e5, cache_read_input_tokens: 1e6, cache_creation_input_tokens: 1e5 }),
    );
    expect(cost).toBeCloseTo(4 + 2 + 0.2 + 0.5);
  });
});

describe("workspace and tools", () => {
  const root = tempRepo({ "src/a.ts": "export const a = 1;\nexport const b = 1;\n", "node_modules/x/index.js": "" });
  const ws = new Workspace(root);

  it("refuses paths outside the project or in skipped folders", () => {
    expect(runTool(ws, "read_file", { path: "../../etc/passwd" })).toMatch(/outside the project/);
    expect(runTool(ws, "read_file", { path: "/etc/passwd" })).toMatch(/outside the project/);
    expect(runTool(ws, "write_file", { path: "node_modules/x/index.js", content: "" })).toMatch(/doesn't touch/);
    expect(runTool(ws, "write_file", { path: ".git/config", content: "" })).toMatch(/doesn't touch/);
  });

  it("refuses a symlink that leads out of the project", () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "shoji-outside-"));
    fs.writeFileSync(path.join(outside, "secret.txt"), "secret");
    const link = path.join(root, "escape");
    // A junction on Windows, which needs no admin rights; the type is ignored elsewhere.
    fs.symlinkSync(outside, link, "junction");
    expect(runTool(ws, "read_file", { path: "escape/secret.txt" })).toMatch(/outside the project/);
    fs.unlinkSync(link);
  });

  it("lists, searches and edits files", () => {
    expect(runTool(ws, "list_files", { path: "." })).toBe("src/a.ts");
    expect(runTool(ws, "search", { pattern: "const b" })).toBe("src/a.ts:2: export const b = 1;");
    expect(runTool(ws, "replace_in_file", { path: "src/a.ts", old_text: "= 1", new_text: "= 2" })).toMatch(
      /2 times/,
    );
    expect(runTool(ws, "replace_in_file", { path: "src/a.ts", old_text: "b = 1", new_text: "b = 2" })).toBe(
      "Replaced.",
    );
    expect(fs.readFileSync(path.join(root, "src/a.ts"), "utf8")).toContain("b = 2");
  });

  it("edits a file with Windows line endings from text read without them, and keeps the endings", () => {
    const at = path.join(root, "src/windows.ts");
    fs.writeFileSync(at, "one\r\ntwo\r\nthree\r\n");
    expect(runTool(ws, "read_file", { path: "src/windows.ts" })).not.toContain("\r");
    expect(runTool(ws, "replace_in_file", { path: "src/windows.ts", old_text: "one\ntwo", new_text: "one\nand\ntwo" })).toBe("Replaced.");
    expect(fs.readFileSync(at, "utf8")).toBe("one\r\nand\r\ntwo\r\nthree\r\n");
    expect(runTool(ws, "write_file", { path: "src/windows.ts", content: "a\nb\n" })).toBe("Written.");
    expect(fs.readFileSync(at, "utf8")).toBe("a\r\nb\r\n");
    // A new file, and one with plain endings, are written as given.
    runTool(ws, "write_file", { path: "src/plain.ts", content: "a\nb\n" });
    expect(fs.readFileSync(path.join(root, "src/plain.ts"), "utf8")).toBe("a\nb\n");
    fs.rmSync(at);
    fs.rmSync(path.join(root, "src/plain.ts"));
  });
});

describe("project commands", () => {
  it("never pass the API key to the project's scripts", async () => {
    const env = commandEnv({ PATH: "/bin", SHOJI_API_KEY: "sk-1", ANTHROPIC_API_KEY: "sk-2", HOME: "/h" });
    expect(env).toEqual({ PATH: "/bin", HOME: "/h", CI: "1", FORCE_COLOR: "0" });

    // Every provider's key, under each name it can reach the runtime by, and the ChatGPT sign-in.
    const names = [...Object.values(KEY_ENV).flat(), "SHOJI_CHATGPT_TOKEN", "SHOJI_CHATGPT_EXPIRES"];
    expect(names.length).toBeGreaterThan(8);
    const all = commandEnv({ PATH: "/bin", ...Object.fromEntries(names.map((name) => [name, "secret"])) });
    expect(all).toEqual({ PATH: "/bin", CI: "1", FORCE_COLOR: "0" });

    const saved = process.env.SHOJI_API_KEY;
    process.env.SHOJI_API_KEY = "sk-test-not-real";
    try {
      const root = tempRepo({ "a.txt": "" });
      const result = await runCommand(root, `node -e "process.stdout.write(String(process.env.SHOJI_API_KEY))"`);
      expect(result.output).toBe("undefined");
    } finally {
      if (saved === undefined) delete process.env.SHOJI_API_KEY;
      else process.env.SHOJI_API_KEY = saved;
    }
  });
});

describe("default checks", () => {
  it("uses the project's own scripts with its package manager", () => {
    const root = tempRepo({
      "package.json": JSON.stringify({ scripts: { test: "vitest", build: "vite build", typecheck: "tsc" } }),
      "pnpm-lock.yaml": "",
    });
    expect(defaultChecks(root)).toEqual(["pnpm run typecheck", "pnpm run test"]);
  });
});


async function run(provider: ModelProvider, cap = 1, changes?: { plan: string; notes: string }, checks = [CHECK]) {
  const root = tempRepo({ "src/hello.js": "export default 'hello';\n" });
  const events: RuntimeEvent[] = [];
  const result = await runThread({
    task: "Make the greeting say hello to Shoji.",
    stack: STACKS.balanced,
    provider,
    workspace: new Workspace(root),
    checks,
    cap,
    changes,
    emit: (e) => events.push(e),
  });
  return { result, events, root };
}

describe("thread pipeline", () => {
  it("routes each role to its model and finishes ready", async () => {
    const provider = team(() => true);
    const { result, events } = await run(provider);

    expect(result.status).toBe("ready");
    expect(result.diff).toContain("+export default 'hello, shoji';");
    expect(result.escalated).toBe(false);
    const models = Object.fromEntries(provider.requests.map((r) => [roleOf(r), r.model]));
    expect(models).toEqual({
      scout: "claude-haiku-5-5",
      planner: "claude-opus-5-5",
      builder: "claude-sonnet-5-5",
      reviewer: "claude-haiku-5-5",
    });
    const steps = events.flatMap((e) => (e.type === "step" && e.status === "running" ? [e.step] : []));
    expect(steps).toEqual(["scout", "plan", "build", "review"]);
    const calls = events.filter((e) => e.type === "call");
    expect(calls).toHaveLength(provider.requests.length);
    expect(result.cost).toBeGreaterThan(0);
    expect(result.cost).toBeCloseTo(Object.values(result.costByRole).reduce((a, b) => a + b, 0));
  });

  it("reports each tool call and what each step wrote", async () => {
    const { events } = await run(team(() => true));

    const tools = events.flatMap((e) => (e.type === "tool" ? [`${e.step} ${e.tool} ${e.target}`] : []));
    expect(tools).toEqual(["scout read_file src/hello.js", "build write_file src/hello.js"]);
    const outputs = Object.fromEntries(events.flatMap((e) => (e.type === "step" && e.status === "done" ? [[e.step, e.output]] : [])));
    expect(outputs.plan).toMatch(/^Change the greeting/);
    expect(outputs.review).toBe("VERDICT: APPROVE");
  });

  it("builds requested changes on the earlier plan, without scouting or planning again", async () => {
    const provider = team(() => true);
    const { result, events } = await run(provider, 1, { plan: "Change the greeting.", notes: "Say hello to Shoji." });

    expect(result.status).toBe("ready");
    expect(result.plan).toBe("Change the greeting.");
    const steps = events.flatMap((e) => (e.type === "step" && e.status === "running" ? [e.step] : []));
    expect(steps).toEqual(["changes", "review"]);
    const build = provider.requests.find((r) => roleOf(r) === "builder")!;
    expect(build.messages[0].content).toContain("asked for these changes:\nSay hello to Shoji.");
    // The thread's task can be a question answered long ago, and undone work leaves no trace in the diff.
    expect(build.messages[0].content).toContain("Do what the person asked for last");
    const review = provider.requests.find((r) => roleOf(r) === "reviewer")!;
    expect(review.messages[0].content).toContain("that is how a finished removal looks");
  });

  it("doesn't tell Review a missing removal is finished once the thread has committed", async () => {
    const root = tempRepo({ "src/hello.js": "export default 'hello';\n" });
    const git = (...args: string[]) =>
      spawnSync("git", ["-c", "user.name=test", "-c", "user.email=test@example.com", ...args], { cwd: root });
    git("checkout", "-q", "-b", "shoji/greeting");
    fs.writeFileSync(path.join(root, "src/hello.js"), "export default 'hello!';\n");
    git("commit", "-q", "-a", "-m", "Louder");
    const provider = team(() => true);
    await runThread({
      task: "Make the greeting louder.",
      stack: STACKS.balanced,
      provider,
      workspace: new Workspace(root),
      checks: [CHECK],
      cap: 1,
      changes: { plan: "Add a mark.", notes: "Take the mark out again and greet Shoji." },
      emit: () => {},
    });
    const review = provider.requests.find((r) => roleOf(r) === "reviewer")!;
    expect(review.messages[0].content).toContain("Take the mark out again");
    expect(review.messages[0].content).not.toContain("that is how a finished removal looks");
  });

  it("moves the build up to the plan model after checks fail twice", async () => {
    // Only the plan model writes a passing build.
    const provider = team((request) => request.model === "claude-opus-5-5");
    const { result, events } = await run(provider, 1, undefined, [UNBROKEN]);

    expect(result.status).toBe("ready");
    expect(result.escalated).toBe(true);
    const escalation = events.find((e) => e.type === "escalate");
    expect(escalation).toMatchObject({ from: "claude-sonnet-5-5", to: "claude-opus-5-5" });
    const builders = provider.requests.filter((r) => roleOf(r) === "builder").map((r) => r.model);
    expect(builders).toContain("claude-opus-5-5");
    expect(builders.filter((m) => m === "claude-sonnet-5-5").length).toBeGreaterThan(0);
  });

  it("reports needs-work when the reviewer keeps asking for fixes", async () => {
    const { result } = await run(team(() => true, "VERDICT: FIX\n1. Say it louder."));
    expect(result.status).toBe("needs-work");
    expect(result.review).toMatch(/^VERDICT: FIX/);
  });

  it("shows a friendly message when Anthropic rejects the API key", async () => {
    const server = http.createServer((_req, res) => {
      res.writeHead(401, { "content-type": "application/json" });
      res.end('{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}');
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const { port } = server.address() as { port: number };
      const { result } = await run(new AnthropicProvider("bad-key", `http://127.0.0.1:${port}`));
      expect(result.status).toBe("failed");
      expect(result.reason).toBe("Anthropic didn't accept your API key. Check it in Settings.");
      expect(result.reason).not.toContain("authentication_error");
    } finally {
      server.close();
    }
  });

  it("stops when a free tier runs out, and says whose it was and when it lifts", async () => {
    const resetsAt = Date.UTC(2026, 10, 25, 8);
    const scripted = team(() => true);
    const limited: ModelProvider = {
      send: (request) =>
        roleOf(request) === "planner"
          ? Promise.reject(new RouteLimitError("Gemini's free tier has reached its limit for today.", "gemini", resetsAt))
          : scripted.send(request),
    };
    const { result } = await run(limited);
    expect(result.status).toBe("stopped");
    expect(result.reason).toBe("Gemini's free tier has reached its limit for today.");
    expect(result.limit).toEqual({ provider: "gemini", resetsAt });
  });

  it("stops before a call could pass the cap, and never goes over it", async () => {
    const cap = 0.05; // Enough for the scout, but the planner couldn't write 4k tokens of Opus, $0.08.
    const provider = team(() => true);
    const { result } = await run(provider, cap);

    expect(result.status).toBe("stopped");
    expect(result.reason).toMatch(/limit/);
    expect(result.cost).toBeLessThanOrEqual(cap);
    expect(provider.requests.every((r) => roleOf(r) === "scout")).toBe(true);
  });

  it("stops after the plan when asked, then builds the plan the person approved", async () => {
    const root = tempRepo({ "src/hello.js": "export default 'hello';\n" });
    const go = (provider: ModelProvider, extra: object) =>
      runThread({
        task: "Make the greeting say hello to Shoji.",
        stack: STACKS.balanced,
        provider,
        workspace: new Workspace(root),
        checks: [CHECK],
        cap: 1,
        emit: () => {},
        ...extra,
      });

    const planning = team(() => true);
    const planned = await go(planning, { planOnly: true });
    expect(planned.status).toBe("planned");
    expect(planned.plan).toContain("hello, shoji");
    expect(planned.diff).toBe("");
    expect(planning.requests.map(roleOf)).toEqual(["scout", "scout", "planner"]);

    const replanning = team(() => true);
    await go(replanning, { planOnly: true, replan: { plan: planned.plan, notes: "Use an exclamation mark." } });
    const replan = JSON.stringify(replanning.requests.find((r) => roleOf(r) === "planner")!.messages);
    expect(replan).toContain("An earlier plan for this task");
    expect(replan).toContain("Use an exclamation mark.");

    const building = team(() => true);
    const built = await go(building, { approved: "Say hello to Shoji, exactly as approved." });
    expect(built.status).toBe("ready");
    expect(built.plan).toBe("Say hello to Shoji, exactly as approved.");
    expect(building.requests.some((r) => roleOf(r) === "scout" || roleOf(r) === "planner")).toBe(false);
    expect(JSON.stringify(building.requests[0].messages)).toContain("exactly as approved");
  });

  it("builds the approved plan again from nothing, and reviews the work again on its own", async () => {
    const root = tempRepo({ "src/hello.js": "export default 'hello';\n" });
    const go = (provider: ModelProvider, extra: object, emit: (e: RuntimeEvent) => void = () => {}) =>
      runThread({
        task: "Make the greeting say hello to Shoji.",
        stack: STACKS.balanced,
        provider,
        workspace: new Workspace(root),
        checks: [CHECK],
        cap: 1,
        emit,
        ...extra,
      });
    await go(team(() => true), { approved: "Say hello to Shoji." });
    fs.writeFileSync(path.join(root, "stray.txt"), "left over from the first build");
    fs.writeFileSync(path.join(root, "src/hello.js"), "export default 'hello, shoji, half done';\n");

    const rebuilt = await go(team(() => true), { approved: "Say hello to Shoji.", fresh: true });
    expect(rebuilt.status).toBe("ready");
    expect(fs.existsSync(path.join(root, "stray.txt"))).toBe(false);
    // The check failed again before the build, so the work was gone before it started.
    expect(rebuilt.failingBefore).toEqual([CHECK]);
    // Git on Windows may put the file back with Windows line endings, and the build keeps those.
    const hello = fs.readFileSync(path.join(root, "src/hello.js"), "utf8");
    expect(hello.replace(/\r\n/g, "\n")).toBe("export default 'hello, shoji';\n");

    const reviewing = team(() => true, "VERDICT: REQUEST CHANGES\n\nSay why it's Shoji.");
    const events: RuntimeEvent[] = [];
    const reviewed = await go(reviewing, { reviewAgain: { plan: "Say hello to Shoji." } }, (e) => events.push(e));
    expect(reviewing.requests.map(roleOf)).toEqual(["reviewer"]);
    expect(JSON.stringify(reviewing.requests[0].messages)).toContain("hello, shoji");
    expect(reviewed.status).toBe("needs-work");
    expect(reviewed.plan).toBe("Say hello to Shoji.");
    expect(reviewed.review).toContain("Say why it's Shoji.");
    expect(events.find((e) => e.type === "checks")).toMatchObject({ step: "review", results: [{ ok: true }] });
    expect(fs.readFileSync(path.join(root, "src/hello.js"), "utf8")).toBe(hello);

    // What the person asked the review to look at reaches it.
    const asking = team(() => true);
    await go(asking, { reviewAgain: { plan: "Say hello to Shoji.", notes: "Is the comma right?" } });
    expect(JSON.stringify(asking.requests[0].messages)).toContain("The person asked for this review:\\nIs the comma right?");
  });

  it("says when a check can't run at all, and spends nothing trying to fix it", async () => {
    const provider = team(() => true);
    const { result, events } = await run(provider, 1, undefined, ["shoji-no-such-program --version"]);

    expect(result.status).toBe("needs-work");
    expect(result.reason).toMatch(/couldn't run shoji-no-such-program --version: shoji-no-such-program isn't on this computer/);
    expect(result.checks[0].missing).toBe(true);
    expect(result.escalated).toBe(false);
    expect(events.some((e) => e.type === "step" && e.step.startsWith("fix"))).toBe(false);
    expect(provider.requests.filter((r) => roleOf(r) === "reviewer")).toHaveLength(1);
    expect(JSON.stringify(provider.requests.at(-1)!.messages)).toContain(
      "couldn't run, shoji-no-such-program isn't installed here",
    );
  });

  it("leaves a check that failed before any change alone, and says so", async () => {
    const ALWAYS_FAILS = `node -e "process.exit(1)"`;
    const provider = team(() => true);
    const { result, events } = await run(provider, 1, undefined, [UNBROKEN, ALWAYS_FAILS]);

    expect(result.status).toBe("ready");
    expect(result.failingBefore).toEqual([ALWAYS_FAILS]);
    expect(result.checks.map((c) => [c.ok, c.failedBefore])).toEqual([
      [true, undefined],
      [false, true],
    ]);
    expect(result.reason).toMatch(/was already failing before Shoji changed anything, so it left that failure alone/);
    expect(events.some((e) => e.type === "step" && e.step.startsWith("fix"))).toBe(false);
    const build = provider.requests.find((r) => roleOf(r) === "builder")!;
    expect(build.messages[0].content).toContain(`These checks already failed before any change`);
    expect(JSON.stringify(provider.requests.at(-1)!.messages)).toContain("it failed before this change too");
  });

  it("stops when a fix the review asked for runs out of turns, instead of reviewing half-done work", async () => {
    const scripted = team(() => true, "VERDICT: FIX\n1. Rename the export.");
    // The fix keeps reading and never finishes.
    const provider = new ScriptedProvider((request) =>
      roleOf(request) === "builder" && String(request.messages[0].content).includes("Fix what's wrong")
        ? reply([{ tool: "read_file", input: { path: "src/hello.js" } }])
        : scripted.answer(request, 0),
    );
    const { result, events } = await run(provider, 1);

    expect(result.status).toBe("needs-work");
    expect(result.reason).toMatch(/^The fix ran out of turns before it finished, so Shoji stopped/);
    // Build's steps get 30 turns: each file read or edited and each check takes one.
    const fixes = provider.requests.filter(
      (r) => roleOf(r) === "builder" && String(r.messages[0].content).includes("Fix what's wrong"),
    );
    expect(fixes).toHaveLength(30);
    expect(provider.requests.filter((r) => roleOf(r) === "reviewer")).toHaveLength(1);
    expect(events.filter((e) => e.type === "step" && e.step === "review" && e.status === "done")).toHaveLength(1);
  });

  it("keeps Scout to 12 turns, since it only reads", async () => {
    const scripted = team(() => true);
    // The scout keeps reading and never writes its brief.
    const provider = new ScriptedProvider((request) =>
      roleOf(request) === "scout" ? reply([{ tool: "read_file", input: { path: "src/hello.js" } }]) : scripted.answer(request, 0),
    );
    await run(provider, 1);

    expect(provider.requests.filter((r) => roleOf(r) === "scout")).toHaveLength(12);
  });

  it("fixes a test the build broke inside a suite that was already failing", async () => {
    // Fails before any change with one test, and names a second once the greeting breaks.
    const SUITE = `node -e "console.log(' FAIL  old.test.js'); if (require('fs').readFileSync('src/hello.js','utf8').includes('broken')) console.log(' FAIL  greeting.test.js'); process.exit(1)"`;
    const provider = team((r) => String(r.messages[0].content).includes("Fix what's wrong"));
    const { result, events } = await run(provider, 1, undefined, [SUITE]);

    const built = events.find((e) => e.type === "checks" && e.step === "build");
    expect(built?.type === "checks" && built.results[0]).toMatchObject({ newFailures: ["FAIL greeting.test.js"] });
    const fix = provider.requests.find((r) => String(r.messages[0].content).includes("Fix what's wrong"))!;
    expect(fix.messages[0].content).toContain("but these failures are new:\nFAIL greeting.test.js");
    expect(result.status).toBe("ready");
    expect(result.checks[0]).toMatchObject({ failedBefore: true, failing: ["FAIL old.test.js"] });
    expect(result.failingTestsBefore).toEqual(["FAIL old.test.js"]);
  });

  it("still fixes a check the build broke, and keeps leaving the old failure to later runs", async () => {
    const ALWAYS_FAILS = `node -e "process.exit(1)"`;
    const provider = team(() => false);
    const root = tempRepo({ "src/hello.js": "export default 'hello';\n" });
    const result = await runThread({
      task: "Make the greeting say hello to Shoji.",
      stack: STACKS.balanced,
      provider,
      workspace: new Workspace(root),
      checks: [UNBROKEN, ALWAYS_FAILS],
      cap: 1,
      changes: { plan: "Change the greeting.", notes: "Keep going." },
      failingBefore: [ALWAYS_FAILS],
      emit: () => {},
    });

    // A changes run can't see the project as it was, so it's told which checks failed then.
    expect(result.checks.map((c) => [c.ok, c.failedBefore])).toEqual([
      [false, undefined],
      [false, true],
    ]);
    expect(result.status).toBe("needs-work");
    expect(provider.requests.filter((r) => roleOf(r) === "builder").length).toBeGreaterThan(2);
    const fixes = provider.requests.filter((r) => roleOf(r) === "builder" && !Array.isArray(r.messages.at(-1)!.content));
    const fix = fixes[fixes.length - 1];
    expect(fix.messages[0].content).toContain(`${UNBROKEN} failed`);
    expect(fix.messages[0].content).not.toContain(`${ALWAYS_FAILS} failed`);
    // The review asked for fixes too, and the round it started is still told to leave the old failure.
    expect(fix.messages[0].content).toContain(`Leave the failures ${ALWAYS_FAILS} already had before any change`);
    const review = provider.requests.filter((r) => roleOf(r) === "reviewer").at(-1)!;
    expect(review.system).toContain("isn't the change's to fix");
  });

  it("approves a task that asks for a report, judging the builder's reply when nothing in the project changed", async () => {
    const REPORT = "Loose ends: src/hello.js greets nobody in particular.";
    const scripted = team(() => true);
    // The builder reads and reports, writing nothing. The reviewer approves only once it can see the report.
    const provider = new ScriptedProvider((request, i) => {
      const role = roleOf(request);
      if (role === "builder") return reply([{ text: REPORT }]);
      if (role === "reviewer")
        return reply([{ text: JSON.stringify(request.messages).includes(REPORT) ? "VERDICT: APPROVE" : "VERDICT: FIX\n1. The diff is empty." }]);
      return scripted.answer(request, i);
    });
    const { result, events } = await run(provider, 1, undefined, [UNBROKEN]);

    expect(result.status).toBe("ready");
    expect(result.diff.trim()).toBe("");
    expect(result.reason).toMatch(/^The review approved the report above\. Nothing in the project changed/);
    const review = provider.requests.find((r) => roleOf(r) === "reviewer")!;
    expect(review.messages[0].content).toContain(`Diff:\n(no changes)\n\nThe builder's reply:\n${REPORT}`);
    expect(review.system).toContain("an empty diff is right");
    expect(events.some((e) => e.type === "step" && e.step.startsWith("fix"))).toBe(false);
  });

  it("checks the project itself in a changes run that was never told what failed before", async () => {
    const ALWAYS_FAILS = `node -e "process.exit(1)"`;
    const provider = team(() => true);
    const { result, events } = await run(provider, 1, { plan: "Change the greeting.", notes: "Keep going." }, [
      CHECK,
      ALWAYS_FAILS,
    ]);

    expect(events.find((e) => e.type === "baseline")).toMatchObject({ failingBefore: [CHECK, ALWAYS_FAILS] });
    expect(result.checks.map((c) => [c.ok, c.failedBefore])).toEqual([
      [true, undefined],
      [false, true],
    ]);
    expect(result.status).toBe("ready");
    expect(events.some((e) => e.type === "step" && e.step.startsWith("fix"))).toBe(false);
  });

  it("tells later runs what failed before as soon as it knows, before the build", async () => {
    const { events } = await run(team(() => true), 1, undefined, [UNBROKEN]);
    const order = events.flatMap((e) => (e.type === "baseline" ? ["baseline"] : e.type === "step" && e.status === "running" ? [e.step] : []));
    expect(order).toEqual(["scout", "plan", "baseline", "build", "review"]);
  });

  it("trusts a thread that already checked before its first build, even when nothing failed then", async () => {
    // The build broke this check; it passed before the thread started, so a later run must still fix it.
    const BROKEN = `node -e "process.exit(require('fs').existsSync('src/broken.js') ? 1 : 0)"`;
    const provider = team(() => true);
    const root = tempRepo({ "src/hello.js": "export default 'hello';\n" });
    fs.writeFileSync(path.join(root, "src/broken.js"), "broken\n");
    const events: RuntimeEvent[] = [];
    const result = await runThread({
      task: "Make the greeting say hello to Shoji.",
      stack: STACKS.balanced,
      provider,
      workspace: new Workspace(root),
      checks: [BROKEN],
      cap: 1,
      changes: { plan: "Change the greeting.", notes: "Keep going." },
      checkedBefore: true,
      emit: (e) => events.push(e),
    });

    // Trusted for what failed before; a failure with nothing known about it is still looked up, and it's new.
    expect(result.checks[0]).toMatchObject({ ok: false });
    expect(result.checks[0].failedBefore).toBeUndefined();
    expect(result.status).toBe("needs-work");
  });

  /** An answer that ran out of room: what came back is only its start. */
  const cutOff = (message: ReturnType<typeof reply>) => ({ ...message, stop_reason: "max_tokens" as const });

  it("doesn't build from a plan that was cut off", async () => {
    const scripted = team(() => true);
    const provider = new ScriptedProvider((request) =>
      roleOf(request) === "planner" ? cutOff(reply([{ text: "1. Change the gree" }])) : scripted.answer(request, 0),
    );
    const { result, events } = await run(provider);

    expect(result.status).toBe("failed");
    expect(result.reason).toMatch(/^The plan ran past the length one answer can be and was cut off/);
    expect(provider.requests.some((r) => roleOf(r) === "builder")).toBe(false);
    expect(events.some((e) => e.type === "step" && e.step === "plan" && e.status === "done")).toBe(false);
  });

  it("doesn't take a review that was cut off for a verdict", async () => {
    const scripted = team(() => true);
    const provider = new ScriptedProvider((request) =>
      roleOf(request) === "reviewer" ? cutOff(reply([{ text: "The change looks" }])) : scripted.answer(request, 0),
    );
    const { result, root } = await run(provider);

    expect(result.status).toBe("failed");
    expect(result.reason).toMatch(/^The review ran past the length one answer can be/);
    // The work stays, for the thread to be picked up from.
    expect(fs.readFileSync(path.join(root, "src/hello.js"), "utf8")).toBe("export default 'hello, shoji';\n");
  });

  it("asks a build whose answer was cut off to carry on once, and keeps none of the half answer", async () => {
    const scripted = team(() => true);
    let builds = 0;
    const provider = new ScriptedProvider((request) =>
      roleOf(request) === "builder" && builds++ === 0
        ? // The file's text stops part way through.
          cutOff(reply([{ tool: "write_file", input: { path: "src/hello.js", content: "export default 'hel" } }]))
        : scripted.answer(request, 0),
    );
    const { result, root, events } = await run(provider);

    expect(result.status).toBe("ready");
    expect(fs.readFileSync(path.join(root, "src/hello.js"), "utf8")).toBe("export default 'hello, shoji';\n");
    // The half-written file was never written, and the builder was told why its answer wasn't kept.
    expect(events.filter((e) => e.type === "tool" && e.tool === "write_file")).toHaveLength(1);
    const second = provider.requests.filter((r) => roleOf(r) === "builder")[1];
    expect(second.messages.map((m) => m.role)).toEqual(["user", "user"]);
    expect(second.messages[1].content).toBe(CARRY_ON);
  });

  it("stops a step whose answers keep being cut off, and says so", async () => {
    const scripted = team(() => true);
    const provider = new ScriptedProvider((request) =>
      roleOf(request) === "builder"
        ? cutOff(reply([{ tool: "write_file", input: { path: "src/hello.js", content: "export default 'hel" } }]))
        : scripted.answer(request, 0),
    );
    const { result, root } = await run(provider);

    expect(result.status).toBe("failed");
    expect(result.reason).toMatch(/kept running past the length one answer can be/);
    expect(provider.requests.filter((r) => roleOf(r) === "builder")).toHaveLength(2);
    expect(provider.requests.some((r) => roleOf(r) === "reviewer")).toBe(false);
    expect(fs.readFileSync(path.join(root, "src/hello.js"), "utf8")).toBe("export default 'hello';\n");
  });

  it("ends a thread as its limit does when an answer the limit shortened was cut off", async () => {
    const cap = 0.3; // The planner's worst case is 16k tokens of Opus, $0.32, so it gets a little less.
    const scripted = team(() => true);
    const provider = new ScriptedProvider((request) =>
      roleOf(request) === "planner" ? cutOff(reply([{ text: "1. Change the gree" }])) : scripted.answer(request, 0),
    );
    const { result } = await run(provider, cap);

    expect(provider.requests.find((r) => roleOf(r) === "planner")!.maxTokens).toBeLessThan(MAX_TOKENS);
    expect(result.status).toBe("stopped");
    expect(result.reason).toMatch(/there wasn't room under the \$0\.30 limit for the whole of the next answer/);
  });

  it("shortens a call near the cap instead of stopping, while it still has room to work", async () => {
    const cap = 0.3; // The planner's worst case is 16k tokens of Opus, $0.32, so it gets a little less.
    const provider = team(() => true);
    const { result } = await run(provider, cap);

    expect(result.status).toBe("ready");
    const plan = provider.requests.find((r) => roleOf(r) === "planner")!;
    expect(plan.maxTokens).toBeLessThan(MAX_TOKENS);
    expect(plan.maxTokens).toBeGreaterThanOrEqual(LEAST_OUTPUT);
    expect(result.cost).toBeLessThanOrEqual(cap);
  });
});
