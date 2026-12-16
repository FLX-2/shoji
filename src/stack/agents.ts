import { useCallback } from "react";
import { AGENTS } from "../../runtime/src/agents";
import { agentModels } from "../../runtime/src/found";
import { applyFound, type ModelId } from "../../runtime/src/models";
import type { Stack } from "../../runtime/src/stack";
import type { Bridge } from "../bridge";
import { useLooking } from "./looking";

export type AgentKind = keyof typeof AGENTS;

/** Every agent this Shoji has found, kept so a stack or thread that names one of its models still knows it while
 *  the agent is away. */
const STORE = "shoji.agents";

function seenKinds(): AgentKind[] {
  try {
    const seen: unknown = JSON.parse(localStorage.getItem(STORE) ?? "[]");
    return Array.isArray(seen) ? seen.filter((k): k is AgentKind => k in AGENTS) : [];
  } catch {
    return [];
  }
}

function remember(kinds: AgentKind[]) {
  try {
    localStorage.setItem(STORE, JSON.stringify(kinds));
  } catch {
    // Unsaved, they're found again at the next look.
  }
}

const known = (kinds: AgentKind[]) => applyFound("agents", agentModels(kinds));

export interface Agents {
  /** "looking" until Shoji has looked; "ready" once it found at least one agent. */
  status: "looking" | "ready" | "none";
  kinds: AgentKind[];
  /** Set when the person asked to look again and it still found none. */
  missed?: boolean;
  /** Looks again, as after the person installs one. */
  look: () => void;
}

type Found = Omit<Agents, "look" | "missed">;

/** Claude Code and Codex on this computer: looked for at launch, whenever Shoji comes back into focus, and on
 *  request. Their models stay known once found. */
export function useAgents(bridge: Bridge): Agents {
  const ask = useCallback(
    (): Promise<Found> =>
      bridge.agentClis().then(
        (found) => {
          const kinds = found.map((f) => f.kind).filter((k): k is AgentKind => k in AGENTS);
          const all = [...new Set([...kinds, ...seenKinds()])];
          remember(all);
          known(all);
          return { status: kinds.length ? "ready" : "none", kinds };
        },
        () => ({ status: "none", kinds: [] }),
      ),
    [bridge],
  );
  return useLooking<Found>(ask, () => {
    known(seenKinds());
    return { status: "looking", kinds: [] };
  });
}

/** Every step on the person's Claude plan, through Claude Code: Opus plans, Sonnet builds, Haiku scouts and
 *  reviews, as the balanced stack routes them on a key. */
export const CLAUDE_PLAN_STACK: Stack = {
  scout: { model: "claude-code/claude-haiku-5-5", effort: "low" },
  plan: { model: "claude-code/claude-opus-5-5", effort: "medium" },
  build: { model: "claude-code/claude-sonnet-5-5", effort: "medium" },
  review: { model: "claude-code/claude-haiku-5-5", effort: "low" },
};

/** Every step on the person's ChatGPT plan, through Codex, routed as OpenAI's stack is on a key. */
export const CODEX_STACK: Stack = {
  scout: { model: "codex/gpt-6-luna", effort: "low" },
  plan: { model: "codex/gpt-6.1-sol", effort: "medium" },
  build: { model: "codex/gpt-6.1-terra", effort: "medium" },
  review: { model: "codex/gpt-6-luna", effort: "low" },
};

/** Whether one of the person's agents runs this model. */
export const agentOf = (model: ModelId): AgentKind | null => {
  const kind = model.slice(0, model.indexOf("/"));
  return kind in AGENTS ? (kind as AgentKind) : null;
};
