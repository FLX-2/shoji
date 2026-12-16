import type Anthropic from "@anthropic-ai/sdk";
import { costOf, MODELS, providerOf, tokensCost, worstCaseOutput, type ModelId } from "./models";
import type { CallRecord, Emit } from "./events";
import { clearPoint, KEEP, promptTokens, resultsIn, roughTokens, withCleared, type Cleared } from "./context";
import type { Answer, ModelProvider, ModelRequest } from "./provider";
import type { Role } from "./stack";

export class BudgetExceeded extends Error {}

/** The shortest answer a call is cut to near the cap. Any less and a step can't do useful work. */
export const LEAST_OUTPUT = 4000;

export class RefusedError extends Error {}

export { roughTokens };

/** Sends every call through one place, so each is costed, logged and held to the cap. */
export class Meter {
  spent = 0;
  readonly calls: CallRecord[] = [];
  /** How many of each step's tool results are cleared from its prompt, by the step's conversation. It only grows,
   *  so a step's cleared prompt reads the same on every later call and stays cached. */
  private through = new WeakMap<Anthropic.MessageParam[], number>();

  constructor(
    private provider: ModelProvider,
    private emit: Emit,
    /** Hard cap in dollars for this thread. */
    readonly cap: number,
  ) {}

  /**
   * What the next call's prompt will likely cost. A step's later calls send its last prompt again with a little
   * more: priced as the last call was charged, read from the cache where that call used it, with what's new
   * since then on top. A step's first call has no call to go by, so its prompt is measured by its text.
   */
  private likelyInput(role: Role, step: string, request: ModelRequest): number {
    const model = request.model;
    if (MODELS[model].billing) return 0;
    const none = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
    const last = this.calls.filter((c) => c.role === role && c.step === step && c.model === model).pop();
    if (!last) {
      return tokensCost(model, { ...none, input: roughTokens([request.system, request.messages, request.tools]) });
    }
    const prompt = last.inputTokens + last.cacheWriteTokens + last.cacheReadTokens;
    // The last answer and what the tools said back to it.
    const fresh = roughTokens(request.messages.slice(-2));
    return last.cacheWriteTokens + last.cacheReadTokens > 0
      ? tokensCost(model, { ...none, cacheRead: prompt, cacheWrite: fresh })
      : tokensCost(model, { ...none, input: prompt + fresh });
  }

  async send(role: Role, step: string, request: ModelRequest): Promise<Answer> {
    const fitted = this.fit(role, step, request);
    request = fitted.request;
    let shortened = false;
    // The prompt is paid for too, so it counts before the call is made: the answer's worst case alone let one
    // call with a long prompt pass the cap by what the prompt cost.
    const input = this.likelyInput(role, step, request);
    if (this.spent + input + worstCaseOutput(request.model, request.maxTokens) > this.cap) {
      // Near the cap, a call may still answer at shorter length, as long as that leaves it room to work.
      const room = Math.floor(((this.cap - this.spent - input) / worstCaseOutput(request.model, 1e6)) * 1e6);
      if (room < LEAST_OUTPUT) {
        throw new BudgetExceeded(
          `Stopped at $${this.spent.toFixed(2)}: the next call could pass the $${this.cap.toFixed(2)} limit.`,
        );
      }
      request = { ...request, maxTokens: room };
      shortened = true;
    }
    const started = Date.now();
    // The step now waits on its model, which can take minutes on a computer's own models, so the thread says so.
    this.emit({ type: "doing", step, what: "thinking", at: started });
    const response = await this.provider.send(request);
    this.record(role, step, request.model, request, response, started, response.cleared ?? fitted.cleared);
    if (response.stop_reason === "refusal") {
      throw new RefusedError(`${request.model} declined the ${step} step.`);
    }
    // An answer the limit had shortened, and which needed the room, ends the thread as the limit does:
    // more to spend is what lets it finish.
    if (shortened && response.stop_reason === "max_tokens") {
      throw new BudgetExceeded(
        `Stopped at $${this.spent.toFixed(2)}: there wasn't room under the $${this.cap.toFixed(2)} limit for the whole of the next answer.`,
      );
    }
    return response;
  }

  /**
   * Keeps a long step's prompt short by clearing its old tool results past the model's clear point. Anthropic
   * clears them on its side, which keeps the step's thinking valid; Shoji clears them itself for other providers,
   * in the copy it sends.
   */
  private fit(role: Role, step: string, request: ModelRequest): { request: ModelRequest; cleared?: Cleared } {
    const point = clearPoint(request.model);
    if (!point) return { request };
    if (providerOf(request.model) === "anthropic")
      return { request: { ...request, clear: { over: point.over, keep: KEEP, atLeast: Math.round(point.over / 4) } } };
    let through = this.through.get(request.messages) ?? 0;
    let sent = withCleared(request.messages, through);
    const last = this.calls.filter((c) => c.role === role && c.step === step && c.model === request.model).pop();
    const likely = last
      ? promptTokens(last) + roughTokens(request.messages.slice(-2))
      : roughTokens([request.system, sent.messages, request.tools]);
    if (likely > point.over) {
      const next = Math.max(through, resultsIn(request.messages) - KEEP);
      if (next > through) {
        through = next;
        this.through.set(request.messages, through);
        sent = withCleared(request.messages, through);
      }
    }
    return {
      request: sent.cleared.results ? { ...request, messages: sent.messages } : request,
      ...(sent.cleared.results > 0 && { cleared: sent.cleared }),
    };
  }

  private record(
    role: Role,
    step: string,
    model: ModelId,
    request: ModelRequest,
    response: Answer,
    started: number,
    cleared?: Cleared,
  ) {
    const usage = response.usage;
    const call: CallRecord = {
      role,
      step,
      model,
      effort: request.effort,
      inputTokens: usage.input_tokens,
      outputTokens: usage.output_tokens,
      cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
      cacheReadTokens: usage.cache_read_input_tokens ?? 0,
      cost: costOf(model, usage),
      seconds: Math.round((Date.now() - started) / 100) / 10,
    };
    const point = clearPoint(model);
    if (cleared?.results && point) call.cleared = { ...cleared, ...point };
    this.spent += call.cost;
    this.calls.push(call);
    this.emit({ type: "call", call });
  }
}
