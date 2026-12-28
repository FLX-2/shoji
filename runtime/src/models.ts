import type Anthropic from "@anthropic-ai/sdk";

export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;

export type Effort = (typeof EFFORTS)[number];

/** Where models run. Anthropic's models keep their bare ids, such as claude-sonnet-5-5. Every other model's id
 *  starts with its provider, such as ollama/qwen3-coder, so no two providers' models can share an id. */
export const PROVIDERS = [
  "anthropic",
  "ollama",
  "local",
  "openai",
  "chatgpt",
  "openrouter",
  "gemini",
  "claude-code",
  "codex",
] as const;

export type ProviderId = (typeof PROVIDERS)[number];

export const PROVIDER_NAMES: Readonly<Record<ProviderId, string>> = {
  anthropic: "Anthropic",
  ollama: "Ollama",
  local: "your local server",
  openai: "OpenAI",
  chatgpt: "ChatGPT",
  openrouter: "OpenRouter",
  gemini: "Gemini",
  "claude-code": "Claude Code",
  codex: "Codex",
};

/** The provider a model id belongs to. An id with no provider in front is Anthropic's. */
export function providerOf(id: ModelId): ProviderId {
  const slash = id.indexOf("/");
  const named = slash < 0 ? "anthropic" : id.slice(0, slash);
  return (PROVIDERS as readonly string[]).includes(named) ? (named as ProviderId) : "anthropic";
}

/** The name a provider's own API knows a model by: its id without the provider in front. */
export const apiName = (id: ModelId): string => (id.includes("/") ? id.slice(id.indexOf("/") + 1) : id);

/**
 * How a model's calls are paid for. Unset is per token, from the person's API credit. "local" runs on their own
 * computer and costs nothing. "plan" runs on a subscription they already pay for, such as ChatGPT Plus: it spends
 * no dollars, and its prices are what the same tokens would cost on the provider's API, for comparison. "free" is a
 * provider's free tier, such as Gemini's on a key with no billing: it spends nothing, and the provider may keep and
 * learn from what's sent. Its prices, too, are the paid API's.
 */
export type Billing = "local" | "plan" | "free";

export interface ModelInfo {
  label: string;
  /** Dollars per million tokens. */
  input: number;
  output: number;
  cacheRead: number;
  billing?: Billing;
  /** Dearer prices for a call whose whole prompt runs past `over` tokens, cache reads and writes counted, as
   *  Haiku 5.5 charges past 100,000. Each call is priced on its own length. */
  long?: LongPrompt;
  /** How many tokens the model reads in one call, when it's known. */
  window?: number;
}

export interface LongPrompt {
  over: number;
  input: number;
  output: number;
  cacheRead: number;
}

/** Listed prices on the day below. Cache writes cost 1.25x input. A downloaded catalog can add to these
 *  and change their prices, but never take one away. */
const BUILT_IN_LISTED = "2026-12-28";

export const BUILT_IN: Readonly<Record<string, ModelInfo>> = {
  "claude-fable-5-2": { label: "Fable 5.2", input: 8, output: 40, cacheRead: 0.2 },
  "claude-opus-5-6": { label: "Opus 5.6", input: 4, output: 20, cacheRead: 0.2 },
  "claude-opus-5-5": { label: "Opus 5.5", input: 4, output: 20, cacheRead: 0.2 },
  "claude-sonnet-5-6": { label: "Sonnet 5.6", input: 2, output: 10, cacheRead: 0.1 },
  "claude-sonnet-5-5": { label: "Sonnet 5.5", input: 2, output: 10, cacheRead: 0.1 },
  "claude-haiku-5-5": {
    label: "Haiku 5.5",
    input: 0.1,
    output: 0.5,
    cacheRead: 0.01,
    long: { over: 100_000, input: 0.5, output: 2.5, cacheRead: 0.05 },
  },
  "openai/gpt-6-astra": { label: "GPT-6 Astra", input: 10, output: 50, cacheRead: 1 },
  "openai/gpt-6.1-sol": { label: "GPT-6.1 Sol", input: 2, output: 10, cacheRead: 0.1 },
  "openai/gpt-6.1-terra": { label: "GPT-6.1 Terra", input: 1, output: 5, cacheRead: 0.05 },
  "openai/gpt-6-luna": { label: "GPT-6 Luna", input: 0.1, output: 0.5, cacheRead: 0.01 },
};

