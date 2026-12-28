import { foldRun } from "./fold";
import { isRunning, threadCost, type Thread, type Turn } from "./useThread";

/** Where a thread stands, read from its runs, and so what can be done with it next. The thread's page and the phone
 *  both go by this, so they offer the same moves. */
export function standing(thread: Thread) {
  const last = thread.turns[thread.turns.length - 1];
  const running = isRunning(last);
  const runs = thread.turns.map((turn) => foldRun(turn.events));
  const lastRun = runs[runs.length - 1];
  // A question changes nothing, so where the thread stands comes from the last run that did the work.
  // One sent as a change can turn out to be a question too, and is answered without touching the work.
  const asks = (t: Turn) => t.kind === "question" || t.kind === "checks";
  const works = (t: Turn, i: number) => !asks(t) && runs[i].result?.status !== "answered";
  const workAt = thread.turns.some(works)
    ? thread.turns.findLastIndex(works)
    : thread.turns.findLastIndex((t) => !asks(t));
  const lastWork = workAt < 0 ? lastRun : runs[workAt];
  const workTurn = workAt < 0 ? last : thread.turns[workAt];
  // How the checks stand: as the last work left them, or as they came out when they were last run since.
  const lastChecks = (runs.slice(workAt + 1).findLast((run) => run.checked)?.checked ?? lastWork.result?.checks);
  const status = lastWork.result?.status;
  const spent = threadCost(thread);
  // A change asked for after a question is work too, though no plan came before it.
  const hasWork = runs.some(
    (run) => run.result?.plan || run.result?.status === "ready" || run.result?.status === "needs-work",
  );
  // Stopped at its limit, so the way on is more to spend.
  const stopped =
    lastWork.result?.status === "stopped" && !lastWork.result.limit;
  // A free tier or plan ran out, so the way on is another provider, or the same one once it opens again.
  const limited =
    !running &&
    !thread.committed &&
    !thread.discarded &&
    lastWork.result?.status === "stopped" &&
    !!lastWork.result.limit;
  // Paused after the plan, for the person to build it or ask for a different one.
  const planned = lastWork.result?.status === "planned";
  // The review sent it back. Fixing can't help a check whose program isn't on this computer.
  const fixable =
    lastWork.result?.status === "needs-work" &&
    !lastWork.result.checks.some((c) => c.missing);
  // The limit is spent. The thread isn't closed by that: what's sent next allows `more`, and says so.
  const spentOut = spent >= thread.cap || stopped;
  // The work can take changes: there is some, and it isn't committed.
  const canChange = !running && !thread.committed && hasWork;
  const outcome = running
    ? undefined
    : lastWork.result
      ? lastWork.result.status
      : workTurn.stoppedByYou
        ? "stopped"
        : "failed";

  // Ended before there was a plan or any work, so there's nothing to carry on: the task can only start again.
  const retryable =
    !running &&
    !thread.committed &&
    !thread.discarded &&
    !hasWork &&
    !stopped &&
    outcome !== "answered";
  // Broke off or was stopped after the plan, or after earlier work: the work so far can be picked up.
  const resumable =
    !running &&
    !thread.committed &&
    !thread.discarded &&
    hasWork &&
    !planned &&
    !stopped &&
    !fixable &&
    (outcome === "failed" || outcome === "stopped");
  return {
    last,
    running,
    runs,
    lastRun,
    workAt,
    lastWork,
    workTurn,
    lastChecks,
    status,
    spent,
    hasWork,
    stopped,
    limited,
    planned,
    fixable,
    spentOut,
    canChange,
    outcome,
    retryable,
    resumable,
  };
}
