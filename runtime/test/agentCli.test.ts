// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  AgentCli,
  agentError,
  agentPictures,
  agentPrompt,
  AgentStream,
  argsFor,
  inputFor,
  findOnPath,
  rulesFor,
  type AgentJob,
  type AgentTool,
  launch,
  type Launch,
} from "../src/agentCli";
import type { RuntimeEvent } from "../src/events";
import { agentModels, foundModelsIn } from "../src/found";
import { applyFound, MODELS } from "../src/models";
import { runThread } from "../src/pipeline";
import { Providers, RouteLimitError } from "../src/provider";
import { STACKS } from "../src/stack";
import { Workspace } from "../src/workspace";
import { team, tempRepo } from "./helpers";

const fixture = (name: string) =>
  fs.readFileSync(path.join(__dirname, "fixtures", "agents", name), "utf8").split("\n").filter(Boolean);

const job = (over: Partial<AgentJob> = {}): AgentJob => ({
  model: "claude-code/claude-sonnet-5-5",
  effort: "medium",
  prompt: "Change the greeting.",
  cwd: os.tmpdir(),
  write: true,
  allowedCommands: ["npm test"],
  privateFiles: [".env", "!.env.example"],
  ...over,
});

/** Plays a recorded stream back as if the agent wrote it, and keeps what it was started with. */
function recorded(lines: string[], effect?: (cwd: string) => void) {
  const started: { program: string; args: string[]; input: string; cwd: string }[] = [];
  const start: Launch = async (program, args, { cwd, input, onLine }) => {
    started.push({ program, args, input, cwd });
    effect?.(cwd);
    lines.forEach(onLine);
    return { code: 0, stderr: "" };
  };
  return { start, started };
}

applyFound("agents", agentModels(["claude-code", "codex"]));

