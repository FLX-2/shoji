import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Name, endings } from "./Name";
import { Menu, below, type MenuAt } from "./Menu";
import { groupOf } from "../thread/ThreadList";

/** An open thread, as its tab shows it. */
export interface TabItem {
  id: number;
  title: string;
  /** How it stands, in the thread list's words, such as Running or Ready to accept. */
  status: string;
  /** It runs, and waits for the person to answer. */
  waiting: boolean;
}

interface TabsProps {
  /** The threads open as tabs, in the order they were opened. */
  open: TabItem[];
  /** The ledger id of the thread on show, or null when Home or another place is. */
  current: number | null;
  /** The thread beside it, when two are side by side. */
  beside?: number | null;
  home: boolean;
  onHome: () => void;
  onOpen: (id: number) => void;
  onClose: (id: number) => void;
  onNew: () => void;
  /** A tab is being dragged, to this place in the window; null once it's let go or given up. `drop` says it was let
   *  go there. Missing where a tab can't be dragged out. */
  onDrag?: (drag: TabDrag | null, drop?: TabDrag) => void;
}

export interface TabDrag {
  id: number;
  title: string;
  x: number;
  y: number;
}

/** How far the pointer goes with a tab before it counts as dragging it. */
const DRAGS = 8;

/** What a tab's thread is, in words: where it stands, or that it waits. */
const says = ({ status, waiting }: TabItem) => (waiting ? "Waiting for you" : status);

/** It waits for the person: to answer, to say the plan is right, to accept, to send it back, or to pick it up. */
const needsYou = ({ status, waiting }: TabItem) => waiting || groupOf(status) === "Needs you";

/** How a tab says where its thread stands. What waits for the person is bright: a full dot for an answer, a ring for
 *  a plan or a run cut off, a dash for work the review sent back, and a green tick for work ready to accept. The
 *  rest is quiet: a red dot while it runs, a grey tick once it's committed, a cross when it failed, and a small
 *  square when it was stopped. */
function Mark({ tab }: { tab: TabItem }) {
  return <StateMark status={tab.status} waiting={tab.waiting} label={says(tab)} />;
}

/** The mark alone, also beside the stage in the title bar. Without a label it stands by words that say the same. */
export function StateMark({ status, waiting, label }: { status: string; waiting?: boolean; label?: string }) {
  const named = label ? { role: "img", "aria-label": label } : { "aria-hidden": true };
  if (waiting) return <span className="tm full" {...named} />;
  if (status === "Plan ready" || status === "Cut off") return <span className="tm ring" {...named} />;
  if (status === "Needs work" || status === "Changed since review")
    return (
      <svg className="tm" viewBox="0 0 16 16" {...named}>
        <path d="M8 3v6M8 12.6v.1" />
      </svg>
    );
  if (status === "Running") return <span className="tm run" {...named} />;
  if (status === "Ready to accept" || status === "Committed")
    return (
      <svg className={status === "Committed" ? "tm done" : "tm good"} viewBox="0 0 16 16" {...named}>
        <path d="m3.5 8.5 3 3 6-7" />
      </svg>
    );
  if (status === "Failed")
    return (
      <svg className="tm bad" viewBox="0 0 16 16" {...named}>
        <path d="m4.5 4.5 7 7M11.5 4.5l-7 7" />
      </svg>
    );
  if (status === "Stopped") return <span className="tm halt" {...named} />;
  return null;
}

