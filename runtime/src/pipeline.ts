import type Anthropic from "@anthropic-ai/sdk";
import { runsUnasked, type Permission } from "./risk";
import { isAgentModel } from "./agents";
import { BUILD_TURNS, MAX_TOKENS, OUT_OF_TURNS, runAgent, whole } from "./agent";
import { type Attachments, withAttachments } from "./attachments";
import fs from "node:fs";
import path from "node:path";
import { type Hear, runCommand } from "./commands";
import { removeCopy, scratchCopy } from "./copy";
import type { CheckResult, Emit, ThreadResult } from "./events";
import type { Comparison } from "./compare";
import { tauriCommand } from "./desktop";
import { diffOf, discardWork, nothingCommitted } from "./git";
import { projectInstructions, projectNotes } from "./instructions";
import { type Earlier, lastChecks, saidBefore } from "./earlier";
import { holdToSeen, lookBlocks, LOOKED_THE_SAME, sentence, type Shown, unseenIn, verdictFirst, withoutSeen } from "./look";
import { BudgetExceeded, Meter, RefusedError } from "./meter";
import * as prompts from "./prompts";
import { type Mcp, NO_MCP } from "./mcp";
import type { Page } from "./page";
import { desktopApp, pagesFor } from "./pages";
import { NO_PREVIEW, OPEN_PREVIEW, type Preview } from "./preview";
import { providerOf } from "./models";
import { canSplit, Claims, lightSeat, needsIn, type Part, partNote, partsOf, PLAN_PARTS, shareSteering } from "./parts";
import { RouteLimitError, type ModelProvider } from "./provider";
import { findSkills } from "./skills";
import { expandCommand } from "./slash";
import { ROLES, type Role, type Seat, type Stack } from "./stack";
import { NO_STEERING, type Steering } from "./steer";
import { COMMAND_TOOLS, READ_TOOLS, WRITE_TOOLS } from "./tools";
import { teller } from "./teller";
import { type AppUse, appUse, MOST_USES, usesIn } from "./use";
import { onlyTests, TEST_STARTS } from "./testing";
import type { Workspace } from "./workspace";

export interface ThreadInput {
  task: string;
  stack: Stack;
  provider: ModelProvider;
  workspace: Workspace;
  /** Commands that must pass for the work to count as done, such as "pnpm test". */
  checks: string[];
  /** Checks that only run once the thread has changed something in their folder, such as a Tauri app's
   *  `cargo test`: a first Rust build takes minutes, which a change to a stylesheet shouldn't wait for. */
  folderChecks?: FolderCheck[];
  /** Hard spending cap for the thread, in dollars. */
  cap: number;
  emit: Emit;
  /**
   * Set when the person asks for changes to finished work. The thread skips scout and plan,
   * and builds the changes on top of the work already in the project.
   */
  changes?: { plan: string; notes: string };
  /** Stop once the plan is written, so the person can build it or ask for a different one. */
  planOnly?: boolean;
  /** A small change: skip scout and plan, and build the task as it's written, then check and review it. */
  quick?: boolean;
  /** Let the planner split a large plan into parts that several builders make at the same time. */
  parts?: boolean;
  /** A lead on the Scout seat's model decides which seats a new task needs and calls them. A change it builds
   *  is always checked and reviewed before the thread ends. */
  lead?: boolean;
  /** What the person writes to the run while it works. */
  steering?: Steering;
  /** A plan the person approved: the thread skips scout and plan and builds it. */
  approved?: string;
  /** The person's notes on an earlier plan, which the planner writes a new one from. */
  replan?: { plan: string; notes: string };
  /** With `approved`: throw the work in the project away first, so the plan is built again from the start. */
  fresh?: boolean;
  /** Only run the checks and review the work already in the project again, against this plan. */
  reviewAgain?: { plan: string; notes?: string };
  /** Only run the checks on the work already in the project and say how they came out. No model is called. */
  checksOnly?: { plan: string };
  /** For changes and a new plan: the conversation before them, and how the checks last came out. */
  earlier?: Earlier;
  /** Checks that failed before the thread's first build. A changes run can't see the project as it
   *  was, so it's told. */
  failingBefore?: string[];
  /** The failures those checks named then. */
  failingTestsBefore?: string[];
  /** The thread's checks already ran before its first build, so `failingBefore` is the whole story, even
   *  when it's empty. Without it, a changes run checks the project itself before it changes anything. */
  checkedBefore?: boolean;
  /** Screenshots and files the person attached to the task. Every role sees them. */
  attachments?: Attachments;
  /** Commands beyond the checks that the person already allowed in this project. */
  allowed?: string[];
  /** Asks the person whether a command, or an MCP tool that changes things, may run. Without it, only checks and
   *  `allowed` commands run. */
  ask?: (command: string) => Promise<boolean>;
  /** How much runs without asking. Ask, the default, asks about every command that isn't a test or a build. A
   *  function when the person can change it while the run works. */
  permission?: Permission | (() => Permission);
  /** The person's MCP servers' tools. Scout and Plan get the ones that only look; Build gets them all. */
  mcp?: Mcp;
  /** The project's dev server in a headless browser, which Build can look at. */
  preview?: Preview;
  /** The app can start the dev server for the person and show it, which Build can ask for. */
  canServe?: boolean;
  /** The pages Build looked at, before the thread's work and as they are now, or `pages` when it looked at none.
   *  With it, Review sees them and scores the look too. Calls no model. */
  look?: (pages: string[]) => Promise<Comparison>;
  /** Review may use the running app, not only see its pages, and keeps a screenshot of each thing it did here. */
  useDir?: string;
  /** Opens a desktop app's own window for Review to use, on a computer where Shoji can. It's asked about first. */
  openWindow?: OpenWindow;
}

type OpenWindow = (options: { root: string; url: string; hear: Hear }) => Promise<Page>;
/** The app as it stood when Review was given it: words and a picture. */
type Stand = Awaited<ReturnType<AppUse["start"]>>;
const words = (stand: Stand) => stand.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n");

