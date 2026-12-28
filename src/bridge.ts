// The app's only way to the Rust side: the keychain, the folder picker and the runtime.
import { invoke } from "@tauri-apps/api/core";
import type { Permission } from "../runtime/src/risk";
import { listen } from "@tauri-apps/api/event";
import type { Earlier } from "../runtime/src/earlier";
import type { CallRecord, RuntimeEvent } from "../runtime/src/events";
import type { DiffScope, Scopes } from "./code/scope";
import type { McpServer } from "../runtime/src/mcpConfig";
import { MODELS, pricesListed, providerOf, type Catalog, type ModelId, type ModelInfo } from "../runtime/src/models";
import type { NotesEvent } from "../runtime/src/notes";
import type { Stack } from "../runtime/src/stack";
import type { TestEvent } from "../runtime/src/testStack";
import type { TrialEvent, TrialTask } from "../runtime/src/trial";
import type { SlashCommand } from "./shell/mention";

/** A model pulled into Ollama: its name, such as gemma4:31b, and its size on disk in bytes. */
export interface PulledModel {
  name: string;
  size: number;
}

/** A coding agent installed on this computer, such as Claude Code, and where. */
export interface FoundAgent {
  kind: "claude-code" | "codex";
  path: string;
}

/** LM Studio or llama.cpp's server, whichever answered on this computer, and the models it has loaded. */
export interface FoundServer {
  name: string;
  models: string[];
}

/** Whether Shoji is signed in with ChatGPT, and as whom. */
export interface ChatGPTStatus {
  signedIn: boolean;
  email: string | null;
}

/** A model the person's ChatGPT plan offers: its slug, such as gpt-5.5, and the name ChatGPT shows. */
export interface PlanModel {
  slug: string;
  displayName: string;
}

/** The providers Shoji keeps an API key for. */
export type KeyedProvider = "anthropic" | "openai" | "openrouter" | "gemini";

/** A model OpenRouter lists that can use tools: its id there, its name, and its prices per million tokens. */
export interface RoutedModel {
  id: string;
  name: string;
  input: number;
  output: number;
  cacheRead: number;
}

export interface KeyStatus {
  saved: boolean;
  /** A key from SHOJI_API_KEY or ANTHROPIC_API_KEY, which only a shell-launched app sees. */
  fromEnv: boolean;
}

export interface RunRequest {
  repo: string;
  task: string;
  stack: Stack;
  /** Dollars this run may spend. */
  cap: number;
  /** Set for a run that carries on a thread, with the thread, its plan and its branch. */
  changes?: ChangesRequest;
  /** Stop once the plan is written, for the person to build or change it. */
  planOnly?: boolean;
  /** A small change in a new thread: Build, checks and Review, skipping Scout and Plan. */
  quick?: boolean;
  /** A plan with separate pieces can go to several builders at once. */
  parts?: boolean;
  /** A new thread a lead runs, calling the seats it needs. Check and Review still run on what it changes. */
  lead?: boolean;
  /** A new thread that starts with a question, which Scout answers without changing anything. */
  answer?: boolean;
  /** Screenshots and files attached to the thread's task, as paths. */
  attachments?: string[];
  /** Commands beyond the checks that may run without asking. */
  allowedCommands?: string[];
  /** How much runs without asking, when it's more than the allowed commands. */
  permission?: "auto" | "full";
  /** Patterns, as in .gitignore, for files no role may read, change or list. */
  privateFiles?: string[];
  /** The downloaded model list, when there is one, with version 1 as the runtime reads it. */
  models?: Catalog & { version: 1 };
  /** The person's MCP servers, as the runtime's --mcp-json reads them. */
  mcpServers?: { mcpServers: Record<string, Omit<McpServer, "name">> };
  /** The project's dev command, when Build may start it to look at pages. */
  devCommand?: string;
  /** With `devCommand`: where the dev server already answers, when Preview has it up for this thread. */
  devUrl?: string;
  /** Build can ask for the dev server to be started for the person, which the app does once the run ends. */
  canServe?: boolean;
  /** With `devCommand`: Review sees the pages Build looked at, before and after, and scores the look. */
  lookReview?: boolean;
  /** What the person asked for, as the thread shows it, kept so a reopened thread shows it again. */
  ask?: string;
  /** For a new thread that carries on a committed one: the branch its copy starts from. */
  from?: string;
}

