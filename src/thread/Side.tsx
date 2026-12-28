import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { slideAway } from "../look/motion";
import { Name, endings } from "../shell/Name";
import { StateMark } from "../shell/Mark";

/** Below 1200 pixels the page hasn't the room for two threads side by side, each with a readable column. */
const TIGHT = "(max-width: 1199px)";

export function useRoomy(): boolean {
  const query = () => (typeof window.matchMedia === "function" ? window.matchMedia(TIGHT) : null);
  // Where the window can't say how wide it is, as in a test, it has the room.
  const [roomy, setRoomy] = useState(() => !query()?.matches);
  useEffect(() => {
    const now = query();
    const change = () => setRoomy(!now?.matches);
    now?.addEventListener?.("change", change);
    return () => now?.removeEventListener?.("change", change);
  }, []);
  return roomy;
}

/**
 * One thread's place on the page: all of it, or a side when two stand on one shared edge. A side has a head of its
 * own with the thread's name and controls, which otherwise are in the title bar, and a press or the focus anywhere
 * in it makes it the one the person is at.
 */
export function Side({
  at,
  on,
  title,
  status,
  waiting,
  bar,
  fresh,
  leaving,
  onHere,
  onClose,
  children,
}: {
  /** Which side it is, or null when it has the whole page. */
  at: "left" | "right" | null;
  /** It's the thread the person is at. */
  on: boolean;
  title: string;
  status: string;
  waiting: boolean;
  /** The title bar's slot, for a thread that has the page. */
  bar: HTMLElement | null;
  /** It just came in beside another, so it slides in from its edge. */
  fresh: boolean;
  /** Whether the person is closing this side, read as it goes, so it slides back out. */
  leaving: () => boolean;
  onHere: () => void;
  onClose: () => void;
  children: (slot: HTMLElement | null) => ReactNode;
}) {
  const [head, setHead] = useState<HTMLElement | null>(null);
  const [slides] = useState(fresh);
  const el = useRef<HTMLDivElement>(null);
  useSlideAway(el, at, leaving);
  return (
    <div
      ref={el}
      className={slides && at ? "tside slide" : "tside"}
      role={at ? "group" : undefined}
      aria-label={at ? title : undefined}
      data-at={at ?? undefined}
      data-on={on || undefined}
      onPointerDownCapture={on ? undefined : onHere}
      onFocusCapture={on ? undefined : onHere}
    >
      {at && (
        <header className="shead">
          <StateMark status={status} waiting={waiting} />
          <span className="sname" title={title}>
            <Name text={title} end={endings([title], 8).get(title)} />
          </span>
          <div className="tslot" ref={setHead} />
          <button
            type="button"
            className="x"
            aria-label={`Close this side, “${title}”`}
            title="Close this side. The thread stays in its tab."
            onClick={onClose}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="m4.5 4.5 7 7M11.5 4.5l-7 7" />
            </svg>
          </button>
        </header>
      )}
      {children(at ? head : bar)}
    </div>
  );
}

/** Slides a side out over its edge as it's taken off the page, when the person closed it. */
function useSlideAway(ref: RefObject<HTMLElement | null>, at: "left" | "right" | null, leaving: () => boolean) {
  const now = useRef({ at, leaving });
  now.current = { at, leaving };
  useLayoutEffect(() => {
    const el = ref.current;
    return () => {
      const { at, leaving } = now.current;
      const page = el?.parentElement;
      if (!el || !page || !at || !leaving()) return;
      const [box, all] = [el.getBoundingClientRect(), page.getBoundingClientRect()];
      slideAway(el, page, { left: box.left - all.left, top: box.top - all.top, width: box.width, height: box.height }, at);
    };
  }, [ref]);
}

/** Where a tab dragged into the page would land: a side of it, or the whole page when no thread is there. */
export type Landing = "left" | "right" | "all";

/** What a drop would do, drawn over the page while a tab is dragged. */
export function Drops({ landing, title, x, y }: { landing: Landing | null; title: string; x: number; y: number }) {
  return (
    <>
      <div className="drops" data-landing={landing ?? undefined} aria-hidden="true">
        {landing && <i />}
      </div>
      <span className="dragged" style={{ transform: `translate(${x + 12}px, ${y + 10}px)` }} aria-hidden="true">
        {title}
      </span>
    </>
  );
}
