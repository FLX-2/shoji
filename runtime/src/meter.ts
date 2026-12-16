import os from "node:os";
import type Anthropic from "@anthropic-ai/sdk";
import { agentPrompt, isAgentKind, type AgentKind } from "./agentCli";
import { costOf, MODELS, providerOf, tokensCost, worstCaseOutput, type ModelId } from "./models";
import type { CallRecord, Emit } from "./events";
import { NotConnectedError, notConnected, type ModelProvider, type ModelRequest } from "./provider";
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

/** What a picture or a document in a prompt is counted as, whatever its size on disk. */
const IMAGE_TOKENS = 1500;
/** Characters to a token, on the low side, so a guess at a prompt's length errs high. */
const CHARS_PER_TOKEN = 3.5;

/** The characters of text in part of a request: every string in it, with a picture counted as a fixed amount. */
function charsIn(value: unknown): number {
  if (typeof value === "string") return value.length;
  if (Array.isArray(value)) return value.reduce((sum: number, item) => sum + charsIn(item), 0);
  if (!value || typeof value !== "object") return 0;
  const block = value as Record<string, unknown>;
  if (block.type === "image" || block.type === "document") return IMAGE_TOKENS * CHARS_PER_TOKEN;
  return Object.values(block).reduce((sum: number, item) => sum + charsIn(item), 0);
}

/** Roughly how many tokens part of a request is. Only the provider counts them exactly, and only afterwards. */
export const roughTokens = (part: unknown) => Math.ceil(charsIn(part) / CHARS_PER_TOKEN);

/** Sends every call through one place, so each is costed, logged and held to the cap. */
export class Meter {
  spent = 0;
  readonly calls: CallRecord[] = [];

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

  async send(role: Role, step: string, request: ModelRequest): Promise<Anthropic.Message> {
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
    const provider = providerOf(request.model);
    const response = isAgentKind(provider)
      ? await this.runAgent(provider, request)
      : await this.provider.send(request);
    this.record(role, step, request.model, request, response, started);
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
   * A seat that is one of the person's agents: its program does the whole step in the project and answers once.
   * Its tokens come back as an ordinary answer's would, so receipts count them the same way.
   */
  private async runAgent(kind: AgentKind, request: ModelRequest): Promise<Anthropic.Message> {
    const agent = this.provider.agent?.(kind);
    if (!agent) throw new NotConnectedError(notConnected(kind));
    const outcome = await agent.run(
      {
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

  private record(
    role: Role,
    step: string,
    model: ModelId,
    request: ModelRequest,
    response: Anthropic.Message,
    started: number,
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
    this.spent += call.cost;
    this.calls.push(call);
    this.emit({ type: "call", call });
  }
}