export interface FolderCheck {
  /** The folder, relative to the project, with / between names. "." is the whole project. */
  folder: string;
  command: string;
}

const MAX_FILES_CHARS = 60_000;
/** How many times a review on one of the person's agents may ask for things to be done in the app. */
const USE_ROUNDS = 3;

/**
 * Runs one thread: scout, plan, build, check, review. A build whose checks fail gets one
 * more try on the same model, then moves up to the plan model, as the MVP spec describes.
 * With `changes`, it runs again from the build on the person's notes.
 */
export async function runThread(input: ThreadInput): Promise<ThreadResult> {
  const { stack, workspace, checks, emit, approved } = input;
  // A task or a request that starts with one of the project's commands, such as "/fix-issue 12", is that command's text.
  const task = expandCommand(input.task, workspace);
  const changes = input.changes && { ...input.changes, notes: expandCommand(input.changes.notes, workspace) };
  const replan = input.replan && { ...input.replan, notes: expandCommand(input.replan.notes, workspace) };
  const meter = new Meter(input.provider, emit, input.cap, {
    cwd: workspace.root,
    privateFiles: workspace.privateFiles,
  });
  // `report` is what Build last replied, which for a task that asks for a report is the work itself.
  const state = { plan: "", review: "", unseen: undefined as string | undefined, report: "", checks: [] as CheckResult[], escalated: false };
  // The project's AGENTS.md and CLAUDE.md, which Plan, Build and Review all follow.
  const guide = projectInstructions(workspace);
  const mcp = input.mcp ?? NO_MCP;
  const skills = findSkills(workspace);
  const preview = input.preview ?? NO_PREVIEW;
  const steering = input.steering ?? NO_STEERING;
  /** Tells the app a step took in what the person wrote. */
  const steered = (name: string) => (said: string[]) => {
    for (const text of said) emit({ type: "steered", step: name, said: text });
  };
  /** For a step that is one answer: what the person wrote before it started, told to it in its prompt. */
  const toldBefore = (name: string) => {
    const said = steering.take();
    if (!said.length) return "";
    steered(name)(said);
    return `\n\nThe person also said, while the work ran:\n${said.join("\n")}`;
  };

  const step = async (name: string, role: Role, seat: Seat, work: () => Promise<string>) => {
    emit({ type: "step", step: name, role, model: seat.model, status: "running", at: Date.now() });
    const output = await work();
    emit({ type: "step", step: name, role, model: seat.model, status: "done", output });
    return output;
  };
  // What the person answered about each command this thread, so nothing is asked twice.
  const answers = new Map((input.allowed ?? []).map((command) => [command, true]));
  const permissionNow = () => (typeof input.permission === "function" ? input.permission() : (input.permission ?? "ask"));
  const askAbout = (name: string) =>
    input.ask || permissionNow() !== "ask"
      ? async (command: string, tool?: boolean, why?: string) => {
          const permission = permissionNow();
          const known = answers.get(command);
          if (known !== undefined) return known;
          // Allowed by the thread's permission: said as an answer the person didn't have to give.
          if (runsUnasked(permission, command, tool)) {
            emit({ type: "answer", step: name, command, allowed: true, by: permission as "auto" | "full" });
            answers.set(command, true);
            return true;
          }
          if (!input.ask) return false;
          emit({ type: "ask", step: name, command, ...(tool && { tool }), ...(why && { why }) });
          const allowed = await input.ask(command);
          emit({ type: "answer", step: name, command, allowed });
          answers.set(command, allowed);
          return allowed;
        }
      : undefined;
  // Commands that only test or build the project run as the checks do, without asking.
  const installed = (tool: string) =>
    /^[\w-]+$/.test(tool) && fs.existsSync(path.join(workspace.root, "node_modules", ".bin", tool));
  const runsFreely = (command: string) => onlyTests(command, installed);
  /** Runs a command for a step, telling the app as it starts, prints and ends. */
  const runFor = async (name: string, command: string, root = workspace.root, before = false) => {
    const at = Date.now();
    emit({ type: "command", step: name, command, status: "running", at, ...(before && { before }) });
    const tell = teller((text) => emit({ type: "output", step: name, text }));
    const result = await runCommand(root, command, tell.hear);
    tell.end();
    emit({ type: "command", step: name, command, status: "done", ok: result.ok, seconds: (Date.now() - at) / 1000 });
    return result;
  };
  const runAll = async (name: string, commands: string[], root?: string, before?: boolean) => {
    const results: CheckResult[] = [];
    for (const command of commands) results.push(await runFor(name, command, root, before));
    return results;
  };
  // Whether Build asked for the dev server to be shown to the person.
  let serves = false;
  const agent = (name: string, role: Role, seat: Seat, system: string, prompt: string, tools: typeof READ_TOOLS) =>
    step(name, role, seat, () =>
      runAgent({
        meter,
        workspace,
        allowedCommands: [
          ...checks,
          ...(input.allowed ?? []),
          // An agent such as Claude Code decides for itself what to ask about, by how a command starts.
          ...(isAgentModel(seat.model) ? TEST_STARTS : []),
        ],
        ask: askAbout(name),
        runsFreely,
        command: (command) => runFor(name, command),
        role,
        step: name,
        seat,
        system,
        prompt: withAttachments(prompt, input.attachments),
        tools,
        ...(role === "build" && { maxTurns: BUILD_TURNS }),
        mcp: input.mcp,
        skills,
        preview,
        ...(input.canServe && {
          openPreview: () => {
            if (!serves) emit({ type: "preview", step: name });
            serves = true;
          },
        }),
        steering,
        onSteer: steered(name),
        onTool: (tool, input) =>
          emit({
            type: "tool",
            step: name,
            at: Date.now(),
            tool,
            target: mcp.owns(tool)
              ? mcp.label(tool)
              : skills.owns(tool)
                ? input.name
                : preview.owns(tool)
                  ? `${input.path} at ${input.width}px`
                  : (input.path ?? input.pattern ?? input.command ?? ""),
          }),
      }),
    );
  // Checks that already fail before Shoji changes anything aren't this thread's to fix, unless
  // they name a failure that wasn't there before: a test the change broke inside a failing suite.
  const failingBefore = new Set(input.failingBefore ?? []);
  const testsBefore = new Set(input.failingTestsBefore ?? []);
  // Checks known to pass or fail before the work. One that couldn't run then, or that an earlier run of the
  // thread looked at, isn't here, and is looked at again the first time it fails.
  const looked = new Set<string>(failingBefore);
  // The ones this run looked at itself.
  const seen = new Set<string>();
  // Checks whose failures before the work are known by name, which is what lets a new one show.
  const named = new Set<string>();
  const isOld = (c: CheckResult) => !!c.failing?.some((f) => testsBefore.has(f));
  const changedIn = (folder: string) => {
    const files = [...diffOf(workspace.root).matchAll(/^diff --git a\/.+? b\/(.+)$/gm)].map((m) => m[1]);
    return files.some((file) => folder === "." || file.startsWith(`${folder}/`));
  };
  const check = async (name: string) => {
    const commands = [...checks, ...(input.folderChecks ?? []).filter((c) => changedIn(c.folder)).map((c) => c.command)];
    if (commands.length) emit({ type: "doing", step: name, what: "checks", at: Date.now() });
    const results = await runAll(name, commands);
    // One that fails with nothing known of it may have been failing before the work, so look at the project as it
    // was before anything is spent on fixing it.
    // The same goes for one an earlier run saw fail, when nothing it names now is known from then.
    const unknown = results.filter(
      (c) => !c.ok && !c.missing && (!looked.has(c.command) || (!seen.has(c.command) && !!c.failing?.length && !isOld(c))),
    );
    if (unknown.length) await lookBack(name, unknown.map((c) => c.command));
    state.checks = results.map((c) => {
      if (c.ok || !failingBefore.has(c.command)) return c;
      if (!c.failing?.length || !(named.has(c.command) || isOld(c))) return { ...c, failedBefore: true, unsure: true };
      const fresh = c.failing.filter((f) => !testsBefore.has(f));
      return fresh.length ? { ...c, newFailures: fresh } : { ...c, failedBefore: true };
    });
    emit({ type: "checks", step: name, results: state.checks });
    return state.checks.every((c) => c.ok || c.failedBefore);
  };
  /** Runs checks on a scratch copy of the project at its last commit, to learn what failed there already. */
  const lookBack = async (name: string, commands: string[]) => {
    let copy: string | undefined;
    try {
      copy = scratchCopy(workspace.root, "HEAD");
      note(await runAll(name, commands, copy, true));
    } catch {
      // Without a copy to look at, a failure counts as the thread's, as it would have.
    } finally {
      if (copy) removeCopy(copy);
    }
  };
  /** Keeps what checks said about the project before the work. */
  const note = (results: CheckResult[]) => {
    for (const c of results) {
      if (c.missing) continue;
      looked.add(c.command);
      seen.add(c.command);
      if (c.ok) continue;
      failingBefore.add(c.command);
      if (c.failing?.length) named.add(c.command);
      for (const f of c.failing ?? []) testsBefore.add(f);
    }
    // Told as soon as it's known, so a run that's stopped mid-build still passes it on.
    emit({ type: "baseline", failingBefore: [...failingBefore], failingTestsBefore: [...testsBefore] });
  };
  const builderTools = [
    ...READ_TOOLS,
    ...WRITE_TOOLS,
    ...COMMAND_TOOLS,
    ...skills.tools,
    ...preview.tools,
    ...(input.canServe ? [OPEN_PREVIEW] : []),
    ...mcp.tools,
  ];
  // A task goes to several builders only when its plan says it can.
  const splits = !!input.parts && !input.quick && canSplit(stack);
  const lookingTools = [...READ_TOOLS, ...skills.tools, ...mcp.readOnly];

  const asked = changes
    ? `${saidBefore(input.earlier)}\n\nThe work so far is already in the project. The person asked for these changes:\n${changes.notes}`
    : input.reviewAgain?.notes
      ? `\n\nThe work is already in the project. The person asked for this review:\n${input.reviewAgain.notes}`
      : "";
  // With `recheck`, the checks run again inside the review step, as a review on its own does.
  const review = (recheck = false) =>
    step("review", "review", stack.review, async () => {
      if (recheck) await check("review");
      const diff = diffOf(workspace.root, (file) => workspace.isPrivate(file));
      // Once the thread has committed, the diff starts from that commit, and taking committed work out does show.
      const undone = changes && nothingCommitted(workspace.root) ? `\n\n${prompts.WHOLE_DIFF}` : "";
      const prompt = withAttachments(
        reviewPrompt(task + asked + undone + toldBefore("review") + guide, diff, state.checks, state.report),
        input.attachments,
      );
      const ask = async (content: string | Anthropic.ContentBlockParam[]) =>
        whole(
          await meter.send("review", "review", {
            model: stack.review.model,
            effort: stack.review.effort,
            system: prompts.REVIEW,
            messages: [{ role: "user", content }],
            maxTokens: MAX_TOKENS,
          }),
          "review",
        );
      const { blocks, same, problem, page } = await pagesToJudge(diff, providerOf(stack.review.model) !== "codex");
      let unseen = problem;
      let said: string;
      if (blocks.length) {
        const app = desktopApp(workspace.root);
        const { window, why } = input.useDir === undefined || !page ? {} : await openToUse(page, input.useDir, !!app);
        const real = window?.real;
        const byHand = isAgentModel(stack.review.model);
        const seen = [
          ...blocks,
          ...(typeof prompt === "string" ? [{ type: "text" as const, text: prompt }] : prompt),
          {
            type: "text" as const,
            text: `The screenshots above show the running app, before the change and after it.${
              app
                ? ` This is a desktop app built with ${app}, and they show its page in a plain browser, without what the app itself gives it. A page that only waits or fails for that reason isn't the change's fault: ${
                    real ? "judge by the app's own window below." : "say SEEN: no."
                  }`
                : ""
            }${
              window
                ? `\n\n${byHand ? prompts.CAN_ASK_FOR_USE : prompts.CAN_USE}\n\n${real ? "The app's own window, just started from the work as it is now, as if for the first time" : `${page} as it is now`}. ${words(window.now)}`
                : ""
            }`,
          },
          // The page in a browser was shown above. The app's own window wasn't.
          ...(real ? window.now.filter((b) => b.type === "image") : []),
        ] as Anthropic.ContentBlockParam[];
        try {
          said = !window ? await ask(seen) : byHand ? await askToUse(seen, window.app, ask) : verdictFirst(await reviewByUse(seen, window.app));
          // One that used the app and found it wrong has seen enough to say so.
          const foundWrong = !!window?.app.tried().length && !approves(said);
          if (foundWrong) said = withoutSeen(said);
          else unseen = unseenIn(said) ?? (same && !window?.app.tried().length ? LOOKED_THE_SAME : undefined);
          if (unseen && app && !real) unseen = why ?? "This is a desktop app, and Shoji can only open its page in a browser here.";
        } catch (error) {
          if (!cantSee(error)) throw error;
          unseen = "The model on the Review step couldn't read the pictures.";
          said = await ask(prompt);
        } finally {
          await window?.app.close().catch(() => {});
        }
      } else said = await ask(prompt);
      state.unseen = unseen;
      return holdToSeen(said, unseen);
    });
  /** The app's window for Review to use, and how it stands: a desktop app's own where Shoji can open one and may,
   *  or the page in a browser. Nothing when neither opens: the review goes on with the screenshots it has. */
  const openToUse = async (page: string, dir: string, desktop: boolean): Promise<{ window?: { app: AppUse; now: Stand; real: boolean }; why?: string }> => {
    const use = async (open: () => Promise<Page>, real: boolean) => {
      const app = appUse({
        open,
        paths: !real,
        dir,
        onUse: ({ did, shot }) => emit({ type: "used", step: "review", did, ...(shot && { shot }), at: Date.now() }),
      });
      try {
        return { app, now: await app.start(), real };
      } catch (error) {
        await app.close().catch(() => {});
        throw error;
      }
    };
    let why: string | undefined;
    if (desktop && input.openWindow) {
      const command = tauriCommand(workspace.root);
      const allowed = await askAbout("review")?.(command, false, "To open the app's own window and try the change in it.");
      if (allowed)
        try {
          return { window: await use(() => openWindow(command, input.openWindow!), true) };
        } catch (error) {
          why = sentence(`Shoji couldn't use the app's own window: ${error instanceof Error ? error.message : String(error)}`);
        }
      else why = "This is a desktop app, and Shoji wasn't allowed to open its window.";
    }
    try {
      return { window: await use(() => preview.open(page, 1280), false), why };
    } catch {
      return { why };
    }
  };
  /** Builds the desktop app and opens its window, shown to the person as the command it is. */
  const openWindow = async (command: string, open: OpenWindow) => {
    const at = Date.now();
    emit({ type: "command", step: "review", command, status: "running", at });
    const tell = teller((text) => emit({ type: "output", step: "review", text }));
    let ok = false;
    try {
      const page = await open({ root: workspace.root, url: await preview.address(), hear: tell.hear });
      ok = true;
      return page;
    } finally {
      tell.end();
      emit({ type: "command", step: "review", command, status: "done", ok, seconds: (Date.now() - at) / 1000 });
    }
  };
  /** A review that uses the app with a tool, one thing at a time, until it answers. */
  const reviewByUse = (prompt: Anthropic.ContentBlockParam[], app: AppUse) =>
    runAgent({
      meter,
      workspace,
      allowedCommands: [],
      role: "review",
      step: "review",
      seat: stack.review,
      system: prompts.REVIEW,
      prompt,
      tools: app.tools,
      app,
      maxTurns: MOST_USES + 2,
    });
  /** The same on one of the person's agents, which answers whole: it writes what it wants done, and is asked again
   *  with what came of it. */
  const askToUse = async (
    prompt: Anthropic.ContentBlockParam[],
    app: AppUse,
    ask: (content: Anthropic.ContentBlockParam[]) => Promise<string>,
  ) => {
    let content = prompt;
    let said = await ask(content);
    // It judged the code without looking, though it said it hadn't seen the change and could have.
    if (!usesIn(said).length && approves(said) && unseenIn(said)) {
      content = [...content, { type: "text", text: prompts.TRY_FIRST }];
      said = await ask(content);
    }
    for (let round = 1; round <= USE_ROUNDS; round++) {
      const lines = usesIn(said).slice(0, 5);
      if (!lines.length || /^\s*VERDICT:/i.test(said)) break;
      const seen = await app.script(lines);
      content = [
        ...content,
        { type: "text", text: `You asked for:\n${lines.map((l) => `USE: ${l}`).join("\n")}\n\nWhat came of it, in order:` },
        ...(seen as Anthropic.ContentBlockParam[]),
        ...(round === USE_ROUNDS ? [{ type: "text" as const, text: prompts.LAST_USE }] : []),
      ];
      said = await ask(content);
    }
    return said;
  };
  /** The pages before and after, when the work changed something: the ones Build looked at, or the ones the change
   *  touches. With `problem`, they should have been shown and couldn't be. */
  const pagesToJudge = async (diff: string, sees: boolean): Promise<Shown & { problem?: string; page?: string }> => {
    const none = { blocks: [], same: false };
    if (!input.look || !diff.trim()) return none;
    const pages = pagesFor(workspace.root, diff);
    if (!pages.length && !preview.looked().length) return none;
    if (!sees) return { ...none, problem: "Shoji can't show pictures to a Review step that runs in Codex yet." };
    emit({ type: "doing", step: "review", what: "opening", at: Date.now() });
    try {
      const compared = await input.look(pages);
      const shown = lookBlocks(compared);
      return shown.blocks.length || !compared.problem ? { ...shown, page: compared.pages[0]?.path } : { ...none, problem: sentence(compared.problem) };
    } catch (error) {
      // The review can judge the diff without them, and says it did.
      return { ...none, problem: sentence(`Couldn't open the app: ${error instanceof Error ? error.message : String(error)}`) };
    }
  };

  /** What fails before Shoji changes anything, which isn't the thread's to fix. */
  const lookBefore = async (name: string) => note(await runAll(name, checks, undefined, true));
  const checksNote = () =>
    checks.length
      ? `\n\nCheck commands you can run: ${checks.join(", ")}${
          failingBefore.size
            ? `\n\nThese checks already failed before any change, so leave their failures alone unless the task is about them: ${[...failingBefore].join(", ")}`
            : ""
        }`
      : "";

  try {
    // A lead calls the seats as tools, which only a model Shoji calls itself can do: on an agent seat the task
    // takes every step instead.
    if (input.lead && !isAgentModel(stack.scout.model) && !input.reviewAgain && !changes && !approved && !replan && !input.quick && !input.planOnly)
      return await led();
    if (input.checksOnly) {
      state.plan = input.checksOnly.plan;
      await check("checks");
      return finish("answered", saidOf(state.checks));
    }
    if (input.reviewAgain) {
      state.plan = input.reviewAgain.plan;
      state.review = await review(true);
      const passing = state.checks.every((c) => c.ok || c.failedBefore);
      return finish(passing && approves(state.review) ? "ready" : "needs-work");
    }
    if (approved && input.fresh) discardWork(workspace.root);
    const planned = changes ? changes.plan : input.quick ? QUICK_PLAN : (approved ?? (await planFor()));
    // Scout read the message and it only asks something, so its brief is the answer and there's nothing to plan.
    if (planned === null) {
      state.plan = replan?.plan ?? "";
      return finish("answered");
    }
    state.plan = planned;
    if (input.planOnly) return finish("planned");
    // A changes run is told what failed before the thread's first build. When nothing was recorded, as
    // when the first run stopped before it built anything, the project is still as it was, so look now.
    const firstStep = changes ? "changes" : "build";
    if (!changes || !(input.checkedBefore || failingBefore.size)) await lookBefore(firstStep);
    const commandsNote = checksNote();
    const serverNote = input.canServe && isAgentModel(stack.build.model) ? `\n\n${prompts.NO_SERVER}` : "";
    const { plan, parts } = partsOf(state.plan);
    const buildPrompt = `Task: ${task}${guide}${skills.note}\n\nPlan:\n${plan}${commandsNote}${changes ? lastChecks(input.earlier) : ""}${asked}${serverNote}`;
    const buildStep = firstStep;
    // What a message asks can turn out to be a question, which Build answers and Shoji leaves at that.
    const mayAnswer = !!changes || !!input.quick;
    const before = mayAnswer ? diffOf(workspace.root) : "";
    state.report =
      splits && !changes && parts.length
        ? await buildInParts(parts, `Task: ${task}${guide}${skills.note}\n\nPlan:\n${plan}`, buildPrompt)
        : await agent(
            buildStep,
            "build",
            stack.build,
            prompts.BUILD,
            mayAnswer ? `${buildPrompt}\n\n${changes ? prompts.ONLY_ASKED_SINCE : prompts.ONLY_ASKED}` : buildPrompt,
            builderTools,
          );
    // Neither did one that only asked to see the app, which leaves nothing to check.
    if (mayAnswer && (serves || prompts.answerIn(state.report) !== undefined) && diffOf(workspace.root) === before)
      return finish("answered");

    // Even when a review asks, an old failure stays out of a fix round, or the round spends itself there.
    const leaveOld = failingBefore.size
      ? `\n\nLeave the failures ${[...failingBefore].join(" and ")} already had before any change, even if the notes above mention them, unless the task itself is about them.`
      : "";
    const fix = async (name: string, seat: Seat, notes: string) => {
      const reply = await agent(
        name,
        "build",
        seat,
        prompts.BUILD,
        `${buildPrompt}\n\nA first attempt is already in the project. Fix what's wrong:\n${notes}${leaveOld}`,
        builderTools,
      );
      if (reply !== OUT_OF_TURNS) state.report = reply;
      return reply;
    };
    const failures = () =>
      state.checks
        .filter((c) => !c.ok && !c.failedBefore)
        .map((c) =>
          c.newFailures
            ? `${c.command} already failed before any change, but these failures are new:\n${c.newFailures.join("\n")}\n\n${c.output}`
            : `${c.command} failed:\n${c.output}`,
        )
        .join("\n\n");

    let fixRounds = 0;
    let seat = stack.build;
    let passing = await check(buildStep);
    // A check whose program isn't on this computer fails whatever the code says, so fixing can't help.
    const stuck = () => state.checks.some((c) => c.missing);
    if (!passing && !stuck()) {
      await fix("fix-1", seat, failures());
      fixRounds++;
      passing = await check("fix-1");
    }
    if (!passing && !stuck() && stack.plan.model !== seat.model) {
      emit({ type: "escalate", step: "fix-2", from: seat.model, to: stack.plan.model, reason: "Checks failed twice." });
      seat = stack.plan;
      state.escalated = true;
      await fix("fix-2", seat, failures());
      fixRounds++;
      passing = await check("fix-2");
    }

    state.review = await review();
    if (!approves(state.review) && fixRounds < 2) {
      const fixed = await fix(`fix-${fixRounds + 1}`, seat, state.review);
      passing = await check(`fix-${fixRounds + 1}`);
      // Half-done work would only draw the same notes again, so stop and say where it got to.
      if (fixed === OUT_OF_TURNS)
        return finish(
          "needs-work",
          "The fix ran out of turns before it finished, so Shoji stopped instead of reviewing half-done work. The review's notes above say what it was working on, and Fix it picks it up from there.",
        );
      state.review = await review();
    }

    // Read from the last checks: a fix round can have installed what was missing.
    const missing = state.checks.filter((c) => c.missing);
    if (missing.length)
      return finish(
        "needs-work",
        `${missing.map(whyMissing).join(" ")} Shoji didn't try to fix that, and the review judged the change without ${missing.length === 1 ? "it" : "them"}.`,
      );
    const status = passing && approves(state.review) ? "ready" : "needs-work";
    // A report changes nothing in the project, so there's nothing to accept: say what was approved instead.
    if (status === "ready" && !diffOf(workspace.root).trim())
      return finish(status, "The review approved the report above. Nothing in the project changed, so there's nothing to commit.");
    const old = state.checks.filter((c) => c.failedBefore);
    if (old.length) {
      const was = old.length === 1 ? "was already failing" : "were already failing";
      const unsure = old.filter((c) => c.unsure);
      const cantTell = unsure.length
        ? `${namesOf(unsure)} ${unsure.length === 1 ? "doesn't" : "don't"} name what fails, so Shoji can't tell whether this change broke anything more there. `
        : "";
      return finish(
        status,
        `${namesOf(old)} ${was} before Shoji changed anything, so it left ${old.length === 1 ? "that failure" : "those failures"} alone. ${cantTell}${
          status === "ready"
            ? old.length < state.checks.length
              ? "Everything else passes and the review approved the change."
              : "The review approved the change."
            : "The review's notes above say what's left."
        }`,
      );
    }
    return finish(status);
  } catch (error) {
    // A free tier or a plan out of room for now stops the thread as its own limit does, so it can carry on with
    // another provider, or later.
    if (error instanceof RouteLimitError)
      return finish("stopped", error.message, {
        provider: error.provider,
        ...(error.resetsAt !== undefined && { resetsAt: error.resetsAt }),
      });
    if (error instanceof BudgetExceeded) return finish("stopped", error.message);
    if (error instanceof RefusedError) return finish("failed", error.message);
    return finish("failed", error instanceof Error ? error.message : String(error));
  }

  /**
   * A lead on the Scout seat's model runs the task, calling the seats as tools. Whatever it decides, a change it
   * leaves unreviewed is checked and reviewed before the thread ends, so the lead can't skip the gates.
   */
  async function led(): Promise<ThreadResult> {
    await lookBefore("build");
    const seen = { built: false, reviewed: false, builds: 0 };
    let instructions = "";
    let answer = "";
    // Named as the fixed route names its steps, so the conversation reads the same: a second build is a fix.
    let building = "build";
    const seatTools: Anthropic.Tool[] = [
      {
        name: "scout",
        description: `Ask the scout (${stack.scout.model}) to find the code something touches, or to answer a question about the project. It reads and changes nothing, and replies with a short brief.`,
        input_schema: { type: "object", properties: { question: { type: "string" } }, required: ["question"] },
      },
      {
        name: "plan",
        description: `Ask the planner (${stack.plan.model}) for a concrete plan for the builder. Give it what the scout found.`,
        input_schema: { type: "object", properties: { brief: { type: "string" } }, required: ["brief"] },
      },
      {
        name: "build",
        description: `Ask the builder (${stack.build.model}) to change the code: the plan, or exact instructions, or the fixes to make. It replies with a summary of the change.`,
        input_schema: { type: "object", properties: { instructions: { type: "string" } }, required: ["instructions"] },
      },
      {
        name: "check",
        description: "Run the project's checks on the work as it stands. Costs nothing.",
        input_schema: { type: "object", properties: {} },
      },
      {
        name: "review",
        description: `Ask the reviewer (${stack.review.model}) to judge the change against the task and the latest checks. It replies VERDICT: APPROVE, or VERDICT: FIX with what to fix.`,
        input_schema: { type: "object", properties: {} },
      },
    ];
    const checkSummary = () =>
      state.checks.length
        ? state.checks
            .map((c) => `${c.command}: ${c.ok ? "passed" : c.failedBefore ? "failed, as it did before any change" : "FAILED"}`)
            .join("\n")
        : "There are no checks in this project.";
    const seats: Mcp = {
      tools: seatTools,
      readOnly: seatTools,
      owns: (tool) => seatTools.some((t) => t.name === tool),
      isReadOnly: () => true,
      label: (tool) => tool,
      close: async () => {},
      call: async (tool, given) => {
        const asked = String(given.question ?? given.brief ?? given.instructions ?? "");
        switch (tool) {
          case "scout":
            return agent("scout", "scout", stack.scout, prompts.SCOUT, `Task: ${task}${skills.note}\n\nThe lead asks: ${asked}`, lookingTools);
          case "plan":
            state.plan = await step("plan", "plan", stack.plan, async () =>
              whole(
                await meter.send("plan", "plan", {
                  model: stack.plan.model,
                  effort: stack.plan.effort,
                  system: prompts.PLAN,
                  messages: [
                    {
                      role: "user",
                      content: withAttachments(
                        `Task: ${task}${projectNotes(workspace)}${guide}${toldBefore("plan")}\n\nThe lead's brief:\n${asked}\n\nRelevant files:\n${filesFrom(workspace, asked, mentionedFiles(task))}`,
                        input.attachments,
                      ),
                    },
                  ],
                  maxTokens: MAX_TOKENS,
                }),
                "plan",
              ),
            );
            return state.plan;
          case "build": {
            instructions = asked;
            seen.built = true;
            seen.reviewed = false;
            building = seen.builds++ ? `fix-${seen.builds - 1}` : "build";
            const plan = state.plan && !asked.includes(state.plan) ? `\n\nPlan:\n${state.plan}` : "";
            const reply = await agent(
              building,
              "build",
              stack.build,
              prompts.BUILD,
              `Task: ${task}${guide}${skills.note}${plan}\n\nThe lead's instructions:\n${asked}${checksNote()}`,
              builderTools,
            );
            if (reply !== OUT_OF_TURNS) state.report = reply;
            return reply;
          }
          case "check":
            await check(building);
            return checkSummary();
          case "review":
            state.review = await review(true);
            seen.reviewed = true;
            return `${state.review}\n\nChecks:\n${checkSummary()}`;
        }
        return `Error: there is no seat called ${tool}.`;
      },
    };
    await step("lead", "scout", stack.scout, async () => {
      await runAgent({
        meter,
        workspace,
        allowedCommands: [],
        role: "scout",
        step: "lead",
        seat: stack.scout,
        system: prompts.LEAD,
        prompt: withAttachments(`The person asks:\n${task}${guide}`, input.attachments),
        tools: seatTools,
        mcp: seats,
        maxTurns: 20,
      }).then((said) => (answer = said));
      // The steps under the lead show what it did; its own reply is the answer when nothing was built.
      return "";
    });
    // Nothing was built: the lead's reply is the answer, shown as one.
    if (!seen.built) {
      state.report = await step("answer", "scout", stack.scout, async () => answer);
      return finish("answered");
    }
    // The gates the lead can't skip: work it left unreviewed is checked and reviewed now.
    if (!seen.reviewed) state.review = await review(true);
    // A thread carries on from its plan, so work built from instructions alone keeps them as its plan.
    if (!state.plan) state.plan = instructions;
    const passing = state.checks.every((c) => c.ok || c.failedBefore);
    return finish(passing && approves(state.review) ? "ready" : "needs-work");
  }

  /**
   * Builds a plan's parts at the same time, each by its own builder on its own files, all in the thread's copy of the
   * project. They run no commands: a check would judge a neighbour's half-written file. What one part still needs from
   * another, or left unfinished, goes to one more builder that sees them all.
   */
  async function buildInParts(parts: Part[], prompt: string, whole: string): Promise<string> {
    const claims = new Claims(parts);
    const light = lightSeat(stack);
    const crew = parts.map((part, i) => ({ part, name: `part-${i + 1}`, seat: part.light ? light : stack.build }));
    const loose: string[] = [];
    const report = await step("build", "build", stack.build, async () => {
      emit({ type: "parts", step: "build", parts: crew.map(({ part, name, seat }) => ({ step: name, name: part.name, files: part.files, model: seat.model })) });
      const heard = shareSteering(steering, crew.length, steered("build"));
      const ended = await Promise.allSettled(
        crew.map(async ({ part, name, seat }, i) => {
          try {
            const said = await runAgent({
              meter,
              workspace,
              allowedCommands: [],
              role: "build",
              step: name,
              seat,
              system: prompts.BUILD,
              prompt: withAttachments(`${prompt}\n\n${partNote(parts, i)}`, input.attachments),
              tools: [...READ_TOOLS, ...WRITE_TOOLS, ...skills.tools, ...mcp.readOnly],
              maxTurns: BUILD_TURNS,
              mcp: input.mcp,
              skills,
              notYours: (file) => claims.other(i, file),
              steering: heard[i],
              onTool: (tool, given) =>
                emit({
                  type: "tool",
                  step: name,
                  at: Date.now(),
                  tool,
                  target: mcp.owns(tool) ? mcp.label(tool) : skills.owns(tool) ? given.name : (given.path ?? given.pattern ?? ""),
                }),
            });
            const unfinished = said === OUT_OF_TURNS;
            const needs = needsIn(said);
            if (unfinished) loose.push(`${part.name}: its builder ran out of turns, so finish it.`);
            if (needs) loose.push(`${part.name} needs: ${needs}`);
            const output = said.replace(/^[ \t*]*NEEDS:[\s\S]*$/im, "").trim();
            emit({ type: "part", step: name, status: "done", output, ...(unfinished && { broke: true as const }) });
            return unfinished ? "" : `**${part.name}.** ${output}`;
          } catch (error) {
            emit({ type: "part", step: name, status: "done", output: error instanceof Error ? error.message : String(error), broke: true });
            throw error;
          }
        }),
      );
      // The others finish what they had begun, so what was paid for is kept, and then the thread ends as it would have.
      const failed = ended.find((e) => e.status === "rejected");
      if (failed) throw failed.reason;
      return ended.flatMap((e) => (e.status === "fulfilled" && e.value ? [e.value] : [])).join("\n\n");
    });
    if (!loose.length) return report;
    const joined = await agent(
      "join",
      "build",
      stack.build,
      prompts.BUILD,
      `${whole}\n\nSeveral builders made this plan's parts at the same time, and their work is in the project. These ends are still loose, so tie them up and change nothing else:\n${loose.join("\n")}`,
      builderTools,
    );
    return joined === OUT_OF_TURNS ? report : `${report}\n\n${joined}`;
  }

  /** The plan, or null when Scout found the message only asks something and answered it. */
  async function planFor(): Promise<string | null> {
    const asked = replan ? `\n\nThe person also asked: ${replan.notes}` : "";
    const brief = await agent(
      "scout",
      "scout",
      stack.scout,
      prompts.SCOUT,
      `Task: ${task}${asked}${skills.note}`,
      lookingTools,
    );
    if (prompts.answerIn(brief) !== undefined) return null;
    return step("plan", "plan", stack.plan, async () =>
      whole(
        await meter.send("plan", "plan", {
          model: stack.plan.model,
          effort: stack.plan.effort,
          system: splits ? `${prompts.PLAN}\n\n${PLAN_PARTS}` : prompts.PLAN,
          messages: [
            {
              role: "user",
              content: withAttachments(
                `Task: ${task}${projectNotes(workspace)}${guide}${replanNotes()}${toldBefore("plan")}\n\nScout's brief:\n${brief}\n\nRelevant files:\n${filesFrom(workspace, brief, mentionedFiles(`${task}${replan ? ` ${replan.notes}` : ""}`))}`,
                input.attachments,
              ),
            },
          ],
          maxTokens: MAX_TOKENS,
        }),
        "plan",
      ),
    );
  }

  /** An earlier plan and what the person asked to change in it. */
  function replanNotes(): string {
    return replan
      ? `${saidBefore(input.earlier)}\n\nAn earlier plan for this task:\n${replan.plan}\n\nThe person read it and asked for these changes to the plan:\n${replan.notes}`
      : "";
  }

  function finish(status: ThreadResult["status"], reason?: string, limit?: ThreadResult["limit"]): ThreadResult {
    const costByRole = Object.fromEntries(
      ROLES.map((role) => [role, meter.calls.filter((c) => c.role === role).reduce((sum, c) => sum + c.cost, 0)]),
    ) as Record<Role, number>;
    const result: ThreadResult = {
      status,
      reason,
      ...(limit && { limit }),
      plan: state.plan,
      diff: diffOf(workspace.root),
      review: state.review,
      ...(state.unseen && { unseen: state.unseen }),
      checks: state.checks,
      ...(failingBefore.size && { failingBefore: [...failingBefore] }),
      ...(testsBefore.size && { failingTestsBefore: [...testsBefore] }),
      escalated: state.escalated,
      cost: meter.spent,
      costByRole,
    };
    // Written after the last step read: the app sends it on as the person's next message.
    const unheard = steering.take();
    if (unheard.length) result.unheard = unheard;
    emit({ type: "result", result });
    return result;
  }
}

