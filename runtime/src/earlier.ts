import type { CheckResult } from "./events";

/** What went on in a thread before the message a run is for, so a step can tell what "that" or "the error" means. */
export interface Earlier {
  /** The thread's earlier messages, oldest first, without the task itself, which every step is given anyway. */
  said: { from: "person" | "shoji"; text: string }[];
  /** How the checks came out the last time they ran. */
  checks: CheckResult[];
}

/** Most messages passed on, the latest ones: about three of the person's and three answers. */
const MOST_SAID = 6;
const MOST_MESSAGE_CHARS = 1500;
/** Most of what each failing check printed. Its end says what failed. */
const MOST_OUTPUT_CHARS = 3000;
const MOST_FAILING = 3;

const cut = (text: string) =>
  text.length > MOST_MESSAGE_CHARS ? `${text.slice(0, MOST_MESSAGE_CHARS)}… (cut)` : text;

/** Only what a prompt will use, so a long thread's history is never handed over whole. */
export function trimEarlier({ said, checks }: Earlier): Earlier {
  return {
    said: said.slice(-MOST_SAID).map((s) => ({ ...s, text: cut(s.text.trim()) })),
    checks: checks.map((c) => ({
      ...c,
      output: c.ok ? "" : c.output.length > MOST_OUTPUT_CHARS ? `…${c.output.slice(-MOST_OUTPUT_CHARS)}` : c.output,
    })),
  };
}

/** The thread's earlier messages, for a step's prompt. Empty when there are none. */
export function saidBefore(earlier: Earlier | undefined): string {
  if (!earlier?.said.length) return "";
  const said = earlier.said.map((s) => `${s.from === "person" ? "The person" : "You"}: ${s.text}`).join("\n\n");
  return `\n\nEarlier in this conversation, oldest first. Use it to understand what the person means now. It has been dealt with, so don't do any of it again unless they ask:\n<earlier>\n${said}\n</earlier>`;
}

/** How the checks last came out, with what the failing ones printed, for a step's prompt. */
export function lastChecks(earlier: Earlier | undefined): string {
  if (!earlier?.checks.length) return "";
  const failing = earlier.checks.filter((c) => !c.ok);
  const shown = failing.slice(0, MOST_FAILING);
  const lines = [
    ...earlier.checks.filter((c) => c.ok).map((c) => `${c.command}: passed`),
    ...shown.map(
      (c) =>
        `${c.command}: ${
          c.missing
            ? `couldn't run, ${c.program ?? "its program"} isn't installed here`
            : `failed${c.failedBefore ? ", and it failed before any of this work too" : ""}\n${c.output.trim()}`
        }`,
    ),
    ...failing.slice(MOST_FAILING).map((c) => `${c.command}: failed`),
  ];
  return `\n\nThe checks, the last time they ran:\n${lines.join("\n")}`;
}

/** Reads what the app wrote, or nothing when it can't be read: a follow-up still works without it. */
export function readEarlier(text: string): Earlier | undefined {
  try {
    const { said, checks } = JSON.parse(text) as Partial<Earlier>;
    return trimEarlier({ said: Array.isArray(said) ? said : [], checks: Array.isArray(checks) ? checks : [] });
  } catch {
    return undefined;
  }
}
