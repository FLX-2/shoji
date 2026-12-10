import { useEffect } from "react";

/** The containers whose pick is one lifted tile: the choice trays, the side panel's tabs, and the rail. */
const TRAYS = ".seg, .rail";
const PICKED = ':scope > [aria-checked="true"], :scope > [aria-selected="true"], :scope > [aria-current="page"]';

/** Puts a tray's tile under its pick, by the pick's place in the tray. Under Full motion the tile then moves to a
 *  new pick instead of jumping (motion.css); a tray that isn't laid out, or has no pick, keeps its still look. */
function place(tray: HTMLElement) {
  const pick = tray.querySelector<HTMLElement>(PICKED);
  if (!pick || pick.offsetWidth === 0) {
    delete tray.dataset.pick;
    return;
  }
  const at = [`${pick.offsetLeft}px`, `${pick.offsetTop}px`, `${pick.offsetWidth}px`, `${pick.offsetHeight}px`];
  const s = tray.style;
  if (
    s.getPropertyValue("--pick-x") === at[0] &&
    s.getPropertyValue("--pick-y") === at[1] &&
    s.getPropertyValue("--pick-w") === at[2] &&
    s.getPropertyValue("--pick-h") === at[3] &&
    tray.dataset.pick
  )
    return;
  s.setProperty("--pick-x", at[0]);
  s.setProperty("--pick-y", at[1]);
  s.setProperty("--pick-w", at[2]);
  s.setProperty("--pick-h", at[3]);
  tray.dataset.pick = "";
}

/** Keeps every tray's tile under its pick as picks change, trays mount and the window resizes. */
export function useTrays() {
  useEffect(() => {
    let frame = 0;
    const all = () => {
      frame = 0;
      document.querySelectorAll<HTMLElement>(TRAYS).forEach(place);
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(all);
    };
    const watch = new MutationObserver(soon);
    watch.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["aria-checked", "aria-selected", "aria-current"],
    });
    window.addEventListener("resize", soon);
    document.fonts?.ready.then(soon);
    soon();
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", soon);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
}
