import type { ModelId } from "../../runtime/src/models";
import type { Stack } from "../../runtime/src/stack";
import { CHANGED_SINCE } from "../thread/outcome";
import { type Move, readMessage, stackFor } from "../thread/route";
import { standing } from "../thread/standing";
import type { Thread, useThreads } from "../thread/useThread";
import type { Pressed } from "./usePhone";
import type { PhoneAct } from "./wire";

export const COULDNT_START = "It couldn't start. Shoji on your computer says why.";

interface With {
  /** What can be done with the thread, as its own page does it. */
  on: ReturnType<ReturnType<typeof useThreads>["actionsOn"]>;
  /** How much more a thread that has spent its limit gets, in dollars. */
  more: number;
  noGuess: boolean;
  reaches: (model: ModelId) => boolean;
  /** What to tell the phone instead, when starting this could take the day past its limit. */
  limit: (what: string, cap: number, on: Stack, over?: boolean) => { past: string } | null;
  allow: (yes: boolean) => Promise<void>;
  commit: () => Promise<void>;
  /** Starts the task again as a thread of its own, and gives its id. */
  retry: () => Promise<number | undefined>;
}

const GONE: Pressed = { problem: "That's been done already, or isn't there to do any more." };

/** Does what a press on the phone asks of a thread, as the same button on the computer would. The thread is read as it
 *  stands now, so a press on something that has moved on since the phone last heard does nothing. */
export async function press(
  thread: Thread,
  { act, text = "", over }: { act: PhoneAct; text?: string; over?: boolean },
  { on, more, noGuess, reaches, limit, allow, commit, retry }: With,
): Promise<Pressed> {
  const at = standing(thread);
  const done: Pressed = { done: true };
  const said = text.trim();
  if (at.running) {
    // A yes names the command it's for, so it never allows another that came up since the phone last heard.
    if ((act === "allow" || act === "refuse") && at.lastRun.asking && at.lastRun.asking === text) await allow(act === "allow");
    else if (act === "stop") await on.stop();
    else if (act === "say" && said) await on.steer(said);
    else return GONE;
    return done;
  }
  // What the next run may take: the rest of the thread's limit, or as much again once that's spent.
  const most = at.spentOut ? more : Math.max(0, thread.cap - at.spent);
  const extra = at.spentOut ? more : 0;
  const spend = (what: string, go: () => void, cap = most, stack = thread.stack): Pressed => {
    const refused = limit(what, cap, stack, over);
    if (!refused) go();
    return refused ?? done;
  };
  const can: Partial<Record<Move, boolean>> = {
    build: at.planned,
    fix: at.fixable && !thread.committed,
    resume: at.resumable,
    "keep-going": at.stopped && !thread.committed,
    retry: at.retryable,
    commit: !thread.committed && !!thread.branch && at.hasWork && !at.planned,
  };
  const move = async (to: Move): Promise<Pressed> => {
    if (!can[to] || thread.discarded) return GONE;
    switch (to) {
      case "build":
        return spend("Building this plan", on.build);
      case "fix":
        return spend("Fixing what the review found", () => on.fix(extra));
      case "resume":
        return spend("Keeping this thread going", () => on.resume(extra));
      case "keep-going":
        return spend("Keeping this thread going", () => on.keepGoing(more), more);
      case "retry": {
        const refused = limit("This thread", thread.cap, thread.stack, over);
        if (refused) return refused;
        const open = await retry();
        return open === undefined ? { problem: COULDNT_START } : { done: true, open };
      }
      default:
        await commit();
        return done;
    }
  };
  switch (act) {
    case "build":
    case "fix":
    case "resume":
    case "keep-going":
    case "retry":
    case "commit":
      return move(act);
    case "review":
      return thread.committed || !at.hasWork ? GONE : spend("Reviewing this again", () => on.reviewAgain(CHANGED_SINCE, extra));
    case "say":
      break;
    default:
      return GONE;
  }
  if (!said || thread.discarded) return GONE;
  const reading = readMessage(said, {
    place: at.planned ? "planned" : at.hasWork ? "work" : "fresh",
    can: (to) => !!can[to],
    reaches,
    noGuess,
  });
  if ("move" in reading) return move(reading.move);
  const once = reading.route.model ? stackFor(reading.route, thread.stack) : undefined;
  const carry = (go: () => void) => spend("Carrying this thread on", go, most, once);
  switch (reading.route.kind) {
    case "answer":
      return carry(() => on.question(reading.text, extra, once));
    case "replan":
      return carry(() => on.replan(reading.text, extra, once));
    case "review":
      return carry(() => on.reviewAgain(reading.text, extra, once));
    case "checks":
      on.runChecks(reading.text);
      return done;
    default:
      return carry(() => on.requestChanges(reading.text, extra, once));
  }
}
