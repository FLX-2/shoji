import type { Hunk } from "../code/diff";
import type { Look } from "../look/look";

/** What the phone's page and the app say to each other. The app works everything out, so the page only draws. */

/** What a phone can press on a thread. Each does what the same button does on the computer. */
export type PhoneAct =
  | "allow"
  | "refuse"
  | "stop"
  | "build"
  | "fix"
  | "resume"
  | "keep-going"
  | "retry"
  | "review"
  | "commit"
  /** Sends what the person wrote: to the step that's working, or where its words send it. */
  | "say";

export type PhoneRequest = {
  /** The message's own name, which its answer carries. Each is acted on once. */
  id: string;
  phone: { id: string; name: string };
  /** Which opening of the app this was written for. A press meant for an earlier one does nothing. */
  boot?: string;
} & (
  | { op: "list"; seen?: string }
  | { op: "thread"; thread: number; seen?: string }
  | { op: "file"; thread: number; path: string }
  /** `text` is what the person wrote, or the command they're allowing or refusing. */
  | { op: "do"; thread: number; act: PhoneAct; text?: string; over?: boolean }
  | { op: "start"; repo: string; task: string; over?: boolean }
);

export interface PhoneRow {
  id: number;
  title: string;
  project: string;
  /** How it stands: "Ready to accept", or what the working step is doing. */
  says: string;
  status: string;
  group: "needs" | "working" | "settled";
  /** When something last happened in it, in milliseconds. */
  at: number;
}

export interface PhoneList {
  /** What the computer is called. */
  computer: string;
  rows: PhoneRow[];
  /** Today's spend and the daily limit, when the person shows costs. */
  today?: { spent: string; limit: string };
  /** Projects a new task can go to, the open one first. */
  projects: { repo: string; name: string }[];
  /** Why no task can start from here now, such as a provider that isn't connected. */
  cantStart?: string;
  /** The most a new task may spend. */
  cap: string;
  /** New threads pause once the plan is written. */
  planFirst: boolean;
}

export interface PhoneStep {
  says: string;
  /** The model's short name. */
  on: string;
  state: "now" | "done" | "broke";
  /** What a working step is doing this moment. */
  doing?: string;
}

export interface PhoneTurn {
  ask: string;
  steps: PhoneStep[];
  /** The plan, in full while it waits to be built. */
  plan?: string;
  /** What Build or Scout said at the end. */
  said?: string;
  /** What the review asked for, when it sent the work back. */
  review?: string;
  checks?: { name: string; passed: boolean }[];
  /** How it ended, and the first sentence of that, which stands out. */
  end?: { text: string; lead: string; tone: "good" | "warn" };
  /** Notes sent to the run while it worked. */
  notes?: string[];
}

export interface PhoneMove {
  act: PhoneAct;
  label: string;
  /** The one that moves the work on. */
  lead?: boolean;
}

export interface PhoneThread {
  id: number;
  title: string;
  project: string;
  status: string;
  running: boolean;
  turns: PhoneTurn[];
  /** A command, or an MCP tool, that waits for a yes or a no. */
  asks?: { what: string; tool: boolean; step: string; why?: string };
  moves: PhoneMove[];
  /** Files the work changed. Missing until they've been read. */
  files?: { path: string; status: string; added: number; removed: number }[];
  /** What it has spent, and the most it may. */
  money?: { spent: string; limit: string };
  /** What the message box says it's for, or missing when nothing can be sent. */
  box?: string;
  /** What the person wrote to a run that ended before it read it. */
  unheard?: string;
}

export interface PhoneFile {
  path: string;
  hunks: Hunk[];
  binary: boolean;
  /** Lines left out of a very long change. */
  left: number;
}

export type PhoneAnswer = { boot: string; look: Look } & (
  | { list: PhoneList; seen: string }
  | { thread: PhoneThread | null; seen: string }
  | { file: PhoneFile | null }
  /** Done, and the thread to go to when it isn't the one on show. */
  | { done: true; open?: number }
  | { problem: string }
  /** It could take the day past its limit, so the person is asked first. */
  | { past: string }
  /** The press was written before Shoji was opened again, so it did nothing. */
  | { stale: true }
);

export const ASK = "shoji-ask";
export const answerTo = (id: string) => `shoji-answer:${id}`;
/** What the app answers, unsealed, to a message it can't open: the phone holds an old key. */
export const NOT_PAIRED = "not-paired";
