import { useCallback, useEffect, useRef, useState } from "react";
import type { Bridge, Pull } from "../bridge";
import { pullKeys, pullNews } from "./pull";

/** A pull request the app follows for a thread, kept across launches. `seen` holds what the person has dealt with. */
interface Watched {
  thread: number;
  repo: string;
  branch: string;
  seen: string[];
}

const KEY = "shoji.pulls";
/** The threads whose pull request was merged, so their rows still say so once it's let go. */
const MERGED = "shoji.merged";
/** How often a pull request is read again while a check is running, and while nothing is. */
export const BUSY_EVERY = 30_000;
export const QUIET_EVERY = 120_000;

const load = <T,>(key: string): T[] => {
  try {
    const kept = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(kept) ? kept : [];
  } catch {
    return [];
  }
};

/**
 * Follows each thread's pull request after Push: its checks and what people wrote, read through the person's
 * GitHub command line. It only reads. A fix or a merge waits for the person's press, and a notification says when
 * one is wanted. A merged or closed pull request is read once more, then let go.
 */
export function usePullRequests(bridge: Bridge, notify: boolean) {
  const [watched, setWatched] = useState<Watched[]>(() => load<Watched>(KEY));
  const [pulls, setPulls] = useState<Record<number, Pull>>({});
  const [merged, setMerged] = useState<number[]>(() => load<number>(MERGED));
  const told = useRef(new Set<string>());
  // The clock reads what's followed now, so what was marked seen since it started counts.
  const now = useRef(watched);
  now.current = watched;
  const asked = useRef(new Set<number>());

  useEffect(() => localStorage.setItem(KEY, JSON.stringify(watched)), [watched]);
  useEffect(() => localStorage.setItem(MERGED, JSON.stringify(merged)), [merged]);
  useEffect(() => {
    const now = Object.keys(pulls).map(Number).filter((id) => pulls[id].state === "merged");
    setMerged((all) => (now.every((id) => all.includes(id)) ? all : [...new Set([...all, ...now])]));
  }, [pulls]);

  const read = useCallback(
    async (w: Watched) => {
      const pull = await bridge.pullRequest(w.repo, w.branch).catch(() => undefined);
      if (pull === undefined) return;
      if (pull === null) {
        setWatched((all) => all.filter((x) => x.thread !== w.thread));
        return;
      }
      setPulls((all) => ({ ...all, [w.thread]: pull }));
      if (pull.state !== "open") setWatched((all) => all.filter((x) => x.thread !== w.thread));
      const news = pullNews(pull, w.seen);
      const fresh = [...news.failed.map((c) => `${c.name}@${pull.head}`), ...news.said.map((s) => s.id)].filter(
        (k) => !told.current.has(k),
      );
      fresh.forEach((k) => told.current.add(k));
      if (notify && fresh.length && document.hidden) {
        const what = news.failed.length ? `${news.failed[0].name} failed` : `${news.said[0].author} commented`;
        bridge.notify(`Pull request #${pull.number}`, what).catch(() => {});
      }
    },
    [bridge, notify],
  );

  // What was followed when the app last closed is read again as it opens.
  useEffect(() => now.current.forEach((w) => void read(w)), [read]);

  // Reads every followed pull request now, then again on a clock that's quicker while a check runs.
  const busy = Object.values(pulls).some((p) => p.state === "open" && p.checks.some((c) => c.state === "running"));
  const count = watched.length;
  useEffect(() => {
    if (!count) return;
    const all = () => now.current.forEach((w) => void read(w));
    const timer = setInterval(all, busy ? BUSY_EVERY : QUIET_EVERY);
    return () => clearInterval(timer);
  }, [count, busy, read]);

  /** Starts following a thread's pull request, as Push does when it opens one. */
  const watch = useCallback(
    (thread: number, repo: string, branch: string, pull?: Pull | null) => {
      // Pushing again keeps what the person already dealt with.
      const w = { thread, repo, branch, seen: now.current.find((x) => x.thread === thread)?.seen ?? [] };
      setWatched((all) => [...all.filter((x) => x.thread !== thread), w]);
      if (pull) setPulls((all) => ({ ...all, [thread]: pull }));
      else void read(w);
    },
    [read],
  );

  /** Looks once for a pull request on a committed thread's branch that was opened outside Shoji. */
  const lookFor = useCallback(
    (thread: number, repo: string, branch: string) => {
      if (asked.current.has(thread) || watched.some((w) => w.thread === thread)) return;
      asked.current.add(thread);
      bridge
        .pullRequest(repo, branch)
        .then((pull) => {
          if (!pull) return;
          setPulls((all) => ({ ...all, [thread]: pull }));
          if (pull.state === "open")
            setWatched((all) => [...all.filter((x) => x.thread !== thread), { thread, repo, branch, seen: [] }]);
        })
        .catch(() => {});
    },
    [bridge, watched],
  );

  /** Marks everything on a thread's pull request as dealt with, as when a fix starts. */
  const markSeen = useCallback(
    (thread: number) => {
      const pull = pulls[thread];
      if (!pull) return;
      setWatched((all) =>
        all.map((w) => (w.thread === thread ? { ...w, seen: [...new Set([...w.seen, ...pullKeys(pull)])] } : w)),
      );
    },
    [pulls],
  );

  /** Reads a thread's pull request again now, as after a push. */
  const refresh = useCallback(
    (thread: number) => {
      const w = watched.find((x) => x.thread === thread);
      if (w) void read(w);
    },
    [watched, read],
  );

  /** Merges a thread's pull request on the person's press, then reads it again. */
  const merge = useCallback(
    async (thread: number) => {
      const w = watched.find((x) => x.thread === thread);
      const pull = pulls[thread];
      if (!w || !pull) return;
      await bridge.mergePullRequest(w.repo, pull.number);
      await read(w);
    },
    [bridge, watched, pulls, read],
  );

  const seenOf = useCallback((thread: number) => watched.find((w) => w.thread === thread)?.seen ?? [], [watched]);

  return { pulls, merged, watch, lookFor, markSeen, refresh, merge, seenOf };
}
