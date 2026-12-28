/** The Shoji mark as used inside the app: two sliding panels, without the red seal,
 *  so that red only ever means running or spending. */
export function Mark({ large = false, className }: { large?: boolean; className?: string }) {
  const panel = large ? "#4d4b48" : "#6f6c68";
  const overlap = large ? "#33312f" : "#57544f";
  return (
    <svg className={className} viewBox="12 5 48 42" aria-hidden="true">
      <rect x="12" y="5" width="30" height="42" rx="1.5" fill={panel} />
      <rect x="30" y="5" width="30" height="42" rx="1.5" fill={panel} />
      <rect x="30" y="5" width="12" height="42" fill={overlap} />
    </svg>
  );
}

/** Shown beside the step Shoji is working on: the mark's two panels slide shut over each other and
 *  open again, and the safelight shows where they overlap. It rests in the mark's own pose when
 *  interface motion is off. */
export function Working({ rest = false }: { rest?: boolean }) {
  // Each panel is 10 by 14, overlapping by 4, as in the mark. The panels move toward each other by
  // the same amount, so their overlap stays centred and only grows, and is drawn as its own rect.
  // At rest, while the run waits on the person, the mark holds its pose and the red goes out of it.
  return (
    <svg className={rest ? "working rest" : "working"} viewBox="0 0 16 14" aria-hidden="true">
      <rect className="pa" width="10" height="14" rx="1" />
      <rect className="pb" x="6" width="10" height="14" rx="1" />
      <rect className="po" x="6" width="4" height="14" />
    </svg>
  );
}

/** Where a thread stands, as a mark. Without a label it stands by words that say the same. */
export function StateMark({ status, waiting, label }: { status: string; waiting?: boolean; label?: string }) {
  const named = label ? { role: "img", "aria-label": label } : { "aria-hidden": true };
  if (waiting) return <span className="tm full" {...named} />;
  if (status === "Plan ready" || status === "Cut off") return <span className="tm ring" {...named} />;
  if (status === "Needs work" || status === "Changed since review")
    return (
      <svg className="tm" viewBox="0 0 16 16" {...named}>
        <path d="M8 3v6M8 12.6v.1" />
      </svg>
    );
  if (status === "Running") return <span className="tm run" {...named} />;
  const settled = status === "Committed" || status === "Merged";
  if (status === "Ready to accept" || settled)
    return (
      <svg className={settled ? "tm done" : "tm good"} viewBox="0 0 16 16" {...named}>
        <path d="m3.5 8.5 3 3 6-7" />
      </svg>
    );
  if (status === "Failed")
    return (
      <svg className="tm bad" viewBox="0 0 16 16" {...named}>
        <path d="m4.5 4.5 7 7M11.5 4.5l-7 7" />
      </svg>
    );
  if (status === "Stopped") return <span className="tm halt" {...named} />;
  return null;
}
