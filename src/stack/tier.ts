import { MODELS, providerOf, type ModelId } from "../../runtime/src/models";
import type { Stack } from "../../runtime/src/stack";

/** How much a task is worth: the stack moves down for a draft and up for the best result. */
export type Tier = "draft" | "balanced" | "max";

export const TIERS: Record<Tier, { label: string; does: string; is: string }> = {
  draft: { label: "Draft", does: "Build and Review each move down one model", is: "Cheapest" },
  // Not "Balanced", which is a stack: one word for one thing.
  balanced: { label: "Standard", does: "Every step runs on the stack as it is", is: "Your stack" },
  max: { label: "Max", does: "Build runs on the Plan model", is: "Best" },
};

/** Who makes a model. OpenRouter carries many makers' models, named openrouter/maker/model; everywhere else the
 *  provider is the maker. */
const makerOf = (model: ModelId) =>
  providerOf(model) === "openrouter" ? model.split("/").slice(0, 2).join("/") : providerOf(model);

/** The next model down by output price from the same maker, or the same one when nothing there is cheaper. A
 *  draft never moves work to another provider, which the person may not have connected, or on OpenRouter to
 *  another maker's model, which price alone says nothing about. A model that charges nothing stays put, since
 *  price is all that orders the others: so does one this copy no longer lists. */
function cheaper(model: ModelId): ModelId {
  const at = MODELS[model];
  if (!at || at.output === 0) return model;
  const below = Object.keys(MODELS)
    .filter((m) => makerOf(m) === makerOf(model) && !MODELS[m].billing === !at.billing)
    .filter((m) => MODELS[m].output > 0 && MODELS[m].output < at.output)
    // Two versions of one model cost the same, and a draft wants the newer.
    .sort(
      (a, b) =>
        MODELS[b].output - MODELS[a].output ||
        MODELS[b].label.localeCompare(MODELS[a].label, "en", { numeric: true }),
    );
  return below[0] ?? model;
}

/** The stack a task runs on at this tier. Plan and Scout never move, so the receipt's baseline stays put. */
export function tierStack(stack: Stack, tier: Tier): Stack {
  if (tier === "draft")
    return {
      ...stack,
      build: { ...stack.build, model: cheaper(stack.build.model) },
      review: { ...stack.review, model: cheaper(stack.review.model) },
    };
  if (tier === "max") return { ...stack, build: { ...stack.plan } };
  return stack;
}

/** Which tier of `base` a thread's stack is, or null when it's none of them, as after the stack changed. */
export function tierOf(stack: Stack, base: Stack): Tier | null {
  const same = (a: Stack, b: Stack) => JSON.stringify(a) === JSON.stringify(b);
  return (["balanced", "draft", "max"] as Tier[]).find((t) => same(stack, tierStack(base, t))) ?? null;
}
