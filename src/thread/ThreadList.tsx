import { Name, endings } from "../shell/Name";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { LedgerThread } from "../bridge";
import { folderName } from "../home/HomeView";
import { describeRepeat, describeWhen, nextDue, type Queued, type Schedule } from "../schedule/schedule";
import { focusLost } from "../shell/focus";
import { Menu, SEPARATOR, under, type MenuEntry } from "../shell/Menu";
import { threadTitle } from "./title";
import { locale } from "../shell/locale";
import { StateMark } from "../shell/Tabs";
import { useReorder } from "../look/motion";

const STATUS: Record<Exclude<LedgerThread["runs"][number]["status"], "answered" | null>, string> = {
  ready: "Ready to accept",
  "needs-work": "Needs work",
  planned: "Plan ready",
  stopped: "Stopped",
  failed: "Failed",
  interrupted: "Cut off",
};

/** Where a thread got to: committed, or how its latest run ended. A question leaves the work as it was. */
export function threadStatus(record: LedgerThread): string {
  if (record.discardedAt) return "Discarded";
  if (committedNow(record)) return "Committed";
  // A question asked on the side leaves the thread where its work stands.
  const thread = { ...record, runs: record.runs.filter((run) => run.kind !== "aside") };
  if (thread.runs.at(-1)?.status === null) return "Running";
  // A thread that has only been asked questions so far stands where its last answer left it.
  const asked = thread.runs.at(-1)?.status;
  if (asked && thread.runs.every((run) => run.kind === "question" || run.kind === "checks")) return asked === "answered" ? "Answered" : STATUS[asked];
  // A message sent as a change or a task can turn out to be a question, which Shoji answers and leaves the work
  // as it was. When nothing but answers came back, the thread stands at the last one.
  const work = thread.runs.filter((run) => run.kind !== "question" && run.kind !== "checks");
  const last = (work.findLast((run) => run.status !== "answered") ?? work.at(-1))?.status;
  if (last === "ready" && record.handEdited) return "Changed since review";
  return last === "answered" ? "Answered" : last ? STATUS[last] : "Running";
}

/** The run a thread's work stands at: its latest that wasn't only a question or a check. */
export const workRun = (thread: LedgerThread) =>
  thread.runs.findLast((run) => !["aside", "question", "checks"].includes(run.kind) && run.status !== "answered");

/** Runs that change the work. */
const CHANGING = new Set(["changes", "build", "rebuild"]);

/** The thread's commit still holds all its work: no run has changed the work on its branch since. One that only
 *  answered changed nothing. */
export function committedNow(thread: LedgerThread): boolean {
  if (!thread.committed) return false;
  const at = thread.committedAt ?? 0;
  return !thread.runs.some((run) => CHANGING.has(run.kind) && run.status !== "answered" && run.startedAt > at);
}

/** When something happened, briefly, in the person's locale: the time today, the weekday this week, else the date. */
export function when(at: number, now: Date): string {
  const day = new Date(at);
  if (day.toDateString() === now.toDateString())
    return day.toLocaleTimeString(locale(), { timeStyle: "short" });
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (at < now.getTime() && at >= midnight - 6 * 86_400_000) return day.toLocaleDateString(locale(), { weekday: "short" });
  return day.toLocaleDateString(locale(), { day: "numeric", month: "short" });
}

/** The day a thread started, in the words people search by: "yesterday", "Wednesday", "last week", "December". */
export function dayWords(at: number, now: Date): string {
  const day = new Date(at);
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const ago = Math.ceil((midnight - at) / 86_400_000);
  const monday = midnight - ((now.getDay() + 6) % 7) * 86_400_000;
  return [
    ago <= 0 ? "today" : ago === 1 ? "yesterday" : "",
    at < monday && at >= monday - 7 * 86_400_000 ? "last week" : "",
    ago < 7 ? day.toLocaleDateString(locale(), { weekday: "long" }) : "",
    day.toLocaleDateString(locale(), { day: "numeric", month: "long" }),
  ].join(" ");
}

/** Where a thread stands: what's working, what's waiting for the person, and the rest. */
export type ThreadGroup = "Running" | "Needs you" | "Earlier";
/** The list's groups: pinned threads first, whatever their state, then what waits on the person, what's
 *  working, and the rest. */
const GROUPS = ["Pinned", "Needs you", "Running", "Earlier"] as const;
/** What each group is called in the list. */
const LABEL: Record<(typeof GROUPS)[number], string> = {
  Pinned: "Pinned",
  "Needs you": "Needs you",
  Running: "Working",
  Earlier: "Settled",
};

