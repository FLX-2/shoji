import { removeCopy, scratchCopy } from "./copy";
import type { RuntimeEvent, ThreadResult } from "./events";
import { commitDiff } from "./git";
import { approves, runThread } from "./pipeline";
import { defaultChecks } from "./project";
import type { ModelProvider } from "./provider";
import type { Stack } from "./stack";
import { Workspace } from "./workspace";

/** An accepted task to replay. */
export interface TrialTask {
  task: string;
  /**
   * The commit the person accepted. Shoji commits a thread's work as one commit, so its parent is
   * where the task started.
   */
  commit: string;
  /** What the task cost when it first ran, in dollars. */
  was: number;
}

export interface TrialOutcome extends TrialTask {
  cost: number;
  status: ThreadResult["status"];
  reason?: string;
  /** The task finished and every check passed, or the project has none. */
  checksPassed: boolean;
  approved: boolean;
  /** What the candidate changed, empty if it changed nothing. */
  diff: string;
  /** What the accepted commit changed, to set beside it. */
  accepted: string;
}

/** What a trial found: each replayed task, and the totals to set against how they first ran. */
export interface Briefing {
  stack: Stack;
  outcomes: TrialOutcome[];
  cost: number;
  was: number;
  /** Tasks never started because the trial's cap ran out. */
  skipped: number;
}

export type TrialEvent =
  | { type: "task"; index: number; total: number; task: string }
  | { type: "runtime"; index: number; event: RuntimeEvent }
  | { type: "outcome"; index: number; outcome: TrialOutcome }
  | { type: "briefing"; briefing: Briefing };

export interface TrialInput {
  /** The person's project. Trials never touch it: each task runs in a scratch copy. */
  root: string;
  tasks: TrialTask[];
  stack: Stack;
  provider: ModelProvider;
  /** Hard spending cap for the whole trial, in dollars. */
  cap: number;
  /** Patterns, as in .gitignore, for files no role may read, change or list. */
  privateFiles?: string[];
  /** The check commands for a copy; the project's own scripts by default. */
  checks?: (copy: string) => string[];
  emit: (event: TrialEvent) => void;
}

/** Ran to the end, ready or not. Stopped and failed runs say nothing about the candidate's work. */
export const finished = (status: ThreadResult["status"]) => status === "ready" || status === "needs-work";

/** Below this, no task could get past its scout, so the rest are skipped. */
const LEAST_FOR_A_TASK = 0.005;

/**
 * Replays accepted tasks on a candidate stack, each in a scratch copy of the project at the commit
 * it started from, within one cap for the whole trial.
 */
export async function runTrial(input: TrialInput): Promise<Briefing> {
  const { tasks, stack, emit } = input;
  const outcomes: TrialOutcome[] = [];
  let spent = 0;
  let skipped = 0;

  for (const [index, task] of tasks.entries()) {
    const left = input.cap - spent;
    if (left < LEAST_FOR_A_TASK) {
      skipped = tasks.length - index;
      break;
    }
    emit({ type: "task", index, total: tasks.length, task: task.task });
    let outcome: TrialOutcome;
    let copy: string | null = null;
    let accepted = "";
    try {
      copy = scratchCopy(input.root, `${task.commit}^`);
      accepted = commitDiff(copy, task.commit);
      const result = await runThread({
        task: task.task,
        stack,
        provider: input.provider,
        workspace: new Workspace(copy, input.privateFiles),
        checks: (input.checks ?? defaultChecks)(copy),
        cap: left,
        emit: (event) => emit({ type: "runtime", index, event }),
      });
      outcome = {
        ...task,
        cost: result.cost,
        status: result.status,
        reason: result.reason,
        checksPassed: finished(result.status) && result.checks.every((c) => c.ok),
        approved: approves(result.review),
        diff: result.diff,
        accepted,
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      outcome = {
        ...task,
        cost: 0,
        status: "failed",
        reason,
        checksPassed: false,
        approved: false,
        diff: "",
        accepted,
      };
    } finally {
      if (copy) removeCopy(copy);
    }
    spent += outcome.cost;
    outcomes.push(outcome);
    emit({ type: "outcome", index, outcome });
    if (outcome.status === "stopped") {
      skipped = tasks.length - index - 1;
      break;
    }
  }

  const briefing: Briefing = {
    stack,
    outcomes,
    cost: spent,
    was: outcomes.reduce((sum, o) => sum + o.was, 0),
    skipped,
  };
  emit({ type: "briefing", briefing });
  return briefing;
}

/** A briefing in plain words, for the terminal. */
export function describeBriefing(b: Briefing): string {
  const n = b.outcomes.length;
  const share = (count: number) => `${count} of ${n}`;
  const done = b.outcomes.filter((o) => finished(o.status));
  const cost = done.reduce((sum, o) => sum + o.cost, 0);
  const was = done.reduce((sum, o) => sum + o.was, 0);
  const change = was > 0 ? Math.round(((cost - was) / was) * 100) : 0;
  const lines = [
    `Replayed ${n} ${n === 1 ? "task" : "tasks"}${b.skipped ? `; ${b.skipped} skipped when the cap ran out` : ""}. The trial cost $${b.cost.toFixed(4)}.`,
    done.length
      ? `The ${done.length} that finished cost $${cost.toFixed(4)}, against $${was.toFixed(4)} when they first ran (${change <= 0 ? `${-change}% less` : `${change}% more`}).`
      : "No task finished, so there's no cost to compare.",
    `Checks passed on ${share(b.outcomes.filter((o) => o.checksPassed).length)}.`,
    `The review approved ${share(b.outcomes.filter((o) => o.approved).length)}.`,
  ];
  for (const o of b.outcomes) {
    lines.push(
      `  ${o.status.padEnd(10)} $${o.cost.toFixed(4)}  ${o.task.split("\n")[0]}${o.reason ? ` (${o.reason})` : ""}`,
    );
  }
  return lines.join("\n");
}
