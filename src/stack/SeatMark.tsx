import type { SeatOutcome } from "./useStackTest";

/** How a seat's model did in the last test, beside the role's name: a small mark and a word or two. Nothing
 *  before a test, or once the seat has changed. */
export function SeatMark({ outcome }: { outcome: SeatOutcome | null }) {
  if (!outcome) return null;
  return (
    <span className="seatmark" data-status={outcome.status}>
      <span className="dot" aria-hidden="true" />
      {outcome.status === "asking"
        ? "asking"
        : outcome.status === "answered"
          ? `answered in ${outcome.seconds.toFixed(1)} s`
          : "can't run"}
    </span>
  );
}
