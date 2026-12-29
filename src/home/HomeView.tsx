import { useEffect, useState, type ReactNode } from "react";
import { stop } from "../shell/focus";
import { labelOf, PROVIDER_NAMES, type ProviderId } from "../../runtime/src/models";
import type { Stack } from "../../runtime/src/stack";
import { useReaches } from "../stack/reach";
import {
  readMessage,
  ROUTE_NAMES,
  routeMark,
  SEAT_NAMES,
  type Route,
  type RouteKind,
} from "../thread/route";
import type { LedgerThread } from "../bridge";
import { REPEATS, type Repeat, type Schedule } from "../schedule/schedule";
import { ClipIcon } from "../shell/ClipIcon";
import { SECTIONS } from "../shell/sections";
import { Composer } from "../shell/Composer";
import { below, Menu, SEPARATOR, type MenuAt } from "../shell/Menu";
import { qualityGroup, routeGroup, routeSays, SendMenu } from "../shell/SendMenu";
import type { SlashCommand } from "../shell/mention";
import { costSoFar, fileName } from "../thread/useThread";
import { OWN_STACK } from "../stack/pick";
import { TIERS, type Tier } from "../stack/tier";
import { priceLine, priceSays, type PriceGuess } from "../stack/price";
import { raceLabel, raceSays } from "../thread/race";
import { formatCost } from "../thread/fold";
import { threadTitle } from "../thread/title";

/** A task brought back to Home: one to edit and start again, or a new one that carries on a committed thread. */
export interface HomeDraft {
  task: string;
  attachments: string[];
  /** The committed thread a new one carries on from: its branch, and its name to show. */
  from?: { branch: string; title: string };
}

interface HomeViewProps {
  repo: string | null;
  hasKey: boolean;
  /** The provider the stack needs that isn't connected, when one isn't. */
  unconnected?: ProviderId;
  onPickProject: () => void;
  /** The projects Shoji knows, latest first, for the project menu. */
  projects?: string[];
  onChooseProject?: (repo: string) => void;
  /** A project's state in a few words, shown beside it in the menu. */
  projectSays?: (repo: string) => string | undefined;
  /** Shows the open project's folder in the file manager. */
  onRevealProject?: (repo: string) => void;
  /** Takes a project off the menu's list; its threads stay. */
  onRemoveProject?: (repo: string) => void;
  onOpenSettings: () => void;
  /** New threads pause after the plan. */
  planFirst: boolean;
  onTogglePlanFirst: () => void;
  /** How much the task is worth, which moves the stack up or down for it. */
  tier: Tier;
  onTier: (tier: Tier) => void;
  /** What a task is likely to cost at this tier, from the person's own receipts, and the most its limit allows.
   *  Missing when costs are hidden. */
  price?: {
    of: (task: string, route: Route) => PriceGuess | null;
    /** Whether no step of it charges an API key. */
    free: (route: Route) => boolean;
    most: number;
  };
  /** Why the last task couldn't start in this folder, if it couldn't. */
  problem?: string | null;
  /** Asks for screenshots or files to attach, and resolves to their paths. */
  onPickAttachments: () => Promise<string[]>;
  /** Keeps a pasted image as a file, and resolves to its path. */
  onSavePasted: (image: File) => Promise<string>;
  /** Starts a thread. Resolves to false when the task didn't start, so the composer keeps it and its files. With
   *  `from`, the new thread starts from that branch. `route` is how its first run goes: the full route, a quick
   *  change, or an answer, with a model the person named for it. */
  onStart: (
    task: string,
    attachments: string[],
    from?: string,
    route?: Route,
  ) => void | boolean | Promise<void | boolean>;
  /** Runs the task on each tier from Draft up to the one chosen, each in its own thread. Resolves to false
   *  when it didn't start. */
  onRace?: (task: string, attachments: string[], from?: string) => void | boolean | Promise<void | boolean>;
  /** What earlier races in this project say, shown beside Send once a race is on. */
  /** The qualities a race would run the task on, cheapest first; fewer than two is no race. */
  racers?: Tier[];
  raceHint?: string | null;
  /** Shoji picks the route from the words. Off, a task takes the full route unless the person picks another. */
  routeForMe?: boolean;
  /** The stack a new thread runs on at this tier, which the route names its lead seat's model from. */
  stack?: Stack;
  /** The stack picked for new threads before the tier moves it, which the menu names each tier's builder from. */
  base?: Stack;
  /** What that stack is called: "Your stack", or what was picked in its place. */
  baseName?: string;
  /** What the box starts with, when a task was brought back to it. */
  draft?: HomeDraft | null;
  /** Saves the task to run by itself on a schedule. */
  onSchedule: (task: string, when: Pick<Schedule, "repeat" | "time" | "day">) => void;
  /** Puts the task in line, to start once nothing else runs. */
  onQueue?: (task: string) => void;
  /** The project's files, which the task can mention with @. */
  files: string[];
  /** The commands a task can start with, after a /. */
  commands: SlashCommand[];
  /** Earlier threads a task can mention with @, to carry their plan and review into it. */
  threads?: { id: number; title: string }[];
  /** Every project's threads that are running or wait for the person, as Agents lists them. */
  recent?: { thread: LedgerThread; status: string }[];
  /** The sidebar lists those threads beside this page, so it doesn't list them again. */
  listed?: boolean;
  /** What the threads open in this window have cost so far, by ledger id. */
  spent?: Map<number, number>;
  /** No thread has run yet, so Home says how Shoji works. */
  firstRun?: boolean;
  onOpenThread?: (thread: LedgerThread) => void;
  /** Opens Agents, where several threads that run or wait are looked after. */
  onOpenAgents?: () => void;
  showCosts?: boolean;
  /** What the page says above the box: Home's tagline, or what the Threads pane is for. */
  heading?: string;
  /** Tasks Scout's notes suggest for a first try in this project. */
  starters?: string[];
  /** What hangs from the box's lower edge: the stack drawer, for the route the task in the box will take. */
  drawer?: (route: Route, racers?: Tier[]) => ReactNode;
  /** What the box holds besides its words, kept here while the person is in another place. */
  kept?: { current: Pick<HomeDraft, "attachments" | "from"> | null };
}

