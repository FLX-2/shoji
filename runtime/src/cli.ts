import fs from "node:fs";
import { isPermission, type Permission } from "./risk";
import path from "node:path";
import { parseArgs } from "node:util";
import { readAttachments } from "./attachments";
import type { RuntimeEvent } from "./events";
import { hasChanges, isGitRepo } from "./git";
import { Browser, findBrowser } from "./browser";
import { connectMcp, type Mcp, parseMcpServers, transportFor } from "./mcp";
import { applyCatalog, applyFound, labelOf, NAMED, parseCatalog } from "./models";
import { foundModelsIn } from "./found";
import { readEarlier } from "./earlier";
import { writeNotes, type NotesEvent } from "./notes";
import { runThread } from "./pipeline";
import { NO_PREVIEW, previewFor } from "./preview";
import { comparer } from "./compare";
import { canOpenWindow, openTauriWindow } from "./desktop";
import { canServe, desktopApp } from "./pages";
import { defaultChecks, folderChecks } from "./project";
import { connect, unreachable } from "./connect";
import { inbox } from "./inbox";
import type { Steering } from "./steer";
import { answerQuestion } from "./question";
import { describeStacks, parseStack, ROLES, type Stack, STACKS, type StackName } from "./stack";
import { testStack, type TestEvent } from "./testStack";
import { describeBriefing, finished, runTrial, type TrialEvent, type TrialTask } from "./trial";
import { DEFAULT_PRIVATE, Workspace } from "./workspace";

