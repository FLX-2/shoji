import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type Anthropic from "@anthropic-ai/sdk";
import { AGENTS, type AgentKind } from "./agents";
import { apiName, type Effort, type ModelId, type ProviderId, type Tokens } from "./models";
import { RouteLimitError } from "./provider";

export { AGENT_KINDS, AGENTS, isAgentKind, isAgentModel, type AgentKind } from "./agents";

/** What one step asks of an agent. */
export interface AgentJob {
  model: ModelId;
  effort: Effort;
  /** The step's instructions and its task, as one message: every agent takes it on its input, never in a flag. */
  prompt: string;
  /** The same message with its pictures in place, when it has any. Only Claude Code takes pictures on its input. */
  pictured?: Anthropic.ContentBlockParam[];
  /** The thread's copy of the project, where the agent works. */
  cwd: string;
  /** Build may change files; every other step only reads. */
  write: boolean;
  /** Commands Build may run without asking: the project's checks and what the person allowed. */
  allowedCommands: string[];
  /** Patterns of files the person keeps from models, which Claude Code is told not to read. */
  privateFiles: string[];
}

/** What an agent did: its last words, its tokens, and why it stopped if it didn't finish. */
export interface AgentOutcome {
  text: string;
  tokens: Tokens;
  /** What the agent said went wrong, in its own words. */
  error?: string;
}

/** A tool the agent used, in the names Shoji's own steps use, so the thread shows it the same way. */
export interface AgentTool {
  name: string;
  input: Record<string, string>;
}

/** Claude Code's efforts match Shoji's. Codex goes up to high. */
const codexEffort = (effort: Effort) => (effort === "xhigh" || effort === "max" ? "high" : effort);

/** Claude Code's permission rule for a command and anything after it, as `Bash(npm test:*)`. */
const bashRule = (command: string) => `Bash(${command}:*)`;

/** Claude Code's rule to keep a private pattern from its Read, Edit and Write tools. */
const keepOut = (pattern: string) => (pattern.startsWith("!") ? [] : ["Read", "Edit", "Write"].map((t) => `${t}(**/${pattern})`));

/** What Claude Code may run and may not read, as one of its settings files, or nothing when there are no rules. They
 *  hold the person's own commands, quotes and all, which a Windows .cmd shim would take apart as arguments. A blank
 *  command has no rule, as one would allow everything. */
export function rulesFor(kind: AgentKind, job: AgentJob): string | undefined {
  if (kind !== "claude-code") return undefined;
  const allow = job.write ? job.allowedCommands.filter((command) => command.trim()).map(bashRule) : [];
  const deny = job.privateFiles.flatMap(keepOut);
  return allow.length || deny.length ? JSON.stringify({ permissions: { allow, deny } }) : undefined;
}

/** The program's arguments. Every one is a fixed word, a model id Shoji checked, or the path of the rules' file. */
export function argsFor(kind: AgentKind, job: AgentJob, rules?: string): string[] {
  const model = apiName(job.model);
  switch (kind) {
    case "claude-code":
      return [
        "-p",
        "--output-format",
        "stream-json",
        ...(job.pictured ? ["--input-format", "stream-json"] : []),
        "--verbose",
        "--model",
        model,
        "--effort",
        job.effort,
        // Build edits without asking, as Shoji's own Build does. A command that isn't allowed is refused, since
        // nobody can answer a prompt here; Scout, Plan and Review only read.
        "--permission-mode",
        job.write ? "acceptEdits" : "plan",
        ...(rules ? ["--settings", rules] : []),
      ];
    case "codex":
      return [
        "exec",
        "--json",
        "--ephemeral",
        "--skip-git-repo-check",
        "--sandbox",
        job.write ? "workspace-write" : "read-only",
        "--model",
        model,
        "-c",
        `model_reasoning_effort=${codexEffort(job.effort)}`,
        "-",
      ];
  }
}

const str = (value: unknown) => (typeof value === "string" ? value : "");
const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0);

