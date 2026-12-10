import { useEffect, useLayoutEffect, useRef, useState } from "react";

export interface Note {
  /** What just happened, in a few words. */
  text: string;
  /** Puts it back, for something that can be undone. */
  undo?: () => void;
  /** Set for something that went wrong, which stays until it's closed. */
  problem?: boolean;
  /** Stays until it's closed, for news that waits for the person. */
  stays?: boolean;
  /** The one thing to do about it, such as Restart to update. */
  action?: { label: string; run: () => void };
}

const SHOWN_FOR = 6000;
const isMac = typeof navigator !== "undefined" && /Mac/.test(navigator.userAgent);

/** A short note at the foot of the window after an action, with Undo when it can be undone. Ctrl+Z (⌘Z on a
 *  Mac) undoes it too, while the note is up and no text box has the keys. */
export function Toast({ note, onClose }: { note: Note; onClose: () => void }) {
  // A note that times out fades away; one the person closes goes at once. It waits while the pointer or the keys
  // are on it, so Undo stays in reach, and with motion off it simply goes.
  const [leaving, setLeaving] = useState(false);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    setLeaving(false);
  }, [note]);
  useEffect(() => {
    if (note.problem || note.stays || held) return;
    const timer = setTimeout(() => {
      if (document.documentElement.dataset.motion === "off") onClose();
      else setLeaving(true);
    }, SHOWN_FOR);
    return () => clearTimeout(timer);
  }, [note, onClose, held]);
  // The fade's end closes it; should no fade run, as in a window the system isn't drawing, it goes a moment later.
  useEffect(() => {
    if (!leaving) return;
    const gone = setTimeout(onClose, 1000);
    return () => clearTimeout(gone);
  }, [leaving, onClose]);

  // It sits under the column the person is reading, not the middle of the window: the conversation when a
  // thread is open, otherwise the main pane, so it lines up with Home's box and the conversation alike.
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      const column = [".main .convo", ".main"].map((q) => document.querySelector(q)).find(Boolean);
      const rect = column?.getBoundingClientRect();
      if (box.current && rect && rect.width > 0) box.current.style.left = `${rect.left + rect.width / 2}px`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [note]);

  useEffect(() => {
    if (!note.undo) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "z" || !(isMac ? e.metaKey : e.ctrlKey) || e.shiftKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable='true'], .cm-editor")) return;
      e.preventDefault();
      onClose();
      note.undo!();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [note, onClose]);

  return (
    <div
      ref={box}
      className={["toast", note.problem && "problem", note.stays && "stays", leaving && "leaving"]
        .filter(Boolean)
        .join(" ")}
      role={note.problem ? "alert" : "status"}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setHeld(false)}
      onAnimationEnd={(e) => leaving && e.target === e.currentTarget && onClose()}
    >
      <span>{note.text}</span>
      {note.action && (
        <button type="button" className="link" onClick={note.action.run}>
          {note.action.label}
        </button>
      )}
      {note.undo && (
        <button
          type="button"
          className="link"
          title={`Undo (${isMac ? "⌘Z" : "Ctrl+Z"})`}
          onClick={() => {
            onClose();
            note.undo!();
          }}
        >
          Undo
        </button>
      )}
      <button type="button" className="x" aria-label="Close" onClick={onClose}>
        ×
      </button>
    </div>
  );
}
