import type { Comparison } from "./compare";
import type { Cleared, ClearWhy } from "./context";
import type { McpEvent } from "./mcp";
import type { Effort, ModelId, ProviderId } from "./models";
import type { Role } from "./stack";

/** One model call, as logged for receipts. */
export interface CallRecord {
  role: Role;
  /** The pipeline step that made the call; a fix round is its own step. */
  step: string;
  model: ModelId;
  effort: Effort;
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  cost: number;
  seconds: number;
  /** Old tool results cleared from this call's prompt, at the step's clear point, and why the point is there. */
  cleared?: Cleared & { over: number; why: ClearWhy };
}

export interface CheckResult {
  command: string;
  ok: boolean;
  output: string;
  /** A program it needs couldn't be started, so the check never ran. */
  missing?: boolean;
  /** Which program, when `missing`: the command's own, or one it calls, such as the vitest in `npm test`. */
  program?: string;
  /** The check failed before Shoji changed anything too, so it isn't the thread's to fix. */
  failedBefore?: boolean;
  /** With `failedBefore`: its output doesn't name what fails, then or now, so whether the work broke anything more
   *  there can't be told. */
  unsure?: boolean;
  /** The tests or errors its output names as failing, when Shoji can read them. */
  failing?: string[];
  /** In a check that failed before Shoji started, the failures that are new since then. */
  newFailures?: string[];
}

export type RuntimeEvent =
  /** `at` is when it started, in milliseconds, missing from runs before 0.5.1. */
  | { type: "step"; step: string; role: Role; model: ModelId; status: "running"; at?: number }
  /** `output` is what the step wrote: the scout's brief, the plan, the builder's summary or the review. */
  | { type: "step"; step: string; role: Role; model: ModelId; status: "done"; output: string }
  /** The step's work is shared among several builders, all starting now. Each one's tools and calls name its own
   *  `step`, and it's done when a "part" says so: `output` is what it wrote, or `broke` when it couldn't finish. */
  | { type: "parts"; step: string; parts: { step: string; name: string; files: string[]; model: ModelId }[] }
  | { type: "part"; step: string; status: "done"; output: string; broke?: true }
  /** A tool call. `target` is the file, folder, pattern or command it was used on, and `at` when it started. */
  | { type: "tool"; step: string; tool: string; target: string; at?: number }
  /** What the step is doing from `at` until its next event: waiting on its model's answer, running the checks,
   *  or opening the project's pages for Review to see. */
  | { type: "doing"; step: string; what: "thinking" | "checks" | "opening"; at: number }
  /** A check or a command starts, and later ends. With `before`, it looks at the project as it was before the
   *  thread's work, so a failure isn't the thread's. */
  | { type: "command"; step: string; command: string; status: "running"; at: number; before?: true }
  | { type: "command"; step: string; command: string; status: "done"; ok: boolean; seconds: number }
  /** What the command going now has printed since the last of these. */
  | { type: "output"; step: string; text: string }
  | { type: "call"; call: CallRecord }
  /** Review did something in the running app, such as pressing a button, and saw what came of it. */
  | { type: "used"; step: string; did: string; shot?: string; at?: number }
  | { type: "checks"; step: string; results: CheckResult[] }
  /** Build was asked to run the app: once the run ends, the app starts the dev server and shows it in Preview. */
  | { type: "preview"; step: string }
  /** What failed before the thread's first build, as soon as Shoji has looked, for later runs to leave alone. */
  | { type: "baseline"; failingBefore: string[]; failingTestsBefore: string[] }
  /** A step wants a command that isn't a check and that the person hasn't allowed, or with `tool`, an MCP tool
   *  that may change something, named as "server: tool". It waits for an answer. */
  /** `why` is what the step wrote as it asked, in its own words. Missing when it wrote nothing. */
  | { type: "ask"; step: string; command: string; tool?: true; why?: string }
  /** `by`: allowed by the thread's permission, without asking the person. */
  | { type: "answer"; step: string; command: string; allowed: boolean; by?: "auto" | "full" }
  | { type: "escalate"; step: string; from: ModelId; to: ModelId; reason: string }
  /** The step took in what the person wrote to the run while it worked. */
  | { type: "steered"; step: string; said: string }
  | { type: "result"; result: ThreadResult }
  /** After a run that changed pages Build looked at: screenshots of each before the work and after it. */
  | { type: "compare"; status: "running" }
  | ({ type: "compare"; status: "done" } & Comparison)
  /** An MCP server the person added: how many tools it gave, or why it couldn't be reached. */
  | McpEvent;

export interface ThreadResult {
  /** planned: the run stopped after the plan, for the person to build or change it. answered: the
   *  run answered the person's question and changed nothing. */
  status: "ready" | "needs-work" | "stopped" | "failed" | "planned" | "answered";
  /** Why the thread stopped or failed, in plain words. */
  reason?: string;
  /** Stopped because a free tier or the person's plan ran out for now: whose, and when it lifts if that's known. */
  limit?: { provider: ProviderId; resetsAt?: number };
  plan: string;
  diff: string;
  review: string;
  /** Why the last review didn't see the change in the running app, in plain words, when it should have. */
  unseen?: string;
  checks: CheckResult[];
  /** Checks that failed before the thread's first build, which later runs leave alone too. */
  failingBefore?: string[];
  /** The failures those checks named then, so a later run can still tell a new one apart. */
  failingTestsBefore?: string[];
  escalated: boolean;
  cost: number;
  costByRole: Record<Role, number>;
  /** What the person wrote to the run that came too late for any step to read, for the app to send next. */
  unheard?: string[];
}

export type Emit = (event: RuntimeEvent) => void;
