import { createContext, useContext, useEffect, useRef, useState, type MutableRefObject, type ReactNode } from "react";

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
