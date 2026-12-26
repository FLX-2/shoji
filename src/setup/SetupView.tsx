import { useEffect, useRef, useState, type ReactNode } from "react";
import { stop } from "../shell/focus";
import { labelOf, MODELS, providerOf } from "../../runtime/src/models";
import { chargesNothing } from "../receipts/receipts";
import { STACKS, type Stack, type StackName } from "../../runtime/src/stack";
import type { Bridge, FoundProject, KeyStatus } from "../bridge";
import { folderName } from "../home/HomeView";
import { MoneyRow } from "../settings/MoneyRow";
import { KeyRow } from "../settings/SettingsView";
import type { Prefs } from "../settings/prefs";
import { Mark } from "../shell/Mark";
import { describeStack, presetOf, PRESETS, sameStack } from "../stack/lock";
import type { ChatGPT } from "../stack/chatgpt";
import type { Ollama } from "../stack/ollama";
import type { Agents } from "../stack/agents";
import { AGENTS } from "../../runtime/src/agents";
import { AgentsRow } from "../settings/AgentsRow";
import type { LocalServer } from "../stack/local";
import type { OpenRouter } from "../stack/openrouter";
import type { Gemini } from "../stack/gemini";
import { providerPresets, type ProviderPreset } from "../stack/presets";
import { testIsFree, testLines, testProgress, type StackTesting } from "../stack/useStackTest";
import { ChatGPTRow } from "../settings/ChatGPTRow";
import { OllamaRow } from "../settings/OllamaRow";
import { LocalRow } from "../settings/LocalRow";
import { OpenRouterRow } from "../settings/OpenRouterRow";
import { GeminiRow } from "../settings/GeminiRow";
import { formatCost } from "../thread/fold";
import { NOTES_CAP, notesProgress, type Notes } from "./useNotes";

interface SetupViewProps {
  bridge: Bridge;
  keyStatus: KeyStatus | null;
  /** Reads the key's status again after it changes. */
  onKeyChanged: () => Promise<void>;
  ollama: Ollama;
  agents: Agents;
  local: LocalServer;
  chatgpt: ChatGPT;
  openaiKey: KeyStatus | null;
  onSaveOpenAIKey: (key: string) => Promise<void>;
  onForgetOpenAIKey: () => Promise<void>;
  openrouter: OpenRouter;
  gemini: Gemini;
  stack: Stack;
  onSaveStack: (stack: Stack) => Promise<void>;
  prefs: Prefs;
  onChange: (change: Partial<Prefs>) => void;
  /** The project notes Scout is writing or last wrote, if any. */
  notes: Notes | null;
  /** Starts Scout on the project's notes, on the stack picked here. */
  onWriteNotes: (repo: string, stack: Stack) => void;
  /** The last test of a stack, and how to start one. */
  testing: StackTesting;
  /** Opens a bug report on GitHub with the diagnostics filled in, for when setup itself goes wrong. */
  /** Opens a bug report that names the stack chosen here, which isn't saved until setup ends. */
  onReportProblem: (stack: Stack) => void;
  onDone: () => void;
}

/** The first run, on one page: connect a model provider, take a starting stack and open a project. Look isn't
 *  here: its defaults are calm, and Settings has it for later. */
