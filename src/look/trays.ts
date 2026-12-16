import { useEffect } from "react";

/** The containers whose pick is one lifted tile: the choice trays and the side panel's tabs. */
const TRAYS = ".seg";
const PICKS = ["aria-checked", "aria-selected", "aria-current"];
const isPick = (el: Element) =>
  el.getAttribute("aria-checked") === "true" ||
  el.getAttribute("aria-selected") === "true" ||
  el.getAttribute("aria-current") === "page";

/** Puts a tray's tile under its pick, by the pick's place in the tray. Under Full motion the tile then moves to a
 *  new pick instead of jumping (motion.css); a tray that isn't laid out, or has no pick, keeps its still look. */
function place(tray: HTMLElement) {
  const pick = [...tray.children].find(isPick) as HTMLElement | undefined;
  if (!pick || pick.offsetWidth === 0) {
    delete tray.dataset.pick;
    return;
  }
  const s = tray.style;
  s.setProperty("--pick-x", `${pick.offsetLeft}px`);
  s.setProperty("--pick-y", `${pick.offsetTop}px`);
  s.setProperty("--pick-w", `${pick.offsetWidth}px`);
  s.setProperty("--pick-h", `${pick.offsetHeight}px`);
  tray.dataset.pick = "";
}

/**
 * Keeps every tray's tile under its pick. Each tray is watched on its own: a pick that changes places the tile in
 * the same frame, before paint, and a tray or label that changes size places it again. The rest of the page,
 * such as a conversation streaming in, is only looked through for trays that come and go.
 */
export function useTrays() {
  useEffect(() => {
    // Without layout to measure, as in tests, every tray keeps its still look.
    if (typeof ResizeObserver === "undefined") return;
    const sizes = new ResizeObserver((entries) => {
      const trays = new Set(entries.map((e) => (e.target as Element).closest<HTMLElement>(TRAYS)));
      trays.forEach((t) => t && place(t));
    });
    const watched = new Set<HTMLElement>();
    const watch = (tray: HTMLElement) => {
      if (watched.has(tray)) return;
      watched.add(tray);
      sizes.observe(tray);
      for (const kid of tray.children) sizes.observe(kid);
      place(tray);
    };
    const find = (node: Node) => {
      if (!(node instanceof HTMLElement)) return;
      if (node.matches(TRAYS)) watch(node);
      node.querySelectorAll<HTMLElement>(TRAYS).forEach(watch);
    };
    const changes = new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === "attributes") {
          const tray = (r.target as Element).parentElement;
          if (tray?.matches(TRAYS)) place(tray);
        } else {
          r.addedNodes.forEach(find);
          // A tray's own children changed, such as a tab that came or went.
          const target = r.target as HTMLElement;
          if (target.matches?.(TRAYS) && watched.has(target)) {
            for (const kid of target.children) sizes.observe(kid);
            place(target);
          }
        }
      }
      for (const tray of watched) {
        if (!tray.isConnected) {
          watched.delete(tray);
          sizes.unobserve(tray);
        }
      }
    });
    changes.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: PICKS });
    find(document.body);
    return () => {
      changes.disconnect();
      sizes.disconnect();
    };
  }, []);
}
