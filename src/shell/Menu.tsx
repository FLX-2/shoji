import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useFocusBack } from "./focus";
import { Name } from "./Name";

export interface MenuItem {
  label: string;
  /** How its name ends, where others start alike: see Name. */
  end?: string;
  /** Shown dimmer on the right, such as a shortcut. */
  hint?: string;
  /** Shown dimmer on the right in words, such as how a project stands. */
  note?: string;
  /** Something else to do with it than pick it, on a small button of its own right after its name. */
  also?: { label: string; mark: ReactNode; run: () => void };
  /** Its note matters more than the others': the place it leads to waits for the person. */
  needs?: boolean;
  /** A small mark before its name. */
  mark?: ReactNode;
  /** Something that's on or off, which is ticked while it's on. In a group, one is on at a time, and its row is
   *  lifted instead. */
  checked?: boolean;
  /** Outside a group, it's one of a few of which one is on, such as the project in use, so it's lifted too. */
  oneOf?: boolean;
  run: () => void;
  disabled?: boolean;
  /** A step that can't be undone asks first, in the menu itself: the question and the button that does it. */
  confirm?: { ask: string; yes: string };
}

/** A line between groups of items. */
export const SEPARATOR = "sep" as const;
/** Choices of one kind under their name, in a menu that holds more than one kind. */
export interface MenuGroup {
  group: string;
  items: MenuItem[];
}
export type MenuEntry = MenuItem | MenuGroup | typeof SEPARATOR;

/** Where a menu opens. `top` is the upper edge of the button that opened it, so a menu with no room below opens
 *  over the button rather than on it. */
export interface MenuAt {
  x: number;
  y: number;
  right?: boolean;
  top?: number;
}

interface MenuProps {
  /** Where it opens: the pointer for a right-click, or under a button. `right` when it's placed by its right
   *  edge, as under a button, so it grows from that corner. */
  at: MenuAt;
  label: string;
  items: MenuEntry[];
  /** A list of places, one of which the person is in: it starts there, keeps each name to a line, and scrolls
   *  under its button rather than cover the bar the button is in. */
  places?: boolean;
  onClose: () => void;
}

