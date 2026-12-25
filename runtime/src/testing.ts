/**
 * Commands that only test, build or look at the project: `npm test`, `cargo check`, `npx vitest run src/a.test.ts`.
 * They run without asking whatever the thread's permission is, as the project's checks do, since they do no more
 * than a check does: run the project's own code in the thread's copy. Anything the words leave in doubt asks.
 */

/** Scripts named for testing or building, such as test, test:unit or type-check. */
const SCRIPT = /^(tests?|unit|e2e|coverage|lint|types?|type-?check|check|check-types|tsc|build|compile|format:check)([:\-.][\w:.\-]+)?$/i;
/** A script whose name says it reaches out, such as build:release. */
const REACHES = /deploy|publish|release|push|upload|ship/i;

/** Programs a JavaScript project installs that test, lint, typecheck or build it. */
const JS_TOOLS =
  "tsc|vue-tsc|svelte-check|vitest|jest|mocha|ava|eslint|oxlint|biome|prettier|stylelint|playwright test|cypress run|vite build|next build|next lint|astro check|astro build";

const ARGS = String.raw`(\s.*)?$`;
const PLAIN: RegExp[] = [
  new RegExp(String.raw`^cargo(\s+\+[\w.\-]+)?\s+(test|check|build|clippy|fmt|nextest\s+run|doc|tree|metadata)\b${ARGS}`),
  new RegExp(String.raw`^node\s+--(test|check)\b${ARGS}`),
  new RegExp(String.raw`^deno\s+(test|check|lint|fmt)\b${ARGS}`),
  new RegExp(String.raw`^go\s+(test|vet|build|fmt)\b${ARGS}`),
  new RegExp(String.raw`^((uv|poetry|pipenv)\s+run\s+)?(python3?|py)\s+-m\s+(pytest|unittest|mypy|ruff\s+check|compileall)\b${ARGS}`),
  new RegExp(String.raw`^((uv|poetry|pipenv)\s+run\s+)?(pytest|mypy|pyright|ruff\s+(check|format))\b${ARGS}`),
  new RegExp(String.raw`^dotnet\s+(test|build)\b${ARGS}`),
  /^(\.[\\/])?(gradlew|mvnw|gradle|mvn)(\.bat|\.cmd)?(\s+-[\w.\-]+)*\s+(test|check|build|verify)(\s+-[\w.\-=]+)*$/,
  /^(make|just)\s+(test|check|lint|build)$/,
  new RegExp(String.raw`^(bundle\s+exec\s+)?(rspec|rubocop)\b${ARGS}`),
  new RegExp(String.raw`^(mix|swift|flutter|dart)\s+(test|analyze)\b${ARGS}`),
  /^swift\s+build$/,
  // Looks at git without showing what's in a file.
  /^git\s+status(\s+-[\w\-]+)*$/,
  /^git\s+diff(\s+(--stat|--name-only|--name-status|--cached|--staged|HEAD))*\s+(--stat|--name-only|--name-status)$/,
  /^git\s+branch\s+--show-current$/,
  /^[\w.\-]+\s+(--version|-v|-V)$/,
  /^(rustup\s+show|go\s+version|pwd|cd|true|ver)$/,
  /^(where|which)\s+[\w.\-]+$/,
];

/** What may read a command's output through a pipe. Never with a file, or a flag that searches a folder. */
const FILTERS = [
  /^(head|tail)(\s+-n\s*\d+|\s+-\d+)?$/,
  /^(grep|egrep)(\s+-[invEoc]+|\s+-[ABC]\s*\d+)*\s+("[^"]*"|'[^']*'|[^\s"'\-][^\s"']*)$/,
  /^findstr(\s+\/[inrv])*\s+("[^"]*"|[^\s"\/][^\s"]*)$/i,
  /^(wc|sort|uniq|more)(\s+-[a-z]+)*$/,
];

