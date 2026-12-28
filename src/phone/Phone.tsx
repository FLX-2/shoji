import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { highlight, languageOf } from "../code/syntax";
import { type Look, lookVars } from "../look/look";
import { Mark, StateMark, Working } from "../shell/Mark";
import { Markdown } from "../thread/Markdown";
import { ask, key, type LinkState, Unpaired, useView } from "./link";
import type { PhoneAct, PhoneFile, PhoneList, PhoneMove, PhoneRow, PhoneThread, PhoneTurn } from "./wire";

/** Where the person is: the list, a thread, or one file it changed. Kept in the browser's history, so going back is the
 *  phone's own gesture. */
interface Place {
  thread?: number;
  file?: string;
}

const GROUPS: [PhoneRow["group"], string][] = [
  ["needs", "Needs you"],
  ["working", "Working"],
  ["settled", "Settled"],
];

const LOOK = "shoji.phone.look";
const prefers = (query: string) => matchMedia(`(prefers-${query})`).matches;

/** Wears the look the person chose on the computer. Match system follows the phone. */
function wear(look: Look) {
  const theme = look.theme === "system" ? (prefers("color-scheme: light") ? "light" : "dark") : look.theme;
  const motion = look.motion === "system" ? (prefers("reduced-motion: reduce") ? "reduced" : "full") : look.motion;
  const root = document.documentElement;
  Object.assign(root.dataset, {
    theme,
    motion,
    shade: theme === "dark" ? look.shadeDark : look.shadeLight,
    corners: look.corners,
    contrast: look.contrast,
  });
  root.removeAttribute("style");
  // A typeface installed on the computer isn't on the phone, which falls back to Shoji's own.
  for (const [name, value] of Object.entries(lookVars(look, theme))) root.style.setProperty(name, value);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", getComputedStyle(root).getPropertyValue("--z0").trim());
}

/** What a press led to, for the page to go on from. */
type Send = (what: { act: PhoneAct; text?: string } | { repo: string; task: string }) => Promise<boolean>;

