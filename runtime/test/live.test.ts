// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCommand } from "../src/commands";
import type { RuntimeEvent } from "../src/events";
import { runThread, type ThreadInput } from "../src/pipeline";
import { defaultChecks, folderChecks } from "../src/project";
import type { ModelRequest } from "../src/provider";
import { STACKS } from "../src/stack";
import { Workspace } from "../src/workspace";
import { CHECK, reply, roleOf, ScriptedProvider, team, tempRepo, UNBROKEN } from "./helpers";

const HELLO = { "src/hello.js": "export default 'hello';\n" };

async function go(provider: ScriptedProvider, over: Partial<ThreadInput> = {}, files: Record<string, string> = HELLO) {
  const root = tempRepo(files);
  const events: RuntimeEvent[] = [];
  const result = await runThread({
    task: "Make the greeting say hello to Shoji.",
    stack: STACKS.balanced,
    provider,
    workspace: new Workspace(root),
    checks: [CHECK],
    cap: 1,
    emit: (e) => events.push(e),
    ...over,
  });
  return { root, events, result };
}

describe("a command while it runs", () => {
  it("tells what it prints as it goes, and how it ended", async () => {
    const loud = `node -e "console.log('one'); setTimeout(() => console.log('two'), 600)"`;
    const { events } = await go(team(() => true), { checks: [loud] });
    const ran = events.filter((e) => e.type === "command" || e.type === "output");
    // Before the work, then after the build, each: started, two batches, ended.
    expect(ran.map((e) => (e.type === "output" ? e.text.trim() : e.status))).toEqual([
      "running", "one", "two", "done", "running", "one", "two", "done",
    ]);
    expect(ran[0]).toMatchObject({ step: "build", command: loud, before: true });
    expect(ran[3]).toMatchObject({ ok: true });
    expect(ran[4]).not.toHaveProperty("before");
  });

  it("is ended when it goes quiet, as a server left running does, with what it started", async () => {
    const root = tempRepo(HELLO);
    const started = Date.now();
    const result = await runCommand(root, `node -e "console.log('listening'); setInterval(() => {}, 1000)"`, undefined, 700);
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(result.ok).toBe(false);
    expect(result.output).toContain("listening");
    expect(result.output).toContain("Stopped: it printed nothing for 1 seconds.");
  });

  it("names the program that couldn't start, not the script that called it", async () => {
    const root = tempRepo({ "package.json": JSON.stringify({ scripts: { test: "shoji-no-such-runner run" } }) });
    const result = await runCommand(root, "npm test");
    expect(result).toMatchObject({ ok: false, missing: true, program: "shoji-no-such-runner" });
    // A test about something not found isn't a missing program.
    const said = await runCommand(root, `node -e "console.log('page: not found'); process.exit(1)"`);
    expect(said.missing).toBeUndefined();
  });
});

describe("a failure from before the work", () => {
  const withTool = (fixes: { count: number }) =>
    new ScriptedProvider((request: ModelRequest, index) => {
      if (roleOf(request) === "builder" && request.messages.length === 1) {
        fixes.count++;
        return reply([{ tool: "write_file", input: { path: "src/hello.js", content: "export default 'hello, shoji';\n" } }]);
      }
      return team(() => true).answer(request, index);
    });

  it("is looked for in the project as it was when nothing is known of the check yet, so no fix round is spent on it", async () => {
    const fixes = { count: 0 };
    const old = `node -e "console.log('FAIL src/old.test.js'); process.exit(1)"`;
    // A later run of the thread, told only that checks ran before: what an app sends after a baseline that couldn't run.
    const { result, events } = await go(withTool(fixes), {
      checks: [old],
      checkedBefore: true,
      changes: { plan: "Say hello.", notes: "Say it to Shoji." },
    });
    expect(fixes.count).toBe(1);
    expect(result.status).toBe("ready");
    expect(result.checks[0]).toMatchObject({ failedBefore: true });
    expect(events.find((e) => e.type === "baseline")).toMatchObject({ failingBefore: [old], failingTestsBefore: ["FAIL src/old.test.js"] });
  });

  it("still counts a failure the work caused", async () => {
    const { result } = await go(
      team((r) => JSON.stringify(r.messages).includes("Fix what's wrong")),
      { checks: [UNBROKEN], checkedBefore: true, changes: { plan: "Say hello.", notes: "Say it to Shoji." } },
    );
    expect(result.status).toBe("ready");
    expect(result.checks[0].failedBefore).toBeUndefined();
  });
});