const namesOf = (checks: CheckResult[]) => checks.map((c) => c.command).join(" and ");

/** How the checks came out, for a run that only ran them. */
function saidOf(checks: CheckResult[]): string {
  if (!checks.length) return "This project has no tests or checks Shoji can find, so there was nothing to run.";
  const missing = checks.filter((c) => c.missing);
  if (missing.length) return missing.map(whyMissing).join(" ");
  const old = checks.filter((c) => c.failedBefore);
  const same = old.filter((c) => !c.unsure);
  const unsure = old.filter((c) => c.unsure);
  const failed = checks.filter((c) => !c.ok && !c.failedBefore);
  return [
    failed.length
      ? `${namesOf(failed)} ${failed.length === 1 ? "fails" : "fail"}${failed.some((c) => c.newFailures) ? ", with failures that weren't there before the work" : ""}.`
      : old.length < checks.length
        ? `${old.length ? "Everything else passes" : `${namesOf(checks)} ${checks.length === 1 ? "passes" : "pass"}`}.`
        : "",
    unsure.length
      ? `${namesOf(unsure)} ${unsure.length === 1 ? "fails" : "fail"}. It failed before any of this thread's work too, but it doesn't name what fails, so Shoji can't tell whether anything more broke there.`
      : "",
    same.length ? `${namesOf(same)} ${same.length === 1 ? "fails" : "fail"}, and failed the same way before any of this thread's work.` : "",
  ]
    .filter(Boolean)
    .reverse()
    .join(" ");
}

