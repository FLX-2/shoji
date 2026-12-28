import type { ChatGPT } from "../stack/chatgpt";
import { Confirm } from "../shell/Confirm";
import { stop } from "../shell/focus";
import { PERMISSIONS, type Permission } from "../../runtime/src/risk";
import type { Agents } from "../stack/agents";
import type { Ollama } from "../stack/ollama";
import { AgentsRow } from "./AgentsRow";
import type { LocalServer } from "../stack/local";
import { ChatGPTRow } from "./ChatGPTRow";
import { OpenRouterRow } from "./OpenRouterRow";
import type { OpenRouter } from "../stack/openrouter";
import { GeminiRow } from "./GeminiRow";
import type { Gemini } from "../stack/gemini";
import { OllamaRow } from "./OllamaRow";
import { LocalRow } from "./LocalRow";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { type McpServer, parseMcpServers } from "../../runtime/src/mcpConfig";
import { DEFAULT_PRIVATE } from "../../runtime/src/private";
import type { Stack } from "../../runtime/src/stack";
import type { KeyedProvider, KeyStatus } from "../bridge";
import { LookPage } from "../look/LookPage";
import { SwitchRow } from "./SwitchRow";
import { listedDay } from "../stack/catalog";
import { describeStack } from "../stack/lock";
import { fileName } from "../thread/useThread";
import { MoneyRow } from "./MoneyRow";
import { keyLabel, SHORTCUTS } from "./shortcuts";
import { SECTIONS } from "../shell/sections";
import { formatBytes } from "./size";

const MAC = typeof navigator !== "undefined" && /Mac/.test(navigator.userAgent);
import type { Prefs } from "./prefs";
import type { PhoneLink } from "../phone/usePhone";
import { PhonePage } from "./PhonePage";
import { ProviderMark } from "./ProviderMark";

interface SettingsViewProps {
  page: SettingsPage;
  onPage: (page: SettingsPage) => void;
  /** The setting to open on, by its name, when Search was asked for one. */
  at?: string | null;
  /** Closes Settings, back to what was on show before it opened. */
  onClose: () => void;
  prefs: Prefs;
  /** The theme Shoji draws in now, which Match system leaves to the system. */
  theme: "dark" | "light";
  onChange: (change: Partial<Prefs>) => void;
  stack: Stack;
  onOpenStack: () => void;
  keyStatus: KeyStatus | null;
  ollama: Ollama;
  agents: Agents;
  local: LocalServer;
  chatgpt: ChatGPT;
  onManageUsage: () => void;
  openaiKey: KeyStatus | null;
  openrouter: OpenRouter;
  gemini: Gemini;
  onSaveOpenAIKey: (key: string) => Promise<void>;
  onForgetOpenAIKey: () => Promise<void>;
  onSaveKey: (key: string) => Promise<void>;
  onForgetKey: () => Promise<void>;
  /** The person's phone, and what to say once its link is copied. */
  phone: PhoneLink;
  onPhoneCopied: () => void;
  onRunSetup: () => void;
  /** Copies what a bug report needs, with no keys or code. */
  onCopyDiagnostics: () => void;
  /** Opens a bug report on GitHub with the diagnostics filled in. */
  onReportProblem: () => void;
  /** Bytes that clearing old data would free. */
  onOldDataSize: () => Promise<number>;
  /** Clears old data, and resolves with the bytes it freed. */
  onClearOldData: () => Promise<number>;
}

/** The pages of Settings, in the order the side lists them, under their groups. Icons are on a 24px grid, as the
 *  sidebar's are. */