/** Marks the sides of the strip that hold more tabs, where the one cut off fades out. */
function edges(el: HTMLElement) {
  el.toggleAttribute("data-before", el.scrollLeft > 1);
  el.toggleAttribute("data-after", el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
}

/** The threads that wait for the person whose tab is out of the strip's sight, by id. The mark stands at a tab's
 *  start, so a tab counts as seen while its first part is. */
function outOfSight(el: HTMLElement) {
  return [...el.querySelectorAll<HTMLElement>("[data-needs]")]
    .filter((tab) => tab.offsetLeft < el.scrollLeft - 4 || tab.offsetLeft + 28 > el.scrollLeft + el.clientWidth)
    .map((tab) => tab.dataset.tab)
    .join();
}

/** Home, then each open thread as a tab, in the title bar. Home and + always show; the threads between them scroll
 *  when they don't fit, with a list of them all. Middle-click closes a tab, as in a browser. The tabs are one stop
 *  for Tab, and the arrow keys move along them. */
export function Tabs({ open, current, beside = null, home, onHome, onOpen, onClose, onNew, onDrag }: TabsProps) {
  const strip = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false);
  const [away, setAway] = useState("");
  const [listAt, setListAt] = useState<MenuAt | null>(null);

  // The tab on show is always whole in view, clear of the fade at a cut edge.
  const show = useCallback(() => {
    const el = strip.current;
    if (!el) return;
    setOver(el.scrollWidth > el.clientWidth + 1);
    edges(el);
    setAway(outOfSight(el));
    const on = el.querySelector<HTMLElement>("[data-on]");
    if (!on) return;
    const fade = 14;
    if (on.offsetLeft - fade < el.scrollLeft) el.scrollLeft = on.offsetLeft - fade;
    else if (on.offsetLeft + on.offsetWidth + fade > el.scrollLeft + el.clientWidth)
      el.scrollLeft = on.offsetLeft + on.offsetWidth + fade - el.clientWidth;
    setAway(outOfSight(el));
  }, []);
  const ends = endings(open.map((t) => t.title), 8);
  const menuEnds = endings(open.map((t) => t.title), 24);
  const some = open.length > 0;
  const names = open.map((t) => t.title).join("\n");
  const needs = open.filter(needsYou).map((t) => t.id).join();
  // Of the threads out of sight that wait for the person, the one with a question comes first.
  const hidden = open.filter((t) => needsYou(t) && away.split(",").includes(String(t.id)));
  const first = hidden.find((t) => t.waiting) ?? hidden[0];
  const marks = first ? [first, ...hidden.filter((t) => t !== first)].slice(0, 3) : [];
  // Once more when the frame is drawn: the thread on show puts its own controls beside the tabs a moment after
  // them, and the strip is narrower then.
  useLayoutEffect(() => {
    show();
    const drawn = requestAnimationFrame(show);
    return () => cancelAnimationFrame(drawn);
  }, [show, current, names, needs, over]);
  useEffect(() => {
    if (!some || typeof ResizeObserver === "undefined" || !strip.current) return;
    const sizes = new ResizeObserver(show);
    sizes.observe(strip.current);
    return () => sizes.disconnect();
  }, [show, some]);

  // Followed on the window: the pointer leaves the tab at once. The system's own drag isn't used, since the desktop
  // window keeps that for files.
  const dropped = useRef(false);
  const startDrag = (e: React.PointerEvent, { id, title }: TabItem) => {
    dropped.current = false;
    if (!onDrag || e.button !== 0) return;
    const from = { x: e.clientX, y: e.clientY };
    let last: TabDrag | null = null;
    const move = (e: PointerEvent) => {
      if (!last && Math.hypot(e.clientX - from.x, e.clientY - from.y) < DRAGS) return;
      last = { id, title, x: e.clientX, y: e.clientY };
      onDrag(last);
    };
    const end = (drop: boolean) => {
      for (const [name, on] of listens) window.removeEventListener(name, on as EventListener, true);
      if (!last) return;
      dropped.current = drop;
      onDrag(null, drop ? last : undefined);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !last) return;
      // Only the drag ends: Esc would stop the run.
      e.preventDefault();
      e.stopPropagation();
      end(false);
    };
    const listens = [["pointermove", move], ["pointerup", () => end(true)], ["pointercancel", () => end(false)], ["keydown", key]] as const;
    for (const [name, on] of listens) window.addEventListener(name, on as EventListener, true);
  };

  const picked = open.some((t) => t.id === current);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const all = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    const at = all.indexOf(e.target as HTMLButtonElement);
    if (at < 0 || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "ArrowRight") all[(at + 1) % all.length].focus();
    else if (e.key === "ArrowLeft") all[(at - 1 + all.length) % all.length].focus();
    else if (e.key === "Home") all[0].focus();
    else if (e.key === "End") all[all.length - 1].focus();
    else if (e.key === "Delete" && at > 0) onClose(open[at - 1].id);
    else return;
    e.preventDefault();
  };

  return (
    <div className="tabs" role="tablist" aria-label="Open threads" onKeyDown={onKeyDown}>
      <button
        type="button"
        role="tab"
        className="tab home"
        aria-label="Home"
        title="Home"
        aria-selected={home}
        tabIndex={picked ? -1 : 0}
        onClick={onHome}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />
        </svg>
      </button>
      {open.length > 0 && (
        <div
          className="strip"
          role="presentation"
          ref={strip}
          onScroll={(e) => {
            edges(e.currentTarget);
            setAway(outOfSight(e.currentTarget));
          }}
          onWheel={(e) => {
            if (!e.deltaX) e.currentTarget.scrollLeft += e.deltaY;
          }}
        >
          {open.map((tab) => {
            const { id, title } = tab;
            const on = id === current;
            return (
              <div key={id} className="tab" role="presentation" data-on={on || undefined} data-beside={id === beside || undefined} data-needs={needsYou(tab) || undefined} data-tab={id}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={on}
                  tabIndex={on ? 0 : -1}
                  title={`${title} · ${says(tab)}`}
                  onPointerDown={(e) => startDrag(e, tab)}
                  // Letting go over the tab itself after a drag isn't a press on it.
                  onClick={() => !on && !dropped.current && onOpen(id)}
                  onAuxClick={(e) => e.button === 1 && onClose(id)}
                >
                  <Mark tab={tab} />
                  <span className="tt">
                    <Name text={title} end={ends.get(title)} />
                  </span>
                </button>
                <button
                  type="button"
                  className="x"
                  tabIndex={-1}
                  aria-label={`Close "${title}"`}
                  title="Close (Ctrl+W). The thread stays in the list."
                  onClick={() => onClose(id)}
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="m4.5 4.5 7 7M11.5 4.5l-7 7" />
                  </svg>
                </button>
              </div>
            );
          })}
        </div>
      )}
      {over && (
        <button
          type="button"
          className="add all"
          data-needs={!!first || undefined}
          aria-label={first ? `All open threads, ${hidden.length} out of sight ${hidden.length > 1 ? "need" : "needs"} you` : "All open threads"}
          aria-haspopup="menu"
          aria-expanded={!!listAt}
          title={first ? hidden.map((t) => `${t.title} · ${says(t)}`).join("\n") : `All ${open.length} open threads`}
          onClick={(e) => setListAt(listAt ? null : below(e.currentTarget))}
        >
          {/* The marks of the ones out of sight that need the person, or how many are open when none does. */}
          {first ? marks.map((tab) => <Mark key={tab.id} tab={tab} />) : open.length}
          {hidden.length > marks.length && `+${hidden.length - marks.length}`}
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4.5 6.5 8 10l3.5-3.5" />
          </svg>
        </button>
      )}
      <button type="button" className="add" aria-label="New thread" title="New thread" onClick={onNew}>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 3.5v9M3.5 8h9" />
        </svg>
      </button>
      {listAt && (
        <Menu
          at={listAt}
          label="All open threads"
          places
          items={[
            {
              group: "Open threads",
              items: open.map((tab) => ({
                label: tab.title,
                end: menuEnds.get(tab.title),
                note: says(tab),
                needs: needsYou(tab),
                mark: <Mark tab={tab} />,
                checked: tab.id === current,
                run: () => tab.id !== current && onOpen(tab.id),
              })),
            },
          ]}
          onClose={() => setListAt(null)}
        />
      )}
    </div>
  );
}
