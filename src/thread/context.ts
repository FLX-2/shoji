import { clearPoint, windowOf } from "../../runtime/src/context";
import type { CallRecord } from "../../runtime/src/events";
import { labelOf, MODELS, type ModelId } from "../../runtime/src/models";

/** A token count as people say it: 850, 42K, 1M. */
export function tokensShort(n: number): string {
  if (n < 1000) return String(n);
  if (n < 999_500) return `${Math.round(n / 1000)}K`;
  const m = n / 1_000_000;
  return `${Number.isInteger(Math.round(m * 10) / 10) ? Math.round(m) : m.toFixed(1)}M`;
}

/** How far a step's context is toward where Shoji clears its old tool results, when there is such a point. */
export function contextShare(used: number, model: ModelId): number | undefined {
  const point = clearPoint(model);
  return point ? Math.min(1, used / point.over) : undefined;
}

/** Why the clear point is where it is, in words: under a dearer price, or inside what the model reads at once. */
function clearReason(why: "price" | "window", model: ModelId): string {
  const long = MODELS[model]?.long;
  if (why === "price" && long) return `to stay under ${labelOf(model)}'s higher price past ${tokensShort(long.over)}`;
  const window = windowOf(model);
  return window
    ? `to stay inside the ${tokensShort(window)} tokens ${labelOf(model)} can read at once`
    : "to keep the step's context small";
}

/** What the context meter says when the person points at it. */
export function contextTitle(used: number, model: ModelId): string {
  const now = `This step's context: ${tokensShort(used)} tokens, read again on each call.`;
  const point = clearPoint(model);
  return point
    ? `${now} Past ${tokensShort(point.over)}, Shoji clears old tool results ${clearReason(point.why, model)}.`
    : now;
}

/** The line a step keeps once old tool results were cleared from its prompt: how many, and why there. */
export function clearedNote(cleared: NonNullable<CallRecord["cleared"]>, model: ModelId): string {
  const what = `Cleared ${cleared.results} old tool result${cleared.results === 1 ? "" : "s"}, about ${tokensShort(cleared.tokens)} tokens,`;
  return `${what} ${clearReason(cleared.why, model)}.`;
}