/** What sending the task will do before Shoji next stops for the person, and what it leaves alone until then. */
function whatHappens(route: RouteKind | "race", planFirst: boolean, project: string, racers: string[] = []): string {
  if (route === "race") {
    const on = racers.length > 2 ? `${racers.slice(0, -1).join(", ")} and ${racers.at(-1)}` : racers.join(" and ");
    return `Builds it on ${on} at once, without stopping at the plan. The cheapest to pass its checks and review wins, and nothing is committed until you accept it.`;
  }
  if (route === "answer") return `Reads ${project} and answers. Nothing changes.`;
  if (route === "task" && planFirst) return `Stops once there's a plan. Nothing in ${project} changes until you say build it.`;
  const how = route === "quick" ? "Builds straight away, with no plan," : route === "led" ? "Works" : "Plans and builds without stopping,";
  return `${how} in its own copy of ${project}. Nothing is committed until you accept it.`;
}

/** Start: pick a project and describe a change. */
export function HomeView({
  repo,
  hasKey,
  unconnected,
  onPickProject,
  onOpenSettings,
  planFirst,
  onTogglePlanFirst,
  tier,
  onTier,
  price,
  problem,
  onPickAttachments,
  onSavePasted,
  onStart,
  onRace,
  racers = [],
  raceHint,
  routeForMe = true,
  stack,
  base,
  baseName = OWN_STACK,
  onSchedule,
  onQueue,
  files,
  commands,
  threads,
  recent = [],
  listed = false,
  spent,
  firstRun = false,
  onOpenThread = () => {},
  onOpenAgents,
  showCosts = true,
  draft,
  heading = "The right model for every step.",
  projects = [],
  onChooseProject,
  projectSays,
  onRevealProject,
  onRemoveProject,
  starters = [],
  drawer,
  kept,
}: HomeViewProps) {
  // A starter task the person picked, put in the box.
  const [seed, setSeed] = useState<{ text: string; n: number } | null>(null);
  const offer = firstRun && repo && hasKey ? starters : [];
  const [adding, setAdding] = useState<MenuAt | null>(null);
  const [choosing, setChoosing] = useState<MenuAt | null>(null);
  // The menu asks which project to take off the list on a second page, in the same place.
  const [removing, setRemoving] = useState<MenuAt | null>(null);
  const others = projects.filter((p) => p !== repo);
  const [attached, setAttached] = useState<string[]>(kept?.current?.attachments ?? draft?.attachments ?? []);
  const [from, setFrom] = useState(kept?.current ? kept.current.from : draft?.from);
  useEffect(() => {
    if (kept) kept.current = { attachments: attached, ...(from && { from }) };
  }, [kept, attached, from]);
  const [attachProblem, setAttachProblem] = useState<string | null>(null);
  const attach = async (paths: Promise<string[]>) => {
    try {
      const added = await paths;
      setAttached((now) => [...now, ...added.filter((path) => !now.includes(path))]);
      setAttachProblem(null);
    } catch (error) {
      setAttachProblem(String(error));
    }
  };
  const shown = problem ?? attachProblem;
  // What's in the box, and the route the person picked for it, which lasts until it's sent or the box is emptied.
  const reaches = useReaches();
  const [typed, setTyped] = useState("");
  const [picked, setPicked] = useState<RouteKind | null>(null);
  useEffect(() => {
    if (typed === "") setPicked(null);
  }, [typed]);
  const reading = readMessage(typed, { place: "home", can: () => false, reaches, noGuess: !routeForMe }, picked ?? undefined);
  const route: Route = "route" in reading ? reading.route : { kind: "task" };
  const seats = stack
    ? SEAT_NAMES.map((name) => ({ name, detail: `on ${labelOf(stack[name].model)}` }))
    : undefined;
  // Set while the task is to repeat rather than run once.
  const [repeat, setRepeat] = useState<Repeat | "next" | null>(null);
  const [time, setTime] = useState("09:00");
  const [day, setDay] = useState(() => new Date().getDay());
  const whose = baseName === OWN_STACK ? OWN_STACK : "The stack you picked";
  // What the task in the box is likely to cost; undefined when there's nothing to price.
  const priced = !!price && !repeat && typed.trim() !== "" && ["task", "quick", "led", "answer"].includes(route.kind);
  const guessed = priced ? price.of(typed, route) : undefined;
  const free = priced && price.free(route);
  // A race runs the task on every tier up to the one chosen, so there's one only above Draft, for a full task.
  const [racing, setRacing] = useState(false);
  // Words that read as a quick change don't undo a race the person asked for.
  const full = route.kind === "task" || (racing && route.kind === "quick" && picked === null);
  const race = racing && !!onRace && !repeat && full && racers.length > 0;

  return (
    <div className="home">
      <div className="hwrap">
        <h1 className="hello">{heading}</h1>
        <Composer
          key={seed?.n ?? 0}
          hero
          {...(offer[0] && { suggestion: offer[0] })}
          label="Task"
          placeholder={from ? "What should happen next?" : "Describe a change…"}
          initial={seed?.text ?? draft?.task}
          draft="task"
          autoFocus={!!draft || !!seed}
          blocked={!repo || !hasKey}
          files={files}
          onText={setTyped}
          {...(seats && { seats })}
          commands={commands}
          {...(threads && { threads })}
          onSend={async (task) => {
            if (repeat === "next") {
              onQueue?.(task);
              setRepeat(null);
              return;
            }
            if (repeat) {
              onSchedule(task, { repeat, time, day });
              setRepeat(null);
              return;
            }
            const said = readMessage(task, { place: "home", can: () => false, reaches, noGuess: !routeForMe }, picked ?? undefined);
            const route = "route" in said ? said.route : { kind: "task" as const };
            const text = "route" in said ? said.text : task;
            setPicked(null);
            const started = race ? await onRace!(text, attached, from?.branch) : await onStart(text, attached, from?.branch, route);
            if (started !== false) {
              setAttached([]);
              setFrom(undefined);
            }
            return started;
          }}
          onPasteImages={(images) => attach(Promise.all(images.map(onSavePasted)))}
          sendLabel={repeat === "next" ? "Put it in line" : repeat ? "Save to the schedule" : race ? "Start the race" : "Start now"}
          above={
            repeat ? (
              <div className="repeat">
                <div className="seg" role="radiogroup" aria-label="Repeat">
                  {onQueue && (
                    <button
                      type="button"
                      role="radio"
                      aria-checked={repeat === "next"}
                      tabIndex={stop(repeat === "next")}
                      title="Once, when no other thread is running"
                      onClick={() => setRepeat("next")}
                    >
                      Next in line
                    </button>
                  )}
                  {(Object.keys(REPEATS) as Repeat[]).map((id) => (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={repeat === id}
                      tabIndex={stop(repeat === id)}
                      onClick={() => setRepeat(id)}
                    >
                      {REPEATS[id]}
                    </button>
                  ))}
                </div>
                {repeat === "next" ? (
                  <span className="est">Starts when nothing else runs, within today's limit</span>
                ) : (
                  <>
                    {repeat === "week" && (
                      <select aria-label="Day" value={day} onChange={(e) => setDay(Number(e.target.value))}>
                        {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((name, i) => (
                          <option key={name} value={i}>
                            {name}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      type="time"
                      aria-label="Time"
                      value={time}
                      required
                      onChange={(e) => e.target.value && setTime(e.target.value)}
                    />
                    <span className="est">Runs by itself while Shoji is open</span>
                  </>
                )}
              </div>
            ) : (
              (attached.length > 0 || from) && (
                <div className="attached">
                  {from && (
                    <button
                      type="button"
                      className="chip"
                      title={`Starts from ${from.branch}. Remove to start from the project's last commit.`}
                      onClick={() => setFrom(undefined)}
                    >
                      Carries on “{from.title}”
                      <span className="x" aria-hidden="true">
                        ×
                      </span>
                    </button>
                  )}
                  {attached.map((path) => (
                    <button
                      key={path}
                      type="button"
                      className="chip"
                      title={`Remove ${fileName(path)}`}
                      onClick={() => setAttached((now) => now.filter((p) => p !== path))}
                    >
                      <ClipIcon />
                      {fileName(path)}
                      <span className="x" aria-hidden="true">
                        ×
                      </span>
                    </button>
                  ))}
                </div>
              )
            )
          }
        >
          {repeat ? (
            <button
              type="button"
              className="ctl icon"
              aria-label="Don't schedule it"
              title="Start it now instead"
              onClick={() => setRepeat(null)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          ) : (
            <>
              <button
                type="button"
                className="ctl icon"
                aria-label="More for this task"
                aria-haspopup="menu"
                aria-expanded={!!adding}
                title="Attach files, check the plan first, race or schedule. You can also paste a screenshot."
                onClick={(e) => setAdding(adding ? null : below(e.currentTarget))}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </button>
              {adding && (
                <Menu
                  at={adding}
                  label="More for this task"
                  items={[
                    { label: "Attach files…", run: () => attach(onPickAttachments()) },
                    { label: "Schedule…", run: () => setRepeat("weekdays") },
                    ...(route.kind === "task" ? [SEPARATOR] : []),
                    ...(route.kind === "task" && !race
                      ? [{ label: "Check the plan first", checked: planFirst, run: onTogglePlanFirst }]
                      : []),
                    ...(full && onRace && racers.length > 0
                      ? [{ label: raceLabel(racers), note: "Cheapest to pass wins", checked: race, run: () => setRacing(!racing) }]
                      : []),
                  ]}
                  onClose={() => setAdding(null)}
                />
              )}
            </>
          )}
          <button
            type="button"
            className="ctl"
            title={repo ?? undefined}
            {...(others.length > 0 && onChooseProject && { "aria-haspopup": "menu" as const, "aria-expanded": !!choosing })}
            onClick={(e) =>
              others.length > 0 && onChooseProject ? setChoosing(choosing ? null : below(e.currentTarget)) : onPickProject()
            }
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 6h6l2 2h10v11H3z" />
            </svg>
            {repo ? folderName(repo) : "Choose a project"}
            {others.length > 0 && onChooseProject && (
              <svg className="dn" viewBox="0 0 12 12" aria-hidden="true">
                <path d="m3 4.5 3 3 3-3" />
              </svg>
            )}
          </button>
          {/* A race runs the task more than once, so it's said in the box while it's on. */}
          {race && (
            <button
              type="button"
              className="chip"
              aria-pressed="true"
              onClick={() => setRacing(false)}
              title="Runs this task on each tier at once. The cheapest that passes its checks and review wins, and the others stop once they can't. Press to run it once."
            >
              {raceLabel(racers)}
              <span className="x" aria-hidden="true">
                ×
              </span>
            </button>
          )}
          <SendMenu
            says={[
              ...(!repeat && stack ? [routeSays(race ? { kind: "task" } : route)] : []),
              ...(race || route.kind === "answer" ? [] : [TIERS[tier].label]),
            ]}
            title={!repeat && stack ? `${routeMark(route, stack)}. ${ROUTE_NAMES[route.kind].does}` : TIERS[tier].does}
            picked={picked !== null}
            groups={[
              ...(race || (!repeat && route.kind === "answer") ? [] : [qualityGroup(base, tier, onTier, baseName)]),
              ...(!repeat && stack ? [routeGroup("home", race ? "task" : route.kind, setPicked)] : []),
            ]}
          />
          {/* The price shows once there's a task in the box, for the routes that change the work. A race says which
              tier has been winning, and the most all its entrants can spend together. */}
          {race && (raceHint || priced) && (
            <span className="est" title={priced ? (free ? priceSays(null, 0, { free }) : raceSays(price!.most, racers.length)) : undefined}>
              {[raceHint, priced && priceLine(null, price!.most * racers.length, free)].filter(Boolean).join(" · ")}
            </span>
          )}
          {!race && guessed !== undefined && (
            <span className="est" title={priceSays(guessed, price!.most, { free })}>
              {priceLine(guessed, price!.most, free)}
            </span>
          )}
        </Composer>
        {drawer?.(repeat || race ? { kind: "task" } : route, race ? racers : undefined)}
        {choosing && onChooseProject && (
          <Menu
            at={choosing}
            label="Project"
            items={[
              ...projects.map((p) => {
                const note = p === repo ? undefined : projectSays?.(p);
                return {
                  label: folderName(p),
                  checked: p === repo,
                  oneOf: true,
                  ...(note && { note }),
                  run: () => onChooseProject(p),
                };
              }),
              SEPARATOR,
              { label: "Open another folder…", run: onPickProject },
              ...(repo && onRevealProject ? [{ label: "Show in folder", run: () => onRevealProject(repo) }] : []),
              ...(others.length > 0 && onRemoveProject
                ? [{ label: "Remove from the list…", run: () => setRemoving(choosing) }]
                : []),
            ]}
            onClose={() => setChoosing(null)}
          />
        )}
        {removing && onRemoveProject && (
          <Menu
            at={removing}
            label="Remove from the list"
            items={[
              {
                group: "Remove which? Its threads stay",
                items: others.map((p) => ({ label: folderName(p), run: () => onRemoveProject(p) })),
              },
            ]}
            onClose={() => setRemoving(null)}
          />
        )}
        {shown ? (
          <p className="hint" role="alert">
            {shown}
          </p>
        ) : !hasKey ? (
          <p className="hint">
            {unconnected === "claude-code" || unconnected === "codex"
              ? `${whose} runs steps in ${PROVIDER_NAMES[unconnected]}, which Shoji can't find on this computer.`
              : unconnected === "chatgpt" || unconnected === "openrouter" || unconnected === "gemini"
                ? `${whose} uses ${PROVIDER_NAMES[unconnected]}'s models.`
                : `Shoji needs your ${PROVIDER_NAMES[unconnected ?? "anthropic"]} API key to run.`}{" "}
            <button type="button" className="link" onClick={onOpenSettings}>
              {unconnected === "claude-code" || unconnected === "codex"
                ? "Look again in Settings"
                : unconnected === "chatgpt"
                ? "Sign in with ChatGPT in Settings"
                : unconnected === "openrouter"
                  ? "Connect OpenRouter in Settings"
                  : unconnected === "gemini"
                    ? "Add a Gemini key in Settings"
                    : "Add it in Settings"}
            </button>
          </p>
        ) : !repo ? (
          <p className="hint">Choose a project folder. It must be a git repository.</p>
        ) : typed.trim() !== "" && repeat ? (
          <p className="hint">
            {repeat === "next" ? "Plans" : "Each run plans"} and builds without stopping, in its own copy of {folderName(repo)}
            {price ? `, and may spend up to ${formatCost(price.most)}` : ""}. Nothing is committed until you accept it.
          </p>
        ) : typed.trim() !== "" ? (
          <p className="hint">{whatHappens(race ? "race" : route.kind, planFirst, folderName(repo), racers.map((t) => TIERS[t].label))}</p>
        ) : null}
        {firstRun && repo && hasKey && !shown && (
          <section className="firstrun" aria-label="How Shoji works">
            <p>{SECTIONS.home.body}</p>
            <ul>
              <li>
                <kbd>@</kbd> names a file to read, <kbd>/</kbd> starts with one of the project's own commands.
              </li>
              <li>The words beside Send say how your task will run. Press them to change it.</li>
              <li>
                <b>Check the plan first</b> is on, under <kbd>+</kbd>: you see the plan before anything is built.
              </li>
              <li>Nothing is committed or pushed until you say so.</li>
            </ul>
            {offer.length > 0 && (
              <div className="starters">
                <h2 className="k">From Scout's read of the project</h2>
                {offer.map((task) => (
                  <button
                    key={task}
                    type="button"
                    className="chip"
                    onClick={() => setSeed((now) => ({ text: task, n: (now?.n ?? 0) + 1 }))}
                  >
                    {task}
                  </button>
                ))}
              </div>
            )}
          </section>
        )}
        {!listed && recent.length > 0 && (
          <section className="recent" aria-labelledby="recent-h">
            <h2 id="recent-h" className="k">
              Pick up where you left off
            </h2>
            <ul>
              {recent.length > 1 && onOpenAgents ? (
                <li>
                  <button type="button" onClick={onOpenAgents}>
                    <b>{waitingLine(recent)}</b>
                    <span className="meta">
                      <span>Open Agents to look after them</span>
                    </span>
                  </button>
                </li>
              ) : recent.map(({ thread, status }) => {
                const cost = costSoFar(thread, spent);
                return (
                  <li key={thread.id}>
                    <button type="button" onClick={() => onOpenThread(thread)}>
                      <b>{threadTitle(thread)}</b>
                      <span className="meta">
                        <span
                          className={status === "Running" ? "dot" : "dot ok"}
                          data-running={status === "Running" || undefined}
                          aria-hidden="true"
                        />
                        <span>{status}</span>
                        {thread.repo !== repo && <span>{folderName(thread.repo)}</span>}
                        {showCosts && cost > 0 && <span>{formatCost(cost)}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

/** How many of a project's threads wait for the person and how many run, in a few words. */
function waitingLine(recent: { status: string }[]): string {
  const running = recent.filter((r) => r.status === "Running").length;
  const waiting = recent.length - running;
  return [
    waiting && (waiting === 1 ? "1 thread needs you" : `${waiting} threads need you`),
    running && (waiting ? `${running} running` : running === 1 ? "1 thread running" : `${running} threads running`),
  ]
    .filter(Boolean)
    .join(", ");
}

export function folderName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}
