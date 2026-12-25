import { MODELS, type ModelId } from "../../runtime/src/models";
import { ROLES, type Stack } from "../../runtime/src/stack";
import type { LedgerCall, LedgerRun, LedgerThread } from "../bridge";
import { chargesNothing, isWork, priceAs } from "../receipts/receipts";
import { formatCost } from "../thread/fold";
import type { RouteKind } from "../thread/route";

/** What a send is likely to cost: the middle half of what the person's own runs like it cost. */
export interface PriceGuess {
  low: number;
  high: number;
  /** How many past runs it's read from. */
  from: number;
  /** The runs were picked for being like this task, not just recent. */
  like: boolean;
}

/** Fewer runs than this, and there's nothing honest to guess from. */
const LEAST = 3;
const RECENT = 20;
/** The most alike tasks read, and how alike a task must be to count. */
const MOST_ALIKE = 8;
const ALIKE = 0.2;

/** A value part way through sorted numbers, read between the two either side of it. */
export function quantile(sorted: number[], q: number): number {
  const at = (sorted.length - 1) * q;
  const below = Math.floor(at);
  const above = Math.min(sorted.length - 1, below + 1);
  return sorted[below] + (sorted[above] - sorted[below]) * (at - below);
}

const SMALL = new Set(
  "the and for with that this from into onto when then than make add use show the are can its it's not all any our your their have has should".split(
    " ",
  ),
);

/** The words that say what a task is about. */
function words(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2 && !SMALL.has(w)),
  );
}

/** How alike two tasks are by their words: shared words over all of them, from 0 to 1. */
export function alike(a: string, b: string): number {
  const x = words(a);
  const y = words(b);
  if (!x.size || !y.size) return 0;
  let shared = 0;
  for (const w of x) if (y.has(w)) shared++;
  return shared / (x.size + y.size - shared);
}

/** What a call would charge on this model: nothing on a plan or this computer, whose list prices only serve
 *  Receipts' comparisons. */
const charged = (model: ModelId, call: LedgerCall) => (chargesNothing(model) ? 0 : priceAs(model, call));

/** A run's calls priced on the models this stack gives their roles, since the next run uses this stack. */
function pricedOn(stack: Stack, calls: LedgerCall[]): number {
  return calls.reduce((sum, c) => sum + (c.model in MODELS ? charged(stack[c.role].model, c) : c.cost), 0);
}

/** Whether no step of a stack charges an API key: each runs on the person's plan, their computer or a free tier. */
export const noCharge = (stack: Stack): boolean => ROLES.every((role) => chargesNothing(stack[role].model));

const guess = (costs: number[], like: boolean): PriceGuess | null => {
  if (costs.length < LEAST) return null;
  const sorted = [...costs].sort((a, b) => a - b);
  return { low: quantile(sorted, 0.25), high: quantile(sorted, 0.75), from: sorted.length, like };
};

/** A thread's first run, and whether it was a quick change: one that skipped Plan. */
function firstRun(thread: LedgerThread): LedgerRun | undefined {
  const run = thread.runs[0];
  return run?.kind === "task" && run.status && run.status !== "planned" && run.status !== "answered" ? run : undefined;
}

/**
 * What a new task is likely to cost on this stack, until its first result: the middle half of the first runs of
 * the person's tasks most like it, or of their recent ones when too few are alike. A quick change is guessed from
 * quick changes, and a full task from full ones. Null until there are enough.
 */
