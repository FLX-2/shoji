import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
  type RefObject,
} from "react";

/** How much the interface moves. Full: things rise, slide and hand over. Reduced: short fades only, nothing travels
 *  and nothing loops. Off: nothing moves. Match system follows the system's reduce-motion setting. */
export type MotionId = "full" | "reduced" | "off" | "system";
export type MotionLevel = Exclude<MotionId, "system">;

export const MOTION_NAMES: Record<MotionId, string> = {
  full: "Full",
  reduced: "Reduced",
  off: "Off",
  system: "Match system",
};

const REDUCE_QUERY = "(prefers-reduced-motion: reduce)";

function systemReduces() {
  return typeof matchMedia === "function" && matchMedia(REDUCE_QUERY).matches;
}

/** The motion Shoji draws with now. Match system is Full, or Reduced while the system asks for less motion. */
export function useMotion(choice: MotionId): MotionLevel {
  const [reduce, setReduce] = useState(systemReduces);
  useEffect(() => {
    if (choice !== "system" || typeof matchMedia !== "function") return;
    const query = matchMedia(REDUCE_QUERY);
    const changed = () => setReduce(query.matches);
    changed();
    query.addEventListener("change", changed);
    return () => query.removeEventListener("change", changed);
  }, [choice]);
  const level = choice === "system" ? (reduce ? "reduced" : "full") : choice;
  useEffect(() => {
    // On the root, so menus and other parts drawn outside the app's own box move, or hold still, with it.
    document.documentElement.dataset.motion = level;
  }, [level]);
  return level;
}

/** Motion saved before it had levels was a switch: on meant the default, which now follows the system. */
export function motionFrom(saved: unknown): MotionId {
  if (saved === false) return "off";
  if (saved === "full" || saved === "reduced" || saved === "off" || saved === "system") return saved;
  return "system";
}

/** Whether things may travel now, for motion made in script, such as a smooth scroll, that CSS can't hold back. */
export function travels(): boolean {
  return typeof document !== "undefined" && document.documentElement.dataset.motion === "full";
}

/** Whether a view has finished its first showing. What mounts after that arrived while the person watched, and
 *  may move in; what was there when the view opened is shown still, as it was. */
export const Arrivals = createContext<MutableRefObject<boolean>>({ current: false });

/** For the view that holds arrivals: false through its first showing, true from then on. A view that reads
 *  something before it can show all of itself passes `ready`, and settles only once that has come in, so parts
 *  that wait on it show still too. */
export function useSettled(ready = true): MutableRefObject<boolean> {
  const settled = useRef(false);
  useEffect(() => {
    if (ready) settled.current = true;
  }, [ready]);
  return settled;
}

/** Whether this part arrived after its view first showed, worked out once when it mounts. */
export function useArrived(): boolean {
  const settled = useContext(Arrivals);
  const [arrived] = useState(() => settled.current);
  return arrived;
}

/** Renders its children with whether they arrived after the view first showed. */
export function Arriving({ children }: { children: (arrived: boolean) => ReactNode }) {
  return children(useArrived());
}

/** The length of a motion token, in milliseconds, as the root has it now. */
function tokenMs(name: string, fallback: number): number {
  if (typeof getComputedStyle !== "function") return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const ms = value.endsWith("ms") ? parseFloat(value) : value.endsWith("s") ? parseFloat(value) * 1000 : NaN;
  return Number.isFinite(ms) ? ms : fallback;
}

/** A figure that counts from what it showed to what it is now, over --d-count, when it changes while the person
 *  watches. Only at Full motion: Reduced and Off show the new figure at once, and so do a figure's first showing
 *  a window out of sight, and a figure that isn't `known` yet. */
export function useCount(value: number, known = true): number {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  // Known before this change, too: the first amount after a figure becomes known is taken at once, not counted to.
  const knew = useRef(known);
  useEffect(() => {
    const start = from.current;
    const counts = knew.current && known;
    from.current = value;
    knew.current = known;
    if (start === value) return;
    // A window out of sight has nothing to count for, and a figure not known yet (before the ledger is first
    // read) takes its amount at once: a count from a zero that was never true would say money was just spent.
    if (!counts || !travels() || document.hidden || typeof requestAnimationFrame !== "function") {
      setShown(value);
      return;
    }
    const length = tokenMs("--d-count", 600);
    let began: number | null = null;
    let frame = requestAnimationFrame(function step(now) {
      began ??= now;
      const t = Math.min(1, (now - began) / length);
      const eased = 1 - (1 - t) ** 3;
      setShown(start + (value - start) * eased);
      from.current = start + (value - start) * eased;
      if (t < 1) frame = requestAnimationFrame(step);
      else from.current = value;
    });
    return () => cancelAnimationFrame(frame);
  }, [value, known]);
  return shown;
}

/** Slides a part from where it stood to where the page has just put it, over one motion token. Its size is the new
 *  one from the first frame, so its words don't wrap again on the way. Only at Full motion. */
function slideFrom(el: Element, x: number, y: number, token: string, ease: string, over: Keyframe = {}) {
  if (!x && !y) return;
  el.animate?.([{ ...over, transform: `translate(${x}px, ${y}px)` }, { ...over, transform: "none" }], {
    duration: tokenMs(token, 220),
    easing: tokenText(ease, "ease-out"),
  });
}