/** How a run carries a thread on: changes to the work, building the plan or building it again from the start,
 *  reviewing the work again, a new plan, or a question. */
export type CarryOn = "changes" | "build" | "rebuild" | "review" | "checks" | "replan" | "question";

export interface ChangesRequest {
  /** The thread's id in the ledger. */
  thread: number;
  notes: string;
  plan: string;
  branch: string;
  /** Changes to the work (the default), building an approved plan, or planning again from notes on it. An aside
   *  is a question asked on the side: it can go while the work runs, and it never joins the conversation. */
  kind?: CarryOn | "aside";
  /** The conversation before this message and how the checks last came out, for what "that" and "the error" mean. */
  earlier?: Earlier;
  /** Checks that failed before the thread's first build, which these changes leave alone. */
  failingBefore?: string[];
  /** The failures those checks named then, so a new one inside them still counts. */
  failingTestsBefore?: string[];
  /** The checks ran before the first build, so `failingBefore` is complete even when it's empty. */
  checkedBefore?: boolean;
}

export interface TrialRequest {
  repo: string;
  /** What the trial tries, in words; the ledger and Receipts name it by this. */
  label: string;
  /** The candidate stack. */
  stack: Stack;
  /** Dollars the whole trial may spend. */
  cap: number;
  tasks: TrialTask[];
  /** Patterns, as in .gitignore, for files no role may read, change or list. */
  privateFiles?: string[];
  /** The downloaded model list, when there is one, with version 1 as the runtime reads it. */
  models?: Catalog & { version: 1 };
}

export interface NotesRequest {
  repo: string;
  /** The stack; its Scout reads the project. */
  stack: Stack;
  /** Dollars the notes may cost. */
  cap: number;
  /** Patterns, as in .gitignore, for files no role may read, change or list. */
  privateFiles?: string[];
  /** The downloaded model list, when there is one, with version 1 as the runtime reads it. */
  models?: Catalog & { version: 1 };
}

export interface TestRequest {
  /** The open project, if there is one, which Receipts lists the test under. The test touches no project. */
  repo?: string | null;
  /** The stack to test: each seat's model gets one short message. */
  stack: Stack;
  /** Dollars the whole test may spend. */
  cap: number;
  /** The downloaded model list, when there is one, with version 1 as the runtime reads it. */
  models?: Catalog & { version: 1 };
}

/** What every run, trial and notes run carries from the app's settings as they are when it starts. */
export interface Carried {
  privateFiles: string[];
  models?: Catalog;
  /** The person's MCP servers, for a thread's runs only. */
  mcpServers?: McpServer[];
  /** The dev command Build may start in a project to look at its pages, or "" when it doesn't look. */
  devCommandFor?: (repo: string) => string;
  /** Whether Preview can start a project's dev server. */
  canServe?: (repo: string) => boolean;
  /** Where a thread's dev server answers, when Preview has it up. */
  servedAt?: (thread: number) => string | undefined;
  /** Review sees the pages Build looked at and scores the look. */
  lookReview?: boolean;
  /** A plan with separate pieces can go to several builders at once. */
  parts?: boolean;
  /** How much a thread's runs do without asking. */
  permission?: Permission;
}

/** The OpenRouter and Gemini models a stack names, with the prices and billing the app found them at. */
function routedIn(stack: Stack): Record<ModelId, ModelInfo> {
  return Object.fromEntries(
    Object.values(stack)
      .map((seat) => seat.model)
      .filter((model) => ["openrouter", "gemini"].includes(providerOf(model)) && model in MODELS)
      .map((model) => [model, MODELS[model]]),
  );
}

/** Servers in the shape the runtime's --mcp-json reads. */
function serversJson(servers: McpServer[]) {
  return { mcpServers: Object.fromEntries(servers.map(({ name, ...server }) => [name, server])) };
}