/** A model's API id, such as claude-sonnet-5-5: one of MODELS' keys. */
export type ModelId = string;

/** The models Shoji knows and their prices: the built-in list, with the catalog's on top. */
export const MODELS: Record<ModelId, ModelInfo> = { ...BUILT_IN };

/** A model's name as Shoji shows it. A thread or a receipt can name a model this copy no longer lists, as when
 *  its provider retired it or the person disconnected it; that one keeps the name its provider knows it by. */
export const labelOf = (id: ModelId): string => MODELS[id]?.label ?? apiName(id);

/** A model's name in a word, as beside a step: "Sonnet" for Sonnet 5.5. OpenRouter puts the maker first, as in
 *  "NVIDIA: Nemotron 3 Ultra (free)", and the word is the model's, not the maker's. */
export const shortName = (label: string): string => label.replace(/^[^:\s][^:]{0,40}:\s+/, "").split(" ")[0];

/** The list of models and prices that Shoji downloads, so a new model or price needs no release. */
export interface Catalog {
  /** The day the list was last checked against the provider's prices, as YYYY-MM-DD. */
  updated: string;
  models: Record<ModelId, ModelInfo>;
}

/** Anthropic's bare ids, or another provider's in front of a name its API knows, such as openrouter/vendor/model. */
const MODEL_ID = new RegExp(
  `^(claude-[a-z0-9][a-z0-9.-]{0,60}|(${PROVIDERS.filter((p) => p !== "anthropic").join("|")})/[A-Za-z0-9][A-Za-z0-9._:/-]{0,100})$`,
);
const BILLINGS: readonly string[] = ["local", "plan", "free"];
const MOST_MODELS = 50;

/** A price in dollars per million tokens. Free is allowed only where nothing is charged, since the spending
 *  limits rest on prices. */
const price = (value: unknown, free = false): value is number =>
  typeof value === "number" && Number.isFinite(value) && (free ? value >= 0 : value > 0) && value <= 1000;

/** A model's dearer prices for long prompts, checked like its others. */
function longPrompt(id: string, value: unknown): LongPrompt {
  const { over, input, output, cacheRead } = (value ?? {}) as Partial<Record<keyof LongPrompt, unknown>>;
  const length = typeof over === "number" && Number.isInteger(over) && over > 0 && over <= 10_000_000;
  if (!length || !price(input) || !price(output) || !price(cacheRead, true)) {
    throw new Error(`The model list's prices for ${id} aren't usable.`);
  }
  return { over: over as number, input, output, cacheRead };
}

/** A downloaded catalog, checked field by field. Throws on anything malformed, so a bad file changes nothing. */
export function parseCatalog(value: unknown): Catalog {
  const data = value as { version?: unknown; updated?: unknown; models?: unknown } | null;
  if (typeof data !== "object" || data === null || data.version !== 1) {
    throw new Error("The model list isn't in a format this Shoji reads.");
  }
  if (typeof data.updated !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data.updated)) {
    throw new Error("The model list has no date.");
  }
  if (typeof data.models !== "object" || data.models === null || Array.isArray(data.models)) {
    throw new Error("The model list has no models.");
  }
  const entries = Object.entries(data.models as Record<string, unknown>);
  if (entries.length === 0 || entries.length > MOST_MODELS) throw new Error("The model list has no models.");
  const models: Record<ModelId, ModelInfo> = {};
  for (const [id, entry] of entries) {
    const {
      label: named,
      input,
      output,
      cacheRead,
      billing,
      long,
    } = (entry ?? {}) as Partial<Record<keyof ModelInfo, unknown>>;
    const label = typeof named === "string" ? named.trim() : "";
    if (!MODEL_ID.test(id) || !label || label.length > 40 || /[\u0000-\u001f]/.test(label)) {
      throw new Error(`The model list names a model it can't: ${id.slice(0, 80)}.`);
    }
    if (billing !== undefined && !BILLINGS.includes(billing as string)) {
      throw new Error(`The model list's billing for ${id} isn't one Shoji knows.`);
    }
    // Only a model that charges nothing may be listed as free: one on the person's computer or plan, or one
    // OpenRouter offers free, which its id says.
    const free = billing !== undefined || /^openrouter\/.+:free$/.test(id);
    if (!price(input, free) || !price(output, free) || !price(cacheRead, true)) {
      throw new Error(`The model list's prices for ${id} aren't usable.`);
    }
    models[id] = {
      label,
      input,
      output,
      cacheRead,
      ...(billing !== undefined && { billing: billing as Billing }),
      ...(long !== undefined && { long: longPrompt(id, long) }),
    };
  }
  return { updated: data.updated, models };
}

