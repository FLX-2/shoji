import { useMemo } from "react";
import { foundModelsIn } from "../../runtime/src/found";
import { applyFound } from "../../runtime/src/models";
import { parseStack, ROLES, STACKS, type Stack, type StackName } from "../../runtime/src/stack";
import { CLAUDE_PLAN_STACK, CODEX_STACK } from "./agents";
import { PRESETS, sameStack, type LockVersion, type StackLock } from "./lock";
import { OPENAI_STACK, type ProviderPreset } from "./presets";
import { tierStack, TIERS, type Tier } from "./tier";

/** What new threads run on in place of the person's own stack, picked in Home's drawer: a preset, or a stack with a
 *  step changed there. It never touches stack.lock, which only Stack and Setup save to. */
export interface StackPick {
  /** The preset's name, or for an edited one the name of the stack it began as. */
  name: string;
  stack: Stack;
  /** A step was changed in the drawer. */
  edited?: true;
}

export const OWN_STACK = "Your stack";

/** What the bar calls the stack new threads run on. */
export const pickName = (pick: StackPick | null) =>
  !pick ? OWN_STACK : pick.edited ? `${pick.name}, edited` : pick.name;

/** The pick after one step changes: the person's own stack or a preset again when the change lands on one. */
export function editPick(from: StackPick | null, next: Stack, own: Stack, presets: ProviderPreset[]): StackPick | null {
  if (sameStack(next, own)) return null;
  const preset = presets.find((p) => sameStack(p.stack, next));
  return preset ? { name: preset.name, stack: preset.stack } : { name: from?.name ?? OWN_STACK, stack: next, edited: true };
}

/** A pick as it runs now. A preset is what it is today, so one kept across an update moves to its new models; while
 *  its provider is away it's what it was when picked. One that can't be read is no pick. */
export function usePick(kept: StackPick | null | undefined, presets: ProviderPreset[]): StackPick | null {
  const key = JSON.stringify(kept ?? null);
  const pick = useMemo((): StackPick | null => {
    const value = JSON.parse(key) as StackPick | null;
    if (!value) return null;
    try {
      // It can name models on the person's own connections, which are known here before those answer.
      applyFound("picked", foundModelsIn(value.stack));
      return { ...value, stack: parseStack(JSON.stringify(value.stack)) };
    } catch {
      return null;
    }
  }, [key]);
  const live = pick && !pick.edited && presets.find((p) => p.name === pick.name);
  return live ? { name: live.name, stack: live.stack } : pick;
}

/** The presets whose models don't depend on what a provider answers. */
const FIXED: ProviderPreset[] = [
  ...(Object.keys(STACKS) as StackName[]).map((name) => ({ name: PRESETS[name], stack: STACKS[name] })),
  { name: "On my Claude plan", stack: CLAUDE_PLAN_STACK },
  { name: "On my ChatGPT plan with Codex", stack: CODEX_STACK },
  { name: "OpenAI", stack: OPENAI_STACK },
];

const presetNow = (stack: Stack) => FIXED.find((p) => sameStack(p.stack, stack));

/** The same stack on the models before 5.6, as the presets were then. */
const then = (stack: Stack) =>
  Object.fromEntries(ROLES.map((r) => [r, { ...stack[r], model: stack[r].model.replace(/-5-6$/, "-5-5") }])) as Stack;

const wasPreset = (stack: Stack) => FIXED.some((p) => sameStack(p.stack, stack) || sameStack(then(p.stack), stack));

/**
 * The versions that are the person's own, oldest first; the last is their stack. Up to Shoji 1.0.1 every preset picked
 * on Home was saved as a version too, and so was going back, so one from then that is just a preset, or the same as the
 * one before it once those are out, is left out. Nothing leaves the file.
 */
export function ownVersions(lock: StackLock): LockVersion[] {
  const last = lock.versions.at(-1);
  const own: LockVersion[] = [];
  for (const v of lock.versions) {
    const before = own.at(-1);
    // A preset as it was before 5.6 is no pick that can be put back, so in use it stays the person's stack.
    const theirs = !wasPreset(v.stack) || (v === last && !presetNow(v.stack));
    if (v.saved || (theirs && !(before && sameStack(before.stack, v.stack)))) own.push(v);
  }
  return own.length ? own : lock.versions.slice(-1);
}

/** The preset an earlier Shoji left in use as the last version: it stays what new threads run on, now as a pick. */
export function pickLeft(lock: StackLock): StackPick | null {
  const last = lock.versions.at(-1);
  const preset = last && !last.saved && presetNow(last.stack);
  return !preset || ownVersions(lock).at(-1) === last ? null : preset;
}

/** A thread's stack by its preset's name, and its tier when that moved it: "Opus" or "Opus, Draft". Null when it's
 *  none of Claude's presets. */
export function presetSays(stack: Stack): string | null {
  for (const tier of ["balanced", "draft", "max"] as Tier[])
    for (const name of Object.keys(STACKS) as StackName[])
      if (sameStack(tierStack(STACKS[name], tier), stack))
        return tier === "balanced" ? PRESETS[name] : `${PRESETS[name]}, ${TIERS[tier].label}`;
  return null;
}
