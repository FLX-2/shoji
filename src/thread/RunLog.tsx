import { useEffect, useRef, useState } from "react";
import { Working } from "../shell/Mark";
import { Copy } from "../shell/Copy";
import type { CommandView } from "./fold";

/** 0:42, or 12:05. */
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** How long a command took: tenths while it's short, a clock once it isn't. */
const took = (seconds: number) => (seconds < 10 ? `${seconds.toFixed(1)}s` : clock(seconds));

/** What Shoji ran in a turn, live: each check, test and command with what it prints as it prints it. It only shows;
 *  the person's own shell is beside it. */
export function RunLog({ commands, failedBefore = [] }: { commands: CommandView[]; /** Checks that failed before the thread's work. */ failedBefore?: string[] }) {
  const box = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  // Which rows the person opened or folded themselves; the rest follow what's going.
  const [chosen, setChosen] = useState<Record<number, boolean>>({});
  const first = commands[0]?.at;
  useEffect(() => setChosen({}), [first]);

  // Keeps to the end while output arrives, unless the person scrolled up to read.
  useEffect(() => {
    const el = box.current;
    if (el && atEnd.current) el.scrollTop = el.scrollHeight;
  }, [commands]);

  return (
    <div
      className="runlog"
      role="region"
      aria-label="What Shoji ran"
      tabIndex={0}
      ref={box}
      onScroll={(e) => {
        const el = e.currentTarget;
        atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
      }}
    >
      {commands.map((ran, i) => {
        const latest = i === commands.length - 1;
        // The one going, the last one and any that failed in the work stay open; the rest fold to their line.
        const open = chosen[i] ?? (latest || ran.running || (ran.ok === false && !ran.before));
        // It fails after the work as it did before, which isn't news by itself.
        const again = ran.ok === false && !ran.before && failedBefore.includes(ran.command);
        const output = ran.output.replace(/^\n+|\s+$/g, "");
        return (
          <div key={i} className="ran" data-now={ran.running || undefined}>
            <button
              type="button"
              className="rh"
              aria-expanded={open}
              onClick={() => setChosen((now) => ({ ...now, [i]: !open }))}
            >
              <Mark ran={ran} />
              <span className="rc" title={ran.command}>
                {ran.command}
              </span>
              {(ran.before || again) && <span className="rb">{again ? "failed before too" : "before the change"}</span>}
              {ran.running ? <Going since={ran.at} /> : ran.seconds !== undefined && <span className="rt">{took(ran.seconds)}</span>}
            </button>
            {open && (
              <div className="ro">
                {output ? <pre>{output}</pre> : <p>{ran.running ? "Nothing printed yet." : "It printed nothing."}</p>}
                {!ran.running && output && <Copy text={output} what={`what ${ran.command} printed`} />}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** How a command stands: working, passed, failed, or cut off when the run ended around it. */
function Mark({ ran }: { ran: CommandView }) {
  if (ran.running) return <Working />;
  if (ran.ok === undefined) return <span className="rm" role="img" aria-label="Stopped" />;
  return (
    <svg
      // A failure from before the change isn't the work's, so it isn't marked as one.
      className={ran.ok ? "rm good" : ran.before ? "rm" : "rm bad"}
      viewBox="0 0 12 12"
      role="img"
      aria-label={ran.ok ? "Passed" : "Failed"}
    >
      <path d={ran.ok ? "M2.5 6.5l2.5 2.5 4.5-5.5" : "M3.5 3.5l5 5M8.5 3.5l-5 5"} />
    </svg>
  );
}

function Going({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);
  return <span className="rt">{clock(Math.max(0, (now - since) / 1000))}</span>;
}