/** The bridge, with the person's private files and the model list added to everything that starts the runtime. */
export function carrying(bridge: Bridge, carried: () => Carried): Bridge {
  const add = <T extends { stack: Stack }>(request: T) => {
    const { privateFiles, models } = carried();
    // The runtime can't ask OpenRouter for its prices or know the person's Gemini tier, so those models go with
    // the list.
    const routed = routedIn(request.stack);
    const list =
      models || Object.keys(routed).length
        ? { version: 1 as const, updated: models?.updated ?? pricesListed(), models: { ...models?.models, ...routed } }
        : undefined;
    return { ...request, privateFiles, ...(list && { models: list }) };
  };
  return {
    ...bridge,
    startRun: (request) => {
      const { mcpServers, devCommandFor, lookReview, parts, permission, canServe, servedAt } = carried();
      const devCommand = devCommandFor?.(request.repo);
      const devUrl = request.changes && servedAt?.(request.changes.thread);
      return bridge.startRun({
        ...add(request),
        ...(parts && { parts }),
        ...(permission && permission !== "ask" && { permission }),
        ...(mcpServers?.length && { mcpServers: serversJson(mcpServers) }),
        ...(devCommand && { devCommand, ...(lookReview && { lookReview }), ...(devUrl && { devUrl }) }),
        ...(canServe?.(request.repo) && { canServe: true }),
      });
    },
    startTrial: (request) => bridge.startTrial(add(request)),
    startNotes: (request) => bridge.startNotes(add(request)),
    // A test reads no files, so only the model list goes with it.
    startTest: (request) => {
      const { privateFiles: _, ...withList } = add(request);
      return bridge.startTest(withList);
    },
  };
}

export interface Pushed {
  /** The remote the branch went to, such as "origin". */
  remote: string;
  /** The page that opens a pull request for it, which Shoji opened; null when the host isn't one Shoji knows. */
  url: string | null;
  /** The pull request Shoji opened or found for the branch through GitHub's gh, when it's there and signed in. */
  pull?: Pull | null;
}

/** A check on a pull request's latest commit. A run GitHub cancelled for a newer one is skipped, not failed. */
export interface PullCheck {
  name: string;
  state: "running" | "passed" | "failed" | "skipped";
  url: string | null;
  /** The GitHub Actions job behind it, whose log says what failed. */
  job: number | null;
}

/** Something a person wrote on a pull request: a comment, a review, or a note on a line. Bots are left out. */
export interface PullSaid {
  id: string;
  author: string;
  body: string;
  path: string | null;
  line: number | null;
  url: string | null;
  /** A review that asked for changes. */
  changes: boolean;
}

/** A thread's pull request on GitHub as it stands. */
export interface Pull {
  number: number;
  url: string;
  state: "open" | "merged" | "closed";
  /** The commit its checks ran on. */
  head: string;
  checks: PullCheck[];
  said: PullSaid[];
}

export interface StartedRun {
  run: number;
  /** The thread's id in the ledger, which keeps its runs and calls for Receipts. */
  thread: number;
  /** The thread's branch: a new one for a task, the same one for changes. */
  branch: string;
  /** The thread's own copy of the project, where its work happens; null for an older thread that works in
   *  the project itself. */
  workdir: string | null;
  /** The run's id in the ledger, which rewinding names. */
  entry?: number;
}

export interface RunExit {
  run: number;
  code: number | null;
  /** What the runtime wrote to stderr, such as why it couldn't start. */
  error: string;
}

export interface ProjectChanges {
  /** Every change against the project's last commit, as a unified diff. */
  diff: string;
  /** Changed files the person has accepted. Git holds them as staged. */
  accepted: string[];
}

/** A thread as the ledger keeps it. Times are milliseconds since 1970. */
export interface LedgerThread {
  id: number;
  task: string;
  repo: string;
  branch: string;
  /** The thread's own copy of the project; missing or null for threads from before each had one. */
  workdir?: string | null;
  /** The stack as JSON, or a preset name for threads from before stack.lock. */
  stack: string;
  startedAt: number;
  committed: string | null;
  committedAt: number | null;
  /** The person's name for the thread, or the one Scout gave its task; missing or null until there is one. */
  title?: string | null;
  pinned?: boolean;
  /** When the person put the thread away. */
  archivedAt?: number | null;
  /** When the person threw the thread's work away: its copy and branch are gone. */
  discardedAt?: number | null;
  /** The person put back or edited its files after its last review. The app's own note; the ledger doesn't hold it. */
  handEdited?: boolean;
  /** Its pull request was merged. The app's own note, too. */
  merged?: boolean;
  runs: LedgerRun[];
}