export const SETTINGS_PAGES = [
  {
    id: "look",
    group: "App",
    label: "Look",
    note: "Changes apply at once",
    icon: "M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16M12 4v16M12 8h3.5M12 12h4.5M12 16h3.5",
  },
  { id: "interface", group: "App", label: "Interface", icon: "M4 5h16v14H4zM9.5 5v14" },
  {
    id: "shortcuts",
    group: "App",
    label: "Shortcuts",
    icon: "M3 7h18v10H3zM6.5 10.5h.01M10 10.5h.01M13.5 10.5h.01M17 10.5h.01M8 14h8",
  },
  {
    id: "phone",
    group: "App",
    label: "Phone",
    icon: "M8 3.5h8a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 19V5A1.5 1.5 0 0 1 8 3.5zM10.8 17.5h2.4",
  },
  {
    id: "models",
    group: "Models",
    label: "Models and keys",
    note: "Changes apply from the next thread on",
    icon: "M8.5 9.5a5 5 0 1 0 0 10a5 5 0 1 0 0-10M12 11l8-7M16 7.5l2.5 3",
  },
  {
    id: "spending",
    group: "Models",
    label: "Spending",
    icon: "M4 7h16v12H4zM4 7l11-3v3M20 11h-4.5v4H20",
  },
  {
    id: "threads",
    group: "Workspace",
    label: "How threads run",
    icon: "M6 4v16M6 6.5h.01M6 12h.01M10 7h10M10 12h7M10 17h10",
  },
  { id: "tools", group: "Workspace", label: "Tools and commands", icon: "M4 5h16v14H4zM7.5 9.5l3 2.5-3 2.5M13 15h3.5" },
  {
    id: "data",
    group: "Workspace",
    label: "Data",
    icon: "M5 6.5a7 2.5 0 1 0 14 0a7 2.5 0 1 0-14 0M5 6.5v11c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-11M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5",
  },
] as const;

export type SettingsPage = (typeof SETTINGS_PAGES)[number]["id"];

const GROUPS = [...new Set(SETTINGS_PAGES.map((p) => p.group))];

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
);

/** Rows that belong together, in a card under their name. */
function Group({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="sgroup" aria-labelledby={id}>
      <h2 id={id} className="k">
        {title}
      </h2>
      <div className="card">{children}</div>
    </section>
  );
}