const tokenText = (name: string, fallback: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

/** Eases a column to its new middle when `key` changes, as the conversation does when the side panel takes room
 *  beside it. A change of the window's size moves it at once. `within` names the part of it that shows, which never
 *  starts further left than the column does: the sidebar is there. */
export function useGlide(ref: RefObject<HTMLElement | null>, key: unknown, within?: string) {
  const middle = useRef<number | null>(null);
  const was = useRef(key);
  // Where the page puts it, whatever slide it's in the middle of.
  const at = (el: HTMLElement) => {
    let left = el.offsetWidth / 2;
    for (let e: Element | null = el; e instanceof HTMLElement; e = e.offsetParent) left += e.offsetLeft;
    return left;
  };
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const sizes = new ResizeObserver(() => (middle.current = at(el)));
    sizes.observe(el);
    return () => sizes.disconnect();
  }, [ref]);
  useLayoutEffect(() => {
    if (was.current === key) return;
    was.current = key;
    const el = ref.current;
    const from = middle.current;
    if (!el || from === null) return;
    const now = at(el);
    middle.current = now;
    if (!travels()) return;
    const part = within ? el.querySelector(within) : null;
    const room = part ? Math.max(0, part.getBoundingClientRect().left - el.getBoundingClientRect().left) : Infinity;
    slideFrom(el, Math.max(from - now, -room), 0, "--d-panel", "--e-out");
  }, [ref, key, within]);
}

/** Slides a still copy of a part, put into `page`, out over an edge. Nothing in it can be pressed or read out on the
 *  way. Returns what takes it away early. Only at Full motion. */
export function slideAway(
  el: HTMLElement,
  page: HTMLElement,
  box: { left: number; top: number; width: number; height: number },
  edge: "left" | "right",
  position: "absolute" | "fixed" = "absolute",
): (() => void) | undefined {
  if (!travels()) return;
  const copy = el.cloneNode(true) as HTMLElement;
  copy.removeAttribute("id");
  for (const named of copy.querySelectorAll("[id]")) named.removeAttribute("id");
  copy.classList.remove("slide");
  copy.inert = true;
  copy.setAttribute("aria-hidden", "true");
  for (const name of ["left", "top", "width", "height"] as const) copy.style[name] = `${box[name]}px`;
  // What widens under it shouldn't read through.
  Object.assign(copy.style, { position, zIndex: "5", background: "var(--solid)" });
  page.append(copy);
  const leave = copy.animate?.([{ transform: "none" }, { transform: `translateX(${edge === "left" ? -100 : 100}%)` }], {
    duration: tokenMs("--d-panel", 360),
    easing: tokenText("--e-out", "ease-out"),
    fill: "forwards",
  });
  if (!leave) {
    copy.remove();
    return;
  }
  leave.finished.then(() => copy.remove(), () => copy.remove());
  return () => copy.remove();
}

/** Slides a part out over the edge it came in from, as a picture of itself: the part is gone from the page at once, so
 *  nothing in it can be pressed or read out on the way. `open` says it's there. Only at Full motion. */
export function useSlideOut(ref: RefObject<HTMLElement | null>, open: boolean, still: unknown) {
  const last = useRef<{ el: HTMLElement; box: DOMRect; still: unknown } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (open && el) {
      const note = () => (last.current = { el, box: el.getBoundingClientRect(), still });
      note();
      if (typeof ResizeObserver === "undefined") return;
      const sizes = new ResizeObserver(note);
      sizes.observe(el);
      return () => sizes.disconnect();
    }
    const gone = last.current;
    last.current = null;
    // Leaving the thread takes its panel along: only closing it slides.
    if (open || !gone || gone.still !== still || !travels()) return;
    const { top, width, height } = gone.box;
    const app = document.querySelector<HTMLElement>(".app");
    if (app) return slideAway(gone.el, app, { left: window.innerWidth - width, top, width, height }, "right", "fixed");
  }, [ref, open, still]);
}

/** Moves the rows of a list to their new places when their order changes, so a row that goes from one group to
 *  another is seen going there. Rows say who they are with `data-row`. Only at Full motion. */
export function useReorder(ref: RefObject<HTMLElement | null>, order: string) {
  const places = useRef(new Map<string, number>());
  const was = useRef(order);
  useLayoutEffect(() => {
    const list = ref.current;
    if (!list || !list.offsetParent) return;
    const top = list.getBoundingClientRect().top - list.scrollTop;
    const now = new Map<string, number>();
    const moved = was.current !== order && travels();
    was.current = order;
    const shifts: [Element, number][] = [];
    for (const row of list.querySelectorAll<HTMLElement>("[data-row]")) {
      const id = row.dataset.row!;
      const item = row.closest("li") ?? row;
      const y = item.getBoundingClientRect().top - top;
      now.set(id, y);
      const from = places.current.get(id);
      if (moved && from !== undefined && Math.abs(from - y) > 1) shifts.push([item, from - y]);
    }
    // The row that goes furthest is the one that changed. It passes over the rows that make room for it.
    const furthest = Math.max(...shifts.map(([, by]) => Math.abs(by)));
    for (const [item, by] of shifts)
      slideFrom(item, 0, by, "--d-arrive", "--e-out", Math.abs(by) === furthest ? { zIndex: 1, background: "var(--z1)" } : {});
    places.current = now;
  });
}