export function SetupView(props: SetupViewProps) {
  const [choice, setChoice] = useState(props.stack);
  const anthropic = !!props.keyStatus?.saved;
  const free = props.prefs.geminiTier === "free";
  // Only the stacks that can run on what's connected.
  const presets = providerPresets({
    anthropic,
    openai: !!props.openaiKey?.saved,
    chatgpt: props.chatgpt,
    ollama: props.ollama,
    agents: props.agents,
    local: props.local,
    openrouterFree: props.openrouter.free,
    gemini: free ? { free: props.gemini.models } : { paid: props.gemini.models },
  });
  const connected = anthropic || presets.length > 0;
  const names = [
    anthropic && "Anthropic",
    props.openaiKey?.saved && "OpenAI",
    ...props.agents.kinds.map((kind) => AGENTS[kind].name),
    props.chatgpt.status === "signed-in" && "ChatGPT",
    props.ollama.status === "ready" && "Ollama",
    props.local.status === "ready" && props.local.name,
    props.openrouter.status === "connected" && "OpenRouter",
    props.gemini.status === "connected" && "Gemini",
  ].filter(Boolean) as string[];

  // Without Anthropic, the stack starts on whichever other stack can run.
  const runs = presets.some((p) => sameStack(choice, p.stack));
  const picked = anthropic || runs ? choice : (presets[0]?.stack ?? choice);

  // One filled button at a time: a key being typed is saved first, and Start waits for a provider and a project.
  const [typing, setTyping] = useState(false);
  const page = useRef<HTMLElement>(null);
  // Whether the project step has come into view, where its own button leads and the foot's has done its job.
  const [atProject, setAtProject] = useState(false);
  useEffect(() => {
    const step = page.current?.querySelector('[aria-label="Project"] .acts');
    if (!step || typeof IntersectionObserver === "undefined") return;
    // Clear of the foot, which stays over the page's end.
    const seen = new IntersectionObserver(([at]) => setAtProject(at.isIntersecting), { rootMargin: "0px 0px -60px" });
    seen.observe(step);
    return () => seen.disconnect();
  }, []);
  const ready = connected && !!props.prefs.repo;

  const start = async () => {
    if (!sameStack(picked, props.stack)) await props.onSaveStack(picked);
    props.onDone();
  };

  return (
    <section className="setup" aria-label="Setup" ref={page}>
      <div className="su">
        <div className="suw">
          <Mark className="sumk" large />
          <h2>The right model for every step.</h2>
          <p>
            Shoji plans, builds and checks your work with a small team of models, each chosen for its step. You bring
            the models and pay the provider directly. Shoji itself is free.
          </p>
        </div>
        <Models
          lead={!ready}
          onTyping={setTyping}
          bridge={props.bridge}
          status={props.keyStatus} onKeyChanged={props.onKeyChanged} ollama={props.ollama}
          agents={props.agents}
          local={props.local}
          chatgpt={props.chatgpt}
          openrouter={props.openrouter}
          gemini={props.gemini}
          openai={
            <KeyRow provider="openai" status={props.openaiKey} onSave={props.onSaveOpenAIKey} onForget={props.onForgetOpenAIKey} />
          }
          prefs={props.prefs}
          onChange={props.onChange}
        />
        <StackStep
          choice={picked}
          onChoose={setChoice}
          anthropic={anthropic}
          presets={presets}
          prefs={props.prefs}
          onChange={props.onChange}
          test={connected ? <TestRow stack={picked} repo={props.prefs.repo} testing={props.testing} /> : null}
        />
        <Project
          lead={connected && !ready && atProject && !typing}
          bridge={props.bridge}
          repo={props.prefs.repo}
          starters={props.prefs.starters}
          onChange={props.onChange}
          scout={labelOf(picked.scout.model)}
          free={chargesNothing(picked.scout.model)}
          notes={props.notes}
          onWriteNotes={(repo) => props.onWriteNotes(repo, picked)}
        />
        <div className="suf">
          <span className="note">{names.length
              ? `${and(names)} ${names.length > 1 ? "are" : "is"} connected`
              : "Connect one to start"}</span>
          <span className="sp" />
          <button
            type="button"
            className="btn ghost"
            title="Opens a bug report on GitHub with Shoji's version, your system and the last error filled in. Nothing is sent until you submit it there."
            onClick={() => props.onReportProblem(picked)}
          >
            Report a problem
          </button>
          {/* Connected with no project yet: the next step is further down, so the foot leads to it. */}
          {connected && !ready && !atProject && (
            <button
              type="button"
              className={typing ? "btn" : "btn solid"}
              onClick={() => {
                const step = page.current?.querySelector<HTMLElement>('[aria-label="Project"]');
                step?.scrollIntoView?.({ block: "center" });
                setAtProject(true);
                step?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
              }}
            >
              Choose a project
            </button>
          )}
          <button type="button" className={ready && !typing ? "btn solid" : "btn"} disabled={!connected} onClick={start}>
            Start using Shoji
          </button>
        </div>
      </div>
    </section>
  );
}

