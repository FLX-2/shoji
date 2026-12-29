import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { MODELS, PROVIDER_NAMES, pricesListed, providerOf, type ModelId, type ProviderId } from "../runtime/src/models";
import { partsOf } from "../runtime/src/parts";
import { ROLES, STACKS, type Stack, type StackName } from "../runtime/src/stack";
import { PRESETS, sameStack, stackOf } from "./stack/lock";
import { LimitAsk, type Ask } from "./budget/LimitAsk";
import { spentOn } from "./budget/daily";
import {
  bridge as tauriBridge,
  carrying,
  type Bridge,
  type Carried,
  type KeyStatus,
  type LedgerThread,
} from "./bridge";
import { folderName, type HomeDraft, HomeView } from "./home/HomeView";
import { startersIn } from "./home/starters";
import { baselineName, oneModelCost, routingLine, threadSpend } from "./receipts/receipts";
import { prBody } from "./receipts/prBody";
import { lookOf, useLook } from "./look/look";
import { COULDNT_START, press } from "./phone/press";
import { usePhone } from "./phone/usePhone";
import { phoneRows, phoneThread } from "./phone/view";
import { useTheme } from "./look/theme";
import { useCount, useMotion } from "./look/motion";
import { useTrays } from "./look/trays";
import { type ReceiptsKept, ReceiptsView } from "./receipts/ReceiptsView";
import { useSchedules } from "./schedule/useSchedules";
import { TEXT_SIZES, usePrefs } from "./settings/prefs";
import { readMcpServers, SETTINGS_PAGES, type SettingsPage, SettingsView } from "./settings/SettingsView";
import { SetupView } from "./setup/SetupView";
import { notesProgress, useNotes } from "./setup/useNotes";
import { useModelCatalog } from "./stack/catalog";
import { useChatGPT } from "./stack/chatgpt";
import { runnable, useOpenRouter } from "./stack/openrouter";
import { useGemini } from "./stack/gemini";
import { pickName, presetSays, usePick } from "./stack/pick";
import { providerPresets } from "./stack/presets";
import { carryOnRoutes, handOffs, whoRuns } from "./stack/routes";
import { ReachContext } from "./stack/reach";
import { useOllama } from "./stack/ollama";
import { useAgents } from "./stack/agents";
import { useLocalServer } from "./stack/local";
import { StackView } from "./stack/StackView";
import { tierOf, tierStack, TIERS, type Tier } from "./stack/tier";
import { noCharge, routePrice, taskPrice } from "./stack/price";
import type { Route } from "./thread/route";
import { readMessage, stackFor } from "./thread/route";
import { SETTINGS_ROWS } from "./settings/find";
import { keyLabel } from "./settings/shortcuts";
import { draftFor } from "./shell/drafts";
import { arrowsInTray, focusLost, land, useKeepFocus } from "./shell/focus";
import { SEPARATOR } from "./shell/Menu";
import { useStack } from "./stack/useStack";
import { testLines, testProgress, useStackTest } from "./stack/useStackTest";
import { trialProgress, useTrial } from "./stack/useTrial";
import { Broken, Crash, crashReport } from "./shell/Crash";
import { Mark, StateMark } from "./shell/Mark";
import { threadsMentioned, type SlashCommand } from "./shell/mention";
import { Sidebar } from "./shell/Sidebar";
import { StackDrawer } from "./home/StackDrawer";
import { Tabs, type TabDrag, type TabItem } from "./shell/Tabs";
import { WindowControls } from "./shell/WindowControls";
import { Search, type SearchItem } from "./shell/Search";
import { Toast, type Note } from "./shell/Toast";
import { useUpdate } from "./shell/useUpdate";
import { minorOf, newsIsIn, whatsNew } from "./shell/whatsNew";
import { diagnostics } from "./settings/diagnostics";
import { reportFields } from "./settings/report";
import { threadMenu, type ThreadActions } from "./thread/actions";
import { liveTitle, threadTitle } from "./thread/title";
import { fixAsk, fixNotes, type PullNews } from "./thread/pull";
import { usePullRequests } from "./thread/usePullRequests";
import { SECTIONS, type SectionId } from "./shell/sections";
import { foldRun, formatCost, formatLiveCost, reviewNotes } from "./thread/fold";
import { riskOf } from "../runtime/src/risk";
import { seenMark, useNotify, useWaitingBadge } from "./thread/notify";
import { DEFAULT_PREVIEW } from "./thread/PreviewView";
import { reopen, savedCap, workThreads } from "./thread/reopen";
import { dayWords, listOrder, threadState, when, workRun } from "./thread/ThreadList";
import { AgentsView } from "./agents/AgentsView";
import { projectsFrom, projectSays } from "./home/projects";
import { ThreadList } from "./thread/ThreadList";
import { type Pane, type ThreadKept, ThreadView } from "./thread/ThreadView";
import { ASIDE_MOST, atLimit, isRunning, threadCost, useThreads, type Held, type SideAt } from "./thread/useThread";
import { Drops, Side, useRoomy, type Landing } from "./thread/Side";
import { decide, raceHint, raceOf, raceTiers, standings, type Race } from "./thread/race";
import { guessCommand, serverRunning, useServers } from "./thread/useServers";
import { useTerminals } from "./thread/useTerminals";

/** Said in place of the clipboard's own error, which names a function. */
const NOT_COPIED = "Couldn't copy. The system kept the clipboard to itself, so try once more.";

/** Why a thread can't start in this folder yet, or null when it can. Each thread works in its own copy of the
 *  project, so changes the person hasn't committed are no reason to wait. */
async function folderProblem(bridge: Bridge, repo: string): Promise<string | null> {
  try {
    await bridge.projectFiles(repo);
    return null;
  } catch {
    return `${folderName(repo)} isn't a git repository. Shoji works in git so every change can be reviewed and undone.`;
  }
}

/** The places Search goes to, with the other words people have for what's in them. Threads isn't one: a thread is
 *  opened by its name, and a new one by New thread. */
const PLACES: { id: SectionId; terms: string; names?: string }[] = [
  { id: "home", terms: "start new thread task project" },
  { id: "receipts", terms: "price spend spent spending money saved csv export", names: "cost costs bill history" },
  {
    id: "stack",
    terms: "seats which effort trial preset scouts plans builds balanced opus sonnet haiku gpt gemini",
    names: "model models review reviewer reviews scout plan planner build builder",
  },
  { id: "agents", terms: "running working waiting needs you approve accept all threads board" },
  { id: "settings", terms: "preferences options setup configure" },
];

const isMac = typeof navigator !== "undefined" && /Mac/.test(navigator.userAgent);

