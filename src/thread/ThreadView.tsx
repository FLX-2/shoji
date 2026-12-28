import {
  createContext,
  Fragment,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type SetStateAction,
} from "react";
import type { ComparedPage } from "../../runtime/src/compare";
import type { CheckResult } from "../../runtime/src/events";
import {
  labelOf,
  shortName,
  type ModelId,
  MODELS,
  type ProviderId,
} from "../../runtime/src/models";
import { seatAgentLabel } from "../../runtime/src/agents";
import type { Stack } from "../../runtime/src/stack";
import type { Bridge, Pull, Pushed } from "../bridge";
import { mergeable, pullLine, pullNews, type PullNews } from "./pull";
import { CodeView, noDrafts, type CodeDrafts } from "../code/CodeView";
import { commentsNote, type LineComment } from "../code/comments";
import { useChanges, useScopes } from "../code/useChanges";
import { hasScopes, stillThere, UNCOMMITTED, type DiffScope } from "../code/scope";
import { createPortal } from "react-dom";
import { ClipIcon } from "../shell/ClipIcon";
import { ROLE_NAMES } from "../stack/lock";
import { opensAt, type HandOff, type Route } from "../stack/routes";
import { modelGroups } from "../stack/ModelPick";
import { useReaches } from "../stack/reach";
import { TIERS, type Tier } from "../stack/tier";
import { Composer } from "../shell/Composer";
import { Copy } from "../shell/Copy";
import { Menu, SEPARATOR, under, type MenuEntry } from "../shell/Menu";
import { qualityGroup, routeGroup, routeSays, SendMenu } from "../shell/SendMenu";
import { Working } from "../shell/Mark";
import type { SlashCommand } from "../shell/mention";
import {
  approves,
  checkingLabel,
  doingLabel,
  foldRun,
  formatCost,
  modelName,
  lookScore,
  reviewNotes,
  stepLabel,
  type TriedView,
  unseen,
  type Doing,
  type RunView,
  type StepView,
  type ToolUse,
} from "./fold";
import {
  readMessage,
  ROUTE_NAMES,
  routeMark,
  SEAT_NAMES,
  stackFor,
  type Move,
  type Place,
  type Route as MessageRoute,
  type RouteKind,
} from "./route";
import { AsideView } from "./AsideView";
import { PanelResizer, panelColumns, usePanelWidth } from "./PanelResizer";
import { Markdown, type Noting } from "./Markdown";
import { withNotes, type PlanNote } from "./planNotes";
import { PreviewView } from "./PreviewView";
import { clock, RunLog } from "./RunLog";
import { pickNote, type Picked } from "./pick";
import type { useTerminals } from "./useTerminals";
import { serverRunning, type Server } from "./useServers";
import { focusLost, land, stop } from "../shell/focus";
import { StateMark } from "../shell/Tabs";
import { RenameField } from "./ThreadList";
import { liveTitle } from "./title";
import { clearedNote, contextShare, contextTitle, tokensShort } from "./context";
import { noCharge, priceLine, priceSays, type PriceGuess } from "../stack/price";
import { riskOf, type Permission } from "../../runtime/src/risk";
import { outcomeLine, type RaceResult, type Standing } from "./race";
import { Arrivals, Arriving, travels, useArrived, useGlide, useSettled, useSlideOut } from "../look/motion";
import {
  fileName,
  isRunning,
  threadCost,
  type Redo,
  type Thread,
  type Turn,
} from "./useThread";

type Terminals = ReturnType<typeof useTerminals>;

// The terminal brings xterm with it, so it loads the first time a terminal opens.
const TerminalView = lazy(() =>
  import("./TerminalView").then((m) => ({ default: m.TerminalView })),
);

interface ThreadViewProps {
  bridge: Bridge;
  /** The race this thread is an entrant in: how each entrant stands, and the result once it's decided. */
  race?: { entrants: Standing[]; result?: RaceResult };
  /** Opens another thread, as an entrant of the same race. */
  onOpenThread?: (thread: number) => void;
  /** Set on a race's winner: throws away the other entrants' work. */
  onDiscardOthers?: () => void;
  /** The person is at this thread, so the keys are its. False for the other of two side by side. */
  active?: boolean;
  /** It shares the page with another thread, so its side panel lies over it. */
  tight?: boolean;
  /** The person opened this thread in place of another, so it swaps in with a short fade. */
  swap?: boolean;
  thread: Thread;
  /** Opens a bug report with what a failed run said filled in. */
  onReport?: (problem: string) => void;
  onStop: () => void;
  /** Sending returns, or resolves to, false when it was held back, which keeps what was written. `once` is a stack
   *  for that run alone, as when the person named a model for it. */
  onRequestChanges: (
    notes: string,
    once?: Stack,
  ) => void | boolean | Promise<void | boolean>;
  /** Runs the checks and Review on the work again. */
  onReviewAgain: (
    ask: string,
    once?: Stack,
  ) => void | boolean | Promise<void | boolean>;
  /** Runs the checks on the work as it is, calling no model. */
  onRunChecks: (ask: string) => void;
  /** Hands what the person wrote to the step that's working. */
  onSteer: (text: string) => void;
  /** Keeps a message to send once the run ends. */
  onQueue: (text: string) => void;
  /** Takes a queued message out of line, by its place, or all of them. */
  onUnqueue: (index?: number) => void;
  /** While a run works, Enter queues and Alt+Enter steers. */
  queueFirst: boolean;
  /** Shoji picks each message's route from its words. Off, a message takes the place's first route unless the
   *  person picks another. */
  routeForMe: boolean;
  /** Gives a thread that stopped at its limit more to spend, and carries on. */
  onKeepGoing: () => void;
  /** Gives a thread the review sent back more to spend, and works through the review's notes. */
  onFix: () => void;
  /** How much more Keep going and Fix it allow, in dollars. Sending from a thread that has spent its limit
   *  allows the same. */
  more: number;
  /** Starts the thread's task over again, as a new thread, when it ended before it had a plan. */
  onRetry: () => void;
  /** Brings the task and its files back to the new-task box, to change before starting again. */
  onEditTask: () => void;
  /** Picks the work up where a run stopped or broke off. */
  onResume: () => void;
  /** Where the thread can carry on when a free tier or plan ran out on a provider: others the person connected. */
  routesFor?: (limited: ProviderId) => Route[];
  /** Carries on with another route. `fresh` when the thread had no plan yet, so the task starts again on it. */
  onCarryOnWith?: (route: Route, fresh: boolean) => void;
  /** Starts a new thread from this one's committed branch. */
  onContinue: () => void;
  /** Builds the plan the person has read. */
  onBuild: () => void;
  /** The tier the thread's next run takes, or null when its stack is none of them. */
  tier?: Tier | null;
  /** The person's own stack, which the menu names each tier's builder from. */
  base?: Stack;
  /** Moves the thread's next runs to another tier. */
  onTier?: (tier: Tier) => void;
  /** Where the thread can be handed from its next run: the person's own stack and the presets their connections
   *  allow. Left out when there's nowhere else to go. */
  handOffs?: HandOff[];
  /** Who runs the thread now, as the person knows them. */
  runsOn?: string;
  /** Hands the thread's next runs to another stack. */
  onHandOff?: (to: HandOff) => void;
  /** What routing did for the thread, from the ledger: which model took each role, and what the same calls would
   *  have cost on the stack's Plan model alone. */
  routing?: { line: string; spent: number; oneModel: number; baseline: string };
  /** Opens the thread's receipt. */
  onViewReceipt?: () => void;
  /** Plans again from the person's notes on the plan. */
  onReplan: (
    notes: string,
    once?: Stack,
  ) => void | boolean | Promise<void | boolean>;
  /** Does a finished step of the latest work again on another model. */
  onRedo?: (role: Redo, model: ModelId) => void;
  /** Asks about the work on the side, in the panel's Ask: the answer changes nothing and stays out of the
   *  conversation, so it can go while a run works. Missing until the thread is in the ledger. */
  onAside?: (question: string) => void | boolean | Promise<void | boolean>;
  /** Most a question on the side may spend. */
  asideMost?: number;
  /** Asks about the work; the answer changes nothing. */
  onQuestion: (
    question: string,
    once?: Stack,
  ) => void | boolean | Promise<void | boolean>;
  onCommit: () => Promise<void>;
  /** Takes the last commit back, with its work waiting to be accepted again. */
  onUncommit?: () => Promise<void>;
  /** Rewinds the thread to the start of a turn: its files and the conversation go back to then. */
  onRewind?: (index: number) => Promise<void>;
  /** Pushes the committed branch and opens the page for a pull request. Only the person's button does. */
  onPush: () => Promise<Pushed>;
  /** The thread's pull request on GitHub, once Push opened it or Shoji found one, and what the person has dealt
   *  with on it. */
  pull?: Pull | null;
  pullSeen?: readonly string[];
  /** Makes the changes the pull request came back with. Only the person's button does. */
  onFixPull?: (news: PullNews) => void;
  /** Merges the pull request. Only the person's button does. */
  onMerge?: () => Promise<void>;
  onOpenPull?: () => void;
  /** The person's answer about a command the run wants; `always` allows it in this project from now on. */
  onAnswer: (command: string, allow: boolean, always: boolean) => Promise<void>;
  /** Has commands run on their own from now on, except the risky ones, and answers the one that waits, unless it's
   *  one of those. */
  onStopAsking?: (command: string) => Promise<void>;
  /** What the thread has cost, on the review bar. Off in Settings hides it. */
  showCosts: boolean;
  /** What a message on a route is likely to cost on this thread's stack, from the person's own receipts. Missing
   *  when costs are hidden. */
  priceOf?: (route: MessageRoute) => PriceGuess | null;
  /** How much runs without asking, from Settings, which says why a command still asks. */
  permission?: Permission;
  /** Where the project's dev server answers, for Preview. */
  previewUrl: string;
  /** The dev server Shoji started in this thread's copy, if it did. */
  server?: Server;
  /** The command that starts the project's dev server. */
  devCommand: string;
  onStartServer: (dir: string, command: string) => void;
  onStopServer: (dir: string) => void;
  /** The terminals Shoji opened, one for each thread's copy. */
  terminals: Terminals;
  /** Motion is off. */
  still: boolean;
  onPreviewUrl: (url: string) => void;
  /** The side panel opens by itself when Shoji edits a file or looks at a page, or a preview starts. */
  autoPanel: boolean;
  /** Long lines in Code go on under themselves. */
  wrapCode?: boolean;
  /** The thread's actions, once it's in the ledger: the same list as its row's menu. */
  menu?: MenuEntry[];
  /** The title bar's slot for the thread's own controls: its stage, its branch and actions, and the side panel's toggle. */
  bar?: HTMLElement | null;
  /** Set while the person edits the thread's name here, which is only when the sidebar, where it's named, is hidden. */
  renaming?: boolean;
  onRenamed?: (title: string | null) => void;
  /** How each thread was left, by ledger id, for this one to open as it was. */
  kept?: Map<number, ThreadKept>;
  /** The person put back or edited a file since the last review, which was then about other work. */
  handEdited?: boolean;
  onHandEdit?: () => void;
  /** Asked to open its side panel on a view, as from Agents on its changes. It's told once that has been done. */
  show?: Pane;
  onShown?: () => void;
}

/** The side panel's tabs. */
export type Pane = "code" | "preview" | "terminal" | "ask";

/** The side panel beside the conversation: whether it's open, and the tab it shows, kept while it's closed. */
interface Panel {
  open: boolean;
  tab: Pane;
  /** The work opened it, not the person, so it goes on following the work from tab to tab. */
  follows?: boolean;
}

const PANES: { id: Pane; label: string; key: string }[] = [
  { id: "code", label: "Code", key: "2" },
  { id: "preview", label: "Preview", key: "3" },
  { id: "terminal", label: "Terminal", key: "4" },
  { id: "ask", label: "Ask", key: "5" },
];

/** How the person left a thread, kept while they're in another place: the side panel with its file and view, the turn
 *  they closed it in, and how far up the conversation was, or null at its end. */
export interface ThreadKept {
  panel: Panel;
  closedIn: number;
  file: string | null;
  scope: DiffScope | null;
  top: { current: number | null };
  /** Comments waiting to go to Build, and what's half written in the panel: a file, a comment, a question. */
  comments: LineComment[];
  drafts: CodeDrafts & { ask: string };
  /** What the person opened or folded in the conversation, by turn and name. */
  folds: Map<string, boolean>;
  /** Whose terminal was on show: what Shoji ran, or the person's own shell. */
  termOf: "shoji" | "you";
}

/** Remembers what's opened in the conversation, for a turn to come back as it was left. */
const Folds = createContext<{ turn: number; at: Map<string, boolean> }>({ turn: 0, at: new Map() });

/** Below this width the side panel lies over the conversation, as in views.css. */
const NARROW = "(max-width: 1199px)";

function useNarrow(): boolean {
  const query = typeof window.matchMedia === "function" ? window.matchMedia(NARROW) : null;
  const [narrow, setNarrow] = useState(!!query?.matches);
  useEffect(() => {
    const now = typeof window.matchMedia === "function" ? window.matchMedia(NARROW) : null;
    const change = () => setNarrow(!!now?.matches);
    now?.addEventListener?.("change", change);
    return () => now?.removeEventListener?.("change", change);
  }, []);
  return narrow;
}
/** Everything a committed thread changed. */
const BRANCH: DiffScope = { kind: "branch" };
/** Before a thread is in the ledger, or once its work is thrown away, there is nothing to ask about on the side. */
const PANES_WITHOUT_ASK = PANES.filter((p) => p.id !== "ask");

const MAC = typeof navigator !== "undefined" && /Mac/.test(navigator.platform);
const SHORTCUT = MAC ? "⌘" : "Ctrl+";

/** A next step said in words, as the box names it before it's sent. */
const MOVE_NAMES: Record<Move, string> = {
  preview: "Run it in Preview",
  commit: "Accept and commit",
  push: "Push and open PR",
  build: "Build it",
  retry: "Try again",
  resume: "Keep going",
  "keep-going": "Keep going",
  fix: "Fix it",
};

/** The filled button's keys, which press it from the message box too. */
const LEAD_KEYS = {
  title: MAC ? "⌘ Enter" : "Ctrl Enter",
  "aria-keyshortcuts": MAC ? "Meta+Enter" : "Control+Enter",
};

