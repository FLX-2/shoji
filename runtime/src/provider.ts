import Anthropic from "@anthropic-ai/sdk";
import type { AgentCli, AgentKind, AgentTool } from "./agentCli";
import type { Cleared } from "./context";
import { apiName, MODELS, PROVIDER_NAMES, providerOf, type Effort, type ModelId, type ProviderId } from "./models";

export interface ModelRequest {
  model: ModelId;
  effort: Effort;
  system: string;
  messages: Anthropic.MessageParam[];
  tools?: Anthropic.Tool[];
  maxTokens: number;
  /** For a seat that is one of the person's agents: what it may do in the project, and where to tell its tools. */
  agent?: { write: boolean; allowedCommands: string[]; onTool?: (tool: AgentTool) => void };
  /** Clear the step's old tool results on the provider's side once the prompt passes `over` tokens, keeping the
   *  latest `keep`, and only when that takes out at least `atLeast`. Only Anthropic does this; Shoji clears for
   *  the others itself. */
  clear?: { over: number; keep: number; atLeast: number };
}

/** A provider's answer, with what it cleared from the prompt when it did. */
export type Answer = Anthropic.Message & { cleared?: Cleared };

/**
 * Where model calls go. Shoji's roles speak Anthropic's message format, the format the runtime started in, and
 * a provider with another format translates both ways inside its own send.
 */
export interface ModelProvider {
  send(request: ModelRequest): Promise<Answer>;
  /** One of the person's agents, such as Claude Code, when it's on this computer. */
  agent?(kind: AgentKind): AgentCli | undefined;
}

export class NotConnectedError extends Error {}

/**
 * A free tier, or the person's plan, has run out for now. The thread stops as it does at its own limit, and can
 * carry on with another provider the person connected, or on the same one once it opens again.
 */
export class RouteLimitError extends Error {
  constructor(
    message: string,
    readonly provider: ProviderId,
    /** When the limit lifts, in ms since 1970, when the provider says or the tier's rules tell. */
    readonly resetsAt?: number,
  ) {
    super(message);
  }
}

/** The next midnight in California, when Google's free-tier daily limits reset. It can be an hour out on the two
 *  nights the clocks change. */
export function nextPacificMidnight(now = Date.now()): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(now));
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const sinceMidnight = ((part("hour") * 60 + part("minute")) * 60 + part("second")) * 1000 + (now % 1000);
  return now - sinceMidnight + 86_400_000;
}

/** How long to wait out a per-minute limit before trying once more: what the provider said, at most a minute. Tests
 *  make the wait 0 with a `backoff` of 0. */
export const perMinuteWait = (ms: number, backoff: number | undefined) =>
  backoff === 0 ? 0 : Math.max(1000, Math.min(60_000, ms));

/** The message for a model whose provider isn't connected. */
export const notConnected = (provider: ProviderId) =>
  provider === "claude-code" || provider === "codex"
    ? `Shoji can't find ${PROVIDER_NAMES[provider]} on this computer. Install it, or pick another model in Stack.`
    : `Shoji isn't connected to ${PROVIDER_NAMES[provider]}. Connect it in Settings, or pick another model in Stack.`;

/** Every provider the person has connected. Each call goes to the provider of the model it names. */
export class Providers implements ModelProvider {
  constructor(
    private connected: Partial<Record<ProviderId, ModelProvider>>,
    private agents: Partial<Record<AgentKind, AgentCli>> = {},
  ) {}

  /** Whether a model's provider is connected, or its agent is on this computer, so a run can stop before it starts
   *  instead of partway. */
  reaches(model: ModelId): boolean {
    const provider = providerOf(model);
    return this.connected[provider] !== undefined || this.agents[provider as AgentKind] !== undefined;
  }

  agent(kind: AgentKind) {
    return this.agents[kind];
  }

  send(request: ModelRequest) {
    const provider = providerOf(request.model);
    const connected = this.connected[provider];
    if (!connected) return Promise.reject(new NotConnectedError(notConnected(provider)));
    return connected.send(request);
  }
}

