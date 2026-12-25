import { useCallback, useEffect, useState } from "react";
import type { Bridge } from "../bridge";
import { parseDiff, type FileDiff } from "./diff";
import { UNCOMMITTED, type DiffScope, type Scopes } from "./scope";

export interface Changes {
  files: FileDiff[];
  accepted: Set<string>;
}

/** The project's changes since its last commit, read again whenever `version` moves. With no folder, as for a
 *  committed thread whose copy was put away, there are none. Another `scope` of thread `thread` reads that view
 *  instead, where nothing is kept. */
export function useChanges(
  bridge: Bridge,
  repo: string | null,
  version: unknown,
  scope: DiffScope = UNCOMMITTED,
  thread?: number,
) {
  // Kept with the view they were read for, so another view never shows them while its own are on the way.
  const [read, setRead] = useState<{ of: string; changes: Changes } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sha = scope.kind === "commit" ? scope.sha : undefined;
  const of = `${scope.kind}:${sha ?? ""}`;
  const changes = read?.of === of ? read.changes : null;

  const reload = useCallback(() => {
    const asked =
      scope.kind === "uncommitted" || thread === undefined
        ? repo === null
          ? Promise.resolve({ diff: "", accepted: [] as string[] })
          : bridge.changes(repo)
        : bridge.scopedDiff(thread, scope.kind, sha).then((diff) => ({ diff, accepted: [] as string[] }));
    return asked.then(
      (c) => {
        setRead({ of, changes: { files: parseDiff(c.diff), accepted: new Set(c.accepted) } });
        setError(null);
      },
      (e) => setError(String(e)),
    );
    // The scope is named by its kind and commit, so a new object for the same view doesn't read it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge, repo, scope.kind, sha, thread]);

  useEffect(() => {
    reload();
  }, [reload, version]);

  /** Runs a git action on one file, then shows the project as it now stands. */
  const act = useCallback(
    (work: Promise<void>) =>
      work.then(
        () => reload(),
        (e) => setError(String(e)),
      ),
    [reload],
  );

  return { changes, error, reload, act };
}

/** A thread's views besides its uncommitted changes, read again whenever `version` moves. */
export function useScopes(bridge: Bridge, thread: number | null, version: unknown): Scopes | null {
  const [scopes, setScopes] = useState<Scopes | null>(null);
  useEffect(() => {
    if (thread === null) {
      setScopes(null);
      return;
    }
    let live = true;
    bridge.diffScopes(thread).then(
      (s) => live && setScopes(s),
      () => live && setScopes({ turn: false, commits: [] }),
    );
    return () => {
      live = false;
    };
  }, [bridge, thread, version]);
  return scopes;
}
