import { type Earlier, trimEarlier } from "../../runtime/src/earlier";
import { foldRun } from "./fold";
import type { Turn } from "./useThread";

/** What Shoji said back in a turn: its answer or Build's summary, and why the run ended when it didn't finish. */
function repliedIn(turn: Turn): string {
  const run = foldRun(turn.events);
  const spoke = run.steps.findLast((s) => s.role !== "review" && !s.running && s.output?.trim());
  const { status, reason } = run.result ?? {};
  const unfinished =
    turn.stoppedByYou || (!run.result && turn.exit)
      ? "(The run was stopped before it finished.)"
      : (status === "stopped" || status === "failed" || status === "needs-work") && reason
        ? `(It ended there: ${reason})`
        : "";
  return [spoke?.output?.trim(), unfinished].filter(Boolean).join("\n");
}

/** The conversation so far and how the checks last came out, for a run that follows on from it. `turns` holds only
 *  what came before. The first ask is the thread's task, which every run is given on its own. */
export function earlierIn(turns: Turn[]): Earlier | undefined {
  const said: Earlier["said"] = turns.flatMap((turn, i) => {
    const reply = repliedIn(turn);
    return [
      ...(i > 0 ? [turn.ask, ...(turn.steers ?? [])].map((text) => ({ from: "person" as const, text })) : []),
      ...(reply ? [{ from: "shoji" as const, text: reply }] : []),
    ];
  });
  const checks =
    turns
      .map((turn) => {
        const run = foldRun(turn.events);
        return run.checked ?? run.steps.findLast((s) => s.checks)?.checks ?? run.result?.checks;
      })
      .findLast((results) => results?.length) ?? [];
  return said.length || checks.length ? trimEarlier({ said, checks }) : undefined;
}
