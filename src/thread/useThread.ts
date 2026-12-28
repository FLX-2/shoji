import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RuntimeEvent } from "../../runtime/src/events";
import { labelOf, type ModelId } from "../../runtime/src/models";
import type { Permission } from "../../runtime/src/risk";
import type { Stack } from "../../runtime/src/stack";
import type { Bridge, CarryOn, ChangesRequest, LedgerThread, RunExit } from "../bridge";
import { earlierIn } from "./earlier";
import { foldRun, reviewNotes } from "./fold";

/** One ask and the run that answered it: the task itself, or a request for changes. */
export interface Turn {
  ask: string;
  /** The names of files attached to the ask. */
  attached?: string[];
  kind: "task" | CarryOn;
  events: RuntimeEvent[];
  /** Set once the run has ended. */
  exit?: RunExit;
  /** Set when the run couldn't start. */
  error?: string;
  stoppedByYou?: boolean;
  /** Why Shoji stopped the run itself, as when a race was decided without it. */
  stoppedWhy?: string;
  /** A past run whose steps were cleared with old data: its calls and how it ended are read from the ledger. */
  cleared?: boolean;
  /** What the person wrote to the run while it worked, in order. The run's steered events say which it took in. */
  steers?: string[];
  /** The run's id in the ledger, which rewinding names. Missing before it starts. */
  entry?: number;
  /** The run ends once its plan is written, for the person to read. */
  stopsAtPlan?: boolean;
  /** The commit that held the thread's work when this turn began, which still holds it if the turn only answers. */
  committedBefore?: string;
}

/** A question asked on the side: it reads the work, can go while the work runs, and never joins the conversation. */
export interface Aside {
  ask: string;
  events: RuntimeEvent[];
  /** Set once the answer has ended. */
  exit?: RunExit;
  /** Set when the answer couldn't start. */
  error?: string;
}

/** Most an aside may spend, in dollars: Scout reads and answers, which costs far less on any model. */
export const ASIDE_MOST = 0.25;

export interface Thread {
  /** The thread's id in the ledger, once its first run has started. */
  id?: number;
  task: string;
  repo: string;
  stack: Stack;
  /** Most the whole thread may spend, in dollars. */
  cap: number;
  /** The branch the thread works on, once its first run has started. */
  branch?: string;
  /** The thread's own copy of the project, where its work happens. Missing for a thread from before each had
   *  one, which works in the project itself. */
  workdir?: string;
  /** The short hash of the commit that accepted the thread's work. */
  committed?: string;
  /** Screenshots and files attached to the task, as paths. Every run of the thread sees them. */
  attachments?: string[];
  /** The person's name for the thread, or the title Scout gave it. */
  title?: string;
  /** The thread's work was thrown away: its copy and branch are gone, and it can only be read. */
  discarded?: boolean;
  /** The branch of a committed thread this one carries on from, which its copy starts from. */
  from?: string;
  /** What earlier threads the task mentions planned and found, sent to the runtime with the task. */
  context?: string;
  /** Messages the person wrote while a run worked, to send once it ends. */
  queued?: string[];
  /** What turns the person rewound past had spent. They left the conversation, but their cost still counts
   *  against the thread's limit. */
  rewoundSpent?: number;
  turns: Turn[];
  /** Questions asked on the side, in order. */
  asides?: Aside[];
}

/** How a new thread's first run goes, other than the full route. */
export interface StartHow {
  /** Build, checks and Review only. */
  quick?: boolean;
  /** A lead calls the seats it needs. */
  lead?: boolean;
  /** Scout answers; nothing changes. */
  answer?: boolean;
  /** The stack for this run alone, as when the person named a model for it. */
  once?: Stack;
  /** Dollars this run alone may take past the thread's limit, as an answer at a spent limit does. */
  extra?: number;
}

/** Runs that change the work. One of these after a commit puts the thread back to work on its branch. */
const CHANGING: CarryOn[] = ["changes", "build", "rebuild"];

/** The steps that can be done again on another model. */
export type Redo = "plan" | "build" | "review";

