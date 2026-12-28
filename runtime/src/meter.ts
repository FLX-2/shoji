import os from "node:os";
import type Anthropic from "@anthropic-ai/sdk";
import { agentPictures, agentPrompt, isAgentKind, type AgentKind } from "./agentCli";
import { costOf, MODELS, providerOf, tokensCost, worstCaseOutput, type ModelId } from "./models";
import type { CallRecord, Emit } from "./events";
import { clearPoint, KEEP, promptTokens, resultsIn, roughTokens, withCleared, type Cleared } from "./context";
import { NotConnectedError, notConnected, type Answer, type ModelProvider, type ModelRequest } from "./provider";
import type { Role } from "./stack";

/** Where a run's agents work: the thread's copy of the project, and the files kept from models there. */
export interface Place {
  cwd: string;
  privateFiles: string[];
}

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
  /** The most each call now with a model could still cost, since several builders can be waiting on theirs at once. */
  private held = new Map<symbol, number>();
  private waiting: (() => void)[] = [];

  constructor(
    private provider: ModelProvider,
    private emit: Emit,
    /** Hard cap in dollars for this thread. */
    readonly cap: number,
    /** Where an agent seat works. A run with no project, such as a stack test, gives its agents an empty folder. */
    private place: Place = { cwd: os.tmpdir(), privateFiles: [] },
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
    const most = input + worstCaseOutput(request.model, request.maxTokens);
    // Calls other builders have out may yet cost all they could. Where that leaves no room, this one waits for one of
    // them to come back and say what it did cost, which is nearly always far less.
    while (this.held.size && this.spent + this.out() + most > this.cap) {
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    }
    if (this.spent + most > this.cap) {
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
    const provider = providerOf(request.model);
    const call = Symbol();
    this.held.set(call, input + worstCaseOutput(request.model, request.maxTokens));
    let response: Answer;
    try {
      response = isAgentKind(provider) ? await this.runAgent(provider, request) : await this.provider.send(request);
      this.record(role, step, request.model, request, response, started, response.cleared ?? fitted.cleared);
    } finally {
      this.held.delete(call);
      for (const go of this.waiting.splice(0)) go();
    }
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

  /** What the calls that are out now could cost between them. */
  private out(): number {
    return [...this.held.values()].reduce((sum, most) => sum + most, 0);
  }

  /**
   * A seat that is one of the person's agents: its program does the whole step in the project and answers once.
   * Its tokens come back as an ordinary answer's would, so receipts count them the same way.
   */
  private async runAgent(kind: AgentKind, request: ModelRequest): Promise<Anthropic.Message> {
    const agent = this.provider.agent?.(kind);
    if (!agent) throw new NotConnectedError(notConnected(kind));
    const pictured = kind === "claude-code" ? agentPictures(request.system, request.messages) : undefined;
    const outcome = await agent.run(
      {
        ...(pictured && { pictured }),
        model: request.model,
        effort: request.effort,
        prompt: agentPrompt(request.system, request.messages),
        cwd: this.place.cwd,
        write: request.agent?.write ?? false,
        allowedCommands: request.agent?.allowedCommands ?? [],
        privateFiles: this.place.privateFiles,
      },
      request.agent?.onTool,
    );
    return {
      id: `agent_${Date.now()}`,
      type: "message",
      role: "assistant",
      model: request.model,
      content: [{ type: "text", text: outcome.text, citations: null }],
      stop_reason: "end_turn",
      stop_sequence: null,
      usage: {
        input_tokens: outcome.tokens.input,
        output_tokens: outcome.tokens.output,
        cache_creation_input_tokens: outcome.tokens.cacheWrite,
        cache_read_input_tokens: outcome.tokens.cacheRead,
      },
    } as Anthropic.Message;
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