function App({ bridge: given = tauriBridge }: { bridge?: Bridge }) {
  const [prefs, setPrefs] = usePrefs();
  const theme = useTheme(prefs.theme);
  useLook(prefs, theme);
  const motion = useMotion(prefs.motion);
  useTrays();
  // Shoji opens where the person left it: the same place, and the thread that was on show.
  const [section, setSection] = useState<SectionId>(() => prefs.place?.section ?? "home");
  const [settingsPage, setSettingsPage] = useState<SettingsPage>("look");
  // The one setting Search was asked for, marked on its page until the person goes on.
  const [settingAt, setSettingAt] = useState<string | null>(null);
  const openSettings = (page: SettingsPage, at: string | null = null) => {
    setSettingsPage(page);
    setSettingAt(at);
    setSection("settings");
  };
  // Closing Settings goes back to what was on show before it opened.
  const beforeSettings = useRef<SectionId>(prefs.place?.thread !== undefined ? "threads" : "home");
  useEffect(() => {
    if (section !== "settings") beforeSettings.current = section;
  }, [section]);
  const closeSettings = () => {
    setSettingAt(null);
    setSection(beforeSettings.current);
    // Opened from its button in the sidebar, it goes back to it; otherwise to the box, where the person was.
    arrive(fromGear.current ? ".side .foot .gear" : undefined);
  };
  const fromGear = useRef(false);

  // Where the focus goes once a place shows. By itself it only takes a focus that was lost: what held it went with
  // the place before. A move from the keyboard, or from Search, always lands where the new place starts.
  const landing = useRef<{ on?: string } | null>(null);
  const [arrived, setArrived] = useState(0);
  const arrive = (on?: string) => {
    landing.current = { ...(on && { on }) };
    setArrived((n) => n + 1);
  };

  // How each place was left, for as long as the window is open, so coming back to it is coming back to the same spot.
  const threadsKept = useRef(new Map<number, ThreadKept>());
  const receiptsKept = useRef<ReceiptsKept | null>(null);
  const taskKept = useRef<Pick<HomeDraft, "attachments" | "from"> | null>(null);
  const listTop = useRef<{ top: number; shown?: string }>({ top: 0 });
  const [stackDraft, setStackDraft] = useState<Stack | null>(null);
  const catalog = useModelCatalog(prefs.updateModels);
  const ollama = useOllama(given);
  const codingAgents = useAgents(given);
  const local = useLocalServer(given);
  const chatgpt = useChatGPT(given);
  const openrouter = useOpenRouter(given);
  const gemini = useGemini(given, prefs.geminiTier);
  // The models there at first are known ones; only a model the list brings later is new.
  useEffect(() => {
    if (!prefs.seenModels) setPrefs({ seenModels: Object.keys(MODELS) });
  }, [prefs.seenModels, setPrefs]);
  // The project's files, for @ in the task box, read again when the project changes. Threads work in their
  // own copies, so the project itself only changes in the person's hands.
  const [projectFiles, setProjectFiles] = useState<string[]>([]);
  // A project's dev server: the command the person gave, or a guess for the open project.
  const devCommandIn = (repo: string) =>
    prefs.devCommands[repo] ?? (repo === prefs.repo ? guessCommand(projectFiles) : "");
  const servedAt = useRef<(thread: number) => string | undefined>(() => undefined);
  // Every run, trial and notes run carries the private files and the model list as they are when it starts.
  const carried = useRef<Carried>({ privateFiles: prefs.privateFiles });
  carried.current = {
    privateFiles: prefs.privateFiles,
    models: catalog ?? undefined,
    mcpServers: readMcpServers(prefs.mcpServers).servers,
    ...(prefs.lookAtPages && { devCommandFor: devCommandIn, lookReview: prefs.lookReview }),
    canServe: (repo) => !!devCommandIn(repo),
    servedAt: (id) => servedAt.current(id),
    parts: prefs.severalBuilders,
    permission: prefs.permission,
  };
  const bridge = useMemo(() => carrying(given, () => carried.current), [given]);
  const [keyStatus, setKeyStatus] = useState<KeyStatus | null>(null);
  const stack = useStack(bridge, prefs.stack);
  // Read through a ref, so a command allowed mid-thread counts for the thread's next run.
  const allowed = useRef(prefs.allowedCommands);
  allowed.current = prefs.allowedCommands;
  const allowedIn = useCallback((repo: string) => allowed.current[repo] ?? [], []);
  const {
    thread,
    shownKey,
    threads,
    shown,
    pair,
    start,
    actionsOn,
    build,
    stop,
    open,
    openBeside,
    bring,
    goTo,
    closeSide,
    showId,
    patch,
    close,
    elsewhere,
  } = useThreads(bridge, allowedIn);
  const servers = useServers(bridge);
  servedAt.current = (id) => {
    const dir = threads.find((t) => t.id === id)?.workdir;
    const server = dir ? servers.servers[dir] : undefined;
    return serverRunning(server) ? server?.url : undefined;
  };
  // Build was asked to run the app: its dev server starts once the run has ended and let go of the port, and stays.
  const working = useRef(new Set<number>());
  useEffect(() => {
    for (const t of threads) {
      const last = t.turns.at(-1);
      if (t.id === undefined || !last) continue;
      if (isRunning(last)) working.current.add(t.id);
      else if (working.current.delete(t.id) && last.events.some((e) => e.type === "preview")) {
        const [dir, command] = [t.workdir ?? t.repo, devCommandIn(t.repo)];
        if (command && !serverRunning(servers.servers[dir])) servers.start(dir, command);
      }
    }
  });
  const terminals = useTerminals(bridge);
  const trials = useTrial(bridge);
  const trialRunning = !!trials.trial && trialProgress(trials.trial).running;
  const notes = useNotes(bridge);
  const notesRunning = !!notes.notes && notesProgress(notes.notes).running;
  const testing = useStackTest(bridge);
  const testRunning = !!testing.test && testProgress(testing.test).running;
  // Scout's notes end with a few first tasks, offered on Home until the first thread.
  const notesResult = notes.notes && notesProgress(notes.notes).result;
  useEffect(() => {
    if (!notes.notes || notesResult?.status !== "ready") return;
    const repo = notes.notes.repo;
    const starters = startersIn(notesResult.notes);
    if (starters.length) setPrefs((now) => ({ starters: { ...now.starters, [repo]: starters } }));
  }, [notesResult]);
  const threadRunning = isRunning(thread?.turns.at(-1));
  const live = threads.filter((t) => isRunning(t.turns.at(-1)));
  const running = live.length > 0 || trialRunning || notesRunning || testRunning;
  const current = SECTIONS[section];

  // Setup opens on its own at launch when there's no saved key and it was never finished. It stays
  // open until it's finished, even once the key is saved along the way.
  const [inSetup, setInSetup] = useState(false);
  const refreshKey = useCallback(() => bridge.keyStatus().then(setKeyStatus), [bridge]);
  const [openaiKey, setOpenAIKey] = useState<KeyStatus | null>(null);
  const refreshOpenAIKey = useCallback(
    () => bridge.keyStatus("openai").then(setOpenAIKey, () => setOpenAIKey({ saved: false, fromEnv: false })),
    [bridge],
  );
  useEffect(() => {
    refreshOpenAIKey();
  }, [refreshOpenAIKey]);
  useEffect(() => {
    bridge.keyStatus().then(
      (status) => {
        setKeyStatus(status);
        if (!status.saved && !prefs.setupDone) setInSetup(true);
      },
      () => setKeyStatus({ saved: false, fromEnv: false }),
    );
    // Only at launch: forgetting the key later in Settings shouldn't pull the person into setup.
  }, [bridge]);

  // Changes whenever a thread gets its ledger id, starts or ends a run, is committed, or a running thread or trial
  // pays for a call, so today's spend keeps up with the work.
  const activity = [
    ...threads.map((t) => {
      const running = isRunning(t.turns.at(-1));
      // A question on the side pays too, and its cost counts toward the thread.
      const aside = `${t.asides?.length ?? 0}:${isRunning(t.asides?.at(-1))}`;
      return `${t.id}:${t.turns.length}:${running}:${aside}:${t.committed}:${running ? threadCost(t) : ""}`;
    }),
    trials.trial && trialRunning ? trialProgress(trials.trial).spent : "",
  ].join();
  // The ledger, read again whenever a run starts or ends: the thread list, today's spend for the daily limit,
  // recent tasks for Home's estimate, and Stack's Watching row.
  const [ledger, setLedger] = useState<LedgerThread[]>([]);
  // Moves on whenever the person renames, pins, archives or discards a thread, so the ledger is read again.
  const [ledgerTick, setLedgerTick] = useState(0);
  const reread = () => setLedgerTick((n) => n + 1);
  // Set once the ledger has been read, so the first read can count every thread as seen.
  const [ledgerRead, setLedgerRead] = useState(false);
  useEffect(() => {
    bridge
      .ledgerThreads()
      .then((all) => {
        setLedger(all);
        setLedgerRead(true);
      })
      .catch(() => setLedger([]));
    // Read again on a commit or on opening Threads too, so each thread shows where it got to.
  }, [bridge, activity, trialRunning, notesRunning, testRunning, section, ledgerTick]);
  const pulls = usePullRequests(bridge, prefs.notify);
  const mergedThreads = pulls.merged;
  const pastThreads = useMemo(
    () =>
      workThreads(ledger).map((t) => {
        const run = prefs.handEdited?.[t.id];
        const handEdited = run !== undefined && workRun(t)?.id === run;
        const merged = mergedThreads.includes(t.id);
        return handEdited || merged ? { ...t, ...(handEdited && { handEdited }), ...(merged && { merged }) } : t;
      }),
    [ledger, prefs.handEdited, mergedThreads],
  );
  // Threads the person hasn't put away: what Home, Agents and the projects count.
  const keptThreads = useMemo(() => pastThreads.filter((t) => !t.archivedAt), [pastThreads]);
  const liveIdsKey = live.map((t) => t.id).join();
  const liveIds = useMemo(() => new Set(live.flatMap((t) => (t.id === undefined ? [] : [t.id]))), [liveIdsKey]);

  // The thread the person is at. What's in view, which is two threads side by side, has no news for them.
  const viewing = section === "threads" ? thread?.id : undefined;
  // Two side by side need the room for two: in a narrower window the one the person is at has the page, and the
  // other comes back with the room.
  const roomy = useRoomy();
  const sides = roomy ? pair : null;
  const inViewKey = section === "threads" ? (sides ?? (shown ? [shown] : [])).map((h) => h.thread.id).join() : "";
  const inView = useMemo(() => new Set(inViewKey.split(",").filter(Boolean).map(Number)), [inViewKey]);
  // One that starts waiting while the person is elsewhere in Shoji says so in words here too: a mark in its tab is
  // easy to miss, and its row may be out of sight.
  const [called, setCalled] = useState<{ id: number; says: string } | null>(null);
  // The thread the person last had open on their phone, and when. One they're reading there needs no word here.
  const onPhone = useRef({ id: 0, at: 0 });
  useNotify(bridge, threads, inView, prefs.notify, (id, says) => {
    if (onPhone.current.id !== id || Date.now() - onPhone.current.at > 30_000) setCalled({ id, says });
  });
  // A committed thread may have a pull request opened outside Shoji: it's looked for once when the thread shows.
  const lookForPull = pulls.lookFor;
  useEffect(() => {
    if (thread?.id !== undefined && thread.committed && thread.branch) lookForPull(thread.id, thread.repo, thread.branch);
  }, [thread?.id, thread?.committed, thread?.branch, thread?.repo, lookForPull]);
  // A thread whose runs moved on since the person last looked at it is marked unread in the list. At the first
  // read of the ledger every thread counts as seen, so only what happens from then on is news.
  useEffect(() => {
    if (!ledgerRead) return;
    if (!prefs.seen) {
      setPrefs({ seen: Object.fromEntries(pastThreads.map((t) => [t.id, seenMark(t)])) });
      return;
    }
    const news = pastThreads.filter((t) => inView.has(t.id) && prefs.seen![t.id] !== seenMark(t));
    if (news.length) setPrefs((now) => ({ seen: { ...now.seen, ...Object.fromEntries(news.map((t) => [t.id, seenMark(t)])) } }));
  }, [ledgerRead, pastThreads, inView, prefs.seen]);
  const unread = useMemo(
    () =>
      new Set(
        keptThreads
          .filter((t) => prefs.seen && !(t.id in prefs.seen && prefs.seen[t.id] === seenMark(t)))
          .filter((t) => !inView.has(t.id) && !liveIds.has(t.id) && !t.discardedAt)
          .map((t) => t.id),
      ),
    [keptThreads, prefs.seen, inView, liveIds],
  );
  // The icon counts what waits for the person: unread threads that need them, and running ones asking to run a
  // command.
  const askingIds = new Set(
    live.filter((t) => foldRun(t.turns.at(-1)!.events).asking !== undefined).flatMap((t) => (t.id === undefined ? [] : [t.id])),
  );
  const asking = askingIds.size;
  const askingKey = [...askingIds].join();
  // What each thread open in this window has cost so far, read from its runs, so every place that shows a thread's
  // cost says one amount.
  const spent = new Map(threads.flatMap((t) => (t.id === undefined ? [] : [[t.id, threadCost(t)] as const])));
  // Every run going waits on the person: the window says so, rather than that it's running.
  const waitsOnYou = live.length > 0 && asking === live.length;
  const waiting = prefs.notify
    ? asking + keptThreads.filter((t) => unread.has(t.id) && threadState(t, liveIds).group === "Needs you").length
    : 0;
  useWaitingBadge(bridge, waiting);
  // And the project's commands, for / at the start of a task.
  const [projectCommands, setProjectCommands] = useState<SlashCommand[]>([]);
  useEffect(() => {
    setProjectFiles([]);
    setProjectCommands([]);
    if (!prefs.repo) return;
    let current = true;
    bridge.projectFiles(prefs.repo).then(
      (files) => current && setProjectFiles(files),
      () => {},
    );
    bridge.projectCommands(prefs.repo).then(
      (commands) => current && setProjectCommands(commands),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [bridge, prefs.repo, section]);

  const spentToday = useMemo(() => spentOn(ledger, new Date()), [ledger]);
  const [tier, setTier] = useState<Tier>("balanced");
  // Whatever starts counts with the most it may spend: a new thread with its whole limit, and one carried on with
  // what's left of it. Past the daily limit, Shoji asks first.
  const [ask, setAsk] = useState<Ask | null>(null);
  // A yes covers what it was asked about: the day may reach that total, so a thread allowed past the limit isn't
  // asked about again at each of its steps.
  const agreed = useRef({ day: "", upTo: 0 });
  // What the threads and the trial still running may yet spend. Each started with its whole limit counted, so
  // that money is spoken for until the run ends, and the next thing to start is weighed on top of it.
  const reserved =
    live.reduce((sum, t) => sum + Math.max(0, t.cap - threadCost(t)), 0) +
    (trials.trial && trialRunning ? Math.max(0, trials.trial.request.cap - trialProgress(trials.trial).spent) : 0);
  /** Whether starting this could take the day past its limit, past what the person has already said yes to. */
  const pastDay = (cap: number): boolean => {
    const allowed = agreed.current.day === new Date().toDateString() ? agreed.current.upTo : 0;
    return spentToday + reserved + cap > Math.max(prefs.dailyLimit, allowed + 1e-6);
  };
  const agree = (cap: number) => {
    agreed.current = { day: new Date().toDateString(), upTo: spentToday + reserved + cap };
  };
  const withinDay = (what: string, cap: number, go: () => void, no?: () => void): boolean => {
    if (!pastDay(cap)) {
      go();
      return true;
    }
    setAsk({
      spent: spentToday,
      reserved,
      cap,
      what,
      go: () => {
        agree(cap);
        go();
      },
      ...(no && { no }),
    });
    return false;
  };
  const anthropicKey = !!keyStatus && (keyStatus.saved || keyStatus.fromEnv);
  const openaiConnected = !!openaiKey && (openaiKey.saved || openaiKey.fromEnv);
  // Lists offer Anthropic's models always, as Setup asks for its key, and others once their provider is connected.
  const reaches = useCallback(
    (model: ModelId) => {
      const provider = providerOf(model);
      if (provider === "openai") return openaiConnected;
      if (provider === "chatgpt") return chatgpt.status === "signed-in";
      if (provider === "openrouter") return openrouter.status === "connected" && runnable(model);
      if (provider === "gemini") return gemini.status === "connected" && gemini.models.includes(model);
      if (provider === "local") return local.models.includes(model);
      if (provider === "claude-code" || provider === "codex") return codingAgents.kinds.includes(provider);
      return true;
    },
    [openaiConnected, chatgpt.status, openrouter.status, gemini.status, gemini.models, local.models, codingAgents.kinds],
  );
  // The one-tap stacks the person's connections allow, beside Anthropic's.
  const presets = providerPresets({
    anthropic: anthropicKey,
    openai: openaiConnected,
    chatgpt,
    ollama,
    agents: codingAgents,
    local,
    openrouterFree: openrouter.free,
    gemini: prefs.geminiTier === "free" ? { free: gemini.models } : { paid: gemini.models },
  });
  // What new threads run on: the person's own stack, or what they picked in its place in Home's drawer. A pick never
  // changes their own, which only Stack and Setup save.
  const pick = usePick(prefs.pick === undefined ? stack.left : prefs.pick, [
    ...(Object.keys(STACKS) as StackName[]).map((name) => ({ name: PRESETS[name], stack: STACKS[name] })),
    ...presets,
  ]);
  const inUse = pick?.stack ?? stack.stack;
  /** Saves the person's own stack. What they save is what they mean to run, so it takes a pick's place. */
  const saveOwn = (next: Stack) => stack.save(next).then(() => setPrefs({ pick: null }));
  // What a task in Home's box is likely to cost at the picked tier, and the most a thread may spend.
  const price = useMemo(() => {
    if (!prefs.showCosts) return undefined;
    const on = tierStack(inUse, tier);
    return {
      of: (task: string, route: Route) =>
        route.kind === "answer"
          ? routePrice(ledger, stackFor(route, on), "answer")
          : taskPrice(ledger, stackFor(route, on), task, route.kind === "quick"),
      free: (route: Route) => noCharge(stackFor(route, on)),
      most: prefs.cap,
    };
  }, [ledger, inUse, tier, prefs.showCosts, prefs.cap]);

  // Each step's provider must be connected: Anthropic by its key, ChatGPT by a sign-in. Ollama not running is said
  // when the thread starts.
  const unconnected = ROLES.map((role) => providerOf(inUse[role].model)).find((provider) =>
    provider === "anthropic"
      ? !anthropicKey
      : provider === "chatgpt"
        ? chatgpt.status === "signed-out"
        : provider === "openai"
          ? !openaiConnected
          : provider === "openrouter"
            ? openrouter.status === "disconnected"
            : provider === "gemini"
              ? gemini.status === "disconnected"
              : provider === "claude-code" || provider === "codex"
                ? codingAgents.status !== "looking" && !codingAgents.kinds.includes(provider)
                : false,
  );
  /** Where a thread can carry on when a provider's free tier or plan ran out: each preset, then the person's own
   *  stack, with Anthropic's models only when its key is saved. */
  const routesFor = (stackNow: Stack) => (limited: ProviderId) =>
    carryOnRoutes(
      stackNow,
      limited,
      [...presets, { name: "Your stack", stack: stack.stack }],
      (model) => (providerOf(model) === "anthropic" ? anthropicKey : reaches(model)),
      (provider) => (provider === "local" && local.name ? local.name : PROVIDER_NAMES[provider]),
    );
  const nameOf = (provider: ProviderId) => (provider === "local" && local.name ? local.name : PROVIDER_NAMES[provider]);
  /** Where a thread can be handed at any time: the person's own stack at the thread's tier, or a preset. */
  const handOffsFor = (stackNow: Stack) =>
    handOffs(
      stackNow,
      tierStack(stack.stack, tierOf(stackNow, stack.stack) ?? "balanced"),
      presets,
      (model) => (providerOf(model) === "anthropic" ? anthropicKey : reaches(model)),
      nameOf,
    );
  const hasKey = !unconnected;
  // Scheduled tasks start by themselves, never past the daily limit, since nobody may be here to say yes.
  useSchedules(
    prefs.schedules,
    (schedules) => setPrefs({ schedules }),
    (schedule) => {
      if (!hasKey) return "there was no API key";
      if (spentToday + reserved + prefs.cap > prefs.dailyLimit)
        return `it could have taken the day past your ${formatCost(prefs.dailyLimit)} limit`;
      start(schedule.task, schedule.repo, tierStack(inUse, schedule.tier), prefs.cap, false, [], true);
      return null;
    },
  );

  // The queue: once nothing runs, the first task in line starts, unless it would take the day past its limit,
  // when it waits and says so.
  const idle = live.length === 0 && !trialRunning && !notesRunning;
  useEffect(() => {
    const next = prefs.queue[0];
    if (!idle || !next || !hasKey || !ledgerRead) return;
    if (spentToday + reserved + prefs.cap > prefs.dailyLimit) {
      const held = `Waiting: it could take today past your ${formatCost(prefs.dailyLimit)} limit`;
      if (next.held !== held) setPrefs((now) => ({ queue: now.queue.map((q, i) => (i ? q : { ...q, held })) }));
      return;
    }
    setPrefs((now) => ({ queue: now.queue.filter((q) => q.id !== next.id) }));
    start(next.task, next.repo, tierStack(inUse, next.tier), prefs.cap, false, [], true);
  }, [idle, prefs.queue, hasKey, ledgerRead, spentToday]);

  const [startProblem, setStartProblem] = useState<string | null>(null);
  // A task brought back to Home to edit, or a new one carrying on a committed thread. `n` makes Home take it afresh.
  const [homeDraft, setHomeDraft] = useState<(HomeDraft & { n: number }) | null>(null);
  const bringHome = (repo: string, draft: HomeDraft) => {
    // What was being written on Home gives way to this, and can be put back.
    const written = draftFor("task");
    const attached = taskKept.current;
    if (written.trim() && written !== draft.task)
      setNote({
        text: "This took the place of the task you were writing",
        stays: true,
        action: {
          label: "Put mine back",
          run: () => {
            setNote(null);
            setHomeDraft((now) => ({ attachments: [], ...attached, task: written, n: (now?.n ?? 0) + 1 }));
            setSection("home");
          },
        },
      });
    setPrefs({ repo });
    setStartProblem(null);
    taskKept.current = null;
    setHomeDraft((now) => ({ ...draft, n: (now?.n ?? 0) + 1 }));
    setSection("home");
  };
  // A past thread being read back from the ledger, shown at once by its title while its runs load.
  const [opening, setOpening] = useState<LedgerThread | null>(null);
  // Whether the next thread shown was opened by the person in place of another, so it swaps in with a short fade.
  // A thread that appears by itself (one restored at launch, a new run) is just there.
  const [swapNext, setSwapNext] = useState(false);
  useEffect(() => setSwapNext(false), [shownKey]);
  const openRecord = async (record: LedgerThread, stay = false) => {
    if (!stay) setSection("threads");
    // A thread the list leaves out, since it shows another project's, brings every project back.
    if (!stay && prefs.listProject && prefs.listProject !== record.repo) setPrefs({ listProject: null });
    if (record.id === thread?.id) return;
    if (!stay) setSwapNext(true);
    if (showId(record.id)) return;
    setOpening(record);
    try {
      open(await reopen(bridge, record, prefs.cap));
    } catch (error) {
      setSwapNext(false);
      throw error;
    } finally {
      setOpening((now) => (now?.id === record.id ? null : now));
    }
  };
  // Builds a plan from Agents. A thread from before Shoji opened is read back first, then built.
  const [toBuild, setToBuild] = useState<number | null>(null);
  useEffect(() => {
    if (toBuild === null || !elsewhere.holds(toBuild)) return;
    elsewhere.build(toBuild);
    setToBuild(null);
  }, [toBuild, elsewhere]);
  const buildFrom = (record: LedgerThread) => {
    const go = async () => {
      if (elsewhere.holds(record.id)) return elsewhere.build(record.id);
      setToBuild(record.id);
      open(await reopen(bridge, record, prefs.cap));
    };
    const on = stackOf(record.stack);
    const cost = record.runs.flatMap((r) => r.calls).reduce((sum, call) => sum + call.cost, 0);
    if (on && noCharge(on)) void go();
    else withinDay("Building this plan", Math.max(0, (savedCap(record) ?? prefs.cap) - cost), go);
  };

  // Opens a thread on what it changed, from Agents.
  const [showing, setShowing] = useState<{ id: number; pane: Pane } | null>(null);
  const showed = useCallback(() => setShowing(null), []);

  // Receipts opened on one thread's receipt, from the thread.
  const [receiptFor, setReceiptFor] = useState<number | null>(null);
  const viewReceipt = (id: number) => {
    setReceiptFor(id);
    setSection("receipts");
  };
  useEffect(() => {
    if (section !== "receipts") setReceiptFor(null);
  }, [section]);

  // The box for a new task, in Threads with no thread on show.
  const newTask = () => {
    close();
    setSection("threads");
  };
  // From any button that says New thread, the cursor is in the box, as it is from Ctrl+N.
  const openNew = () => {
    newTask();
    arrive();
  };
  // Each thread the person opens stays open as a tab until they close it.
  useEffect(() => {
    const id = thread?.id;
    if (id === undefined || section !== "threads") return;
    setPrefs((now) => (now.tabs.includes(id) ? {} : { tabs: [...now.tabs, id] }));
  }, [thread?.id, section]);
  // A tab shows its thread as the ledger has it, or, for a run so new the ledger hasn't been read since, as it runs.
  const tabThreads: TabItem[] = prefs.tabs.flatMap((id) => {
    const record = pastThreads.find((t) => t.id === id);
    if (record)
      return record.archivedAt || record.discardedAt
        ? []
        : [{ id, title: threadTitle(record), ...threadState(record, liveIds, askingIds), waiting: askingIds.has(id) }];
    const held = live.find((t) => t.id === id);
    return held ? [{ id, title: liveTitle(held), status: "Running", waiting: askingIds.has(id) }] : [];
  });
  // Two threads side by side: a tab dragged into the page, or Open beside in a thread's menu.
  const openThreadBeside = (id: number, at: SideAt = "right") => {
    const held = threads.find((t) => t.id === id);
    const record = pastThreads.find((t) => t.id === id);
    setSection("threads");
    // It's the one the person is at now, so the cursor goes to its box, as it does in a thread opened alone.
    const put = (thread: Parameters<typeof openBeside>[0]) => {
      openBeside(thread, at);
      arrive();
    };
    if (held) put(held);
    else if (record) reopen(bridge, record, prefs.cap).then(put, failed);
  };
  const [drag, setDrag] = useState<TabDrag | null>(null);
  /** Where a tab let go here would land: the half of the page it's over, or all of it when no thread is there. */
  const landingOf = ({ id, x, y }: TabDrag): Landing | null => {
    const page = document.querySelector("main.main")?.getBoundingClientRect();
    if (!page || x < page.left || x > page.right || y < page.top || y > page.bottom) return null;
    if (section !== "threads" || !shown || opening) return "all";
    // The thread that has the page has nothing to stand beside but itself.
    if (!sides && shown.thread.id === id) return null;
    return x < page.left + page.width / 2 ? "left" : "right";
  };
  // Whether two were on the page before this draw, and which one the person is closing: only those slide.
  const wereTwo = useRef(false);
  const leavingSide = useRef<number | null>(null);
  useEffect(() => {
    wereTwo.current = !!sides && section === "threads";
    leavingSide.current = null;
  });
  const putSideAway = (key: number) => {
    leavingSide.current = key;
    closeSide(key);
    arrive();
  };
  /** Takes a thread off the page, leaving the one beside it if there is one. */
  const letGo = (id: number) => {
    const side = pair?.find((h) => h.thread.id === id);
    if (side) putSideAway(side.key);
    else if (thread?.id === id) close();
  };
  // Puts the next tab beside the thread on show, or, with two on the page, puts the other one away.
  const turnBeside = () => {
    if (section !== "threads" || !shown) return;
    const other = sides?.find((h) => h.key !== shown.key);
    if (other) return putSideAway(other.key);
    if (!roomy) return setNote({ text: "Two threads need a wider window" });
    const at = tabThreads.findIndex((t) => t.id === shown.thread.id);
    const next = tabThreads[at + 1] ?? tabThreads[at - 1];
    if (next) openThreadBeside(next.id);
    else setNote({ text: "Open another thread, and it can stand beside this one" });
  };
  const openTab = (id: number) => {
    const record = pastThreads.find((t) => t.id === id);
    if (record) openRecord(record).catch(() => {});
    else if (showId(id)) setSection("threads");
  };
  // Closing the tab on show moves to the tab beside it, or Home when it was the last.
  const closeTab = (id: number) => {
    const at = tabThreads.findIndex((t) => t.id === id);
    const rest = tabThreads.filter((t) => t.id !== id);
    setPrefs({ tabs: rest.map((t) => t.id) });
    arrive();
    const beside = pair?.find((h) => h.thread.id === id);
    if (beside && !opening) return putSideAway(beside.key);
    if (section !== "threads" || (opening?.id ?? thread?.id) !== id) return;
    const next = rest[Math.min(at, rest.length - 1)];
    if (next) openTab(next.id);
    else {
      close();
      setSection("home");
    }
  };
  const restored = useRef(false);
  useEffect(() => {
    if (!ledgerRead || restored.current) return;
    restored.current = true;
    const left = keptThreads.find((t) => t.id === prefs.place?.thread);
    if (left) openRecord(left, true).catch(() => {});
  }, [ledgerRead]);
  useEffect(() => {
    if (restored.current) setPrefs({ place: { section, ...(thread?.id !== undefined && { thread: thread.id }) } });
  }, [section, thread?.id, ledgerRead]);
  // A project removed from the list stays away until it's open or a thread starts in it again.
  const projects = useMemo(
    () =>
      projectsFrom(keptThreads, liveIds, prefs.repo, askingIds).filter(
        (p) => p.repo === prefs.repo || !(p.last <= (prefs.hiddenProjects[p.repo] ?? -1)),
      ),
    [keptThreads, liveIdsKey, askingKey, prefs.repo, prefs.hiddenProjects],
  );
  const openProject = (repo: string) => {
    setPrefs({ repo });
    setStartProblem(null);
  };
  // Taking a project off the lists hides it until it gets a new thread. Its threads stay.
  const removeProject = (repo: string) => {
    setPrefs((now) => ({ hiddenProjects: { ...now.hiddenProjects, [repo]: Date.now() } }));
    setNote({
      text: `Removed ${folderName(repo)} from the list. Its threads stay.`,
      undo: () =>
        setPrefs((now) => {
          const { [repo]: _, ...rest } = now.hiddenProjects;
          return { hiddenProjects: rest };
        }),
    });
  };
  const projectSaysOf = (repo: string) => projectSays(projects.find((p) => p.repo === repo), new Date());
  // Every project's, as Agents and the sidebar count them, so the number is one number.
  const recent = useMemo(
    () =>
      keptThreads
        .map((thread) => ({ thread, ...threadState(thread, liveIds, askingIds) }))
        .filter((t) => t.group !== "Earlier")
        .map((t) => ({ ...t, status: askingIds.has(t.thread.id) ? "Waiting for you" : t.status })),
    [keptThreads, liveIdsKey, askingKey],
  );

  // A short note after an action, with Undo when it can be undone.
  const [note, setNote] = useState<Note | null>(null);
  const closeNote = useCallback(() => setNote(null), []);
  const calledAbout = useRef<number | null>(null);
  useEffect(() => {
    if (!called) return;
    const { id, says } = called;
    calledAbout.current = id;
    setCalled(null);
    setNote({
      text: says,
      stays: true,
      action: {
        label: "Open",
        run: () => {
          setNote(null);
          openTab(id);
        },
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [called]);
  // Once the person is there, the note has done its job.
  useEffect(() => {
    if (viewing === undefined || viewing !== calledAbout.current) return;
    calledAbout.current = null;
    setNote((now) => (now?.stays && now.action?.label === "Open" ? null : now));
  }, [viewing]);
  const lastShown = useRef<string | null>(null);
  /** Moves a thread's next runs to another stack, and keeps it in the ledger so a reopened thread runs on it too. */
  const keepStack = (id: number | undefined, next: Stack) => {
    if (id === undefined) return;
    patch(id, { stack: next });
    bridge.setThreadStack(id, next).then(reread, failed);
  };
  const failed = (error: unknown) => {
    lastShown.current = String(error).replace(/^Error: /, "");
    setNote({ text: lastShown.current, problem: true });
  };
  // What the last stack test found, for a report: why it couldn't run, or each role's line.
  const testFound = () => {
    const last = testing.test;
    if (!last || testProgress(last).running) return null;
    return testProgress(last).stopped ?? testLines(last, last.stack).map((line) => line.text).join(" ");
  };
  const diagnosticsNow = (using: Stack = inUse) =>
    diagnostics({
      version: __APP_VERSION__,
      userAgent: navigator.userAgent,
      anthropic: keyStatus,
      openai: openaiKey,
      chatgpt: chatgpt.status,
      openrouter: openrouter.status,
      gemini: `${gemini.status}, ${prefs.geminiTier === "free" ? "free tier" : "paid"}`,
      ollama: { status: ollama.status, models: ollama.models.length },
      agents: codingAgents.kinds,
      stack: using,
      pricesListed: pricesListed(),
      threads,
      lastShown: lastShown.current,
      stackTest: testFound(),
    });
  const copyDiagnostics = () =>
    navigator.clipboard.writeText(diagnosticsNow()).then(() => setNote({ text: "Copied diagnostics" }), () => failed(NOT_COPIED));
  // Opens a bug report on GitHub with the diagnostics filled in, and what went wrong when it starts from a failure.
  // The person submits it there, or doesn't.
  const reportProblem = (problem?: string | null, details = diagnosticsNow()) =>
    void bridge
      .reportProblem(
        reportFields({ version: __APP_VERSION__, userAgent: navigator.userAgent, diagnostics: details, problem }),
      )
      .catch(failed);
  // A newer Shoji waits at the foot of the window, behind any other note, until nothing runs.
  const update = useUpdate(given, prefs.checkUpdates, running, failed);
  // What's new, once, on the first open after an update. A new install starts from this release.
  useEffect(() => {
    const news = whatsNew(__APP_VERSION__, prefs.seenVersion, prefs.setupDone);
    const at = newsIsIn(__APP_VERSION__);
    if (news)
      setNote({
        text: news,
        stays: true,
        action: {
          label: at === "stack" ? "Open Stack" : at === "phone" ? "Set up your phone" : "See them",
          run: () => {
            if (at === "stack") setSection("stack");
            else openSettings(at);
            setNote(null);
          },
        },
      });
    if (prefs.seenVersion !== minorOf(__APP_VERSION__)) setPrefs({ seenVersion: minorOf(__APP_VERSION__) });
    // Only at launch.
  }, []);
  // The thread whose name is being edited, in the list or the title bar.
  const [renaming, setRenaming] = useState<number | null>(null);
  const actions: ThreadActions = {
    rename: (t) => setRenaming(t.id),
    receipt: (t) => viewReceipt(t.id),
    pin: (t, pinned) => bridge.pinThread(t.id, pinned).then(reread, failed),
    archive: (t, archived) =>
      bridge.archiveThread(t.id, archived).then(() => {
        reread();
        if (!archived) return setNote({ text: `Brought back "${threadTitle(t)}"` });
        letGo(t.id);
        setNote({
          text: `Archived "${threadTitle(t)}"`,
          undo: () => bridge.archiveThread(t.id, false).then(reread, failed),
        });
      }, failed),
    discard: (t) =>
      bridge.discardThread(t.id).then(() => {
        reread();
        patch(t.id, { discarded: true, workdir: undefined });
        letGo(t.id);
        setNote({ text: `Discarded the work of "${threadTitle(t)}"` });
      }, failed),
    reveal: (t) =>
      bridge.revealFolder(t.workdir && !t.committed && !t.discardedAt ? t.workdir : t.repo).catch(failed),
    beside: (t) =>
      roomy && section === "threads" && shown && !inView.has(t.id) && !t.archivedAt && !t.discardedAt
        ? () => openThreadBeside(t.id)
        : undefined,
    copyBranch: (t) =>
      navigator.clipboard.writeText(t.branch).then(() => setNote({ text: `Copied ${t.branch}` }), () => failed(NOT_COPIED)),
  };
  const menuFor = (t: LedgerThread) => threadMenu(t, actions, liveIds.has(t.id));
  const renamed = (t: LedgerThread, title: string | null) => {
    setRenaming(null);
    if (title === null) return;
    patch(t.id, { title });
    bridge.renameThread(t.id, title).then(reread, failed);
  };

  // Search, from the title bar or Ctrl+K (⌘K on a Mac), anywhere in the app.
  const [searching, setSearching] = useState(false);
  // The title bar's slot, which the thread on show fills with its own controls.
  const [bar, setBar] = useState<HTMLElement | null>(null);
  // The app's own keys, read afresh on each press, since what they do depends on what's on show.
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey.current(e);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);
  const searchItems = (): SearchItem[] => [
    ...actionItems(),
    ...pastThreads.map((t) => ({
      id: `thread-${t.id}`,
      group: "Threads",
      label: threadTitle(t),
      mark: <StateMark status={threadState(t, liveIds).status} waiting={askingIds.has(t.id)} />,
      detail: `${t.archivedAt ? "Archived" : askingIds.has(t.id) ? "Waiting for you" : threadState(t, liveIds).status} · ${folderName(t.repo)} · ${when(t.startedAt, new Date())}`,
      terms: `${t.branch} ${t.task} thread ${t.committed ?? ""} ${folderName(t.repo)} changes diff ${dayWords(t.startedAt, new Date())}`,
      run: () => {
        openRecord(t).catch(failed);
        arrive();
      },
    })),
    // A thread's receipt, once the word is typed: before that it would only repeat the threads.
    ...pastThreads
      .filter((t) => t.runs.some((r) => r.calls.length))
      .map((t) => ({
        id: `receipt-${t.id}`,
        group: "Receipts",
        label: threadTitle(t),
        detail: `Receipt · ${formatCost(threadSpend(t))} · ${when(t.startedAt, new Date())}`,
        terms: t.committed ?? "",
        needs: "receipts",
        run: () => viewReceipt(t.id),
      })),
    ...projects.map((p) => ({
      id: `project-${p.repo}`,
      group: "Projects",
      label: folderName(p.repo),
      detail: p.repo,
      terms: "project folder new thread",
      run: () => {
        arrive();
        setPrefs({ repo: p.repo });
        setStartProblem(null);
        setSection("home");
      },
    })),
    ...PLACES.map(({ id, terms, names }) => ({
      id: `section-${id}`,
      group: "Go to",
      label: SECTIONS[id].label,
      terms,
      ...(names && { names }),
      ...(id === "stack" && { detail: "Which model takes each step" }),
      run: () => {
        setSection(id);
        arrive();
      },
    })),
    ...SETTINGS_PAGES.map((page) => ({
      id: `settings-${page.id}`,
      group: "Settings",
      label: page.label,
      detail: `Settings · ${page.group}`,
      run: () => {
        openSettings(page.id);
        arrive();
      },
    })),
    // Each setting by its own name, once something is typed: with nothing typed the pages are enough.
    ...SETTINGS_ROWS.map((row) => ({
      id: `setting-${row.page}-${row.label}`,
      group: "Settings",
      label: row.label,
      detail: SETTINGS_PAGES.find((p) => p.id === row.page)!.label,
      terms: row.terms,
      run: () => {
        openSettings(row.page, row.label);
        arrive(".srow[data-found] :is(button, input, textarea)");
      },
    })),
  ];

  const agents = useMemo(
    () =>
      keptThreads
        .map((record) => ({ record, ...threadState(record, liveIds) }))
        .filter((a) => a.group !== "Earlier")
        .sort((a, b) => (a.group === b.group ? 0 : a.group === "Running" ? -1 : 1))
        .map(({ record, status }) => ({ record, status, live: threads.find((t) => t.id === record.id) })),
    [keptThreads, liveIdsKey, threads],
  );

  // The thread on show as the ledger has it, for its actions.
  const shownRecord = thread?.id === undefined ? undefined : pastThreads.find((t) => t.id === thread.id);

  const pickProject = async () => {
    const repo = await bridge.pickProject();
    if (repo) {
      setPrefs({ repo });
      setStartProblem(null);
    }
  };

  // Earlier threads a new task can name with @, and what they planned and heard back, for the task's context.
  const mentionable = useMemo(() => keptThreads.map((t) => ({ id: t.id, title: threadTitle(t) })), [keptThreads]);
  const mentionedContext = async (task: string) => {
    const named = threadsMentioned(task);
    const found = keptThreads.filter((t) => named.includes(threadTitle(t)));
    const parts: string[] = [];
    for (const t of found) {
      const run = t.runs.at(-1);
      if (!run) continue;
      const result = foldRun(await bridge.runEvents(run.id).catch(() => [])).result;
      if (!result) continue;
      const said = [
        result.plan && `Its plan:\n${partsOf(result.plan).plan}`,
        reviewNotes(result.review) && `Its review said:\n${reviewNotes(result.review)}`,
      ].filter(Boolean);
      if (said.length) parts.push(`From “${threadTitle(t)}”:\n\n${said.join("\n\n")}`);
    }
    return parts.length ? `The task names earlier threads. What they planned and what their reviews said:\n\n${parts.join("\n\n")}` : undefined;
  };

  // The box a new task is written in, on Home and in Threads when no thread is on show.
  const taskProps: ComponentProps<typeof HomeView> = {
    drawer: (route: Route, racers?: Tier[]) => (
      <StackDrawer
        {...(racers && { racing: racers.map((t) => ({ name: TIERS[t].label, stack: tierStack(inUse, t) })) })}
        stack={stackFor(route, tierStack(inUse, tier))}
        route={route.kind}
        own={stack.stack}
        pick={pick}
        // Claude's presets are there with an Anthropic key, and the one in use always, under the names Stack gives them.
        presets={[
          ...(Object.keys(STACKS) as StackName[])
            .filter((name) => anthropicKey || sameStack(STACKS[name], inUse))
            .map((name) => ({ name: PRESETS[name], stack: STACKS[name] })),
          ...presets,
        ]}
        open={prefs.stepsOpen}
        onToggle={() => setPrefs((now) => ({ stepsOpen: !now.stepsOpen }))}
        onPick={(next) => setPrefs({ pick: next })}
        onOpenStack={() => {
          // A step changed here goes along, so it can be saved there.
          if (pick?.edited && !stackDraft) setStackDraft(pick.stack);
          setSection("stack");
        }}
        {...(tier !== "balanced" && !racers && { quality: { name: TIERS[tier].label, drop: () => setTier("balanced") } })}
      />
    ),
    draft: homeDraft,
    repo: prefs.repo,
    hasKey,
    unconnected,
    onPickProject: pickProject,
    projects: projects.map((p) => p.repo),
    starters: (prefs.repo && prefs.starters[prefs.repo]) || [],
    onChooseProject: openProject,
    projectSays: projectSaysOf,
    onRevealProject: (repo: string) => void bridge.revealFolder(repo).catch(failed),
    onRemoveProject: removeProject,
    onOpenSettings: () => openSettings("models"),
    kept: taskKept,
    problem: startProblem,
    planFirst: prefs.planFirst,
    onTogglePlanFirst: () => setPrefs({ planFirst: !prefs.planFirst }),
    tier,
    onTier: setTier,
    price,
    onPickAttachments: () => bridge.pickAttachments(),
    onSavePasted: async (image) =>
      bridge.saveAttachment(image.name || "pasted.png", Array.from(new Uint8Array(await image.arrayBuffer()))),
    files: projectFiles,
    commands: projectCommands,
    threads: mentionable,
    showCosts: prefs.showCosts,
    onQueue: (task) => {
      if (!prefs.repo) return;
      setPrefs({ queue: [...prefs.queue, { id: crypto.randomUUID(), task, repo: prefs.repo, tier }] });
      setSection("threads");
    },
    onSchedule: (task, when) => {
      if (!prefs.repo) return;
      const schedule = { id: crypto.randomUUID(), task, repo: prefs.repo, tier, created: Date.now(), ...when };
      setPrefs({ schedules: [...prefs.schedules, schedule] });
      setSection("threads");
    },
    onStart: async (task, attachments, from, route) => {
      const repo = prefs.repo;
      if (!repo) return false;
      // Checked here so the task stays in the composer while the person sorts the folder out.
      const problem = await folderProblem(bridge, repo);
      setStartProblem(problem);
      if (problem) return false;
      const context = await mentionedContext(task);
      return withinDay("This thread", prefs.cap, () => {
        taskKept.current = null;
        setSection("threads");
        setHomeDraft(null);
        const tiered = tierStack(inUse, tier);
        start(task, repo, tiered, prefs.cap, prefs.planFirst, attachments, false, from, context, {
          ...(route?.kind === "quick" && { quick: true }),
          ...(route?.kind === "led" && { lead: true }),
          ...(route?.kind === "answer" && { answer: true }),
          ...(route?.model && { once: stackFor(route, tiered) }),
        });
      });
    },
    onRace: async (task, attachments, from) => {
      const repo = prefs.repo;
      if (!repo) return false;
      const problem = await folderProblem(bridge, repo);
      setStartProblem(problem);
      if (problem) return false;
      const context = await mentionedContext(task);
      const tiers = raceTiers(tier, inUse);
      // Each entrant may spend up to the per-thread limit, so the day is asked about for all of them at once.
      return withinDay("This race", prefs.cap * tiers.length, () => {
        taskKept.current = null;
        setSection("threads");
        setHomeDraft(null);
        const id = crypto.randomUUID();
        const entrant = (at: number, change: (e: Race["entrants"][number]) => Race["entrants"][number] | null) =>
          setPrefs((now) => ({
            races: now.races.map((r) =>
              r.id === id
                ? { ...r, entrants: r.entrants.flatMap((e, i) => (i === at ? (change(e) ?? []) : [e])) }
                : r,
            ),
          }));
        setPrefs((now) => ({
          races: [...now.races, { id, repo, task, at: Date.now(), entrants: tiers.map((t) => ({ tier: t })) }],
        }));
        tiers.forEach((t, i) =>
          // The tier the person chose is on show; the cheaper ones run beside it. Every entrant takes the full
          // route without pausing after the plan, so they finish on equal terms.
          start(task, repo, tierStack(inUse, t), prefs.cap, false, attachments, t !== tier, from, context).then(
            // One that couldn't start leaves the race, and is said in its own thread.
            (thread) => entrant(i, (e) => (thread === undefined ? null : { ...e, thread })),
          ),
        );
      });
    },
    racers: raceTiers(tier, inUse),
    raceHint: raceHint(prefs.races, prefs.repo),
    routeForMe: prefs.routeForMe,
    stack: tierStack(inUse, tier),
    base: inUse,
    baseName: pickName(pick),
  };

  const raced = useMemo(
    () => new Map(prefs.races.flatMap((r) => r.entrants.flatMap((e) => (e.thread === undefined ? [] : [[e.thread, TIERS[e.tier].label] as const])))),
    [prefs.races],
  );
  // A race is decided once an entrant passes and none still running can come in cheaper. Those are stopped, as
  // they can't win, and the result is kept as it was then.
  const spentKey = [...spent].join();
  useEffect(() => {
    for (const race of prefs.races) {
      if (race.result || race.entrants.some((e) => e.thread === undefined)) continue;
      const decided = decide(standings(race, ledger, spent));
      if (!decided) continue;
      setPrefs((now) => ({
        races: now.races.map((r) => (r.id === race.id ? { ...r, result: decided.result } : r)),
      }));
      const winner = decided.result.winner;
      decided.stop.forEach((id) =>
        elsewhere.stop(
          id,
          `Shoji stopped this thread: ${winner ? TIERS[winner].label : "Another tier"} passed for less than this one had already spent, so it couldn't win the race.`,
        ),
      );
    }
    // `spent` is new each render; its key says when it changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.races, ledger, spentKey, elsewhere]);

  /** What the phone is told instead when starting this could take the day past its limit, unless they've said yes. */
  const phoneLimit = (what: string, cap: number, on: Stack, over?: boolean): { past: string } | null => {
    if (noCharge(on) || !pastDay(cap)) return null;
    if (over) {
      agree(cap);
      return null;
    }
    return {
      past: `Today has cost ${formatCost(spentToday)} of your ${formatCost(prefs.dailyLimit)} daily limit. ${what} may spend up to ${formatCost(cap)}, which could take today past it.`,
    };
  };
  // Shoji on the person's phone: it reads the same threads, and its presses do what the same buttons do here.
  const phone = usePhone(bridge, prefs.phone, {
    look: lookOf(prefs),
    list: () => ({
      rows: phoneRows(pastThreads, threads, liveIds, askingIds),
      ...(prefs.showCosts && { today: { spent: formatCost(spentToday), limit: formatCost(prefs.dailyLimit) } }),
      projects: [...new Set([...(prefs.repo ? [prefs.repo] : []), ...projects.map((p) => p.repo)])].map((repo) => ({
        repo,
        name: folderName(repo),
      })),
      ...(!hasKey && { cantStart: "Finish setting up a provider on your computer first." }),
      cap: formatCost(prefs.cap),
      planFirst: prefs.planFirst,
    }),
    held: (id) => threads.find((t) => t.id === id),
    record: (id) => pastThreads.find((t) => t.id === id),
    shown: (id) => {
      onPhone.current = { id, at: Date.now() };
      const record = pastThreads.find((t) => t.id === id);
      if (record && prefs.seen && prefs.seen[id] !== seenMark(record)) {
        setPrefs((now) => ({ seen: { ...now.seen, [id]: seenMark(record) } }));
      }
      if (called?.id === id) setCalled(null);
    },
    reopen: (record) => reopen(bridge, record, prefs.cap),
    view: (thread, files) =>
      phoneThread(thread, {
        files,
        more: prefs.cap,
        showCosts: prefs.showCosts,
        handEdited: !!pastThreads.find((t) => t.id === thread.id)?.handEdited,
      }),
    press: (thread, asked) => {
      const held = bring(thread);
      return press(held.thread, asked, {
        on: actionsOn(held),
        more: prefs.cap,
        noGuess: !prefs.routeForMe,
        reaches,
        limit: phoneLimit,
        allow: (yes) => actionsOn(held).answer(yes, prefs.permission),
        commit: () => actionsOn(held).commit(prefs.costInGit).then(reread),
        retry: async () => {
          const open = await start(thread.task, thread.repo, thread.stack, thread.cap, prefs.planFirst, thread.attachments, true);
          // The first try ended before it had a plan, so it holds no work, as when it's tried again here.
          if (open !== undefined && thread.id !== undefined) bridge.discardThread(thread.id).then(reread, () => {});
          return open;
        },
      });
    },
    start: async ({ repo, task, over }) => {
      const problem = await folderProblem(bridge, repo);
      if (problem) return { problem };
      const tiered = tierStack(inUse, tier);
      const said = readMessage(task, { place: "home", can: () => false, reaches, noGuess: !prefs.routeForMe });
      const route: Route = "route" in said ? said.route : { kind: "task" };
      const refused = phoneLimit("This task", prefs.cap, tiered, over);
      if (refused) return refused;
      const open = await start(task, repo, tiered, prefs.cap, prefs.planFirst, [], true, undefined, undefined, {
        ...(route.kind === "quick" && { quick: true }),
        ...(route.kind === "answer" && { answer: true }),
        ...(route.model && { once: stackFor(route, tiered) }),
      });
      return open === undefined ? { problem: COULDNT_START } : { done: true, open };
    },
  });
  useEffect(() => {
    bridge.setZoom(prefs.textSize).catch(() => {});
  }, [bridge, prefs.textSize]);

  // The threads in the list's order, for stepping through them from the keyboard.
  const filtered = prefs.listProject && pastThreads.some((t) => t.repo === prefs.listProject);
  const order = listOrder(filtered ? pastThreads.filter((t) => t.repo === prefs.listProject) : pastThreads, liveIds, askingIds);
  const stepThreads = (by: number, only?: (t: LedgerThread) => boolean) => {
    // The next one that needs the person can be in a project the list leaves out: opening it shows them all.
    const pool = only ? listOrder(pastThreads, liveIds, askingIds).filter((t) => only(t) || t.id === thread?.id) : order;
    const at = pool.findIndex((t) => t.id === thread?.id);
    const next = at < 0 ? (by > 0 ? pool[0] : pool.at(-1)) : pool[(at + by + pool.length) % pool.length];
    if (next && next.id !== thread?.id) openRecord(next).catch(failed);
    if (next) arrive();
  };
  // Along the title bar's tabs, Home first, as their order shows.
  const stepTabs = (by: number) => {
    const stops = [null, ...tabThreads.map((t) => t.id)];
    const at = section === "home" ? 0 : section === "threads" && thread ? stops.indexOf(thread.id ?? -1) : -1;
    const next = stops[at < 0 ? (by > 0 ? 0 : stops.length - 1) : (at + by + stops.length) % stops.length];
    if (next === null) setSection("home");
    else openTab(next);
    arrive();
  };
  const nextNeedingYou = () =>
    stepThreads(1, (t) => askingIds.has(t.id) || threadState(t, liveIds).group === "Needs you");
  const resize = (by: number) =>
    setPrefs((now) => {
      const known = TEXT_SIZES.indexOf(now.textSize);
      const at = known < 0 ? TEXT_SIZES.indexOf(1) : known;
      return { textSize: TEXT_SIZES[Math.min(Math.max(at + by, 0), TEXT_SIZES.length - 1)] };
    });
  const canBuild =
    !!thread &&
    !threadRunning &&
    !thread.committed &&
    foldRun(thread.turns.at(-1)?.events ?? []).result?.status === "planned";
  const openShortcuts = () => openSettings("shortcuts");

  useKeepFocus();
  // The focus follows the person to the place on show: see `arrive`.
  const placeKey = `${section}:${section === "threads" ? `${opening ? "opening" : ""}${opening?.id ?? thread?.id ?? shownKey ?? "new"}` : ""}:${inSetup}`;
  const landedOnce = useRef(false);
  useEffect(() => {
    const to = landing.current;
    landing.current = null;
    // Shoji opens with the cursor in Home's box, and leaves a thread it opens on alone.
    const first = !landedOnce.current;
    landedOnce.current = true;
    if (first && section !== "home") return;
    if (!to && !focusLost()) return;
    const on = to?.on ? document.querySelector<HTMLElement>(to.on) : null;
    if (on) on.focus({ preventScroll: true });
    else land();
  }, [placeKey, arrived]);

  onKey.current = (e) => {
    const mod = isMac ? e.metaKey : e.ctrlKey;
    if (mod && !e.altKey && ["=", "+", "-", "0"].includes(e.key)) {
      e.preventDefault();
      if (e.key === "0") setPrefs({ textSize: 1 });
      else resize(e.key === "-" ? -1 : 1);
      return;
    }
    if (inSetup) return;
    if (e.key === "Tab" && e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      stepTabs(e.shiftKey ? -1 : 1);
      return;
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      stepThreads(e.key === "ArrowDown" ? 1 : -1);
      return;
    }
    // A shell keeps Ctrl+W, which takes back a word there.
    if (e.key.toLowerCase() === "w" && e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
      if ((e.target as Element).closest?.(".terminal")) return;
      e.preventDefault();
      if (section === "threads" && thread?.id !== undefined) closeTab(thread.id);
      return;
    }
    if (!e.defaultPrevented && arrowsInTray(e)) return e.preventDefault();
    // A page is read with the keys that move down a page, also while the focus is beside it, as on its name in a list.
    const by = { PageUp: -0.85, PageDown: 0.85, Home: -Infinity, End: Infinity }[e.key];
    if (by && !e.defaultPrevented && !mod && !e.altKey && !e.shiftKey) {
      const at = e.target as Element;
      const view = document.querySelector(".smain, .settings, .agents, .rmain, .tside[data-on] .convo > .scroll");
      if (view && !view.contains(at) && !at.closest?.('input, textarea, select, [role="menu"], [role="dialog"], [role="alertdialog"], #side-panel')) {
        e.preventDefault();
        view.scrollTo({ top: Number.isFinite(by) ? view.scrollTop + by * view.clientHeight : by < 0 ? 0 : view.scrollHeight });
        return;
      }
    }
    // The box to write in has the focus, and an empty one has nowhere to page to: the conversation has.
    if ((e.key === "PageUp" || e.key === "PageDown") && (e.target as Element).closest?.(".convo form.composer")) {
      const view = document.querySelector(".tside[data-on] .convo > .scroll");
      e.preventDefault();
      view?.scrollBy({ top: (e.key === "PageUp" ? -0.85 : 0.85) * view.clientHeight });
      return;
    }
    if (e.key === "Escape") {
      // Esc stops the thread on show, unless it's closing something else or there's writing in the box.
      const field = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      const busy = document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]');
      if (e.defaultPrevented || busy) return;
      // In Settings, Esc leaves a field first, with what's written there, and closes Settings on the next.
      if (section === "settings" && field && (e.target as HTMLInputElement).value !== "") {
        e.preventDefault();
        return land();
      }
      if (field && (e.target as HTMLInputElement).value !== "") return;
      if (section === "threads" && threadRunning) {
        e.preventDefault();
        stop();
      } else if (section === "settings") {
        e.preventDefault();
        closeSettings();
      }
      return;
    }
    if (!mod || e.altKey) return;
    const key = e.key.toLowerCase();
    if (e.shiftKey) {
      if (key === "a") {
        e.preventDefault();
        nextNeedingYou();
      }
      return;
    }
    const keys: Record<string, () => void> = {
      k: () => setSearching((open) => !open),
      // Hides the thread list, or shows it again, for more room for the thread.
      b: () => setPrefs((now) => ({ listHidden: !now.listHidden })),
      n: openNew,
      "\\": turnBeside,
      ",": () => {
        if (section === "settings") return closeSettings();
        fromGear.current = false;
        openSettings(settingsPage);
        arrive();
      },
      "/": () => {
        openShortcuts();
        arrive();
      },
    };
    if (!keys[key]) return;
    e.preventDefault();
    setSearching(false);
    keys[key]();
  };

  // What ⌘K can do, besides finding: the actions on show elsewhere, the likeliest first, with their keys.
  const actionItems = (): SearchItem[] => {
    const act = (
      id: string,
      label: string,
      run: () => void,
      keys?: string[],
      detail?: string,
      terms?: string,
    ): SearchItem => ({
      id: `act-${id}`,
      group: "Actions",
      label,
      run,
      ...(terms && { terms }),
      ...(keys && { keys: keys.map((k) => keyLabel(k, isMac)) }),
      ...(detail && { detail }),
    });
    const onShow = section === "threads" && thread ? liveTitle(thread) : undefined;
    const threadActions =
      onShow && shownRecord
        ? menuFor(shownRecord).flatMap((item, i) =>
            item === SEPARATOR || "group" in item || item.confirm || item.disabled
              ? []
              : [act(`thread-${i}`, item.label, item.run, item.hint ? [item.hint] : undefined, onShow)],
          )
        : [];
    return [
      ...(onShow && threadRunning ? [act("stop", "Stop this thread", stop, ["Esc"], onShow)] : []),
      ...(onShow && canBuild ? [act("build", "Build the plan", build, undefined, onShow)] : []),
      ...(onShow && thread?.id !== undefined && !thread.discarded
        ? [
            act(
              "changes",
              "See changes",
              () => setShowing({ id: thread.id!, pane: "code" }),
              ["mod", "2"],
              onShow,
              "code diff files edits what changed review changes",
            ),
            ...(
              [
                ["preview", "Open Preview", "3", "page browser dev server look see app"],
                ["terminal", "Open Terminal", "4", "shell command line run"],
                ["ask", "Ask on the side", "5", "question side panel"],
              ] as const
            ).map(([pane, label, key, terms]) =>
              act(pane, label, () => setShowing({ id: thread.id!, pane }), ["mod", key], onShow, terms),
            ),
          ]
        : []),
      act(
        "new",
        "New thread",
        openNew,
        ["mod", "N"],
        undefined,
        "task start tab",
      ),
      ...(onShow && (sides || (roomy && tabThreads.length > 1))
        ? [
            act(
              "beside",
              sides ? "Put the other thread away" : "Put the next tab beside this",
              turnBeside,
              ["mod", "\\"],
              onShow,
              "split side by side two threads close",
            ),
          ]
        : []),
      act("next", "Next thread that needs you", nextNeedingYou, ["mod", "Shift", "A"], undefined, "waiting review accept approve"),
      ...threadActions,
      act("list", prefs.listHidden ? "Show the sidebar" : "Hide the sidebar", () =>
        setPrefs({ listHidden: !prefs.listHidden }), ["mod", "B"], undefined, "thread list threads panel"),
      act(
        "plan",
        prefs.planFirst ? "Build without checking the plan" : "Check the plan first",
        () => setPrefs({ planFirst: !prefs.planFirst }),
        undefined,
        "For new threads",
        "approve approval pause",
      ),
      ...(Object.keys(TIERS) as Tier[])
        .filter((id) => id !== tier)
        .map((id) => act(`tier-${id}`, `Quality: ${TIERS[id].label}`, () => setTier(id), undefined, "For the next thread", "tier models")),
      act("bigger", "Larger text", () => resize(1), ["mod", "+"]),
      act("smaller", "Smaller text", () => resize(-1), ["mod", "-"]),
      act(
        "shortcuts",
        "Keyboard shortcuts",
        () => {
          openShortcuts();
          arrive();
        },
        ["mod", "/"],
        undefined,
        "keys hotkeys help",
      ),
      act("setup", "Run setup again", () => setInSetup(true), undefined, undefined, "first run welcome connect help"),
      act("report", "Report a problem", () => reportProblem(), undefined, undefined, "bug help support feedback"),
    ];
  };

  /** One thread on the page, with everything that acts on it, so two can stand side by side and each keep to itself.
   *  `slot` is where its own controls go: the title bar, or the head of its side. */
  const threadPane = (held: Held, active: boolean, slot: HTMLElement | null) => {
    const thread = held.thread;
    const record = thread.id === undefined ? undefined : pastThreads.find((t) => t.id === thread.id);
    const {
      requestChanges,
      reviewAgain,
      runChecks,
      steer,
      queue,
      unqueue,
      keepGoing,
      carryOnWith,
      fix,
      fixPull,
      resume,
      build,
      replan,
      redo,
      question,
      aside,
      stop,
      answer,
      rewind,
      commit,
      uncommit,
    } = actionsOn(held);
    // Once the thread has spent its limit, what's sent to it next raises the limit by the per-thread amount,
    // as Keep going does. Before that it has what's left. Either way the day is asked about first, and a send held at
    // that ask keeps what was written until the person answers.
    const spentOut = threadCost(thread) >= thread.cap || atLimit(thread);
    const onward = (what: string, go: (extra: number) => void, no?: () => void, on = thread.stack) => {
      const extra = spentOut ? prefs.cap : 0;
      const most = spentOut ? prefs.cap : Math.max(0, thread.cap - threadCost(thread));
      return noCharge(on) ? go(extra) : void withinDay(what, most, () => go(extra), no);
    };
    const sending =
      (send: (text: string, extra?: number, once?: Stack) => void) =>
      (text: string, once?: Stack): Promise<boolean> =>
        new Promise((sent) => {
          onward(
            "Carrying this thread on",
            (extra) => {
              send(text, extra, once);
              sent(true);
            },
            () => sent(false),
            once,
          );
        });
    // A question on the side is held to a small part of what the thread has left, which its run has already counted
    // while one works.
    const asideMost = spentOut ? ASIDE_MOST : Math.min(ASIDE_MOST, Math.max(0, thread.cap - threadCost(thread)));
    const askAside = (text: string): Promise<boolean> =>
      new Promise((sent) => {
        const go = () => {
          aside(text, spentOut ? ASIDE_MOST : 0);
          sent(true);
        };
        if (isRunning(thread.turns.at(-1)) || noCharge(thread.stack)) go();
        else withinDay("This question", asideMost, go, () => sent(false));
      });

    // The race it is in, and once it's decided, the other entrants whose work is still there.
    const raceHere = raceOf(prefs.races, thread.id);
    const raceLosers = raceHere?.result
      ? pastThreads.filter(
          (t) =>
            t.id !== thread.id &&
            raceHere.entrants.some((e) => e.thread === t.id) &&
            !t.committed &&
            !t.discardedAt &&
            !liveIds.has(t.id),
        )
      : [];

    return (
      <ThreadView
                swap={swapNext && held.key === shownKey}
        active={active}
        tight={!!sides}
        kept={threadsKept.current}
        show={thread.id !== undefined && showing?.id === thread.id ? showing.pane : undefined}
        onShown={showed}
        handEdited={!!record?.handEdited}
        onHandEdit={() => {
          const run = record && workRun(record)?.id;
          if (run !== undefined) setPrefs((now) => ({ handEdited: { ...now.handEdited, [record!.id]: run } }));
        }}
        bridge={bridge}
        thread={thread}
        {...(raceHere && {
          race: { entrants: standings(raceHere, ledger, spent), result: raceHere.result },
          onOpenThread: (id: number) => {
            const record = pastThreads.find((t) => t.id === id);
            if (record) openRecord(record).catch(() => {});
          },
        })}
        {...(raceHere?.result?.winner &&
          raceHere.entrants.find((e) => e.tier === raceHere.result!.winner)?.thread === thread.id &&
          raceLosers.length > 0 && {
            onDiscardOthers: () => raceLosers.forEach((t) => actions.discard(t)),
          })}
        onReport={reportProblem}
        onStop={stop}
        onRequestChanges={sending(requestChanges)}
        onReviewAgain={sending(reviewAgain)}
        onRunChecks={runChecks}
        onSteer={steer}
        onQueue={queue}
        onUnqueue={(at) => {
          const text = at === undefined ? undefined : thread.queued?.[at];
          unqueue(at);
          // The words are the person's own, so one press doesn't lose them.
          if (text !== undefined) setNote({ text: "Took your message out of line", undo: () => queue(text, at) });
        }}
        queueFirst={prefs.queueFirst}
        routeForMe={prefs.routeForMe}
        onKeepGoing={() => withinDay("Keeping this thread going", prefs.cap, () => keepGoing(prefs.cap))}
        onFix={() => onward("Fixing what the review found", fix)}
        more={prefs.cap}
        onRetry={() =>
          withinDay("This thread", thread.cap, () => {
            const first = thread.id;
            start(thread.task, thread.repo, thread.stack, thread.cap, prefs.planFirst, thread.attachments);
            // The first try ended before it had a plan, so it holds no work: its copy goes, and the
            // thread is put away, its costs kept for Receipts.
            if (first !== undefined) bridge.discardThread(first).then(reread, () => {});
          })
        }
        onEditTask={() =>
          bringHome(thread.repo, { task: thread.task, attachments: thread.attachments ?? [] })
        }
        onResume={() => onward("Keeping this thread going", resume)}
        routesFor={routesFor(thread.stack)}
        onCarryOnWith={(route, fresh) =>
          fresh
            ? withinDay("This thread", thread.cap, () => {
                const first = thread.id;
                start(thread.task, thread.repo, route.stack, thread.cap, prefs.planFirst, thread.attachments);
                if (first !== undefined) bridge.discardThread(first).then(reread, () => {});
              })
            : spentOut
              ? withinDay("Carrying this thread on", prefs.cap, () => carryOnWith(route.stack, route.name, prefs.cap))
              : carryOnWith(route.stack, route.name)
        }
        onContinue={() =>
          bringHome(thread.repo, {
            task: "",
            attachments: [],
            ...(thread.branch && { from: { branch: thread.branch, title: liveTitle(thread) } }),
          })
        }
        onBuild={() => onward("Building this plan", () => build())}
        tier={tierOf(thread.stack, stack.stack)}
        base={stack.stack}
        {...(record && {
          routing: {
            line: routingLine(record),
            spent: threadSpend(record),
            oneModel: oneModelCost(record),
            baseline: baselineName(record).split(" ")[0],
          },
          onViewReceipt: () => viewReceipt(record.id),
        })}
        onTier={(t) => keepStack(thread.id, tierStack(stack.stack, t))}
        handOffs={handOffsFor(thread.stack)}
        runsOn={presetSays(thread.stack) ?? whoRuns(thread.stack, nameOf)}
        onHandOff={(to) => keepStack(thread.id, to.stack)}
        onReplan={sending(replan)}
        onRedo={(role, model) => onward("Doing this step again", (extra) => redo(role, model, extra))}
        onQuestion={sending(question)}
        onAside={askAside}
        asideMost={asideMost}
        onCommit={() => commit(prefs.costInGit)}
        {...(thread.committed && { onUncommit: () => uncommit().then(reread) })}
        onRewind={rewind}
        onPush={async () => {
          const pushed = await bridge.pushThread(
            thread.repo,
            thread.branch!,
            prBody(thread, record ?? null, prefs.costInGit),
            threadTitle(thread),
          );
          if (thread.id !== undefined && pushed.pull)
            pulls.watch(thread.id, thread.repo, thread.branch!, pushed.pull);
          return pushed;
        }}
        pull={thread.id !== undefined ? pulls.pulls[thread.id] : undefined}
        pullSeen={thread.id !== undefined ? pulls.seenOf(thread.id) : undefined}
        onFixPull={(news: PullNews) => {
          const id = thread.id!;
          const go = (extra: number) => {
            pulls.markSeen(id);
            const failedJobs = news.failed.filter((c) => c.job !== null);
            Promise.all(
              failedJobs.map((c) =>
                bridge.checkFailure(thread.repo, c.job!).then(
                  (log) => [c.name, log] as const,
                  () => [c.name, ""] as const,
                ),
              ),
            ).then((logs) => fixPull(fixAsk(news), fixNotes(news, Object.fromEntries(logs)), extra));
          };
          onward("Fixing what the pull request found", go);
        }}
        onMerge={() => pulls.merge(thread.id!)}
        onOpenPull={() => {
          const url = thread.id !== undefined && pulls.pulls[thread.id]?.url;
          if (url) bridge.openPullRequest(url).catch(() => {});
        }}
        onAnswer={(command, allow, always) => {
          if (always) {
            const now = prefs.allowedCommands[thread.repo] ?? [];
            setPrefs({ allowedCommands: { ...prefs.allowedCommands, [thread.repo]: [...now, command] } });
            setNote({
              text: `${command.split("\n")[0]} won't ask again in ${folderName(thread.repo)}`,
              action: {
                label: "Settings",
                run: () => {
                  setNote(null);
                  openSettings("tools");
                },
              },
            });
          }
          return answer(allow, prefs.permission);
        }}
        onStopAsking={async (command) => {
          setPrefs({ permission: "auto" });
          setNote({
            text: "Commands run on their own now, except risky ones",
            action: {
              label: "Settings",
              run: () => {
                setNote(null);
                openSettings("tools");
              },
            },
          });
          // A risky one still waits for its own answer.
          if (!riskOf(command)) await answer(true, "auto");
        }}
        showCosts={prefs.showCosts}
        {...(prefs.showCosts && {
          priceOf: (route: Route) => routePrice(ledger, stackFor(route, thread.stack), route.kind),
        })}
        permission={prefs.permission}
        previewUrl={prefs.previewUrls[thread.repo] ?? DEFAULT_PREVIEW}
        onPreviewUrl={(url) => setPrefs({ previewUrls: { ...prefs.previewUrls, [thread.repo]: url } })}
        server={servers.servers[thread.committed || !thread.workdir ? thread.repo : thread.workdir]}
        devCommand={devCommandIn(thread.repo)}
        onStartServer={(dir, command) => {
          setPrefs({ devCommands: { ...prefs.devCommands, [thread.repo]: command } });
          servers.start(dir, command);
        }}
        onStopServer={servers.stop}
        terminals={terminals}
        still={motion !== "full"}
        autoPanel={prefs.autoPanel}
        wrapCode={prefs.wrapCode}
        bar={slot}
        {...(record && {
          menu: menuFor(record),
          renaming: prefs.listHidden && renaming === record.id,
          onRenamed: (title: string | null) => renamed(record, title),
        })}
      />
    );
  };

  const view = (
    <div
      className="app"
      data-state={waitsOnYou ? "waiting" : running ? "running" : "idle"}
      data-platform={isMac ? "mac" : "other"}
      data-motion={motion}
      data-density={prefs.density}
      data-models={prefs.showModels ? undefined : "hidden"}
      data-costs={prefs.showCosts ? undefined : "hidden"}
    >
      <header className="titlebar solid" data-many={tabThreads.length > 2 || undefined} data-two={tabThreads.length === 2 || undefined} data-tauri-drag-region>
        <span className="lockup" data-tauri-drag-region>
          <Mark />
          <span className="word">shoji</span>
        </span>
        {!inSetup && (
          <>
            {/* Settings has its own list in the sidebar's place, which stays. */}
            <button
              type="button"
              className="ptoggle stoggle"
              hidden={section === "settings"}
              aria-label={prefs.listHidden ? "Show the sidebar" : "Hide the sidebar"}
              title={`${prefs.listHidden ? "Show the sidebar" : "Hide the sidebar"} (${isMac ? "⌘B" : "Ctrl+B"})`}
              onClick={() => setPrefs((now) => ({ listHidden: !now.listHidden }))}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <rect x="2" y="3" width="12" height="10" rx="1.5" />
                <path d="M6 3v10" />
              </svg>
            </button>
            <span className="tsep" aria-hidden="true" />
            <Tabs
              open={tabThreads}
              current={section === "threads" ? (opening?.id ?? thread?.id ?? null) : null}
              beside={section === "threads" ? (sides?.find((h) => h.key !== shownKey)?.thread.id ?? null) : null}
              home={section === "home"}
              onHome={() => {
                setSection("home");
                arrive();
              }}
              onOpen={openTab}
              onClose={closeTab}
              onNew={openNew}
              {...(roomy && {
                onDrag: (now, drop) => {
                  setDrag(now);
                  const landing = drop && landingOf(drop);
                  if (landing === "all") openTab(drop!.id);
                  else if (landing) openThreadBeside(drop!.id, landing);
                },
              })}
            />
          </>
        )}
        <div className="right" data-tauri-drag-region>
          {/* The thread on show puts its stage, branch, actions and side panel toggle here. */}
          {!inSetup && <div className="tslot" ref={setBar} />}
          {!inSetup && (
            <button
              type="button"
              className="find"
              aria-label="Search"
              title={`Search (${isMac ? "⌘K" : "Ctrl+K"})`}
              onClick={() => setSearching(true)}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <circle cx="7" cy="7" r="4.25" />
                <path d="m10.25 10.25 3 3" />
              </svg>
              <span className="fw">Search</span>
              <kbd>{isMac ? "⌘K" : "Ctrl K"}</kbd>
            </button>
          )}
          {/* Said to screen readers, as the tabs and the sidebar show it to the eye. */}
          <span className="sr" role="status">
            {/* A thread on show says for itself how it ended. */}
            {waitsOnYou ? "waiting for you" : running ? "running" : section === "threads" && thread ? "" : "idle"}
          </span>
          {!isMac && <WindowControls />}
        </div>
      </header>

      {inSetup ? (
        <div className="body">
          <SetupView
            bridge={bridge}
            keyStatus={keyStatus}
            onKeyChanged={refreshKey}
            ollama={ollama}
            agents={codingAgents}
            local={local}
            chatgpt={chatgpt}
            openaiKey={openaiKey}
            onSaveOpenAIKey={(key) => bridge.saveKey(key, "openai").then(refreshOpenAIKey)}
            onForgetOpenAIKey={() => bridge.forgetKey("openai").then(refreshOpenAIKey)}
            openrouter={openrouter}
            gemini={gemini}
            stack={stack.stack}
            onSaveStack={saveOwn}
            prefs={prefs}
            onChange={setPrefs}
            notes={notes.notes}
            onWriteNotes={(repo, picked) => notes.start(repo, picked)}
            testing={testing}
            onReportProblem={(chosen) => reportProblem(null, diagnosticsNow(chosen))}
            onDone={() => {
              // The stack chosen there is the one that runs, saved just now or not.
              setPrefs({ setupDone: true, pick: null });
              setInSetup(false);
              setSection("home");
            }}
          />
        </div>
      ) : (
        <div className="body">
          {/* Settings brings its own list, in the sidebar's place, so there's one sidebar at a time. */}
          {!prefs.listHidden && section !== "settings" && (
            <Sidebar
              current={section}
              onSelect={(id) => {
                fromGear.current = id === "settings";
                if (id === "settings") {
                  openSettings(settingsPage);
                  arrive();
                } else setSection(id);
              }}
              onNew={openNew}
              newKey={isMac ? "⌘N" : "Ctrl N"}
              foot={
                prefs.showCosts && (
                  <button
                    type="button"
                    className="today"
                    title="Spent today across every thread and trial, against your daily limit. Opens Receipts. The limit is in Settings, Spending."
                    onClick={() => setSection("receipts")}
                  >
                    <LiveCost dollars={spentToday} known={ledgerRead} settled /> of {formatCost(prefs.dailyLimit)} today
                  </button>
                )
              }
            >
              {pastThreads.length > 0 || prefs.schedules.length > 0 || prefs.queue.length > 0 ? (
              <ThreadList
                raced={raced}
                schedules={prefs.schedules}
                queue={prefs.queue}
                onUnqueue={(id) => setPrefs({ queue: prefs.queue.filter((q) => q.id !== id) })}
                onPause={(id) =>
                  setPrefs({
                    // Times missed while paused stay missed.
                    schedules: prefs.schedules.map((s) =>
                      s.id === id ? { ...s, paused: !s.paused, ...(s.paused && { last: Date.now() }) } : s,
                    ),
                  })
                }
                onRemove={(id) => {
                  const at = prefs.schedules.findIndex((s) => s.id === id);
                  const gone = prefs.schedules[at];
                  if (!gone) return;
                  setPrefs({ schedules: prefs.schedules.filter((s) => s.id !== id) });
                  setNote({
                    text: `Removed "${gone.task.split("\n")[0]}" from the schedule`,
                    undo: () =>
                      setPrefs((now) => ({
                        schedules: [...now.schedules.slice(0, at), gone, ...now.schedules.slice(at)],
                      })),
                  });
                }}
                threads={pastThreads}
                running={liveIds}
                asking={askingIds}
                spent={spent}
                unread={unread}
                current={section === "threads" ? (opening?.id ?? thread?.id) : undefined}
                showCosts={prefs.showCosts}
                onOpen={(t, pressed) => {
                  if (pressed) arrive();
                  return void openRecord(t);
                }}
                onNew={openNew}
                menuFor={menuFor}
                renaming={renaming}
                onStartRename={actions.rename}
                onRenamed={renamed}
                project={prefs.listProject ?? null}
                onProject={(repo) => setPrefs({ listProject: repo })}
                projectSays={projectSaysOf}
                folded={prefs.foldedGroups}
                scroll={listTop}
                onFold={(group) =>
                  setPrefs((now) => ({
                    foldedGroups: now.foldedGroups.includes(group)
                      ? now.foldedGroups.filter((g) => g !== group)
                      : [...now.foldedGroups, group],
                  }))
                }
              />
              ) : (
                <div className="tlist none">
                  <h2 className="k">Threads</h2>
                  <p>Nothing yet. Describe a change and it starts here.</p>
                </div>
              )}
            </Sidebar>
          )}
          <main className="main" tabIndex={-1}>
            {/* A screen that can't be drawn leaves the rest of the window working, and a move elsewhere clears it. */}
            <Crash
              at={`${section}:${thread?.id ?? ""}:${opening?.id ?? ""}`}
              fallback={(problem, again) => (
                <Broken
                  problem={problem}
                  version={__APP_VERSION__}
                  onAgain={again}
                  onReport={() =>
                    reportProblem(
                      `A screen couldn't be shown. ${problem.message}`,
                      crashReport(problem, __APP_VERSION__),
                    )
                  }
                />
              )}
            >
            {section === "home" ? (
              <div className="solo">
                <HomeView
                  {...taskProps}
                  key={homeDraft?.n ?? 0}
                  recent={recent}
                  listed={!prefs.listHidden && !prefs.listProject && !prefs.foldedGroups.includes("Needs you")}
                  spent={spent}
                  firstRun={pastThreads.length === 0 && threads.length === 0}
                  onOpenThread={openRecord}
                  onOpenAgents={() => setSection("agents")}
                />
              </div>
            ) : section === "receipts" ? (
              <ReceiptsView
                key={receiptFor ?? "all"}
                bridge={bridge}
                onNew={openNew}
                races={prefs.races}
                kept={receiptsKept}
                asking={askingIds}
                onOpenThread={(t) => void openRecord(t).catch(failed)}
                {...(receiptFor !== null && { open: receiptFor })}
              />
            ) : section === "stack" ? (
              <StackView
                bridge={bridge}
                repo={prefs.repo}
                trial={trials.trial}
                onStartTrial={(request) => withinDay("This trial", request.cap, () => trials.start(request))}
                onStopTrial={trials.stop}
                stack={stack.stack}
                lock={stack.lock}
                pick={pick}
                error={stack.error}
                onSave={saveOwn}
                ledger={ledger}
                presets={presets}
                testing={testing}
                draft={stackDraft}
                onDraft={setStackDraft}
                seenModels={prefs.seenModels ?? Object.keys(MODELS)}
                onSeeModels={(models) =>
                  setPrefs({ seenModels: [...new Set([...(prefs.seenModels ?? Object.keys(MODELS)), ...models])] })
                }
              />
            ) : section === "threads" ? (
              <div className="threads">
                {opening && !sides ? (
                  <Reading title={threadTitle(opening)} />
                ) : shown ? (
                  (sides ?? [shown]).map((held, i) => {
                    const active = held.key === shownKey;
                    const tab = tabThreads.find((t) => t.id === held.thread.id);
                    return (
                      <Side
                        key={held.key}
                        at={sides && (i ? "right" : "left")}
                        on={active}
                        title={liveTitle(held.thread)}
                        status={tab?.status ?? "Running"}
                        waiting={!!tab?.waiting}
                        bar={bar}
                        fresh={active && !!sides && !wereTwo.current}
                        leaving={() => leavingSide.current === held.key}
                        onHere={() => goTo(held.key)}
                        onClose={() => putSideAway(held.key)}
                      >
                        {(slot) =>
                          opening && active ? <Reading title={threadTitle(opening)} /> : threadPane(held, active, slot)
                        }
                      </Side>
                    );
                  })
                ) : (
                  <HomeView
                    {...taskProps}
                    key={homeDraft?.n ?? 0}
                    heading="New thread"
                    firstRun={pastThreads.length === 0 && threads.length === 0}
                  />
                )}
              </div>
            ) : section === "agents" ? (
              <AgentsView
                agents={agents}
                raced={raced}
                showCosts={prefs.showCosts}
                onOpen={openRecord}
                onReview={(r) => {
                  setShowing({ id: r.id, pane: "code" });
                  openRecord(r).catch(failed);
                }}
                onNew={openNew}
                onStop={(r) => elsewhere.stop(r.id)}
                onAnswer={(r, allow) => elsewhere.answer(r.id, allow, prefs.permission)}
                onBuild={buildFrom}
              />
            ) : section === "settings" ? (
              <SettingsView
                page={settingsPage}
                onPage={(page) => {
                  setSettingAt(null);
                  setSettingsPage(page);
                }}
                at={settingAt}
                onClose={closeSettings}
                prefs={prefs}
                theme={theme}
                onChange={setPrefs}
                stack={stack.stack}
                onOpenStack={() => setSection("stack")}
                keyStatus={keyStatus}
                ollama={ollama}
                agents={codingAgents}
                local={local}
                chatgpt={chatgpt}
                openaiKey={openaiKey}
                openrouter={openrouter}
                gemini={gemini}
                onSaveOpenAIKey={(key) => bridge.saveKey(key, "openai").then(refreshOpenAIKey)}
                onForgetOpenAIKey={() => bridge.forgetKey("openai").then(refreshOpenAIKey)}
                onManageUsage={() => void bridge.chatgptManageUsage().catch(() => {})}
                onSaveKey={(key) => bridge.saveKey(key).then(refreshKey)}
                onForgetKey={() => bridge.forgetKey().then(refreshKey)}
                onCopyDiagnostics={copyDiagnostics}
                onReportProblem={() => reportProblem()}
                onOldDataSize={bridge.oldDataSize}
                onClearOldData={bridge.clearOldData}
                phone={phone}
                onPhoneCopied={() => setNote({ text: "Copied the link. Open it on your phone" })}
                onRunSetup={() => setInSetup(true)}
              />
            ) : (
              <>
                <div className="mh">
                  <h1>{current.label}</h1>
                </div>
                <div className="empty">
                  <h2>{current.title}</h2>
                  <p>{current.body}</p>
                </div>
              </>
            )}
            {drag && <Drops landing={landingOf(drag)} title={drag.title} x={drag.x} y={drag.y} />}
            </Crash>
          </main>
        </div>
      )}

      {ask && <LimitAsk ask={ask} limit={prefs.dailyLimit} onClose={() => setAsk(null)} />}
      {searching && !inSetup && <Search items={searchItems()} onClose={() => setSearching(false)} />}
      {note ? (
        <Toast note={note} onClose={closeNote} />
      ) : (
        update.note && <Toast note={update.note} onClose={update.close} />
      )}

    </div>
  );
  return <ReachContext.Provider value={reaches}>{view}</ReachContext.Provider>;
}

export default App;

/** A past thread's place while its runs are read back. */
function Reading({ title }: { title: string }) {
  return (
    <section className="thread" aria-busy="true">
      <div className="convo">
        <div className="tbar solid">
          <h1>{title}</h1>
        </div>
        <div className="skel" aria-label="Reading the thread back">
          <i />
          <i />
          <i />
        </div>
      </div>
    </section>
  );
}

/** Money in the status bar, which counts to its new amount when it changes while the person watches. A live
 *  run's spend holds one precision the whole way; a settled figure keeps the usual one. */
function LiveCost({ dollars, known = true, settled = false }: { dollars: number; known?: boolean; settled?: boolean }) {
  const shown = useCount(dollars, known);
  return <b>{settled ? formatCost(shown, dollars) : formatLiveCost(shown)}</b>;
}