function Models({
  lead,
  onTyping,
  bridge,
  status,
  onKeyChanged,
  ollama,
  agents,
  local,
  chatgpt,
  openrouter,
  gemini,
  openai,
  prefs,
  onChange,
}: {
  /** Connecting is still the next move, so the way to do it can be filled. */
  lead: boolean;
  /** Whether a key is in the field, not saved yet. */
  onTyping: (typing: boolean) => void;
  bridge: Bridge;
  status: KeyStatus | null;
  onKeyChanged: () => Promise<void>;
  ollama: Ollama;
  agents: Agents;
  local: LocalServer;
  chatgpt: ChatGPT;
  openrouter: OpenRouter;
  gemini: Gemini;
  /** OpenAI's key, as Settings asks for it. */
  openai: ReactNode;
  prefs: Prefs;
  onChange: (change: Partial<Prefs>) => void;
}) {
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const saved = !!status?.saved;
  const typing = !saved && key.trim() !== "";
  useEffect(() => onTyping(typing), [typing, onTyping]);
  const attempt = (work: Promise<void>) =>
    work.then(onKeyChanged).then(
      () => setError(null),
      (e) => setError(String(e)),
    );

  return (
    <section className="sup" aria-label="Models">
      <div className="suhd">
        <h3>Connect your models</h3>
        <p>
          One is enough to start. A Claude or ChatGPT plan you already pay for is the quickest. An API key or a free
          model, on this computer or online, works too.
          Keys stay in your system keychain, and you can change all of this later in Settings.
        </p>
      </div>
      {status?.fromEnv && !saved && (
        <div className="found">
          <div>
            <b>A key was found in your shell</b>
            <span className="d">
              In <code>SHOJI_API_KEY</code> or <code>ANTHROPIC_API_KEY</code>. Shoji uses it only if you say so, and
              keeps it in your keychain from then on.
            </span>
          </div>
          <button type="button" className={lead && !typing ? "btn sm solid" : "btn sm"} onClick={() => attempt(bridge.useShellKey())}>
            Use it
          </button>
        </div>
      )}
      <Group title="On a plan you have">
        <AgentsRow agents={agents} setup />
        <ChatGPTRow chatgpt={chatgpt} onManageUsage={() => void bridge.chatgptManageUsage().catch(() => {})} setup />
      </Group>
      <Group title="With an API key">
        <div className="srow">
          <div>
            <b>Anthropic</b>
            <span className="d">
              {error ??
                (saved
                  ? `${modelNames()}. Saved in your keychain.`
                  : `${modelNames()}. Paste a key from the Anthropic Console.`)}
            </span>
          </div>
          {saved ? (
            <span className="pill">
              <span className="dot ok" aria-hidden="true" />
              connected
            </span>
          ) : (
            <form
              className="keyform"
              onSubmit={(e) => {
                e.preventDefault();
                attempt(bridge.saveKey(key).then(() => setKey("")));
              }}
            >
              <input
                type="password"
                aria-label="Anthropic API key"
                autoComplete="off"
                spellCheck={false}
                placeholder="sk-ant-…"
                value={key}
                onChange={(e) => setKey(e.target.value)}
              />
              <button type="submit" className={typing ? "btn sm solid" : "btn sm"} disabled={!typing}>
                Save
              </button>
            </form>
          )}
        </div>
        {openai}
      </Group>
      <Group title="For free">
        <OllamaRow ollama={ollama} setup />
        <LocalRow local={local} setup />
        <OpenRouterRow openrouter={openrouter} />
        <GeminiRow gemini={gemini} tier={prefs.geminiTier} onTier={(geminiTier) => onChange({ geminiTier })} />
      </Group>
    </section>
  );
}

/** Providers that ask the same of the person, under what that is. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="sgroup" role="group" aria-label={title}>
      <h4 className="k">{title}</h4>
      <div className="card">{children}</div>
    </div>
  );
}

/** Anthropic's models, which its key reaches. */
function modelNames() {
  return Object.entries(MODELS)
    .filter(([id]) => providerOf(id) === "anthropic")
    .map(([, m]) => m.label)
    .join(", ");
}

function StackStep({
  choice,
  onChoose,
  anthropic,
  presets,
  prefs,
  onChange,
  test,
}: {
  choice: Stack;
  onChoose: (stack: Stack) => void;
  /** Whether Anthropic is connected, so its stacks can run. */
  anthropic: boolean;
  /** The stacks other connected providers can run. */
  presets: ProviderPreset[];
  prefs: Prefs;
  onChange: (change: Partial<Prefs>) => void;
  /** The row that tests the chosen stack, once a provider is connected. */
  test: ReactNode;
}) {
  const preset = presetOf(choice);
  // A stack that is none of the presets still leaves Tab a stop at the first.
  const other = !preset && !presets.some((p) => sameStack(choice, p.stack));
  return (
    <section className="sup" aria-label="Stack">
      <div className="suhd">
        <h3>Your starting stack</h3>
        <p>
          Each step of a task goes to the model that does it best for the price. Shoji never switches a model without
          asking, and you can change any of them in Stack.
        </p>
      </div>
      {(anthropic || presets.length > 0) && (
        <div className="seg" role="radiogroup" aria-label="Starting stack">
          {anthropic &&
            (Object.keys(STACKS) as StackName[]).map((name, i) => (
              <button
                key={name}
                type="button"
                role="radio"
                aria-checked={preset === name}
                tabIndex={stop(preset === name || (other && i === 0))}
                onClick={() => onChoose(STACKS[name])}
              >
                {PRESETS[name]}
              </button>
            ))}
          {presets.map((p) => (
            <button
              key={p.name}
              type="button"
              role="radio"
              aria-checked={!preset && sameStack(choice, p.stack)}
              tabIndex={stop((!preset && sameStack(choice, p.stack)) || (other && !anthropic && p === presets[0]))}
              onClick={() => onChoose(p.stack)}
            >
              {p.name}
            </button>
          ))}
        </div>
      )}
      <p className="note">{describeStack(choice)}</p>
      {test}
      <div className="card">
        <MoneyRow
          id="su-cap"
          label="Limit per thread"
          description="Shoji stops a thread before any call that could take it past this."
          value={prefs.cap}
          onChange={(cap) => onChange({ cap })}
        />
        <MoneyRow
          id="su-daily"
          label="Daily limit"
          description="Shoji asks before a thread or trial could take the day's spend past this. Start small and raise it when you're ready."
          value={prefs.dailyLimit}
          onChange={(dailyLimit) => onChange({ dailyLimit })}
        />
      </div>
    </section>
  );
}

