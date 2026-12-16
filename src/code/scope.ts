/** Which of a thread's changes its Code shows: what isn't committed yet, what its last turn changed, everything on
 *  its branch, or one commit. Only what isn't committed can be kept, reverted or edited. */
export type DiffScope = { kind: "uncommitted" } | { kind: "turn" } | { kind: "branch" } | { kind: "commit"; sha: string };

export const UNCOMMITTED: DiffScope = { kind: "uncommitted" };

/** One commit on a thread's branch. */
export interface BranchCommit {
  sha: string;
  short: string;
  subject: string;
  /** When it was committed, in milliseconds since 1970. */
  at: number;
}

/** The views a thread has besides its uncommitted changes. */
export interface Scopes {
  /** Whether its last turn that built can be compared with how the copy was before it. */
  turn: boolean;
  /** The commits on its branch since it was made, newest first. */
  commits: BranchCommit[];
}

/** Whether a thread has any view but its uncommitted changes, so the choice is worth showing. */
export const hasScopes = (scopes: Scopes | null): scopes is Scopes => !!scopes && (scopes.turn || scopes.commits.length > 0);

/** Whether a view can still be shown with what the thread has now. */
export function stillThere(scope: DiffScope, scopes: Scopes | null): boolean {
  switch (scope.kind) {
    case "uncommitted":
      return true;
    case "turn":
      return !!scopes?.turn;
    case "branch":
      return !!scopes?.commits.length;
    case "commit":
      return !!scopes?.commits.some((c) => c.sha === scope.sha);
  }
}

export const sameScope = (a: DiffScope, b: DiffScope) =>
  a.kind === b.kind && (a.kind !== "commit" || a.sha === (b as { sha: string }).sha);

/** What an empty view says. */
export function nothingIn(scope: DiffScope): { title: string; line: string } {
  switch (scope.kind) {
    case "uncommitted":
      return { title: "No changes", line: "The project matches its last commit." };
    case "turn":
      return { title: "No changes", line: "The last turn didn't change any files." };
    case "branch":
      return { title: "No changes", line: "The branch matches where it started." };
    case "commit":
      return { title: "No changes", line: "This commit changed no files." };
  }
}
