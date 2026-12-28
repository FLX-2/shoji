import type { Stack } from "../../runtime/src/stack";
import type { Scopes } from "../code/scope";
import { act } from "@testing-library/react";
import type { RuntimeEvent } from "../../runtime/src/events";
import type { NotesEvent } from "../../runtime/src/notes";
import type { TestEvent } from "../../runtime/src/testStack";
import type { TrialEvent } from "../../runtime/src/trial";
import type { SlashCommand } from "../shell/mention";
import type {
  AvailableUpdate,
  Bridge,
  FoundProject,
  KeyStatus,
  LedgerThread,
  NotesRequest,
  Pull,
  RunExit,
  RunRequest,
  TestRequest,
  TrialRequest,
} from "../bridge";

/** Stands in for the Rust side: records what the app asks for and plays back runtime events. */
export function fakeBridge(key: KeyStatus = { saved: true, fromEnv: false }) {
  /** The thread's pull request as GitHub's gh would report it; tests set these. */
  const github = {
    pull: null as Pull | null,
    error: null as string | null,
    mergeError: null as string | null,
    logs: {} as Record<number, string>,
  };
  /** The project's changes as git would report them; tests set these. */
  const project = {
    diff: "",
    accepted: [] as string[],
    files: [] as string[],
    /** What a push fails with, as git says it. */
    pushError: null as string | null,
    uncommitError: null as string | null,
    rewindError: null as string | null,
    /** A thread's views besides its uncommitted changes, and each view's diff, by scope or commit sha. */
    scopes: { turn: false, commits: [] } as Scopes,
    scoped: {} as Record<string, string>,
    commands: [] as SlashCommand[],
    git: true,
    /** Changed files' text, for the editor. */
    contents: {} as Record<string, string>,
  };
  /** The person's phone: where the page would be, and what's been asked and not answered. */
  const phone = {
    open: false,
    error: null as string | null,
    key: "A".repeat(43),
    home: "192.168.1.20" as string | null,
    tailscale: null as string | null,
    listeners: [] as ((ask: { id: number; body: string }) => void)[],
    answers: new Map<number, (body: string) => void>(),
    asks: 0,
    /** Carries a sealed message to the app, as the Rust side does, and resolves with its answer. */
    carry: (body: string) =>
      new Promise<string>((resolve) => {
        const id = ++phone.asks;
        phone.answers.set(id, resolve);
        phone.listeners.forEach((hear) => hear({ id, body }));
      }),
  };
  /** What the ledger holds; tests fill it. */
  const ledger: LedgerThread[] = [];
  /** Each ledger run's events, as its log on disk would hold them; tests fill it. */
  const logs: Record<number, RuntimeEvent[]> = {};
  /** stack.lock as the app would find it on disk. */
  const files = { stackLock: null as string | null, hasNotes: false, oldBytes: 0 };
  /** Projects "found" in Claude Code and Codex. */
  const found: FoundProject[] = [];
  const onEvent: ((run: number, event: RuntimeEvent) => void)[] = [];
  const onTrialEvent: ((run: number, event: TrialEvent) => void)[] = [];
  const onNotesEvent: ((run: number, event: NotesEvent) => void)[] = [];
  const onTestEvent: ((run: number, event: TestEvent) => void)[] = [];
  const onExit: ((exit: RunExit) => void)[] = [];
  const onTerminalOutput: ((terminal: number, data: string) => void)[] = [];
  const onTerminalExit: ((terminal: number) => void)[] = [];
  const onServerOutput: ((server: number, line: string) => void)[] = [];
  const onServerExit: ((server: number, code: number | null) => void)[] = [];
  const calls = {
    starts: [] as RunRequest[],
    trials: [] as TrialRequest[],
    notes: [] as NotesRequest[],
    tests: [] as TestRequest[],
    reports: [] as [string, string][][],
    stops: 0,
    forgot: 0,
    savedKeys: [] as string[],
    accepted: [] as string[],
    reverted: [] as string[],
    commits: [] as { repo: string; branch: string; message: string; thread: number }[],
    uncommits: [] as number[],
    rewinds: [] as { thread: number; fromRun: number }[],
    pushes: [] as { repo: string; branch: string; body: string | null; title: string | null }[],
    pullReads: [] as { repo: string; branch: string }[],
    merges: [] as { repo: string; number: number }[],
    exports: [] as { name: string; contents: string }[],
    stacks: [] as { thread: number; stack: Stack }[],
    lockWrites: [] as string[],
    cleared: [] as number[],
    pasted: [] as { name: string; bytes: number[] }[],
    answers: [] as boolean[],
    answeredRuns: [] as number[],
    answeredWith: [] as (string | undefined)[],
    steers: [] as { run: number; text: string }[],
    stoppedRuns: [] as number[],
    servers: [] as { dir: string; command: string }[],
    writes: [] as { path: string; contents: string }[],
    terminals: [] as { dir: string; cols: number; rows: number }[],
    typed: [] as { terminal: number; data: string }[],
    closedTerminals: [] as number[],
    stoppedServers: [] as number[],
    shots: [] as string[],
    proxied: [] as string[],
    revealed: [] as string[],
    discarded: [] as number[],
    notified: [] as { title: string; body: string }[],
    waiting: [] as number[],
    zoom: [] as number[],
  };
  /** What the attach dialog answers with; tests fill it. */
  const picked: string[] = [];
  /** The newer release GitHub lists, if any, and what installing it fails with; tests set these. */
  const release = { update: null as AvailableUpdate | null, installError: null as string | null, checks: 0, installs: 0 };
  /** Ollama's tool-ready models, largest first, or null when it isn't running; tests set it. */
  const ollama = { models: null as string[] | null };
  /** The coding agents installed on this computer; tests set it. */
  const agents = { found: [] as ("claude-code" | "codex")[] };
  /** LM Studio or llama.cpp's server and its loaded models, or null when none is running; tests set it. */
  const local = { found: null as { name: string; models: string[] } | null };
  /** ChatGPT: who is signed in, the plan's models, and what signing in fails with; tests set these. */
  const chatgpt = {
    email: null as string | null,
    models: [
      { slug: "gpt-5.5", displayName: "GPT-5.5" },
      { slug: "gpt-5.5-mini", displayName: "GPT-5.5 mini" },
    ],
    signInError: null as string | null,
    signIns: 0,
    signOuts: 0,
    usageOpened: 0,
  };
  let runs = 0;
  let threads = 0;
  /** The OpenAI key's status; tests set it with setOpenAIKey. */
  let openai: KeyStatus = { saved: false, fromEnv: false };
  /** OpenRouter's key, which connecting saves. */
  let router: KeyStatus = { saved: false, fromEnv: false };
  /** OpenRouter's tool-ready models, and what connecting fails with; tests set these. */
  const openrouter = {
    models: [
      { id: "vendor/large", name: "Vendor: Large", input: 3, output: 15, cacheRead: 0.3 },
      { id: "vendor/small:free", name: "Vendor: Small (free)", input: 0, output: 0, cacheRead: 0 },
    ],
    connectError: null as string | null,
    connects: 0,
  };
  /** Gemini's key, and the models Google lists for it; tests set these. */
  let geminiKey: KeyStatus = { saved: false, fromEnv: false };
  const gemini = {
    models: [
      { id: "gemini-3.5-flash", name: "Gemini 3.5 Flash" },
      { id: "gemini-3.1-pro-preview", name: "Gemini 3.1 Pro Preview" },
      { id: "gemini-3.1-flash-lite", name: "Gemini 3.1 Flash-Lite" },
    ],
  };

  const bridge: Bridge = {
    keyStatus: async (provider) =>
      provider === "openai" ? openai : provider === "openrouter" ? router : provider === "gemini" ? geminiKey : key,
    saveKey: async (value, provider) => {
      calls.savedKeys.push(value);
      if (provider === "openai") openai = { ...openai, saved: true };
      else if (provider === "openrouter") router = { ...router, saved: true };
      else if (provider === "gemini") geminiKey = { ...geminiKey, saved: true };
      else key = { ...key, saved: true };
    },
    useShellKey: async () => {
      if (!key.fromEnv) throw new Error("No key was found in the shell.");
      calls.savedKeys.push("(from the shell)");
      key = { ...key, saved: true };
    },
    forgetKey: async (provider) => {
      calls.forgot++;
      if (provider === "openai") openai = { ...openai, saved: false };
      else if (provider === "openrouter") router = { ...router, saved: false };
      else if (provider === "gemini") geminiKey = { ...geminiKey, saved: false };
      else key = { ...key, saved: false };
    },
    ollamaModels: async () => {
      if (!ollama.models) throw new Error("Ollama isn't running on this computer.");
      return ollama.models.map((name, i) => ({ name, size: 1000 - i }));
    },
    agentClis: async () => agents.found.map((kind) => ({ kind, path: `/usr/local/bin/${kind === "codex" ? "codex" : "claude"}` })),
    localModels: async () => {
      if (!local.found) throw new Error("No local server with a model loaded is running on this computer.");
      return { ...local.found, models: [...local.found.models] };
    },
    chatgptStatus: async () => ({ signedIn: chatgpt.email !== null, email: chatgpt.email }),
    chatgptSignIn: async () => {
      chatgpt.signIns++;
      if (chatgpt.signInError) throw new Error(chatgpt.signInError);
      chatgpt.email = "bob@example.com";
      return { signedIn: true, email: chatgpt.email };
    },
    chatgptSignOut: async () => {
      chatgpt.signOuts++;
      chatgpt.email = null;
      return null;
    },
    chatgptModels: async () => (chatgpt.email ? [...chatgpt.models] : []),
    openrouterConnect: async () => {
      openrouter.connects++;
      if (openrouter.connectError) throw new Error(openrouter.connectError);
      router = { ...router, saved: true };
    },
    openrouterModels: async () => [...openrouter.models],
    geminiModels: async () => [...gemini.models],
    practiceProject: async () => ["/data/practice", "Make the failing tests in test/basket.test.js pass."],
    chatgptManageUsage: async () => {
      chatgpt.usageOpened++;
    },
    pickProject: async () => "/work/pricing-page",
    foundProjects: async () => found.map((f) => ({ ...f })),
    pickAttachments: async () => [...picked],
    saveAttachment: async (name, bytes) => {
      calls.pasted.push({ name, bytes });
      return `/data/attachments/${name}`;
    },
    startRun: async (request) => {
      calls.starts.push(request);
      return {
        run: ++runs,
        thread: request.changes?.thread ?? ++threads,
        branch: request.changes?.branch ?? "shoji/thread",
        workdir: request.changes ? null : "/data/worktrees/thread",
        entry: 100 + runs,
      };
    },
    startTrial: async (request) => {
      calls.trials.push(request);
      return ++runs;
    },
    startNotes: async (request) => {
      calls.notes.push(request);
      return files.hasNotes ? null : ++runs;
    },
    reportProblem: async (fields) => {
      calls.reports.push(fields);
    },
    startTest: async (request) => {
      calls.tests.push(request);
      return ++runs;
    },
    answerAsk: async (run, allow, permission) => {
      calls.answers.push(allow);
      calls.answeredWith.push(permission);
      calls.answeredRuns.push(run);
    },
    steerRun: async (run, text) => {
      calls.steers.push({ run, text });
    },
    stopRun: async (run) => {
      calls.stops++;
      calls.stoppedRuns.push(run);
    },
    changes: async () => ({ diff: project.diff, accepted: project.accepted }),
    diffScopes: async () => project.scopes,
    scopedDiff: async (_, scope, sha) => project.scoped[sha ?? scope] ?? "",
    projectFiles: async () => {
      if (!project.git) throw new Error("fatal: not a git repository");
      return [...project.files];
    },
    projectCommands: async () => [...project.commands],
    ledgerThreads: async () => ledger.map((t) => ({ ...t })),
    renameThread: async (id, title) => {
      const t = ledger.find((t) => t.id === id);
      if (t) t.title = title.trim() || null;
    },
    setThreadStack: async (id, stack) => {
      calls.stacks.push({ thread: id, stack });
      const kept = ledger.find((t) => t.id === id);
      if (kept) kept.stack = JSON.stringify(stack);
    },
    pinThread: async (id, pinned) => {
      const t = ledger.find((t) => t.id === id);
      if (t) t.pinned = pinned;
    },
    archiveThread: async (id, archived) => {
      const t = ledger.find((t) => t.id === id);
      if (t) t.archivedAt = archived ? Date.now() : null;
    },
    discardThread: async (id) => {
      const t = ledger.find((t) => t.id === id);
      if (!t) throw new Error("Shoji has no record of this thread.");
      if (t.committed) throw new Error("This thread's work is committed, so its branch holds it. Archive the thread instead.");
      calls.discarded.push(id);
      t.discardedAt = Date.now();
      t.archivedAt ??= t.discardedAt;
      t.pinned = false;
    },
    revealFolder: async (path) => {
      calls.revealed.push(path);
    },
    notify: async (title, body) => {
      calls.notified.push({ title, body });
    },
    showWaiting: async (count) => {
      calls.waiting.push(count);
    },
    setZoom: async (scale) => {
      calls.zoom.push(scale);
    },
    runEvents: async (run) => logs[run] ?? [],
    oldDataSize: async () => files.oldBytes,
    clearOldData: async () => {
      const freed = files.oldBytes;
      calls.cleared.push(freed);
      files.oldBytes = 0;
      return freed;
    },
    previewProxy: async (url) => {
      calls.proxied.push(url);
      return url.replace(/^http:\/\/(localhost|127\.0\.0\.1):\d+/, "http://127.0.0.1:47100");
    },
    readShot: async (path) => {
      calls.shots.push(path);
      return `data:image/png;base64,${btoa(path)}`;
    },
    readStackLock: async () => files.stackLock,
    writeStackLock: async (contents) => {
      calls.lockWrites.push(contents);
      files.stackLock = contents;
    },
    exportCsv: async (name, contents) => {
      calls.exports.push({ name, contents });
      return `/Users/bob/Downloads/${name}`;
    },
    acceptFile: async (_, path) => {
      calls.accepted.push(path);
      project.accepted.push(path);
    },
    revertFile: async (_, path) => {
      calls.reverted.push(path);
    },
    commitThread: async (repo, branch, message, thread) => {
      calls.commits.push({ repo, branch, message, thread });
      project.diff = "";
      project.accepted = [];
      return "a1b2c3d";
    },
    uncommitThread: async (thread) => {
      calls.uncommits.push(thread);
      if (project.uncommitError) throw project.uncommitError;
    },
    rewindThread: async (thread, fromRun) => {
      calls.rewinds.push({ thread, fromRun });
      if (project.rewindError) throw project.rewindError;
    },
    pushThread: async (repo, branch, body, title) => {
      calls.pushes.push({ repo, branch, body: body ?? null, title: title ?? null });
      if (project.pushError) throw project.pushError;
      if (github.pull) return { remote: "origin", url: github.pull.url, pull: github.pull };
      return { remote: "origin", url: `https://github.com/bob/app/compare/${branch}?expand=1` };
    },
    pullRequest: async (repo, branch) => {
      calls.pullReads.push({ repo, branch });
      if (github.error) throw github.error;
      return github.pull;
    },
    checkFailure: async (_repo, job) => github.logs[job] ?? "",
    openPullRequest: async (url) => {
      calls.revealed.push(url);
    },
    mergePullRequest: async (repo, number) => {
      calls.merges.push({ repo, number });
      if (github.mergeError) throw github.mergeError;
      if (github.pull) github.pull = { ...github.pull, state: "merged" };
    },
    onEvent: async (handler) => {
      onEvent.push(handler);
      return () => onEvent.splice(onEvent.indexOf(handler), 1);
    },
    onTrialEvent: async (handler) => {
      onTrialEvent.push(handler);
      return () => onTrialEvent.splice(onTrialEvent.indexOf(handler), 1);
    },
    onNotesEvent: async (handler) => {
      onNotesEvent.push(handler);
      return () => onNotesEvent.splice(onNotesEvent.indexOf(handler), 1);
    },
    onTestEvent: async (handler) => {
      onTestEvent.push(handler);
      return () => onTestEvent.splice(onTestEvent.indexOf(handler), 1);
    },
    onExit: async (handler) => {
      onExit.push(handler);
      return () => onExit.splice(onExit.indexOf(handler), 1);
    },
    openPhone: async () => {
      if (phone.error) throw new Error(phone.error);
      phone.open = true;
      return { key: phone.key, port: 47465, home: phone.home, tailscale: phone.tailscale, name: "Studio PC" };
    },
    closePhone: async () => {
      phone.open = false;
    },
    newPhoneKey: async () => (phone.key = "B".repeat(42) + "A"),
    onPhoneAsk: async (handler) => {
      phone.listeners.push(handler);
      return () => phone.listeners.splice(phone.listeners.indexOf(handler), 1);
    },
    answerPhone: async (id, body) => {
      phone.answers.get(id)?.(body);
      phone.answers.delete(id);
    },
    readFile: async (_, path) => {
      if (!(path in project.contents)) throw new Error(`${path} isn't one of this project's changes.`);
      return project.contents[path];
    },
    writeFile: async (_, path, contents) => {
      calls.writes.push({ path, contents });
      project.contents[path] = contents;
    },
    openTerminal: async (dir, cols, rows) => {
      calls.terminals.push({ dir, cols, rows });
      return calls.terminals.length;
    },
    writeTerminal: async (terminal, data) => {
      calls.typed.push({ terminal, data });
    },
    resizeTerminal: async () => {},
    closeTerminal: async (terminal) => {
      calls.closedTerminals.push(terminal);
    },
    onTerminalOutput: async (handler) => {
      onTerminalOutput.push(handler);
      return () => onTerminalOutput.splice(onTerminalOutput.indexOf(handler), 1);
    },
    onTerminalExit: async (handler) => {
      onTerminalExit.push(handler);
      return () => onTerminalExit.splice(onTerminalExit.indexOf(handler), 1);
    },
    startServer: async (dir, command) => {
      calls.servers.push({ dir, command });
      return calls.servers.length;
    },
    stopServer: async (server) => {
      calls.stoppedServers.push(server);
    },
    onServerOutput: async (handler) => {
      onServerOutput.push(handler);
      return () => onServerOutput.splice(onServerOutput.indexOf(handler), 1);
    },
    onServerExit: async (handler) => {
      onServerExit.push(handler);
      return () => onServerExit.splice(onServerExit.indexOf(handler), 1);
    },
    checkUpdate: async () => {
      release.checks++;
      return release.update;
    },
    installUpdate: async () => {
      release.installs++;
      if (release.installError) throw new Error(release.installError);
    },
  };

  return {
    bridge,
    calls,
    project,
    github,
    phone,
    ledger,
    logs,
    files,
    found,
    picked,
    release,
    ollama,
    agents,
    local,
    chatgpt,
    setOpenAIKey: (status: KeyStatus) => {
      openai = status;
    },
    openrouter,
    gemini,
    /** Sends events from the latest run. */
    emit: (...events: RuntimeEvent[]) => act(() => events.forEach((event) => onEvent.forEach((h) => h(runs, event)))),
    /** Sends trial events from the latest run. */
    emitTrial: (...events: TrialEvent[]) =>
      act(() => events.forEach((event) => onTrialEvent.forEach((h) => h(runs, event)))),
    /** Sends project notes events from the latest run. */
    emitNotes: (...events: NotesEvent[]) =>
      act(() => events.forEach((event) => onNotesEvent.forEach((h) => h(runs, event)))),
    /** Sends stack test events from the latest run. */
    emitTest: (...events: TestEvent[]) =>
      act(() => events.forEach((event) => onTestEvent.forEach((h) => h(runs, event)))),
    exit: (code: number | null = 0, error = "") => act(() => onExit.forEach((h) => h({ run: runs, code, error }))),
    /** Sends events from one run, when several are going. */
    emitTo: (run: number, ...events: RuntimeEvent[]) =>
      act(() => events.forEach((event) => onEvent.forEach((h) => h(run, event)))),
    /** Sends what a terminal's shell printed. */
    terminalSays: (terminal: number, data: string) => act(() => onTerminalOutput.forEach((h) => h(terminal, data))),
    /** Ends a terminal's shell. */
    terminalEnds: (terminal: number) => act(() => onTerminalExit.forEach((h) => h(terminal))),
    /** Sends lines a dev server printed. */
    serverSays: (server: number, ...lines: string[]) =>
      act(() => lines.forEach((line) => onServerOutput.forEach((h) => h(server, line)))),
    /** Ends a dev server. */
    serverExits: (server: number, code: number | null = 1) => act(() => onServerExit.forEach((h) => h(server, code))),
    /** Ends one run, when several are going. */
    exitOf: (run: number, code: number | null = 0) => act(() => onExit.forEach((h) => h({ run, code, error: "" }))),
  };
}
