import { opensAt } from "../stack/routes";
import type { RunView } from "./fold";
import type { Turn } from "./useThread";

/** What the outcome line says of the money, the work and where it goes, for the turn the person decides about. */
export interface Ending {
  spent: string;
  cap: string;
  /** What going on may take. */
  more: string;
  /** It changed files, which are still there. */
  kept: boolean;
  /** It can be picked up with Keep going. */
  goesOn: boolean;
  /** Files the work changed that no edit names. */
  also: string[];
  /** The person changed the work after the review. */
  stale: boolean;
  /** The thread's own branch, when it has a copy of the project to itself. */
  branch?: string;
}

/** What the person is taken to say when they have the work they changed by hand reviewed again. */
export const CHANGED_SINCE = "I changed the work since the last review. Review it as it is now.";

/** What a run is called by how it ended. */
export const STATUS = {
  ready: "Ready to accept",
  "needs-work": "Needs work",
  stopped: "Stopped",
  failed: "Failed",
  planned: "Plan ready",
  answered: "Answered",
};

/** How a turn ended, in words: all of it, and the first sentence, which stands out from the rest. */
export function outcomeOf(
  turn: Turn,
  run: RunView,
  { open, waiting, committed, ending }: { open: boolean; waiting: boolean; committed: boolean; ending?: Ending },
): { text: string; lead: string } {
  const result = run.result;
  // What nothing has looked at yet, for work that was cut short.
  const checked = run.steps.some((s) => s.checks?.length);
  const reviewed = run.steps.some((s) => s.name === "review" && !s.unfinished);
  const unseen = reviewed ? "" : checked ? "The review hasn't run." : "The checks and the review haven't run.";
  /** What became of the work, and what the button does about it, after a first sentence on what happened. */
  const goesOn = (does: string) =>
    !open || !ending
      ? ""
      : !ending.goesOn
      ? ending.kept || waiting
        ? ""
        : " Nothing was changed."
      : `${ending.kept ? ` What it changed so far is kept.${unseen && turn.stoppedByYou ? ` ${unseen}` : ""}` : ""} Press Keep going ${does}, or say what to do differently.`;
  let text: string;
  if (turn.error) text = turn.error;
  // Accepted: what there was to do about how it ended is behind the person.
  else if (committed)
    text = `Committed. ${
      result?.status === "ready"
        ? ending?.stale
          ? "You had changed the work after the review, so its approval and the checks were for the version before that."
          : result.reason || "The review approved the change."
        : result?.status === "needs-work"
          ? "The review had found problems, and you accepted the work as it is."
          : result?.status === "failed" || (!result && !turn.stoppedByYou)
            ? "The run had failed, and you committed what it changed."
            : "You accepted the work as it was when Shoji stopped."
    }`;
  else if (!result)
    text = turn.stoppedWhy
      ? turn.stoppedWhy
      : turn.stoppedByYou
      ? `You stopped this thread.${goesOn("to pick the work up from here")}`
      : turn.exit?.error || "The runtime quit before it finished.";
  else if (result.status === "ready" && open && ending?.stale && !ending.kept)
    text = "You put back everything this changed, so there's nothing to accept. Say what to do instead.";
  else if (result.status === "ready" && open && ending?.stale)
    text = "You changed the work after the review. Its approval and the checks were for the version before that.";
  else if (result.status === "ready")
    text =
      (open ? "Ready to accept. " : "") +
      (result.reason ||
        (result.checks.length
          ? // The steps above say how the checks came out.
            "The review approved the change."
          : "The review approved the change. This project has no checks to run.")) +
      (open && ending?.branch ? " Accepting commits it to this thread's own branch, and you can undo that until you push." : "");
  // An earlier turn's way on was taken, or passed by.
  else if (result.status === "needs-work" && !open) text = result.reason ?? "The review found problems.";
  else if (result.status === "needs-work")
    text =
      result.reason ??
      "The review found problems, listed above. Press Fix it to have them worked through, ask for changes of your own, or accept the work as it is.";
  else if (result.status === "planned")
    text =
      `Here's the ${ending?.kept ? "new " : ""}plan. Build it as it is, or say what to change first. ${
        ending?.kept ? "What's built so far stays as it is until then." : "Nothing in the project has changed yet."
      }`;
  else if (result.status === "stopped" && result.limit)
    text = `${result.reason ?? "The provider's limit ran out for now."}${
      result.limit.resetsAt
        ? ` It opens again ${opensAt(result.limit.resetsAt)}.`
        : ""
    }${result.plan ? " The work so far is kept." : ""}`;
  else if (result.status === "stopped" && !ending) text = "Shoji stopped before the next call could pass the thread's limit.";
  else if (result.status === "stopped" && ending) {
    text = [
      `Stopped at ${ending.spent}: the next call could pass the ${ending.cap} limit.`,
      ending.kept && unseen,
      `Press Keep going to allow up to ${ending.more} more${ending.kept ? ", or accept the work as it is" : ""}.`,
    ]
      .filter(Boolean)
      .join(" ");
  } else text = `${result.reason ?? STATUS[result.status]}${goesOn("to try again")}`;
  // How it ended is its first sentence, so that one stands out from the steps above it. A long one, as an error can
  // be, stays plain.
  const first = /^[^\n]{1,90}?[.!?](?=\s|$)/.exec(text)?.[0];
  const lead = (open || committed || result?.status !== "ready") && first ? first : "";
  return { text, lead };
}