/** Each seat's model answers one short message, so one that can't run says so here, not partway through the
 *  first task. */
function TestRow({ stack, repo, testing }: { stack: Stack; repo: string | null; testing: StackTesting }) {
  // Only a test of the stack as it's chosen now says anything about it.
  const test = testing.test && sameStack(testing.test.stack, stack) ? testing.test : null;
  const progress = test && testProgress(test);
  const lines = test && progress && !progress.running ? testLines(test, stack) : [];
  const failed = !!progress?.stopped || lines.some((line) => !line.ok);

  let action: ReactNode;
  if (progress?.running) {
    action = (
      <span className="pill">
        <span className="dot live" aria-hidden="true" />
        asking
      </span>
    );
  } else if (progress && lines.length && !failed) {
    action = (
      <span className="pill">
        <span className="dot ok" aria-hidden="true" />
        answered
      </span>
    );
  } else {
    action = (
      <button type="button" className="btn sm" onClick={() => void testing.start(stack, repo)}>
        {progress ? "Test again" : "Test"}
      </button>
    );
  }

  return (
    <div className="card">
      <div className="srow">
        <div>
          <b>Test the stack</b>
          <span className="d" role="status">
            {progress?.stopped ? (
              `The test couldn't run: ${progress.stopped}`
            ) : lines.length ? (
              lines.map((line) => (
                <span key={line.text} className="tline" data-ok={line.ok || undefined}>
                  {line.text}
                </span>
              ))
            ) : (
              `Each model answers one short message, so one that can't run says so now, not partway through your first task.${testIsFree(stack) ? "" : " It costs under a cent."}`
            )}
          </span>
        </div>
        {action}
      </div>
    </div>
  );
}

type Check = { repo: string; problem: string | null; notGit?: boolean } | null;