/** One of Claude Code's tools, in Shoji's names. */
function claudeTool(name: string, input: Record<string, unknown>): AgentTool | null {
  const file = str(input.file_path) || str(input.notebook_path);
  switch (name) {
    case "Read":
      return { name: "read_file", input: { path: file } };
    case "Edit":
    case "MultiEdit":
    case "NotebookEdit":
      return { name: "replace_in_file", input: { path: file } };
    case "Write":
      return { name: "write_file", input: { path: file } };
    case "Bash":
      return { name: "run_command", input: { command: str(input.command) } };
    case "Grep":
      return { name: "search", input: { pattern: str(input.pattern) } };
    case "Glob":
    case "LS":
      return { name: "list_files", input: { path: str(input.pattern) || str(input.path) } };
    default:
      return null;
  }
}

/** Reads an agent's stream of JSON lines as it comes, and what it came to once it ends. */
export class AgentStream {
  private text: string[] = [];
  private tokens: Tokens = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
  private error: string | undefined;
  private finished = false;

  constructor(private kind: AgentKind) {}

  /** One line of the agent's output: the tools it used, if any. A line that isn't JSON is passed over. */
  feed(line: string): AgentTool[] {
    let event: Record<string, unknown>;
    try {
      event = JSON.parse(line);
    } catch {
      return [];
    }
    if (typeof event !== "object" || event === null) return [];
    switch (this.kind) {
      case "claude-code":
        return this.claude(event);
      case "codex":
        return this.codex(event);
    }
  }

  private claude(event: Record<string, unknown>): AgentTool[] {
    if (event.type === "assistant") {
      const content = (event.message as { content?: unknown } | undefined)?.content;
      const tools: AgentTool[] = [];
      for (const block of Array.isArray(content) ? content : []) {
        if (block?.type === "text" && str(block.text).trim()) this.text = [str(block.text)];
        if (block?.type === "tool_use") {
          const tool = claudeTool(str(block.name), (block.input ?? {}) as Record<string, unknown>);
          if (tool) tools.push(tool);
        }
      }
      return tools;
    }
    if (event.type === "result") {
      this.finished = true;
      const usage = (event.usage ?? {}) as Record<string, unknown>;
      this.tokens = {
        input: num(usage.input_tokens),
        cacheWrite: num(usage.cache_creation_input_tokens),
        cacheRead: num(usage.cache_read_input_tokens),
        output: num(usage.output_tokens),
      };
      const said = str(event.result).trim();
      if (event.is_error === true || (str(event.subtype) && event.subtype !== "success"))
        this.error = said || str(event.subtype).replace(/_/g, " ");
      else if (said) this.text = [said];
    }
    return [];
  }

  private codex(event: Record<string, unknown>): AgentTool[] {
    const item = (event.item ?? {}) as Record<string, unknown>;
    if (event.type === "item.started" && item.type === "command_execution")
      return [{ name: "run_command", input: { command: str(item.command) } }];
    if (event.type === "item.completed") {
      if (item.type === "agent_message" && str(item.text).trim()) this.text = [str(item.text)];
      if (item.type === "file_change" && Array.isArray(item.changes))
        return item.changes.map((change: Record<string, unknown>) => ({
          name: change.kind === "add" ? "write_file" : "replace_in_file",
          input: { path: str(change.path) },
        }));
    }
    if (event.type === "turn.completed") {
      this.finished = true;
      const usage = (event.usage ?? {}) as Record<string, unknown>;
      const cached = num(usage.cached_input_tokens);
      this.tokens = {
        input: Math.max(0, num(usage.input_tokens) - cached),
        cacheWrite: 0,
        cacheRead: cached,
        output: num(usage.output_tokens),
      };
    }
    if (event.type === "turn.failed" || event.type === "error") {
      const error = event.error as { message?: unknown } | undefined;
      this.error = str(error?.message) || str(event.message) || "Codex stopped with an error.";
    }
    return [];
  }

