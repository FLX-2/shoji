import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Bridge, LedgerThread } from "../bridge";
import { folderName } from "../home/HomeView";
import { Name, endings } from "../shell/Name";
import { focusLost } from "../shell/focus";
import { Menu, below, type MenuAt } from "../shell/Menu";
import { SECTIONS } from "../shell/sections";
import { formatCost } from "../thread/fold";
import {
  baselineName,
  callsOf,
  dailySpend,
  isTest,
  isWork,
  modelLabel,
  modelsUsed,
  monthName,
  monthOf,
  months,
  outcome,
  projectSpend,
  receipt,
  reworked,
  summarize,
  threadSpend,
  toCsv,
} from "./receipts";
import { threadTitle } from "../thread/title";
import { copyCard, costWords } from "./card";
import { locale } from "../shell/locale";
import { TIERS } from "../stack/tier";
import { outcomeLine, raceOf, type Race } from "../thread/race";

const STEPS: Record<string, string> = {
  scout: "Scout",
  plan: "Plan",
  build: "Build",
  changes: "Changes",
  "fix-1": "Fix",
  "fix-2": "Second fix",
  review: "Review",
  notes: "Project notes",
  test: "Stack test",
  lead: "Lead",
  answer: "Answer",
};

function counted(threads: number, trials: number, notes: number, tests: number): string {
  const parts = [`${threads} ${threads === 1 ? "thread" : "threads"}`];
  if (trials) parts.push(`${trials} ${trials === 1 ? "trial" : "trials"}`);
  if (notes) parts.push(`${notes} ${notes === 1 ? "project read" : "project reads"}`);
  if (tests) parts.push(`${tests} ${tests === 1 ? "stack test" : "stack tests"}`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];
}

const percent = (share: number) => `${Math.round(share * 100)}%`;

/** Dollars at one fixed precision, so a column of them lines up. */
function dollars(amount: number, places: 2 | 3): string {
  const smallest = 10 ** -places;
  return amount > 0 && amount < smallest / 2 ? `<$${smallest.toFixed(places)}` : `$${amount.toFixed(places)}`;
}

/** The day alone, for a column of them. */
function dayOf(at: number): string {
  return new Date(at).toLocaleDateString(locale(), { day: "numeric", month: "short" });
}