export function taskPrice(threads: LedgerThread[], stack: Stack, task: string, quick = false): PriceGuess | null {
  const finished = threads
    .filter(isWork)
    .flatMap((t) => {
      const run = firstRun(t);
      return run ? [{ thread: t, run, planned: run.calls.some((c) => c.role === "plan") }] : [];
    })
    .sort((a, b) => b.thread.startedAt - a.thread.startedAt);
  // Read from the same kind of run when there are enough of them; a quick change costs far less than a full task.
  const same = finished.filter((p) => p.planned === !quick);
  const pool = same.length >= LEAST ? same : finished;
  const ranked = pool
    .map((p) => ({ ...p, alike: alike(task, p.thread.task) }))
    .filter((p) => p.alike >= ALIKE)
    .sort((a, b) => b.alike - a.alike)
    .slice(0, MOST_ALIKE);
  // Read from full tasks, a quick change costs what their steps after the plan did: it runs no Scout and no Plan.
  const cost = (p: (typeof finished)[number]) =>
    pricedOn(stack, quick ? p.run.calls.filter((c) => c.role === "build" || c.role === "review") : p.run.calls);
  if (ranked.length >= LEAST) return guess(ranked.map(cost), true);
  return guess(pool.slice(0, RECENT).map(cost), false);
}

/** What a run of this kind in a thread is likely to cost on this stack: the middle half of the person's recent
 *  runs of that kind, in any thread. Null until there are enough. */
export function runPrice(threads: LedgerThread[], stack: Stack, kinds: LedgerRun["kind"][]): PriceGuess | null {
  const runs = threads
    .filter(isWork)
    .flatMap((t) => t.runs.filter((r) => kinds.includes(r.kind) && r.status && r.calls.length))
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, RECENT);
  return guess(
    runs.map((r) => pricedOn(stack, r.calls)),
    false,
  );
}

/** The runs a message on each route in a thread starts, whose past costs price it before it's sent. */
const ROUTE_RUNS: Partial<Record<RouteKind, LedgerRun["kind"][]>> = {
  change: ["changes"],
  replan: ["replan"],
  review: ["review"],
  answer: ["question"],
};

/** What a message on this route in a thread is likely to cost, or null when there's nothing to tell from. */
export function routePrice(threads: LedgerThread[], stack: Stack, route: RouteKind): PriceGuess | null {
  const kinds = ROUTE_RUNS[route];
  const own = kinds ? runPrice(threads, stack, kinds) : null;
  if (own || route !== "answer") return own;
  // Before there are questions to go by: an answer is Scout's alone, and reads the project as Scout does for a task.
  const reads = threads
    .filter(isWork)
    .flatMap((t) => t.runs.filter((r) => r.kind === "task" && r.status))
    .sort((a, b) => b.startedAt - a.startedAt)
    .map((r) => r.calls.filter((c) => c.role === "scout"))
    .filter((calls) => calls.length > 0)
    .slice(0, RECENT);
  return guess(
    reads.map((calls) => pricedOn(stack, calls)),
    false,
  );
}

/** Dollars as the box shows them: two significant figures, as Home's estimate always has. */
const shown = (dollars: number) => formatCost(Number(dollars.toPrecision(2)));

/** The price in the box before Send: the range the person's runs like it cost, then the most the limit allows. Where
 *  nothing is charged (`free`, from noCharge) it says so instead of naming amounts that would never be spent. */
export function priceLine(price: PriceGuess | null, most: number, free = false): string {
  if (free) return "No API charge";
  const limit = `at most ${shown(most)}`;
  if (!price) return limit;
  // The limit holds whatever the task usually costs, so the range stops at it.
  if (price.low >= most) return limit;
  const low = shown(price.low);
  const high = shown(Math.min(price.high, most));
  return `${low === high ? `about ${low}` : `${low}–${high}`} · ${limit}`;
}

/** Where the range comes from, and why the most is what it is, for the price's tooltip. */
export function priceSays(
  price: PriceGuess | null,
  most: number,
  { what = "thread", runs = "tasks", free = false }: { what?: string; runs?: string; free?: boolean } = {},
): string {
  if (free) return "Every step runs on your plan, on this computer or free, so none of it is charged to an API key.";
  const stop = `Shoji stops the ${what} before any call that could take it past ${shown(most)}.`;
  if (!price) return `${stop} Once you've finished a few, the range your own runs like this one cost shows here too.`;
  const from = price.like
    ? `The middle half of what ${price.from} of your tasks most like this one cost`
    : `The middle half of what your last ${price.from} ${runs} cost`;
  return `${from}, priced on the models this would run on. ${stop}`;
}
