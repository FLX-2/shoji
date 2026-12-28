import { partsOf } from "../../runtime/src/parts";
import { riskOf } from "../../runtime/src/risk";
import type { LedgerThread } from "../bridge";
import type { FileDiff } from "../code/diff";
import { checkingLabel, formatCost, foldRun, reviewNotes, stepDoing, stepLabel, stepModels, type RunView } from "../thread/fold";
import { outcomeOf } from "../thread/outcome";
import { standing } from "../thread/standing";
import { threadState } from "../thread/ThreadList";
import { liveTitle, threadTitle } from "../thread/title";
import type { Thread } from "../thread/useThread";
import { folderName } from "../home/HomeView";
import type { PhoneFile, PhoneMove, PhoneRow, PhoneStep, PhoneThread, PhoneTurn } from "./wire";

const GROUP = { "Needs you": "needs", Running: "working", Earlier: "settled" } as const;
/** Settled threads the list goes back to. The rest are on the computer. */
const SETTLED = 20;

/** What a working run is doing now, as its row in the list says it. */
function working(run: RunView): string {
  if (run.asking) return run.askingTool ? "Asks to use a tool" : "Asks to run a command";
  const at = run.steps.findLastIndex((s) => s.running);
  if (at >= 0) return `${stepLabel(run.steps, at)} · ${stepModels(run.steps[at])}`;
  if (run.checking) return checkingLabel(run.checking);
  return run.steps.length ? "Working" : "Starting";
}

/** The threads as the phone lists them: those that wait for the person first, and in each group the latest first. */
export function phoneRows(records: LedgerThread[], threads: Thread[], running: Set<number>, asking: Set<number>): PhoneRow[] {
  const held = new Map(threads.flatMap((t) => (t.id === undefined ? [] : [[t.id, t] as const])));
  const listed = new Set(records.map((r) => r.id));
  // One so new that the ledger hasn't been read since it began.
  const fresh = threads
    .filter((t) => t.id !== undefined && running.has(t.id) && !listed.has(t.id))
    .map(
      (t): PhoneRow => ({
        id: t.id!,
        title: liveTitle(t),
        project: folderName(t.repo),
        status: "Running",
        says: working(foldRun(t.turns.at(-1)!.events)),
        group: asking.has(t.id!) ? "needs" : "working",
        at: Number.MAX_SAFE_INTEGER,
      }),
    );
  const rows = records
    .filter((r) => !r.archivedAt && !r.discardedAt)
    .map((record): PhoneRow => {
      const { status, group } = threadState(record, running, asking);
      const live = status === "Running" ? held.get(record.id) : undefined;
      return {
        id: record.id,
        title: live ? liveTitle(live) : threadTitle(record),
        project: folderName(record.repo),
        status,
        says: live ? working(foldRun(live.turns.at(-1)!.events)) : status,
        group: GROUP[group],
        at: Math.max(record.committedAt ?? 0, record.runs.at(-1)?.startedAt ?? record.startedAt),
      };
    });
  const latest = [...fresh, ...rows].sort((a, b) => b.at - a.at);
  const of = (group: PhoneRow["group"]) => latest.filter((r) => r.group === group);
  const needs = of("needs");
  return [
    ...needs.filter((r) => asking.has(r.id)),
    ...needs.filter((r) => !asking.has(r.id)),
    ...of("working"),
    ...of("settled").slice(0, SETTLED),
  ];
}

interface Beside {
  /** The files its work changed, once they've been read. */
  files?: FileDiff[];
  /** How much more Keep going allows a thread that has spent its limit: the person's limit per thread. */
  more: number;
  showCosts: boolean;
  /** Changed by hand since the review. */
  handEdited: boolean;
}

/** A plan as the phone reads it: its parts as a line, where the computer draws them side by side. */
function planWithParts(written: string): string {
  const { plan, parts } = partsOf(written);
  return parts.length ? `${plan}\n\n**Builds in ${parts.length} parts at once:** ${parts.map((p) => p.name).join(", ")}.` : plan;
}

function turnView(run: RunView, live: boolean, { asks, waits }: { asks: boolean; waits: boolean }): Pick<PhoneTurn, "steps" | "plan" | "said" | "review" | "checks"> {
  const steps = run.steps.map((step, i): PhoneStep => {
    const now = live && step.running;
    return {
      says: stepLabel(run.steps, i),
      on: stepModels(step),
      state: now ? "now" : step.unfinished || step.running ? "broke" : "done",
      ...(now && !asks && stepDoing(step) && { doing: stepDoing(step) }),
    };
  });
  if (live && run.checking) steps.push({ says: checkingLabel(run.checking), on: "", state: "now" });
  if (run.checked) steps.push({ says: "Ran the checks", on: "", state: "done" });
  const said = run.steps.findLast((s) => (s.role === "build" || s.name === "answer") && s.output?.trim())?.output?.trim();
  const result = run.result;
  const checks = run.checked ?? result?.checks;
  return {
    steps,
    ...(waits && result?.plan && { plan: planWithParts(result.plan) }),
    ...(said && !live && { said }),
    ...(result?.status === "needs-work" && result.review && { review: reviewNotes(result.review) }),
    ...(checks?.length && { checks: checks.map((c) => ({ name: c.command, passed: c.ok })) }),
  };
}

