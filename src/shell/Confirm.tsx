import { useRef } from "react";

/** A press this soon after the question came up was the second of a double press on the button it replaced. */
const TOO_SOON = 350;

/** A step that can't be taken back, asked where its button stood: Cancel first, with the focus, then the step by its
 *  own name. The same order and words everywhere, as in the thread's menu. */
export function Confirm({ ask, yes, onYes, onNo }: { ask: string; yes: string; onYes: () => void; onNo: () => void }) {
  const since = useRef(performance.now());
  return (
    <>
      <span className="ask">{ask}</span>
      <button
        type="button"
        className="btn sm"
        autoFocus
        onClick={onNo}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          // Esc backs out of the question, rather than closing what it's in or stopping a run.
          e.stopPropagation();
          e.preventDefault();
          onNo();
        }}
      >
        Cancel
      </button>
      <button
        type="button"
        className="btn sm"
        onClick={(e) => {
          if (e.detail > 1 && performance.now() - since.current < TOO_SOON) return;
          onYes();
        }}
      >
        {yes}
      </button>
    </>
  );
}
