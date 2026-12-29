import { AGENTS, isAgentKind, seatModelLabel, type AgentKind } from "../../runtime/src/agents";
import { foundModelsIn } from "../../runtime/src/found";
import { applyFound, labelOf, NAMED, providerOf } from "../../runtime/src/models";
import { parseStack, ROLES, STACKS, type Role, type Seat, type Stack, type StackName } from "../../runtime/src/stack";

/** One saved choice of models. */
export interface LockVersion {
  /** When it was saved, in milliseconds since 1970. */
  at: number;
  stack: Stack;
  /** Saved by the person, on Stack or in Setup. Up to Shoji 1.0.1 versions don't say, and picking a preset wrote one. */
  saved?: true;
}

/** stack.lock: every stack the person has saved, oldest first. The last one is in use. */
export interface StackLock {
  versions: LockVersion[];
}

export const ROLE_NAMES: Record<Role, { label: string; does: string }> = {
  scout: { label: "Scout", does: "Finds the files that matter and sums them up." },
  plan: { label: "Plan", does: "Writes the steps the build follows." },
  build: { label: "Build", does: "Edits the code and fixes what the checks catch." },
  review: { label: "Review", does: "Reads the diff and says if it's ready." },
};

export const PRESETS: Record<StackName, string> = {
  balanced: "Balanced",
  opus: "Opus",
  haiku: "Haiku",
};

/** Reads stack.lock. Throws if it isn't one, so a bad file is never taken as an empty history. */
export function parseLock(text: string): StackLock {
  const value: unknown = JSON.parse(text);
  const versions = (value as { versions?: unknown } | null)?.versions;
  if (!Array.isArray(versions)) throw new Error("stack.lock has no list of versions.");
  // A stack can name models on the person's own connections, Ollama's or their ChatGPT plan's, which are known
  // here before Ollama answers or the plan lists them.
  applyFound(NAMED, Object.assign({}, ...versions.map((v: { stack?: unknown } | null) => foundModelsIn(v?.stack))));
  return {
    versions: versions.map((v: { at?: unknown; stack?: unknown; saved?: unknown }) => {
      if (typeof v?.at !== "number") throw new Error("A version in stack.lock has no time.");
      return { at: v.at, stack: parseStack(JSON.stringify(v.stack)), ...(v.saved === true && { saved: true as const }) };
    }),
  };
}

export function serializeLock(lock: StackLock): string {
  return JSON.stringify(lock, null, 2) + "\n";
}

export const sameSeat = (a: Seat, b: Seat) => a.model === b.model && a.effort === b.effort;

export const sameStack = (a: Stack, b: Stack) => ROLES.every((role) => sameSeat(a[role], b[role]));

export function presetOf(stack: Stack): StackName | null {
  return (Object.keys(STACKS) as StackName[]).find((name) => sameStack(STACKS[name], stack)) ?? null;
}

/** The roles whose seat differs from one stack to the next. */
export const changedRoles = (from: Stack, to: Stack) => ROLES.filter((role) => !sameSeat(from[role], to[role]));

export const seatLabel = (seat: Seat) => `${seatModelLabel(seat.model)}, ${EFFORT_NAMES[seat.effort].toLowerCase()}`;

export const EFFORT_NAMES = { low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", max: "Max" } as const;

const VERBS: Record<Role, string> = { plan: "plans", build: "builds", scout: "scouts", review: "reviews" };

const EVERY: Role[] = ["plan", "build", "scout", "review"];

/** "Opus 5.5 plans, Sonnet 5.5 builds, and Haiku 5.5 scouts and reviews." With `roles`, only the steps that run. */
export function describeStack(stack: Stack, roles: Role[] = EVERY): string {
  const byModel = new Map<string, Role[]>();
  for (const role of roles) {
    const label = labelOf(stack[role].model);
    byModel.set(label, [...(byModel.get(label) ?? []), role]);
  }
  // A stack wholly inside one of the person's agents says so once, so it's never read as the same models on a key.
  const kinds = new Set(Object.values(stack).map((seat) => providerOf(seat.model)));
  const [kind] = kinds;
  const inside = kinds.size === 1 && isAgentKind(kind) ? ` in ${AGENTS[kind].name}` : "";
  if (byModel.size === 1) {
    const [label] = byModel.keys();
    return roles === EVERY ? `${label}${inside} takes every step.` : `${label}${inside} ${and(roles.map((r) => VERBS[r]))}.`;
  }
  const parts = [...byModel].map(([label, roles]) => `${label} ${and(roles.map((r) => VERBS[r]))}`);
  const said = `${parts.slice(0, -1).join(", ")}${parts.length > 2 ? "," : ""} and ${parts[parts.length - 1]}`;
  return inside ? `In ${AGENTS[kind as AgentKind].name}: ${said}.` : `${said}.`;
}

function and(words: string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

const before = (seat: Seat): Seat => ({ ...seat, model: seat.model.replace(/-5-6$/, "-5-5") });

/** The presets as they were while the ledger kept only their names, before stack.lock: on the 5.5 models. */
const NAMED_THEN = Object.fromEntries(
  Object.entries(STACKS).map(([name, stack]) => [
    name,
    Object.fromEntries(ROLES.map((role) => [role, before(stack[role])])),
  ]),
) as Record<StackName, Stack>;

/** A ledger thread's stack: the JSON the app has recorded since stack.lock, or an earlier preset name. */
export function stackOf(recorded: string): Stack | null {
  if (recorded in NAMED_THEN) return NAMED_THEN[recorded as StackName];
  try {
    return parseStack(recorded);
  } catch {
    return null;
  }
}

/** A stack in a few words: its preset's name, or each role's model and effort. */
export function stackSummary(recorded: string): string {
  const stack = stackOf(recorded);
  if (!stack) return recorded;
  const preset = presetOf(stack);
  if (preset) return PRESETS[preset];
  const then = (Object.keys(NAMED_THEN) as StackName[]).find((name) => sameStack(NAMED_THEN[name], stack));
  if (then) return `${PRESETS[then]}, on the 5.5 models`;
  return ROLES.map((role) => `${ROLE_NAMES[role].label} ${seatLabel(stack[role])}`).join("; ");
}