export function groupOf(status: string): ThreadGroup {
  if (status === "Running") return "Running";
  // A run cut off by Shoji closing waits to be picked up.
  if (["Ready to accept", "Changed since review", "Plan ready", "Needs work", "Cut off"].includes(status)) return "Needs you";
  return "Earlier";
}

/**
 * Where a thread stands now, and so its group. With `running`, the ledger ids of threads with a run going, a run
 * the ledger never saw end, as when Shoji closed during it, counts as stopped. With `asking`, the ids of running
 * threads that wait on the person, those go under Needs you: nothing is being spent until they answer.
 */
export function threadState(
  thread: LedgerThread,
  running?: Set<number>,
  asking?: Set<number>,
): { status: string; group: ThreadGroup } {
  let status = threadStatus(thread);
  if (running && status === "Running" && !running.has(thread.id)) status = "Stopped";
  if (running?.has(thread.id)) status = "Running";
  return { status, group: asking?.has(thread.id) ? "Needs you" : groupOf(status) };
}

/** A group's threads, with those waiting on the person first. */
function waitingFirst<T>(rows: T[], id: (row: T) => number, asking?: Set<number>): T[] {
  if (!asking?.size) return rows;
  return [...rows.filter((r) => asking.has(id(r))), ...rows.filter((r) => !asking.has(id(r)))];
}

/** The threads the list shows, in its order: pinned first, then by group, leaving out archived ones. */
export function listOrder(threads: LedgerThread[], running?: Set<number>, asking?: Set<number>): LedgerThread[] {
  const shown = threads.filter((t) => !t.archivedAt).map((t) => ({ t, group: threadState(t, running, asking).group }));
  return GROUPS.flatMap((g) =>
    waitingFirst(
      shown.filter((x) => (g === "Pinned" ? !!x.t.pinned : !x.t.pinned && x.group === g)).map((x) => x.t),
      (t) => t.id,
      asking,
    ),
  );
}

interface ThreadListProps {
  threads: LedgerThread[];
  /** The tier each raced thread ran on, by ledger id, since a race's entrants share a task. */
  raced?: Map<number, string>;
  /** The ledger ids of threads with a run going now. A run the ledger never saw end, as when Shoji closed during
   *  it, isn't running any more. */
  running?: Set<number>;
  /** The ledger ids of running threads that wait for the person to answer. */
  asking?: Set<number>;
  /** What the threads open in this window have cost so far, by ledger id (see costSoFar in useThread). */
  spent?: Map<number, number>;
  /** The ledger id of the thread on show. */
  current?: number;
  /** The ledger ids of threads that moved on since the person last looked at them. */
  unread?: Set<number>;
  /** No longer shown in the list: a thread's cost is in the thread and in Receipts. */
  showCosts?: boolean;
  /** `pressed` when the pointer opened it, so what the person types next belongs to the thread. From the keyboard
   *  the focus stays in the list, to step on from. */
  onOpen: (thread: LedgerThread, pressed?: boolean) => void;
  /** No longer drawn: a new thread starts from the sidebar. Kept so callers needn't change. */
  onNew?: () => void;
  /** Tasks Shoji starts by itself, which their own runs list below once they've run. */
  schedules?: Schedule[];
  /** Tasks waiting their turn, first in line first. */
  queue?: Queued[];
  onUnqueue?: (id: string) => void;
  onPause?: (id: string) => void;
  onRemove?: (id: string) => void;
  /** The actions on a thread's ⋯ menu and right-click. */
  menuFor?: (thread: LedgerThread) => MenuEntry[];
  /** The ledger id of the thread whose name is being edited in the list. */
  renaming?: number | null;
  onStartRename?: (thread: LedgerThread) => void;
  /** The new name, or null when the person let it be. */
  onRenamed?: (thread: LedgerThread, title: string | null) => void;
  /** The project whose threads alone are listed, or null for every project. */
  project?: string | null;
  onProject?: (repo: string | null) => void;
  /** A project's state in a few words, beside it in the filter's menu. */
  projectSays?: (repo: string) => string | undefined;
  /** The groups the person folded away, by name. */
  folded?: string[];
  onFold?: (group: string) => void;
  /** Where to keep how far down the list was, for when the sidebar comes back. */
  scroll?: { current: { top: number; shown?: string } };
}

