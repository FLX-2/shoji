import { useCallback, useState } from "react";
import { DEFAULT_PRIVATE } from "../../runtime/src/private";
import type { StackName } from "../../runtime/src/stack";
import { RUNNING, type Accent, type RunningId } from "../look/accent";
import { motionFrom, type MotionId } from "../look/motion";
import { groundFrom, type Ground } from "../look/ground";
import type { ThemeId } from "../look/theme";
import type { Queued, Schedule } from "../schedule/schedule";
import type { Permission } from "../../runtime/src/risk";
import type { StackPick } from "../stack/pick";
import type { Race } from "../thread/race";
import type { SectionId } from "../shell/sections";

export interface Prefs {
  /** The open project's folder. */
  repo: string | null;
  /** The preset chosen here before stack.lock held the stack; used until a stack is saved there. */
  stack: StackName;
  /** What new threads run on in place of the person's own stack, picked on Home. Null is their own; unset, they never
   *  picked, and a preset an earlier Shoji saved as the stack counts as the pick. */
  pick?: StackPick | null;
  /** Most a thread may spend, in dollars, across its runs. */
  cap: number;
  /** Shoji asks before a thread or trial could take a day's spend past this, in dollars. */
  dailyLimit: number;
  /** Threads pause after the plan, for the person to build it or change it. */
  planFirst: boolean;
  /** While a run works, Enter keeps a message for after the run, and Alt+Enter hands it to the working step.
   *  Off, the other way round. */
  queueFirst: boolean;
  /** Shoji picks the route for each message from its words. Off, the person picks it. */
  routeForMe: boolean;
  /** Darkroom, paper, or whichever the system uses. */
  theme: ThemeId;
  /** Interface motion: Full, Reduced (short fades only), Off (nothing moves, the background holds still), or
   *  whatever the system's reduce-motion setting asks for. */
  motion: MotionId;
  /** The ground each theme stands on. */
  ground: Ground;
  /** The colour of the button that moves the work on, the pick and the keyboard's place. */
  accent: Accent;
  /** The colour for running and spending. */
  running: RunningId;
  /** High brightens the quiet words and the lines between things. */
  contrast: "standard" | "high";
  /** The typefaces, by name: empty for Shoji's own, "system" for the computer's. */
  uiFont: string;
  codeFont: string;
  /** Code and the terminal, in pixels. */
  codeSize: number;
  density: "comfortable" | "compact";
  /** How wide a conversation runs when the window has the room. */
  column: "narrow" | "standard" | "wide";
  corners: "square" | "light" | "round";
  /** Commits and pull requests say what the thread cost. Off by default: the cost is for the app, and a
   *  project's history is for the people who read it. (It replaced `receiptInPR`, which was on by default.) */
  costInGit: boolean;
  /** What threads cost, shown as they run and on the review bar. */
  showCosts: boolean;
  /** Which model takes each step, shown beside it. */
  showModels: boolean;
  /** A thread's side panel opens by itself on Code when Shoji edits a file, and on Preview when it looks at a
   *  page or a preview starts. */
  autoPanel: boolean;
  /** Long lines in Code go on under themselves, rather than scroll sideways. */
  wrapCode: boolean;
  /** The first-run setup was finished once, so it doesn't open on its own again. */
  setupDone: boolean;
  /** The release, such as 0.2, whose news was last shown, so What's new shows once per release. */
  seenVersion: string | null;
  /** Commands beyond the checks that the person always allows, by project folder. */
  allowedCommands: Record<string, string[]>;
  /** Patterns, as in .gitignore, for files no role may read, change or list. */
  privateFiles: string[];
  /** Where each project's dev server answers, by project folder, for a thread's Preview. */
  previewUrls: Record<string, string>;
  /** The command that starts each project's dev server, by project folder, for Preview to start it. */
  devCommands: Record<string, string>;
  /** Download the current models and prices once a day. */
  updateModels: boolean;
  /** Ask GitHub, when Shoji opens, whether a newer Shoji has been released. */
  checkUpdates: boolean;
  /** Models the person has had the chance to try: those Shoji knew when this was first set, and each new one
   *  once it's tried or set aside. Stack marks any other model the list brings Worth a trial. Null until then. */
  seenModels: string[] | null;
  /** The MCP servers the person added, as the JSON they pasted, so it reads back as they wrote it. */
  mcpServers: string;
  /** Let Build start the dev server in its copy and look at pages in a headless browser. */
  lookAtPages: boolean;
  /** Let Review see the pages Build looked at, before and after, and send a weak look back to Build. */
  lookReview: boolean;
  /** Let a plan with separate pieces go to several builders at once. */
  severalBuilders: boolean;
  /** Tasks Shoji starts by itself on a schedule. */
  schedules: Schedule[];
  /** How much a thread's steps do without asking: every command, safe ones, or everything. */
  permission: Permission;
  /** Tasks waiting their turn, first in line first. */
  queue: Queued[];
  /** Tasks raced on two or three tiers, newest last, with how each was decided. */
  races: Race[];
  /** Tell the person through the system when a thread asks for them or ends, and count waiting threads on the
   *  app's icon. */
  notify: boolean;
  /** The person's phone can open Shoji's page on this computer (src/phone). Off until they turn it on. */
  phone: boolean;
  /** How each thread stood when the person last looked at it, by ledger id, to mark the ones with news. Unset
   *  until the ledger is first read, when every thread then counts as seen. */
  seen?: Record<number, string>;
  /** Threads whose files the person changed by hand, each with the run whose work that was. */
  handEdited?: Record<number, number>;
  /** Where the person was when Shoji closed, to open there again: the section, and the thread on show. */
  place?: { section: SectionId; thread?: number };
  /** Home's stack drawer shows the five steps. */
  stepsOpen: boolean;
  /** The threads open as tabs in the title bar, by ledger id, in the order they were opened. */
  tabs: number[];
  /** The sidebar is hidden, for more room, with Ctrl+B or ⌘B. */
  listHidden: boolean;
  /** The project whose threads alone the list shows, or null for every project. */
  listProject?: string | null;
  /** The thread list's groups the person folded away. */
  foldedGroups: string[];
  /** How large the whole interface is drawn, 1 being as designed: one of TEXT_SIZES. */
  textSize: number;
  /** Projects the person removed from the list, with when, by folder. A thread started later brings one back. */
  hiddenProjects: Record<string, number>;
  /** First tasks Scout's notes suggested, by project folder. */
  starters: Record<string, string[]>;
  /** Whether the person's Gemini key is on Google's free tier, where steps cost nothing, or billed. */
  geminiTier: "free" | "paid";
}

