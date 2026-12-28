import type { LedgerThread } from "../bridge";
import { folderName } from "../home/HomeView";
import { labelOf } from "../../runtime/src/models";
import { SECTIONS } from "../shell/sections";
import { foldRun, formatCost, stepDoing, stepLabel, stepModels } from "../thread/fold";
import { savedCap } from "../thread/reopen";
import { threadCost, type Thread } from "../thread/useThread";
import { StateMark } from "../shell/Mark";
import { threadTitle } from "../thread/title";

export interface Agent {
  /** The thread as the ledger has it. */
  record: LedgerThread;
  /** Running, or what it waits for the person to do. */
  status: string;
  /** The thread as this session holds it, when it has run since Shoji opened: its live steps. */
  live?: Thread;
}

interface AgentsViewProps {
  agents: Agent[];
  /** The tier each raced thread runs on, by ledger id: a race's threads share a title. */
  raced?: Map<number, string>;
  showCosts: boolean;
  onOpen: (record: LedgerThread) => void;
  /** Opens the thread with its changes beside it. */
  onReview?: (record: LedgerThread) => void;
  /** Opens the box for a new task, from the empty state. */
  onNew?: () => void;
  /** Acting on a card, without opening its thread. Accepting stays in the thread, where the changes are read. */
  onStop?: (record: LedgerThread) => void;
  onAnswer?: (record: LedgerThread, allow: boolean) => void;
  onBuild?: (record: LedgerThread) => void;
}

/** What a live thread is doing now: its step, and what that step is doing this moment, or the last file or
 *  command it touched for a run from before Shoji said. */
function doing(thread: Thread): { stage: string; target?: string } {
  const run = foldRun(thread.turns.at(-1)?.events ?? []);
  if (run.asking) return { stage: "Asks to run a command", target: run.asking };
  const now = run.steps.findLast((s) => s.running);
  if (!now) return { stage: "Starting" };
  return {
    stage: `${stepLabel(run.steps, run.steps.indexOf(now))} · ${now.parts ? stepModels(now) : labelOf(now.model)}`,
    target: stepDoing(now) ?? now.tools.at(-1)?.target,
  };
}

/** The way into a thread from its card, named for what the person does there. */
const WAY: Record<string, string> = {
  Running: "Follow along",
  "Plan ready": "Read the plan",
  "Ready to accept": "Read the change",
  "Changed since review": "Read the change",
  "Needs work": "See what to fix",
  Failed: "See what went wrong",
};

/** Every thread that's running or needs the person, side by side, to follow several at once. */
export function AgentsView({ agents, raced, showCosts, onOpen, onReview = onOpen, onNew, onStop, onAnswer, onBuild }: AgentsViewProps) {
  // One that asks to run a command waits for the person too, though its run hasn't ended.
  const asks = (a: Agent) => !!a.live && foldRun(a.live.turns.at(-1)?.events ?? []).asking !== undefined;
  const waiting = agents.filter((a) => a.status !== "Running" || asks(a)).length;
  const projects = new Set(agents.map((a) => a.record.repo)).size;
  // The ones that wait for the person come first, as in the sidebar, and the first of them has the filled button.
  const waits = (a: Agent) => a.status !== "Running" || asks(a);
  const inOrder = [...agents.filter(asks), ...agents.filter((a) => waits(a) && !asks(a)), ...agents.filter((a) => !waits(a))];
  const lead = inOrder.find(waits);
  const running = agents.length - waiting;
  const says = [waiting > 0 && (waiting === 1 ? "1 needs you" : `${waiting} need you`), running > 0 && `${running} running`];
  return (
    <>
      <div className="mh page capped">
        <h1>Agents</h1>
        {agents.length > 0 && <span className="note">{says.filter(Boolean).join(", ")}</span>}
      </div>
      {agents.length === 0 ? (
        <div className="empty">
          <h2>{SECTIONS.agents.title}</h2>
          <p>{SECTIONS.agents.body}</p>
          {onNew && (
            <button type="button" className="btn sm" onClick={onNew}>
              New thread
            </button>
          )}
        </div>
      ) : (
        <div className="agents">
          <ul>
            {inOrder.map((agent) => {
              const { record, status, live } = agent;
              const runs = status === "Running";
              const solid = agent === lead ? "btn sm solid" : "btn sm";
              const now = runs && live ? doing(live) : null;
              const asking = runs && live ? foldRun(live.turns.at(-1)?.events ?? []) : null;
              const name = threadTitle(record);
              // Work that ended with something to read; one cut off may have nothing yet.
              const reviews = ["Ready to accept", "Changed since review", "Needs work"].includes(status);
              const cost = live
                ? threadCost(live)
                : record.runs.reduce((sum, run) => sum + run.calls.reduce((s, c) => s + c.cost, 0), 0);
              // What it may cost at most, as its own page says, so the spend has something beside it.
              const limit = live?.cap ?? savedCap(record);
              return (
                <li key={record.id}>
                  <article aria-label={name}>
                    {/* What its row in the sidebar says: the project, how it stands and its name. */}
                    <p className="meta top">
                      {projects > 1 && <span>{folderName(record.repo)}</span>}
                      <span className="state" data-waits={waits(agent) || undefined}>
                        <StateMark status={status} waiting={asks(agent)} />
                        {asks(agent) ? "Waiting for you" : status}
                      </span>
                    </p>
                    <h2>
                      <button type="button" data-land title={name} onClick={() => onOpen(record)}>
                        {name}
                      </button>
                    </h2>
                    {now && <p className="stage">{now.stage}</p>}
                    {now?.target && <p className="target">{now.target}</p>}
                    <footer>
                      {asking?.asking !== undefined && onAnswer ? (
                        <>
                          <button
                            type="button"
                            className={solid}
                            aria-label={`Allow "${asking.asking}" for "${name}"`}
                            onClick={() => onAnswer(record, true)}
                          >
                            Allow
                          </button>
                          <button
                            type="button"
                            className="btn sm"
                            aria-label={`Don't allow "${asking.asking}" for "${name}"`}
                            onClick={() => onAnswer(record, false)}
                          >
                            Don't allow
                          </button>
                        </>
                      ) : null}
                      {/* A plan or a change is read before it's built or accepted, so reading it comes first. */}
                      <button
                        type="button"
                        className={asking?.asking !== undefined ? "btn sm" : solid}
                        onClick={() => (reviews ? onReview(record) : onOpen(record))}
                      >
                        {WAY[status] ?? "Open the thread"}
                      </button>
                      {status === "Plan ready" && onBuild && (
                        <button
                          type="button"
                          className="btn sm"
                          aria-label={`Build the plan of "${name}"`}
                          onClick={() => onBuild(record)}
                        >
                          Build it{limit ? `, up to ${formatCost(Math.max(0, limit - cost))} more` : ""}
                        </button>
                      )}
                      {runs && live && onStop && (
                        <button
                          type="button"
                          className="btn sm ghost"
                          aria-label={`Stop "${name}"`}
                          onClick={() => onStop(record)}
                        >
                          Stop
                        </button>
                      )}
                      <span className="meta">
                        {raced?.has(record.id) && <span>{raced.get(record.id)}</span>}
                        {/* Beside a plan, the button says what's left to spend. */}
                        {showCosts && cost > 0 && !(status === "Plan ready" && onBuild && limit) && <span>{formatCost(cost) + (limit ? ` of ${formatCost(limit)}` : " spent")}</span>}
                      </span>
                    </footer>
                  </article>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}
