import type { Pull, PullCheck, PullSaid } from "../bridge";

/** A failed check is keyed to the commit it ran on, so the same check failing again after a fix counts as new. */
export const checkKey = (pull: Pull, check: PullCheck) => `${check.name}@${pull.head}`;

/** What on the pull request the person hasn't dealt with yet: checks that failed and what people wrote. */
export interface PullNews {
  failed: PullCheck[];
  said: PullSaid[];
}

export function pullNews(pull: Pull | null | undefined, seen: readonly string[]): PullNews {
  if (!pull || pull.state !== "open") return { failed: [], said: [] };
  return {
    failed: pull.checks.filter((c) => c.state === "failed" && !seen.includes(checkKey(pull, c))),
    said: pull.said.filter((s) => !seen.includes(s.id)),
  };
}

/** Every key in the pull request as it stands, for marking it all seen. */
export const pullKeys = (pull: Pull) => [
  ...pull.checks.filter((c) => c.state === "failed").map((c) => checkKey(pull, c)),
  ...pull.said.map((s) => s.id),
];

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The pull request in a few words, for the line under the thread's work: what's running, what failed, what was
 * said, or that it's ready to merge. Each part carries its own mark, so only the words for how something came out
 * are coloured.
 */
export function pullLine(pull: Pull, news: PullNews): { text: string; mark?: "good" | "bad" }[] {
  if (pull.state === "merged") return [{ text: "Merged", mark: "good" }];
  if (pull.state === "closed") return [{ text: "Closed without merging" }];
  const running = pull.checks.filter((c) => c.state === "running").length;
  const failed = pull.checks.filter((c) => c.state === "failed");
  const parts: { text: string; mark?: "good" | "bad" }[] = [];
  if (failed.length)
    parts.push({ text: failed.length === 1 ? `${failed[0].name} failed` : `${failed.length} checks failed`, mark: "bad" });
  if (running) parts.push({ text: `${plural(running, "check")} running` });
  if (news.said.length) parts.push({ text: plural(news.said.length, "new comment") });
  if (parts.length) return parts;
  const passed = pull.checks.filter((c) => c.state === "passed").length;
  return [passed ? { text: "Checks passed", mark: "good" } : { text: "No checks" }];
}

/** Whether the pull request can be merged from the thread: open, nothing running or failed, nothing new said. */
export const mergeable = (pull: Pull | null | undefined, news: PullNews) =>
  !!pull &&
  pull.state === "open" &&
  !pull.checks.some((c) => c.state === "running" || c.state === "failed") &&
  news.said.length === 0;

/** What the person asks for when they press Fix it, as the thread shows it. */
export function fixAsk(news: PullNews): string {
  const checks =
    news.failed.length === 1 ? `the failed check ${news.failed[0].name}` : plural(news.failed.length, "failed check");
  const said = plural(news.said.length, "comment");
  if (news.failed.length && news.said.length) return `Fix ${checks} and answer ${said} on the pull request`;
  if (news.failed.length) return `Fix ${checks}`;
  return `Answer ${said} on the pull request`;
}

/** The instructions Build gets: each failed check with the end of its log, and each comment where it was left. */
export function fixNotes(news: PullNews, logs: Record<string, string>): string {
  const parts = ["The pull request for this work came back with changes to make. Make them on this branch."];
  for (const check of news.failed) {
    const log = logs[check.name]?.trim();
    parts.push(
      log
        ? `The check "${check.name}" failed. The end of its log:\n\n\`\`\`\n${log}\n\`\`\``
        : `The check "${check.name}" failed. Its log isn't available here${check.url ? ` (${check.url})` : ""}; run the project's checks to find why.`,
    );
  }
  for (const said of news.said) {
    const where = said.path ? ` on ${said.path}${said.line ? `, line ${said.line}` : ""}` : "";
    const how = said.changes ? "asked for changes" : "wrote";
    parts.push(`${said.author} ${how}${where}:\n\n${said.body}`);
  }
  if (news.said.length)
    parts.push("Where a comment asks a question or the work is right as it is, change nothing for it and say why.");
  return parts.join("\n\n");
}