/** The text sizes Look offers, and Ctrl or ⌘ with + and − steps through. */
export const TEXT_SIZES = [0.9, 1, 1.1, 1.25];

export const DEFAULT_PREFS: Prefs = {
  repo: null,
  stack: "balanced",
  cap: 0.5,
  dailyLimit: 1,
  planFirst: true,
  queueFirst: false,
  routeForMe: true,
  theme: "dark",
  motion: "system",
  ground: "shoji",
  accent: "ink",
  running: "safelight",
  contrast: "standard",
  uiFont: "",
  codeFont: "",
  codeSize: 12.5,
  density: "comfortable",
  column: "standard",
  corners: "light",
  showCosts: true,
  costInGit: false,
  showModels: true,
  autoPanel: true,
  wrapCode: true,
  setupDone: false,
  seenVersion: null,
  allowedCommands: {},
  privateFiles: DEFAULT_PRIVATE,
  previewUrls: {},
  devCommands: {},
  updateModels: true,
  checkUpdates: true,
  seenModels: null,
  mcpServers: "",
  lookAtPages: true,
  lookReview: true,
  severalBuilders: true,
  schedules: [],
  queue: [],
  permission: "ask",
  races: [],
  notify: true,
  phone: false,
  tabs: [],
  stepsOpen: false,
  listHidden: false,
  foldedGroups: [],
  geminiTier: "free",
  textSize: 1,
  hiddenProjects: {},
  starters: {},
};

const STORE = "shoji.prefs";

function load(): Prefs {
  try {
    const stored = JSON.parse(localStorage.getItem(STORE) ?? "{}");
    const saved = { ...DEFAULT_PREFS, ...stored };
    // The 2026-12 look has a flat ground, with no field behind glass: the settings for them go.
    delete saved.field;
    delete saved.frost;
    delete saved.opaque;
    // Each theme had a shade of its own until one theme colour covered both.
    saved.ground = groundFrom(stored);
    delete saved.shadeDark;
    delete saved.shadeLight;
    // The running light was called the accent until there was an accent of its own.
    if (stored.running === undefined && stored.accent in RUNNING) {
      saved.running = stored.accent;
      saved.accent = DEFAULT_PREFS.accent;
    }
    if (!(saved.running in RUNNING)) saved.running = DEFAULT_PREFS.running;
    return { ...saved, motion: motionFrom(saved.motion) };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function usePrefs() {
  const [prefs, setPrefs] = useState(load);
  // A change can be worked out from the prefs as they are then, for an undo that lands after other changes.
  const update = useCallback((change: Partial<Prefs> | ((current: Prefs) => Partial<Prefs>)) => {
    setPrefs((current) => {
      const next = { ...current, ...(typeof change === "function" ? change(current) : change) };
      try {
        localStorage.setItem(STORE, JSON.stringify(next));
      } catch {
        // Storage can be unavailable; the choice still holds until the app closes.
      }
      return next;
    });
  }, []);
  return [prefs, update] as const;
}