export function Phone() {
  const [place, setPlace] = useState<Place>(() => (history.state as Place | null) ?? {});
  const [look, setLook] = useState<Look | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(LOOK) ?? "null");
    } catch {
      return null;
    }
  });
  const worn = JSON.stringify(look);
  useLayoutEffect(() => {
    if (!look) {
      document.documentElement.dataset.theme = "dark";
      return;
    }
    wear(look);
    try {
      localStorage.setItem(LOOK, worn);
    } catch {
      // It only saves a flash the next time.
    }
    const again = () => wear(look);
    const query = matchMedia("(prefers-color-scheme: light)");
    query.addEventListener("change", again);
    return () => query.removeEventListener("change", again);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worn]);
  useEffect(() => {
    const went = (e: PopStateEvent) => setPlace((e.state as Place | null) ?? {});
    window.addEventListener("popstate", went);
    return () => window.removeEventListener("popstate", went);
  }, []);
  const go = useCallback((to: Place) => {
    history.pushState(to, "");
    setPlace(to);
  }, []);
  // A link opened straight on a thread has no page of Shoji's behind it, so back goes to the list.
  const back = useCallback(() => {
    if (history.state) history.back();
    else setPlace({});
  }, []);

  const [list, setList] = useState<PhoneList | null>(null);
  const [thread, setThread] = useState<PhoneThread | null | undefined>(undefined);
  useEffect(() => setThread(undefined), [place.thread]);
  const at = place.thread;
  const state = useView(at === undefined ? { op: "list" } : { op: "thread", thread: at }, (answer) => {
    setLook(answer.look);
    if ("list" in answer) setList(answer.list);
    if ("thread" in answer) setThread(answer.thread);
  });
  // A thread's page says nothing of the others, so the count in the browser's tab is as the list last had it.
  const needs = list?.rows.filter((r) => r.group === "needs").length ?? 0;
  useEffect(() => {
    document.title = needs ? `(${needs}) Shoji` : "Shoji";
  }, [needs]);

  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    if (!problem) return;
    const timer = setTimeout(() => setProblem(null), 6000);
    return () => clearTimeout(timer);
  }, [problem]);
  // Something that could take the day past its limit, waiting for the person to say so.
  const [past, setPast] = useState<{ says: string; go: (yes: boolean) => void } | null>(null);

  /** Sends a press, and says whether it was done. */
  const send: Send = async (what) => {
    const once = async (over: boolean): Promise<boolean> => {
      const answer = await ask(
        "act" in what
          ? { op: "do", thread: at!, ...what, ...(over && { over }) }
          : { op: "start", ...what, ...(over && { over }) },
      );
      if (!answer || "stale" in answer) {
        setProblem(answer ? "Shoji was opened again on your computer. Try that once more." : "No answer yet. The list says if it went through.");
        return false;
      }
      if ("problem" in answer) {
        setProblem(answer.problem);
        return false;
      }
      if ("past" in answer) {
        const yes = await new Promise<boolean>((go) => setPast({ says: answer.past, go }));
        setPast(null);
        return yes && once(true);
      }
      if ("open" in answer && answer.open !== undefined) go({ thread: answer.open });
      return true;
    };
    try {
      return await once(false);
    } catch (error) {
      setProblem(error instanceof Unpaired ? "This code no longer works." : `Couldn't reach ${list?.computer ?? "your computer"}, so nothing was sent.`);
      return false;
    }
  };

  const screen = !key() || state === "unpaired" ? "unpaired" : at === undefined ? "list" : place.file ? "file" : "thread";
  return (
    <>
      {screen === "unpaired" ? (
        <Unpairing old={!!key()} />
      ) : screen === "list" ? (
        <List list={list} state={state} onOpen={(id) => go({ thread: id })} send={send} />
      ) : screen === "file" ? (
        <FilePage key={place.file} thread={at!} path={place.file!} onBack={back} />
      ) : (
        <ThreadPage
          key={at}
          thread={thread}
          title={list?.rows.find((r) => r.id === at)?.title}
          state={state}
          computer={list?.computer}
          onBack={back}
          onFile={(file) => go({ thread: at, file })}
          send={send}
        />
      )}
      {problem && (
        <p className="says" role="status">
          {problem}
        </p>
      )}
      {past && (
        <div className="scrim">
          <div className="sheet" role="alertdialog" aria-modal="true" aria-labelledby="past-h" aria-describedby="past-d">
            <h2 id="past-h">Past today's limit?</h2>
            <p id="past-d">{past.says}</p>
            <button type="button" className="btn" autoFocus onClick={() => past.go(false)}>
              Not now
            </button>
            <button type="button" className="btn solid" onClick={() => past.go(true)}>
              Start anyway
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function Unpairing({ old }: { old: boolean }) {
  return (
    <main className="blank">
      <Mark large />
      <h1>{old ? "This code no longer works" : "Open Shoji from its code"}</h1>
      <p>
        {old ? "A new one was made on your computer. " : ""}In Shoji on your computer, open Settings, then Phone, and point this
        phone's camera at the code there.
      </p>
    </main>
  );
}

/** Said over a page whose computer has gone quiet. What it last said stays readable under it. */
function Lost({ computer }: { computer?: string }) {
  return (
    <p className="lost" role="status">
      Can't reach {computer ?? "your computer"}. It may be asleep, on another network, or have Shoji closed. Trying again.
    </p>
  );
}

function List({ list, state, onOpen, send }: { list: PhoneList | null; state: LinkState; onOpen: (id: number) => void; send: Send }) {
  // Where the list was, for when the person comes back to it.
  const page = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    page.current!.scrollTop = Number(sessionStorage.getItem("shoji.top") ?? 0);
  }, [list === null]);
  return (
    <div className="page">
      <header>
        <h1 className="lockup">
          <Mark />
          shoji
        </h1>
        <span className="side">{list?.computer}</span>
      </header>
      {state === "lost" && <Lost computer={list?.computer} />}
      <main ref={page} onScroll={(e) => sessionStorage.setItem("shoji.top", String(e.currentTarget.scrollTop))}>
        {!list && state !== "lost" && <Reading />}
        {list && !list.rows.length && <p className="none">No threads yet. Say below what you'd like done, and it starts on your computer.</p>}
        {list &&
          GROUPS.map(([group, label]) => {
            const rows = list.rows.filter((r) => r.group === group);
            if (!rows.length) return null;
            return (
              <section key={group} aria-labelledby={`g-${group}`}>
                <h2 id={`g-${group}`}>{label}</h2>
                <ul>
                  {rows.map((row) => (
                    <li key={row.id}>
                      <button type="button" className="row" onClick={() => onOpen(row.id)}>
                        <b>{row.title}</b>
                        <span className="how">
                          <StateMark status={row.status} waiting={row.status === "Running" && row.group === "needs"} />
                          <span>{row.says}</span>
                        </span>
                        <span className="where">{row.project}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
      </main>
      {list && <NewTask list={list} send={send} />}
    </div>
  );
}

function NewTask({ list, send }: { list: PhoneList; send: Send }) {
  const [repo, setRepo] = useState<string | null>(null);
  const project = list.projects.find((p) => p.repo === repo) ?? list.projects[0];
  if (!project || list.cantStart)
    return list.today || list.cantStart ? (
      <footer className="foot">
        <p className="under">{list.cantStart ?? <Today today={list.today!} />}</p>
      </footer>
    ) : null;
  return (
    <Box
      says={`Start something in ${project.name}`}
      label="Start"
      onSend={(task) => send({ repo: project.repo, task })}
      under={(writing) => (
        <>
          {list.projects.length > 1 ? (
            <label className="pick">
              <span>{project.name}</span>
              <svg viewBox="0 0 12 12" aria-hidden="true">
                <path d="m3 4.5 3 3 3-3" />
              </svg>
              <select aria-label="Project" value={project.repo} onChange={(e) => setRepo(e.target.value)}>
                {list.projects.map((p) => (
                  <option key={p.repo} value={p.repo}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <span>{project.name}</span>
          )}
          {writing ? (
            <span>
              {list.planFirst ? "Plans first. " : ""}Up to {list.cap}
            </span>
          ) : (
            list.today && <Today today={list.today} />
          )}
        </>
      )}
    />
  );
}

const Today = ({ today }: { today: NonNullable<PhoneList["today"]> }) => (
  <span className="today">
    <b>{today.spent}</b> of {today.limit} today
  </span>
);

/** The box at the foot of a page. It grows with what's written, and keeps it until it has been sent. */
function Box({
  says,
  label = "Send",
  onSend,
  under,
}: {
  says: string;
  label?: string;
  onSend: (text: string) => Promise<boolean>;
  under?: (writing: boolean) => ReactNode;
}) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    el.style.height = "0";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);
  const go = async () => {
    if (!text.trim() || sending) return;
    setSending(true);
    if (await onSend(text.trim())) setText("");
    setSending(false);
  };
  return (
    <footer className="foot">
      <form
        className="box"
        onSubmit={(e) => {
          e.preventDefault();
          void go();
        }}
      >
        <textarea ref={box} rows={1} aria-label={says} placeholder={says} value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" aria-label={label} disabled={!text.trim() || sending}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 13V3.5M4 7.2 8 3.2l4 4" />
          </svg>
        </button>
      </form>
      {under && <p className="under">{under(!!text.trim())}</p>}
    </footer>
  );
}

const Back = ({ onBack, to }: { onBack: () => void; to: string }) => (
  <button type="button" className="back" aria-label={to} onClick={onBack}>
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M10 3 5 8l5 5" />
    </svg>
  </button>
);

const Reading = () => (
  <div className="reading" aria-label="Reading">
    <i />
    <i />
    <i />
  </div>
);

function ThreadPage({
  thread,
  title,
  state,
  computer,
  onBack,
  onFile,
  send,
}: {
  thread: PhoneThread | null | undefined;
  title?: string;
  state: LinkState;
  computer?: string;
  onBack: () => void;
  onFile: (path: string) => void;
  send: Send;
}) {
  // It opens at the end, where the work is, and stays there as more comes in unless the person has scrolled up.
  const page = useRef<HTMLElement>(null);
  const end = useRef(true);
  useLayoutEffect(() => {
    const el = page.current;
    if (el && end.current) el.scrollTop = el.scrollHeight;
  }, [thread]);
  const [sending, setSending] = useState<PhoneAct | null>(null);
  // A press waits for the page to change, so the button that was pressed can't be pressed again before it does.
  const stands = thread && `${thread.status}:${thread.turns.length}:${thread.asks?.what}`;
  useEffect(() => setSending(null), [stands]);
  const press = async (act: PhoneAct, text?: string) => {
    setSending(act);
    end.current = true;
    if (!(await send({ act, ...(text && { text }) }))) setSending(null);
  };
  return (
    <div className="page">
      <header>
        <Back onBack={onBack} to="All threads" />
        <h1>{thread?.title ?? title ?? ""}</h1>
        <span className="side">{thread?.money ? `${thread.money.spent} of ${thread.money.limit}` : thread?.project}</span>
      </header>
      {state === "lost" && <Lost computer={computer} />}
      <main
        ref={page}
        onScroll={(e) => {
          const el = e.currentTarget;
          end.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {thread === undefined && state !== "lost" && <Reading />}
        {thread === null && <p className="none">That thread isn't here any more.</p>}
        {thread && (
          <article>
            {thread.turns.map((turn, i) => (
              <Turn key={i} turn={turn} last={i === thread.turns.length - 1} waits={!!thread.asks} />
            ))}
            {thread.asks && (
              <section className="asks" aria-label={thread.asks.tool ? "Allow this tool?" : "Allow this command?"}>
                <h2>{thread.asks.tool ? `${thread.asks.step} wants to use a tool` : `${thread.asks.step} wants to run a command`}</h2>
                <pre>{thread.asks.what}</pre>
                {thread.asks.why && <p>{thread.asks.why}</p>}
                <div className="two">
                  <button type="button" className="btn" disabled={!!sending} onClick={() => press("refuse", thread.asks!.what)}>
                    Don't allow
                  </button>
                  <button type="button" className="btn solid" disabled={!!sending} onClick={() => press("allow", thread.asks!.what)}>
                    Allow once
                  </button>
                </div>
              </section>
            )}
            {thread.files && thread.files.length > 0 && (
              <ul className="files" aria-label="Files changed">
                {thread.files.map((file) => (
                  <li key={file.path}>
                    <button type="button" onClick={() => onFile(file.path)}>
                      <Path path={file.path} />
                      <span className="count">
                        {file.added > 0 && <i className="add">+{file.added}</i>}
                        {file.removed > 0 && <i className="del">−{file.removed}</i>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {!thread.running && thread.unheard && (
              <section className="asks">
                <h2>The run ended before it read this</h2>
                <p>{thread.unheard}</p>
                <button type="button" className="btn" disabled={!!sending} onClick={() => press("say", thread.unheard)}>
                  Send it now
                </button>
              </section>
            )}
            {thread.moves.length > 0 && (
              <div className="moves">
                {thread.moves.map((move: PhoneMove) => (
                  <button
                    key={move.act}
                    type="button"
                    className={move.lead ? "btn solid" : "btn"}
                    disabled={!!sending}
                    onClick={() => press(move.act)}
                  >
                    {move.label}
                  </button>
                ))}
              </div>
            )}
            {thread.running && !thread.asks && (
              <button type="button" className="btn quiet" disabled={!!sending || thread.status === "Stopping"} onClick={() => press("stop")}>
                {thread.status === "Stopping" ? "Stopping" : "Stop"}
              </button>
            )}
          </article>
        )}
      </main>
      {thread?.box && <Box says={thread.box} onSend={(text) => send({ act: "say", text })} />}
    </div>
  );
}

/** A file's path with its name in full: what's cut to fit is the folders before it. */
function Path({ path }: { path: string }) {
  const cut = path.lastIndexOf("/") + 1;
  return (
    <span className="path" title={path}>
      {cut > 0 && <span>{path.slice(0, cut)}</span>}
      <b>{path.slice(cut)}</b>
    </span>
  );
}

function Turn({ turn, last, waits }: { turn: PhoneTurn; last: boolean; waits: boolean }) {
  const [open, setOpen] = useState(false);
  const live = turn.steps.some((s) => s.state === "now");
  // A finished turn's steps fold into one line, as they do on the computer.
  const folds = !live && turn.steps.length > 1 && (!last || !!turn.said || !!turn.plan);
  return (
    <>
      <p className="ask">{turn.ask}</p>
      {turn.notes?.map((note, i) => (
        <p key={i} className="ask note">
          {note}
        </p>
      ))}
      {folds && (
        <button type="button" className="fold" aria-expanded={open} onClick={() => setOpen(!open)}>
          {turn.steps.length} steps
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <path d={open ? "m3 7.5 3-3 3 3" : "m4.5 3 3 3-3 3"} />
          </svg>
        </button>
      )}
      {(!folds || open) && (
        <ol className="steps">
          {turn.steps.map((step, i) => (
            <li key={i} data-state={step.state}>
              {step.state === "now" ? (
                <Working rest={waits} />
              ) : (
                <svg className="tick" viewBox="0 0 16 16" aria-hidden="true">
                  <path d={step.state === "done" ? "m3.5 8.5 3 3 6-7" : "M4.5 8h7"} />
                </svg>
              )}
              <span className="what">
                {step.says}
                {step.doing && <small>{step.doing}</small>}
              </span>
              <span className="on">{step.on}</span>
            </li>
          ))}
        </ol>
      )}
      {turn.plan && <Markdown className="told" text={turn.plan} />}
      {turn.said && <Markdown className="told" text={turn.said} />}
      {turn.review && last && (
        <section className="found">
          <h2>What the review asked for</h2>
          <Markdown className="told" text={turn.review} />
        </section>
      )}
      {turn.checks && last && (
        <ul className="checks" aria-label="Checks">
          {turn.checks.map((check) => (
            <li key={check.name}>
              <StateMark status={check.passed ? "Ready to accept" : "Failed"} label={check.passed ? "Passed" : "Failed"} />
              <code>{check.name}</code>
            </li>
          ))}
        </ul>
      )}
      {turn.end && (
        <p className="end">
          {turn.end.lead && <b>{turn.end.lead}</b>}
          {turn.end.text.slice(turn.end.lead.length)}
        </p>
      )}
    </>
  );
}

function FilePage({ thread, path, onBack }: { thread: number; path: string; onBack: () => void }) {
  const [file, setFile] = useState<PhoneFile | null | undefined>(undefined);
  const [lost, setLost] = useState(false);
  useEffect(() => {
    const stop = new AbortController();
    ask({ op: "file", thread, path }, stop.signal).then(
      (answer) => setFile(answer && "file" in answer ? answer.file : null),
      () => !stop.signal.aborted && setLost(true),
    );
    return () => stop.abort();
  }, [thread, path]);
  const language = languageOf(path);
  return (
    <div className="page">
      <header>
        <Back onBack={onBack} to="Back to the thread" />
        <h1 className="mono">
          <Path path={path} />
        </h1>
      </header>
      {lost && <Lost />}
      <main className="filepage">
        {file === undefined && !lost && <Reading />}
        {file === null && <p className="none">This file isn't in the change any more.</p>}
        {file?.binary && <p className="none">This isn't a text file, so there's nothing to read here.</p>}
        {file && (
          <div className="diff">
            {file.hunks.map((hunk, i) => (
              <div key={i} className="hunk">
                {hunk.lines.map((line, j) => (
                  <div key={j} className={`l ${line.kind}`}>
                    <span className="ln" aria-hidden="true">
                      {line.new ?? line.old}
                    </span>
                    <code>
                      {highlight(line.text, language).map((piece, k) =>
                        piece.kind === "plain" ? piece.text : <span key={k} className={`sy-${piece.kind}`}>{piece.text}</span>,
                      )}
                    </code>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
        {!!file?.left && <p className="none">{file.left} more lines are on your computer.</p>}
      </main>
    </div>
  );
}