/** Why a check couldn't run, naming the program that couldn't start, which is often not the command's own. */
function whyMissing({ command, program }: CheckResult): string {
  const own = !program || command.trim().split(/\s+/)[0] === program;
  return own
    ? `Shoji couldn't run ${command}: ${program ?? "its program"} isn't on this computer.`
    : `${command} couldn't start ${program}: the project's packages may not be installed.`;
}

/** Whether a call failed because its model takes no pictures, as many local and free ones don't. */
const cantSee = (error: unknown) =>
  error instanceof Error &&
  !(error instanceof BudgetExceeded || error instanceof RefusedError || error instanceof RouteLimitError) &&
  /\b(images?|image_url|vision|multi-?modal)\b/i.test(error.message);

/** The plan a quick change builds from, since it skips Scout and Plan. */
export const QUICK_PLAN =
  "No plan was written: the person asked for a quick change. Do what the task says, keeping the change as small as it can be. Read what you need first.";

export function approves(review: string): boolean {
  return /^\s*VERDICT:\s*APPROVE/i.test(review);
}

/** Files the person named with @ in the task, such as @src/app.ts, that are in the project. */
export function mentionedFiles(text: string): string[] {
  const named = [...text.matchAll(/(?:^|[\s(])@([^\s@]+)/g)].map((m) => m[1].replace(/[.,;:!?)\]'"`]+$/, ""));
  return [...new Set(named)].filter(Boolean);
}

/** The files the person mentioned and the ones the scout named on its FILES: line, read in full for the planner. */
function filesFrom(workspace: Workspace, brief: string, mentioned: string[]): string {
  const line = brief.match(/FILES:\s*(.+)/)?.[1] ?? "";
  const named = line
    .split(",")
    .map((p) => p.trim().replace(/`/g, ""))
    .filter(Boolean)
    .slice(0, 6);
  let out = "";
  for (const name of [...new Set([...mentioned.slice(0, 10), ...named])]) {
    try {
      out += `--- ${name}\n${workspace.read(name)}\n\n`;
    } catch {
      // Not a readable file, or a private one; the plan can do without it.
    }
  }
  return out.slice(0, MAX_FILES_CHARS) || "(none)";
}

export function reviewPrompt(task: string, diff: string, checks: CheckResult[], report = ""): string {
  const results = checks.length
    ? checks
        .map(
          (c) =>
            `${c.command}: ${
              c.ok
                ? "passed"
                : c.missing
                  ? `couldn't run, ${c.program ?? "its program"} isn't installed here`
                  : c.unsure
                    ? `failed, and it failed before this change too. It doesn't name what fails, so judge from the output and the diff whether this change broke anything there\n${c.output}`
                    : c.failedBefore
                    ? `failed, and it failed before this change too, so it isn't this change's to fix\n${c.output}`
                    : c.newFailures
                      ? `failed. It failed before this change too, but these failures are new, so they are this change's to fix: ${c.newFailures.join(", ")}\n${c.output}`
                      : `failed\n${c.output}`
            }`,
        )
        .join("\n")
    : "No check commands are set for this project.";
  const reply = report.trim() ? `\n\nThe builder's reply:\n${report.trim()}` : "";
  return `Task: ${task}\n\nDiff:\n${diff || "(no changes)"}${reply}\n\nChecks:\n${results}`;
}