  /** What the agent came to. With nothing to read from it, `stderr` says why. */
  outcome(stderr = ""): AgentOutcome {
    const text = this.text.join("\n").trim();
    if (!this.finished && !this.error) this.error = stderr.trim().split("\n").slice(-3).join(" ") || "It stopped without an answer.";
    return { text, tokens: this.tokens, ...(this.error && { error: this.error }) };
  }
}

/** When a plan's limit lifts, read from the agent's own words where it gives one. Claude Code says
 *  "usage limit reached|<seconds since 1970>". */
export function resetsAt(said: string, now = Date.now()): number | undefined {
  const epoch = said.match(/\|\s*(\d{10})\b/);
  if (epoch) return Number(epoch[1]) * 1000;
  const minutes = said.match(/(?:in|after)\s+(\d{1,3})\s*min/i);
  if (minutes) return now + Number(minutes[1]) * 60_000;
  return undefined;
}

const LIMIT = /usage limit|hit your limit|rate.?limit|quota|resource.?exhausted|\b429\b|too many requests|limit reached/i;
const SIGN_IN = /log ?in|sign(ed)? ?in|not authenticated|unauthori[sz]ed|\b401\b|api key|credentials|auth/i;

/** What went wrong in an agent's run, in words the person can act on: a plan's limit carries on elsewhere as any
 *  other limit does, and a missing sign-in says how to sign in. */
export function agentError(kind: AgentKind, error: string, stderr = ""): Error {
  const { name, signIn } = AGENTS[kind];
  const flat = (words: string) => words.replace(/\s+/g, " ").trim();
  // With nothing else to go by, the error is the end of stderr already, so it isn't said twice.
  const said = flat(stderr).endsWith(flat(error)) ? stderr : `${error}\n${stderr}`;
  if (LIMIT.test(said))
    return new RouteLimitError(`${name} has reached your plan's limit for now.`, kind as ProviderId, resetsAt(said));
  if (SIGN_IN.test(said)) return new Error(`${name} isn't signed in. ${signIn}, then try again.`);
  return new Error(`${name} stopped: ${flat(said).slice(0, 300)}`);
}

/** Where a program is on PATH, or in the folders Claude Code's installers use when PATH lacks them, or null. On
 *  Windows, npm's .cmd shims count, as Codex installs that way. */
export function findOnPath(bin: string, env: NodeJS.ProcessEnv = process.env, platform = process.platform): string | null {
  const home = env.HOME ?? env.USERPROFILE;
  const dirs = [
    ...(env.PATH ?? env.Path ?? "").split(platform === "win32" ? ";" : ":").filter(Boolean),
    ...(home ? [path.join(home, ".local", "bin"), path.join(home, ".claude", "local")] : []),
  ];
  const names = platform === "win32" ? [`${bin}.exe`, `${bin}.cmd`, bin] : [bin];
  for (const dir of dirs)
    for (const name of names) {
      const full = path.join(dir, name);
      try {
        if (fs.statSync(full).isFile()) return full;
      } catch {
        // Not here.
      }
    }
  return null;
}

/** Starts a program and gives back its output line by line, then its exit. Tests stand in for it. */
export type Launch = (
  program: string,
  args: string[],
  options: { cwd: string; input: string; onLine: (line: string) => void; signal?: AbortSignal },
) => Promise<{ code: number | null; stderr: string }>;

/** A word of a line for Windows' shell: in quotes when it has anything but plain characters, such as the space in a
 *  person's name in their folder's path. */
const quoted = (word: string) => (/^[\w.:=\\/-]+$/.test(word) ? word : `"${word}"`);