const USAGE = `Usage: shoji-runtime --task "<what to change>" [options]
       shoji-runtime --trial-file <file> [options]
       shoji-runtime --notes [options]
       shoji-runtime --test [options]

A task that starts with a command, such as "/fix-issue 12", runs that command from the
project's .claude/commands or ~/.claude/commands. Skills in .claude/skills and
~/.claude/skills are offered to Scout and Build.

Options:
  --repo <path>       Project folder, a git repository (default: current folder)
  --stack <name>      ${Object.keys(STACKS).join(", ")} (default: balanced)
  --stack-json <json> Each role's model and effort, as {"plan":{"model":…,"effort":…},…};
                      takes the place of --stack
  --cap <dollars>     Hard spending limit for this thread (default: 0.50)
  --check <command>   A command that must pass; repeat for more (default: the project's
                      typecheck, lint and test scripts, and cargo test in a folder of Rust
                      once the thread changes it)
  --changes <notes>   Build the person's requested changes on top of finished work,
                      skipping scout and plan; needs --plan-file
  --plan-file <file>  The plan of the work being changed, built or planned again
  --question <text>   Answer the person's question about the work in the project, changing
                      nothing. The stack's scout answers; with --plan-file it reads the plan too
  --parts             Let the planner split a large plan between several builders at once.
  --quick             A small change: skip scout and plan, build the task as written, then
                      check and review it
  --lead              A lead on the scout's model runs the task, calling the seats it needs;
                      a change it makes is still checked and reviewed before the thread ends
  --plan-only         Stop once the plan is written, for the person to build or change
  --earlier-file <file>
                      With --changes, --replan or --question: the conversation before it and
                      how the checks last came out, as JSON
  --build             Build the plan in --plan-file, which the person approved, skipping
                      scout and plan
  --fresh             With --build, throw away the work in the project first, so the plan
                      is built again from the start
  --review            Run the checks and review the work in the project again, against
                      the plan in --plan-file
  --checks-only       Run the checks on the work in the project and say how they came out,
                      with no model called; needs --plan-file
  --review-notes <notes>
                      With --review, what the person asked the review to look at
  --replan <notes>    Scout and plan again from the plan in --plan-file and the person's
                      notes on it
  --failing-before <command>
                      A check that failed before the thread's first build, for a --changes
                      run to leave alone; repeat for more
  --failing-test-before <name>
                      A failure one of those checks named then, so a new one still counts;
                      repeat for more
  --checked-before    The thread's checks ran before its first build, so the --failing-before
                      list is complete even when there's none
  --allow <command>   A command beyond the checks that may run without asking; repeat
                      for more. Any other command asks first: with --json, the run writes
                      an "ask" event and reads {"allow":true} or {"allow":false} on stdin, with
                      "permission":"auto" beside it to stop asking for the rest of the run
  --permission <ask|auto|full>
                      How much runs without asking. Tests, builds, linters and the
                      checks always do. ask (the default) asks about every other
                      command beyond --allow; auto runs commands unless
                      they reach past the project or can't be undone; full asks nothing
  --attach <file>     A screenshot, PDF or text file for every role to see with the task;
                      repeat for more
  --private <pattern> A file no role may read, change or list, as in .gitignore; repeat
                      for more. Without it, env files and keys are private. An empty
                      pattern keeps nothing private
  --trial-file <file> Replay accepted tasks on the stack instead of running one, each in a
                      scratch copy of the project at the parent of its accepted commit. The
                      file holds {"tasks":[{"task":…,"commit":<accepted>,"was":<dollars>},…]};
                      --cap covers the whole trial
  --notes             Have the stack's scout read the project and write SHOJI.md, the notes
                      Plan reads before every task. Git is told to ignore the file. A project
                      that already has one keeps it
  --test              Send each role's model one short message, on its own effort and with a
                      tool on offer, and say which answered. Needs no project
  --models-json <json>
                      The downloaded model list, as {"version":1,"updated":…,"models":{…}};
                      adds models and updates prices over the built-in list
  --mcp-json <json>   MCP servers whose tools the roles may use, as {"mcpServers":{"name":
                      {"command":…,"args":[…],"env":{…}} or {"url":…}}}. Tools that say they
                      only read run at once; any other asks first, as a command does
  --dev-command <command>
                      The project's dev server, such as "pnpm dev". With a Chrome, Edge,
                      Chromium or Brave on this computer (or one SHOJI_BROWSER names), Build
                      can start it and look at pages in a headless browser
  --dev-url <address> With --dev-command, the project's dev server is already up here, so Build
                      looks at it and leaves it running
  --can-serve         With --json, Build can ask for the dev server to be started for the person,
                      which the app does once the run ends
  --shots-dir <folder>
                      With --dev-command, after a run that changed the pages Build looked at,
                      save each at every width as it was before the thread and as it is now
  --look-review       With --shots-dir, Review sees those pages, or the ones a visual change
                      touches when Build opened none, before and after the change at 360 and
                      1280 px. It says whether it could see the change, scores the look out
                      of 10, and sends a look under 8 back to Build
  --log <file>        Append every event to a JSON lines file
  --json              Print events as JSON lines, for the app
  --allow-dirty       Run even if the project has uncommitted changes
                      With --json, a line {"steer":"…"} on stdin reaches the step that's
                      working at its next turn
  --base-url <url>    Anthropic API address (default: https://api.anthropic.com)

Stacks (model and effort for each role):
${describeStacks()}

Anthropic's API key comes from SHOJI_API_KEY or ANTHROPIC_API_KEY.`;

function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(2);
}

/** Waits for the person's answer about a command: a JSON line from the app, or y or n at a terminal.
 *  An answer that never comes, because the input closed, is no. */
async function askPerson(command: string, json: boolean | undefined): Promise<{ allow: boolean; permission?: Permission }> {
  if (!json) process.stderr.write(`Allow \`${command}\` to run? [y/N] `);
  const value = await inbox().next("answer");
  if (value === null) return { allow: false };
  if (!json) return { allow: /^\s*y(es)?\s*$/i.test(value) };
  try {
    const { allow, permission } = JSON.parse(value) as { allow?: unknown; permission?: unknown };
    return { allow: allow === true, ...(isPermission(permission) && { permission }) };
  } catch {
    return { allow: false };
  }
}

/** Asks the app for a fresh ChatGPT token, and waits for it. Null when the app says the person signed out. */
async function renewFromApp(): Promise<{ token: string; expires: number } | null> {
  process.stdout.write(`${JSON.stringify({ type: "token-request", provider: "chatgpt" })}\n`);
  const line = await inbox().next("token");
  if (line === null) return null;
  const value = JSON.parse(line) as { token?: string; expires?: number };
  return typeof value.token === "string" ? { token: value.token, expires: value.expires ?? 0 } : null;
}

