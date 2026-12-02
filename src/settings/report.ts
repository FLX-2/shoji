/** What a report starts from. */
export interface ReportInput {
  version: string;
  /** The browser engine's own description of the system, which names the OS. */
  userAgent: string;
  /** What Copy diagnostics copies: no keys, code, tasks or account names. */
  diagnostics: string;
  /** What Shoji showed when it went wrong, when the report starts from a failure. */
  problem?: string | null;
}

/** The longest title a report is given: a problem's first sentence, or its start. */
const LONGEST_TITLE = 80;

/** The system as the bug report form's list names it, or nothing when the engine doesn't say. */
export function systemOf(userAgent: string): string {
  if (/Mac/i.test(userAgent)) return "macOS";
  if (/Windows/i.test(userAgent)) return "Windows";
  return /Linux|X11/i.test(userAgent) ? "Linux" : "";
}

/**
 * The bug report form's fields, by its ids, for the link that opens it filled in. The person reads it, adds what
 * they were doing and submits it on GitHub; Shoji sends nothing itself. Diagnostics come last, so they're what
 * is cut if the link would run long.
 */
export function reportFields({ version, userAgent, diagnostics, problem }: ReportInput): [string, string][] {
  const said = problem?.replace(/\s+/g, " ").trim() ?? "";
  const first = said.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? said;
  const title = first.length > LONGEST_TITLE ? `${first.slice(0, LONGEST_TITLE - 1).trimEnd()}…` : first;
  const fields: [string, string][] = [
    ["title", title],
    ["what", said ? `Shoji showed: ${said}` : ""],
    ["version", version],
    ["os", systemOf(userAgent)],
    ["extra", diagnostics],
  ];
  return fields.filter(([, value]) => value !== "");
}
