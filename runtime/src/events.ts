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
  /** The command's program couldn't be found, so the check never ran. */
  missing?: boolean;
  /** The check failed before Shoji changed anything too, so it isn't the thread's to fix. */
  failedBefore?: boolean;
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
  /** A tool call. `target` is the file, folder, pattern or command it was used on, and `at` when it started. */
  | { type: "tool"; step: string; tool: string; target: string; at?: number }
  /** What the step is doing from `at` until its next event: waiting on its model's answer, or running the checks. */
  | { type: "doing"; step: string; what: "thinking" | "checks"; at: number }
  | { type: "call"; call: CallRecord }
  | { type: "checks"; step: string; results: CheckResult[] }
  /** What failed before the thread's first build, as soon as Shoji has looked, for later runs to leave alone. */
  | { type: "baseline"; failingBefore: string[]; failingTestsBefore: string[] }
  /** A step wants a command that isn't a check and that the person hasn't allowed, or with `tool`, an MCP tool
   *  that may change something, named as "server: tool". It waits for an answer. */
  | { type: "ask"; step: string; command: string; tool?: true }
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
