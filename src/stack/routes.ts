import { MODELS, PROVIDER_NAMES, providerOf, type ModelId, type ProviderId } from "../../runtime/src/models";
import { ROLES, type Stack } from "../../runtime/src/stack";
import type { ProviderPreset } from "./presets";

/** Another way to carry on a thread whose free tier or plan ran out: its stack with the seats that ran on that
 *  provider moved to one the person has connected. */
export interface Route {
  /** Who takes over, as the person knows them: "Ollama", or "Ollama and Anthropic". */
  name: string;
  stack: Stack;
}

/** At most this many routes are offered, so the choice stays a glance. */
const MOST = 2;

/** A model that spends nothing: on this computer, on the person's plan, or on a free tier. Ollama's models are
 *  local even before Shoji has listed them. */
const costsNothing = (model: ModelId) => {
  const billing = MODELS[model]?.billing;
  return billing === "local" || billing === "plan" || billing === "free" || providerOf(model) === "ollama";
};

/**
 * The routes a thread can carry on with when `limited` ran out: each connected preset, and the person's own stack,
 * fill the seats that were on `limited` and leave the rest where they are. Routes that spend nothing come first,
 * since a free tier running out is no reason to start paying. `reaches` says which models the person can run now.
 */
export function carryOnRoutes(
  stack: Stack,
  limited: ProviderId,
  candidates: ProviderPreset[],
  reaches: (model: ModelId) => boolean,
  /** A provider's name as the person knows it, such as LM Studio for the local server that answered. */
  nameOf: (provider: ProviderId) => string = (provider) => PROVIDER_NAMES[provider],
): Route[] {
  const moved = ROLES.filter((role) => providerOf(stack[role].model) === limited);
  if (!moved.length) return [];
  const routes: (Route & { free: boolean })[] = [];
  for (const candidate of candidates) {
    const seats = moved.map((role) => [role, candidate.stack[role]] as const);
    if (seats.some(([, seat]) => providerOf(seat.model) === limited || !reaches(seat.model))) continue;
    const next = { ...stack, ...Object.fromEntries(seats) } as Stack;
    const name = [...new Set(seats.map(([, seat]) => nameOf(providerOf(seat.model))))].join(" and ");
    if (routes.some((r) => r.name === name)) continue;
    routes.push({ name, stack: next, free: seats.every(([, seat]) => costsNothing(seat.model)) });
  }
  return routes
    .sort((a, b) => Number(b.free) - Number(a.free))
    .slice(0, MOST)
    .map(({ name, stack }) => ({ name, stack }));
}

/** When a limit lifts, as the person reads it: "at 4:00 PM", "tomorrow at 12:00 AM", or "on Friday at 9:00 AM". */
export function opensAt(at: number, now = Date.now()): string {
  const when = new Date(at);
  const time = when.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(when) - day(new Date(now))) / 86_400_000);
  if (days <= 0) return `at ${time}`;
  if (days === 1) return `tomorrow at ${time}`;
  return `on ${when.toLocaleDateString([], { weekday: "long" })} at ${time}`;
}

/** A stack a thread can be handed to at any time, from its next run: the person's own, or one of the presets their
 *  connections allow. */
export interface HandOff {
  name: string;
  stack: Stack;
  /** Who runs it, as the person knows them: "Anthropic", or "Ollama and Anthropic". */
  who: string;
  /** The thread runs on it now. */
  current: boolean;
}

/** Who runs a stack, as the person knows them, in the order its seats name them. */
export function whoRuns(stack: Stack, nameOf: (provider: ProviderId) => string = (p) => PROVIDER_NAMES[p]): string {
  return [...new Set(ROLES.map((role) => nameOf(providerOf(stack[role].model))))].join(" and ");
}

/**
 * Where a thread can be handed: the person's own stack, at the thread's tier, then each preset whose every seat
 * the person can run now. Only offered when there is somewhere else to go.
 */
export function handOffs(
  stack: Stack,
  own: Stack,
  candidates: ProviderPreset[],
  reaches: (model: ModelId) => boolean,
  nameOf: (provider: ProviderId) => string = (p) => PROVIDER_NAMES[p],
): HandOff[] {
  const same = (a: Stack, b: Stack) => JSON.stringify(a) === JSON.stringify(b);
  const options = [{ name: "Your stack", stack: own }, ...candidates].filter((o) =>
    ROLES.every((role) => reaches(o.stack[role].model)),
  );
  if (options.length < 2) return [];
  return options.map((o) => ({ name: o.name, stack: o.stack, who: whoRuns(o.stack, nameOf), current: same(o.stack, stack) }));
}