export interface LedgerRun {
  id: number;
  kind: "task" | CarryOn | "aside" | "trial" | "notes" | "test";
  startedAt: number;
  /** How the run ended; null while it's going. */
  /** interrupted: Shoji closed or crashed while the run was going. */
  status: "ready" | "needs-work" | "stopped" | "failed" | "interrupted" | "planned" | "answered" | null;
  /** What the person asked for in the run; missing for runs from before it was kept. */
  ask?: string | null;
  /** Dollars the run was allowed: what was left of its thread's limit when it started. Missing for runs from
   *  before it was kept. */
  cap?: number | null;
  /** When the person rewound the thread to this run or an earlier one: its turn left the conversation, its
   *  costs stay. */
  rewoundAt?: number | null;
  calls: LedgerCall[];
}

export interface LedgerCall extends Omit<CallRecord, "model"> {
  at: number;
  /** A model id; a ledger can hold models this version no longer lists. */
  model: string;
}

/** A git project the person worked on in another coding tool on this computer. */
export interface FoundProject {
  path: string;
  /** The tool it was found in. */
  from: "Claude Code" | "Codex";
  /** When it was last worked on there, in milliseconds. */
  at: number;
}

/** A newer release of Shoji, as GitHub lists it. */
export interface AvailableUpdate {
  version: string;
  notes: string | null;
}

/** Where the person's phone finds this computer, and the key that goes with it. */
export interface PhoneOpen {
  key: string;
  port: number;
  /** This computer's address on the network it's on, or null when it's on none. */
  home: string | null;
  /** Its Tailscale address, when Tailscale is running. */
  tailscale: string | null;
  /** What this computer is called. */
  name: string;
}

