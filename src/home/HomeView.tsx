import { useEffect, useState, type ReactNode } from "react";
import { labelOf, PROVIDER_NAMES, type ProviderId } from "../../runtime/src/models";
import type { Stack } from "../../runtime/src/stack";
import { useReaches } from "../stack/reach";
import { modelName } from "../thread/fold";
import {
  LEADS,
  readMessage,
  ROUTE_NAMES,
  routeMark,
  ROUTES,
  SEAT_NAMES,
  type Route,
  type RouteKind,
} from "../thread/route";
import type { LedgerThread } from "../bridge";
import { REPEATS, type Repeat, type Schedule } from "../schedule/schedule";
import { ClipIcon } from "../shell/ClipIcon";
import { SECTIONS } from "../shell/sections";
import { Composer } from "../shell/Composer";
import { below, Menu, SEPARATOR } from "../shell/Menu";
import type { SlashCommand } from "../shell/mention";
import { costSoFar, fileName } from "../thread/useThread";
import { TIERS, type Tier } from "../stack/tier";
import { priceLine, priceSays, type PriceGuess } from "../stack/price";
import { raceLabel, raceSays, raceTiers } from "../thread/race";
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
  /** The projects Shoji knows, latest first, for the project chip's menu. */
  projects?: string[];
  onChooseProject?: (repo: string) => void;
  /** A project's state in a few words, shown beside it in the chip's menu. */
  projectSays?: (repo: string) => string | undefined;
  /** Shows the open project's folder in the file manager. */
  onRevealProject?: (repo: string) => void;
  /** Takes a project off the chip's list; its threads stay. */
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
  price?: { of: (task: string, quick: boolean) => PriceGuess | null; most: number };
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
  /** What earlier races in this project say, shown beside the race chip once it's on. */
  raceHint?: string | null;
  /** Shoji picks the route from the words. Off, a task takes the full route unless the person picks another. */
  routeForMe?: boolean;
  /** The stack a new thread runs on at this tier, which the route names its lead seat's model from. */
  stack?: Stack;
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
  /** The project's threads that are running or wait for the person, latest first. */
  recent?: { thread: LedgerThread; status: string }[];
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
  /** What hangs from the box's lower edge: the stack drawer. */
  drawer?: ReactNode;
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
  raceHint,
  routeForMe = true,
  stack,
  onSchedule,
  onQueue,
  files,
  commands,
  threads,
  recent = [],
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
}: HomeViewProps) {
  // A starter task the person picked, put in the box.
  const [seed, setSeed] = useState<{ text: string; n: number } | null>(null);
  const offer = firstRun && repo && hasKey ? starters : [];
  const [choosing, setChoosing] = useState<{ x: number; y: number } | null>(null);
  // The chip's menu asks which project to take off the list on a second page, in the same place.
  const [removing, setRemoving] = useState<{ x: number; y: number } | null>(null);
  const others = projects.filter((p) => p !== repo);
  const [attached, setAttached] = useState<string[]>(draft?.attachments ?? []);
  const [from, setFrom] = useState(draft?.from);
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
  const [routeAt, setRouteAt] = useState<{ x: number; y: number } | null>(null);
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
  // What the task in the box is likely to cost; undefined when there's nothing to price.
  const priced = !!price && !repeat && typed.trim() !== "" && ["task", "quick", "led"].includes(route.kind);
  const guessed = priced ? price.of(typed, route.kind === "quick") : undefined;
  // A race runs the task on every tier up to the one chosen, so there's one only above Draft, for a full task.
  const [racing, setRacing] = useState(false);
  const racers = raceTiers(tier);
  const race = racing && !!onRace && !repeat && route.kind === "task" && racers.length > 0;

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
          sendAlso={
            <button
              type="button"
              className="also"
              aria-label="Schedule"
              aria-pressed={repeat !== null}
              title={repeat ? "Start it now instead" : "Run this task by itself on a schedule"}
              onClick={() => setRepeat(repeat ? null : "weekdays")}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="8" />
                <path d="M12 8v4l3 2" />
              </svg>
            </button>
          }
          above={
            repeat ? (
              <div className="repeat">
                <div className="seg" role="radiogroup" aria-label="Repeat">
                  {onQueue && (
                    <button
                      type="button"
                      role="radio"
                      aria-checked={repeat === "next"}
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
          {/* What the task is and where it goes, on a line of its own, so the box keeps one height whichever
              route it takes. Quality, the estimate and Send sit on the line under it. */}
          <div className={repeat ? "picks inline" : "picks"}>
            {!repeat && (
              <button
                type="button"
                className="chip icon"
                aria-label="Attach screenshots or files"
                title="Attach screenshots or files. You can also paste a screenshot."
                onClick={() => attach(onPickAttachments())}
              >
                <ClipIcon />
              </button>
            )}
            <button
              type="button"
              className="chip"
              title={repo ?? undefined}
              {...(others.length > 0 && onChooseProject && { "aria-haspopup": "menu" as const, "aria-expanded": !!choosing })}
              onClick={(e) =>
                others.length > 0 && onChooseProject
                  ? setChoosing(choosing ? null : below(e.currentTarget))
                  : onPickProject()
              }
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 6h6l2 2h10v11H3z" />
              </svg>
              {repo ? folderName(repo) : "Choose a project"}
            </button>
            {!repeat && stack && (
              <>
                <button
                  type="button"
                  className={picked ? "chip route" : "chip route guessed"}
                  aria-haspopup="menu"
                  aria-expanded={!!routeAt}
                  title={`${ROUTE_NAMES[route.kind].does}. Pick another route`}
                  onClick={(e) => setRouteAt(routeAt ? null : below(e.currentTarget))}
                >
                  {routeMark(route, stack)}
                  <svg viewBox="0 0 12 12" aria-hidden="true">
                    <path d="m3 4.5 3 3 3-3" />
                  </svg>
                </button>
                {routeAt && (
                  <Menu
                    at={routeAt}
                    label="Route this task"
                    items={ROUTES.home.map((kind) => ({
                      label: ROUTE_NAMES[kind].label,
                      hint: kind === route.kind ? "✓" : kind === "checks" ? "" : modelName(stack[LEADS[kind]].model),
                      run: () => setPicked(kind),
                    }))}
                    onClose={() => setRouteAt(null)}
                  />
                )}
              </>
            )}
            {!repeat && route.kind === "task" && onRace && racers.length > 0 && (
              <button
                type="button"
                className="chip"
                aria-pressed={race}
                onClick={() => setRacing(!racing)}
                title="Run this task on each tier at once. The cheapest that passes its checks and review wins, and the others stop once they can't."
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6 21V4M6 4h11l-2.5 4L17 12H6" />
                </svg>
                {raceLabel(racers)}
              </button>
            )}
            {!repeat && route.kind === "task" && !race && (
              <button
                type="button"
                className="chip"
                aria-pressed={planFirst}
                onClick={onTogglePlanFirst}
                title="Pause after the plan, to build it or change it first"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  {planFirst ? <path d="M5 12l5 5 9-10" /> : <path d="M6 12h12" />}
                </svg>
                Check the plan first
              </button>
            )}
          </div>
          <div className="seg" role="radiogroup" aria-label="Quality">
            {(Object.keys(TIERS) as Tier[]).map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={tier === id}
                title={TIERS[id].does}
                onClick={() => onTier(id)}
              >
                {TIERS[id].label}
              </button>
            ))}
          </div>
          {/* The price shows once there's a task in the box, for the routes that change the work. A race says which
              tier has been winning, and the most all its entrants can spend together. */}
          {race && (raceHint || priced) && (
            <span className="est" title={priced ? raceSays(price!.most, racers.length) : undefined}>
              {[raceHint, priced && priceLine(null, price!.most * racers.length)].filter(Boolean).join(" · ")}
            </span>
          )}
          {!race && guessed !== undefined && (
            <span className="est" title={priceSays(guessed, price!.most)}>
              {priceLine(guessed, price!.most)}
            </span>
          )}
        </Composer>
        {drawer}
        {choosing && onChooseProject && (
          <Menu
            at={choosing}
            label="Project"
            items={[
              ...projects.map((p) => {
                const note = p === repo ? undefined : projectSays?.(p);
                return {
                  label: folderName(p),
                  ...(p === repo && { hint: "✓" }),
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
            items={others.map((p) => ({ label: folderName(p), run: () => onRemoveProject(p) }))}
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
              ? `Your stack runs steps in ${PROVIDER_NAMES[unconnected]}, which Shoji can't find on this computer.`
              : unconnected === "chatgpt" || unconnected === "openrouter" || unconnected === "gemini"
                ? `Your stack uses ${PROVIDER_NAMES[unconnected]}'s models.`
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
        ) : null}
        {firstRun && repo && hasKey && !shown && (
          <section className="firstrun" aria-label="How Shoji works">
            <p>{SECTIONS.home.body}</p>
            <ul>
              <li>
                <kbd>@</kbd> mentions a file, so the plan reads it in full, or hands the task to one seat, as in{" "}
                <code>@plan on sonnet</code>.
              </li>
              <li>
                The chip under the box says which route Shoji will take: the full task, a quick change that skips the
                plan, or an answer that changes nothing. Pick another if it reads you wrong, or let a lead decide.
              </li>
              <li>
                <kbd>/</kbd> starts with one of the project's commands from <code>.claude/commands</code>.
              </li>
              <li>
                <b>Check the plan first</b> stops after the plan, so you can change it before anything is built.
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
        {recent.length > 0 && (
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