function Project({
  lead,
  bridge,
  repo,
  starters,
  onChange,
  scout,
  free,
  notes,
  onWriteNotes,
}: {
  /** Choosing a project is the next move, and this step is in view. */
  lead: boolean;
  bridge: Bridge;
  repo: string | null;
  /** First tasks offered on Home, by project folder. */
  starters: Record<string, string[]>;
  onChange: (change: Partial<Prefs>) => void;
  /** The Scout seat's model, which reads the project for its notes. */
  scout: string;
  /** Whether that model costs nothing: it runs on this computer or on a plan. */
  free: boolean;
  notes: Notes | null;
  onWriteNotes: (repo: string) => void;
}) {
  const [recent, setRecent] = useState<string[]>([]);
  const [found, setFound] = useState<FoundProject[]>([]);
  const [check, setCheck] = useState<Check>(null);
  const [practiceError, setPracticeError] = useState<string | null>(null);

  useEffect(() => {
    bridge
      .ledgerThreads()
      // A stack test from before a project was open belongs to no project.
      .then((threads) => setRecent([...new Set(threads.map((t) => t.repo).filter(Boolean))].slice(0, 4)))
      .catch(() => setRecent([]));
    bridge
      .foundProjects()
      .then(setFound)
      .catch(() => setFound([]));
  }, [bridge]);

  // Checks whichever project is chosen, including one chosen before setup.
  useEffect(() => {
    if (!repo) return;
    let current = true;
    bridge.changes(repo).then(
      (changes) =>
        current &&
        setCheck({
          repo,
          problem: changes.diff ? "It has uncommitted changes. Commit or stash them before the first task." : null,
        }),
      () =>
        current &&
        setCheck({
          repo,
          problem: "This folder isn't a git repository. Shoji works in git so every change can be reviewed and undone.",
          notGit: true,
        }),
    );
    return () => {
      current = false;
    };
  }, [bridge, repo]);

  const choose = (path: string) => onChange({ repo: path });

  // Shoji's own projects first, then those found in Claude Code and Codex, each once.
  const mine = repo && !recent.includes(repo) ? [repo, ...recent] : recent;
  const folders: { path: string; from?: string }[] = [
    ...mine.map((path) => ({ path })),
    ...found.filter((f) => !mine.includes(f.path)).map(({ path, from }) => ({ path, from })),
  ];
  return (
    <section className="sup" aria-label="Project">
      <div className="suhd">
        <h3>Open a project</h3>
        <p>
          Shoji works in a git repository on this computer. It commits only when you accept, and pushes only when you say so.
          {found.length > 0 && " Projects you worked on in Claude Code or Codex are listed too."}
        </p>
      </div>
      {folders.length > 0 && (
        <div className="card">
          {folders.map(({ path, from }) => (
            <button key={path} type="button" className="proj" aria-pressed={path === repo} onClick={() => choose(path)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 6h6l2 2h10v11H3z" />
              </svg>
              <span>
                <b>{folderName(path)}</b>
                <span className="d">{from ? `${from} · ${path}` : path}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      {check && check.repo === repo && check.problem && <p className="note">{check.problem}</p>}
      <div className="acts">
        <button
          type="button"
          className={lead && folders.length === 0 ? "btn sm solid" : "btn sm"}
          onClick={async () => {
            const path = await bridge.pickProject();
            if (path) choose(path);
          }}
        >
          Open a folder…
        </button>
        <button
          type="button"
          className="btn sm"
          title="A small project with failing tests, so a first task never touches your own code"
          onClick={async () => {
            try {
              const [path, task] = await bridge.practiceProject();
              onChange({ repo: path, starters: { ...starters, [path]: [task] } });
              setPracticeError(null);
            } catch (e) {
              setPracticeError(String(e).replace(/^Error: /, ""));
            }
          }}
        >
          Use a practice project
        </button>
      </div>
      {practiceError && <p className="note">{practiceError}</p>}
      {repo && check?.repo === repo && !check.notGit && (
        <NotesRow
          repo={repo}
          scout={scout}
          free={free}
          notes={notes?.repo === repo ? notes : null}
          onWrite={() => onWriteNotes(repo)}
        />
      )}
    </section>
  );
}

/** Scout reads the project once and writes SHOJI.md, which Plan reads before every task. */
function NotesRow({
  repo,
  scout,
  free,
  notes,
  onWrite,
}: {
  repo: string;
  scout: string;
  free: boolean;
  notes: Notes | null;
  onWrite: () => void;
}) {
  const progress = notes && notesProgress(notes);
  const result = progress?.result;
  const failed =
    notes?.error ?? (result && result.status !== "ready" && result.status !== "kept" ? result.reason : null);
  const ended = notes?.exit && !result ? notes.exit.error || "Scout stopped before it finished." : null;

  let description: string;
  let action: ReactNode;
  if (notes?.kept || result?.status === "kept") {
    description = "This project already has a SHOJI.md. Plan reads it before every task.";
    action = <span className="pill">found</span>;
  } else if (result?.status === "ready") {
    description = `Written to SHOJI.md${free ? "" : ` for ${formatCost(result.cost)}`}. Edit it any time. Git ignores it, so it stays out of your commits.`;
    action = (
      <span className="pill">
        <span className="dot ok" aria-hidden="true" />
        written
      </span>
    );
  } else if (progress?.running) {
    description = `${scout} is reading ${folderName(repo)}.`;
    action = (
      <span className="pill">
        <span className="dot live" aria-hidden="true" />
        reading
      </span>
    );
  } else {
    description =
      failed ??
      ended ??
      `${scout} reads the project once and writes SHOJI.md: its commands and conventions. Plan reads it before every task.${free ? "" : ` It stops at $${NOTES_CAP.toFixed(2)}.`}`;
    action = (
      <button type="button" className="btn sm" onClick={onWrite}>
        {failed || ended ? "Try again" : "Write notes"}
      </button>
    );
  }

  return (
    <div className="card">
      <div className="srow">
        <div>
          <b>Project notes</b>
          <span className="d" role="status">
            {description}
          </span>
        </div>
        {action}
      </div>
    </div>
  );
}

/** "Anthropic, ChatGPT and Ollama". */
function and(words: string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}
