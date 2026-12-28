import { labelOf, type ModelId, MODELS, shortName, tokensCost } from "../../runtime/src/models";
import { STACKS } from "../../runtime/src/stack";
import type { LedgerCall, LedgerThread } from "../bridge";
import { stackOf, stackSummary } from "../stack/lock";

function known(model: string): model is ModelId {
  return model in MODELS;
}

/** What a call would have cost on another model with the same tokens. */
export function priceAs(model: ModelId, call: LedgerCall): number {
  return tokensCost(model, {
    input: call.inputTokens,
    cacheWrite: call.cacheWriteTokens,
    cacheRead: call.cacheReadTokens,
    output: call.outputTokens,
  });
}

/** The one model a thread is compared against: its stack's Plan model. */
export function baselineModel(thread: LedgerThread): ModelId {
  return stackOf(thread.stack)?.plan.model ?? "claude-opus-5-5";
}

export function callsOf(thread: LedgerThread): LedgerCall[] {
  return thread.runs.flatMap((run) => run.calls);
}

export function threadSpend(thread: LedgerThread): number {
  return callsOf(thread).reduce((sum, call) => sum + call.cost, 0);
}

/** Whether a model charges nothing: it runs on this computer, on a plan or a free tier, or OpenRouter offers it
 *  free. */