/** A short list of actions, from a right-click or a ⋯ button. Arrow keys move, Enter picks, Escape closes. */
export function Menu({ at, label, items, places, onClose }: MenuProps) {
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const [place, setPlace] = useState<{ x: number; y: number; up?: boolean; right?: boolean }>(at);
  const [asking, setAsking] = useState<MenuItem | null>(null);
  // The item whose question was last asked, which the focus goes back to when it's called off.
  const asked = useRef<string | null>(null);
  const from = useFocusBack();

  // Kept inside the window: it opens up or left when there's no room below or to the right.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    // `under` can't know how wide the menu will be, so its right edge is put back in line here.
    const left = at.right ? at.x + UNDER - width : at.x;
    const x = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    const y = !places && at.y + height + 8 > window.innerHeight ? Math.max(8, (at.top ?? at.y) - height) : at.y;
    // Placed by its right edge, or pushed left by the window's, it grows from the corner nearest its trigger.
    setPlace({ x, y, up: y < at.y, right: at.right || x < left });
  }, [at.x, at.y, at.right, at.top, asking]);

  useEffect(() => {
    // A step that can't be undone starts on Keep, so a second Enter is never enough.
    const buttons = [...(box.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
    const picked = places && buttons.find((b) => b.getAttribute("aria-checked") === "true");
    const back = buttons.find((b) => asked.current && b.dataset.item === asked.current);
    asked.current = asking?.label ?? null;
    (asking ? buttons[0] : back || picked || buttons[0])?.focus();
  }, [asking]);

  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) onClose();
    };
    const blur = () => onClose();
    document.addEventListener("mousedown", away);
    window.addEventListener("blur", blur);
    window.addEventListener("resize", blur);
    return () => {
      document.removeEventListener("mousedown", away);
      window.removeEventListener("blur", blur);
      window.removeEventListener("resize", blur);
    };
  }, [onClose]);

  const pick = (item: MenuItem) => {
    if (item.disabled) return;
    if (item.confirm && asking !== item) return setAsking(item);
    // A choice about the message in a box goes back to its words, so Enter sends it rather than opening this again.
    // So does one made in the drawer that hangs from the box.
    const box = from.current?.closest("form.composer") ?? (from.current?.closest(".drawer") && document.querySelector(".home form.composer"));
    const words = box?.querySelector("textarea");
    onClose();
    item.run();
    words?.focus({ preventScroll: true });
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const buttons = [...(box.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "Escape") {
      if (asking) setAsking(null);
      else onClose();
    } else if (e.key === "ArrowDown") buttons[(at + 1) % buttons.length]?.focus();
    else if (e.key === "ArrowUp") buttons[(at - 1 + buttons.length) % buttons.length]?.focus();
    else if (e.key === "Home") buttons[0]?.focus();
    else if (e.key === "End") buttons.at(-1)?.focus();
    else if (e.key === "Tab") onClose();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const row = (item: MenuItem, oneOf = false, at?: number) => {
    if (!item.also) return choice(item, oneOf, at);
    const { label, mark, run } = item.also;
    const { note, ...named } = item;
    const says = `${id}-${item.label.replaceAll(" ", "-")}`;
    // The note stands past the second button, so it's beside the choice rather than in it, and still said with it.
    return (
      <div key={item.label} className="mrow" role="none">
        {choice(named, oneOf, at, note && says)}
        <button type="button" role="menuitem" className="also" aria-label={label} title={label} onClick={() => pick({ label, run })}>
          {mark}
        </button>
        {note && (
          <span id={says} className="note">
            {note}
          </span>
        )}
      </div>
    );
  };

  const choice = (item: MenuItem, inGroup = false, at?: number, says?: string) => {
    const oneOf = inGroup || !!item.oneOf;
    return (
      <button
        key={at === undefined ? item.label : `${at}-${item.label}`}
        type="button"
        role={item.checked === undefined ? "menuitem" : oneOf ? "menuitemradio" : "menuitemcheckbox"}
        aria-checked={item.checked}
        aria-describedby={says}
        disabled={item.disabled}
        data-item={item.label}
        data-needs={item.needs || undefined}
        onClick={() => pick(item)}
      >
        {item.mark}
        {places ? <span className="name"><Name text={item.label} end={item.end} /></span> : item.label}
        {item.confirm && "…"}
        {item.note && <span className="note">{item.note}</span>}
        {item.hint && <kbd>{item.hint}</kbd>}
        {!oneOf && item.checked !== undefined && (
          <span className="tick" aria-hidden="true">
            {item.checked && "✓"}
          </span>
        )}
      </button>
    );
  };

  // On the page itself, so no frosted pane around the button that opened it can clip it.
  return createPortal(
    <div
      ref={box}
      className={`menu${places ? " places" : ""}`}
      role="menu"
      aria-label={label}
      data-up={place.up || undefined}
      data-from={place.right ? "right" : undefined}
      style={{ left: place.x, top: place.y, ...(places && { maxHeight: `calc(100vh - ${place.y + 8}px)` }) }}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
    >
      {asking?.confirm ? (
        <div className="ask" role="group" aria-label={asking.confirm.ask}>
          <p>{asking.confirm.ask}</p>
          <div>
            <button type="button" className="btn sm" role="menuitem" onClick={() => setAsking(null)}>
              Cancel
            </button>
            <button type="button" className="btn sm" role="menuitem" onClick={() => pick(asking)}>
              {asking.confirm.yes}
            </button>
          </div>
        </div>
      ) : (
        items.map((item, i) =>
          item === SEPARATOR ? (
            <hr key={i} />
          ) : "group" in item ? (
            <div key={item.group} className="grp" role="group" aria-label={item.group}>
              <span className="k" aria-hidden="true">
                {item.group}
              </span>
              {item.items.map((one, i) => row(one, true, i))}
            </div>
          ) : (
            row(item)
          ),
        )
      )}
    </div>,
    document.body,
  );
}

/** How wide `under` takes a menu to be, which is the least it can be. */
const UNDER = 200;

/** Where a menu opens under a button at the end of its row, such as a ⋯: their right edges meet. */
export function under(el: Element): MenuAt {
  const r = el.getBoundingClientRect();
  return { x: r.right - UNDER, y: r.bottom + 4, right: true, top: r.top - 4 };
}

/** Where a menu opens under a button that starts or sits along a row: their left edges meet. */
export function below(el: Element): MenuAt {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.bottom + 4, top: r.top - 4 };
}