/** A thread's name, edited in place: Enter keeps it, Escape or leaving lets it be. */
export function RenameField({ value, onDone }: { value: string; onDone: (title: string | null) => void }) {
  const [text, setText] = useState(value);
  return (
    <input
      className="rename"
      aria-label="Thread name"
      autoFocus
      value={text}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => onDone(text.trim() && text.trim() !== value ? text.trim() : null)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") {
          e.preventDefault();
          (e.target as HTMLInputElement).blur();
        } else if (e.key === "Escape") {
          e.preventDefault();
          setText(value);
          onDone(null);
        }
      }}
    />
  );
}

/** Every thread the person has started, newest first, to read again or carry on. */
export function ThreadList({
  threads,
  raced,
  running,
  asking,
  current,
  unread,
  onOpen,
  schedules = [],
  queue = [],
  onUnqueue,
  onPause,
  onRemove,
  menuFor,
  renaming = null,
  onStartRename,
  onRenamed,
  project = null,
  onProject,
  projectSays,
  folded = [],
  onFold,
  scroll,
}: ThreadListProps) {
  const now = new Date();
  // Names that start alike show how they end.
  const ends = useMemo(() => endings(threads.map(threadTitle), 24), [threads]);
  // The list is where the person left it, and moves only to bring the thread on show into view.
  const groups = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (groups.current && scroll) groups.current.scrollTop = scroll.current.top;
  }, [scroll]);
  // It follows that thread from group to group as it works, and when the window's height changes.
  const shownIn = threads.find((t) => t.id === current);
  const groupNow = shownIn && `${asking?.has(shownIn.id)} ${threadState(shownIn, running, asking).group}`;
  const shownNowAt = `${current} ${groupNow}`;
  useLayoutEffect(() => {
    const show = () => groups.current?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: "nearest" });
    // A list that comes back with the same thread on show is left where the person had it.
    if (scroll?.current.shown !== shownNowAt) show();
    if (scroll) scroll.current.shown = shownNowAt;
    if (typeof ResizeObserver === "undefined" || !groups.current) return;
    let height = groups.current.clientHeight;
    const sizes = new ResizeObserver(([at]) => {
      if (at.target.clientHeight !== height) show();
      height = at.target.clientHeight;
    });
    sizes.observe(groups.current);
    return () => sizes.disconnect();
  }, [shownNowAt, scroll]);
  // A thread renamed in the list has the focus back on its row.
  const named = useRef<number | null>(null);
  useEffect(() => {
    if (renaming !== null) named.current = renaming;
    else if (named.current !== null) {
      if (focusLost()) groups.current?.querySelector<HTMLElement>(`[data-row="${named.current}"]`)?.focus();
      named.current = null;
    }
  }, [renaming]);
  const repos = [...new Set([...threads, ...schedules].map((t) => t.repo))];
  // A project that has no threads left lists every project again.
  const only = project && repos.includes(project) ? project : null;
  const projects = only ? 1 : repos.length;
  if (only) {
    threads = threads.filter((t) => t.repo === only);
    schedules = schedules.filter((s) => s.repo === only);
    queue = queue.filter((q) => q.repo === only);
  }
  const [picking, setPicking] = useState<{ x: number; y: number } | null>(null);
  // A row that goes to another group is seen going there.
  useReorder(groups, listOrder(threads, running, asking).map((t) => t.id).join());
  const listed = threads.map((thread) => ({ thread, ...threadState(thread, running, asking) }));
  const shownNow = listed.filter((t) => !t.thread.archivedAt);
  const archived = listed.filter((t) => t.thread.archivedAt);
  const [showArchived, setShowArchived] = useState(false);
  const [menu, setMenu] = useState<{ id: number; at: { x: number; y: number } } | null>(null);
  const menuThread = menu && threads.find((t) => t.id === menu.id);

  // The rows are one stop for Tab: the thread on show, or the first. The arrow keys move along them.
  const inOrder = [
    ...GROUPS.filter((g) => !folded.includes(g)).flatMap((g) =>
      waitingFirst(
        shownNow.filter((t) => (g === "Pinned" ? !!t.thread.pinned : !t.thread.pinned && t.group === g)),
        (t) => t.thread.id,
        asking,
      ),
    ),
  ];
  const stop = threads.some((t) => t.id === current) ? current : inOrder[0]?.thread.id;

  const row = ({ thread: t, status, group }: (typeof listed)[number]) => {
    const title = threadTitle(t);
    // What the row is cut short of, and when it was last at work.
    const last = Math.max(t.startedAt, t.committedAt ?? 0, ...t.runs.map((run) => run.startedAt));
    return (
      <li
        key={t.id}
        data-menu={menu?.id === t.id || undefined}
        data-unread={unread?.has(t.id) || undefined}
        onContextMenu={(e) => {
          if (!menuFor || renaming === t.id) return;
          e.preventDefault();
          setMenu({ id: t.id, at: { x: e.clientX, y: e.clientY } });
        }}
      >
        {renaming === t.id ? (
          <div className="renaming">
            <RenameField value={title} onDone={(name) => onRenamed?.(t, name)} />
          </div>
        ) : (
          <button
            type="button"
            title={`${title}\n${folderName(t.repo)}, ${new Date(last).toLocaleString(locale(), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`}
            data-row={t.id}
            tabIndex={t.id === stop ? 0 : -1}
            aria-current={t.id === current || undefined}
            onClick={(e) => t.id !== current && onOpen(t, e.detail > 0)}
            onKeyDown={(e) => {
              if (e.key === "F2" && onStartRename) {
                e.preventDefault();
                onStartRename(t);
              } else if (e.key === "ArrowRight") {
                // The ⋯ isn't a stop of its own, so every row isn't two.
                const more = e.currentTarget.nextElementSibling;
                if (!(more instanceof HTMLElement)) return;
                e.preventDefault();
                more.focus();
              }
            }}
          >
            <b>
              <Name text={title} end={ends.get(title)} />
            </b>
            {/* Above the name: where it is, and how it stands or when it started. Under it: its branch. */}
            <span className="meta where">
              {projects > 1 && <span>{folderName(t.repo)}</span>}
              {raced?.has(t.id) && <span>{raced.get(t.id)}</span>}
            </span>
            <span className="meta state">
              {/* The same mark and words as its tab, the title bar, Agents and Receipts. */}
              <StateMark status={status} waiting={asking?.has(t.id)} />
              {asking?.has(t.id) ? (
                <span className="waits">Waiting for you</span>
              ) : (
                <span className={group === "Needs you" ? "waits" : status === "Failed" ? "bad" : undefined}>
                  {status}
                </span>
              )}
            </span>
            <span className="meta br">
              {t.branch && !t.discardedAt && (
                <>
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M5 2.5v11M5 10.5c0-3 6-2 6-5.5M11 5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z" />
                  </svg>
                  <span>{t.branch}</span>
                </>
              )}
              <time dateTime={new Date(last).toISOString()}>{when(last, now)}</time>
            </span>
            {unread?.has(t.id) && <i className="unread" role="img" aria-label="Unread" />}
          </button>
        )}
        {menuFor && renaming !== t.id && (
          <button
            type="button"
            className="more"
            tabIndex={-1}
            onKeyDown={(e) => {
              if (e.key === "F2" && onStartRename) {
                e.preventDefault();
                onStartRename(t);
              }
              if (e.key !== "ArrowLeft") return;
              e.preventDefault();
              (e.currentTarget.previousElementSibling as HTMLElement | null)?.focus();
            }}
            aria-label={`More for "${title}"`}
            aria-haspopup="menu"
            aria-expanded={menu?.id === t.id}
            onClick={(e) => setMenu(menu?.id === t.id ? null : { id: t.id, at: under(e.currentTarget) })}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="3.5" cy="8" r="1.1" />
              <circle cx="8" cy="8" r="1.1" />
              <circle cx="12.5" cy="8" r="1.1" />
            </svg>
          </button>
        )}
      </li>
    );
  };
  return (
    <nav
      className="tlist"
      aria-label="Threads"
      onKeyDown={(e) => {
        // ↑ and ↓ move between the rows, past the folded groups, and Home and End to the first and last.
        const move = { ArrowDown: 1, ArrowUp: -1, Home: -Infinity, End: Infinity }[e.key];
        const target = e.target as HTMLElement;
        if (!move || !target.matches(".groups li > button:not(.more)")) return;
        const rows = [...e.currentTarget.querySelectorAll<HTMLButtonElement>(".groups li > button:not(.more)")];
        const next = rows[Math.min(Math.max(rows.indexOf(target as HTMLButtonElement) + move, 0), rows.length - 1)];
        if (!next || next === target) return;
        e.preventDefault();
        next.focus();
      }}
    >
      <div className="mh">
        <h2 className="title">Threads</h2>
        {repos.length > 1 && onProject && (
          <button
            type="button"
            className="filter"
            aria-label="Show threads of"
            aria-haspopup="menu"
            aria-expanded={!!picking}
            title="Show one project's threads, or every project's"
            onClick={(e) => setPicking(picking ? null : under(e.currentTarget))}
          >
            {only ? folderName(only) : "All projects"}
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M4.5 6.5 8 10l3.5-3.5" />
            </svg>
          </button>
        )}
      </div>
      {queue.length > 0 && (
        <section className="sched queue" aria-labelledby="queue-h">
          <h3 id="queue-h" className="k">
            Next in line
          </h3>
          <ol>
            {queue.map((q) => {
              const name = q.task.split("\n")[0];
              return (
                <li key={q.id}>
                  <div>
                    <b title={q.task}>{name}</b>
                    <span className="meta">
                      {projects > 1 && <span>{folderName(q.repo)}</span>}
                      <span>{q.held ?? "Starts when nothing else runs"}</span>
                    </span>
                  </div>
                  <button
                    type="button"
                    className="x"
                    aria-label={`Take "${name}" out of line`}
                    title="Take it out of line"
                    onClick={() => onUnqueue?.(q.id)}
                  >
                    ×
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      )}
      {schedules.length > 0 && (
        <section className="sched" aria-labelledby="sched-h">
          <h3 id="sched-h" className="k">
            Scheduled
          </h3>
          <ul>
            {schedules.map((s) => {
              const name = s.task.split("\n")[0];
              return (
                <li key={s.id}>
                  <div>
                    <b title={s.task}>{name}</b>
                    <span className="meta">
                      {projects > 1 && <span>{folderName(s.repo)}</span>}
                      <span>{describeRepeat(s)}</span>
                      <span>{s.paused ? "Paused" : `next ${describeWhen(nextDue(s, now), now)}`}</span>
                    </span>
                    {s.skipped && <span className="meta">Skipped last time: {s.skipped}</span>}
                  </div>
                  <button
                    type="button"
                    className="sw"
                    role="switch"
                    aria-checked={!s.paused}
                    aria-label={`Run "${name}" on schedule`}
                    onClick={() => onPause?.(s.id)}
                  />
                  <button
                    type="button"
                    className="x"
                    aria-label={`Remove "${name}"`}
                    title="Remove"
                    onClick={() => onRemove?.(s.id)}
                  >
                    ×
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <div
        className="groups"
        ref={groups}
        onScroll={(e) => {
          if (scroll) scroll.current.top = e.currentTarget.scrollTop;
        }}
      >
        {GROUPS.map((group) => {
          const shown = waitingFirst(
            shownNow.filter((t) => (group === "Pinned" ? !!t.thread.pinned : !t.thread.pinned && t.group === group)),
            (t) => t.thread.id,
            asking,
          );
          if (!shown.length) return null;
          const open = !folded.includes(group);
          // The thread on show has its row even in a folded group, so the list always says where the person is.
          const here = open ? shown : shown.filter((t) => t.thread.id === current);
          return (
            <section key={group} aria-label={LABEL[group]} data-settled={group === "Earlier" || undefined} data-running={group === "Running" || undefined}>
              {/* Glides with its rows, so none crosses it on the way to another group. */}
              <h2 className="k" data-row={group}>
                <button type="button" className="fold" aria-expanded={open} onClick={() => onFold?.(group)}>
                  {LABEL[group]}
                  {!open && <span>{shown.length}</span>}
                </button>
              </h2>
              {here.length > 0 && <ul>{here.map(row)}</ul>}
            </section>
          );
        })}
        {archived.length > 0 && (
          <section className="archived" aria-label="Archived">
            <button
              type="button"
              className="k fold"
              aria-expanded={showArchived}
              onClick={() => setShowArchived(!showArchived)}
            >
              Archived <span>{archived.length}</span>
            </button>
            {(showArchived || archived.some((t) => t.thread.id === current)) && (
              <ul>{(showArchived ? archived : archived.filter((t) => t.thread.id === current)).map(row)}</ul>
            )}
          </section>
        )}
      </div>
      {picking && onProject && (
        <Menu
          at={picking}
          label="Show threads of"
          items={[
            { label: "All projects", checked: !only, oneOf: true, run: () => onProject(null) },
            SEPARATOR,
            ...repos.map((repo) => {
              const note = projectSays?.(repo);
              return {
                label: folderName(repo),
                checked: repo === only,
                oneOf: true,
                ...(note && { note }),
                run: () => onProject(repo),
              };
            }),
          ]}
          onClose={() => setPicking(null)}
        />
      )}
      {menu && menuThread && menuFor && (
        <Menu
          at={menu.at}
          label={`Actions for "${threadTitle(menuThread)}"`}
          items={menuFor(menuThread)}
          onClose={() => setMenu(null)}
        />
      )}
    </nav>
  );
}