export const launch: Launch = (program, args, { cwd, input, onLine, signal }) =>
  new Promise((resolve, reject) => {
    // A .cmd shim on Windows only starts through the shell, which takes one line and splits it at spaces.
    const shim = /\.cmd$/i.test(program);
    const child = spawn(shim ? [program, ...args].map(quoted).join(" ") : program, shim ? [] : args, {
      cwd,
      signal,
      shell: shim,
      windowsHide: true,
      // No colours or prompts: nobody is at this terminal.
      env: { ...process.env, NO_COLOR: "1", CI: "1" },
    });
    let buffered = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      buffered += chunk;
      let end: number;
      while ((end = buffered.indexOf("\n")) >= 0) {
        const line = buffered.slice(0, end).trim();
        buffered = buffered.slice(end + 1);
        if (line) onLine(line);
      }
    });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr = (stderr + chunk).slice(-8000);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (buffered.trim()) onLine(buffered.trim());
      resolve({ code, stderr });
    });
    child.stdin.on("error", () => {
      // An agent that ends before reading all its input says why on its own.
    });
    child.stdin.end(input);
  });

/** One of the person's agents, found on this computer. */
export class AgentCli {
  constructor(
    readonly kind: AgentKind,
    private program: string,
    private start: Launch = launch,
  ) {}

  async run(job: AgentJob, onTool?: (tool: AgentTool) => void, signal?: AbortSignal): Promise<AgentOutcome> {
    const stream = new AgentStream(this.kind);
    const rules = rulesFor(this.kind, job);
    const kept = rules ? fs.mkdtempSync(path.join(os.tmpdir(), "shoji-rules-")) : undefined;
    const file = kept && path.join(kept, "settings.json");
    let ran: { code: number | null; stderr: string };
    try {
      if (rules && file) fs.writeFileSync(file, rules, { mode: 0o600 });
      ran = await this.start(this.program, argsFor(this.kind, job, file), {
        cwd: job.cwd,
        input: inputFor(this.kind, job),
        signal,
        onLine: (line) => stream.feed(line).forEach((tool) => onTool?.(tool)),
      });
    } catch (error) {
      const { name } = AGENTS[this.kind];
      if ((error as NodeJS.ErrnoException).code === "ENOENT")
        throw new Error(`${name} isn't installed on this computer any more. Install it, or pick another model in Stack.`);
      throw error;
    } finally {
      if (kept) fs.rmSync(kept, { recursive: true, force: true });
    }
    const outcome = stream.outcome(ran.stderr);
    if (outcome.error) throw agentError(this.kind, outcome.error, ran.stderr);
    return outcome;
  }
}

/** What the agent reads on its input: the message as plain text, or with pictures, as the one line of JSON Claude
 *  Code takes them in. */
export function inputFor(kind: AgentKind, job: AgentJob): string {
  if (kind !== "claude-code" || !job.pictured) return job.prompt;
  return `${JSON.stringify({ type: "user", message: { role: "user", content: job.pictured } })}\n`;
}

/** The step's instructions and its first message with the pictures where they stood, or nothing when it has none. */
export function agentPictures(system: string, messages: Anthropic.MessageParam[]): Anthropic.ContentBlockParam[] | undefined {
  const [first, ...later] = messages;
  if (!first || typeof first.content === "string" || !first.content.some((b) => b.type === "image")) return undefined;
  const rest = later.length ? agentPrompt("", later) : "";
  return [
    { type: "text", text: system.trim() },
    ...first.content.filter((b) => b.type === "image" || (b.type === "text" && b.text.trim())),
    ...(rest ? [{ type: "text" as const, text: rest }] : []),
  ];
}

/** The step's instructions and its conversation so far, as the one message an agent reads. */
export function agentPrompt(system: string, messages: Anthropic.MessageParam[]): string {
  const parts = [system.trim()];
  for (const message of messages) {
    const blocks: Anthropic.ContentBlockParam[] =
      typeof message.content === "string" ? [{ type: "text", text: message.content }] : message.content;
    const text = blocks
      .map((block) => {
        if (block.type === "text") return block.text;
        if (block.type === "tool_result")
          return typeof block.content === "string"
            ? block.content
            : (block.content ?? []).map((part) => (part.type === "text" ? part.text : "")).join("\n");
        return "";
      })
      .filter((t) => t.trim())
      .join("\n\n");
    if (text) parts.push(message.role === "assistant" ? `Your earlier answer:\n${text}` : text);
  }
  return parts.filter(Boolean).join("\n\n---\n\n");
}
