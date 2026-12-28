import type { Stack } from "../../runtime/src/stack";
import type { LedgerThread } from "../bridge";
import { sameStack } from "../stack/lock";
import { TIERS, type Tier, tierStack } from "../stack/tier";
import { formatCost } from "./fold";

/** One task run on two or three tiers at once, each in a thread of its own. The cheapest that passes wins. */
export interface Race {
  id: string;
  repo: string;
  task: string;
  at: number;
  /** In tier order, cheapest first. A thread's id arrives once its run has started. */
  entrants: { tier: Tier; thread?: number }[];
  /** Set once the race is decided, and kept as it was then, whatever the threads do afterwards. */
  result?: RaceResult;
}

export interface RaceResult {
  /** The cheapest entrant that passed its checks and review, or null when none did. */
  winner: Tier | null;
  /** What each entrant's task run cost. */
  costs: Partial<Record<Tier, number>>;
  passed: Tier[];
  /** Entrants Shoji stopped because they had already spent more than the winner, so couldn't win. */
  stopped: Tier[];
}

/** How an entrant stands: still going, passed, or ended without passing. */
export type EntrantState = "running" | "passed" | "not passed" | "stopped";

export interface Standing {
  tier: Tier;
  thread?: number;
  state: EntrantState;
  /** What its task run has cost so far. */
  cost: number;
}

/** The tiers a race runs: every tier from Draft up to the one chosen, less any that would run the same models as a
 *  higher one, as on a plan with one model. Fewer than two leave nothing to race. */
export function raceTiers(tier: Tier, base: Stack): Tier[] {
  const all: Tier[] = ["draft", "balanced", "max"];
  const upTo = all.slice(0, all.indexOf(tier) + 1);
  const racing = upTo.filter((t, i) => !upTo.slice(i + 1).some((above) => sameStack(tierStack(base, t), tierStack(base, above))));
  return racing.length > 1 ? racing : [];
}

/** The tiers a race runs, in words, for the menu that turns it on and the chip that says so. */
export function raceLabel(tiers: Tier[]): string {
  const names = tiers.map((t) => TIERS[t].label);
  return names.length > 2 ? "Race all three" : `Race ${names.join(" and ")}`;
}

/** What a race can spend at most, for the price's tooltip: each entrant has a thread's limit of its own. */
export const raceSays = (most: number, entrants: number) =>
  `Each of the ${entrants} threads stops before any call that could take it past ${formatCost(most)}.`;

/** The race a thread is in, if any. */
export function raceOf(races: Race[], thread: number | undefined): Race | undefined {
  return thread === undefined ? undefined : races.find((r) => r.entrants.some((e) => e.thread === thread));
}

/**
 * How each entrant stands now. Only an entrant's first run counts: that's the task, run on its tier; later runs
 * are the person's own work on it. `spent` has the live totals of threads running in this window.
 */
export function standings(race: Race, ledger: LedgerThread[], spent: Map<number, number>): Standing[] {
  return race.entrants.map(({ tier, thread }) => {
    if (race.result) {
      const state: EntrantState = race.result.passed.includes(tier)
        ? "passed"
        : race.result.stopped.includes(tier)
          ? "stopped"
          : "not passed";
      return { tier, thread, state, cost: race.result.costs[tier] ?? 0 };
    }
    const first = ledger.find((t) => t.id === thread)?.runs[0];
    const cost = (thread !== undefined && first?.status == null ? spent.get(thread) : undefined) ??
      first?.calls.reduce((sum, c) => sum + c.cost, 0) ??
      0;
    if (thread === undefined || !first || first.status === null) return { tier, thread, state: "running", cost };
    return { tier, thread, state: first.status === "ready" ? "passed" : "not passed", cost };
  });
}

/**
 * Whether the race is decided, and how. It is once an entrant has passed and every entrant still running has
 * already spent at least as much, since those can't come in cheaper: they're the ones to stop. With none
 * running and none passed, it's decided with no winner. Equal costs go to the cheaper tier.
 */
export function decide(standing: Standing[]): { result: RaceResult; stop: number[] } | null {
  const passed = standing.filter((s) => s.state === "passed");
  const best = passed.reduce<Standing | null>((b, s) => (!b || s.cost < b.cost ? s : b), null);
  const running = standing.filter((s) => s.state === "running");
  if (running.length && (!best || running.some((s) => s.cost < best.cost))) return null;
  return {
    result: {
      winner: best?.tier ?? null,
      costs: Object.fromEntries(standing.map((s) => [s.tier, s.cost])),
      passed: passed.map((s) => s.tier),
      stopped: running.map((s) => s.tier),
    },
    stop: running.flatMap((s) => (s.thread === undefined ? [] : [s.thread])),
  };
}

/** The race's outcome in a sentence, once it's decided. */
export function outcomeLine(result: RaceResult): string {
  if (!result.winner) return "No tier passed its checks and review.";
  const won = TIERS[result.winner].label;
  const cost = result.costs[result.winner] ?? 0;
  const others = (Object.keys(result.costs) as Tier[]).filter((t) => t !== result.winner);
  const nextBest = others
    .filter((t) => result.passed.includes(t))
    .sort((a, b) => (result.costs[a] ?? 0) - (result.costs[b] ?? 0))[0];
  const saved = nextBest ? (result.costs[nextBest] ?? 0) - cost : 0;
  return saved >= 0.005
    ? `${won} won. It passed for ${formatCost(cost)}, ${formatCost(saved)} less than ${TIERS[nextBest].label}.`
    : `${won} won. It passed for ${formatCost(cost)}.`;
}

/** What past races say about a tier, shown beside Send when the next one is on: which tier wins most, and how often. */
export function raceHint(races: Race[], repo: string | null): string | null {
  const decided = races.filter((r) => r.result && (!repo || r.repo === repo));
  if (decided.length < 2) return null;
  const wins = new Map<Tier, number>();
  for (const r of decided) if (r.result!.winner) wins.set(r.result!.winner, (wins.get(r.result!.winner) ?? 0) + 1);
  const [tier, count] = [...wins].sort((a, b) => b[1] - a[1])[0] ?? [];
  if (!tier || !count) return null;
  return `${TIERS[tier].label} won ${count} of ${decided.length} races in this project`;
}