let listed = BUILT_IN_LISTED;
let listedModels: Record<ModelId, ModelInfo> = {};
/** Models found on each connection, by where they were found. */
const found = new Map<string, Record<ModelId, ModelInfo>>();

/** The day the prices in MODELS were listed, as YYYY-MM-DD. */
export const pricesListed = () => listed;

/** Where a saved stack's own models are found. They go under every other source's, which know their names. */
export const NAMED = "named";

function rebuild() {
  for (const id of Object.keys(MODELS)) delete MODELS[id];
  const others = [...found].filter(([where]) => where !== NAMED).map(([, models]) => models);
  Object.assign(MODELS, BUILT_IN, listedModels, found.get(NAMED) ?? {}, ...others);
}

/** Puts a catalog's models and prices in place of the last one's, over the built-in list. */
export function applyCatalog(catalog: Catalog | null): void {
  listedModels = catalog?.models ?? {};
  listed = catalog?.updated ?? BUILT_IN_LISTED;
  rebuild();
}

/** Whether a model was found on one of the person's connections, rather than listed by Shoji. */
export const isFound = (id: ModelId) => [...found.values()].some((models) => id in models);

/**
 * Puts the models found on one of the person's connections, such as the ones pulled into Ollama, in place of
 * the last ones found there. They sit beside the list's, and never change a listed model or its price.
 */
export function applyFound(where: string, models: Record<ModelId, ModelInfo>): void {
  found.set(where, Object.fromEntries(Object.entries(models).filter(([id]) => !(id in BUILT_IN) && !(id in listedModels))));
  rebuild();
}

const CACHE_WRITE = 1.25;

/** What a call charged the person's API credit, in dollars: nothing on their own computer or on a plan. */
export function costOf(model: ModelId, usage: Anthropic.Usage): number {
  return MODELS[model].billing ? 0 : listedCostOf(model, usage);
}

/** One call's tokens, by how each kind is charged. */
export interface Tokens {
  input: number;
  cacheWrite: number;
  cacheRead: number;
  output: number;
}

/** What tokens cost at a model's listed prices: its dearer ones when the whole prompt runs past where they start. */
export function tokensCost(model: ModelId, tokens: Tokens): number {
  const listed = MODELS[model];
  const prompt = tokens.input + tokens.cacheWrite + tokens.cacheRead;
  const p = listed.long && prompt > listed.long.over ? listed.long : listed;
  return (
    (tokens.input * p.input +
      tokens.cacheWrite * p.input * CACHE_WRITE +
      tokens.cacheRead * p.cacheRead +
      tokens.output * p.output) /
    1e6
  );
}

/** What a call's tokens cost at the model's listed prices, whether or not anyone was charged them. */
export function listedCostOf(model: ModelId, usage: Anthropic.Usage): number {
  return tokensCost(model, {
    input: usage.input_tokens,
    cacheWrite: usage.cache_creation_input_tokens ?? 0,
    cacheRead: usage.cache_read_input_tokens ?? 0,
    output: usage.output_tokens,
  });
}

/** The most one call can cost in output, used to stop before a call could cross the cap. Shoji can't know the
 *  prompt's length before the provider counts it, so a model with dearer prices for long prompts is held to those. */
export function worstCaseOutput(model: ModelId, maxTokens: number): number {
  const listed = MODELS[model];
  return listed.billing ? 0 : (maxTokens * Math.max(listed.output, listed.long?.output ?? 0)) / 1e6;
}
