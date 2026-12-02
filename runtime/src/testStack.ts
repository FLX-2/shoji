import type { RuntimeEvent } from "./events";
import { BudgetExceeded, Meter } from "./meter";
import { labelOf, MODELS, type ModelId } from "./models";
import type { ModelProvider } from "./provider";
import { ROLES, type Role, type Stack } from "./stack";
import { READ_TOOLS } from "./tools";

/** How long a seat's model has to answer: a minute, or three for a model this computer has to load first. */
export const ANSWER_WITHIN = { cloud: 60_000, local: 180_000 };

export interface StackTestResult {
  /** ready: every seat's model answered. failed: at least one didn't. */
  status: "ready" | "failed";
  /** The roles whose model didn't answer. */
  failed: Role[];
  cost: number;
}

export type TestEvent =
  | RuntimeEvent
  /** A seat's model was sent its message. */
  | { type: "seat"; role: Role; model: ModelId; status: "asking"; at: number }
  | { type: "seat"; role: Role; model: ModelId; status: "answered"; seconds: number }
  /** `problem` says why the model can't take the seat, in words the person can act on. */
  | { type: "seat"; role: Role; model: ModelId; status: "failed"; problem: string }
  | { type: "tested"; result: StackTestResult };

export interface StackTestInput {
  stack: Stack;
  provider: ModelProvider;
  /** Hard spending cap, in dollars, for the whole test. */
  cap: number;
  emit: (event: TestEvent) => void;
  /** How long each model has to answer, in ms; tests shorten it. */
  within?: { cloud: number; local: number };
}

/** One answer's room: enough for a model that thinks first to still say something. */
const MAX_TOKENS = 256;

/**
 * Sends each seat's model one short message, the way the seat would send a step: on its own effort, with a tool
 * on offer. A model that's gone, that the key can't use, that takes no tools or whose free allowance is nothing
 * says so here, before a task finds out halfway. Roles on the same model and effort share one call.
 */
export async function testStack(input: StackTestInput): Promise<StackTestResult> {
  const { stack, emit } = input;
  const within = input.within ?? ANSWER_WITHIN;
  const meter = new Meter(input.provider, emit, input.cap);
  const failed: Role[] = [];

  // Roles by the seat they share.
  const seats = new Map<string, Role[]>();
  for (const role of ROLES) {
    const key = `${stack[role].model}\n${stack[role].effort}`;
    seats.set(key, [...(seats.get(key) ?? []), role]);
  }

  const ask = async (roles: Role[]) => {
    const seat = stack[roles[0]];
    const local = MODELS[seat.model]?.billing === "local";
    const started = Date.now();
    for (const role of roles) emit({ type: "seat", role, model: seat.model, status: "asking", at: started });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const limit = local ? within.local : within.cloud;
      await Promise.race([
        meter.send(roles[0], "test", {
          model: seat.model,
          effort: seat.effort,
          system: "You are checking that a connection works.",
          messages: [{ role: "user", content: "Reply with the word ok." }],
          tools: READ_TOOLS.slice(0, 1),
          maxTokens: MAX_TOKENS,
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(tooSlow(seat.model, limit, local))), limit);
        }),
      ]);
      const seconds = Math.round((Date.now() - started) / 100) / 10;
      for (const role of roles) emit({ type: "seat", role, model: seat.model, status: "answered", seconds });
    } catch (error) {
      const problem =
        error instanceof BudgetExceeded
          ? "The test stopped at its spending limit before this model was asked."
          : error instanceof Error
            ? error.message
            : String(error);
      failed.push(...roles);
      for (const role of roles) emit({ type: "seat", role, model: seat.model, status: "failed", problem });
    } finally {
      clearTimeout(timer);
    }
  };

  const groups = [...seats.values()];
  const isLocal = (roles: Role[]) => MODELS[stack[roles[0]].model]?.billing === "local";
  // Models on a provider's servers are asked at once. This computer's own are asked one after another, so two
  // large models aren't loaded into its memory together.
  const onThisComputer = async () => {
    for (const roles of groups.filter(isLocal)) await ask(roles);
  };
  await Promise.all([...groups.filter((roles) => !isLocal(roles)).map(ask), onThisComputer()]);

  const result: StackTestResult = {
    status: failed.length ? "failed" : "ready",
    failed: ROLES.filter((role) => failed.includes(role)),
    cost: meter.spent,
  };
  emit({ type: "tested", result });
  return result;
}

function tooSlow(model: ModelId, ms: number, local: boolean): string {
  const minutes = Math.round(ms / 60_000);
  const waited = minutes <= 1 ? "a minute" : `${minutes} minutes`;
  return local
    ? `${labelOf(model)} didn't answer within ${waited}. It may be too large for this computer.`
    : `${labelOf(model)} didn't answer within ${waited}. Try again, or pick another model.`;
}
