import { useEffect, useRef } from "react";

/** What was in focus when the last box opened, for one that opens from another, such as a menu's second page. */
let opener: Element | null = null;

/** The focus is nowhere: what held it has gone. */
export const focusLost = () => {
  const at = document.activeElement;
  return !at || at === document.body || at.matches("main.main");
};

/** For a box that takes the focus while it's open: when it closes, the focus goes back to where it was, unless
 *  something else has taken it since. */
export function useFocusBack() {
  const from = useRef<Element | null | undefined>(undefined);
  if (from.current === undefined) {
    const at = document.activeElement;
    from.current = at?.closest('[role="menu"], [role="dialog"], [role="alertdialog"]') ? opener : at;
    opener = from.current;
  }
  useEffect(
    () => () => {
      const back = from.current;
      if (focusLost() && back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
    },
    [],
  );
  return from;
}

/** Puts the focus where the place on show starts: what the place marks with `data-land`, else the box to write in,
 *  else the place itself, so the next Tab goes into it. A thread's box in a short window stays one line until
 *  it's written in, since the person didn't ask for it. */
export function land() {
  const main = document.querySelector<HTMLElement>("main.main");
  if (!main) return;
  // Of two threads side by side, the one the person is at.
  const place = main.querySelector<HTMLElement>(".tside[data-on]") ?? main;
  const marked = place.querySelector<HTMLElement>("[data-land]");
  const box = place.querySelector<HTMLTextAreaElement>("form.composer textarea");
  const to = marked ?? box ?? main;
  if (to === box) {
    box.form!.dataset.quiet = "";
    // What was written before goes on from its end.
    box.setSelectionRange(box.value.length, box.value.length);
  }
  to.focus({ preventScroll: to !== marked });
  if (to === box) delete box.form!.dataset.quiet;
}

const CAN_FOCUS = 'button:not(:disabled):not([tabindex="-1"]), input, textarea, [tabindex="0"]';

/** When what has the focus is taken off the page, such as an editor that's saved or a row that moves to another
 *  group, the focus goes to the same row where it is now, or beside where it was in the side panel. Anywhere else it
 *  goes where the place starts: never onto whichever button is nearest, since one of those may spend. */
export function useKeepFocus() {
  useEffect(() => {
    let last: { at: Element; row?: string; near: Element[] } | null = null;
    const seen = (e: FocusEvent) => {
      const at = e.target as Element;
      const near: Element[] = [];
      for (let up = at.parentElement; up && !up.matches("#side-panel, .side, main, body"); up = up.parentElement) near.push(up);
      const inPanel = !!at.closest("#side-panel-view");
      last = {
        at,
        row: at.closest("li")?.querySelector<HTMLElement>("[data-row]")?.dataset.row,
        near: inPanel ? near : [],
      };
    };
    let due = 0;
    const changed = new MutationObserver(() => {
      if (document.activeElement !== document.body || !last || last.at.isConnected || due) return;
      // What moved the person on puts the focus itself, so this waits to see that nothing did.
      due = window.setTimeout(() => {
        due = 0;
        const was = last;
        if (!was || was.at.isConnected || document.activeElement !== document.body) return;
        last = null;
        const row = was.row && document.querySelector<HTMLElement>(`[data-row="${was.row}"]`);
        const beside = was.near.find((el) => el.isConnected)?.querySelector<HTMLElement>(CAN_FOCUS);
        if (row) row.focus();
        else if (beside) beside.focus({ preventScroll: true });
        else land();
      }, 40);
    });
    document.addEventListener("focusin", seen);
    changed.observe(document.body, { childList: true, subtree: true });
    return () => {
      document.removeEventListener("focusin", seen);
      changed.disconnect();
      clearTimeout(due);
    };
  }, []);
}

/** A tray is one stop for Tab, at the choice that's picked: the arrow keys do the rest. */
export const stop = (picked: boolean) => (picked ? 0 : -1);

const NEXT: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** Arrow keys inside a tray of choices or tabs (`.seg`) go to the next one and pick it, as the system's own do. In a
 *  race's tray they only move, since each entrant is a thread of its own to open. */
export function arrowsInTray(e: KeyboardEvent): boolean {
  const by = NEXT[e.key];
  const at = e.target as HTMLElement;
  const tray = at.parentElement;
  if (!by || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !tray?.matches?.(".seg, .swatches, .themes > div, .accents")) return false;
  // Tabs lie side by side, so only ← and → move along them: ↓ belongs to what the tab shows.
  if (tray.role === "tablist" && (e.key === "ArrowDown" || e.key === "ArrowUp")) return false;
  const all = [...tray.children].filter((el): el is HTMLButtonElement => el instanceof HTMLButtonElement && !el.disabled);
  const next = all[(all.indexOf(at as HTMLButtonElement) + by + all.length) % all.length];
  if (!next || next === at) return false;
  next.focus();
  // One that opens a menu, such as Code's list of commits, waits for its own press.
  if (!tray.closest(".race") && !next.hasAttribute("aria-haspopup")) next.click();
  return true;
}