export function SettingsView({
  page,
  onPage,
  at,
  onClose,
  prefs,
  theme,
  onChange,
  stack,
  onOpenStack,
  keyStatus,
  ollama,
  agents,
  local,
  chatgpt,
  onManageUsage,
  openaiKey,
  openrouter,
  gemini,
  onSaveOpenAIKey,
  onForgetOpenAIKey,
  onSaveKey,
  onForgetKey,
  phone,
  onPhoneCopied,
  onRunSetup,
  onCopyDiagnostics,
  onReportProblem,
  onOldDataSize,
  onClearOldData,
}: SettingsViewProps) {
  const shown = SETTINGS_PAGES.find((p) => p.id === page) ?? SETTINGS_PAGES[0];
  // The setting Search was asked for: brought into view and marked, until another page or setting is opened.
  const pane = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!at) return;
    const name = [...(pane.current?.querySelectorAll(".srow b") ?? [])].find((b) => b.textContent?.startsWith(at));
    const row = name?.closest<HTMLElement>(".srow");
    if (!row) return;
    row.dataset.found = "";
    row.scrollIntoView?.({ block: "center" });
    return () => void delete row.dataset.found;
  }, [at, page]);
  return (
    <div className="split">
      <aside className="side solid">
        <div className="places">
          <button type="button" className="back" onClick={onClose}>
            <Icon d="M19 12H5M11 6l-6 6 6 6" />
            Back
            <kbd aria-hidden="true">Esc</kbd>
          </button>
        </div>
        <nav className="groups" aria-label="Settings pages">
          {GROUPS.map((group) => (
            <section key={group} aria-label={group}>
              <h2 className="k">{group}</h2>
              <ul>
                {SETTINGS_PAGES.filter((p) => p.group === group).map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      aria-current={p.id === shown.id ? "page" : undefined}
                      data-land={p.id === shown.id || undefined}
                      onClick={() => onPage(p.id)}
                    >
                      <Icon d={p.icon} />
                      {p.label}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </nav>
        {/* The gear stays where it opened from, bright, so the same press closes Settings again. */}
        <div className="foot">
          <button
            type="button"
            className="gear"
            title="Close Settings"
            aria-expanded="true"
            onClick={onClose}
          >
            <Icon d={SECTIONS.settings.icon} />
            Settings
          </button>
          <button
            type="button"
            className="link again"
            onClick={onRunSetup}
            title="Walk through models, stack, project and look again"
          >
            Run setup again
          </button>
        </div>
      </aside>

      <div className="spage">
        <div className="mh page capped set">
          <span className="in">Settings</span>
          <h1>{shown.label}</h1>
          {"note" in shown && <span className="note">{shown.note}</span>}
        </div>
        <div className="settings" ref={pane}>
          <div className="swrap">
            {shown.id === "look" ? (
              <LookPage prefs={prefs} theme={theme} onChange={onChange} />
            ) : shown.id === "shortcuts" ? (
              <Shortcuts />
            ) : shown.id === "phone" ? (
              <PhonePage prefs={prefs} onChange={onChange} phone={phone} onCopied={onPhoneCopied} />
            ) : shown.id === "models" ? (
              <>
                <Group id="s-keys" title="API keys">
                  <KeyRow status={keyStatus} onSave={onSaveKey} onForget={onForgetKey} />
                  <KeyRow
                    provider="openai"
                    status={openaiKey}
                    onSave={onSaveOpenAIKey}
                    onForget={onForgetOpenAIKey}
                  />
                  <OpenRouterRow openrouter={openrouter} />
                  <GeminiRow
                    gemini={gemini}
                    tier={prefs.geminiTier}
                    onTier={(geminiTier) => onChange({ geminiTier })}
                  />
                </Group>
                <Group id="s-plans" title="Your plans">
                  <AgentsRow agents={agents} />
                  <ChatGPTRow chatgpt={chatgpt} onManageUsage={onManageUsage} />
                </Group>
                <Group id="s-local" title="On this computer">
                  <OllamaRow ollama={ollama} />
                  <LocalRow local={local} />
                </Group>
              </>
            ) : shown.id === "threads" ? (
              <div className="card">
                <div className="srow">
                  <div>
                    <b>Stack</b>
                    <span className="d">{describeStack(stack)}</span>
                  </div>
                  <button type="button" className="btn sm" onClick={onOpenStack}>
                    Edit in Stack
                  </button>
                </div>
                <SwitchRow
                  label="Check the plan first"
                  description="Each thread pauses once its plan is written, so you can build it or change it first."
                  on={prefs.planFirst}
                  onToggle={() => onChange({ planFirst: !prefs.planFirst })}
                />
                <SwitchRow
                  label="Several builders at once"
                  description="When a plan has two to four pieces that change different files, each gets a builder of its own and they work at the same time. The simple pieces go to Scout's model when it costs less. In Shoji's own test it took about a quarter less time and cost about a sixth more. Off, one builder makes the whole plan."
                  on={prefs.severalBuilders}
                  onToggle={() => onChange({ severalBuilders: !prefs.severalBuilders })}
                />
                <SwitchRow
                  label="Pick the route for me"
                  description="Shoji reads each message and sends it where it fits: a question to Scout, a change to Build, a new approach to Plan. The route shows in the box before you send, and you can pick another. Off, you pick it."
                  on={prefs.routeForMe}
                  onToggle={() => onChange({ routeForMe: !prefs.routeForMe })}
                />
                <SwitchRow
                  label="Enter steers a running step"
                  description="While a thread works, Enter hands what you write to the step that's working, and Alt+Enter keeps it for after the run. Off, the other way round."
                  on={!prefs.queueFirst}
                  onToggle={() => onChange({ queueFirst: !prefs.queueFirst })}
                />
              </div>
            ) : shown.id === "tools" ? (
              <>
                <Group id="s-steps" title="What steps can use">
                  <McpRow prefs={prefs} onChange={onChange} />
                  <SwitchRow
                    label="Let Build look at pages"
                    description="Build can start the project's dev server in its copy and open a page in a headless browser, to see a change it made. It needs Chrome, Edge, Chromium or Brave on this computer. Each look adds a screenshot to the call's cost."
                    on={prefs.lookAtPages}
                    onToggle={() => onChange({ lookAtPages: !prefs.lookAtPages })}
                  />
                  {prefs.lookAtPages && (
                    <SwitchRow
                      label="Let Review judge the look"
                      description="When a change touches what a page shows, Review opens it before and after, at 360 and 1280 px, tries what changed the way you would, and scores the look out of 10. Under 8, Build gets its notes to fix. If it couldn't see the change, the thread says so. The screenshots add about a cent to each review on Haiku."
                      on={prefs.lookReview}
                      onToggle={() => onChange({ lookReview: !prefs.lookReview })}
                    />
                  )}
                </Group>
                <Group id="s-asks" title="Permission">
                  <PermissionRow prefs={prefs} onChange={onChange} />
                  <AllowedRows prefs={prefs} onChange={onChange} />
                </Group>
              </>
            ) : shown.id === "data" ? (
              <>
                <Group id="s-shared" title="What leaves your project">
                  <PrivateRow prefs={prefs} onChange={onChange} />
                  <SwitchRow
                    label="Cost in commits and pull requests"
                    description="Adds what the work cost, the models it ran on and Review's verdict to the end of each pull request, and a Shoji-Cost line to each commit. Anyone who can see the project can read them."
                    on={prefs.costInGit}
                    onToggle={() => onChange({ costInGit: !prefs.costInGit })}
                  />
                </Group>
                <Group id="s-current" title="Staying current">
                  <SwitchRow
                    label="Keep models current"
                    description={`Once a day Shoji downloads the list of models and their prices from its GitHub repository, so a new model or price needs no update. It sends nothing about you or your work. Prices as listed on ${listedDay()}.`}
                    on={prefs.updateModels}
                    onToggle={() => onChange({ updateModels: !prefs.updateModels })}
                  />
                  <SwitchRow
                    label="Check for updates"
                    description="When Shoji opens, it asks its GitHub releases whether a newer Shoji is out, and offers to install it. It sends nothing about you or your work, and installs nothing until you say."
                    on={prefs.checkUpdates}
                    onToggle={() => onChange({ checkUpdates: !prefs.checkUpdates })}
                  />
                </Group>
                <Group id="s-upkeep" title="Upkeep">
                  <div className="srow">
                    <div>
                      <b>Diagnostics</b>
                      <span className="d">
                        Shoji's version, your system, which providers are connected and the last error. No keys,
                        code or tasks. Report a problem opens a bug report on GitHub with them filled in, and
                        nothing is sent until you submit it there.
                      </span>
                    </div>
                    <span className="acts">
                      <button type="button" className="btn sm" onClick={onCopyDiagnostics}>
                        Copy diagnostics
                      </button>
                      <button type="button" className="btn sm" onClick={onReportProblem}>
                        Report a problem
                      </button>
                    </span>
                  </div>
                  <OldDataRow onSize={onOldDataSize} onClear={onClearOldData} />
                </Group>
              </>
            ) : (
              <div className="card">
                {shown.id === "interface" && (
                  <>
                    <SwitchRow
                      label="Costs"
                      description="What a thread or trial has spent, while it runs and once it ends. Receipts always shows them."
                      on={prefs.showCosts}
                      onToggle={() => onChange({ showCosts: !prefs.showCosts })}
                    />
                    <SwitchRow
                      label="Model names"
                      description="Which model takes each step of a thread, beside the step."
                      on={prefs.showModels}
                      onToggle={() => onChange({ showModels: !prefs.showModels })}
                    />
                    <SwitchRow
                      label="Open the side panel by itself"
                      description="In a thread, Code opens when Shoji edits a file, and Preview when it looks at a page or the dev server starts, but never while you're writing. Closing the panel keeps it closed until your next message."
                      on={prefs.autoPanel}
                      onToggle={() => onChange({ autoPanel: !prefs.autoPanel })}
                    />
                    <SwitchRow
                      label="Wrap long lines in Code"
                      description="A line wider than the panel goes on under itself. Off, Code scrolls sideways."
                      on={prefs.wrapCode}
                      onToggle={() => onChange({ wrapCode: !prefs.wrapCode })}
                    />
                    <SwitchRow
                      label="Tell me when a thread needs me"
                      description="A notification when a thread asks to run a command or ends while you're looking elsewhere, and a count on Shoji's icon of the threads waiting for you."
                      on={prefs.notify}
                      onToggle={() => onChange({ notify: !prefs.notify })}
                    />
                  </>
                )}
                {shown.id === "spending" && (
                  <>
                    <MoneyRow
                      id="s-cap"
                      label="Limit per thread"
                      description="Shoji stops a thread before any call that could take it past this."
                      value={prefs.cap}
                      onChange={(cap) => onChange({ cap })}
                    />
                    <MoneyRow
                      id="s-daily"
                      label="Daily limit"
                      description="Shoji asks before a thread or trial could take the day's spend past this. Scheduled tasks that would go past it are skipped."
                      value={prefs.dailyLimit}
                      onChange={(dailyLimit) => onChange({ dailyLimit })}
                    />
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * What finished work left on this computer, with how much room clearing it would free. Clearing can't be undone,
 * so the button asks once before it does.
 */
function OldDataRow({ onSize, onClear }: { onSize: () => Promise<number>; onClear: () => Promise<number> }) {
  // Null until it has been measured, which reads the project copies and can take a moment.
  const [bytes, setBytes] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [freed, setFreed] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let shown = true;
    onSize().then(
      (found) => shown && setBytes(found),
      () => {},
    );
    return () => {
      shown = false;
    };
  }, [onSize]);

  const clear = async () => {
    setConfirming(false);
    setClearing(true);
    try {
      setFreed(await onClear());
      setError(null);
    } catch (e) {
      setError(String(e));
    }
    // Measured again, so what couldn't be cleared is still on offer.
    setBytes(await onSize().catch(() => null));
    setClearing(false);
  };

  return (
    <div className="srow">
      <div>
        <b>Old data</b>
        <span className="d">
          {error ??
            "Frees space taken by threads you archived over 30 days ago: their steps, screenshots, pasted images and copies of the project. Trials that old go too. Receipts, your projects and their branches stay."}
        </span>
      </div>
      <span className="acts">
        {clearing ? (
          <span className="ask">Clearing…</span>
        ) : confirming && bytes ? (
          <>
            <Confirm ask={`Clear ${formatBytes(bytes)} for good?`} yes="Clear" onYes={clear} onNo={() => setConfirming(false)} />
          </>
        ) : bytes ? (
          <button type="button" className="btn sm" onClick={() => setConfirming(true)}>
            Clear {formatBytes(bytes)}
          </button>
        ) : (
          bytes === 0 && <span className="ask">{freed ? `Cleared ${formatBytes(freed)}` : "Nothing to clear"}</span>
        )}
      </span>
    </div>
  );
}

/** Every shortcut, in cards by where it works. */
function Shortcuts() {
  const groups = [...new Set(SHORTCUTS.map((s) => s.group))];
  return groups.map((group) => (
    <section key={group} className="keys" aria-label={group}>
      <h2 className="k">{group}</h2>
      <div className="card">
        {SHORTCUTS.filter((s) => s.group === group).map((s) => (
          <div className="srow" key={s.what}>
            <b>{s.what}</b>
            <span className="kbds">
              {s.keys.map((key) => (
                <kbd key={key}>{keyLabel(key, MAC)}</kbd>
              ))}
            </span>
          </div>
        ))}
      </div>
    </section>
  ));
}

const KEY_ROWS = {
  anthropic: { name: "Anthropic", placeholder: "sk-ant-…" },
  openai: { name: "OpenAI", placeholder: "sk-…" },
  openrouter: { name: "OpenRouter", placeholder: "sk-or-…" },
  gemini: { name: "Gemini", placeholder: "AIza…" },
} as const;

export function KeyRow({
  provider = "anthropic",
  status,
  onSave,
  onForget,
}: {
  provider?: KeyedProvider;
  status: KeyStatus | null;
  onSave: (key: string) => Promise<void>;
  onForget: () => Promise<void>;
}) {
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const { name, placeholder } = KEY_ROWS[provider];
  const field = `s-key-${provider}`;
  const attempt = (work: Promise<void>) =>
    work.then(
      () => setError(null),
      (e) => setError(String(e)),
    );

  return (
    <div className="srow marked">
      <ProviderMark of={provider === "anthropic" ? "claude" : provider} />
      <label htmlFor={field}>
        <b>{name} API key</b>
        <span className="d">
          {error ??
            (status?.saved
              ? `Saved in your system keychain. Shoji sends it only to ${name}.`
              : status?.fromEnv
                ? "Using the key from your shell. Save one here so Shoji has it however it opens."
                : provider === "openai"
                  ? "For OpenAI's models at API prices. Kept in your system keychain and sent only to OpenAI."
                  : `Kept in your system keychain. Shoji sends it only to ${name}.`)}
        </span>
      </label>
      {status?.saved ? (
        <span className="acts">
          {confirming ? (
            <>
              <Confirm
                ask="Forget the saved key?"
                yes="Forget"
                onYes={() => {
                  setConfirming(false);
                  attempt(onForget());
                }}
                onNo={() => setConfirming(false)}
              />
            </>
          ) : (
            <button type="button" className="btn sm" onClick={() => setConfirming(true)}>
              Forget
            </button>
          )}
        </span>
      ) : (
        <form
          className="keyform"
          onSubmit={(e) => {
            e.preventDefault();
            attempt(onSave(key).then(() => setKey("")));
          }}
        >
          <input
            id={field}
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={placeholder}
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
          <button type="submit" className="btn sm" disabled={!key.trim()}>
            Save
          </button>
        </form>
      )}
    </div>
  );
}

const PERMISSION_NAMES: Record<Permission, string> = { ask: "Ask", auto: "Auto", full: "Full access" };

const PERMISSION_SAYS: Record<Permission, string> = {
  ask: "Tests, builds and your checks run on their own. Any other command waits for you, once a thread.",
  auto: "Commands run on their own, except ones that delete folders, push or publish, use sudo, reach another computer or the system, or read secrets.",
  full: "Nothing waits for you, and a command can reach past the thread's copy of the project.",
};

/** How much a thread's steps may do without asking. Changing files never asks: each thread has its own copy. */
function PermissionRow({ prefs, onChange }: { prefs: Prefs; onChange: (change: Partial<Prefs>) => void }) {
  return (
    <div className="srow">
      <div>
        <b>Commands</b>
        {/* All three are said at once, so what a mode allows is read before it's picked. */}
        {PERMISSIONS.map((id) => (
          <span key={id} className="d mode" data-on={prefs.permission === id || undefined}>
            <i>{PERMISSION_NAMES[id]}</i> {PERMISSION_SAYS[id]}
          </span>
        ))}
        <span className="d">On Ask and Auto, an MCP tool that could change something waits for you too.</span>
      </div>
      <div className="seg" role="radiogroup" aria-label="Commands">
        {PERMISSIONS.map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={prefs.permission === id}
            tabIndex={stop(prefs.permission === id)}
            onClick={() => onChange({ permission: id })}
          >
            {PERMISSION_NAMES[id]}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Commands the person chose to always allow, beyond the checks, for each project. Ask again
 *  takes one off, so Shoji asks about it next time. */
function AllowedRows({ prefs, onChange }: { prefs: Prefs; onChange: (change: Partial<Prefs>) => void }) {
  const forget = (repo: string, command: string) => {
    const left = (prefs.allowedCommands[repo] ?? []).filter((c) => c !== command);
    const { [repo]: _, ...others } = prefs.allowedCommands;
    onChange({ allowedCommands: left.length ? { ...others, [repo]: left } : others });
  };
  return Object.entries(prefs.allowedCommands).flatMap(([repo, commands]) =>
    commands.map((command) => (
      <div className="srow" key={`${repo}\n${command}`}>
        <div>
          <b>
            Always allowed in {fileName(repo)}: <code>{command}</code>
          </b>
          <span className="d">Shoji runs it without asking, as it does tests and builds.</span>
        </div>
        <button type="button" className="btn sm" onClick={() => forget(repo, command)}>
          Ask again
        </button>
      </div>
    )),
  );
}

const lines = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

/** Files no role may read, change or list, as .gitignore patterns. */
function PrivateRow({ prefs, onChange }: { prefs: Prefs; onChange: (change: Partial<Prefs>) => void }) {
  const [typed, setTyped] = useState(prefs.privateFiles.join("\n"));
  const defaults = prefs.privateFiles.join("\n") === DEFAULT_PRIVATE.join("\n");
  const use = (patterns: string[]) => {
    setTyped(patterns.join("\n"));
    onChange({ privateFiles: patterns });
  };
  return (
    <div className="srow private">
      <label htmlFor="s-private">
        <b>Private files</b>
        <span className="d">
          No step can read, change, list or search these, so they never reach a model, and the review's diff leaves them
          out. One pattern a line, as in .gitignore. A line starting with ! keeps a file shared.
        </span>
        {!defaults && (
          <button type="button" className="btn sm ghost" onClick={() => use(DEFAULT_PRIVATE)}>
            Use the defaults
          </button>
        )}
      </label>
      <textarea
        id="s-private"
        rows={Math.max(4, typed.split("\n").length)}
        spellCheck={false}
        autoComplete="off"
        value={typed}
        onChange={(e) => {
          setTyped(e.target.value);
          onChange({ privateFiles: lines(e.target.value) });
        }}
        onBlur={() => setTyped(prefs.privateFiles.join("\n"))}
      />
    </div>
  );
}

/** The person's MCP servers, or why the JSON they pasted can't be used, with nothing to say for none. */
export function readMcpServers(text: string): { servers: McpServer[]; problem?: string } {
  if (!text.trim()) return { servers: [] };
  try {
    return { servers: parseMcpServers(JSON.parse(text)) };
  } catch (e) {
    const problem = e instanceof SyntaxError ? `That isn't valid JSON yet: ${e.message}` : String((e as Error).message);
    return { servers: [], problem };
  }
}

const EXAMPLE = `{
  "mcpServers": {
    "github": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-github"],
      "env": { "GITHUB_PERSONAL_ACCESS_TOKEN": "…" }
    }
  }
}`;

/** MCP servers, pasted as JSON in the shape their READMEs give. */
function McpRow({ prefs, onChange }: { prefs: Prefs; onChange: (change: Partial<Prefs>) => void }) {
  const { servers, problem } = readMcpServers(prefs.mcpServers);
  return (
    <div className="srow mcp">
      <label htmlFor="s-mcp">
        <b>MCP servers</b>
        <span className="d">
          Tools for every step from servers you add, such as GitHub, a database or your docs. Paste the JSON from a
          server's README. Shoji starts each server in the thread's copy of the project. Tools that only look run on
          their own; anything that could change something waits for you, like a command. What you paste stays on this
          computer.
        </span>
      </label>
      <textarea
        id="s-mcp"
        rows={Math.min(16, Math.max(6, prefs.mcpServers.split("\n").length))}
        spellCheck={false}
        autoComplete="off"
        placeholder={EXAMPLE}
        value={prefs.mcpServers}
        onChange={(e) => onChange({ mcpServers: e.target.value })}
      />
      {problem ? (
        <p className="d" role="alert">
          {problem}
        </p>
      ) : (
        servers.length > 0 && (
          <ul className="mcplist">
            {servers.map((s) => (
              <li key={s.name}>
                <b>{s.name}</b>
                <code>{s.url ?? [s.command, ...(s.args ?? [])].join(" ")}</code>
              </li>
            ))}
          </ul>
        )
      )}
    </div>
  );
}