/** What can be pressed on a thread that isn't working, in the words the computer's own buttons use. */
function movesOf(thread: Thread, { files, more, handEdited }: Beside): PhoneMove[] {
  const at = standing(thread);
  if (thread.discarded || at.running) return [];
  if (thread.committed) return [];
  const upTo = `up to ${formatCost(at.spentOut ? more : Math.max(0, thread.cap - at.spent))} more`;
  if (at.planned) return [{ act: "build", label: `Build it, ${upTo}`, lead: true }];
  const stale = handEdited && at.lastWork.result?.status === "ready" && !!files?.length;
  const onward: PhoneMove[] = [
    ...(at.retryable ? [{ act: "retry" as const, label: `Try again, up to ${formatCost(thread.cap)}` }] : []),
    ...(at.resumable ? [{ act: "resume" as const, label: `Keep going, ${upTo}` }] : []),
    ...(at.stopped ? [{ act: "keep-going" as const, label: `Keep going, up to ${formatCost(more)} more` }] : []),
    ...(at.fixable ? [{ act: "fix" as const, label: `Fix it, ${upTo}` }] : []),
    ...(stale ? [{ act: "review" as const, label: `Review again, ${upTo}` }] : []),
  ];
  const accept: PhoneMove[] =
    thread.branch && files?.length && at.status !== "failed" ? [{ act: "commit", label: "Accept and commit" }] : [];
  // One leads: going on when the work can go on, and accepting it when it's ready.
  return [...onward, ...accept].map((move, i) => (i === 0 ? { ...move, lead: true } : move));
}

/** A thread as the phone shows it. */
export function phoneThread(thread: Thread, beside: Beside): PhoneThread {
  const at = standing(thread);
  const { files, more, showCosts, handEdited } = beside;
  const run = at.lastRun;
  const allows = at.spentOut ? more : Math.max(0, thread.cap - at.spent);
  const asker = run.steps.findLast((s) => s.running)?.role;
  const step = asker ? asker[0].toUpperCase() + asker.slice(1) : "Shoji";
  const changedSince = handEdited && at.lastWork.result?.status === "ready";
  const moves = movesOf(thread, beside);
  const now = at.running ? at.runs.at(-1)! : undefined;
  const committed = !!thread.committed;
  const open = !committed && !thread.discarded;
  const risky = run.asking && !run.askingTool ? riskOf(run.asking) : null;
  return {
    id: thread.id!,
    title: liveTitle(thread),
    project: folderName(thread.repo),
    status: thread.discarded
      ? "Discarded"
      : at.running
        ? run.asking
          ? "Waiting for you"
          : at.last.stoppedByYou
            ? "Stopping"
            : "Working"
        : committed
          ? "Committed"
          : changedSince
            ? "Changed since review"
            : at.planned
              ? "Plan ready"
              : at.outcome === "ready"
                ? "Ready to accept"
                : at.outcome === "needs-work"
                  ? "Needs work"
                  : at.outcome === "answered"
                    ? "Answered"
                    : at.outcome === "stopped"
                      ? "Stopped"
                      : "Failed",
    running: at.running,
    turns: thread.turns.map((turn, i): PhoneTurn => {
      const last = i === thread.turns.length - 1;
      const live = at.running && last;
      const waits = at.planned && !at.running && last;
      const work = i === at.workAt;
      const ended = live
        ? undefined
        : outcomeOf(turn, at.runs[i], {
            open: work && open,
            waiting: waits,
            committed: work && committed,
            ...(work && {
              ending: {
                spent: formatCost(at.spent),
                cap: formatCost(thread.cap),
                more: formatCost(at.stopped ? more : allows),
                kept: !!files?.length,
                goesOn: at.resumable && !at.limited,
                also: [],
                stale: changedSince,
                ...(thread.workdir && { branch: thread.branch }),
              },
            }),
          });
      // An answer is what was said, and an earlier plan went on to a build, so neither has more to say.
      const status = at.runs[i].result?.status;
      const quiet = turn.cleared || status === "answered" || (status === "planned" && !waits && !turn.error);
      return {
        ask: turn.ask,
        ...turnView(at.runs[i], live, { asks: !!now?.asking, waits }),
        ...(ended && !quiet && { end: { ...ended, tone: status === "ready" && !turn.error ? ("good" as const) : ("warn" as const) } }),
        ...(turn.steers?.length && { notes: turn.steers }),
      };
    }),
    ...(now?.asking && {
      asks: {
        what: now.asking,
        tool: !!now.askingTool,
        step,
        ...((risky || now.askingWhy) && { why: risky ? `This one ${risky}.` : now.askingWhy }),
      },
    }),
    moves,
    ...(files && {
      files: files.map((f) => ({ path: f.path, status: f.status, added: f.additions, removed: f.deletions })),
    }),
    ...(showCosts && { money: { spent: formatCost(at.spent), limit: formatCost(thread.cap) } }),
    ...(!thread.discarded && {
      box: at.running ? `Say something to ${step}` : at.planned ? "Say what to change in the plan" : "Ask, or change something",
    }),
    ...(!at.running && run.result?.unheard?.length && { unheard: run.result.unheard.join("\n\n") }),
  };
}

/** A change longer than this is read on the computer. */
const MOST_LINES = 1200;

/** One file's change, as far as a phone shows it. */
export function phoneFile(file: FileDiff): PhoneFile {
  let room = MOST_LINES;
  let left = 0;
  const hunks = file.hunks.flatMap((hunk) => {
    const lines = hunk.lines.slice(0, room);
    left += hunk.lines.length - lines.length;
    room -= lines.length;
    return lines.length ? [{ lines }] : [];
  });
  return { path: file.path, hunks, binary: file.binary, left };
}

/** What a thread's change was read as of: it's read again whenever a run ends or edits a file, or it's committed. */
export function changeMark(thread: Thread): string {
  const edits = thread.turns.at(-1)?.events.filter((e) => e.type === "tool").length ?? 0;
  const ended = thread.turns.filter((t) => t.exit || t.error).length;
  return `${thread.id}:${thread.turns.length}:${ended}:${edits}:${thread.committed ?? ""}`;
}