describe("the person's agents as seats", () => {
  it("starts Claude Code headless, editing without asking, running only allowed commands, and kept from private files", () => {
    const args = argsFor("claude-code", job());
    expect(args).toEqual(expect.arrayContaining(["-p", "--output-format", "stream-json", "--model", "claude-sonnet-5-5"]));
    expect(args.join(" ")).toContain("--permission-mode acceptEdits");
    // A kept pattern isn't a private one, so .env.example has no rule.
    expect(JSON.parse(rulesFor("claude-code", job())!)).toEqual({
      permissions: { allow: ["Bash(npm test:*)"], deny: ["Read(**/.env)", "Edit(**/.env)", "Write(**/.env)"] },
    });
    // The step goes on its input, never in a flag where other programs could read it.
    expect(args.join(" ")).not.toContain("greeting");
  });

  it("lets a step that only reads plan, never edit or run anything", () => {
    const claude = argsFor("claude-code", job({ write: false }));
    expect(claude.join(" ")).toContain("--permission-mode plan");
    expect(JSON.parse(rulesFor("claude-code", job({ write: false }))!).permissions.allow).toEqual([]);
    expect(rulesFor("codex", job())).toBeUndefined();
    expect(rulesFor("claude-code", job({ allowedCommands: [" "], privateFiles: [] }))).toBeUndefined();
    const codex = argsFor("codex", job({ model: "codex/gpt-6.1-sol", write: false, effort: "max" }));
    expect(codex.join(" ")).toContain("--sandbox read-only");
    expect(codex).toEqual(expect.arrayContaining(["exec", "--json", "--model", "gpt-6.1-sol", "model_reasoning_effort=high"]));
    expect(argsFor("codex", job({ model: "codex/gpt-6.1-sol" })).join(" ")).toContain("--sandbox workspace-write");
  });

  it("reads Claude Code's stream: each tool in Shoji's names, its last words and its tokens", () => {
    const stream = new AgentStream("claude-code");
    const tools = fixture("claude-build.jsonl").flatMap((line) => stream.feed(line));
    expect(tools).toEqual([
      { name: "read_file", input: { path: "src/hello.js" } },
      { name: "replace_in_file", input: { path: "src/hello.js" } },
      { name: "run_command", input: { command: "npm test" } },
    ]);
    expect(stream.outcome()).toEqual({
      text: "Changed the greeting to 'hello, shoji'. The tests pass.",
      tokens: { input: 16, cacheWrite: 5120, cacheRead: 31800, output: 210 },
    });
  });

  it("reads Codex's stream, counting its cached input apart", () => {
    const stream = new AgentStream("codex");
    const tools = fixture("codex-build.jsonl").flatMap((line) => stream.feed(line));
    expect(tools).toEqual([
      { name: "run_command", input: { command: "bash -lc 'cat src/hello.js'" } },
      { name: "replace_in_file", input: { path: "src/hello.js" } },
    ]);
    expect(stream.outcome()).toEqual({
      text: "Updated the greeting in src/hello.js.",
      tokens: { input: 315, cacheWrite: 0, cacheRead: 24448, output: 122 },
    });
  });

  it("passes over lines that aren't JSON, and says why when the agent ended without an answer", () => {
    const stream = new AgentStream("codex");
    expect(stream.feed("Reading prompt from stdin...")).toEqual([]);
    expect(stream.outcome("Error: not logged in").error).toBe("Error: not logged in");
  });

  it("turns a plan's limit into one a thread can carry on from, with when it lifts", () => {
    const stream = new AgentStream("claude-code");
    fixture("claude-limit.jsonl").forEach((line) => stream.feed(line));
    const error = agentError("claude-code", stream.outcome().error!);
    expect(error).toBeInstanceOf(RouteLimitError);
    expect((error as RouteLimitError).provider).toBe("claude-code");
    expect((error as RouteLimitError).resetsAt).toBe(1765933200_000);
    expect(error.message).toBe("Claude Code has reached your plan's limit for now.");
  });

  it("reads a real signed-out Claude Code run (2.1.348, recorded) as one that needs a sign-in", () => {
    const stream = new AgentStream("claude-code");
    fixture("claude-signed-out.jsonl").forEach((line) => stream.feed(line));
    expect(agentError("claude-code", stream.outcome().error!).message).toBe(
      "Claude Code isn't signed in. Run claude in a terminal and sign in, then try again.",
    );
  });

  it("says how to sign in when the agent isn't, and passes anything else on in the agent's words", () => {
    expect(agentError("codex", "Error: You are not logged in. Run codex login.").message).toBe(
      "Codex isn't signed in. Run codex login in a terminal, then try again.",
    );
    expect(agentError("claude-code", "Something odd happened").message).toBe("Claude Code stopped: Something odd happened");
  });

  it("finds an agent on PATH, and npm's .cmd shim on Windows", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shoji-path-"));
    fs.writeFileSync(path.join(dir, "claude"), "");
    fs.writeFileSync(path.join(dir, "codex.cmd"), "");
    // PATH is read the way this computer writes it: a Windows folder has a colon after its drive letter.
    const here = process.platform === "win32" ? "win32" : "linux";
    const nowhere = path.join(os.tmpdir(), "shoji-nowhere");
    expect(findOnPath("claude", { PATH: [nowhere, dir].join(here === "win32" ? ";" : ":") }, here)).toBe(
      path.join(dir, "claude"),
    );
    expect(findOnPath("codex", { Path: `C:\\nowhere;${dir}` }, "win32")).toBe(path.join(dir, "codex.cmd"));
    expect(findOnPath("gemini", { PATH: dir }, here)).toBeNull();
  });

  it("runs the program in the project with the step on its input, and tells each tool as it's used", async () => {
    const { start, started } = recorded(fixture("claude-build.jsonl"));
    const tools: AgentTool[] = [];
    const outcome = await new AgentCli("claude-code", "/bin/claude", start).run(job({ cwd: "/work" }), (t) => tools.push(t));
    expect(started[0]).toMatchObject({ program: "/bin/claude", input: "Change the greeting.", cwd: "/work" });
    expect(tools).toHaveLength(3);
    expect(outcome.text).toContain("hello, shoji");
  });

  it("starts a real program, hands it the step on its input, and reads its output line by line", async () => {
    const lines: string[] = [];
    const script = "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{process.stdout.write(JSON.stringify({got:s})+'\\n{\"part\":');process.stdout.write('2}');process.stderr.write('note')})";
    const ran = await launch(process.execPath, ["-e", script], { cwd: os.tmpdir(), input: "the step", onLine: (l) => lines.push(l) });
    expect(lines).toEqual(['{"got":"the step"}', '{"part":2}']);
    expect(ran).toEqual({ code: 0, stderr: "note" });
  });

  it("gives Claude Code its rules in a file it can read while it runs, never as arguments", async () => {
    const command = `node -e "console.log(\n  'a b' & 1)"`;
    let read = "", file = "", line: string[] = [];
    const start: Launch = async (_, args, { onLine }) => {
      line = args;
      file = args[args.indexOf("--settings") + 1]!;
      read = fs.readFileSync(file, "utf8");
      fixture("claude-build.jsonl").forEach(onLine);
      return { code: 0, stderr: "" };
    };
    await new AgentCli("claude-code", "/bin/claude", start).run(job({ allowedCommands: [command] }));
    expect(JSON.parse(read).permissions.allow).toEqual([`Bash(${command}:*)`]);
    expect(line.join(" ")).not.toContain("node -e");
    expect(fs.existsSync(path.dirname(file))).toBe(false);
  });

  it.runIf(process.platform === "win32")("starts an npm shim on Windows with every argument whole, from a folder with a space", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shoji shim "));
    fs.writeFileSync(path.join(dir, "say.js"), "console.log(JSON.stringify(process.argv.slice(2)))");
    fs.writeFileSync(path.join(dir, "claude.cmd"), `@echo off\r\n"${process.execPath}" "%~dp0say.js" %*\r\n`);
    const lines: string[] = [];
    const args = argsFor("claude-code", job(), path.join(dir, "settings.json"));
    await launch(path.join(dir, "claude.cmd"), args, { cwd: dir, input: "", onLine: (l) => lines.push(l) });
    expect(JSON.parse(lines[0]!)).toEqual(args);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("says what went wrong once", async () => {
    const start: Launch = async () => ({ code: 1, stderr: "error: unknown option '-e'\n" });
    await expect(new AgentCli("claude-code", "/bin/claude", start).run(job())).rejects.toThrow(
      /^Claude Code stopped: error: unknown option '-e'$/,
    );
  });

  it("reads a real signed-out Codex (0.178.0), which says so only on stderr", async () => {
    const start: Launch = async () => ({
      code: 1,
      stderr: "WARNING: proceeding, even though we could not create PATH aliases.\nError: Not logged in. Run `codex login` or set CODEX_API_KEY.\n",
    });
    await expect(new AgentCli("codex", "/bin/codex", start).run(job({ model: "codex/gpt-6.1-sol" }))).rejects.toThrow(
      "Codex isn't signed in. Run codex login in a terminal, then try again.",
    );
  });

  it("says plainly when the agent has gone from this computer", async () => {
    const start: Launch = async () => {
      throw Object.assign(new Error("spawn claude ENOENT"), { code: "ENOENT" });
    };
    await expect(new AgentCli("claude-code", "/gone/claude", start).run(job())).rejects.toThrow(
      "Claude Code isn't installed on this computer any more. Install it, or pick another model in Stack.",
    );
  });

  it("gives an agent the step's instructions and the conversation as one message", () => {
    expect(
      agentPrompt("You are the reviewer.", [
        { role: "user", content: "Review this." },
        { role: "assistant", content: "VERDICT: APPROVE" },
        { role: "user", content: [{ type: "text", text: "Also check the tests." }] },
      ]),
    ).toBe("You are the reviewer.\n\n---\n\nReview this.\n\n---\n\nYour earlier answer:\nVERDICT: APPROVE\n\n---\n\nAlso check the tests.");
  });

  it("hands Claude Code pictures in place, as the JSON it reads them in, and leaves plain text as it was", () => {
    const image = { type: "image" as const, source: { type: "base64" as const, media_type: "image/png" as const, data: "AAAA" } };
    const pictured = agentPictures("You are the reviewer.", [
      { role: "user", content: [{ type: "text", text: "/ at 360px, after:" }, image, { type: "text", text: "Task: x" }] },
    ])!;
    const line = inputFor("claude-code", job({ pictured }));
    expect(line.endsWith("\n")).toBe(true);
    expect(JSON.parse(line)).toEqual({
      type: "user",
      message: {
        role: "user",
        content: [{ type: "text", text: "You are the reviewer." }, { type: "text", text: "/ at 360px, after:" }, image, { type: "text", text: "Task: x" }],
      },
    });
    expect(argsFor("claude-code", job({ pictured })).join(" ")).toContain("--input-format stream-json");
    expect(argsFor("claude-code", job())).not.toContain("--input-format");
    expect(inputFor("codex", job({ pictured }))).toBe("Change the greeting.");
    expect(agentPictures("s", [{ role: "user", content: "words" }])).toBeUndefined();
  });

  it("lists each agent's models at no charge, with the API's price kept for receipts, and knows them in a saved stack", () => {
    expect(MODELS["claude-code/claude-opus-5-5"]).toMatchObject({ label: "Opus 5.5", input: 4, output: 20, billing: "plan" });
    expect(MODELS["codex/gpt-6.1-sol"]).toMatchObject({ label: "GPT-6.1 Sol", billing: "plan" });
    expect(Object.keys(foundModelsIn({ build: { model: "codex/gpt-6-luna", effort: "low" } }))).toEqual(["codex/gpt-6-luna"]);
  });

  it("builds a task with Claude Code in the Build seat: the change lands, the step shows its tools, and the plan pays nothing", async () => {
    const root = tempRepo({ "src/hello.js": "export const greeting = 'hello';\n" });
    const scripted = team(() => true);
    const { start, started } = recorded(fixture("claude-build.jsonl"), (cwd) =>
      fs.writeFileSync(path.join(cwd, "src/hello.js"), "export const greeting = 'hello, shoji';\n"),
    );
    const claude = new AgentCli("claude-code", "/bin/claude", start);
    const provider = new Providers({ anthropic: scripted }, { "claude-code": claude });
    const events: RuntimeEvent[] = [];
    const result = await runThread({
      task: "Change the greeting to 'hello, shoji'.",
      stack: { ...STACKS.balanced, build: { model: "claude-code/claude-sonnet-5-5", effort: "medium" } },
      workspace: new Workspace(root, [".env"]),
      provider,
      cap: 1,
      checks: [],
      emit: (e) => events.push(e),
    });

    expect(fs.readFileSync(path.join(root, "src/hello.js"), "utf8")).toContain("hello, shoji");
    expect(result.status).toBe("ready");
    expect(started).toHaveLength(1);
    expect(started[0].cwd).toBe(fs.realpathSync(root));
    // The builder's instructions and the plan reach Claude Code on its input.
    expect(started[0].input).toContain("You are the builder");
    expect(started[0].input).toContain("hello, shoji");
    // Shoji's own models never saw the build.
    expect(scripted.requests.some((r) => r.system.includes("You are the builder"))).toBe(false);
    expect(events).toContainEqual(expect.objectContaining({ type: "tool", step: "build", tool: "replace_in_file", target: "src/hello.js" }));
    const build = events.flatMap((e) => (e.type === "call" && e.call.step === "build" ? [e.call] : []));
    expect(build).toEqual([expect.objectContaining({ model: "claude-code/claude-sonnet-5-5", cost: 0, cacheReadTokens: 31800 })]);
  });
});