describe("a message that turns out to be a question", () => {
  const answering = (role: string) =>
    new ScriptedProvider((request, index) =>
      roleOf(request) === role ? reply([{ text: "ANSWER:\nRun npm test, then open the app." }]) : team(() => true).answer(request, index),
    );

  it("ends once Build has answered it, with no checks, fixes or review", async () => {
    const provider = answering("builder");
    const { result, events } = await go(provider, {
      checkedBefore: true,
      changes: { plan: "Say hello.", notes: "perfect. what can i run to test this?" },
    });
    expect(result.status).toBe("answered");
    expect(result.plan).toBe("Say hello.");
    expect(provider.requests).toHaveLength(1);
    expect(events.some((e) => e.type === "command" || e.type === "checks")).toBe(false);
  });

  it("ends once Scout has answered a new task that only asks something", async () => {
    const provider = answering("scout");
    const { result } = await go(provider, { task: "Tell me how the greeting works" });
    expect(result.status).toBe("answered");
    expect(provider.requests.map(roleOf)).toEqual(["scout"]);
  });

  it("carries on as a change when Build changed something, whatever its reply says", async () => {
    const provider = new ScriptedProvider((request, index) => {
      const answered = Array.isArray(request.messages.at(-1)!.content) && request.messages.length > 1;
      if (roleOf(request) === "builder" && answered) return reply([{ text: "ANSWER: done" }]);
      return team(() => true).answer(request, index);
    });
    const { result } = await go(provider, { changes: { plan: "Say hello.", notes: "Say it to Shoji." } });
    expect(result.status).toBe("ready");
  });
});

describe("the project's own checks", () => {
  it("skip npm's placeholder test, and build a project that has nothing else to check it", () => {
    const scripts = (s: Record<string, string>) => defaultChecks(tempRepo({ "package.json": JSON.stringify({ scripts: s }) }));
    expect(scripts({ test: 'echo "Error: no test specified" && exit 1', build: "tsc && vite build" })).toEqual(["npm run build"]);
    expect(scripts({ "type-check": "tsc", test: "vitest", build: "vite build" })).toEqual(["npm run type-check", "npm run test"]);
    expect(scripts({ build: "tauri build" })).toEqual([]);
  });

  it("test a Tauri app's Rust only once the thread has changed it", async () => {
    const files = { ...HELLO, "src-tauri/Cargo.toml": "[package]\n" };
    expect(folderChecks(tempRepo(files))).toEqual([{ folder: "src-tauri", command: "cargo test --manifest-path src-tauri/Cargo.toml" }]);

    const rust = { folder: "src-tauri", command: `node -e "console.log('rust')"` };
    const untouched = await go(team(() => true), { folderChecks: [rust] }, files);
    expect(untouched.result.checks.map((c) => c.command)).toEqual([CHECK]);

    const editsRust = new ScriptedProvider((request, index) =>
      roleOf(request) === "builder" && request.messages.length === 1
        ? reply([
            { tool: "write_file", input: { path: "src/hello.js", content: "export default 'hello, shoji';\n" } },
            { tool: "write_file", input: { path: "src-tauri/src/main.rs", content: "fn main() {}\n" } },
          ])
        : team(() => true).answer(request, index),
    );
    const touched = await go(editsRust, { folderChecks: [rust] }, files);
    expect(touched.result.checks.map((c) => c.command)).toEqual([CHECK, rust.command]);
    expect(fs.existsSync(path.join(touched.root, "src-tauri/src/main.rs"))).toBe(true);
  });
});