/** A plain yes, with nothing asked for besides. */
const saysYes = (text: string) =>
  /^(y|yes|yep|yeah|ok|okay|sure|allow|allow it|go ahead|go on|do it|run it|fine)([,. ]+(please|allow it|go ahead|do it|run it|that's fine))?[.!]*$/i.test(text.trim());

/** Reads like a request put as a question, which Shoji answers rather than does. */
const ASKED_FOR = /^(can|could|would|will|should|shouldn'?t|couldn'?t|wouldn'?t|can'?t|how about|what about|what if|why not|why don'?t)\b/i;

/** The next steps said in words that start a run which spends. */
const SPENDS = new Set<Move>(["build", "retry", "resume", "keep-going", "fix"]);

const STATUS = {
  ready: "Ready to accept",
  "needs-work": "Needs work",
  stopped: "Stopped",
  failed: "Failed",
  planned: "Plan ready",
  answered: "Answered",
};

/** A thread: its Conversation, where each ask is followed by the steps that answered it,
 *  and its Code, the files it changed. */

export function ThreadView({
  bridge,
  bar,
  swap = false,
  thread,
  onReport,
  onStop,
  race,
  onOpenThread,
  onDiscardOthers,
  onRequestChanges,
  onReviewAgain,
  onRunChecks,
  onSteer,
  onQueue,
  onUnqueue,
  queueFirst,
  routeForMe,
  onKeepGoing,
  onFix,
  more,
  priceOf,
  onRetry,
  onEditTask,
  onResume,
  routesFor,
  onCarryOnWith,
  onContinue,
  onBuild,
  tier,
  base,
  onTier,
  handOffs,
  runsOn,
  onHandOff,
  routing,
  onViewReceipt,
  onReplan,
  onRedo,
  onQuestion,
  onAside,
  asideMost = 0,
  onCommit,
  onUncommit,
  onRewind,
  onPush,
  pull,
  pullSeen = [],
  onFixPull,
  onMerge,
  onOpenPull,
  onAnswer,
  onStopAsking,
  showCosts,
  permission,
  previewUrl,
  onPreviewUrl,
  server,
  devCommand,
  onStartServer,
  onStopServer,
  terminals,
  still,
  autoPanel,
  wrapCode = true,
  menu,
  renaming,
  onRenamed,
  kept,
  handEdited = false,
  onHandEdit,
  show,
  onShown,
  active = true,
  tight = false,
}: ThreadViewProps) {
  // How it was left, read once: from here on this view is what keeps it.
  const [left] = useState(() => (thread.id === undefined ? undefined : kept?.get(thread.id)));
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  // Held from the first render: a thread the person opened swaps in once, and later renders don't change that.
  const [swapped] = useState(swap);
  const title = liveTitle(thread);
  const last = thread.turns[thread.turns.length - 1];
  const running = isRunning(last);
  const runs = thread.turns.map((turn) => foldRun(turn.events));
  const lastRun = runs[runs.length - 1];
  // A question changes nothing, so where the thread stands comes from the last run that did the work.
  // One sent as a change can turn out to be a question too, and is answered without touching the work.
  const asks = (t: Turn) => t.kind === "question" || t.kind === "checks";
  const works = (t: Turn, i: number) => !asks(t) && runs[i].result?.status !== "answered";
  const workAt = thread.turns.some(works)
    ? thread.turns.findLastIndex(works)
    : thread.turns.findLastIndex((t) => !asks(t));
  const lastWork = workAt < 0 ? lastRun : runs[workAt];
  const workTurn = workAt < 0 ? last : thread.turns[workAt];
  // How the checks stand: as the last work left them, or as they came out when they were last run since.
  const lastChecks = (runs.slice(workAt + 1).findLast((run) => run.checked)?.checked ?? lastWork.result?.checks);
  // A finished step of the latest work can be done again on another model, until the work is accepted or thrown away.
  const redoable =
    !!onRedo &&
    !running &&
    thread.id !== undefined &&
    !thread.committed &&
    !thread.discarded;
  const status = lastWork.result?.status;
  const redoFor = (steps: StepView[], index: number): Redo | undefined => {
    const step = steps[index];
    if (step.running || step.unfinished) return undefined;
    // A new plan only while the plan waits: once it's built, the work came from it.
    if (step.name === "plan") return status === "planned" ? "plan" : undefined;
    if (status !== "ready" && status !== "needs-work") return undefined;
    // Building again starts from nothing, so only a run that built the whole plan, not changes on top of it.
    if (step.name === "build")
      return ["task", "build", "rebuild"].includes(workTurn.kind)
        ? "build"
        : undefined;
    if (step.name === "review")
      return steps.findLastIndex((s) => s.name === "review") === index
        ? "review"
        : undefined;
    return undefined;
  };
  const spent = threadCost(thread);
  // Where the thread's work is: its own copy of the project, or the project itself for an older thread. Once
  // the work is committed the copy is put away, and its branch holds the work.
  const place = thread.workdir ?? thread.repo;
  const putAway =
    (!!thread.workdir && !!thread.committed) || !!thread.discarded;
  // Where Preview's dev server and the terminal run: the thread's copy, or the project once the copy is put away.
  const here = putAway ? thread.repo : place;
  // Kept the same between draws, since the terminal is made again when they change.
  const { history: historyIn, follow: followIn } = terminals;
  const termHistory = useCallback(() => historyIn(here), [historyIn, here]);
  const termFollow = useCallback(
    (listen: (data: string) => void) => followIn(here, listen),
    [followIn, here],
  );
  // The composer stays under the conversation in every state: each message goes where its words send it, and
  // while a run works it reaches the step that's working, or waits for the run's end.
  // A change asked for after a question is work too, though no plan came before it.
  const hasWork = runs.some(
    (run) => run.result?.plan || run.result?.status === "ready" || run.result?.status === "needs-work",
  );
  // The box is open in every state of a thread, until its work is thrown away.
  const talking = !thread.discarded;
  // The project's files and commands, for @ and / in the composer.
  const [files, setFiles] = useState<string[]>([]);
  const [commands, setCommands] = useState<SlashCommand[]>([]);
  useEffect(() => {
    if (!talking) return;
    let current = true;
    bridge.projectFiles(putAway ? thread.repo : place).then(
      (list) => current && setFiles(list),
      () => {},
    );
    bridge.projectCommands(putAway ? thread.repo : place).then(
      (list) => current && setCommands(list),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [talking, bridge, place, putAway, thread.repo]);
  const scroller = useFollow(thread, left?.top.current ?? null);
  // The side panel with Code, Preview and Terminal. It opens on Code until another tab is picked.
  const [panel, setPanel] = useState<Panel>(left?.panel ?? { open: false, tab: "code" });
  // In a narrow window it lies over the conversation: one thing at a time, and Esc puts it away.
  const narrow = useNarrow() || tight;
  const over = narrow && panel.open;
  // The turn in which the person last closed the panel: until the next turn, it doesn't open by itself.
  const closedIn = useRef(left?.closedIn ?? -1);
  // The person opened the panel or another of its tabs, so the focus goes there, and back when it closes.
  const goIn = useRef(false);
  const cameFrom = useRef<Element | null>(null);
  const turnCount = thread.turns.length;
  const changePanel = useCallback(
    (change: SetStateAction<Panel>) =>
      setPanel((now) => {
        const next = typeof change === "function" ? change(now) : change;
        if (now.open && !next.open) closedIn.current = turnCount;
        if (next.open && (!now.open || next.tab !== now.tab)) {
          goIn.current = true;
          if (!now.open) cameFrom.current = document.activeElement;
        }
        return next;
      }),
    [turnCount],
  );
  // Ask goes to the ledger with the thread, so it's there once the thread has started, until its work is thrown away.
  const panes = onAside && thread.id !== undefined && !thread.discarded ? PANES : PANES_WITHOUT_ASK;
  const tab = panes.some((p) => p.id === panel.tab) ? panel.tab : "code";
  usePanelKeys(changePanel, panes, panel, active);
  const convo = useRef<HTMLDivElement>(null);
  const pane = useRef<HTMLElement>(null);
  // What finds the panel by name means the thread the person is at.
  const panelId = active ? "side-panel" : "side-panel-beside";
  useGlide(convo, `${panel.open && !narrow}:${tight}`, ".tcol");
  useSlideOut(pane, panel.open, `${thread.id}:${tight}`);
  // Beside another thread an open panel would cover this one, so it's put by, and comes back with the room.
  const putBy = useRef(false);
  useLayoutEffect(() => {
    if (!tight && !putBy.current) return;
    if (tight) putBy.current = panel.open;
    setPanel((now) => ({ ...now, open: !tight }));
    if (!tight) putBy.current = false;
  }, [tight]);
  useEffect(() => {
    if (panel.open) {
      if (!goIn.current) return;
      goIn.current = false;
      // The terminal takes the focus itself.
      if (tab !== "terminal" && !document.activeElement?.closest("#side-panel-view")) intoPanel(tab);
    } else if (cameFrom.current) {
      const back = cameFrom.current;
      cameFrom.current = null;
      if (!focusLost()) return;
      if (back instanceof HTMLElement && back.isConnected && back !== document.body) back.focus({ preventScroll: true });
      // What had it is gone, as See changes is while the panel shows them: the box is beside what comes next.
      else land();
    }
  }, [panel.open, tab]);
  // The arrow keys are going along the panel's tabs, so the shell leaves them the focus as they pass.
  const walking = useRef(false);
  const closePanel = useCallback(() => changePanel((now) => ({ ...now, open: false })), [changePanel]);
  useEffect(() => {
    if (!over || !active) return;
    const onKey = (e: KeyboardEvent) => {
      // What's half written in the panel is kept, so Esc closes it from there too. A comment on a line closes first.
      const at = e.target as HTMLElement;
      if (e.key !== "Escape" || e.defaultPrevented || at.closest?.(".terminal, .lc.draft")) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return;
      e.preventDefault();
      closePanel();
    };
    // Before the app's own Esc, which would stop the run.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [over, active, closePanel]);
  useEffect(() => {
    if (!show) return;
    changePanel({ open: true, tab: show });
    onShown?.();
  }, [show, onShown, changePanel]);
  // Pressing a next step often puts another in its place: Push and open PR stands where Accept and commit was. The
  // second half of a double press was meant for the first, so it mustn't press the one that took over.
  const stepped = useRef({ label: "", at: -Infinity });
  const tooSoon = (label: string) => label !== stepped.current.label && performance.now() - stepped.current.at < 500;
  // Ctrl+Enter (⌘Enter) presses the filled button, whatever it is just then. While something is written none is
  // filled, and the keys belong to the box.
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || !(MAC ? e.metaKey : e.ctrlKey) || e.shiftKey || e.altKey || e.repeat || e.isComposing) return;
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      const lead = convo.current?.querySelector<HTMLButtonElement>(":scope > .review .btn.solid:not(:disabled)");
      if (!lead) return;
      e.preventDefault();
      e.stopPropagation();
      if (tooSoon(lead.textContent ?? "")) return;
      lead.click();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active]);
  const [panelWidth, setPanelWidth] = usePanelWidth();
  // Held here so the chosen file outlives closing Code.
  const [chosenFile, setChosenFile] = useState<string | null>(left?.file ?? null);
  const openFile = (path: string) => {
    setChosenFile(path);
    changePanel({ open: true, tab: "code" });
  };
  // What the run working now has edited and looked at, for the panel to follow.
  const liveTools = running ? lastRun.steps.flatMap((s) => s.tools) : [];
  const liveEdits = liveTools
    .filter((t) => EDITS.has(t.tool))
    .map((t) => t.target);
  const liveLooks = liveTools.filter((t) => t.tool === "look_at_page").length;
  // Opens by itself while closed, and moves on with the work while nobody has picked a tab in it. A tab the person
  // chose is never pulled away, and it doesn't open again in a turn where they closed it.
  // Over the conversation it never opens by itself: it would cover what the person is reading.
  // Nor while the person writes: the box would move from under what they're typing.
  const typing = useRef(false);
  const holds = () => !panel.open && (narrow || typing.current);
  const follow = (tab: Pane, file?: string) => {
    if (holds() || !autoPanel || (panel.open && !panel.follows) || closedIn.current === turnCount) return;
    if (file) setChosenFile(file);
    setPanel({ open: true, tab, follows: true });
  };
  useOnRise(liveEdits.length, () =>
    follow("code", liveEdits[liveEdits.length - 1]),
  );
  useOnRise(liveLooks, () => follow("preview"));
  // Review using the app shows as it happens, each picture as it's taken.
  const liveTried = running ? lastRun.tried.length : 0;
  useOnRise(liveTried, () => {
    setCompareAsk({ turn: turnCount - 1, page: "live", tried: liveTried - 1, at: Date.now() });
    follow("preview");
  });
  // What Shoji ran in the latest turn that ran anything, for Terminal to show beside the person's own shell.
  const ranAt = runs.findLastIndex((run) => run.commands.length > 0);
  const ran = ranAt < 0 ? [] : runs[ranAt].commands;
  const oldFailures = thread.turns.flatMap((t) => t.events.flatMap((e) => (e.type === "baseline" ? e.failingBefore : [])));
  const going = running && lastRun.commands.at(-1)?.running ? lastRun.commands.length : 0;
  const [termOf, setTermOf] = useState<"shoji" | "you">(left?.termOf ?? "you");
  const openRuns = () => {
    setTermOf("shoji");
    changePanel({ open: true, tab: "terminal" });
  };
  // A test run that takes a moment shows live in Terminal. One that's over at once, such as a listing, doesn't.
  const followRun = useRef(() => {});
  followRun.current = () => {
    if (holds() || !autoPanel || (panel.open && !panel.follows) || closedIn.current === turnCount) return;
    setTermOf("shoji");
    follow("terminal");
  };
  useEffect(() => {
    if (!going) return;
    const shows = setTimeout(() => followRun.current(), SHOWS_AFTER);
    return () => clearTimeout(shows);
  }, [going]);
  // The before and after a run made of the pages it changed: the last work's, unless the person opened an
  // earlier turn's. A new turn starts from the last work again.
  const [compareAsk, setCompareAsk] = useState<{
    turn?: number;
    page: number | "live";
    /** One of the things Review did in the app, which shows instead of a page. */
    tried?: number;
    at: number;
  } | null>(null);
  useEffect(() => setCompareAsk(null), [turnCount]);
  const compareRun = runs[compareAsk?.turn ?? workAt];
  const compare =
    compareRun?.compare &&
    !compareRun.compare.running &&
    compareRun.compare.pages.length
      ? compareRun.compare
      : undefined;
  const showLive = () => setCompareAsk({ page: "live", at: Date.now() });
  const openCompare = (turn: number, page: number, tried?: number) => {
    setCompareAsk({ turn, page, ...(tried !== undefined && { tried }), at: Date.now() });
    changePanel({ open: true, tab: "preview" });
  };
  const serving = !!server?.url && serverRunning(server);
  // A comparison that just arrived shows by itself, on Preview: opening the panel when it's closed, or in it
  // when it's already on Preview. Another tab is left alone.
  const compared =
    running && lastRun.compare && !lastRun.compare.running
      ? lastRun.compare.pages.length
      : 0;
  useOnRise(compared, () => {
    if (
      holds() ||
      !autoPanel ||
      closedIn.current === turnCount ||
      (panel.open && !panel.follows && panel.tab !== "preview") ||
      // What Review did in the app is already on show there, and says more than the pages at rest.
      lastRun.tried.length > 0 ||
      // With no before to show, the running app says more.
      (serving && !lastRun.compare?.pages.some((p) => p.shots.some((shot) => shot.before)))
    )
      return;
    setCompareAsk({ turn: turnCount - 1, page: 0, at: Date.now() });
    setPanel((now) => ({ open: true, tab: "preview", follows: !now.open || now.follows }));
  });
  // A preview starting is something the person asked for, so it shows even over another tab. So does one that's
  // already up, when a run was asked to open it.
  const askedToOpen = !running && !!thread.turns.at(-1)?.events.some((e) => e.type === "preview");
  useOnRise(serving ? (askedToOpen ? 2 : 1) : 0, () => {
    showLive();
    if (autoPanel) setPanel({ open: true, tab: "preview" });
  });
  // A run that changed files ends on them: a panel that had moved on to Terminal by itself goes back to Code.
  const wasRunning = useRef(running);
  useEffect(() => {
    const ended = wasRunning.current && !running;
    wasRunning.current = running;
    if (!ended || !lastRun.steps.some((s) => s.tools.some((t) => EDITS.has(t.tool)))) return;
    setPanel((now) => (now.open && now.follows && now.tab === "terminal" ? { ...now, tab: "code" } : now));
    // It followed the last edit to get here. What's read now is read from the first file.
    if (panel.follows) setChosenFile(null);
  }, [running]);
  // Read the project again whenever a run ends or edits a file, or Code opens.
  const ended = thread.turns.filter((t) => t.exit || t.error).length;
  const codeOpen = panel.open && panel.tab === "code";
  const { changes, error, act } = useChanges(
    bridge,
    putAway ? null : place,
    `${ended}-${liveEdits.length}-${codeOpen}-${thread.committed}`,
  );
  const fileCount = changes?.files.length ?? 0;
  // Code can also show the last turn, the whole branch or one commit, for a thread with a copy of its own.
  // Until the person picks a view, it's what isn't committed, or the branch once everything is.
  const [scope, setScope] = useState<DiffScope | null>(left?.scope ?? null);
  const changeVersion = `${ended}-${liveEdits.length}-${codeOpen}-${thread.committed}`;
  const scopes = useScopes(bridge, thread.workdir && codeOpen && thread.id !== undefined ? thread.id : null, changeVersion);
  const shownScope =
    scope && stillThere(scope, scopes) ? scope : thread.committed && scopes?.commits.length ? BRANCH : UNCOMMITTED;
  // A committed thread's views are read when Code opens; until they are, there's nothing to say about its changes.
  const readingScopes = !!thread.committed && !!thread.workdir && codeOpen && scopes === null;
  const scoped = useChanges(bridge, null, changeVersion, shownScope, thread.id);
  // Comments on lines of the diff, kept across views until they go to Build.
  const [comments, setComments] = useState<LineComment[]>(left?.comments ?? []);
  const [folds] = useState(() => left?.folds ?? new Map<string, boolean>());
  const [drafts] = useState(() => left?.drafts ?? { ...noDrafts(), ask: "" });
  useEffect(() => {
    if (thread.id === undefined) return;
    kept?.set(thread.id, { panel, closedIn: closedIn.current, file: chosenFile, scope, top: scroller.top, comments, drafts, folds, termOf });
  }, [kept, thread.id, panel, chosenFile, scope, scroller.top, comments, drafts, folds, termOf]);
  // Settles once the project has been read, so what waits on it shows as it is when the thread opens.
  const settled = useSettled(changes !== null || error !== null);
  const [committing, setCommitting] = useState(false);
  const [push, setPush] = useState<
    { pushing: true } | { done: Pushed } | { error: string } | null
  >(null);
  const [commitError, setCommitError] = useState<string | null>(null);
  // A file edited by hand and not saved wouldn't be in the commit, so accepting shows it first.
  const [held, setHeld] = useState<string | null>(null);
  const [panelWriting, setPanelWriting] = useState(false);
  const holdsEdit = () => {
    const [path] = drafts.edits.keys();
    if (path === undefined) return false;
    setHeld(path);
    openFile(path);
    return true;
  };

  // Stopped at its limit, so the way on is more to spend.
  const stopped =
    lastWork.result?.status === "stopped" && !lastWork.result.limit;
  // A free tier or plan ran out, so the way on is another provider, or the same one once it opens again.
  const limited =
    !running &&
    !thread.committed &&
    !thread.discarded &&
    lastWork.result?.status === "stopped" &&
    !!lastWork.result.limit;
  const routes =
    limited && routesFor ? routesFor(lastWork.result!.limit!.provider) : [];
  // Paused after the plan, for the person to build it or ask for a different one.
  const planned = lastWork.result?.status === "planned";
  // The review sent it back. Fixing can't help a check whose program isn't on this computer.
  const fixable =
    lastWork.result?.status === "needs-work" &&
    !lastWork.result.checks.some((c) => c.missing);
  // The limit is spent. The thread isn't closed by that: what's sent next allows `more`, and says so.
  const spentOut = spent >= thread.cap || stopped;
  // The work can take changes: there is some, and it isn't committed.
  // Words at an ask that want to know something first, which isn't a no.
  const asksAtAsk = (text: string) => !!onAside && /\?\s*$/.test(text) && !thread.asides?.some(isRunning);
  const canChange = !running && !thread.committed && hasWork;
  const outcome = running
    ? undefined
    : lastWork.result
      ? lastWork.result.status
      : workTurn.stoppedByYou
        ? "stopped"
        : "failed";

  // Ended before there was a plan or any work, so there's nothing to carry on: the task can only start again.
  const retryable =
    !running &&
    !thread.committed &&
    !thread.discarded &&
    !hasWork &&
    !stopped &&
    outcome !== "answered";
  // Broke off or was stopped after the plan, or after earlier work: the work so far can be picked up.
  const resumable =
    !running &&
    !thread.committed &&
    !thread.discarded &&
    hasWork &&
    !planned &&
    !stopped &&
    !fixable &&
    (outcome === "failed" || outcome === "stopped");
  // A run that ended well arrives in reading order. One that went wrong is shown at once: warnings never move.
  const calm = outcome === "ready" || outcome === "planned" || outcome === "answered";

  const commit = () => {
    if (holdsEdit()) return;
    setCommitting(true);
    setCommitError(null);
    onCommit()
      .catch((e) => setCommitError(String(e)))
      .finally(() => setCommitting(false));
  };

  const uncommit = () => {
    setCommitting(true);
    setCommitError(null);
    onUncommit!()
      .catch((e) => setCommitError(String(e)))
      .finally(() => setCommitting(false));
  };

  const pushBranch = () => {
    setPush({ pushing: true });
    onPush().then(
      (done) => setPush({ done }),
      (e) => setPush({ error: String(e) }),
    );
  };

  // Editing from an earlier turn: sending rewinds the files and the conversation to its start, then sends.
  const [editing, setEditing] = useState<{ index: number; ask: string } | null>(null);
  const [rewindError, setRewindError] = useState<string | null>(null);
  const [resend, setResend] = useState<{ index: number; text: string } | null>(null);
  useEffect(() => setEditing(null), [thread.id]);
  const rewindable =
    !!onRewind && !running && !thread.committed && !thread.discarded && !!thread.workdir;

  // The pull request, and what came back on it that the person hasn't dealt with.
  const openPull = pull?.state === "open" ? pull : null;
  const news = pullNews(pull, pullSeen);
  const pullNeeds = news.failed.length + news.said.length > 0;
  // A commit made since the pull request's last push: its checks ran on older work, so it waits to be pushed.
  const unpushed = !!openPull && !!thread.committed && !openPull.head.startsWith(thread.committed);
  const [merging, setMerging] = useState<"merging" | string | null>(null);
  const mergePull = () => {
    if (!onMerge) return;
    setMerging("merging");
    onMerge().then(
      () => setMerging(null),
      (e) => setMerging(String(e)),
    );
  };
  // After a fix, accepting the work also pushes it, since the pull request is waiting for it.
  const commitAndPush = () => {
    if (holdsEdit()) return;
    setCommitting(true);
    setCommitError(null);
    onCommit()
      .then(() => {
        setCommitting(false);
        pushBranch();
      })
      .catch((e) => {
        setCommitError(String(e));
        setCommitting(false);
      });
  };

  const now = lastRun.steps.findLast((s) => s.running);
  // For the moment between two steps, the last one is still what's said to be going on, so no words flicker.
  const lately = now ?? (running ? lastRun.steps.at(-1) : undefined);

  // Notes the person leaves on lines of the plan that waits. They go to the planner with Plan again, and a new
  // turn starts them over.
  const [notes, setNotes] = useState<PlanNote[]>([]);
  const [noting, setNoting] = useState<string | null>(null);
  useEffect(() => {
    setNotes([]);
    setNoting(null);
  }, [thread.turns.length]);
  const planNoting: Noting | null =
    planned && !running
      ? {
          onNote: setNoting,
          marked: (quote) =>
            noting === quote || notes.some((n) => n.quote === quote),
          under: (quote) => {
            const mine = notes.filter((n) => n.quote === quote);
            if (!mine.length && noting !== quote) return null;
            return (
              <div className="notes">
                {mine.map((note, i) => (
                  <div key={i} className="note">
                    <span>{note.text}</span>
                    <button
                      type="button"
                      className="note-x"
                      aria-label={`Remove the note “${note.text}”`}
                      onClick={() =>
                        setNotes((all) => all.filter((n) => n !== note))
                      }
                    >
                      <svg viewBox="0 0 16 16" aria-hidden="true">
                        <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
                      </svg>
                    </button>
                  </div>
                ))}
                {noting === quote && (
                  <NoteBox
                    onKeep={(text) => {
                      setNotes((all) => [...all, { quote, text }]);
                      setNoting(null);
                    }}
                    onCancel={() => setNoting(null)}
                  />
                )}
              </div>
            );
          },
        }
      : null;
  /** Plans again from the notes on its lines, and whatever the person said with them. */
  const replanWithNotes = (said = "", once?: Stack) => {
    const sent = onReplan(withNotes(notes, said), once);
    setNotes([]);
    setNoting(null);
    return sent;
  };

  // Where the thread stands decides the routes a message can take.
  const where: Place = planned ? "planned" : hasWork ? "work" : "fresh";
  const reaches = useReaches();
  // What the person has written, and the route they picked for it, if they did. The pick lasts until it's sent.
  const [typed, setTyped] = useState("");
  typing.current = typed.trim() !== "";
  const [picked, setPicked] = useState<RouteKind | null>(null);
  useEffect(() => {
    if (typed === "") setPicked(null);
  }, [typed]);
  // A pick is for one message, and one sent from an empty box leaves no text to clear it.
  useEffect(() => {
    if (running) setPicked(null);
  }, [running]);
  const can = (move: Move): boolean => {
    switch (move) {
      case "preview":
        return !running && !thread.discarded;
      case "commit":
        return (
          !running && !thread.committed && !!thread.branch && fileCount > 0
        );
      case "push":
        return !running && !!thread.committed && !!thread.branch;
      case "build":
        return !running && planned;
      case "retry":
        return retryable;
      case "resume":
        return resumable;
      case "keep-going":
        return !running && stopped;
      case "fix":
        return !running && fixable;
    }
  };
  const readingOf = (text: string, pick?: RouteKind) =>
    readMessage(
      text,
      { place: where, can, reaches, noGuess: !routeForMe },
      pick,
    );
  const reading = readingOf(typed, picked ?? undefined);
  // Two picks beside Send need no words: Send does them from an empty box.
  const wordless =
    running || editing ? undefined : picked === "checks" ? "Run the tests" : picked === "review" ? "Review it again" : undefined;
  // Whether the quality bears on it: a commit, a push, a preview, an answer and the tests come out the same on any tier.
  const tiered =
    !thread.committed &&
    !!onTier &&
    ("move" in reading
      ? !["commit", "push", "preview"].includes(reading.move)
      : reading.route.kind !== "answer" && reading.route.kind !== "checks");
  const moves: Record<Move, () => void> = {
    // One that's up already is only shown, and with no command to start, Preview asks for it.
    preview: () => {
      changePanel({ open: true, tab: "preview" });
      showLive();
      if (devCommand && !serverRunning(server)) onStartServer(here, devCommand);
    },
    commit: () => commit(),
    push: () => pushBranch(),
    build: onBuild,
    retry: onRetry,
    resume: onResume,
    "keep-going": onKeepGoing,
    fix: onFix,
  };
  /** Sends a message where it goes: to a route, or as a next step said in words. */
  const say = (text: string, pick?: RouteKind) => {
    const said = readingOf(text, pick);
    if ("move" in said) {
      moves[said.move]();
      return;
    }
    const once = said.route.model
      ? stackFor(said.route, thread.stack)
      : undefined;
    switch (said.route.kind) {
      case "answer":
        return onQuestion(said.text, once);
      case "replan":
        return notes.length
          ? replanWithNotes(said.text, once)
          : onReplan(said.text, once);
      case "review":
        return onReviewAgain(said.text, once);
      case "checks":
        return onRunChecks(said.text);
      default:
        return onRequestChanges(said.text, once);
    }
  };
  // Once the rewound conversation shows, the edited message goes on as any other would.
  useEffect(() => {
    if (!resend || thread.turns.length !== resend.index) return;
    setResend(null);
    say(resend.text, picked ?? undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resend, thread.turns.length]);
  // The seats, as typing @ first in the box offers them, with the model each runs on in this thread.
  const seats = SEAT_NAMES.map((name) => ({
    name,
    detail: `on ${labelOf(thread.stack[name].model)}`,
  }));

  // The ways the work moves on from here, as buttons under the receipt. Once something is written, sending it is
  // the next move, so only Send is filled.
  const writing = typed.trim() !== "" || !!wordless;
  // The same goes for a file being edited beside the conversation, or a note for Build waiting there.
  const quiet = writing || panelWriting;
  const nextStep = (
    label: string,
    run: () => void,
    also: { key?: string; disabled?: boolean; lead?: boolean } = {},
  ) => (
      <button
        key={also.key ?? label}
        type="button"
        className={also.lead && !quiet ? "btn solid" : "btn"}
        onClick={(e) => {
          if (e.detail > 0 && tooSoon(label)) return;
          stepped.current = { label, at: performance.now() };
          run();
        }}
        disabled={also.disabled}
        {...(also.lead && !quiet && LEAD_KEYS)}
      >
        {label}
      </button>
    );
  // The way from the conversation to what changed, for as long as the panel isn't showing it.
  const canSee =
    !running && !thread.discarded && !codeOpen && (thread.committed ? !!thread.workdir && !!thread.branch : fileCount > 0);
  const see = canSee && nextStep("See changes", () => changePanel({ open: true, tab: "code" }));
  // Work that isn't ready is read before it's accepted, so there the changes come first.
  const unready = stopped || fixable || limited || retryable || resumable;
  const changedSince = handEdited && lastWork.result?.status === "ready";
  const stale = changedSince && fileCount > 0;
  // What the next run may take: the rest of the thread's limit, or as much again once that's spent.
  const allows = spentOut ? more : Math.max(0, thread.cap - spent);
  const nextSteps: ReactNode[] =
    running || thread.discarded
      ? []
      : thread.committed && openPull
        ? [
            ...(unpushed
              ? [
                  nextStep(push && "pushing" in push ? "Pushing…" : `Push to #${openPull.number}`, pushBranch, {
                    disabled: !!push && "pushing" in push,
                    lead: true,
                  }),
                ]
              : pullNeeds && onFixPull
                ? [nextStep("Fix it", () => onFixPull(news), { lead: true })]
                : mergeable(openPull, news) && onMerge
                  ? [
                      nextStep(merging === "merging" ? "Merging…" : `Merge pull request #${openPull.number}`, mergePull, {
                        disabled: merging === "merging",
                        lead: true,
                      }),
                    ]
                  : []),
            nextStep("Carry on in a new thread", onContinue),
          ]
      : thread.committed
        ? [
            ...(thread.branch && pull?.state !== "merged"
              ? [
                  nextStep(
                    push && "pushing" in push ? "Pushing…" : "Push and open PR",
                    pushBranch,
                    {
                      disabled: !!push && "pushing" in push,
                      lead: !(push && "done" in push),
                    },
                  ),
                ]
              : []),
            nextStep("Carry on in a new thread", onContinue),
          ]
        : planned
          ? notes.length
            ? [
                nextStep(
                  `Plan again with ${notes.length === 1 ? "1 note" : `${notes.length} notes`}, up to ${formatCost(allows)} more`,
                  () => replanWithNotes(),
                  {
                    lead: true,
                  },
                ),
                nextStep(`Build it as it is, up to ${formatCost(allows)} more`, onBuild),
              ]
            : [nextStep(`Build it, up to ${formatCost(allows)} more`, onBuild, { lead: true })]
          : [
              ...(limited && onCarryOnWith
                ? routes.map((route, i) =>
                    nextStep(
                      `Carry on with ${route.name}`,
                      () => onCarryOnWith(route, !hasWork),
                      {
                        key: route.name,
                        lead: i === 0,
                      },
                    ),
                  )
                : []),
              ...(retryable
                ? [
                    nextStep(limited ? "Try again" : `Try again, up to ${formatCost(thread.cap)}`, onRetry, {
                      lead: !(limited && routes.length),
                    }),
                    nextStep("Edit the task", onEditTask),
                  ]
                : []),
              ...(resumable
                ? [
                    nextStep(
                      // After a plan's own limit, dollars aren't what holds it back.
                      `Keep going${limited && !spentOut ? "" : `, up to ${formatCost(allows)} more`}`,
                      onResume,
                      {
                        lead: !(limited && routes.length),
                      },
                    ),
                  ]
                : []),
              ...(stopped
                ? [
                    nextStep(
                      `Keep going, up to ${formatCost(more)} more`,
                      onKeepGoing,
                      { lead: true },
                    ),
                  ]
                : []),
              ...(fixable
                ? [
                    nextStep(`Fix it, up to ${formatCost(allows)} more`, onFix, {
                      lead: true,
                    }),
                  ]
                : []),
              // The review and the checks were about the work before the person changed it.
              ...(stale
                ? [
                    nextStep(`Review again, up to ${formatCost(allows)} more`, () => onReviewAgain(CHANGED_SINCE), {
                      lead: true,
                    }),
                  ]
                : []),
              unready && see,
              // A failed run's one move is picking it up; committing what it left is a deliberate step in the
              // thread's menu.
              ...(thread.branch && fileCount > 0 && status !== "failed"
                ? [
                    nextStep(openPull ? `Commit and push to #${openPull.number}` : "Accept and commit", openPull ? commitAndPush : commit, {
                      disabled: committing,
                      // One lead per state: when the run can go on, going on leads and accepting waits beside it.
                      lead: !unready && !stale,
                    }),
                  ]
                : []),
              // It was answered, though it reads like something to do.
              ...(canChange && last.kind === "question" && ASKED_FOR.test(last.ask)
                ? [nextStep(`Do it as a change, up to ${formatCost(allows)} more`, () => onRequestChanges(last.ask))]
                : []),
            ];

  // Files the work changed that no edit names, as an install changes package.json.
  const alsoChanged = handEdited
    ? []
    : (changes?.files ?? [])
        .map((f) => f.path)
        .filter((path) => !runs.some((r) => r.steps.some((s) => s.tools.some((t) => EDITS.has(t.tool) && t.target === path))));

  // What the person wrote to the running step that no step has read yet, and what waits for the run to end.
  const steers = last?.steers ?? [];
  const waiting = running ? steers.slice(lastRun.heard) : [];
  const queued = thread.queued ?? [];
  /** Sends what waited for the run as one message, by the route its words take. */
  const sendQueued = () => {
    const text = queued.join("\n\n");
    onUnqueue();
    if (text) say(text);
  };
  // Once a run the person watched ends by itself, what they queued, and what they wrote too late for any step to
  // read, goes on as their next message. A run they stopped, or one that broke, keeps it in line for them to send.
  const watched = useRef<number | null>(null);
  if (running) watched.current = turnCount;
  const unheard = !running ? (lastRun.result?.unheard ?? []) : [];
  useEffect(() => {
    if (running || watched.current !== turnCount) return;
    watched.current = null;
    const ended = lastRun.result?.status;
    if (
      last?.stoppedByYou ||
      !ended ||
      ended === "failed" ||
      ended === "stopped"
    ) {
      unheard.forEach(onQueue);
      return;
    }
    if (!queued.length && !unheard.length) return;
    const text = [...unheard, ...queued].join("\n\n");
    onUnqueue();
    say(text);
    // Only the run's end sends; the rest is read as it stands then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, turnCount]);

  // Names what the stage line says, so a new say fades in and the same say stays put.
  const stageKey = running
    ? lastRun.asking
      ? "asking"
      : lastRun.compare?.running
        ? "comparing"
        : last.stoppedByYou
        ? "stopping"
        : now
          ? `step-${lastRun.steps.indexOf(now)}`
          : lastRun.checking
            ? "checking"
            : (lastRun.result?.status ?? (lately ? `step-${lastRun.steps.indexOf(lately)}` : "starting"))
    : thread.committed
      ? "committed"
      : changedSince
        ? "stale"
        : (lastWork.result?.status ?? (workTurn.stoppedByYou ? "stopped" : "failed"));
  const stageMoves = running && !!(lastRun.asking || lastRun.compare?.running || now || lastRun.checking);
  const stage = running ? (
    lastRun.asking ? (
      "Waiting for you"
    ) : lastRun.compare?.running ? (
      "Comparing before and after"
    ) : last.stoppedByYou ? (
      "Stopping"
    ) : now ? (
      <>
        {stepLabel(lastRun.steps, lastRun.steps.indexOf(now))}
        <span className="mn"> · {labelOf(now.model)}</span>
      </>
    ) : lastRun.checking ? (
      checkingLabel(lastRun.checking)
    ) : lastRun.result ? (
      STATUS[lastRun.result.status]
    ) : lately ? (
      <>
        {stepLabel(lastRun.steps, lastRun.steps.indexOf(lately))}
        <span className="mn"> · {labelOf(lately.model)}</span>
      </>
    ) : (
      "Starting"
    )
  ) : thread.committed ? (
    "Committed"
  ) : changedSince ? (
    "Changed since review"
  ) : lastWork.result ? (
    STATUS[lastWork.result.status]
  ) : workTurn.stoppedByYou ? (
    STATUS.stopped
  ) : (
    STATUS.failed
  );

  return (
    <Arrivals.Provider value={settled}>
    <section
      className="thread"
      // Beside a panel that lies over it, the conversation takes no presses: one there puts the panel away.
      onMouseDown={(e) => over && e.target === e.currentTarget && closePanel()}
      {...(panel.open &&
        panelWidth !== null && {
          style: { gridTemplateColumns: panelColumns(panelWidth) },
        })}
    >
      <div className="convo" inert={over} ref={convo}>
        <h1 className="sr">{title}</h1>
        {/* How a run ended or what it asks, said to a screen reader as it happens: the title bar and the buttons
            only show it. */}
        <span className="sr" aria-live="polite">
          {running
            ? lastRun.asking
              ? `${now ? ROLE_NAMES[now.role].label : "Shoji"} wants to ${lastRun.askingTool ? "use" : "run"} ${lastRun.asking}. ${MAC ? "Command" : "Control"} Enter allows it.`
              : ""
            : push && "done" in push
              ? pull
                ? `Pull request ${pull.number} is open.`
                : "Pushed."
              : typeof stage === "string"
                ? `${stage}.`
                : ""}
        </span>
        {renaming && onRenamed && (
          <div className="renaming">
            <RenameField value={title} onDone={onRenamed} />
          </div>
        )}
        {bar &&
          createPortal(
            <>
              <span
                className="stage"
                data-outcome={thread.committed && !running ? "committed" : outcome}
                data-asking={(running && lastRun.asking !== undefined) || undefined}
                data-running={running || undefined}
              >
                {/* The dot and its words change as one. Only a run's own moves fade in, never an outcome. */}
                <Arriving key={stageKey}>
                  {(arrived) => (
                    <span
                      className={arrived && stageMoves ? "said arrive" : "said"}
                      data-handoff={(arrived && stageKey.startsWith("step-") && stageKey !== "step-0") || undefined}
                    >
                      {/* Red only while this thread itself runs, whatever the others do. After that, its tab's mark. */}
                      {running && lastRun.asking === undefined ? (
                        <span className="dot live" aria-hidden="true" />
                      ) : (
                        <StateMark status={typeof stage === "string" ? stage : ""} waiting={running} />
                      )}
                      <span className="words">{stage}</span>
                    </span>
                  )}
                </Arriving>
              </span>
              {menu ? (
                <button
                  type="button"
                  className="branch"
                  aria-label="Thread actions"
                  aria-haspopup="menu"
                  aria-expanded={!!menuAt}
                  title={`${thread.branch ? `${fileName(thread.repo)}, on ${thread.branch}` : fileName(thread.repo)}\nRename, archive and the thread's other actions`}
                  onClick={(e) => setMenuAt(menuAt ? null : under(e.currentTarget))}
                >
                  {thread.branch && (
                    <>
                      <BranchIcon />
                      <span className="bname">{thread.branch}</span>
                    </>
                  )}
                  <svg className="chev" viewBox="0 0 12 12" aria-hidden="true">
                    <path d="m3 4.5 3 3 3-3" />
                  </svg>
                </button>
              ) : (
                thread.branch && (
                  <span className="branch" title={`${fileName(thread.repo)}, on ${thread.branch}`}>
                    <BranchIcon />
                    <span className="bname">{thread.branch}</span>
                  </span>
                )
              )}
              {menu && menuAt && (
                <Menu
                  at={menuAt}
                  label="Thread actions"
                  items={[
                    // Which project it's in, where the list isn't there to say.
                    { group: fileName(thread.repo), items: [] },
                    ...menu,
                    ...(!running && !thread.committed && !thread.discarded && status === "failed" && thread.branch && fileCount > 0
                      ? [
                          SEPARATOR,
                          {
                            label: "Commit anyway",
                            disabled: committing,
                            confirm: { ask: "The run failed. Commit what it changed?", yes: "Commit" },
                            run: commit,
                          },
                        ]
                      : []),
                  ]}
                  onClose={() => setMenuAt(null)}
                />
              )}
              <button
                type="button"
                className="ptoggle"
                aria-label="Side panel"
                aria-pressed={panel.open}
                aria-controls={panelId}
                title={
                  panel.open
                    ? `Close the side panel (${SHORTCUT}1)`
                    : panes.length > 3
                      ? `Open the side panel: Code, Preview, Terminal and Ask (${SHORTCUT}2 to 5)`
                      : `Open the side panel: Code, Preview and Terminal (${SHORTCUT}2 to 4)`
                }
                onClick={() => changePanel((now) => ({ ...now, open: !now.open }))}
              >
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <rect x="2" y="3" width="12" height="10" rx="1.5" />
                  <path d="M10 3v10" />
                </svg>
              </button>
            </>,
            bar,
          )}
        {race && (
          <RaceBar race={race} here={thread.id} onOpen={onOpenThread} onDiscardOthers={onDiscardOthers} />
        )}
        <div className="scroll" ref={scroller.ref}>
          <div className={swapped ? "tcol swap" : "tcol"}>
            <PlanNoting.Provider value={planNoting}>
              {thread.turns.map((turn, i) => (
                <Folds.Provider key={i} value={{ turn: i, at: folds }}>
                <TurnView
                  turn={turn}
                  run={runs[i]}
                  last={i === thread.turns.length - 1}
                  live={running && i === thread.turns.length - 1}
                  waiting={planned && i === thread.turns.length - 1}
                  open={i === workAt && !thread.committed && !thread.discarded}
                  committed={i === workAt && !!thread.committed}
                  {...(i === workAt && redoable && { redo: redoFor, onRedo })}
                  onOpenFile={openFile}
                  onCompare={(page) => openCompare(i, page)}
                  onTried={(tried) => openCompare(i, 0, tried)}
                  onReport={onReport}
                  onOpenRuns={ranAt === i ? openRuns : undefined}
                  {...(i === workAt && {
                    ending: {
                      spent: formatCost(spent),
                      cap: formatCost(thread.cap),
                      more: formatCost(stopped ? more : allows),
                      kept: fileCount > 0,
                      also: alsoChanged,
                      goesOn: resumable && !limited,
                      stale: changedSince,
                      ...(thread.workdir && { branch: thread.branch }),
                    },
                  })}
                  {...(rewindable &&
                    i > 0 &&
                    turn.entry !== undefined && {
                      onEditFrom: () => {
                        setRewindError(null);
                        setEditing({ index: i, ask: turn.ask });
                      },
                    })}
                />
                </Folds.Provider>
              ))}
            </PlanNoting.Provider>
          </div>
        </div>
        {running && scroller.away && (
          <button type="button" className="latest" onClick={scroller.toEnd}>
            Latest
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 3.5v9M4.5 9 8 12.5 11.5 9" />
            </svg>
          </button>
        )}

        {running && lastRun.asking && (
          <CommandAsk
            key={lastRun.asking}
            command={lastRun.asking}
            tool={!!lastRun.askingTool}
            {...(lastRun.askingWhy && { reason: lastRun.askingWhy })}
            quiet={quiet}
            step={now ? ROLE_NAMES[now.role].label : undefined}
            project={fileName(thread.repo)}
            copy={!!thread.workdir}
            {...(permission && { permission })}
            onAnswer={(allow, always) =>
              onAnswer(lastRun.asking!, allow, always)
            }
            {...(onStopAsking && { onStopAsking: () => onStopAsking(lastRun.asking!) })}
          />
        )}

        {!running && thread.discarded && (
          <div className="review">
            <span className="done">
              This thread's work was discarded. What it cost stays in Receipts.
            </span>
          </div>
        )}
        {!running && !thread.discarded && (
          <Arriving>
          {(arrived) => (
          <>
            {showCosts && spent > 0 && (
              <div className={arrived && calm ? "receipt arrive end i1" : "receipt"}>
                <div>
                  <span className="k">{planned ? "Spent so far" : "Spent"}</span>
                  <b>{formatCost(spent)}</b>
                </div>
                <div>
                  <span className="k">Limit</span>
                  <b>{formatCost(thread.cap)}</b>
                </div>
                {routing?.line && (thread.committed || (thread.branch && fileCount > 0)) && (
                  <div title={routing.line}>
                    <span className="k">
                      {routing.baseline === "Claude" ? "All on Claude" : `${routing.baseline} for every step`}
                    </span>
                    <b>about {formatCost(routing.oneModel)}</b>
                  </div>
                )}
                {onViewReceipt && (
                  <button type="button" className="link" onClick={onViewReceipt}>
                    View receipt
                  </button>
                )}
              </div>
            )}
            <div className={arrived && calm ? "review arrive end i2" : "review"}>
              {/* Before the buttons, so going back from the box reaches them first. */}
              {thread.committed && (
                <span className="done">
                  {pull ? (
                    <>
                      <button type="button" className="link" onClick={onOpenPull}>
                        Pull request #{pull.number}
                      </button>
                      {" · "}
                      {pullLine(pull, news).map((part, i) => (
                        <Fragment key={part.text}>
                          {i > 0 && ", "}
                          <span className={part.mark}>{part.text}</span>
                        </Fragment>
                      ))}
                    </>
                  ) : push && "done" in push ? (
                    <>
                      Pushed {thread.branch} to {push.done.remote}
                      {!push.done.url &&
                        ". Open a pull request for it on your git host"}
                    </>
                  ) : (
                    <>
                      <Copy text={thread.committed} what="the commit id">
                        <b>{thread.committed}</b>
                      </Copy>{" "}
                      on{" "}
                      {thread.branch && (
                        <Copy text={thread.branch} what="the branch name">
                          {thread.branch}
                        </Copy>
                      )}
                      {onUncommit && (
                        <button
                          type="button"
                          className="link undo"
                          title="Takes the commit back and keeps the work here, to accept again or change"
                          disabled={committing || (!!push && "pushing" in push)}
                          onClick={uncommit}
                        >
                          Undo the commit
                        </button>
                      )}
                    </>
                  )}
                </span>
              )}
              {nextSteps}
              {(thread.committed || planned || !unready) && see}
              {push && "error" in push && (
                <span className="err">{push.error}</span>
              )}
              {merging && merging !== "merging" && <span className="err">{merging}</span>}
              {held && <span className="err">Save your edit to {fileName(held)} first, or cancel it.</span>}
              {commitError && <span className="err">{commitError}</span>}
              <span className="sum">
                {dotted([
                  // The outcome says when they passed or failed. What it can't say is which failures aren't new.
                  !thread.committed && lastChecks?.some((c) => c.failedBefore) && checksSummary(lastChecks),
                  !thread.committed &&
                    spent >= thread.cap &&
                    `the ${formatCost(thread.cap)} limit is spent`,
                ])}
              </span>
            </div>
          </>
          )}
          </Arriving>
        )}

        {talking && (waiting.length > 0 || queued.length > 0) && (
          <div className="tray" aria-label="Your messages to this run">
            {waiting.map((text, i) => (
              <span key={`w${i}`} className="msg on" title={text}>
                {now ? `For ${ROLE_NAMES[now.role].label}` : "Waiting"}: “{text}
                ”
              </span>
            ))}
            {queued.map((text, i) => (
              <span key={`q${i}`} className="msg" title={text}>
                Next: “{text}”
                <button
                  type="button"
                  className="x"
                  aria-label={`Take “${text}” out of line`}
                  onClick={() => onUnqueue(i)}
                >
                  ×
                </button>
              </span>
            ))}
            {!running && queued.length > 0 && (
              <button type="button" className="chip" onClick={sendQueued}>
                Send {queued.length === 1 ? "it" : "them"} now
              </button>
            )}
          </div>
        )}

        {talking && (
          <Composer
            key={`${thread.id ?? "new"}${editing ? `-from-${editing.index}` : ""}`}
            {...(editing && { initial: editing.ask, autoFocus: true })}
            label="Message"
            placeholder={
              running
                ? lastRun.asking
                  ? "Answer above, or say no by writing what to do instead."
                  : lately
                  ? `Write to ${ROLE_NAMES[lately.role].label} while it works, or queue what's next.`
                  : "Write what's next. It's sent when this step can read it."
                : wordless
                  ? picked === "checks"
                    ? "Send runs the tests. There's nothing to write."
                    : "Send starts the review, or say what to look at first."
                : planned
                  ? "Change the plan, ask about it, or say build it…"
                  : "Ask, change something, or say what's next…"
            }
            {...(spentOut &&
              !running &&
              !("move" in reading ? !SPENDS.has(reading.move) : reading.route.kind === "checks") && {
                sendLabel: `Send, up to ${formatCost(more)} more`,
              })}
            {...(wordless && { wordless })}
            {...(editing && { onCancel: () => setEditing(null) })}
            onSend={(text) => {
              if (!editing || !onRewind) return say(text, picked ?? undefined);
              const { index } = editing;
              return onRewind(index).then(
                () => {
                  setEditing(null);
                  setResend({ index, text });
                  return true;
                },
                (e) => {
                  setRewindError(String(e));
                  return false;
                },
              );
            }}
            onText={setTyped}
            files={files}
            commands={commands}
            seats={seats}
            {...(thread.id !== undefined && !editing && { draft: `thread:${thread.id}` })}
            {...(running && {
              onStop,
              stopping: last.stoppedByYou,
              // What's written at an ask answers it: a plain yes allows it, a question is answered on the side while
              // the ask waits, and anything else is no, and this instead.
              onSteer: lastRun.asking
                ? (text: string) => {
                    if (asksAtAsk(text)) {
                      onAside?.(text);
                      return setPanel({ open: true, tab: "ask" });
                    }
                    const yes = saysYes(text);
                    if (!yes) onSteer(text);
                    onAnswer(lastRun.asking!, yes, false);
                  }
                : onSteer,
              onQueue,
              queueFirst: queueFirst && !lastRun.asking,
            })}
            above={
              editing ? (
                <div className="editing">
                  <span>
                    Editing from “{editing.ask.length > 60 ? `${editing.ask.slice(0, 59)}…` : editing.ask}”. Sending
                    puts the files and the conversation back to before it.
                  </span>
                  <button type="button" className="link" onClick={() => setEditing(null)}>
                    Cancel
                  </button>
                  {rewindError && <span className="err">{rewindError}</span>}
                </div>
              ) : undefined
            }
            rests={!running}
          >
            {running ? (
              <>
              <span className="runkeys">
                {lastRun.asking && !quiet && (
                  <>
                    <kbd>{MAC ? "⌘" : "Ctrl"} Enter</kbd> allows it
                  </>
                )}
                {/* An empty box at an ask has nothing to send, and its own words say what writing there does. */}
                {(!lastRun.asking || quiet) && (
                <>
                <kbd>Enter</kbd>{" "}
                {lastRun.asking
                  ? saysYes(typed)
                    ? "allows it"
                    : asksAtAsk(typed)
                      ? "asks on the side"
                      : "says no, and why"
                  : queueFirst
                  ? "queues for after"
                  : lately
                    ? `steers ${ROLE_NAMES[lately.role].label}`
                    : "steers"}
                {" · "}
                <kbd>{MAC ? "⌥" : "Alt"} Enter</kbd>{" "}
                {queueFirst && !lastRun.asking
                  ? lately
                    ? `steers ${ROLE_NAMES[lately.role].label}`
                    : "steers"
                  : "queues for after"}
                </>
                )}
              </span>
              {showCosts && spent > 0 && (
                <span className="est" title={`What this thread has cost so far. Shoji stops it before any call that could take it past ${formatCost(thread.cap)}.`}>
                  {formatCost(spent)} of {formatCost(thread.cap)}
                </span>
              )}
              </>
            ) : (
              <>
                <SendMenu
                  says={[
                    ...(typed !== "" || picked || !tiered
                      ? ["move" in reading ? MOVE_NAMES[reading.move] : routeSays(reading.route)]
                      : []),
                    ...(tiered ? [tier ? TIERS[tier].label : (runsOn ?? "Your pick")] : []),
                  ]}
                  title={
                    "move" in reading
                      ? "A next step, said in words"
                      : `${routeMark(reading.route, thread.stack)}. ${ROUTE_NAMES[reading.route.kind].does}`
                  }
                  picked={picked !== null}
                  groups={[
                    ...(tiered && onTier ? [qualityGroup(base, tier ?? null, onTier)] : []),
                    routeGroup(where, "route" in reading ? reading.route.kind : undefined, setPicked),
                    ...(tiered && onHandOff && handOffs?.length
                      ? [
                          {
                            group: "Runs on",
                            items: handOffs.map((to) => ({
                              label: to.name,
                              note: to.who,
                              checked: to.current,
                              run: () => onHandOff(to),
                            })),
                          },
                        ]
                      : []),
                  ]}
                />
                {"route" in reading && reading.route.kind === "answer" && spentOut ? (
                  // An answer costs a sliver, however little is left, and doesn't raise the thread's limit.
                  <span className="est">
                    {typed.trim() !== "" && priceOf ? priceLine(priceOf(reading.route), more, noCharge(thread.stack)) : `At most ${formatCost(more)}`}
                  </span>
                ) : "move" in reading && SPENDS.has(reading.move) ? (
                  // A second try is a thread of its own, with a limit of its own.
                  <span className="est">
                    {reading.move === "retry" ? `Up to ${formatCost(thread.cap)}` : `Up to ${formatCost(allows)} more`}
                  </span>
                ) : spentOut && !("move" in reading) && reading.route.kind !== "checks" ? (
                  <span className="est">Up to {formatCost(more)} more</span>
                ) : (
                  priceOf &&
                  !running &&
                  typed.trim() !== "" &&
                  "route" in reading &&
                  reading.route.kind !== "checks" && (
                    <span
                      className="est"
                      title={priceSays(priceOf(reading.route), Math.max(0, thread.cap - spent), {
                        what: "run",
                        runs: "messages like this",
                        free: noCharge(stackFor(reading.route, thread.stack)),
                      })}
                    >
                      {priceLine(
                        priceOf(reading.route),
                        Math.max(0, thread.cap - spent),
                        noCharge(stackFor(reading.route, thread.stack)),
                      )}
                    </span>
                  )
                )}
              </>
            )}
          </Composer>
        )}
      </div>
      {panel.open && (
        <Arriving>
          {(arrived) => (
            <aside ref={pane} className={arrived ? "tpane slide" : "tpane"} id={panelId} aria-label="Side panel">
              <PanelResizer width={panelWidth} onWidth={setPanelWidth} />
              <div className="tph solid">
                <div
                  className="seg"
                  role="tablist"
                  aria-label="Side panel"
                  onPointerDown={() => (walking.current = false)}
                  onBlur={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget)) walking.current = false;
                  }}
                  onKeyDown={(e) => {
                    walking.current = e.key === "ArrowLeft" || e.key === "ArrowRight";
                    // From Code's tab, ↑ and ↓ go into the list of changed files, which they step through.
                    if (tab !== "code" || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
                    const file = document.querySelector<HTMLElement>('#side-panel-view .fl[aria-current="true"]');
                    if (!file) return;
                    e.preventDefault();
                    file.focus();
                  }}
                >
                  {panes.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      role="tab"
                      aria-selected={tab === p.id}
                      tabIndex={stop(tab === p.id)}
                      aria-controls="side-panel-view"
                      title={`${p.label} (${SHORTCUT}${p.key})`}
                      onClick={() => changePanel({ open: true, tab: p.id })}
                    >
                      {p.label}
                      {p.id === "code" && fileCount > 0 && (
                        <span className="cnt">{count(fileCount, "file")}</span>
                      )}
                    </button>
                  ))}
                </div>
                {over && (
                  <button
                    type="button"
                    className="pclose"
                    aria-label="Close the side panel"
                    title="Close the side panel (Esc)"
                    onClick={closePanel}
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="m4.5 4.5 7 7M11.5 4.5l-7 7" />
                    </svg>
                  </button>
                )}
              </div>
              <div
                className="tpv"
                role="tabpanel"
                id={`${panelId}-view`}
                aria-label={panes.find((p) => p.id === tab)!.label}
              >
                {tab === "code" && (
                  <CodeView
                    wrap={wrapCode}
                    changes={readingScopes ? null : shownScope.kind === "uncommitted" ? changes : scoped.changes}
                    error={shownScope.kind === "uncommitted" ? error : scoped.error}
                    scope={shownScope}
                    {...(hasScopes(scopes) && { scopes, onScope: setScope })}
                    running={running}
                    {...(planned && { nothing: { title: "Nothing built yet", line: "The plan is waiting for you. What it changes will show here." } })}
                    {...(running && { nothing: { title: "No changes yet", line: "They show here as Build makes them." } })}
                    chosen={chosenFile}
                    onChoose={(path) => {
                      // A file picked while the work goes on is being read, so the panel stays on it.
                      setPanel({ open: true, tab: "code" });
                      setChosenFile(path);
                    }}
                    onAccept={(path) => act(bridge.acceptFile(place, path))}
                    onRevert={(path) => {
                      onHandEdit?.();
                      return act(bridge.revertFile(place, path));
                    }}
                    onRead={(path) => bridge.readFile(place, path)}
                    {...(!thread.committed && {
                      onSave: (path: string, text: string) => {
                        onHandEdit?.();
                        return act(bridge.writeFile(place, path, text));
                      },
                    })}
                    comments={comments}
                    drafts={drafts}
                    onWriting={setPanelWriting}
                    quiet={writing}
                    onDrafts={() => setHeld((path) => (path && drafts.edits.has(path) ? path : null))}
                    {...(canChange && { onComments: setComments })}
                    onSendComments={() => {
                      onRequestChanges(commentsNote(comments));
                      setComments([]);
                    }}
                  />
                )}

                {tab === "terminal" && ran.length > 0 && (
                  <div className="termof">
                    <div className="seg" role="radiogroup" aria-label="Whose terminal">
                      {(["shoji", "you"] as const).map((whose) => (
                        <button
                          key={whose}
                          type="button"
                          role="radio"
                          aria-checked={termOf === whose}
                          tabIndex={stop(termOf === whose)}
                          onClick={() => {
                            setTermOf(whose);
                            changePanel({ open: true, tab: "terminal" });
                          }}
                        >
                          {whose === "shoji" ? "What Shoji ran" : "Your shell"}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {tab === "terminal" && ran.length > 0 && termOf === "shoji" && <RunLog commands={ran} failedBefore={oldFailures} />}
                {tab === "terminal" && !(ran.length > 0 && termOf === "shoji") && (
                  <Suspense fallback={<div className="terminal" />}>
                    <TerminalView
                      session={terminals.sessions[here]}
                      history={termHistory}
                      follow={termFollow}
                      onOpen={(cols, rows) => terminals.open(here, cols, rows)}
                      onInput={(data) => terminals.write(here, data)}
                      onResize={(cols, rows) => terminals.resize(here, cols, rows)}
                      still={still}
                      passing={walking}
                    />
                  </Suspense>
                )}
                {tab === "preview" && (
                  <PreviewView
                    url={previewUrl}
                    onWriting={setPanelWriting}
                    quiet={writing}
                    onUrl={onPreviewUrl}
                    freshness={String(ended)}
                    server={server}
                    command={devCommand}
                    onStartServer={(command) => onStartServer(here, command)}
                    onStopServer={() => onStopServer(here)}
                    compare={compare}
                    tried={compareRun?.tried}
                    compareAsk={compareAsk}
                    readShot={bridge.readShot}
                    proxy={bridge.previewProxy}
                    {...(canChange && {
                      onPick: (picked: Picked, note: string) => onRequestChanges(pickNote(picked, note)),
                    })}
                  />
                )}
                {tab === "ask" && onAside && (
                  <AsideView asides={thread.asides ?? []} onAsk={onAside} draft={drafts} showCosts={showCosts} price={priceOf && priceLine(priceOf({ kind: "answer" }), asideMost, noCharge(thread.stack))} />
                )}
              </div>
            </aside>
          )}
        </Arriving>
      )}
    </section>
    </Arrivals.Provider>
  );
}

/** A run waiting for the person to allow a command beyond the project's checks. */
/** A command that only installs packages into the project. */
const installs = (command: string) =>
  /^(npm|pnpm|yarn|bun) (i|install|add)\b[^;&|<>`$]*$/.test(command.trim()) && !/\s(-g|--global|global)\b/.test(command);

function CommandAsk({
  command,
  tool,
  step,
  project,
  copy,
  reason,
  permission = "ask",
  quiet,
  onAnswer,
  onStopAsking,
}: {
  command: string;
  /** Why the step wants it, in its own words. */
  reason?: string;
  /** The permission in Settings, which says why this one still asks. */
  permission?: Permission;
  /** It's an MCP tool that may change something, rather than a command. */
  tool: boolean;
  step?: string;
  project: string;
  /** The thread works in its own copy of the project, so that's where the command runs. */
  copy: boolean;
  /** A message is being written, so sending it is the filled button. */
  quiet?: boolean;
  onAnswer: (allow: boolean, always: boolean) => Promise<void>;
  /** Has commands run on their own from now on, except the risky ones. */
  onStopAsking?: () => Promise<void>;
}) {
  const [sent, setSent] = useState(false);
  // Under Auto, only a command that looks risky asks, so the card says what about it.
  const risky = tool ? null : riskOf(command);
  const why =
    permission === "auto" && risky
      ? `Auto runs commands on its own, but this one ${risky}, so it waits for you.`
      : "";
  // What a no costs is said below; this is what a yes does, and whether it can be taken back.
  const after = !copy
    ? ""
    : installs(command)
      ? "It adds to the packages in that copy, and discarding the thread takes it out again."
      : "What it changes in that copy goes if you discard the thread. Anything outside it can't be undone from here.";
  const where = copy ? ` in the thread's own copy of ${project}` : "";
  const no = `If you don't allow it, ${step ?? "Shoji"} goes on without it.`;
  // An ask that came while the person watched rises in; one already waiting when the thread opens is just there.
  const arrived = useArrived();
  const answer = (allow: boolean, always = false) => {
    setSent(true);
    onAnswer(allow, always).catch(() => setSent(false));
  };
  return (
    <div
      className={arrived ? "review cmdask arrive" : "review cmdask"}
      role="alertdialog"
      aria-label={tool ? "Allow this tool?" : "Allow this command?"}
    >
      {tool ? (
        <p>
          {step ?? "Shoji"} wants to use <code>{command}</code> from an MCP
          server. Tools that only look run on their own; anything that could
          change something waits for you. {no}
        </p>
      ) : command.includes("\n") || command.length > 80 ? (
        <>
          <p>
            {step ?? "Shoji"} wants to run this command{where}. {why}
          </p>
          <pre className="cmd">{command}</pre>
        </>
      ) : (
        <p>
          {step ?? "Shoji"} wants to run <code>{command}</code>{where}. {why}
        </p>
      )}
      {reason && <p className="reason">{step ?? "Shoji"} says: “{reason}”</p>}
      {!tool && (
        <p className="after">
          {after} {no}
        </p>
      )}
      <button
        type="button"
        className={quiet ? "btn" : "btn solid"}
        onClick={() => answer(true)}
        disabled={sent}
      >
        Allow
      </button>
      <button
        type="button"
        className="btn"
        onClick={() => answer(false)}
        disabled={sent}
      >
        Don't allow
      </button>
      <button
        type="button"
        className="btn"
        title={`${tool ? "This tool" : "This exact command"} won't ask again in ${project}. Settings, Commands and tools lists what you've allowed.`}
        onClick={() => answer(true, true)}
        disabled={sent}
      >
        Always allow this in {project}
      </button>
      {!tool && permission === "ask" && onStopAsking && (
        <p className="stopask">
          <button
            type="button"
            className="link"
            disabled={sent}
            onClick={() => {
              // One that looks risky still waits for its own answer, with the reason.
              if (!risky) setSent(true);
              onStopAsking().catch(() => setSent(false));
            }}
          >
            Stop asking
          </button>{" "}
          and let commands run on their own, in every project. Ones that delete folders, push, publish or read secrets still ask.
        </p>
      )}
    </div>
  );
}

/** `waiting` marks the turn whose plan is waiting for the person, so the plan shows open. */
function TurnView({
  turn,
  run,
  live,
  waiting,
  committed,
  redo,
  onRedo,
  onOpenFile,
  onCompare,
  onTried,
  onReport,
  onEditFrom,
  onOpenRuns,
  ending,
  last,
  open,
}: {
  /** Opens Terminal on what Shoji ran, when that's this turn's commands. */
  onOpenRuns?: () => void;
  /** What to say about how it ended, for the turn whose work the person decides about. */
  ending?: Ending;
  /** What came out of this turn still waits for the person to accept it. */
  open: boolean;
  /** The thread's latest turn. */
  last: boolean;
  /** Puts this turn's ask in the box to edit; sending it rewinds the thread to before this turn. */
  onEditFrom?: () => void;
  turn: Turn;
  run: RunView;
  live: boolean;
  waiting: boolean;
  /** The work this turn left has been accepted. */
  committed: boolean;
  /** Opens a bug report with what a failed run said filled in. */
  onReport?: (problem: string) => void;
  /** Which role a step can be done again as, on another model, if it can. */
  redo?: (steps: StepView[], index: number) => Redo | undefined;
  onRedo?: (role: Redo, model: ModelId) => void;
  /** Opens the side panel on Code, at this file. */
  onOpenFile: (path: string) => void;
  /** Opens the side panel on Preview, comparing this run's page before and after. */
  onCompare: (page: number) => void;
  onTried: (tried: number) => void;
}) {
  // A finished turn folds its steps into one line, the route it took, and keeps what it said in view. The line
  // opens the steps again.
  const folds = useContext(Folds);
  const [unfolded, setUnfolded] = useState(folds.at.get(`${folds.turn}`) ?? false);
  // The latest turn stays open when it didn't come out well, so where it failed or what the review asked is in
  // view; earlier turns always fold.
  const settled =
    !live &&
    !waiting &&
    run.steps.length > 0 &&
    (!last || run.result?.status === "ready" || run.result?.status === "answered");
  const folded = settled && !unfolded;
  const said = folded ? saidOf(run.steps) : undefined;
  return (
    <OpenRuns.Provider value={onOpenRuns}>
      <div className="umsg">
        {turn.ask}
        {turn.attached && (
          <div className="attached">
            {turn.attached.map((name, i) => (
              <span key={i} className="chip">
                <ClipIcon />
                {name}
              </span>
            ))}
          </div>
        )}
      </div>
      {onEditFrom && (
        <button type="button" className="link rewind" onClick={onEditFrom}>
          Edit from here
        </button>
      )}
      <div className="amsg">
        <div className="bd">
          {settled && (
            <button
              type="button"
              className="route"
              aria-expanded={unfolded}
              title={unfolded ? "Fold the steps" : "Show the steps"}
              onClick={() => {
                folds.at.set(`${folds.turn}`, !unfolded);
                setUnfolded(!unfolded);
              }}
            >
              <span className="way">{routeOf(run.steps)}</span>
              <svg viewBox="0 0 12 12" aria-hidden="true">
                <path d={unfolded ? "m3 7.5 3-3 3 3" : "m4.5 3 3 3-3 3"} />
              </svg>
            </button>
          )}
          {said && <Markdown className="say" text={said} />}
          {folded && <Edited steps={run.steps} also={ending?.also ?? []} onOpenFile={onOpenFile} />}
          {folded && (run.tried.length > 0 || (run.compare && !run.compare.running)) && (
            <ol className="steps">
              {run.tried.length > 0 && <TriedRow tried={run.tried} onTried={onTried} />}
              {run.compare && !run.compare.running && <CompareRow compare={run.compare} live={false} onCompare={onCompare} />}
            </ol>
          )}
          {(run.steps.length > 0 || run.checked || (live && run.checking)) && !folded && (
            <ol className="steps">
              {run.steps.map((_, i) => (
                <StepRow
                  key={i}
                  steps={run.steps}
                  index={i}
                  live={live}
                  asking={live && run.asking !== undefined}
                  stopping={turn.stoppedByYou}
                  asksOnly={turn.kind === "question"}
                  stopsAtPlan={turn.stopsAtPlan}
                  failed={run.result?.status === "failed"}
                  showPlan={waiting}
                  {...(onRedo &&
                    redo?.(run.steps, i) && {
                      redo: redo(run.steps, i),
                      upTo: ending?.more,
                      onRedo,
                    })}
                  onOpenFile={onOpenFile}
                />
              ))}
              {live && run.checking && <CheckingRow checking={run.checking} />}
              {/* Between two steps nothing above is working, though the run is. */}
              {live && !run.checking && !run.compare?.running && !run.steps.some((s) => s.running) && (
                <li className="st now between">
                  <span className="c" aria-hidden="true">
                    <Working />
                  </span>
                  <div className="sb">
                    <div className="sl">Working</div>
                  </div>
                </li>
              )}
              {run.checked && (
                <li className="st done">
                  <span className="c" aria-hidden="true">
                    <Tick />
                  </span>
                  <div className="sb">
                    <div className="sl">Ran the checks</div>
                    {run.checked.length > 0 && (
                      <div className="work">
                        <Checks checks={run.checked} />
                      </div>
                    )}
                  </div>
                </li>
              )}
              {run.tried.length > 0 && !run.steps.some((s) => s.running && s.role === "review") && (
                <TriedRow tried={run.tried} onTried={onTried} />
              )}
              {run.compare && (live || !run.compare.running) && (
                <CompareRow
                  compare={run.compare}
                  live={live}
                  onCompare={onCompare}
                />
              )}
            </ol>
          )}
          {run.unreached?.map((u) => (
            <p key={u.server} className="esc">
              Couldn't reach the {u.server} MCP server, so this run went on
              without it. {u.error}
            </p>
          ))}
          <Outcome turn={turn} run={run} live={live} open={open} waiting={waiting} committed={committed} onReport={onReport} {...(ending && { ending })} />
        </div>
      </div>
    </OpenRuns.Provider>
  );
}

/** What the outcome line says of the money, the work and where it goes, for the turn the person decides about. */
interface Ending {
  spent: string;
  cap: string;
  /** What going on may take. */
  more: string;
  /** It changed files, which are still there. */
  kept: boolean;
  /** It can be picked up with Keep going. */
  goesOn: boolean;
  /** Files the work changed that no edit names. */
  also: string[];
  /** The person changed the work after the review. */
  stale: boolean;
  /** The thread's own branch, when it has a copy of the project to itself. */
  branch?: string;
}

/** Opens Terminal on what Shoji ran, for a check's name to lead to what it printed. */
const OpenRuns = createContext<(() => void) | undefined>(undefined);

/** What Review is asked once the person has changed the work it approved. */
const CHANGED_SINCE = "I changed the work since the last review. Review it as it is now.";

/** A step's name on a folded turn's route line. */
const SHORT: Record<string, string> = {
  scout: "Scout",
  plan: "Plan",
  build: "Build",
  changes: "Build",
  answer: "Answer",
  lead: "Lead",
  review: "Review",
};

/** A finished turn's route in one line: each step and the model that took it, and the checks where they ran. Steps
 *  that all ran in one of the person's agents say so once, at the end, so the line fits its column. */
function routeOf(steps: StepView[]): ReactNode[] {
  const parts: ReactNode[] = [];
  const agents = new Set(steps.map((step) => seatAgentLabel(step.model)));
  const agent = steps.length > 1 && agents.size === 1 ? [...agents][0] : "";
  steps.forEach((step, i) => {
    parts.push(
      <span key={`s${i}`}>
        {SHORT[step.name] ?? "Fix"} <b>{agent ? shortName(labelOf(step.model)) : modelName(step.model)}</b>
      </span>,
    );
    if (step.checks?.length)
      parts.push(
        <span key={`c${i}`}>
          Check <b>{checksSummary(step.checks, true)}</b>
        </span>,
      );
  });
  if (agent) parts.push(<span key="agent">all {agent}</span>);
  return dotted(parts);
}

/** A folded turn's edited files, which open in Code. */
function Edited({ steps, also, onOpenFile }: {
  steps: StepView[];
  /** Files the work changed that no edit names. */
  also: string[];
  onOpenFile: (path: string) => void;
}) {
  const edits = unique(steps.flatMap((s) => s.tools.filter((t) => EDITS.has(t.tool)).map((t) => t.target)));
  const answers = steps.flatMap(answered);
  if (edits.length === 0 && answers.length === 0) return null;
  return (
    <div className="work">
      {edits.length > 0 && (
        <Item icon={ICONS.edit} summary={listSummary("Edited", edits)}>
          <ul className="files">
            {edits.map((path) => (
              <li key={path}>
                <button type="button" className="open" title="Open in Code" onClick={() => onOpenFile(path)}>
                  {path}
                </button>
              </li>
            ))}
          </ul>
        </Item>
      )}
      {answers}
      {answers.length > 0 && also.length > 0 && (
        <p className="answered">
          Commands also changed{" "}
          {also.length > 3 ? (
            `${also.length} files`
          ) : (
            also.map((path, i) => (
              <Fragment key={path}>
                {i > 0 && (i === also.length - 1 ? " and " : ", ")}
                <button type="button" className="link" title="Open in Code" onClick={() => onOpenFile(path)}>
                  {path}
                </button>
              </Fragment>
            ))
          )}
          .
        </p>
      )}
    </div>
  );
}

/** What the person said to the commands a step asked for: what ran may have changed files no edit names. */
const answered = (step: StepView) => [
  ...(step.allowed ?? []).map((command) => (
    <p key={`yes ${command}`} className="answered">
      You allowed <code>{command}</code>.
    </p>
  )),
  ...(step.refused ?? []).map((command) => (
    <p key={`no ${command}`} className="answered">
      You didn't allow <code>{command}</code>, so it went on without it.
    </p>
  )),
];

/** What a finished turn said: its last build's summary or its answer. */
function saidOf(steps: StepView[]): string | undefined {
  return steps
    .filter((s) => s.role === "build" || s.name === "answer")
    .map((s) => s.output?.trim())
    .filter(Boolean)
    .at(-1);
}

function StepRow({
  steps,
  index,
  live,
  asking,
  stopping = false,
  asksOnly,
  stopsAtPlan,
  upTo,
  failed = false,
  showPlan,
  redo,
  onRedo,
  onOpenFile,
}: {
  steps: StepView[];
  index: number;
  live: boolean;
  /** The run is waiting for the person to answer, so its step rests rather than works. */
  asking: boolean;
  /** The person pressed Stop, and the step is letting go. */
  stopping?: boolean;
  /** It's a question's run, which ends at the answer. */
  asksOnly: boolean;
  /** The run ends once the plan is written, for the person to read. */
  stopsAtPlan?: boolean;
  /** The run failed, so a step it cut off is where it failed. */
  failed?: boolean;
  showPlan: boolean;
  redo?: Redo;
  onRedo?: (role: Redo, model: ModelId) => void;
  /** Most that doing it again may spend. */
  upTo?: string;
  onOpenFile: (path: string) => void;
}) {
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const reaches = useReaches();
  const step = steps[index];
  const label = stepLabel(steps, index);
  const about =
    step.cost > 0
      ? `${labelOf(step.model)} · ${formatCost(step.cost)}`
      : labelOf(step.model);
  const now = live && step.running;
  const finished = !step.running && !step.unfinished;
  const failedHere = failed && !!step.unfinished;
  // With a lead, what comes next is the lead's to decide.
  const next = asksOnly || steps.some((s) => s.name === "lead")
    ? undefined
    : step.name === "scout"
      ? "Then Plan writes the plan."
      : step.role === "build"
        ? step.checks?.length || step.doing?.what === "checks" || (step.doing?.tool === "run_command" && !step.allowed?.includes(step.doing.target ?? ""))
          ? "Then Review looks at it."
          : "Then the checks run, and Review looks at it."
        : step.name === "plan"
          ? stopsAtPlan
            ? "Then it stops for you to read the plan."
            : "Then Build makes the change."
          : step.role === "review"
            ? "Then it's ready for you, or has something to fix."
            : undefined;
  // A step that starts while the person watches rises in after the last one's tick lands: the handoff.
  const arrived = useArrived();
  return (
    <li
      className={now ? "st now" : finished ? "st done" : failedHere ? "st failed" : "st"}
      data-arrive={arrived || undefined}
    >
      <span className="c" aria-hidden="true">
        {now && <Working rest={asking} />}
        {finished && <Tick />}
        {/* Where a run failed: a small mark, still, as every outcome is. */}
        {failedHere && (
          <svg className="cross" viewBox="0 0 12 12">
            <path d="M3.5 3.5l5 5M8.5 3.5l-5 5" />
          </svg>
        )}
      </span>
      <div className="sb">
        <div className="sl">
          {label}
          {redo && onRedo ? (
            <>
              <button
                type="button"
                className="m mn redo"
                title={`${about}. Do it again on another model`}
                aria-label={`${label} with ${labelOf(step.model)}. Do it again on another model`}
                aria-haspopup="menu"
                aria-expanded={!!menuAt}
                onClick={(e) =>
                  setMenuAt(menuAt ? null : under(e.currentTarget))
                }
              >
                {modelName(step.model)}
              </button>
              {menuAt && (
                <Menu
                  at={menuAt}
                  label="Do it again on"
                  items={[
                    {
                      group: `Up to ${upTo} more`,
                      items: redoModels(step.model, reaches).map((model) => ({
                        label: `${AGAIN[redo]} with ${labelOf(model)}`,
                        run: () => onRedo(redo, model),
                      })),
                    },
                  ]}
                  onClose={() => setMenuAt(null)}
                />
              )}
            </>
          ) : (
            <span className="m mn" title={about}>
              {modelName(step.model)}
            </span>
          )}
        </div>
        {/* While the run waits on the person, the ask under the steps says so; the step only rests its mark. */}
        {now && !asking && step.doing && <DoingLine doing={step.doing} context={step.context} stopping={stopping} />}
        {step.escalation && (
          <p className="esc">
            Moved up to {labelOf(step.escalation.to)}. {step.escalation.reason}
          </p>
        )}
        {step.cleared && <p className="esc">{clearedNote(step.cleared, step.context?.model ?? step.model)}</p>}
        {step.steers?.map((said, i) => (
          <p key={i} className="steered">
            <span className="k">You, while it worked</span>
            {said}
          </p>
        ))}
        <Work step={step} showPlan={showPlan} onOpenFile={onOpenFile} />
        {/* How much is left: these always come next, whatever the step finds. */}
        {now && next && !stopping && <p className="then">{next}</p>}
      </div>
    </li>
  );
}

/** A finished step's tick. One that lands while the person watches draws itself. */
function Tick() {
  const arrived = useArrived();
  return (
    <svg className={arrived ? "tick draw" : "tick"} viewBox="0 0 12 12">
      <path d="M2.5 6.5l2.5 2.5 4.5-5.5" pathLength={1} />
    </svg>
  );
}

/** Under the working step: what it's doing this moment, such as reading a file or waiting on its model, and
 *  for how long once that passes a few seconds, so a slow step reads as working rather than stuck. */
function DoingLine({ doing, context, stopping = false }: { doing: Doing; context?: StepView["context"]; stopping?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!doing.at) return;
    setNow(Date.now());
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [doing.at]);
  const seconds = doing.at ? Math.max(0, Math.floor((now - doing.at) / 1000)) : 0;
  const label = stopping ? "Stopping" : doingLabel(doing);
  return (
    <p className="doing">
      <span className="what" title={label}>
        {label}
      </span>
      {!stopping && seconds >= SHOW_AFTER && <span className="for">{clock(seconds)}</span>}
      {context && <ContextMeter {...context} />}
    </p>
  );
}

/** How much the working step's model reads on each call, against what it can read at once. It grows with every
 *  file read and command run, and each call pays for all of it again. */
function ContextMeter({ used, model }: { used: number; model: ModelId }) {
  const share = contextShare(used, model);
  const title = contextTitle(used, model);
  return (
    <span className="ctx" title={title} aria-label={title} role="img">
      {share !== undefined && (
        <span className="cbar" aria-hidden="true">
          <i style={{ width: `${Math.max(3, Math.round(share * 100))}%` }} />
        </span>
      )}
      <span className="cn" aria-hidden="true">
        {tokensShort(used)}
      </span>
    </span>
  );
}

/** Between two steps, while the checks run: which one is going, and for how long. */
function CheckingRow({ checking }: { checking: NonNullable<RunView["checking"]> }) {
  const arrived = useArrived();
  return (
    <li className="st now" data-arrive={arrived || undefined}>
      <span className="c" aria-hidden="true">
        <Working />
      </span>
      <div className="sb">
        <div className="sl">
          {checkingLabel(checking)}
        </div>
        {checking.command && (
          <DoingLine doing={{ what: "tool", tool: "run_command", target: checking.command, at: checking.at }} />
        )}
      </div>
    </li>
  );
}

/** How long a command goes on before the side panel opens on it. */
const SHOWS_AFTER = 700;

/** Seconds before the working step's line shows how long it has been at it. */
const SHOW_AFTER = 5;

const AGAIN: Record<Redo, string> = {
  plan: "Plan again",
  build: "Build again",
  review: "Review again",
};

/** The models a step can be done again on: the newest of each family, other than the one it ran on. */
const redoModels = (ran: ModelId, reaches: (model: ModelId) => boolean) =>
  modelGroups(Object.keys(MODELS).filter(reaches))
    .map((g) => g.ids[0])
    .filter((id) => id !== ran);

/** The step after the work: the pages Build looked at, before and after, which calls no model. */
function CompareRow({
  compare,
  live,
  onCompare,
}: {
  compare: NonNullable<RunView["compare"]>;
  live: boolean;
  onCompare: (page: number) => void;
}) {
  const now = live && compare.running;
  const widths = (page: ComparedPage) =>
    listed(
      page.shots.filter((s) => s.before || s.after).map((s) => `${s.width}`),
    );
  return (
    <li className={now ? "st now" : "st done"}>
      <span className="c" aria-hidden="true">
        {now ? (
          <Working />
        ) : (
          <svg className="tick" viewBox="0 0 12 12">
            <path d="M2.5 6.5l2.5 2.5 4.5-5.5" />
          </svg>
        )}
      </span>
      <div className="sb">
        <div className="sl">
          {now
            ? "Comparing the pages before and after"
            : "Compared the pages before and after"}
        </div>
        {compare.problem && <p className="esc">{compare.problem}</p>}
        {!now && compare.pages.some((p) => widths(p)) && (
          <div className="work">
            {compare.pages.map(
              (page, i) =>
                widths(page) && (
                  <button
                    key={page.path}
                    type="button"
                    className="wk wkbtn"
                    onClick={() => onCompare(i)}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d={ICONS.compare} />
                    </svg>
                    <span>
                      {page.path} at {widths(page)} px
                    </span>
                    <svg
                      className="chev"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path d="M9 6l6 6-6 6" />
                    </svg>
                  </button>
                ),
            )}
          </div>
        )}
      </div>
    </li>
  );
}

/** What Review did in the running app, in order. Each opens the picture of what came of it. */
function TriedRow({ tried, onTried }: { tried: TriedView[]; onTried: (tried: number) => void }) {
  return (
    <li className="st done">
      <span className="c" aria-hidden="true">
        <svg className="tick" viewBox="0 0 12 12">
          <path d="M2.5 6.5l2.5 2.5 4.5-5.5" />
        </svg>
      </span>
      <div className="sb">
        <div className="sl">Review tried it in the app</div>
        <div className="work">
          {tried.map((one, i) => (
            <button key={i} type="button" className="wk wkbtn" onClick={() => onTried(i)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={ICONS.press} />
              </svg>
              <span>{one.did}</span>
              <svg className="chev" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 6l6 6-6 6" />
              </svg>
            </button>
          ))}
        </div>
      </div>
    </li>
  );
}

/** "360", "360 and 768", "360, 768 and 1280". */
function listed(items: string[]): string {
  return items.length > 1
    ? `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`
    : (items[0] ?? "");
}

/** Notes on the lines of the plan that waits for the person, when it waits. */
const PlanNoting = createContext<Noting | null>(null);

/** The box a note on one plan line is written in. Enter keeps it, Escape lets it go. */
function NoteBox({
  onKeep,
  onCancel,
}: {
  onKeep: (text: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState("");
  const keep = () => text.trim() && onKeep(text.trim());
  return (
    <div className="note-box">
      <textarea
        aria-label="Note on this line"
        placeholder="What should change here?"
        rows={2}
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            keep();
          } else if (e.key === "Escape") onCancel();
        }}
      />
      <div className="note-acts">
        <button type="button" className="btn sm" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="btn sm"
          onClick={keep}
          disabled={!text.trim()}
        >
          Add note
        </button>
      </div>
    </div>
  );
}

const READS = new Set(["read_file", "list_files", "search"]);
const EDITS = new Set(["write_file", "replace_in_file"]);

function Work({
  step,
  showPlan,
  onOpenFile,
}: {
  step: StepView;
  showPlan: boolean;
  onOpenFile: (path: string) => void;
}) {
  const reads = step.tools.filter((t) => READS.has(t.tool));
  const edits = unique(
    step.tools.filter((t) => EDITS.has(t.tool)).map((t) => t.target),
  );
  const commands = step.tools
    .filter((t) => t.tool === "run_command")
    .map((t) => t.target)
    // The one still running is on the line above, not among what it ran.
    .filter((c, i, all) => !(i === all.length - 1 && step.running && step.doing?.tool === "run_command" && step.doing.target === c));
  // MCP tools come named as "server: tool".
  const used = step.tools
    .filter((t) => t.tool.startsWith("mcp__"))
    .map((t) => t.target);
  const skills = unique(
    step.tools.filter((t) => t.tool === "read_skill").map((t) => t.target),
  );
  // Pages seen in the headless browser, as "/pricing at 360px".
  const looks = step.tools
    .filter((t) => t.tool === "look_at_page")
    .map((t) => t.target);
  const output = step.output?.trim();
  const noting = useContext(PlanNoting);

  const items = [
    // What it was allowed to run is among what it ran, below.
    ...answered({ ...step, allowed: [] }),
    reads.length > 0 && (
      <Item key="reads" icon={ICONS.file} summary={readSummary(reads)}>
        <ul className="files">
          {reads.map((t, i) => (
            <li key={i}>{readTarget(t)}</li>
          ))}
        </ul>
      </Item>
    ),
    edits.length > 0 && (
      <Item
        key="edits"
        icon={ICONS.edit}
        summary={listSummary("Edited", edits)}
      >
        <ul className="files">
          {edits.map((path) => (
            <li key={path}>
              <button
                type="button"
                className="open"
                title="Open in Code"
                onClick={() => onOpenFile(path)}
              >
                {path}
              </button>
            </li>
          ))}
        </ul>
      </Item>
    ),
    commands.length > 0 && (
      <Item
        key="commands"
        icon={ICONS.term}
        summary={listSummary("Ran", unique(commands))}
      >
        <ul className="files">
          {commands.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ul>
      </Item>
    ),
    used.length > 0 && (
      <Item
        key="mcp"
        icon={ICONS.term}
        summary={listSummary("Used", unique(used))}
      >
        <ul className="files">
          {used.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ul>
      </Item>
    ),
    looks.length > 0 && (
      <Item
        key="looks"
        icon={ICONS.file}
        summary={`Looked at ${looks[0]}${looks.length > 1 ? ` and ${looks.length - 1} more` : ""}`}
      >
        <ul className="files">
          {looks.map((page, i) => (
            <li key={i}>{page}</li>
          ))}
        </ul>
      </Item>
    ),
    skills.length > 0 && (
      <Item
        key="skills"
        icon={ICONS.note}
        summary={`Used the ${skills[0]} skill${skills.length > 1 ? ` and ${skills.length - 1} more` : ""}`}
      >
        <ul className="files">
          {skills.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      </Item>
    ),
    step.checks && step.checks.length > 0 && (
      <Checks key="checks" checks={step.checks} />
    ),
    output && step.role === "scout" && step.name !== "answer" && (
      <Item key="out" icon={ICONS.note} summary="What the scout found">
        <Markdown className="text" text={output} />
      </Item>
    ),
    output && step.role === "plan" && step.name === "plan" && (
      <Item key="out" icon={ICONS.note} summary="The plan" open={showPlan}>
        <Copy text={output} what="the plan" />
        <Markdown
          className="text"
          text={output}
          noting={(showPlan && noting) || undefined}
        />
      </Item>
    ),
    output &&
      step.role === "review" &&
      (approves(output) ? (
        <Item
          key="out"
          icon={ICONS.note}
          summary={`The review approved it${lookSaid(output)}`}
        >
          {reviewNotes(output) && (
            <Markdown className="text" text={reviewNotes(output)} />
          )}
        </Item>
      ) : (
        <Item
          key="out"
          icon={ICONS.note}
          summary={`The review asked for fixes${lookSaid(output)}`}
          open
        >
          <Markdown className="text" text={reviewNotes(output)} />
        </Item>
      )),
  ].filter(Boolean);

  const said =
    output && (step.role === "build" || step.name === "answer") ? output : null;
  if (items.length === 0 && !said) return null;
  return (
    <div className="work">
      {said && <Markdown className="say" text={said} />}
      {items}
    </div>
  );
}

/** For the review's summary line: the look score when it judged the pages, or that it didn't see the change. */
function lookSaid(review: string): string {
  if (unseen(review)) return " · it didn't see the change running";
  const score = lookScore(review);
  return score === undefined ? "" : ` · it gave the look ${score} of 10`;
}

function Checks({ checks }: { checks: CheckResult[] }) {
  const openRuns = useContext(OpenRuns);
  return (
    <Item icon={ICONS.term} summary={checksText(checks)}>
      <pre className="tout">
        {checks.map((c) => (
          <span key={c.command}>
            <b>
              <i className={c.ok ? "good" : "bad"}>{c.ok ? "✓" : "✗"}</i>{" "}
              {openRuns ? (
                <button type="button" className="open" title="Open what it printed, in Terminal" onClick={openRuns}>
                  {c.command}
                </button>
              ) : (
                c.command
              )}
              {c.failedBefore && (
                <span className="was">
                  {" "}
                  · failed before the change too
                  {c.unsure && ", and doesn't name what fails"}
                </span>
              )}
              {c.newFailures && (
                <span className="was">
                  {" "}
                  · failed before the change too, with{" "}
                  {count(c.newFailures.length, "new failure")}
                </span>
              )}
            </b>
            {!c.ok && c.output.trim() && (
              <Copy text={c.output.trim()} what={`what ${c.command} printed`} />
            )}
            {"\n"}
            {c.ok ? "" : `${c.output.trim()}\n`}
          </span>
        ))}
      </pre>
    </Item>
  );
}

function Item(props: {
  icon: string;
  summary: string;
  open?: boolean;
  children: ReactNode;
}) {
  const folds = useContext(Folds);
  const name = `${folds.turn} ${props.summary}`;
  const [left] = useState(() => folds.at.get(name));
  return (
    <details className="wk" open={left ?? props.open}>
      <summary onClick={(e) => folds.at.set(name, !(e.currentTarget.parentElement as HTMLDetailsElement).open)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d={props.icon} />
        </svg>
        <span>{props.summary}</span>
        <svg className="chev" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9 6l6 6-6 6" />
        </svg>
      </summary>
      {props.children}
    </details>
  );
}

function Outcome({
  turn,
  run,
  live,
  open,
  waiting,
  committed,
  onReport,
  ending,
}: {
  ending?: Ending;
  /** The work this turn left has been accepted. */
  committed: boolean;
  /** The plan still waits to be built, so it says so. */
  waiting: boolean;
  /** The work still waits to be accepted, so it says so. */
  open: boolean;
  turn: Turn;
  run: RunView;
  live: boolean;
  onReport?: (problem: string) => void;
}) {
  if (live) return null;
  if (turn.cleared)
    return (
      <p className="outcome">
        This run's steps were cleared with old data. Receipts still have what it
        cost.
      </p>
    );
  if (run.result?.status === "answered")
    return run.checked && run.result.reason ? <p className="outcome">{run.result.reason}</p> : null;
  const result = run.result;
  // Once the plan has gone on to a build, what to do with it is behind the person.
  if (result?.status === "planned" && !turn.error && !waiting) return null;
  // What nothing has looked at yet, for work that was cut short.
  const checked = run.steps.some((s) => s.checks?.length);
  const reviewed = run.steps.some((s) => s.name === "review" && !s.unfinished);
  const unseen = reviewed ? "" : checked ? "The review hasn't run." : "The checks and the review haven't run.";
  /** What became of the work, and what the button does about it, after a first sentence on what happened. */
  const goesOn = (does: string) =>
    !open || !ending
      ? ""
      : !ending.goesOn
      ? ending.kept || waiting
        ? ""
        : " Nothing was changed."
      : `${ending.kept ? ` What it changed so far is kept.${unseen && turn.stoppedByYou ? ` ${unseen}` : ""}` : ""} Press Keep going ${does}, or say what to do differently.`;
  let text: string;
  if (turn.error) text = turn.error;
  // Accepted: what there was to do about how it ended is behind the person.
  else if (committed)
    text = `Committed. ${
      result?.status === "ready"
        ? ending?.stale
          ? "You had changed the work after the review, so its approval and the checks were for the version before that."
          : result.reason || "The review approved the change."
        : result?.status === "needs-work"
          ? "The review had found problems, and you accepted the work as it is."
          : result?.status === "failed" || (!result && !turn.stoppedByYou)
            ? "The run had failed, and you committed what it changed."
            : "You accepted the work as it was when Shoji stopped."
    }`;
  else if (!result)
    text = turn.stoppedWhy
      ? turn.stoppedWhy
      : turn.stoppedByYou
      ? `You stopped this thread.${goesOn("to pick the work up from here")}`
      : turn.exit?.error || "The runtime quit before it finished.";
  else if (result.status === "ready" && open && ending?.stale && !ending.kept)
    text = "You put back everything this changed, so there's nothing to accept. Say what to do instead.";
  else if (result.status === "ready" && open && ending?.stale)
    text = "You changed the work after the review. Its approval and the checks were for the version before that.";
  else if (result.status === "ready")
    text =
      (open ? "Ready to accept. " : "") +
      (result.reason ||
        (result.checks.length
          ? // The steps above say how the checks came out.
            "The review approved the change."
          : "The review approved the change. This project has no checks to run.")) +
      (open && ending?.branch ? " Accepting commits it to this thread's own branch, and you can undo that until you push." : "");
  // An earlier turn's way on was taken, or passed by.
  else if (result.status === "needs-work" && !open) text = result.reason ?? "The review found problems.";
  else if (result.status === "needs-work")
    text =
      result.reason ??
      "The review found problems, listed above. Press Fix it to have them worked through, ask for changes of your own, or accept the work as it is.";
  else if (result.status === "planned")
    text =
      `Here's the ${ending?.kept ? "new " : ""}plan. Build it as it is, or say what to change first. ${
        ending?.kept ? "What's built so far stays as it is until then." : "Nothing in the project has changed yet."
      }`;
  else if (result.status === "stopped" && result.limit)
    text = `${result.reason ?? "The provider's limit ran out for now."}${
      result.limit.resetsAt
        ? ` It opens again ${opensAt(result.limit.resetsAt)}.`
        : ""
    }${result.plan ? " The work so far is kept." : ""}`;
  else if (result.status === "stopped" && !ending) text = "Shoji stopped before the next call could pass the thread's limit.";
  else if (result.status === "stopped" && ending) {
    text = [
      `Stopped at ${ending.spent}: the next call could pass the ${ending.cap} limit.`,
      ending.kept && unseen,
      `Press Keep going to allow up to ${ending.more} more${ending.kept ? ", or accept the work as it is" : ""}.`,
    ]
      .filter(Boolean)
      .join(" ");
  } else text = `${result.reason ?? STATUS[result.status]}${goesOn("to try again")}`;
  // How it ended is its first sentence, so that one stands out from the steps above it. A long one, as an error can
  // be, stays plain.
  const first = /^[^\n]{1,90}?[.!?](?=\s|$)/.exec(text)?.[0];
  const lead = (open || committed || result?.status !== "ready") && first ? first : "";
  // Approved from the code alone: said right under Ready, so nobody takes it for seen and working.
  const unwatched = !turn.error && result?.status === "ready" ? result.unseen : undefined;
  // A run that failed, as against one the person stopped, a limit that held or a review that sent it back, may
  // be Shoji's own fault, so it can be reported from where it happened.
  const broke =
    !!turn.error || (!result && !turn.stoppedByYou) || result?.status === "failed";
  return (
    <Arriving>
      {(arrived) => (
        // Ready arrives in reading order: this line, then the receipt line, then the next move. Warnings never
        // move: they're there at once.
        <>
          <p
            className={`${result?.status === "ready" ? "outcome" : "outcome warn"}${
              arrived && (result?.status === "ready" || result?.status === "planned") ? " arrive end" : ""
            }`}
          >
            {lead && <b>{lead}</b>}
            {text.slice(lead.length)}
            {broke && onReport && (
              <button type="button" className="link" onClick={() => onReport(turn.error ?? result?.reason ?? text)}>
                Report this
              </button>
            )}
          </p>
          {unwatched && (
            <p className="outcome unwatched">
              <b>Review didn't see it running.</b> {unwatched} Try it yourself before you accept.
            </p>
          )}
        </>
      )}
    </Arriving>
  );
}

/** Puts the focus into the side panel: on the changed file on show, whose arrow keys step through the rest, or on
 *  the panel's tab. A press on a tab leaves it there. */
function intoPanel(tab: Pane) {
  const on = document.querySelector<HTMLElement>('#side-panel .tph [aria-selected="true"]');
  const file = tab === "code" && document.querySelector<HTMLElement>('#side-panel-view .fl[aria-current="true"]');
  const shell = tab === "terminal" && document.querySelector<HTMLElement>("#side-panel-view .terminal textarea");
  const ask = tab === "ask" && document.querySelector<HTMLElement>("#side-panel-view .asbox textarea");
  const inTabs = document.activeElement?.closest("#side-panel .tph");
  ((!inTabs && (file || shell || ask)) || on)?.focus({ preventScroll: true });
}

/** Ctrl+2 to Ctrl+5 (⌘ on a Mac) open the side panel on Code, Preview, Terminal or Ask, or go into it when it's
 *  already there. From inside it they close it, and so does Ctrl+1 from anywhere. */
function usePanelKeys(
  setPanel: (change: SetStateAction<Panel>) => void,
  panes: typeof PANES,
  panel: Panel,
  active: boolean,
) {
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(MAC ? e.metaKey : e.ctrlKey) || e.altKey || e.shiftKey) return;
      const tab = panes.find((p) => p.key === e.key)?.id;
      if (e.key === "1") setPanel((now) => ({ ...now, open: false }));
      else if (tab) {
        const here = panel.open && panel.tab === tab;
        if (here && !document.activeElement?.closest("#side-panel")) intoPanel(tab);
        else setPanel((now) => (here ? { ...now, open: false } : { open: true, tab }));
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setPanel, panes, panel, active]);
}

/** Calls `onRise` after a draw in which `value` went up. */
function useOnRise(value: number, onRise: () => void) {
  const last = useRef(value);
  useEffect(() => {
    if (value > last.current) onRise();
    last.current = value;
  });
}

/** Keeps the conversation at its end while new work arrives, unless the person scrolled up. */
function useFollow(thread: Thread, from: number | null) {
  const ref = useRef<HTMLDivElement>(null);
  const atEnd = useRef(from === null);
  // Where the person is, or null at the end. It starts where they left it.
  const at = useRef<number | null>(from);
  // The person scrolled up, away from the end, so Latest can bring them back.
  const [away, setAway] = useState(from !== null);
  useLayoutEffect(() => {
    if (ref.current && at.current !== null) ref.current.scrollTop = at.current;
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let top = el.scrollTop;
    const leave = () => {
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 80) return;
      atEnd.current = false;
      at.current = el.scrollTop;
      setAway(true);
    };
    // Steps the person opens grow the conversation under them, so they're no longer at its end: what they opened
    // stays where they're reading it.
    const onClick = (e: Event) => {
      if ((e.target as Element).closest?.("summary, .route")) requestAnimationFrame(leave);
    };
    const onScroll = () => {
      // Only the person moving up leaves the end. New work landing below also leaves a gap for a moment, and
      // taking that for leaving stopped the follow whenever several steps arrived at once.
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 80)
        atEnd.current = true;
      else if (el.scrollTop < top) atEnd.current = false;
      top = el.scrollTop;
      at.current = atEnd.current ? null : top;
      setAway(!atEnd.current);
    };
    el.addEventListener("scroll", onScroll);
    el.addEventListener("click", onClick);
    // The room for the conversation shrinks when the bar under it appears, as when a run ends or asks.
    const resized =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => {
            if (atEnd.current) el.scrollTop = el.scrollHeight;
          });
    resized?.observe(el);
    return () => {
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("click", onClick);
      resized?.disconnect();
    };
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (el && atEnd.current) el.scrollTop = el.scrollHeight;
  }, [thread]);
  const toEnd = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    atEnd.current = true;
    setAway(false);
    el.scrollTo?.({ top: el.scrollHeight, behavior: travels() ? "smooth" : "auto" });
  }, []);
  return { ref, away, toEnd, top: at };
}

/** The parts that are set, with a dot between each. */
function dotted(parts: ReactNode[]): ReactNode[] {
  return parts.filter(Boolean).map((part, i) => (
    <Fragment key={i}>
      {i > 0 && " · "}
      {part}
    </Fragment>
  ));
}

/** How the checks came out, in words: new failures first, then ones that failed before the change too. */
function checksText(checks: CheckResult[]): string {
  const failed = checks.filter((c) => !c.ok && !c.failedBefore).length;
  const before = checks.filter((c) => c.failedBefore && !c.unsure).length;
  const unsure = checks.filter((c) => c.unsure).length;
  if (failed && checks.length === 1) return "The check failed";
  if (failed) return `${failed} of ${count(checks.length, "check")} failed`;
  if (unsure) {
    const passed = checks.length - before - unsure;
    const parts: [number, string][] = [[passed, "passed"], [before, "failing as before"], [unsure, "couldn't be compared"]];
    return parts
      .filter(([n]) => n)
      .map(([n, how], i) => `${i ? n : count(n, "check")} ${how}`)
      .join(", ");
  }
  if (before === checks.length)
    return `${count(before, "check")} failing, as before`;
  if (before)
    return `${count(checks.length - before, "check")} passed, ${before} failing as before`;
  return `${count(checks.length, "check")} passed`;
}

function checksSummary(checks: CheckResult[] | undefined, short = false): ReactNode {
  if (!checks?.length) return null;
  const failed = checks.some((c) => !c.ok && !c.failedBefore);
  const before = checks.some((c) => c.failedBefore);
  return (
    <span className={failed ? "bad" : before ? undefined : "good"}>
      {/* One check says only how it came out: "1 passed" reads as one test. */}
      {short ? checksText(checks).replace(/ checks?\b/g, "").replace(/^1 passed$/, "passed").replace(/^The check failed$/, "failed") : checksText(checks)}
    </span>
  );
}

function readSummary(reads: ToolUse[]): string {
  const files = unique(
    reads.filter((t) => t.tool === "read_file").map((t) => t.target),
  );
  return files.length ? listSummary("Read", files) : "Looked through the code";
}

function readTarget(t: ToolUse): string {
  if (t.tool === "search") return `search  ${t.target}`;
  if (t.tool === "list_files")
    return `list    ${t.target === "." ? "./" : `${t.target}/`}`;
  return `read    ${t.target}`;
}

function listSummary(verb: string, items: string[]): string {
  const name = items[0].split("/").pop();
  return items.length > 1
    ? `${verb} ${name} and ${items.length - 1} more`
    : `${verb} ${name}`;
}

function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}

function unique(items: string[]): string[] {
  return [...new Set(items)];
}

const ICONS = {
  file: "M14 3H6v18h12V7l-4-4z",
  edit: "M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4",
  term: "M4 17l6-6-6-6M12 19h8",
  note: "M5 4h14v16H5zM9 9h6M9 13h6M9 17h3",
  compare: "M4 5h16v14H4zM12 3v18",
  press: "M5 5l5 13 2-5 5-2z",
};

const RACE_STATE: Record<Standing["state"], string> = {
  running: "running",
  passed: "passed",
  "not passed": "didn't pass",
  stopped: "stopped",
};

/** The race's entrants, each a thread of its own, with how each stands and, once decided, who won. */
function RaceBar({
  race,
  here,
  onOpen,
  onDiscardOthers,
}: {
  race: { entrants: Standing[]; result?: RaceResult };
  here?: number;
  onOpen?: (thread: number) => void;
  onDiscardOthers?: () => void;
}) {
  return (
    <div className="race">
      <div className="seg" role="radiogroup" aria-label="Race">
        {race.entrants.map((e) => {
          const won = race.result?.winner === e.tier;
          return (
            <button
              key={e.tier}
              type="button"
              role="radio"
              aria-checked={e.thread === here}
              tabIndex={stop(e.thread === here)}
              disabled={e.thread === undefined}
              data-state={won ? "won" : e.state}
              aria-label={`${TIERS[e.tier].label}, ${won ? "won" : RACE_STATE[e.state]}, ${formatCost(e.cost)}`}
              onClick={() => e.thread !== undefined && e.thread !== here && onOpen?.(e.thread)}
            >
              {TIERS[e.tier].label}
              <span className="rs">{won ? "won" : RACE_STATE[e.state]}</span>
              <span className="n">{formatCost(e.cost)}</span>
            </button>
          );
        })}
      </div>
      <span className="rsay">{race.result ? outcomeLine(race.result) : "The cheapest to pass its checks and review wins."}</span>
      {onDiscardOthers && (
        <button type="button" className="btn sm ghost" onClick={onDiscardOthers}>
          Discard the others
        </button>
      )}
    </div>
  );
}

const BranchIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true">
    <path d="M5 2.5v11M5 10.5c0-3 6-2 6-5.5M11 5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z" />
  </svg>
);