const PLAN_AGAIN = "Write the plan again from the start, from your own reading of the task and the code.";

export function isRunning(turn: Turn | Aside | undefined): boolean {
  return !!turn && !turn.exit && !turn.error;
}

/**
 * What a thread has cost so far. `spent` holds the totals of threads open in this window, read from their runs as
 * they go, so a running thread says the same here as in the thread and the status bar; the rest add up the ledger.
 */
export function costSoFar(thread: LedgerThread, spent?: Map<number, number>): number {
  return spent?.get(thread.id) ?? thread.runs.reduce((sum, run) => sum + run.calls.reduce((s, c) => s + c.cost, 0), 0);
}

/** What a thread has spent: its turns, and the questions asked on its side. */
export function threadCost(thread: Thread): number {
  return [...thread.turns, ...(thread.asides ?? [])].reduce(
    (sum, turn) => sum + foldRun(turn.events).cost,
    thread.rewoundSpent ?? 0,
  );
}

/** The thread's latest work stopped because its next call could pass the limit. What little is left buys nothing, so
 *  the way on is more to spend. */
export function atLimit(thread: Thread): boolean {
  const work = thread.turns
    .filter((t) => t.kind !== "question" && t.kind !== "checks")
    .map((t) => foldRun(t.events).result)
    .findLast((result) => result?.status !== "answered");
  return work?.status === "stopped" && !work.limit;
}

/** The commit's message: the task, then which models did the work, and with `withCost`, what it cost. */
export function commitMessage(thread: Thread, withCost = false): string {
  const [subject, ...body] = thread.task.trim().split("\n");
  const roles = new Map<string, Set<string>>();
  for (const turn of thread.turns) {
    for (const step of foldRun(turn.events).steps) {
      const label = labelOf(step.model);
      roles.set(label, (roles.get(label) ?? new Set()).add(step.role));
    }
  }
  const models = [...roles].map(([label, did]) => `${label} ${[...did].join(", ")}`).join("; ");
  const trailers = [models && `Shoji-Models: ${models}`, withCost && `Shoji-Cost: $${threadCost(thread).toFixed(4)}`];
  return [subject.trim(), body.join("\n").trim(), trailers.filter(Boolean).join("\n")].filter(Boolean).join("\n\n");
}

// Neither asks for the checks to pass: a reviewer reading "get the checks passing" took a check that
// was failing before Shoji started as part of the task, and the next round spent its turns on it.
const KEEP_GOING =
  "The last run stopped at its spending limit before it finished. Carry on from where it stopped and finish the task.";

const FIX = "The last run ended with work left to do. Fix what the review asked for.";

const RESUME =
  "The last run was stopped before it finished. Carry on from where it stopped and finish the task, keeping the work that's already done.";

/** What Keep going said on a run that broke off, before it had one name. Older threads still hold it. */
const PICK_UP = "Pick up where it stopped";
const GO_ON = "Keep going";
const CARRY_ON_WITH = "Carry on with ";
const FIX_FOUND = "Fix what the review found";

/** What a run that works through the last review is told, with what the review said. */
function fixNotes(turns: Turn[]): string {
  const review = turns.map((t) => foldRun(t.events).result?.review).findLast(Boolean);
  return review ? `${FIX}\n\nThe review said:\n${reviewNotes(review)}` : FIX;
}

/** What a run that picks up a broken-off one is told: `notes`, and the request that was under way with anything the
 *  person added while it ran. The thread's own task isn't named, since every run is given that anyway. */
function pickUpNotes(notes: string, turns: Turn[]): string {
  const added: string[] = [];
  for (let i = turns.length - 1; i > 0; i--) {
    const turn = turns[i];
    if (["question", "review", "checks"].includes(turn.kind)) continue;
    if (foldRun(turn.events).result?.status === "answered") continue;
    added.unshift(...(turn.steers ?? []));
    // Picking up is no request of its own: what it carried on with came before it.
    if (turn.ask === PICK_UP || turn.ask === GO_ON || turn.ask.startsWith(CARRY_ON_WITH)) continue;
    if (turn.kind === "changes") added.unshift(turn.ask === FIX_FOUND ? fixNotes(turns.slice(0, i)) : turn.ask);
    break;
  }
  return added.length ? `${notes}\n\nIt was working on this request, which isn't finished:\n${added.join("\n\n")}` : notes;
}

