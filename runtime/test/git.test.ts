import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { diffOf } from "../src/git";
import { tempRepo } from "./helpers";

it("waits for another git command, so a new file is never left out of the diff", async () => {
  const root = tempRepo({ "a.ts": "export const a = 1;\n" });
  fs.writeFileSync(path.join(root, "new.ts"), "export const made = 2;\n");
  const lock = path.join(root, ".git/index.lock");
  fs.writeFileSync(lock, "");
  // Another program lets go of the lock, since waiting for git holds this one.
  const other = spawn(process.execPath, ["-e", "setTimeout(() => require('fs').rmSync(process.argv[1]), 300)", lock]);
  const gone = new Promise((done) => other.on("exit", done));

  expect(diffOf(root)).toMatch(/made = 2/);
  await gone;
});