/** A folder inside the project, written plainly. */
const inside = (dir: string) => {
  const plain = dir.replace(/^(["'])(.*)\1$/, "$2");
  return plain !== "" && !/^([\\/~]|[a-z]:)/i.test(plain) && !plain.split(/[\\/]/).includes("..");
};

const FOLDER = String.raw`("[^"]+"|'[^']+'|[^\s"']+)`;

function javascript(words: string, installed: (tool: string) => boolean): boolean {
  const called = words.match(/^(npm|pnpm|yarn|bun|npx|bunx)(?:\.cmd)?\s+(.*)$/);
  if (!called) return new RegExp(`^(${JS_TOOLS})\\b`).test(words) && installed(words.split(/\s/)[0]);
  const [, program] = called;
  let rest = called[2];
  // Where it runs: a folder of the project, or one of its workspaces.
  for (let at; (at = rest.match(new RegExp(String.raw`^(?:-C|--prefix|--dir|--cwd|--filter|-F|-w|--workspace)[\s=]${FOLDER}\s+`))); ) {
    if (!inside(at[1])) return false;
    rest = rest.slice(at[0].length);
  }
  if (program === "npm" && /^(t|tst)(\s|$)/.test(rest)) return true;
  const ran = rest.match(/^(?:run|run-script)\s+(?:(?:--silent|-s|--if-present)\s+)*(\S+)/);
  const script = ran?.[1] ?? (program === "npx" || program === "bunx" ? undefined : rest.match(/^\S+/)?.[0]);
  if (script && SCRIPT.test(script) && !REACHES.test(script) && (ran || program !== "npm" || script === "test")) return true;
  // A program the project installed. One it didn't would be downloaded first, so that asks.
  const tool = rest.replace(/^(exec|dlx|x)\s+/, "").replace(/^(--no-install|--no|--)\s+/, "");
  if (/^(dlx|x)\s/.test(rest)) return false;
  return new RegExp(`^(${JS_TOOLS})(\\s|$)`).test(tool) && installed(tool.split(/\s/)[0]);
}

/** Whether a command only tests, builds or looks at the project. `installed` says whether the project has a
 *  JavaScript program of its own. */
export function onlyTests(command: string, installed: (tool: string) => boolean = () => false): boolean {
  const words = command.trim().replace(/\s+2>(&1|\s*\/dev\/null|\s*nul)\b/gi, "");
  // Anything that writes a file, runs another command inside this one, reads a variable or goes to the background.
  if (!words || /[`$<>\n\r^%]/.test(words) || /(^|[^&])&([^&]|$)/.test(words)) return false;
  const steps = words.split(/&&|\|\||;/).map((s) => s.trim());
  return steps.every((step) => {
    const [first, ...filters] = step.split("|").map((s) => s.trim());
    if (!filters.every((f) => FILTERS.some((allowed) => allowed.test(f)))) return false;
    const run = first.replace(/^((CI|NODE_ENV|FORCE_COLOR|NO_COLOR|RUST_BACKTRACE)=[\w.]*\s+)+/, "");
    const into = run.match(new RegExp(String.raw`^cd\s+${FOLDER}$`));
    if (into) return inside(into[1]);
    return PLAIN.some((allowed) => allowed.test(run)) || javascript(run, installed);
  });
}

/** Claude Code's own form of the commonest of these, for a step it runs: it matches a command by how it starts. */
export const TEST_STARTS = [
  "npm test",
  "npm run test",
  "npm run lint",
  "npm run typecheck",
  "npm run build",
  "pnpm test",
  "pnpm run test",
  "pnpm lint",
  "pnpm typecheck",
  "pnpm build",
  "yarn test",
  "yarn lint",
  "yarn build",
  "bun test",
  "npx vitest",
  "npx jest",
  "npx tsc",
  "npx eslint",
  "cargo test",
  "cargo check",
  "cargo build",
  "cargo clippy",
  "go test",
  "go vet",
  "pytest",
  "python -m pytest",
  "dotnet test",
];

/** A command as it's run: without a last `| head` or `| tail`, which Windows doesn't have and which would report
 *  a failing test as passed. Shoji keeps the end of what a command prints anyway. */
export const withoutTrim = (command: string) =>
  command.replace(/(\s+2>&1)?\s*\|\s*(head|tail)(\s+-n\s*\d+|\s+-\d+)?\s*$/, "").trim() || command;