function when(at: number): string {
  return new Date(at).toLocaleString(locale(), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/** How Receipts was left: the month, the project, the day and the receipt picked, how far down it was, and the
 *  threads as they were read, so coming back shows it at once. */
export interface ReceiptsKept {
  threads: LedgerThread[];
  month: string | null;
  project: string | null;
  day: number | null;
  chosen: number | null;
  top: number;
}

/** What each month cost, what routing saved against one model, and a receipt for every thread. `onNew` opens the
 *  box for a new task, from the empty state. `open` is a thread whose receipt to show first. */
export function ReceiptsView({
  bridge,
  onNew,
  open: first,
  races = [],
  kept,
  asking,
  onOpenThread,
}: {
  bridge: Bridge;
  onNew?: () => void;
  open?: number;
  /** Tasks raced on several tiers, for a raced thread's receipt to say how its race went. */
  races?: Race[];
  /** Where to keep how the page was left, and take it up from. */
  kept?: { current: ReceiptsKept | null };
  /** The ledger ids of running threads that wait for the person to answer. */
  asking?: Set<number>;
  /** Opens a receipt's thread. */
  onOpenThread?: (thread: LedgerThread) => void;
}) {
  const left = kept?.current;
  const [threads, setThreads] = useState<LedgerThread[] | null>(left?.threads ?? null);
  const [error, setError] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(left?.month ?? null);
  const [chosen, setChosen] = useState<number | null>(left?.chosen ?? null);
  // The day of the month whose threads alone are listed.
  const [day, setDay] = useState<number | null>(left?.day ?? null);
  // In a small window the projects are a menu, open here.
  const [picking, setPicking] = useState<MenuAt | null>(null);
  const [exported, setExported] = useState<string | null>(null);
  // The project to show alone, or null for all of them.
  const [project, setProject] = useState<string | null>(left?.project ?? null);

  useEffect(() => {
    bridge
      .ledgerThreads()
      .then((all) => {
        setThreads(all);
        const asked = all.find((t) => t.id === first);
        if (asked) {
          setMonth(monthOf(asked.startedAt));
          setChosen(asked.id);
          // Whatever else was picked here before would hide it.
          setProject(null);
          setDay(null);
        }
      })
      .catch((e) => setError(String(e)));
  }, [bridge]);

  const all = useMemo(() => months(threads ?? []), [threads]);
  const shown = month ?? all[0];
  const byProject = useMemo(() => (threads && shown ? projectSpend(threads, shown) : []), [threads, shown]);
  const picked = project && byProject.some((p) => p.repo === project) ? project : null;
  const mine = useMemo(
    () => (threads && picked ? threads.filter((t) => t.repo === picked) : threads),
    [threads, picked],
  );
  const summary = useMemo(() => (mine && shown ? summarize(mine, shown) : null), [mine, shown]);
  const days = useMemo(() => (mine && shown ? dailySpend(mine, shown) : []), [mine, shown]);
  const listed = useMemo(
    () =>
      day === null
        ? (summary?.threads ?? [])
        : (mine ?? []).filter((t) => callsOf(t).some((c) => monthOf(c.at) === shown && new Date(c.at).getDate() === day + 1)),
    [summary, mine, day, shown],
  );
  const ends = useMemo(() => endings(listed.map(threadTitle), 20), [listed]);
  const open = listed.find((t) => t.id === chosen) ?? listed[0];

  // Left and come back to as it was, how far down it was included.
  const pane = useRef<HTMLDivElement>(null);
  const top = useRef(left?.top ?? 0);
  useEffect(() => {
    if (kept && threads) kept.current = { threads, month, project, day, chosen, top: top.current };
  }, [kept, threads, month, project, day, chosen]);
  const read = !!threads;
  useLayoutEffect(() => {
    if (!read) return;
    if (pane.current) pane.current.scrollTop = top.current;
    if (first === undefined) return;
    // Asked for one receipt: its row is in view and in focus, so the arrows go on from it.
    const row = pane.current?.querySelector<HTMLElement>("button.rrow[aria-current]");
    row?.scrollIntoView?.({ block: "nearest" });
  }, [read, first]);
  useEffect(() => {
    if (read && focusLost()) pane.current?.querySelector<HTMLElement>("[data-land]")?.focus({ preventScroll: true });
  }, [read]);

  const header = (children?: ReactNode) => (
    <div className="mh page rhead">
      <h1>Receipts</h1>
      {children}
    </div>
  );
  if (error || !threads || !summary || !shown) {
    return (
      <>
        {header()}
        {error ? (
          <div className="empty">
            <h2>Receipts couldn't be read</h2>
            <p>{error}</p>
          </div>
        ) : (
          threads && (
            <div className="empty">
              <h2>{SECTIONS.receipts.title}</h2>
              <p>{SECTIONS.receipts.body}</p>
              {onNew && (
                <button type="button" className="btn sm" onClick={onNew}>
                  New thread
                </button>
              )}
            </div>
          )
        )}
      </>
    );
  }

  const at = all.indexOf(shown);
  const turnTo = (to: string) => {
    setMonth(to);
    setDay(null);
  };
  const baselines = new Set(summary.threads.map(baselineName));
  // The Project column earns its place only when the month spans more than one project.
  // A stack test run with no project open belongs to none.
  const projects = new Set(summary.threads.map((t) => t.repo).filter(Boolean)).size > 1;
  // The month's whole spend is under All projects, with what no project was open for.
  const named = byProject.filter((p) => p.repo);
  const choices = [{ repo: null, spent: byProject.reduce((sum, p) => sum + p.spent, 0) }, ...named];
  const pickProject = (repo: string | null) => {
    setProject(repo);
    setChosen(null);
  };
  const exportCsv = () => {
    setExported(null);
    bridge
      .exportCsv(`shoji-receipts-${shown}.csv`, toCsv(summary.threads))
      .then((path) => path && setExported(`Saved ${folderName(path)}`))
      .catch((e) => setExported(String(e)));
  };

  const bar = header(
      <>
        <div className="period">
          <button
            type="button"
            className="step"
            aria-label="Earlier month"
            disabled={at === all.length - 1}
            onClick={() => turnTo(all[at + 1])}
          >
            ‹
          </button>
          <span>{monthName(shown)}</span>
          <button
            type="button"
            className="step"
            aria-label="Later month"
            disabled={at === 0}
            onClick={() => turnTo(all[at - 1])}
          >
            ›
          </button>
        </div>
        {named.length > 1 && (
          <button
            type="button"
            className="filter"
            aria-label="Show receipts of"
            aria-haspopup="menu"
            aria-expanded={!!picking}
            title="Show one project's receipts, or every project's"
            onClick={(e) => setPicking(picking ? null : below(e.currentTarget))}
          >
            {picked ? folderName(picked) : "All projects"}
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M4.5 6.5 8 10l3.5-3.5" />
            </svg>
          </button>
        )}
        {picking && (
          <Menu
            at={picking}
            label="Show receipts of"
            items={choices.map((p) => ({
              label: p.repo ? folderName(p.repo) : "All projects",
              note: formatCost(p.spent),
              checked: p.repo === picked,
              run: () => pickProject(p.repo),
            }))}
            onClose={() => setPicking(null)}
          />
        )}
        <span className="r">
          {exported && <span className="note">{exported}</span>}
          <button type="button" className="btn sm" onClick={exportCsv}>
            Export CSV
          </button>
        </span>
      </>,
    );
  const content = (
    <div className="receipts">
      <div
        className="rmain"
        ref={pane}
        onScroll={(e) => {
          top.current = e.currentTarget.scrollTop;
          if (kept?.current) kept.current.top = top.current;
        }}
      >
        <dl className="figures">
          <div>
            <dt>Spent</dt>
            <dd>{formatCost(summary.spent)}</dd>
            <dd className="s">
              {counted(
                summary.threads.length - summary.trials - summary.notes - summary.tests,
                summary.trials,
                summary.notes,
                summary.tests,
              )}
            </dd>
          </div>
          <div>
            <dt>Saved against one model</dt>
            <dd>{formatCost(Math.max(0, summary.saved))}</dd>
            <dd className="s">
              {baselines.size === 1
                ? [...baselines][0] === "Claude"
                  ? "An estimate, if every step ran on Claude's Balanced stack"
                  : `An estimate, if every step ran on ${[...baselines][0]}`
                : "An estimate, if every step ran on its thread's Plan model"}
            </dd>
          </div>
          <div>
            <dt>Per accepted task</dt>
            {summary.perAccepted === null ? (
              <dd className="s">Nothing accepted yet</dd>
            ) : (
              <>
                <dd>{formatCost(summary.perAccepted)}</dd>
                <dd className="s">
                  {summary.accepted} accepted, counting all spend. About{" "}
                  {formatCost((summary.spent + Math.max(0, summary.saved)) / summary.accepted)} on one model
                </dd>
              </>
            )}
          </div>
          <div>
            <dt>First-try accept</dt>
            {summary.firstTry === null ? (
              <dd className="s">No thread settled yet</dd>
            ) : (
              <>
                <dd>{percent(summary.firstTry)}</dd>
                <dd className="s">
                  {summary.firstTries} of {summary.settled} settled {summary.settled === 1 ? "thread" : "threads"}, with
                  no request for changes
                </dd>
              </>
            )}
          </div>
        </dl>

        <DailyChart days={days} month={shown} day={day} onDay={setDay} />

        <div
          className={projects ? "rtable" : "rtable one"}
          role="table"
          aria-label={`Threads in ${monthName(shown)}`}
          onKeyDown={(e) => {
            // ↑ and ↓ move through the receipts, showing each.
            const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
            const rows = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button.rrow")];
            const next = by && rows[rows.indexOf(e.target as HTMLButtonElement) + by];
            if (!next) return;
            e.preventDefault();
            next.focus();
            next.click();
          }}
        >
          <div className="rrow head" role="row">
            <span role="columnheader">Thread</span>
            {projects && <span role="columnheader" className="where">Project</span>}
            <span role="columnheader" className="on">Started</span>
            <span role="columnheader" className="models">Models</span>
            <span role="columnheader">Outcome</span>
            <span role="columnheader" className="n">
              Cost
            </span>
          </div>
          {listed.map((t) => (
            <button
              type="button"
              key={t.id}
              role="row"
              className="rrow"
              aria-current={t === open ? "true" : undefined}
              data-land={t === open || undefined}
              tabIndex={t === open ? 0 : -1}
              onClick={() => setChosen(t.id)}
            >
              <span role="cell" className="task" title={threadTitle(t)}>
                <Name text={threadTitle(t)} end={ends.get(threadTitle(t))} />
              </span>
              {projects && (
                <span role="cell" className="where" title={t.repo || undefined}>
                  {folderName(t.repo)}
                </span>
              )}
              <span role="cell" className="on" title={when(t.startedAt)}>
                {dayOf(t.startedAt)}
              </span>
              <span role="cell" className="models" title={modelsUsed(t).join(", ")}>
                {modelsUsed(t).join(" · ")}
              </span>
              <span role="cell">{asking?.has(t.id) ? "Waiting for you" : outcome(t)}</span>
              <span role="cell" className="n">
                {formatCost(threadSpend(t))}
              </span>
            </button>
          ))}
        </div>
      </div>

      {open && (
        <ReceiptPane
          thread={open}
          race={raceOf(races, open.id)}
          waiting={asking?.has(open.id)}
          {...(onOpenThread && isWork(open) && { onOpenThread: () => onOpenThread(open) })}
        />
      )}
    </div>
  );
  if (named.length < 2)
    return (
      <>
        {bar}
        {content}
      </>
    );
  return (
    <>
      {bar}
      <div className="split byproject">
        <nav className="tlist" aria-label="Projects">
          <div className="groups">
            <h2 className="k">Projects</h2>
            <ul>
              {choices.map((p) => (
                <li key={p.repo ?? ""}>
                  <button
                    type="button"
                    className="spend"
                    title={p.repo ?? undefined}
                    aria-current={p.repo === picked || undefined}
                    onClick={() => pickProject(p.repo)}
                  >
                    <b>{p.repo ? folderName(p.repo) : "All projects"}</b>
                    {/* The whole month's is the first figure beside this. */}
                    {p.repo && <span className="meta">{formatCost(p.spent)}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </nav>
        <div className="spage">{content}</div>
      </div>
    </>
  );
}

/** What each day of the month cost, as bars. Pointing at one says its day and amount, and pressing it lists that
 *  day's threads alone, until it's pressed again. The bars are one stop for Tab, and the arrow keys move along them. */
function DailyChart({
  days,
  month,
  day,
  onDay,
}: {
  days: number[];
  month: string;
  day: number | null;
  onDay: (day: number | null) => void;
}) {
  const [over, setPointed] = useState<number | null>(null);
  const pointed = over ?? day;
  const last = days.findLastIndex((cost) => cost > 0);
  const most = Math.max(...days);
  const now = new Date();
  const today = monthOf(now.getTime()) === month ? now.getDate() - 1 : -1;
  const [year, m] = month.split("-").map(Number);
  const dayName = (i: number) =>
    new Date(year, m - 1, i + 1).toLocaleDateString(locale(), { day: "numeric", month: "short" });
  if (most <= 0) return null;
  return (
    <figure className="daily" onMouseLeave={() => setPointed(null)}>
      <figcaption>
        {pointed === null ? (
          <>
            Each day <span className="n">most {formatCost(most)} on {dayName(days.indexOf(most))}</span>
          </>
        ) : (
          <>
            {dayName(pointed)} <span className="n">{formatCost(days[pointed])}</span>
          </>
        )}
        {day !== null && (
          <button type="button" className="link" onClick={() => onDay(null)}>
            Show every day
          </button>
        )}
      </figcaption>
      <ol
        aria-label={`What each day of ${monthName(month)} cost`}
        onKeyDown={(e) => {
          const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
          const bars = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
          const next = by && bars[bars.indexOf(e.target as HTMLButtonElement) + by];
          if (!next) return;
          e.preventDefault();
          next.focus();
        }}
      >
        {days.map((cost, i) => (
          <li
            key={i}
            aria-label={`${dayName(i)}: ${formatCost(cost)}`}
            data-today={i === today || undefined}
            data-off={(day !== null && day !== i) || undefined}
            onMouseEnter={() => setPointed(i)}
          >
            {cost > 0 ? (
              <button
                type="button"
                aria-pressed={i === day}
                aria-label={`Only ${dayName(i)}, ${formatCost(cost)}`}
                tabIndex={i === (day ?? last) ? 0 : -1}
                onFocus={() => setPointed(i)}
                onBlur={() => setPointed(null)}
                onClick={() => onDay(i === day ? null : i)}
              >
                <span style={{ height: `${(cost / most) * 100}%` }} />
              </button>
            ) : (
              <span />
            )}
          </li>
        ))}
      </ol>
      <div className="days" aria-hidden="true">
        <span>1</span>
        <span>{days.length}</span>
      </div>
    </figure>
  );
}

function ReceiptPane({
  thread,
  race,
  waiting,
  onOpenThread,
}: {
  thread: LedgerThread;
  race?: Race;
  /** Its run waits for the person to answer. */
  waiting?: boolean;
  onOpenThread?: () => void;
}) {
  const r = receipt(thread);
  const [shared, setShared] = useState<string | null>(null);
  useEffect(() => setShared(null), [thread.id]);
  const share = () =>
    copyCard(thread).then(
      () => setShared("Copied as an image"),
      (e) => setShared(String(e).replace(/^Error: /, "")),
    );
  const changes = thread.runs.filter(reworked).length;
  const tested = isTest(thread);
  return (
    <aside className="rpane" aria-label="Receipt">
      <h2>{threadTitle(thread)}</h2>
      <p className="meta">
        {thread.repo ? `${folderName(thread.repo)} · ` : ""}
        {when(thread.startedAt)}
      </p>
      {r.lines.length === 0 ? (
        <p className="meta">No model was called.</p>
      ) : (
        <>
          <ul className="lines">
            {r.lines.map((line, i) => (
              <li key={i}>
                {tested ? (
                  // A test's lines are the models it asked: the heading already says what this is.
                  <span title={modelLabel(line.model)}>{modelLabel(line.model)}</span>
                ) : (
                  <span title={`${STEPS[line.step] ?? line.step} · ${modelLabel(line.model)}`}>
                    {STEPS[line.step] ?? line.step}
                    <span className="m"> · {modelLabel(line.model)}</span>
                  </span>
                )}
                <span className="n">{costWords(line.model, line.cost)}</span>
              </li>
            ))}
          </ul>
          <ul className="lines quiet">
            <li>
              <span>Tokens in and out</span>
              <span className="n">
                {compact(r.tokensIn)} / {compact(r.tokensOut)}
              </span>
            </li>
            {r.cacheReuse !== null && !tested && (
              <li>
                <span>Read from cache</span>
                <span className="n">{percent(r.cacheReuse)}</span>
              </li>
            )}
            {!tested && (
              <li>
                <span>{r.baselineName === "Claude" ? "On Claude, estimated" : `On ${r.baselineName} alone, estimated`}</span>
                <span className="n">{formatCost(r.oneModel)}</span>
              </li>
            )}
          </ul>
        </>
      )}
      <p className="total">
        <span>Total</span>
        {/* The total reads as it does everywhere else; the steps above keep three places to line up. */}
        <span className="n">{formatCost(r.total)}</span>
      </p>
      {race?.result && (
        <>
          <ul className="lines quiet" aria-label="Race">
            {race.entrants.map((e) => {
              const r = race.result!;
              const how =
                r.winner === e.tier ? "won" : r.passed.includes(e.tier) ? "passed" : r.stopped.includes(e.tier) ? "stopped" : "didn't pass";
              return (
                <li key={e.tier} {...(e.thread === thread.id && { "aria-current": true })}>
                  <span>
                    {TIERS[e.tier].label}
                    <span className="m"> · {how}</span>
                  </span>
                  <span className="n">{dollars(r.costs[e.tier] ?? 0, 3)}</span>
                </li>
              );
            })}
            <li>
              <span>The race in all</span>
              <span className="n">
                {dollars(Object.values(race.result.costs).reduce((sum, c) => sum + (c ?? 0), 0), 3)}
              </span>
            </li>
          </ul>
          <p className="meta">{outcomeLine(race.result)}</p>
        </>
      )}
      <p className="meta">
        {thread.committed ? `Committed as ${thread.committed} on ${thread.branch}` : waiting ? "Waiting for you" : outcome(thread)}
        {changes > 0 && ` · ${changes} ${changes === 1 ? "request" : "requests"} for changes`}
      </p>
      {(onOpenThread || (r.lines.length > 0 && !tested)) && (
        <p className="share">
          {onOpenThread && (
            <button type="button" className="btn sm" onClick={onOpenThread}>
              Open the thread
            </button>
          )}
          {r.lines.length > 0 && !tested && (
            <button
              type="button"
              className="btn sm"
              title="A picture of this receipt, drawn on this computer: the task, each step's model and cost, and the total"
              onClick={share}
            >
              Copy as image
            </button>
          )}
          {shared && (
            <span className="note" role="status">
              {shared}
            </span>
          )}
        </p>
      )}
    </aside>
  );
}

function compact(tokens: number): string {
  if (tokens < 1000) return String(tokens);
  if (tokens < 1e6) return `${Math.round(tokens / 100) / 10}K`.replace(".0K", "K");
  return `${Math.round(tokens / 1e5) / 10}M`.replace(".0M", "M");
}

