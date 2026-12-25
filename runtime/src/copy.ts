import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { excludeFromGit, NOTES_FILE } from "./notes";

/**
 * A copy of the project at `base`, made by git in a temporary folder. Objects are shared with the
 * project by hard links, so it's quick, and nothing in the project itself changes. The copy borrows
 * the project's installed packages, so its checks can run.
 */
export function scratchCopy(root: string, base: string): string {
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), "shoji-trial-"));
  const git = (cwd: string, ...args: string[]) =>
    spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true, maxBuffer: 50_000_000 });
  const cloned = git(root, "clone", "--quiet", "--local", "--no-checkout", ".", copy);
  if (cloned.status !== 0) {
    fs.rmSync(copy, { recursive: true, force: true });
    throw new Error(`Couldn't copy the project: ${cloned.stderr.trim()}`);
  }
  const checkedOut = git(copy, "checkout", "--quiet", "--detach", base);
  if (checkedOut.status !== 0) {
    fs.rmSync(copy, { recursive: true, force: true });
    throw new Error(`The task's starting commit ${base} isn't in the project any more.`);
  }
  // Notes git ignores aren't in the copy, so it gets the project's own, as a thread there would.
  const notes = path.join(root, NOTES_FILE);
  if (fs.existsSync(notes) && !fs.existsSync(path.join(copy, NOTES_FILE))) {
    fs.copyFileSync(notes, path.join(copy, NOTES_FILE));
    excludeFromGit(copy);
  }
  const packages = path.join(root, "node_modules");
  if (fs.existsSync(packages)) {
    fs.symlinkSync(packages, path.join(copy, "node_modules"), "junction");
    // A link isn't a folder to git, so a "node_modules/" ignore rule misses it. Keep it out of the diff.
    fs.appendFileSync(path.join(copy, ".git", "info", "exclude"), "\n/node_modules\n");
  }
  return copy;
}

/** Deletes a scratch copy. The link to the project's packages goes first, so nothing follows it. */
export function removeCopy(copy: string) {
  const packages = path.join(copy, "node_modules");
  if (fs.lstatSync(packages, { throwIfNoEntry: false })?.isSymbolicLink()) fs.unlinkSync(packages);
  fs.rmSync(copy, { recursive: true, force: true });
}