/** The attached files, read now so one Shoji can't send stops the run before it spends. */
function attached(files: string[]) {
  try {
    return readAttachments(files);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
}

function describe(event: RuntimeEvent): string | null {
  switch (event.type) {
    case "step":
      return event.status === "running" ? `${event.step} · ${labelOf(event.model)}` : null;
    case "parts":
      return `  ${event.parts.length} builders at once: ${event.parts.map((p) => `${p.name} (${labelOf(p.model)})`).join(", ")}`;
    case "part":
      return `  ${event.step} ${event.broke ? "couldn't finish" : "done"}`;
    case "tool":
      return `  ${event.tool} ${event.target}`;
    case "used":
      return `  in the app: ${event.did}`;
    case "call":
      return `  $${event.call.cost.toFixed(4)}  ${event.call.inputTokens} in, ${event.call.outputTokens} out, ${event.call.cacheReadTokens} cached`;
    case "checks":
      return event.results
        .map(
          (c) =>
            `  ${c.ok ? "passed" : c.unsure ? "failed, and failed before too, but it doesn't name what fails" : c.failedBefore ? "failed, as it did before" : c.newFailures ? `failed, newly: ${c.newFailures.join(", ")}` : "failed"}: ${c.command}`,
        )
        .join("\n");
    case "preview":
      return "  the dev server opens for the person when this ends";
    case "baseline":
      return event.failingBefore.length ? `  failing before any change: ${event.failingBefore.join(", ")}` : null;
    case "escalate":
      return `  moving up to ${labelOf(event.to)}: ${event.reason}`;
    case "ask":
      return null; // The question itself is asked on stderr.
    case "answer":
      return `  ${event.allowed ? (event.by ? `allowed by ${event.by}` : "allowed") : "not allowed"}: ${event.command}`;
    case "steered":
      return `  heard: ${event.said}`;
    case "command":
      return event.status === "running" ? `  $ ${event.command}${event.before ? " (before any change)" : ""}` : null;
    case "output":
      return null; // The checks' own line says how each came out.
    case "doing":
      return null; // The terminal shows each call as it ends.
    case "mcp":
      return "error" in event
        ? `  couldn't reach the ${event.server} MCP server: ${event.error}`
        : `  ${event.server} MCP server: ${event.tools} tools`;
    case "compare":
      return event.status === "running"
        ? "compare · before and after"
        : `  ${event.pages.length} ${event.pages.length === 1 ? "page" : "pages"} compared${event.problem ? `. ${event.problem}` : ""}`;
    case "result": {
      const r = event.result;
      const roles = Object.entries(r.costByRole)
        .map(([role, cost]) => `${role} $${cost.toFixed(4)}`)
        .join(", ");
      return `\n${r.status}${r.reason ? `: ${r.reason}` : ""}\ncost $${r.cost.toFixed(4)} (${roles})\n\n${r.review}`;
    }
  }
}

function describeTrial(event: TrialEvent): string | null {
  switch (event.type) {
    case "task":
      return `\nTask ${event.index + 1} of ${event.total}: ${event.task.split("\n")[0]}`;
    case "runtime":
      return event.event.type === "result" ? null : describe(event.event);
    case "outcome":
      return `${event.outcome.status}, $${event.outcome.cost.toFixed(4)} (was $${event.outcome.was.toFixed(4)})`;
    case "briefing":
      return `\n${describeBriefing(event.briefing)}`;
  }
}

function describeNotes(event: NotesEvent): string | null {
  if (event.type !== "notes") return describe(event);
  const r = event.result;
  if (r.status === "kept") return "The project already has a SHOJI.md, so it was kept.";
  return r.status === "ready" ? `\nWrote SHOJI.md for $${r.cost.toFixed(4)}.` : `\n${r.status}: ${r.reason}`;
}

function describeTest(event: TestEvent): string | null {
  if (event.type === "tested") {
    const { failed, cost } = event.result;
    return failed.length
      ? `\n${failed.length} of ${ROLES.length} roles can't run as they are. Cost $${cost.toFixed(4)}.`
      : `\nEvery role's model answered. Cost $${cost.toFixed(4)}.`;
  }
  if (event.type !== "seat" || event.status === "asking") return null;
  const seat = `${event.role} · ${labelOf(event.model)}`;
  return event.status === "answered" ? `${seat}: answered in ${event.seconds} s` : `${seat}: ${event.problem}`;
}

function readTrialTasks(file: string): TrialTask[] {
  let tasks: unknown;
  try {
    tasks = JSON.parse(fs.readFileSync(file, "utf8")).tasks;
  } catch (e) {
    fail(`Couldn't read the trial file: ${e instanceof Error ? e.message : String(e)}`);
  }
  const valid = (t: Partial<TrialTask>) =>
    typeof t?.task === "string" && typeof t.commit === "string" && typeof t.was === "number";
  if (!Array.isArray(tasks) || tasks.length === 0 || !tasks.every(valid)) {
    fail('The trial file needs {"tasks":[{"task":…,"commit":<accepted>,"was":<dollars>},…]}.');
  }
  return tasks;
}

async function main() {
  const { values } = parseArgs({
    options: {
      task: { type: "string" },
      repo: { type: "string", default: process.cwd() },
      stack: { type: "string", default: "balanced" },
      "stack-json": { type: "string" },
      "models-json": { type: "string" },
      "mcp-json": { type: "string" },
      "dev-command": { type: "string" },
      "dev-url": { type: "string" },
      "can-serve": { type: "boolean", default: false },
      "shots-dir": { type: "string" },
      "look-review": { type: "boolean", default: false },
      cap: { type: "string", default: "0.50" },
      check: { type: "string", multiple: true },
      changes: { type: "string" },
      "plan-only": { type: "boolean", default: false },
      parts: { type: "boolean", default: false },
      quick: { type: "boolean", default: false },
      lead: { type: "boolean", default: false },
      build: { type: "boolean", default: false },
      fresh: { type: "boolean", default: false },
      review: { type: "boolean", default: false },
      "checks-only": { type: "boolean", default: false },
      "review-notes": { type: "string" },
      replan: { type: "string" },
      question: { type: "string" },
      "plan-file": { type: "string" },
      "earlier-file": { type: "string" },
      "failing-before": { type: "string", multiple: true },
      "failing-test-before": { type: "string", multiple: true },
      "checked-before": { type: "boolean" },
      attach: { type: "string", multiple: true },
      allow: { type: "string", multiple: true },
      permission: { type: "string" },
      private: { type: "string", multiple: true },
      "trial-file": { type: "string" },
      notes: { type: "boolean", default: false },
      test: { type: "boolean", default: false },
      log: { type: "string" },
      json: { type: "boolean", default: false },
      "allow-dirty": { type: "boolean", default: false },
      "base-url": { type: "string" },
      help: { type: "boolean", default: false },
    },
  });
  if (values.help) return void process.stdout.write(`${USAGE}\n`);
  if (!values.task && !values["trial-file"] && !values.notes && !values.test) fail(USAGE);
  // Before the stack, which may name a model only the list knows.
  if (values["models-json"] !== undefined) {
    try {
      applyCatalog(parseCatalog(JSON.parse(values["models-json"])));
    } catch (e) {
      fail(`Couldn't use the model list: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  let servers: ReturnType<typeof parseMcpServers> = [];
  if (values["mcp-json"] !== undefined) {
    try {
      servers = parseMcpServers(JSON.parse(values["mcp-json"]));
    } catch (e) {
      fail(`Couldn't use the MCP servers: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  let stack: Stack;
  if (values["stack-json"] !== undefined) {
    try {
      // A stack's Ollama and ChatGPT models are known by their names alone, wherever the app found them.
      applyFound(NAMED, foundModelsIn(JSON.parse(values["stack-json"])));
      stack = parseStack(values["stack-json"]);
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e));
    }
  } else if (values.stack in STACKS) stack = STACKS[values.stack as StackName];
  else fail(`Unknown stack "${values.stack}". Choose ${Object.keys(STACKS).join(", ")}.`);
  const cap = Number(values.cap);
  if (!(cap > 0)) fail("--cap must be a positive number of dollars.");
  const provider = connect(process.env, {
    anthropicUrl: values["base-url"],
    // In the app, a ChatGPT token about to run out is renewed by asking the app, which keeps the sign-in.
    ...(values.json && { renew: renewFromApp }),
  });
  // Notes use only Scout's model; every other run may use any role's. A test says for each role what's missing.
  const used = values.notes ? [stack.scout.model] : ROLES.map((role) => stack[role].model);
  const missing = values.test ? null : unreachable(provider, used);
  if (missing) fail(missing);

  const continuing = [
    values.changes !== undefined,
    values.build,
    values.review,
    values["checks-only"],
    values.replan !== undefined,
    values.question !== undefined,
  ].filter(Boolean).length;
  if (continuing > 1) fail("Use one of --changes, --build, --review, --checks-only, --replan and --question.");
  if (continuing && values.question === undefined && !values["plan-file"])
    fail("--changes, --build, --review, --checks-only and --replan need --plan-file.");
  if (values.quick && (continuing || values["plan-only"])) fail("--quick starts a thread; use it alone.");
  if (values.lead && (continuing || values["plan-only"] || values.quick)) fail("--lead starts a thread; use it alone.");
  if (values.fresh && !values.build) fail("--fresh goes with --build.");
  const plan = values["plan-file"] ? fs.readFileSync(values["plan-file"], "utf8") : "";
  const earlier = values["earlier-file"] ? readEarlier(fs.readFileSync(values["earlier-file"], "utf8")) : undefined;
  const changes = values.changes !== undefined ? { notes: values.changes, plan } : undefined;
  const replan = values.replan !== undefined ? { notes: values.replan, plan } : undefined;

  const log = values.log ? fs.openSync(values.log, "a") : null;
  const write = (event: object, text: string | null) => {
    const line = JSON.stringify({ at: new Date().toISOString(), ...event });
    if (log !== null) fs.writeSync(log, `${line}\n`);
    if (values.json) process.stdout.write(`${line}\n`);
    else if (text) process.stdout.write(`${text}\n`);
  };

  // A test calls the models and touches no project.
  if (values.test) {
    const result = await testStack({ stack, provider, cap, emit: (event) => write(event, describeTest(event)) });
    process.exitCode = result.status === "ready" ? 0 : 1;
    return;
  }
  const root = path.resolve(values.repo);
  if (!isGitRepo(root)) fail(`${root} isn't a git repository.`);

  const privateFiles = values.private ?? DEFAULT_PRIVATE;
  if (values.permission !== undefined && !isPermission(values.permission)) {
    fail(`--permission must be ask, auto or full, not "${values.permission}".`);
  }
  // The person can change it from an ask while the run works.
  let permission: Permission = values.permission ?? "ask";

  if (values.notes) {
    const result = await writeNotes({
      root,
      privateFiles,
      seat: stack.scout,
      provider,
      cap,
      emit: (event) => write(event, describeNotes(event)),
    });
    process.exitCode = result.status === "ready" || result.status === "kept" ? 0 : 1;
    return;
  }
  if (values["trial-file"]) {
    const tasks = readTrialTasks(values["trial-file"]);
    const briefing = await runTrial({
      root,
      tasks,
      stack,
      provider,
      cap,
      privateFiles,
      checks: values.check ? () => values.check! : undefined,
      emit: (event) => write(event, describeTrial(event)),
    });
    process.exitCode = briefing.outcomes.some((o) => finished(o.status)) ? 0 : 1;
    return;
  }
  if (!values.task) fail(USAGE);
  // Later runs build on the thread's own uncommitted work, so only a fresh thread needs a clean project.
  if (!continuing && hasChanges(root) && !values["allow-dirty"]) {
    fail(
      values.json
        ? "The project has uncommitted changes. Commit or stash them, then start the thread again."
        : "The project has uncommitted changes. Commit or stash them, or pass --allow-dirty.",
    );
  }

  // Connected only for a task or a question, after every check that could stop the run first.
  const emit = (event: RuntimeEvent) => write(event, describe(event));
  // In the app, what the person writes while the run works arrives on stdin.
  const steering: Steering | undefined = values.json ? { take: () => inbox().takeSteers() } : undefined;
  const mcp: Mcp = await connectMcp(servers, emit, (server) => transportFor(server, root));
  // Started only when Build first looks at a page.
  const browser = values["dev-command"] ? findBrowser() : null;
  const preview = browser ? previewFor(root, values["dev-command"]!, () => Browser.launch(browser), values["dev-url"]) : NO_PREVIEW;
  // The pages Build looked at, before and after its work. Each page's before is shot once, for Review and the person.
  const pages =
    values["shots-dir"] && browser
      ? comparer({
          root,
          devCommand: values["dev-command"]!,
          after: preview,
          launch: () => Browser.launch(browser),
          dir: values["shots-dir"],
        })
      : undefined;
  // Review only opens the app by itself when the project has the script the dev command names.
  const opens = canServe(root, values["dev-command"] ?? "");
  try {
    if (values.question !== undefined) {
      const result = await answerQuestion({
        task: values.task,
        plan,
        question: values.question,
        seat: stack.scout,
        stack,
        provider,
        workspace: new Workspace(root, privateFiles),
        cap,
        emit,
        mcp,
        earlier,
        steering,
      });
      process.exitCode = result.status === "answered" ? 0 : 1;
      return;
    }

    const result = await runThread({
      task: values.task,
      stack,
      provider,
      workspace: new Workspace(root, privateFiles),
      checks: values.check ?? defaultChecks(root),
      ...(!values.check && { folderChecks: folderChecks(root) }),
      cap,
      changes,
      planOnly: values["plan-only"],
      ...(values.parts && { parts: true }),
      ...(values.quick && { quick: true }),
      ...(values.lead && { lead: true }),
      steering,
      approved: values.build ? plan : undefined,
      ...(values.fresh && { fresh: true }),
      ...(values.review && {
        reviewAgain: { plan, ...(values["review-notes"] && { notes: values["review-notes"] }) },
      }),
      ...(values["checks-only"] && { checksOnly: { plan } }),
      replan,
      earlier,
      failingBefore: values["failing-before"],
      failingTestsBefore: values["failing-test-before"],
      ...(values["checked-before"] && { checkedBefore: true }),
      ...(values.attach?.length && { attachments: attached(values.attach) }),
      allowed: values.allow,
      permission: () => permission,
      ask: async (command) => {
        const answer = await askPerson(command, values.json);
        if (answer.permission) permission = answer.permission;
        return answer.allow;
      },
      emit,
      mcp,
      preview,
      ...(values["can-serve"] && values.json && { canServe: true }),
      ...(pages && values["look-review"] && { look: (paths) => pages.take(opens ? paths : []), useDir: values["shots-dir"] }),
      ...(canOpenWindow(desktopApp(root)) && { openWindow: openTauriWindow }),
    });
    process.exitCode = ["ready", "planned", "answered"].includes(result.status) ? 0 : 1;
    // The pages Build or Review looked at, before and after the work, for the person to compare. No model is called.
    const changed = (result.status === "ready" || result.status === "needs-work") && result.diff.trim() !== "";
    if (pages && changed && pages.opened().length) {
      emit({ type: "compare", status: "running" });
      emit({ type: "compare", status: "done", ...(await pages.take()) });
    }
  } finally {
    await Promise.all([mcp.close(), preview.close()]);
  }
}

// Shoji counts a run as running until this process exits. Reading stdin for a command's answer, a
// dev server or an MCP server can keep it alive after the result, so exit once the output is out.
main().then(() => process.stdout.write("", () => process.exit()));