export const KEY_REJECTED = "Anthropic didn't accept your API key. Check it in Settings.";

export class KeyRejectedError extends Error {}

/**
 * What went wrong with a call to Anthropic, in words the person can act on, in place of the SDK's
 * status code and JSON. The SDK has already retried what can be retried by the time this is read.
 */
export function plainApiError(error: unknown, model: ModelId): Error {
  if (!(error instanceof Anthropic.APIError)) return error instanceof Error ? error : new Error(String(error));
  if (error instanceof Anthropic.AuthenticationError) return new KeyRejectedError(KEY_REJECTED);
  if (error instanceof Anthropic.APIConnectionError)
    return new Error("Shoji couldn't reach Anthropic. Check your internet connection, then try again.");
  const said = (error.error as { error?: { message?: string } } | undefined)?.error?.message?.trim();
  if (said && /credit balance/i.test(said))
    return new Error("Your Anthropic account is out of credit. Add credit in the Anthropic Console, then try again.");
  if (error instanceof Anthropic.PermissionDeniedError)
    return new Error("Anthropic didn't let your API key do that. Check the key's workspace in the Anthropic Console.");
  if (error instanceof Anthropic.NotFoundError)
    return new Error(
      `Anthropic doesn't offer ${MODELS[model]?.label ?? model} to your API key. Pick another model in Stack.`,
    );
  if (error instanceof Anthropic.RateLimitError)
    return new Error("Anthropic is limiting how fast your API key can send. Wait a minute, then try again.");
  if (error.status === 529 || error.type === "overloaded_error")
    return new Error("Anthropic's API is busy right now. Try again in a few minutes.");
  if (error.status !== undefined && error.status >= 500)
    return new Error("Anthropic's API had a problem on its side. Try again in a few minutes.");
  return new Error(said ? `Anthropic turned the request down: ${said}` : error.message);
}

export class AnthropicProvider implements ModelProvider {
  private client: Anthropic;

  constructor(apiKey: string, baseURL = "https://api.anthropic.com") {
    this.client = new Anthropic({ apiKey, baseURL, maxRetries: 4 });
  }

  async send({ model, effort, system, messages, tools, maxTokens, clear }: ModelRequest): Promise<Answer> {
    try {
      if (!clear)
        return await this.client.messages.create({
          model: apiName(model),
          max_tokens: maxTokens,
          system,
          messages,
          tools,
          output_config: { effort },
          // Each role keeps one model for a whole step, so its cache stays warm.
          cache_control: { type: "ephemeral" },
        });
      // Cleared on Anthropic's side, the conversation Shoji sends stays as it was, so the step's thinking stays
      // valid; a prompt Shoji cut itself would lose it.
      const answer = await this.client.beta.messages.create({
        model: apiName(model),
        max_tokens: maxTokens,
        system,
        messages: messages as Anthropic.Beta.BetaMessageParam[],
        tools: tools as Anthropic.Beta.BetaTool[] | undefined,
        output_config: { effort },
        cache_control: { type: "ephemeral" },
        betas: ["context-management-2025-06-27"],
        context_management: {
          edits: [
            {
              type: "clear_tool_uses_20250919",
              trigger: { type: "input_tokens", value: clear.over },
              keep: { type: "tool_uses", value: clear.keep },
              clear_at_least: { type: "input_tokens", value: clear.atLeast },
            },
          ],
        },
      });
      const edit = answer.context_management?.applied_edits.find((e) => e.type === "clear_tool_uses_20250919");
      const cleared =
        edit && "cleared_tool_uses" in edit && edit.cleared_tool_uses > 0
          ? { results: edit.cleared_tool_uses, tokens: edit.cleared_input_tokens }
          : undefined;
      return { ...(answer as unknown as Anthropic.Message), ...(cleared && { cleared }) };
    } catch (error) {
      throw plainApiError(error, model);
    }
  }
}
