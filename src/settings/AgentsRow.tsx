import { AGENTS } from "../../runtime/src/agents";
import type { Agents } from "../stack/agents";
import { ProviderMark } from "./ProviderMark";

/** What Shoji found of the person's coding agents, in a sentence. */
export function agentsNote(agents: Agents): string {
  if (agents.status === "looking") return "Looking for Claude Code and Codex on this computer…";
  if (agents.status === "ready") {
    const names = agents.kinds.map((k) => AGENTS[k].name);
    const plans = agents.kinds.map((k) => (k === "codex" ? "ChatGPT" : "Claude"));
    return `${names.join(" and ")} found. Steps you seat on ${names.length > 1 ? "them" : "it"} run on your ${plans.join(" and ")} plan, through ${names.length > 1 ? "each one's" : "its"} own sign-in.`;
  }
  if (agents.missed) return "Still none found. Install one, sign in to it in a terminal, then look again.";
  return "Install Claude Code or Codex and sign in, and steps can run on your Claude or ChatGPT plan instead of a key.";
}

/** The person's coding agents: which Shoji found, and a way to look again after installing one. */
export function AgentsRow({ agents, setup = false }: { agents: Agents; setup?: boolean }) {
  return (
    <div className="srow marked">
      <ProviderMark of={["claudecode", "codex"]} />
      <div>
        <b>Your coding agents</b>
        <span className="d">{agentsNote(agents)}</span>
      </div>
      {setup && agents.status === "ready" ? (
        <span className="pill">
          <span className="dot ok" aria-hidden="true" />
          found
        </span>
      ) : (
        <button type="button" className="btn sm" disabled={agents.status === "looking"} onClick={agents.look}>
          Look again
        </button>
      )}
    </div>
  );
}