/** A thread the app holds, under a key of its own, since a new thread has no ledger id until its run starts. */
export interface Held {
  key: number;
  thread: Thread;
}

/** What's on show, by key: the thread the person is at, and when two stand side by side, both, left first. */
interface Shown {
  on: number | null;
  pair: [number, number] | null;
}

export type SideAt = "left" | "right";

/**
 * Runs threads through the runtime: each task, then any changes the person asks for. Every thread works in its
 * own copy of the project, so several run at once. One of them is on show, or two side by side, and the actions
 * act on the one the person is at unless `actionsOn` names another.
 */
export function useThreads(bridge: Bridge, allowedIn: (repo: string) => string[] = () => []) {
  const [held, setHeld] = useState<Held[]>([]);
  const [view, setView] = useState<Shown>({ on: null, pair: null });
  // The same, read by what changes it, so two changes in one go both count.
  const viewNow = useRef(view);
  const look = useCallback((next: Shown) => {
    viewNow.current = next;
    setView(next);
  }, []);
  const shownKey = view.on;
  const keys = useRef(0);
  // Which thread each live run belongs to, by run number.
  const runs = useRef(new Map<number, number>());
  // Which thread each live aside belongs to, and its place among the thread's asides, by run number.
  const asideRuns = useRef(new Map<number, { key: number; at: number }>());
  // Start calls that haven't returned their run's number yet.
  const starting = useRef(0);
  // Events or an exit that arrived before the start call returned the run's number.
  const early = useRef(new Map<number, { events: RuntimeEvent[]; exit?: RunExit }>());

  const update = useCallback((key: number, change: (thread: Thread) => Thread) => {
    setHeld((all) => all.map((h) => (h.key === key ? { key, thread: change(h.thread) } : h)));
  }, []);

  const updateLast = useCallback(
    (key: number, change: (turn: Turn) => Turn) =>
      update(key, (t) => ({ ...t, turns: [...t.turns.slice(0, -1), change(t.turns[t.turns.length - 1])] })),
    [update],
  );

  const updateAside = useCallback(
    (key: number, at: number, change: (aside: Aside) => Aside) =>
      update(key, (t) => ({ ...t, asides: (t.asides ?? []).map((a, i) => (i === at ? change(a) : a)) })),
    [update],
  );

  useEffect(() => {
    const hold = (run: number) => {
      if (!early.current.has(run)) early.current.set(run, { events: [] });
      return early.current.get(run)!;
    };
    const subscriptions = [
      bridge.onEvent((run, event) => {
        const key = runs.current.get(run);
        const aside = asideRuns.current.get(run);
        if (key !== undefined) updateLast(key, (turn) => ({ ...turn, events: [...turn.events, event] }));
        else if (aside) updateAside(aside.key, aside.at, (a) => ({ ...a, events: [...a.events, event] }));
        else if (starting.current > 0) hold(run).events.push(event);
      }),
      bridge.onExit((exit) => {
        const key = runs.current.get(exit.run);
        const aside = asideRuns.current.get(exit.run);
        if (key !== undefined) {
          runs.current.delete(exit.run);
          update(key, (t) => {
            const turn = t.turns[t.turns.length - 1];
            // A message sent as a change that only asked something left the committed work as it was.
            const kept = turn.committedBefore && foldRun(turn.events).result?.status === "answered";
            return {
              ...t,
              ...(kept && { committed: turn.committedBefore }),
              turns: [...t.turns.slice(0, -1), { ...turn, exit }],
            };
          });
        } else if (aside) {
          asideRuns.current.delete(exit.run);
          updateAside(aside.key, aside.at, (a) => ({ ...a, exit }));
        } else if (starting.current > 0) hold(exit.run).exit = exit;
      }),
    ];
    return () => subscriptions.forEach((s) => s.then((unlisten) => unlisten()));
  }, [bridge, update, updateLast, updateAside]);

  const run = useCallback(
    async (key: number, next: Thread, turn: Turn, changes?: ChangesRequest, planOnly?: boolean, how: StartHow = {}) => {
      const spent = threadCost(next);
      // What waits in line is read as it stands now, not as the caller saw the thread.
      update(key, (t) => ({ ...next, queued: t.queued, turns: [...next.turns, planOnly ? { ...turn, stopsAtPlan: true } : turn] }));
      starting.current++;
      try {
        const started = await bridge.startRun({
          repo: next.repo,
          task: next.context ? `${next.task}\n\n${next.context}` : next.task,
          stack: how.once ?? next.stack,
          // Running the checks spends nothing, so a thread at its limit can still do it.
          cap: turn.kind === "checks" ? Math.max(next.cap - spent, 0.01) : next.cap - spent + (how.extra ?? 0),
          changes,
          ask: turn.ask,
          ...(planOnly && { planOnly }),
          ...(how.quick && { quick: true }),
          ...(how.lead && { lead: true }),
          ...(how.answer && { answer: true }),
          ...(next.attachments?.length && { attachments: next.attachments }),
          ...(!changes && next.from && { from: next.from }),
          ...(allowedIn(next.repo).length && { allowedCommands: allowedIn(next.repo) }),
        });
        const caught = early.current.get(started.run);
        early.current.delete(started.run);
        if (!caught?.exit) runs.current.set(started.run, key);
        update(key, (t) => ({
          ...t,
          id: started.thread,
          branch: started.branch,
          ...(started.workdir && { workdir: started.workdir }),
        }));
        if (started.entry !== undefined) updateLast(key, (t) => ({ ...t, entry: started.entry }));
        if (caught) updateLast(key, (t) => ({ ...t, events: [...t.events, ...caught.events], exit: caught.exit }));
        return started.thread;
      } catch (error) {
        updateLast(key, (t) => ({ ...t, error: String(error) }));
        return undefined;
      } finally {
        if (--starting.current === 0) early.current.clear();
      }
    },
    [bridge, update, updateLast, allowedIn],
  );

  /** Puts threads on show, letting go of others that have finished: the ledger can read those back. */
  const place = useCallback((next: Shown, adding?: Held) => {
    look(next);
    setHeld((all) => [
      ...all.filter(
        (h) =>
          h.key === next.on ||
          next.pair?.includes(h.key) ||
          isRunning(h.thread.turns.at(-1)) ||
          isRunning(h.thread.asides?.at(-1)) ||
          h.thread.id === undefined,
      ),
      ...(adding ? [adding] : []),
    ]);
  }, [look]);

  /** Shows one thread. With two side by side it takes the place of the one the person is at, or is gone to when
   *  it's on show already. */
  const show = useCallback(
    (key: number, adding?: Thread) => {
      const { on, pair } = viewNow.current;
      const next = pair && !pair.includes(key) ? (pair.map((k) => (k === on ? key : k)) as [number, number]) : pair;
      place({ on: key, pair: next }, adding && { key, thread: adding });
    },
    [place],
  );

  /** Shows a thread beside the one on show, on the side named. With two there already it takes that side's place,
   *  and one that's on show changes sides. */
  const showBeside = useCallback(
    (key: number, at: SideAt, adding?: Thread) => {
      const { on, pair } = viewNow.current;
      const held = adding && { key, thread: adding };
      if (on === null || (!pair && on === key)) return place({ on: key, pair: null }, held);
      const other = !pair ? on : pair.find((k, i) => (pair.includes(key) ? k !== key : i !== (at === "left" ? 0 : 1)))!;
      place({ on: key, pair: at === "left" ? [key, other] : [other, key] }, held);
    },
    [place],
  );

  /** Goes to one of the two on show. */
  const goTo = useCallback(
    (key: number) => {
      const { on, pair } = viewNow.current;
      if (on !== key && pair?.includes(key)) look({ on: key, pair });
    },
    [look],
  );

  /** Takes one of the two off the page, and the other has all of it. */
  const closeSide = useCallback(
    (key: number) => {
      const other = viewNow.current.pair?.find((k) => k !== key);
      if (other !== undefined) place({ on: other, pair: null });
    },
    [place],
  );

  /** Starts a thread and shows it. With `planFirst`, it pauses once the plan is written. In the `background`, as a
   *  scheduled task starts, it's shown only when no other thread is. */
  const start = useCallback(
    (
      task: string,
      repo: string,
      stack: Stack,
      cap: number,
      planFirst = false,
      attachments: string[] = [],
      background = false,
      from?: string,
      context?: string,
      how: StartHow = {},
    ) => {
      const key = ++keys.current;
      const thread: Thread = {
        task,
        repo,
        stack,
        cap,
        turns: [],
        ...(attachments.length && { attachments }),
        ...(from && { from }),
        ...(context && { context }),
      };
      if (background) {
        setHeld((all) => [...all, { key, thread }]);
        if (viewNow.current.on === null) look({ on: key, pair: null });
      } else show(key, thread);
      return run(
        key,
        thread,
        {
          ask: task,
          kind: how.answer ? "question" : "task",
          events: [],
          ...(attachments.length && { attached: attachments.map(fileName) }),
        },
        undefined,
        planFirst && !how.quick && !how.answer && !how.lead,
        how,
      );
    },
    [run, show],
  );

  const shown = held.find((h) => h.key === shownKey);
  const thread = shown?.thread ?? null;

  /** The live run of a held thread, by its key, if it has one. */
  const liveRunOf = useCallback((key: number | null) => {
    for (const [run, k] of runs.current) if (k === key) return run;
    return undefined;
  }, []);
  /** Carries a held thread on from its latest plan: changes to the work, building the plan, or a new plan. */
  const carryOnHeld = useCallback(
    (held: Held | undefined, ask: string, notes: string, kind: CarryOn, extra = 0, once?: Stack) => {
      if (!held || held.thread.id === undefined) return;
      const { key, thread } = held;
      const results = thread.turns.map((t) => foldRun(t.events).result);
      const plan = results.map((r) => r?.plan).findLast(Boolean) ?? "";
      // What failed before the first build, from the moment it was known, so a run stopped mid-build keeps it.
      const baselines = thread.turns.flatMap((t) => t.events.filter((e) => e.type === "baseline"));
      const failingBefore = [
        ...new Set([...baselines.flatMap((b) => b.failingBefore), ...results.flatMap((r) => r?.failingBefore ?? [])]),
      ];
      const failingTestsBefore = [
        ...new Set([
          ...baselines.flatMap((b) => b.failingTestsBefore),
          ...results.flatMap((r) => r?.failingTestsBefore ?? []),
        ]),
      ];
      // Only a run that reads the person's words needs what they may point back to.
      const earlier = ["changes", "question", "replan"].includes(kind) ? earlierIn(thread.turns) : undefined;
      // Work after a commit carries on on the same branch, and waits to be committed again.
      const after = CHANGING.includes(kind) ? { committed: undefined } : {};
      // A question costs a sliver, so what it's allowed on top is for its own run and the thread's limit stays.
      const asks = kind === "question";
      run(
        key,
        { ...thread, ...after, cap: asks ? thread.cap : thread.cap + extra },
        { ask, kind, events: [], ...("committed" in after && thread.committed && { committedBefore: thread.committed }) },
        {
          thread: thread.id!,
          notes: notes === RESUME || notes === KEEP_GOING ? pickUpNotes(notes, thread.turns) : notes,
          plan,
          branch: thread.branch ?? "",
          ...(kind !== "changes" && { kind }),
          ...(earlier && { earlier }),
          ...(failingBefore.length && { failingBefore }),
          ...(failingTestsBefore.length && { failingTestsBefore }),
          ...(baselines.length && { checkedBefore: true }),
        },
        kind === "replan",
        { ...(once && { once }), ...(asks && { extra }) },
      );
    },
    [run],
  );
  /** The same moves for any thread the app holds, by ledger id, from outside it, as Agents does. */
  const byId = useCallback((id: number) => held.find((h) => h.thread.id === id), [held]);
  const elsewhere = useMemo(
    () => ({
      holds: (id: number) => !!byId(id),
      stop: async (id: number, why?: string) => {
        const h = byId(id);
        const live = h && liveRunOf(h.key);
        if (!h || live === undefined) return;
        updateLast(h.key, (turn) => ({ ...turn, stoppedByYou: true, ...(why && { stoppedWhy: why }) }));
        await bridge.stopRun(live);
      },
      answer: async (id: number, allow: boolean, permission?: Permission) => {
        const live = liveRunOf(byId(id)?.key ?? null);
        if (live !== undefined) await bridge.answerAsk(live, allow, permission);
      },
      build: (id: number) => carryOnHeld(byId(id), "Build it", "", "build"),
      keepGoing: (id: number, extra: number) => carryOnHeld(byId(id), GO_ON, KEEP_GOING, "changes", extra),
    }),
    [bridge, byId, liveRunOf, updateLast, carryOnHeld],
  );

  /** What the person can do with one held thread. Two can be on show side by side, and each side acts on its own. */
  const actionsOn = (shown: Held | undefined) => {
    const thread = shown?.thread ?? null;
    const shownKey = shown?.key ?? null;
    /** This thread's live run, if it has one. */
    const liveRun = () => liveRunOf(shownKey);

    /** Carries this thread on. */
    const carryOn = (ask: string, notes: string, kind: CarryOn, extra = 0, once?: Stack) =>
      carryOnHeld(shown, ask, notes, kind, extra, once);

    /** Asks for changes to the work. `extra` raises the thread's limit first, for a thread that has spent it. `once`
     *  is a stack for this run alone. */
    const requestChanges = (notes: string, extra = 0, once?: Stack) => carryOn(notes, notes, "changes", extra, once);

    /** Runs the checks and Review on the work again, as the person asked in `ask`. */
    const reviewAgain = (ask: string, extra = 0, once?: Stack) => carryOn(ask, ask, "review", extra, once);

    /** Runs the checks on the work as it is, calling no model. */
    const runChecks = (ask: string) => carryOn(ask, "", "checks");

    /** Makes the changes a pull request came back with: `ask` is what the thread shows, `notes` what Build reads. */
    const fixPull = (ask: string, notes: string, extra = 0) => carryOn(ask, notes, "changes", extra);

    /** Raises the thread's limit by `extra` dollars and picks the work up where it stopped. */
    const keepGoing = (extra: number) => carryOn(GO_ON, KEEP_GOING, "changes", extra);

    /** Works through what the last review asked for, within what's left of the thread's limit, or with `extra` more
     *  when none is left. */
    const fix = (extra = 0) => carryOn(FIX_FOUND, fixNotes(thread?.turns ?? []), "changes", extra);

    /** Picks the work up where a run stopped or broke off, within what's left of the thread's limit, or with
     *  `extra` more when none is left. */
    const resume = (extra = 0) => carryOn(GO_ON, RESUME, "changes", extra);

    /** Picks the work up where it stopped on another stack, as when a free tier or plan ran out and the person moved
     *  its seats to another provider. The thread keeps the new stack. */
    const carryOnWith = (stack: Stack, name: string, extra = 0) => {
      if (!shown) return;
      carryOnHeld({ ...shown, thread: { ...shown.thread, stack } }, `${CARRY_ON_WITH}${name}`, RESUME, "changes", extra);
    };

    /** Builds the plan the person read and approved. */
    const build = () => carryOn("Build it", "", "build");

    /** Plans again from the person's notes on the plan, and pauses again. */
    const replan = (notes: string, extra = 0, once?: Stack) => carryOn(notes, notes, "replan", extra, once);

    /** Does one step again on another model: plans again, builds the plan again from the start, or reviews the
     *  work again, with `extra` more to spend. The thread's stack keeps the new model for that role. */
    const redo = (role: Redo, model: ModelId, extra = 0) => {
      if (!shown) return;
      const stack = { ...shown.thread.stack, [role]: { ...shown.thread.stack[role], model } };
      const again = { ...shown, thread: { ...shown.thread, stack } };
      const label = labelOf(model);
      if (role === "plan") carryOnHeld(again, `Plan it again with ${label}`, PLAN_AGAIN, "replan", extra);
      else if (role === "build") carryOnHeld(again, `Build it again with ${label}`, "", "rebuild", extra);
      else carryOnHeld(again, `Review it again with ${label}`, "", "review", extra);
    };

    /** Asks about the work. The answer changes nothing, so the thread stays where it was. */
    const question = (text: string, extra = 0, once?: Stack) => carryOn(text, text, "question", extra, once);

    /** Asks about the shown thread's work on the side. Scout reads the work and answers, changing nothing, even while
     *  a run works; the answer stays out of the conversation and the run never sees it. `extra` raises the thread's
     *  limit first, for a thread that has spent it. */
    const aside = async (text: string, extra = 0) => {
      if (!shown || shown.thread.id === undefined) return;
      const { key, thread } = shown;
      if (isRunning(thread.asides?.at(-1))) return;
      const at = thread.asides?.length ?? 0;
      // The latest plan, or while a run works, the one its Plan step has just written.
      const plan =
        thread.turns
          .map((t) => {
            const run = foldRun(t.events);
            return run.result?.plan || run.steps.findLast((s) => s.role === "plan" && !s.running)?.output;
          })
          .findLast(Boolean) ?? "";
      const earlier = earlierIn(thread.turns);
      update(key, (t) => ({ ...t, asides: [...(t.asides ?? []), { ask: text, events: [] }] }));
      starting.current++;
      try {
        const started = await bridge.startRun({
          repo: thread.repo,
          task: thread.task,
          stack: thread.stack,
          cap: Math.min(ASIDE_MOST, Math.max(0, thread.cap - threadCost(thread)) + extra),
          changes: {
            thread: thread.id!,
            notes: text,
            plan,
            branch: thread.branch ?? "",
            kind: "aside",
            ...(earlier && { earlier }),
          },
          ask: text,
          ...(thread.attachments?.length && { attachments: thread.attachments }),
        });
        const caught = early.current.get(started.run);
        early.current.delete(started.run);
        if (!caught?.exit) asideRuns.current.set(started.run, { key, at });
        if (caught) updateAside(key, at, (a) => ({ ...a, events: [...a.events, ...caught.events], exit: caught.exit }));
      } catch (error) {
        updateAside(key, at, (a) => ({ ...a, error: String(error) }));
      } finally {
        if (--starting.current === 0) early.current.clear();
      }
    };

    /** Hands what the person wrote to the step that's working in the shown thread's run. */
    const steer = async (text: string) => {
      const live = liveRun();
      if (shownKey === null || live === undefined) return;
      updateLast(shownKey, (turn) => ({ ...turn, steers: [...(turn.steers ?? []), text] }));
      await bridge.steerRun(live, text);
    };

    /** Keeps a message for the shown thread to send once its run ends: last in line, or back at its place. */
    const queue = (text: string, at?: number) => {
      if (shownKey === null) return;
      update(shownKey, ({ queued = [], ...t }) => {
        const place = at ?? queued.length;
        return { ...t, queued: [...queued.slice(0, place), text, ...queued.slice(place)] };
      });
    };

    /** Takes the shown thread's queued messages out of line: one by its place, or all of them. */
    const unqueue = (index?: number) => {
      if (shownKey === null) return;
      update(shownKey, (t) => ({
        ...t,
        queued: index === undefined ? [] : (t.queued ?? []).filter((_, i) => i !== index),
      }));
    };

    const stop = async () => {
      const live = liveRun();
      if (shownKey === null || live === undefined) return;
      updateLast(shownKey, (turn) => ({ ...turn, stoppedByYou: true }));
      await bridge.stopRun(live);
    };

    /** The person's answer to the shown thread's question about a command, with how much the rest of the run may do
     *  without asking. */
    const answer = async (allow: boolean, permission?: Permission) => {
      const live = liveRun();
      if (live !== undefined) await bridge.answerAsk(live, allow, permission);
    };

    /** Rewinds the thread to the start of its turn `index`: the copy's files go back to then, and that turn
     *  and the later ones leave the conversation, their cost kept against the limit. */
    const rewind = async (index: number) => {
      if (!shown || shown.thread.id === undefined) return;
      const { key, thread } = shown;
      const entry = thread.turns[index]?.entry;
      if (entry === undefined) throw new Error("That turn can't be rewound to.");
      await bridge.rewindThread(thread.id!, entry);
      update(key, (t) => ({
        ...t,
        turns: t.turns.slice(0, index),
        rewoundSpent: t.turns.slice(index).reduce((sum, turn) => sum + foldRun(turn.events).cost, t.rewoundSpent ?? 0),
      }));
    };

    /** Accepts all of the thread's work as one commit on its branch. */
    const commit = async (withCost = false) => {
      if (!shown?.thread.branch || shown.thread.id === undefined) return;
      const { key, thread } = shown;
      const sha = await bridge.commitThread(thread.repo, thread.branch!, commitMessage(thread, withCost), thread.id!);
      update(key, (t) => ({ ...t, committed: sha }));
    };

    /** Takes the thread's last commit back, with its work waiting to be accepted again. */
    const uncommit = async () => {
      if (shown?.thread.id === undefined) return;
      const { key, thread } = shown;
      await bridge.uncommitThread(thread.id!);
      update(key, ({ committed: _, ...t }) => t);
    };
    return { requestChanges, reviewAgain, runChecks, fixPull, keepGoing, fix, resume, carryOnWith, build, replan, redo, question, aside, steer, queue, unqueue, stop, answer, rewind, commit, uncommit };
  };

  /** Shows a thread the app still holds, by its ledger id. False when it isn't held. */
  const showId = useCallback(
    (id: number) => {
      const found = held.find((h) => h.thread.id === id);
      if (found) show(found.key);
      return !!found;
    },
    [held, show],
  );

  /** Shows a past thread, read back from the ledger, so the person can read it or carry it on. */
  const open = useCallback(
    (past: Thread) => {
      if (past.id !== undefined && showId(past.id)) return;
      show(++keys.current, past);
    },
    [show, showId],
  );

  /** Shows a past thread beside the one on show. */
  const openBeside = useCallback(
    (past: Thread, at: SideAt) => {
      const found = held.find((h) => h.thread.id === past.id);
      if (found) showBeside(found.key, at);
      else showBeside(++keys.current, at, past);
    },
    [held, showBeside],
  );

  /** Holds a past thread without showing it, for something done to it from elsewhere, as from the person's phone. */
  const bring = useCallback(
    (past: Thread): Held => {
      const found = held.find((h) => h.thread.id === past.id);
      if (found) return found;
      const adding = { key: ++keys.current, thread: past };
      setHeld((all) => [...all, adding]);
      return adding;
    },
    [held],
  );

  /** Changes a thread the app holds, by its ledger id, as when it's renamed or its work is thrown away. */
  const patch = useCallback(
    (id: number, change: Partial<Thread>) =>
      setHeld((all) => all.map((h) => (h.thread.id === id ? { ...h, thread: { ...h.thread, ...change } } : h))),
    [],
  );

  /** Shows no thread, as when the one on show is put away. */
  const close = useCallback(() => look({ on: null, pair: null }), [look]);

  /** The two side by side, left first, or null when one thread has the page. */
  const pair = useMemo(() => {
    const both = view.pair?.flatMap((key) => held.find((h) => h.key === key) ?? []);
    return both?.length === 2 ? both : null;
  }, [view.pair, held]);

  const threads = useMemo(() => held.map((h) => h.thread), [held]);

  return {
    thread,
    /** The key the thread on show is held under, which stays the same when a new thread gets its ledger id. */
    shownKey,
    shown,
    pair,
    threads,
    start,
    ...actionsOn(shown),
    actionsOn,
    open,
    openBeside,
    bring,
    goTo,
    closeSide,
    showId,
    patch,
    close,
    elsewhere,
  };
}

/** The last part of a path, on any system. */
export function fileName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}