export function chargesNothing(model: string): boolean {
  // Ollama's and a plan's models are free wherever they came from, even before the app has found them again.
  if (/^(ollama|chatgpt)\//.test(model)) return true;
  const info = known(model) ? MODELS[model] : undefined;
  return !!info && (info.billing !== undefined || (info.input === 0 && info.output === 0));
}

/** Whether a thread ran free work, so it's compared with Claude rather than with its own Plan model, which also
 *  charges nothing. */
export const comparedWithClaude = (thread: LedgerThread) => chargesNothing(baselineModel(thread));

/** The same calls priced on Claude's Balanced stack, each step on the model that stack gives its role. */
export function claudeCost(thread: LedgerThread): number {
  const balanced = STACKS.balanced as Record<string, { model: ModelId }>;
  return callsOf(thread).reduce(
    (sum, call) => sum + (call.role in balanced ? priceAs(balanced[call.role].model, call) : call.cost),
    0,
  );
}

/** The same calls priced as if every step had run on the baseline model, or for free work on Claude. An estimate:
 *  that model would have taken its own path. A call on a model this version doesn't list keeps its cost. */
export function oneModelCost(thread: LedgerThread): number {
  if (comparedWithClaude(thread)) return claudeCost(thread);
  const baseline = baselineModel(thread);
  return callsOf(thread).reduce((sum, call) => sum + (known(call.model) ? priceAs(baseline, call) : call.cost), 0);
}

/** What a thread is compared with, by name: its Plan model, or Claude for free work. */
export const baselineName = (thread: LedgerThread) =>
  comparedWithClaude(thread) ? "Claude" : modelLabel(baselineModel(thread));

export const accepted = (thread: LedgerThread) => thread.committed !== null;

/** A trial replays accepted tasks on another stack. It spends, but it isn't work to accept. */
export const isTrial = (thread: LedgerThread) => thread.runs[0]?.kind === "trial";

/** Scout reading a project to write its SHOJI.md. It spends once per project, and isn't work to accept either. */
export const isNotes = (thread: LedgerThread) => thread.runs[0]?.kind === "notes";

/** A test of a stack: one short message to each seat's model. It spends a little, and isn't work to accept either. */
export const isTest = (thread: LedgerThread) => thread.runs[0]?.kind === "test";

/** Work the person asked for and can accept, as against a trial, a project's notes or a stack test. */
export const isWork = (thread: LedgerThread) => !isTrial(thread) && !isNotes(thread) && !isTest(thread);

/** Runs that pick the work up where it stopped, at the thread's limit or a provider's, rather than redo it: Keep
 *  going, Pick up where it stopped, and Carry on with another provider. */
const PICKED_UP = /^(Keep going|Pick up where it stopped|Carry on with .+)$/;

/** A run that redid the work: changes the person asked for, or the plan built again from the start. */
export const reworked = (run: LedgerThread["runs"][number]) =>
  (run.kind === "changes" && !PICKED_UP.test(run.ask ?? "")) || run.kind === "rebuild";

/** Accepted without a request for changes. */
export const firstTry = (thread: LedgerThread) => accepted(thread) && !thread.runs.some(reworked);

/** "2026-10" for the month a thread started in, in local time. */
export function monthOf(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** What each day of a month cost, by when each call was made, from the 1st. */
export function dailySpend(threads: LedgerThread[], month: string): number[] {
  const [year, m] = month.split("-").map(Number);
  const days = new Array<number>(new Date(year, m, 0).getDate()).fill(0);
  for (const call of threads.flatMap(callsOf)) {
    if (monthOf(call.at) === month) days[new Date(call.at).getDate() - 1] += call.cost;
  }
  return days;
}

/** Days of a month, both counted from 0 and both in it. */
export interface DaySpan {
  from: number;
  to: number;
}

/** A month's weeks, Monday to Sunday, cut where the month begins and ends. */
export function weeksOf(month: string): DaySpan[] {
  const [year, m] = month.split("-").map(Number);
  const last = new Date(year, m, 0).getDate() - 1;
  // How many days of its week come before the 1st.
  const before = (new Date(year, m - 1, 1).getDay() + 6) % 7;
  const weeks: DaySpan[] = [];
  for (let from = 0; from <= last; from = weeks.at(-1)!.to + 1)
    weeks.push({ from, to: Math.min(last, from + 6 - (from ? 0 : before)) });
  return weeks;
}

/** What each project's threads cost in a month, the dearest first. */
export function projectSpend(threads: LedgerThread[], month: string): { repo: string; spent: number }[] {
  const spent = new Map<string, number>();
  for (const t of threads) {
    if (monthOf(t.startedAt) === month) spent.set(t.repo, (spent.get(t.repo) ?? 0) + threadSpend(t));
  }
  return [...spent].map(([repo, cost]) => ({ repo, spent: cost })).sort((a, b) => b.spent - a.spent);
}

export function monthName(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return new Date(year, m - 1, 1).toLocaleString("en", { month: "long", year: "numeric" });
}

export interface MonthSummary {
  threads: LedgerThread[];
  spent: number;
  /** One-model cost minus what was spent, across the month. */
  saved: number;
  accepted: number;
  /** Spend over accepted threads; rejected and abandoned threads still count as spend. */
  perAccepted: number | null;
  /** Threads the sidebar calls settled: committed, failed, stopped, discarded or archived. One that still waits for
   *  the person hasn't come out either way. Trials don't count. */
  settled: number;
  /** How many of those were accepted without a request for changes, and their share. */
  firstTries: number;
  firstTry: number | null;
  trials: number;
  /** Projects Scout read for their notes. */
  notes: number;
  /** Tests of a stack. */
  tests: number;
}

/** How a thread that waits for nothing more came out. */
const SETTLED = new Set(["Committed", "Failed", "Stopped", "Not accepted"]);

export function summarize(threads: LedgerThread[], month: string): MonthSummary {
  const inMonth = threads.filter((t) => monthOf(t.startedAt) === month);
  const spent = inMonth.reduce((sum, t) => sum + threadSpend(t), 0);
  // A stack test is spend, but it isn't work that one model could have done instead.
  const compared = inMonth.filter((t) => !isTest(t));
  const saved = compared.reduce((sum, t) => sum + oneModelCost(t) - threadSpend(t), 0);
  const acceptedCount = inMonth.filter(accepted).length;
  const settled = inMonth.filter((t) => isWork(t) && (t.discardedAt || t.archivedAt || SETTLED.has(outcome(t))));
  const firstTries = settled.filter(firstTry).length;
  return {
    threads: inMonth,
    spent,
    saved,
    accepted: acceptedCount,
    perAccepted: acceptedCount ? spent / acceptedCount : null,
    settled: settled.length,
    firstTries,
    firstTry: settled.length ? firstTries / settled.length : null,
    trials: inMonth.filter(isTrial).length,
    notes: inMonth.filter(isNotes).length,
    tests: inMonth.filter(isTest).length,
  };
}

/** Months with threads, newest first. */
export function months(threads: LedgerThread[]): string[] {
  return [...new Set(threads.map((t) => monthOf(t.startedAt)))].sort().reverse();
}

export function modelLabel(model: string): string {
  return known(model) ? labelOf(model) : model;
}

/** The models a thread used, short names in the order it first used them. */
export function modelsUsed(thread: LedgerThread): string[] {
  return [...new Set(callsOf(thread).map((call) => shortName(modelLabel(call.model))))];
}

export interface ReceiptLine {
  step: string;
  role: string;
  model: string;
  cost: number;
}

export interface Receipt {
  lines: ReceiptLine[];
  tokensIn: number;
  tokensOut: number;
  /** Share of input tokens read from the provider's cache. */
  cacheReuse: number | null;
  total: number;
  oneModel: number;
  baseline: ModelId;
  /** What the thread is compared with, by name: its Plan model, or Claude for free work. */
  baselineName: string;
}

/** A thread's calls, one line per step and model, in the order they ran. A lead's turns come between the seats
 *  it calls, so they gather on its one line, where it first spoke. So do the calls of several builders at once,
 *  which are all Build's, on a line for each model. */
export function receipt(thread: LedgerThread): Receipt {
  const lines: ReceiptLine[] = [];
  for (const call of callsOf(thread)) {
    const part = /^part-\d+$/.test(call.step);
    const step = part ? "build" : call.step;
    const last =
      step === "lead"
        ? lines.findLast((l) => l.step === "lead")
        : part
          ? lines.findLast((l) => l.step === step && l.model === call.model)
          : lines[lines.length - 1];
    if (last && last.step === step && last.model === call.model) last.cost += call.cost;
    else lines.push({ step, role: call.role, model: call.model, cost: call.cost });
  }
  const calls = callsOf(thread);
  const tokensIn = calls.reduce((sum, c) => sum + c.inputTokens + c.cacheWriteTokens + c.cacheReadTokens, 0);
  const cached = calls.reduce((sum, c) => sum + c.cacheReadTokens, 0);
  return {
    lines,
    tokensIn,
    tokensOut: calls.reduce((sum, c) => sum + c.outputTokens, 0),
    cacheReuse: tokensIn ? cached / tokensIn : null,
    total: threadSpend(thread),
    oneModel: oneModelCost(thread),
    baseline: baselineModel(thread),
    baselineName: baselineName(thread),
  };
}

/** How a thread ended, in a word or two. */
export function outcome(thread: LedgerThread): string {
  if (accepted(thread)) return "Committed";
  if (isTrial(thread)) return thread.runs[0].status === null ? "Running" : "Trial";
  if (isNotes(thread)) {
    const status = thread.runs[0].status;
    if (status === null) return "Running";
    return status === "ready" ? "Notes written" : status === "stopped" ? "Stopped" : "Failed";
  }
  if (isTest(thread)) {
    const status = thread.runs[0].status;
    return status === null ? "Running" : status === "ready" ? "All answered" : "Not all answered";
  }
  const last = thread.runs[thread.runs.length - 1];
  switch (last?.status) {
    case null:
    case undefined:
      return "Running";
    // The same words the thread list uses: work that's ready waits to be accepted, unless it was thrown away.
    case "ready":
      return thread.discardedAt ? "Not accepted" : "Ready to accept";
    case "needs-work":
      return "Needs work";
    case "stopped":
      return "Stopped";
    case "interrupted":
      return "Cut off";
    case "planned":
      return "Plan ready";
    case "answered":
      return "Answered";
    default:
      return "Failed";
  }
}

function field(value: string | number): string {
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** One row per thread, every number in dollars to four places, for a spreadsheet. */
export function toCsv(threads: LedgerThread[]): string {
  const header = [
    "started",
    "task",
    "project",
    "branch",
    "stack",
    "outcome",
    "commit",
    "requests for changes",
    "cost",
    "one-model estimate",
    "one model",
  ];
  const rows = threads.map((t) => [
    new Date(t.startedAt).toISOString(),
    t.task.split("\n")[0],
    t.repo,
    t.branch,
    stackSummary(t.stack),
    outcome(t),
    t.committed ?? "",
    t.runs.filter(reworked).length,
    threadSpend(t).toFixed(4),
    oneModelCost(t).toFixed(4),
    modelLabel(baselineModel(t)),
  ]);
  return [header, ...rows].map((row) => row.map(field).join(",")).join("\n") + "\n";
}

const DID: Record<string, string> = { scout: "read", plan: "planned", build: "built", review: "reviewed" };

/** Which model did what in a thread, as one line: "Haiku read, Opus planned, Sonnet built, Haiku reviewed". A
 *  role that moved up a model names both: "Sonnet and Opus built". */
export function routingLine(thread: LedgerThread): string {
  const byRole = new Map<string, string[]>();
  for (const call of callsOf(thread)) {
    if (!(call.role in DID)) continue;
    const model = shortName(modelLabel(call.model));
    const models = byRole.get(call.role) ?? [];
    if (!models.includes(model)) byRole.set(call.role, [...models, model]);
  }
  return [...byRole].map(([role, models]) => `${models.join(" and ")} ${DID[role]}`).join(", ");
}