export const bridge = {
  /** A provider's API key: Anthropic's unless another is named. */
  keyStatus: (provider?: KeyedProvider) => invoke<KeyStatus>("key_status", { provider }),
  saveKey: (key: string, provider?: KeyedProvider) => invoke<void>("save_key", { key, provider }),
  /** Saves the key the app found in its environment to the keychain. The key never reaches this side. */
  useShellKey: (provider?: KeyedProvider) => invoke<void>("use_shell_key", { provider }),
  forgetKey: (provider?: KeyedProvider) => invoke<void>("forget_key", { provider }),
  /** Opens a new bug report on Shoji's GitHub page with the form's fields filled in, by the form's ids. The person
   *  reads it and submits it there; Shoji sends nothing. */
  reportProblem: (fields: [string, string][]) => invoke<void>("report_problem", { fields }),
  /** The models pulled into Ollama on this computer that can use tools, largest first. Fails when Ollama
   *  isn't running. */
  ollamaModels: () => invoke<PulledModel[]>("ollama_models"),
  /** The coding agents installed on this computer that can take a seat on the person's own plan. */
  agentClis: () => invoke<FoundAgent[]>("agent_clis"),
  /** The local server running on this computer and its loaded models. Fails when none answers. */
  localModels: () => invoke<FoundServer>("local_models"),
  chatgptStatus: () => invoke<ChatGPTStatus>("chatgpt_status"),
  /** Opens ChatGPT's sign-in page in the browser and waits for the person to allow Shoji, or not. */
  chatgptSignIn: () => invoke<ChatGPTStatus>("chatgpt_sign_in"),
  /** Signs out. Returns a note when ChatGPT didn't confirm it on its side. */
  chatgptSignOut: () => invoke<string | null>("chatgpt_sign_out"),
  /** The models the person's ChatGPT plan offers. Empty when signed out. */
  chatgptModels: () => invoke<PlanModel[]>("chatgpt_models"),
  /** Connects OpenRouter in the browser and keeps the key it hands back. Waits until the person says yes or no. */
  openrouterConnect: () => invoke<void>("openrouter_connect"),
  /** The models OpenRouter lists that can use tools, dearest first. */
  openrouterModels: () => invoke<RoutedModel[]>("openrouter_models"),
  /** The Gemini models the person's key can use for a task, by id and Google's name. */
  geminiModels: () => invoke<{ id: string; name: string }[]>("gemini_models"),
  /** Makes the bundled practice project the first time, and gives its folder and the first task to offer in it. */
  practiceProject: () => invoke<[string, string]>("practice_project"),
  /** Opens ChatGPT's settings in the browser, where the person manages their plan's usage. */
  chatgptManageUsage: () => invoke<void>("chatgpt_manage_usage"),
  pickProject: () => invoke<string | null>("pick_project"),
  /** Git projects the person worked on in Claude Code or Codex, latest first, for setup to offer. */
  foundProjects: () => invoke<FoundProject[]>("found_projects"),
  /** Asks for screenshots or files to attach to a task. Empty when the person cancels. */
  pickAttachments: () => invoke<string[]>("pick_attachments"),
  /** Keeps a pasted screenshot as a file and returns its path. */
  saveAttachment: (name: string, bytes: number[]) => invoke<string>("save_attachment", { name, bytes }),
  /** Starts a run. Its number is carried by its events and exit. */
  startRun: (request: RunRequest) => invoke<StartedRun>("start_run", { request }),
  /** Starts a trial and returns its run number, which its events and exit carry. */
  startTrial: (request: TrialRequest) => invoke<number>("start_trial", { request }),
  /** Has Scout write the project's SHOJI.md. Returns its run number, or null if the project has notes already. */
  startNotes: (request: NotesRequest) => invoke<number | null>("start_notes", { request }),
  /** Sends each seat's model one short message and returns the test's run number, which its events and exit carry. */
  startTest: (request: TestRequest) => invoke<number>("start_test", { request }),
  stopRun: (run: number) => invoke<void>("stop_run", { id: run }),
  /** Answers the running thread's question about a command. `permission` is how much the rest of the run may do
   *  without asking, as Settings has it now. */
  answerAsk: (run: number, allow: boolean, permission?: Permission) =>
    invoke<void>("answer_ask", { id: run, allow, permission: permission ?? null }),
  /** Hands what the person wrote to a running thread to the step that's working. */
  steerRun: (run: number, text: string) => invoke<void>("steer_run", { id: run, text }),
  changes: (repo: string) => invoke<ProjectChanges>("changes", { repo }),
  /** The views a thread's Code has besides its uncommitted changes: its last turn and its branch's commits. */
  diffScopes: (thread: number) => invoke<Scopes>("diff_scopes", { thread }),
  /** One of those views as a unified diff. Nothing in it can be kept or reverted. */
  scopedDiff: (thread: number, scope: Exclude<DiffScope["kind"], "uncommitted">, sha?: string) =>
    invoke<string>("scoped_diff", { thread, scope, sha: sha ?? null }),
  /** The project's files, as git sees them, for mentioning with @ in the task. */
  projectFiles: (repo: string) => invoke<string[]>("project_files", { repo }),
  /** The project's commands and the person's own, which a task can start with after a /. */
  projectCommands: (repo: string) => invoke<SlashCommand[]>("project_commands", { repo }),
  /** Keeps a file's changes by staging it. */
  acceptFile: (repo: string, path: string) => invoke<void>("accept_file", { repo, path }),
  /** Puts a file back as it was at the last commit. */
  revertFile: (repo: string, path: string) => invoke<void>("revert_file", { repo, path }),
  /** Commits all of the thread's work on its branch and returns the commit's short hash. */
  commitThread: (repo: string, branch: string, message: string, thread: number) =>
    invoke<string>("commit_thread", { repo, branch, message, thread }),
  /** Takes back the thread's last commit and keeps its work in the thread's copy. Fails once it has been pushed. Only
   *  the person's button calls it. */
  uncommitThread: (thread: number) => invoke<void>("uncommit_thread", { thread }),
  /** Pushes a committed thread's branch to the project's remote and opens the page for a pull request. Only the
   *  person's button calls it. */
  /** `body` fills in the pull request's description, where the host takes one from the link. */
  /** With `title`, opens the pull request through GitHub's gh too, when it's there and signed in. */
  pushThread: (repo: string, branch: string, body?: string | null, title?: string | null) =>
    invoke<Pushed>("push_thread", { repo, branch, body: body ?? null, title: title ?? null }),
  /** The branch's pull request on GitHub as it stands, or null when it has none. Reads only. */
  pullRequest: (repo: string, branch: string) => invoke<Pull | null>("pull_request", { repo, branch }),
  /** Where a failed GitHub Actions check failed: the end of its job's log. */
  checkFailure: (repo: string, job: number) => invoke<string>("check_failure", { repo, job }),
  /** Opens a pull request's page in the browser. */
  openPullRequest: (url: string) => invoke<void>("open_pull_request", { url }),
  /** Merges a pull request. Only the person's button calls it. */
  mergePullRequest: (repo: string, number: number) => invoke<void>("merge_pull_request", { repo, number }),
  /** Rewinds a thread to the start of its run `fromRun`: the copy's files go back to then, and that run and the
   *  later ones leave the conversation. Only the person's press calls it. */
  rewindThread: (thread: number, fromRun: number) => invoke<void>("rewind_thread", { thread, fromRun }),
  /** Names a thread; an empty name gives it back Scout's title or its task. */
  renameThread: (thread: number, title: string) => invoke<void>("rename_thread", { thread, title }),
  pinThread: (thread: number, pinned: boolean) => invoke<void>("pin_thread", { thread, pinned }),
  /** Keeps the stack a thread's next runs take, so a reopened thread still runs on it. */
  setThreadStack: (thread: number, stack: Stack) =>
    invoke<void>("set_thread_stack", { thread, stack: JSON.stringify(stack) }),
  /** Puts a thread away or brings it back. Its work and costs stay. */
  archiveThread: (thread: number, archived: boolean) => invoke<void>("archive_thread", { thread, archived }),
  /** Throws away an uncommitted thread's own copy of the project and its branch. */
  discardThread: (thread: number) => invoke<void>("discard_thread", { thread }),
  /** Shows a folder in the system's file manager. */
  revealFolder: (path: string) => invoke<void>("reveal_folder", { path }),
  /** A system notification, for a thread that needs the person while they look elsewhere. */
  notify: (title: string, body: string) => invoke<void>("notify", { title, body }),
  /** How many threads wait for the person, shown on the app's icon. Rising from `before` asks for attention. */
  showWaiting: (count: number, before: number) => invoke<void>("show_waiting", { count, before }),
  /** Scales the whole interface, 1 being as designed. */
  setZoom: (scale: number) => invoke<void>("set_zoom", { scale }),
  /** A run's events as the runtime wrote them, for reopening a past thread. */
  runEvents: (run: number) => invoke<RuntimeEvent[]>("run_events", { run }),
  /** A screenshot a run saved of a page before or after its work, as a data URL the page may show. */
  readShot: async (path: string) => {
    const bytes = await invoke<ArrayBuffer>("read_shot", { path });
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(new Blob([bytes], { type: "image/png" }));
    });
  },
  /** Every thread in the ledger with its runs and calls, newest first. */
  ledgerThreads: () => invoke<LedgerThread[]>("ledger_threads"),
  /** Bytes that clearing old data would free: the steps of committed or discarded threads archived over 30 days ago,
   *  trials and pasted images that old, and the copies of committed threads. */
  oldDataSize: () => invoke<number>("old_data_size"),
  /** Clears old data and returns the bytes freed. The ledger, the projects and their branches stay. */
  clearOldData: () => invoke<number>("clear_old_data"),
  /** Asks where to save a CSV file and writes it there. Returns the path, or null if cancelled. */
  exportCsv: (name: string, contents: string) => invoke<string | null>("export_csv", { name, contents }),
  /** stack.lock's contents, or null before anything has been saved. */
  readStackLock: () => invoke<string | null>("read_stack_lock"),
  writeStackLock: (contents: string) => invoke<void>("write_stack_lock", { contents }),
  onEvent: (handler: (run: number, event: RuntimeEvent) => void) =>
    listen<{ run: number; event: RuntimeEvent }>("runtime-event", (e) => handler(e.payload.run, e.payload.event)),
  onTrialEvent: (handler: (run: number, event: TrialEvent) => void) =>
    listen<{ run: number; event: TrialEvent }>("runtime-event", (e) => handler(e.payload.run, e.payload.event)),
  onNotesEvent: (handler: (run: number, event: NotesEvent) => void) =>
    listen<{ run: number; event: NotesEvent }>("runtime-event", (e) => handler(e.payload.run, e.payload.event)),
  onTestEvent: (handler: (run: number, event: TestEvent) => void) =>
    listen<{ run: number; event: TestEvent }>("runtime-event", (e) => handler(e.payload.run, e.payload.event)),
  onExit: (handler: (exit: RunExit) => void) => listen<RunExit>("runtime-exit", (e) => handler(e.payload)),
  /** Opens the phone's page on this computer's network, or says where it's open already. */
  openPhone: () => invoke<PhoneOpen>("open_phone"),
  closePhone: () => invoke<void>("close_phone"),
  /** Makes a new key, which cuts off every phone that has the old one, and returns it. */
  newPhoneKey: () => invoke<string>("new_phone_key"),
  /** A sealed message from a phone. The Rust side only carries it. */
  onPhoneAsk: (handler: (ask: { id: number; body: string }) => void) =>
    listen<{ id: number; body: string }>("phone-ask", (e) => handler(e.payload)),
  answerPhone: (id: number, body: string) => invoke<void>("answer_phone", { id, body }),
  /** One of the thread's changed files, as text, for the person to edit by hand. */
  readFile: (repo: string, path: string) => invoke<string>("read_file", { repo, path }),
  /** Saves the person's own edit to one of the thread's changed files. */
  writeFile: (repo: string, path: string, contents: string) => invoke<void>("write_file", { repo, path, contents }),
  /** Opens the person's shell in a folder at a size in characters, and returns the terminal's number. */
  openTerminal: (dir: string, cols: number, rows: number) => invoke<number>("open_terminal", { dir, cols, rows }),
  writeTerminal: (terminal: number, data: string) => invoke<void>("write_terminal", { id: terminal, data }),
  resizeTerminal: (terminal: number, cols: number, rows: number) =>
    invoke<void>("resize_terminal", { id: terminal, cols, rows }),
  /** Ends a terminal's shell. Its end arrives through onTerminalExit. */
  closeTerminal: (terminal: number) => invoke<void>("close_terminal", { id: terminal }),
  /** Asks GitHub whether a newer Shoji has been released. Null when there's none, or this build can't update. */
  checkUpdate: () => invoke<AvailableUpdate | null>("check_update"),
  /** Downloads and installs the newer Shoji, then opens it; Shoji closes on the way. */
  installUpdate: () => invoke<void>("install_update"),
  onTerminalOutput: (handler: (terminal: number, data: string) => void) =>
    listen<{ terminal: number; data: string }>("terminal-output", (e) => handler(e.payload.terminal, e.payload.data)),
  onTerminalExit: (handler: (terminal: number) => void) =>
    listen<{ terminal: number }>("terminal-exit", (e) => handler(e.payload.terminal)),
  /** The address that shows a dev server's page through Shoji's own local proxy, which adds the element picker. */
  previewProxy: (url: string) => invoke<string>("preview_proxy", { url }),
  /** Starts the project's dev server in a folder with the person's command, and returns its number. */
  startServer: (dir: string, command: string) => invoke<number>("start_server", { dir, command }),
  /** Stops a dev server and everything it started. Its end arrives through onServerExit. */
  stopServer: (server: number) => invoke<void>("stop_server", { id: server }),
  onServerOutput: (handler: (server: number, line: string) => void) =>
    listen<{ server: number; line: string }>("server-output", (e) => handler(e.payload.server, e.payload.line)),
  onServerExit: (handler: (server: number, code: number | null) => void) =>
    listen<{ server: number; code: number | null }>("server-exit", (e) => handler(e.payload.server, e.payload.code)),
};

export type Bridge = typeof bridge;
