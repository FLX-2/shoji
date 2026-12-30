import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { Bridge, LedgerThread } from "../bridge";
import { folderName } from "../home/HomeView";
import { Name, endings } from "../shell/Name";
import { focusLost } from "../shell/focus";
import { Menu, below, type MenuAt } from "../shell/Menu";
import { StateMark } from "../shell/Mark";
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
  weeksOf,
  type DaySpan,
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
  join: "Joining the parts",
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

/** The window whose receipt stands under the list, as views.css draws it. */
const STACKED = "(max-width: 880px)";

/** A column's name, which lists the threads by it: the latest or dearest first, and turned round on a second press. */
function SortHead({
  name,
  by,
  className,
  sort,
  onSort,
}: {
  name: string;
  by: Sort["by"];
  className: string;
  sort: Sort;
  onSort: (sort: Sort) => void;
}) {
  const on = sort.by === by;
  return (
    <span role="columnheader" className={className} aria-sort={!on ? "none" : sort.up ? "ascending" : "descending"}>
      <button
        type="button"
        title={by === "cost" ? "List the dearest first, or the cheapest" : "List the latest first, or the earliest"}
        onClick={() => onSort({ by, up: on && !sort.up })}
      >
        {name}
        <svg viewBox="0 0 12 12" aria-hidden="true" data-on={on || undefined}>
          <path d={on && sort.up ? "m3 7.5 3-3 3 3" : "m3 4.5 3 3 3-3"} />
        </svg>
      </button>
    </span>
  );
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

/** How Receipts was left: the month, the project, the days and the receipt picked, how far down it was, and the
 *  threads as they were read, so coming back shows it at once. */
export interface ReceiptsKept {
  threads: LedgerThread[];
  month: string | null;
  project: string | null;
  days: DaySpan | null;
  sort: Sort;
  chosen: number | null;
  top: number;
}

/** What the threads are listed by, and whether from its small end up. */
interface Sort {
  by: "started" | "cost";
  up: boolean;
}
const NEWEST: Sort = { by: "started", up: false };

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
  // The day or the week of the month whose threads alone are listed.
  const [span, setSpan] = useState<DaySpan | null>(left?.days ?? null);
  const [sort, setSort] = useState<Sort>(left?.sort ?? NEWEST);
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
          setSpan(null);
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
  const listed = useMemo(() => {
    const within = (at: number) => {
      const day = new Date(at).getDate() - 1;
      return monthOf(at) === shown && !!span && day >= span.from && day <= span.to;
    };
    const rows = span ? (mine ?? []).filter((t) => callsOf(t).some((c) => within(c.at))) : (summary?.threads ?? []);
    const of = (t: LedgerThread) => (sort.by === "cost" ? threadSpend(t) : t.startedAt);
    return [...rows].sort((a, b) => (sort.up ? of(a) - of(b) : of(b) - of(a)));
  }, [summary, mine, span, shown, sort]);
  const ends = useMemo(() => endings(listed.map(threadTitle), 20), [listed]);
  const open = listed.find((t) => t.id === chosen) ?? listed[0];

  // Left and come back to as it was, how far down it was included.
  const pane = useRef<HTMLDivElement>(null);
  const top = useRef(left?.top ?? 0);
  useEffect(() => {
    if (kept && threads) kept.current = { threads, month, project, days: span, sort, chosen, top: top.current };
  }, [kept, threads, month, project, span, sort, chosen]);
  const read = !!threads;
  useLayoutEffect(() => {
    if (!read) return;
    if (pane.current) pane.current.scrollTop = top.current;
    if (first === undefined) return;
    // Asked for one receipt: its row is in view and in focus, so the arrows go on from it.
    const row = pane.current?.querySelector<HTMLElement>("button.rrow[aria-current]");
    row?.scrollIntoView?.({ block: "nearest" });
    if (window.matchMedia?.(STACKED).matches) document.querySelector(".receipts .rpane")?.scrollIntoView?.();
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
    setSpan(null);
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
              oneOf: true,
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
            <dt>Saved</dt>
            <dd>{formatCost(Math.max(0, summary.saved))}</dd>
            <dd className="s">
              {baselines.size === 1
                ? [...baselines][0] === "Claude"
                  ? "An estimate, against every step on Claude's Balanced stack"
                  : `An estimate, against every step on ${[...baselines][0]}`
                : "An estimate, against every step on its thread's Plan model"}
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

        <DailyChart days={days} month={shown} span={span} onSpan={setSpan} />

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
            <SortHead name="Started" by="started" className="on" sort={sort} onSort={setSort} />
            <span role="columnheader" className="models">Models</span>
            <span role="columnheader" className="oh">Outcome</span>
            <SortHead name="Cost" by="cost" className="n" sort={sort} onSort={setSort} />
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
              onClick={() => {
                setChosen(t.id);
                // In the smallest window the receipt stands under the list, so it's brought up.
                if (window.matchMedia?.(STACKED).matches)
                  requestAnimationFrame(() => document.querySelector(".receipts .rpane")?.scrollIntoView?.({ block: "nearest" }));
              }}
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
              <span role="cell" className="out">
                {/* The mark its tab and its row in the sidebar carry. */}
                <i aria-hidden="true">
                  <StateMark status={outcome(t)} waiting={asking?.has(t.id)} />
                </i>
                <span className={!asking?.has(t.id) && outcome(t) === "Failed" ? "bad" : undefined}>
                  {asking?.has(t.id) ? "Waiting for you" : outcome(t)}
                </span>
              </span>
              <span role="cell" className="n">
                {dollars(threadSpend(t), 3)}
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

/** What each day of the month cost, as bars, and under them what each week did. Pointing at one says its amount, and
 *  pressing it lists its threads alone, until it's pressed again. The bars are one stop for Tab, and so are the
 *  weeks; the arrow keys move along them. */
function DailyChart({
  days,
  month,
  span,
  onSpan,
}: {
  days: number[];
  month: string;
  span: DaySpan | null;
  onSpan: (span: DaySpan | null) => void;
}) {
  const [over, setPointed] = useState<DaySpan | null>(null);
  const pointed = over ?? span;
  const last = days.findLastIndex((cost) => cost > 0);
  const most = Math.max(...days);
  const [year, m] = month.split("-").map(Number);
  const dayName = (i: number) =>
    new Date(year, m - 1, i + 1).toLocaleDateString(locale(), { day: "numeric", month: "short" });
  const spanName = ({ from, to }: DaySpan) =>
    from === to
      ? dayName(from)
      : new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short" }).formatRange(
          new Date(year, m - 1, from + 1),
          new Date(year, m - 1, to + 1),
        );
  const costOf = ({ from, to }: DaySpan) => days.slice(from, to + 1).reduce((sum, cost) => sum + cost, 0);
  const same = (a: DaySpan | null, b: DaySpan) => a?.from === b.from && a.to === b.to;
  const weeks = weeksOf(month);
  const lastWeek = weeks.findLast((w) => costOf(w) > 0);
  const along = (e: KeyboardEvent<HTMLOListElement>) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    const all = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
    const next = by && all[all.indexOf(e.target as HTMLButtonElement) + by];
    if (!next) return;
    e.preventDefault();
    next.focus();
  };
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
            {spanName(pointed)} <span className="n">{formatCost(costOf(pointed))}</span>
          </>
        )}
        {span !== null && (
          <button type="button" className="link" onClick={() => onSpan(null)}>
            Show the whole month
          </button>
        )}
      </figcaption>
      <ol aria-label={`What each day of ${monthName(month)} cost`} onKeyDown={along}>
        {days.map((cost, i) => (
          <li
            key={i}
            aria-label={`${dayName(i)}: ${formatCost(cost)}`}
            data-day={span === null ? undefined : i >= span.from && i <= span.to ? "picked" : "off"}
            data-over={(over !== null && i >= over.from && i <= over.to) || undefined}
            onMouseEnter={() => setPointed({ from: i, to: i })}
          >
            {cost > 0 ? (
              <button
                type="button"
                aria-pressed={same(span, { from: i, to: i })}
                aria-label={`Only ${dayName(i)}, ${formatCost(cost)}`}
                tabIndex={i === (span?.from === span?.to ? (span?.from ?? last) : last) ? 0 : -1}
                onFocus={() => setPointed({ from: i, to: i })}
                onBlur={() => setPointed(null)}
                onClick={() => onSpan(same(span, { from: i, to: i }) ? null : { from: i, to: i })}
              >
                <span style={{ height: `${(cost / most) * 100}%` }} />
              </button>
            ) : (
              <span />
            )}
          </li>
        ))}
      </ol>
      <ol className="weeks" aria-label={`What each week of ${monthName(month)} cost`} onKeyDown={along}>
        {weeks.map((week) => {
          const cost = costOf(week);
          const says = (
            <>
              {/* The month is named over the page, and by the caption as the week is pointed at. */}
              <span>{week.from === week.to ? week.from + 1 : `${week.from + 1}–${week.to + 1}`}</span>
              <b>{cost > 0 ? formatCost(cost) : "–"}</b>
            </>
          );
          return (
            <li key={week.from} style={{ flexGrow: week.to - week.from + 1 }} data-short={week.to - week.from < 1 || undefined}>
              {cost > 0 ? (
                <button
                  type="button"
                  aria-pressed={same(span, week)}
                  aria-label={`Only ${spanName(week)}, ${formatCost(cost)}`}
                  title={`${spanName(week)}, ${formatCost(cost)}`}
                  tabIndex={same(span, week) || (week === lastWeek && !weeks.some((w) => same(span, w))) ? 0 : -1}
                  onMouseEnter={() => setPointed(week)}
                  onFocus={() => setPointed(week)}
                  onBlur={() => setPointed(null)}
                  onClick={() => onSpan(same(span, week) ? null : week)}
                >
                  {says}
                </button>
              ) : (
                <div aria-label={`${spanName(week)}: nothing`}>{says}</div>
              )}
            </li>
          );
        })}
      </ol>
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
      <h2 title={threadTitle(thread)}>{threadTitle(thread)}</h2>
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
        {/* To the same three places as the steps it adds up and its row in the list. */}
        <span className="n">{dollars(r.total, 3)}</span>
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
      <p className="meta how">
        <StateMark status={outcome(thread)} waiting={waiting} />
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

