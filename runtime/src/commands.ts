import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import type { CheckResult } from "./events";
import { failingIn } from "./failures";
import { plain } from "./teller";

const QUIET_MS = 5 * 60_000;
const LONGEST_MS = 30 * 60_000;
const MOST_CHARS = 2_000_000;
const KEEP_CHARS = 4000;

/** Every name a provider's key or sign-in reaches the runtime under: Shoji's own, and the ones a shell sets. */
const SECRET = /^(SHOJI_(API|OPENAI|OPENROUTER|GEMINI)_KEY|SHOJI_CHATGPT_(TOKEN|EXPIRES)|(ANTHROPIC|OPENAI|OPENROUTER|GEMINI)_API_KEY)$/i;

/** The environment for project commands, without any provider's key or sign-in: the builder can edit the
 *  scripts these commands run, so they must never see one. */
export function commandEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const clean: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(env)) {
    if (!SECRET.test(name)) clean[name] = value;
  }
  return { ...clean, CI: "1", FORCE_COLOR: "0" };
}

/** Hears a command as it prints, for the app to show it live. */
export type Hear = (text: string) => void;

/**
 * Runs one shell command in the project and keeps the end of its output. It ends when it has printed nothing for
 * `QUIET_MS`, as a server left running does, or after `LONGEST_MS` in all: a first Rust build takes minutes, and
 * prints as it goes. Other work, such as reading what the person writes, carries on meanwhile.
 */
export function runCommand(root: string, command: string, hear?: Hear, quietMs = QUIET_MS): Promise<CheckResult> {
  return new Promise((resolve) => {
    let output = "";
    let stopped = "";
    let ended = false;
    const child = spawn(command, {
      cwd: root,
      shell: true,
      windowsHide: true,
      // Its own process group, so ending it ends what it started.
      detached: process.platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"],
      env: commandEnv(),
    });
    const giveUp = (why: string) => {
      stopped = why;
      stopTree(child);
      // One that won't end is left behind rather than waited for.
      setTimeout(() => finish(null), 5000).unref();
    };
    const tooQuiet = () => giveUp(`Stopped: it printed nothing for ${inWords(quietMs)}.`);
    let quiet = setTimeout(tooQuiet, quietMs);
    const longest = setTimeout(() => giveUp(`Stopped: it was still running after ${inWords(LONGEST_MS)}.`), LONGEST_MS);
    const take = (text: string) => {
      if (!text) return;
      output += text;
      // A runaway command can't fill the memory: its start goes, since the end says how it came out.
      if (output.length > MOST_CHARS) output = output.slice(-MOST_CHARS / 2);
      hear?.(text);
      clearTimeout(quiet);
      if (!stopped) quiet = setTimeout(tooQuiet, quietMs);
    };
    // Decoded as streams, so a character cut in two by a chunk's end comes out whole.
    child.stdout.setEncoding("utf8").on("data", take);
    child.stderr.setEncoding("utf8").on("data", take);
    const finish = (status: number | null, problem?: string) => {
      if (ended) return;
      ended = true;
      clearTimeout(quiet);
      clearTimeout(longest);
      const why = stopped || problem;
      if (why) {
        output += `${output && !output.endsWith("\n") ? "\n" : ""}${why}`;
        hear?.(`\n${why}\n`);
      }
      const ok = status === 0 && !why;
      output = plain(output);
      // Read from the whole output, since the kept end may not reach the first failures.
      const failing = ok ? [] : failingIn(output);
      const result: CheckResult = {
        command,
        ok,
        output: output.length > KEEP_CHARS ? `…${output.slice(-KEEP_CHARS)}` : output,
        ...(failing.length && { failing }),
      };
      const missing = ok ? undefined : notFound(command, status, output);
      resolve(missing ? { ...result, missing: true, program: missing } : result);
    };
    child.on("error", (error) => finish(null, error.message));
    child.on("close", (status) => finish(status));
    // Something it left running can hold its output open after it has ended; what it said is in by then.
    child.on("exit", (status) => setTimeout(() => finish(status), 2000).unref());
  });
}

const inWords = (ms: number) => (ms < 60_000 ? `${Math.round(ms / 1000)} seconds` : `${Math.round(ms / 60_000)} minutes`);

/** Ends a program and everything it started. */
export function stopTree(child: ChildProcess) {
  if (child.pid === undefined || child.exitCode !== null) return;
  if (process.platform === "win32")
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
  else {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      child.kill("SIGTERM");
    }
  }
}

/** The program a command couldn't start, or undefined when everything it called ran. Shells answer 127 on macOS and
 *  Linux and 9009 on Windows, and say which. It's often one the command calls, such as the vitest in `npm test`,
 *  rather than the command's own. */
function notFound(command: string, status: number | null, output: string): string | undefined {
  const named =
    output.match(/['"]([^'"\r\n]+)['"] is not recognized as an internal or external command/)?.[1] ??
    output.match(status === 127 ? /([\w@./\-]+): (?:command )?not found\s*$/m : /([\w@./\-]+): command not found\s*$/m)?.[1];
  if (status !== 127 && status !== 9009 && !named) return undefined;
  return named ?? command.trim().split(/\s+/)[0];
}
