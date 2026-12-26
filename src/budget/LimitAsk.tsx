import { useEffect, useRef } from "react";
import { useFocusBack } from "../shell/focus";
import { formatCost } from "../thread/fold";

export interface Ask {
  /** What's been spent today. */
  spent: number;
  /** What threads and a trial still running may yet spend of their own limits. */
  reserved: number;
  /** The most the run about to start may spend. */
  cap: number;
  /** What's about to start, as the sentence names it: "This thread" or "This trial". */
  what: string;
  go: () => void;
  /** The person said not now, for whoever waits on the answer. */
  no?: () => void;
}

/** Asks before a run could take the day past its limit. */
export function LimitAsk({ ask, limit, onClose }: { ask: Ask; limit: number; onClose: () => void }) {
  const cancel = useRef<HTMLButtonElement>(null);
  const go = useRef<HTMLButtonElement>(null);
  useFocusBack();
  useEffect(() => cancel.current?.focus(), []);
  const notNow = () => {
    onClose();
    ask.no?.();
  };
  return (
    <div
      className="scrim warn"
      onKeyDown={(e) => {
        if (e.key === "Escape") notNow();
        // The focus stays on its two buttons until one is pressed.
        else if (e.key === "Tab") (document.activeElement === cancel.current ? go : cancel).current?.focus();
        else return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div className="ask" role="alertdialog" aria-modal="true" aria-labelledby="ask-h" aria-describedby="ask-d">
        <h2 id="ask-h">Past today's limit?</h2>
        <p id="ask-d">
          Today has cost {formatCost(ask.spent)} of your {formatCost(limit)} daily limit
          {ask.reserved >= 0.005 && `, and what's still running may spend ${formatCost(ask.reserved)} more`}. {ask.what}{" "}
          may spend up to {formatCost(ask.cap)}, which {ask.spent + ask.reserved >= limit ? "would go further past it" : "could take today past it"}.
        </p>
        <div className="acts">
          <button type="button" className="btn" ref={cancel} onClick={notNow}>
            Not now
          </button>
          <button
            type="button"
            className="btn solid"
            ref={go}
            onClick={() => {
              onClose();
              ask.go();
            }}
          >
            Start anyway
          </button>
        </div>
      </div>
    </div>
  );
}
