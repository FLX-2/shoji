import type Anthropic from "@anthropic-ai/sdk";
import { MODELS, providerOf, type ModelId } from "./models";
import { OLLAMA_CONTEXT } from "./ollama";

/**
 * A step's context: everything its model reads on each call, which grows with every file it reads and command it
 * runs. Each call pays for all of it again, so a long step costs more per call as it goes, and on a model with a
 * short window it can stop fitting. Shoji clears old tool results once a step's prompt passes a point, keeping the
 * latest few, as a person would forget the files they read an hour ago and read one again if they need it.
 */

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

/** How many of a step's latest tool results stay whole when older ones are cleared. */
export const KEEP = 3;

/** What a cleared tool result says in its place. */
export const CLEARED =
  "[Shoji cleared this earlier result to keep the step's context small. Use the tool again if you need it.]";

/** How many tokens a model can read in one call, when Shoji knows. Claude's current models read 1M; Ollama gets
 *  what Shoji gives a model on this computer. Other providers' windows aren't listed, so they're left unknown. */
export function windowOf(model: ModelId): number | undefined {
  const listed = MODELS[model]?.window;
  if (listed) return listed;
  switch (providerOf(model)) {
    case "anthropic":
      return /haiku-4|claude-3/.test(model) ? 200_000 : 1_000_000;
    case "ollama":
      return OLLAMA_CONTEXT;
    default:
      return undefined;
  }
}

/** Why a step's old results are cleared where they are: under a dearer price, or inside the model's window. */
export type ClearWhy = "price" | "window";

/**
 * Where a step's prompt starts having its old tool results cleared, or undefined for never. Below a model's dearer
 * price for long prompts, such as Haiku 5.5's past 100K, when the person pays per token; otherwise at three
 * quarters of the model's window, leaving room for the answer and what the next tools say.
 */
export function clearPoint(model: ModelId): { over: number; why: ClearWhy } | undefined {
  const info = MODELS[model];
  const window = windowOf(model);
  const price = info?.long && !info.billing ? Math.round(info.long.over * 0.9) : undefined;
  const room = window ? Math.round(window * 0.75) : undefined;
  if (price !== undefined && (room === undefined || price <= room)) return { over: price, why: "price" };
  return room === undefined ? undefined : { over: room, why: "window" };
}

/** What clearing took out of one call's prompt. */
export interface Cleared {
  /** Tool results cleared. */
  results: number;
  /** About how many tokens they were. */
  tokens: number;
}

/** How many tool results a conversation holds. */
export const resultsIn = (messages: Anthropic.MessageParam[]) =>
  messages.reduce(
    (sum, m) => sum + (typeof m.content === "string" ? 0 : m.content.filter((b) => b.type === "tool_result").length),
    0,
  );

/**
 * The conversation with its first `through` tool results cleared, as a copy: the step's own conversation stays
 * whole. The same `through` gives the same text every call, so the cleared prompt is cached like any other.
 */
export function withCleared(
  messages: Anthropic.MessageParam[],
  through: number,
): { messages: Anthropic.MessageParam[]; cleared: Cleared } {
  const cleared: Cleared = { results: 0, tokens: 0 };
  if (through <= 0) return { messages, cleared };
  let seen = 0;
  const out = messages.map((message) => {
    if (typeof message.content === "string" || seen >= through) return message;
    let changed = false;
    const content = message.content.map((block) => {
      if (block.type !== "tool_result" || seen >= through) return block;
      seen++;
      if (block.content === CLEARED) return block;
      changed = true;
      cleared.results++;
      cleared.tokens += Math.max(0, roughTokens(block.content) - roughTokens(CLEARED));
      return { ...block, content: CLEARED };
    });
    return changed ? ({ ...message, content } as Anthropic.MessageParam) : message;
  });
  return { messages: out, cleared };
}

/** The tokens a call's whole prompt came to, read from the cache or not. */
export const promptTokens = (call: { inputTokens: number; cacheReadTokens: number; cacheWriteTokens: number }) =>
  call.inputTokens + call.cacheReadTokens + call.cacheWriteTokens;