describe("asking about commands", () => {
  const runs = (commands: string[]) =>
    new ScriptedProvider((request, index) => {
      const turn = request.messages.filter((m) => m.role === "assistant").length;
      if (roleOf(request) === "builder" && turn < commands.length)
        return reply([{ tool: "run_command", input: { command: commands[turn] } }]);
      return team(() => true).answer(request, index);
    });

  it("runs tests without asking, and asks about the rest", async () => {
    const asked: string[] = [];
    await go(runs(["npm test", "echo hello"]), {
      quick: true,
      checks: [UNBROKEN],
      ask: async (command) => {
        asked.push(command);
        return true;
      },
    });
    expect(asked).toEqual(["echo hello"]);
  });

  it("stops asking for the rest of the run once the person says so, except about risky ones", async () => {
    let permission: "ask" | "auto" = "ask";
    const asked: string[] = [];
    await go(runs(["echo one", "echo two", "git push origin main"]), {
      quick: true,
      checks: [UNBROKEN],
      permission: () => permission,
      ask: async (command) => {
        asked.push(command);
        permission = "auto";
        return command.startsWith("echo");
      },
    });
    expect(asked).toEqual(["echo one", "git push origin main"]);
  });
});

describe("running only the checks", () => {
  it("calls no model, and tells an old failure from a new one", async () => {
    const provider = team(() => true);
    const old = `node -e "console.log('FAIL src/old.test.js'); process.exit(1)"`;
    const { result } = await go(provider, { checks: [UNBROKEN, old], checkedBefore: true, checksOnly: { plan: "Say hello." } });
    expect(provider.requests).toHaveLength(0);
    expect(result).toMatchObject({ status: "answered", plan: "Say hello.", cost: 0 });
    expect(result.checks.map((c) => !!c.failedBefore)).toEqual([false, true]);
    expect(result.reason).toContain("failed the same way before any of this thread's work");
  });
});

describe("what a check says about old failures", () => {
  const RED = "\u001b[31m";
  const OFF = "\u001b[39m";
  /** Prints as Vitest does, in colour whatever it's told, and names a second test once the greeting breaks. */
  const COLOURED = `node -e "const f = (n) => console.log('\\u001b[41m\\u001b[1m FAIL \\u001b[22m\\u001b[49m ' + n); f('old.test.js'); if (require('fs').readFileSync('src/hello.js','utf8').includes('broken')) f('greeting.test.js'); process.exit(1)"`;

  it("reads the failing tests through the colours, so one the work broke is still caught", async () => {
    const provider = team((r) => JSON.stringify(r.messages).includes("Fix what's wrong"));
    const { result, events } = await go(provider, { checks: [COLOURED] });
    expect(result.failingTestsBefore).toEqual(["FAIL old.test.js"]);
    const built = events.find((e) => e.type === "checks" && e.step === "build");
    expect(built?.type === "checks" && built.results[0]).toMatchObject({ newFailures: ["FAIL greeting.test.js"] });
    expect(result.status).toBe("ready");
    expect(result.checks[0]).toMatchObject({ failedBefore: true, failing: ["FAIL old.test.js"] });
    expect(result.checks[0].unsure).toBeUndefined();
  });

  it("keeps what a command printed without its colours", async () => {
    const said = await runCommand(tempRepo(HELLO), `node -e "console.log(process.argv[1])" "${RED}one${OFF}"`);
    expect(said.output.trim()).toBe("one");
  });

  it("says it can't tell when the check names no failures, before or after", async () => {
    const { result } = await go(team(() => true), { checks: [`node -e "process.exit(1)"`] });
    expect(result.checks[0]).toMatchObject({ failedBefore: true, unsure: true });
    expect(result.reason).toContain("so Shoji can't tell whether this change broke anything more there");
  });

  it("looks again when an earlier run knew the check failed but not which tests, before anything counts as old", async () => {
    const provider = team((r) => JSON.stringify(r.messages).includes("Fix what's wrong"));
    // What a thread kept from before Shoji could read the names.
    const { result, events } = await go(provider, {
      checks: [COLOURED],
      checkedBefore: true,
      failingBefore: [COLOURED],
      changes: { plan: "Say hello.", notes: "Say it to Shoji." },
    });
    const built = events.find((e) => e.type === "checks" && e.step === "changes");
    expect(built?.type === "checks" && built.results[0]).toMatchObject({ newFailures: ["FAIL greeting.test.js"] });
    expect(result.status).toBe("ready");
  });
});
