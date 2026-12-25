import { labelOf, providerOf, type ModelId } from "./models";

/**
 * Coding agents the person already has, run as seats in the Stack on their own sign-in: Claude Code on a Claude
 * plan, Codex on a ChatGPT plan. Shoji runs each one's own program, unmodified, in the thread's copy of the project,
 * hands it the step, and reads what it did. The agent does its own reading and editing, so a seat like this is one
 * call to Shoji, however many turns it takes inside.
 *
 * Anthropic allows a person to sign in to the unmodified Claude Code with their own plan where another product runs
 * it, as long as the product never pays for or passes on the usage (code.claude.com/docs/en/legal-and-compliance),
 * and OpenAI allows Codex on a ChatGPT sign-in on the person's own computer. Google doesn't allow Gemini CLI's
 * sign-in from other software, so it isn't offered: Gemini runs on a key, as a model Shoji calls itself.
 */
export const AGENT_KINDS = ["claude-code", "codex"] as const;

export type AgentKind = (typeof AGENT_KINDS)[number];

export const AGENTS: Readonly<Record<AgentKind, { name: string; bin: string; signIn: string }>> = {
  "claude-code": { name: "Claude Code", bin: "claude", signIn: "Run claude in a terminal and sign in" },
  codex: { name: "Codex", bin: "codex", signIn: "Run codex login in a terminal" },
};

export const isAgentKind = (provider: string): provider is AgentKind =>
  (AGENT_KINDS as readonly string[]).includes(provider);

/** Whether a seat's model is one of the person's agents rather than a model Shoji calls itself. */
export const isAgentModel = (model: ModelId) => isAgentKind(providerOf(model));

/** A model's name with the agent it runs in, such as "Haiku 5.5 in Claude Code", so a seat on the person's plan is
 *  never taken for the same model on a key. Any other model keeps its own name. */
export const seatModelLabel = (model: ModelId) => [labelOf(model), seatAgentLabel(model)].filter(Boolean).join(" ");

/** The agent's part of that name, such as "in Claude Code", or nothing for a model Shoji calls itself. */
export const seatAgentLabel = (model: ModelId) => {
  const provider = providerOf(model);
  return isAgentKind(provider) ? `in ${AGENTS[provider].name}` : "";
};
