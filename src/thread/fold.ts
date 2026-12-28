import type { ComparedPage } from "../../runtime/src/compare";
import { promptTokens } from "../../runtime/src/context";
import type { CallRecord, CheckResult, RuntimeEvent, ThreadResult } from "../../runtime/src/events";
import { labelOf, type ModelId, PROVIDER_NAMES, providerOf, shortName } from "../../runtime/src/models";
import { answerIn } from "../../runtime/src/prompts";
import type { Role } from "../../runtime/src/stack";

export interface ToolUse {
  tool: string;
  target: string;
}

/** What a running step is doing right now, and since when, when the runtime said. */
export interface Doing {
  what: "thinking" | "checks" | "opening" | "tool";
  /** For a tool: which one, and what it was used on. */
  tool?: string;
  target?: string;
  at?: number;
}

/** One command Shoji ran: a check, or one a step asked for, with what it has printed so far. */
export interface CommandView {
  step: string;
  command: string;
  running: boolean;
  /** It looked at the project as it was before the thread's work, so a failure there isn't the thread's. */
  before?: boolean;
  output: string;
  at: number;
  ok?: boolean;
  seconds?: number;
}

/** One thing Review did in the running app, and the picture of the window after it. */
export interface TriedView {
  did: string;
  shot?: string;
}

/** One of several builders making a plan's parts at the same time. */
export interface PartView {
  /** The step its events carry, such as "part-1". */
  step: string;
  name: string;
  /** The files the plan gave it. */
  files: string[];
  model: ModelId;
  running: boolean;
  /** It ended without finishing its part, or the run ended first. */
  unfinished?: boolean;
  doing?: Doing;
  tools: ToolUse[];
  cost: number;
}

/** One pipeline step as the conversation shows it. */
export interface StepView {
  name: string;
  role: Role;
  model: ModelId;
  running: boolean;
  /** Set when the run ended (failed or stopped) while this step was still going. */
  unfinished?: boolean;
  /** What the step wrote: the brief, the plan, the builder's summary or the review. */
  output?: string;
  tools: ToolUse[];
  /** The commands the person didn't let it run. */
  refused?: string[];
  /** The commands it asked for and the person allowed. */
  allowed?: string[];
  checks?: CheckResult[];
  /** Set when the step moved up to a stronger model. */
  escalation?: { from: ModelId; to: ModelId; reason: string };
  /** What the person wrote to the run that this step took in, in order. */
  steers?: string[];
  /** While it runs: what it's doing now. */
  doing?: Doing;
  /** The builders at work inside it, when the plan was split between several. */
  parts?: PartView[];
  /** How many tokens its last call's prompt came to, and on which model. */
  context?: { used: number; model: ModelId };
  /** Old tool results its last call had cleared from the prompt. */
  cleared?: NonNullable<CallRecord["cleared"]>;
  cost: number;
}

export interface RunView {
  steps: StepView[];
  result?: ThreadResult;
  cost: number;
  /** A command the run is waiting for the person to allow or turn down. */
  asking?: string;
  /** Why it asks, in the step's own words, when it said. */
  askingWhy?: string;
  /** Set when what it's asking about is an MCP tool, named as "server: tool", rather than a command. */
  askingTool?: boolean;
  /** MCP servers the run couldn't reach, and why. */
  unreached?: { server: string; error: string }[];
  /** The pages Build looked at, before the work and after it, once the run has changed them. */
  compare?: { running: boolean; pages: ComparedPage[]; problem?: string };
  /** What the last review did in the running app, in order. */
  tried: TriedView[];
  /** The commands the run ran, in order. */
  commands: CommandView[];
  /** Set while checks run between the steps: which one is going, and whether it looks at the project as it was
   *  before the work. */
  checking?: { command?: string; before?: boolean; at: number };
  /** How the checks came out in a run that only ran them. */
  checked?: CheckResult[];
  /** The name Scout gave the task, on its brief's TITLE: line. */
  title?: string;
  /** How many of the person's steers a step has taken in so far. */
  heard: number;
}

/** The name on a brief's TITLE: line, as the ledger reads it too. */
export function titleIn(brief: string): string | undefined {
  const line = brief
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.startsWith("TITLE:"));
  const title = line
    ?.slice(6)
    .trim()
    .replace(/^["'*]+|["'*]+$/g, "")
    .replace(/\.+$/, "")
    .trim()
    .slice(0, 80);
  return title || undefined;
}

/** A brief without its TITLE: line, which only names the thread. */
const withoutTitle = (brief: string) =>
  brief
    .split("\n")
    .filter((l) => !l.trim().startsWith("TITLE:"))
    .join("\n")
    .trim();

/** Folds one run's events into its steps, in order. */
export function foldRun(events: RuntimeEvent[]): RunView {
  const steps: StepView[] = [];
  const escalations = new Map<string, StepView["escalation"]>();
  // What a builder of one part does shows in its own pane, inside the step they all share.
  const last = (name: string) => steps.findLast((s) => s.name === name || s.parts?.some((p) => p.step === name));
  const partIn = (step: StepView | undefined, name: string) => step?.parts?.find((p) => p.step === name);
  let result: ThreadResult | undefined;
  let cost = 0;
  let asking: string | undefined;
  let askingTool = false;
  let askingWhy: string | undefined;
  let title: string | undefined;
  const unreached: { server: string; error: string }[] = [];
  let compare: RunView["compare"];
  let heard = 0;
  const commands: CommandView[] = [];
  const tried: TriedView[] = [];
  let checking: RunView["checking"];
  let checked: CheckResult[] | undefined;

  for (const event of events) {
    switch (event.type) {
      case "step":
        checking = undefined;
        if (event.status === "running") {
          // A second review looks at the app as the fixes left it, so what the first one did no longer stands.
          if (event.role === "review") tried.length = 0;
          steps.push({
            name: event.step,
            role: event.role,
            model: event.model,
            running: true,
            tools: [],
            escalation: escalations.get(event.step),
            doing: { what: "thinking", ...(event.at && { at: event.at }) },
            cost: 0,
          });
        } else {
          const step = last(event.step);
          let output = event.output;
          if (event.role === "scout") {
            title ??= titleIn(output);
            output = withoutTitle(output);
          }
          // A step that found the message only asks something marks its reply as an answer, which reads without it.
          if (step) Object.assign(step, { running: false, output: answerIn(output) ?? output, doing: undefined });
        }
        break;
      case "tool": {
        const step = last(event.step);
        if (!step) break;
        const part = partIn(step, event.step);
        step.tools.push({ tool: event.tool, target: event.target });
        part?.tools.push({ tool: event.tool, target: event.target });
        const at = part ?? step;
        if (at.running) at.doing = { what: "tool", tool: event.tool, target: event.target, ...(event.at && { at: event.at }) };
        break;
      }
      case "used": {
        tried.push({ did: event.did, ...(event.shot && { shot: event.shot }) });
        const step = last(event.step);
        if (step?.running) step.doing = { what: "tool", tool: "use_app", target: event.did, ...(event.at && { at: event.at }) };
        break;
      }
      case "doing": {
        const step = last(event.step);
        const at = partIn(step, event.step) ?? step;
        if (at?.running) at.doing = { what: event.what, at: event.at };
        else if (event.what === "checks") checking = { at: event.at };
        break;
      }
      case "command": {
        if (event.status === "running") {
          const { step: name, command, at, before } = event;
          commands.push({ step: name, command, at, running: true, output: "", ...(before && { before }) });
          const step = last(name);
          if (step?.running) step.doing = { what: "tool", tool: "run_command", target: command, at };
          else checking = { command, at, ...(before && { before }) };
        } else {
          const ran = commands.findLast((c) => c.running && c.command === event.command);
          if (ran) Object.assign(ran, { running: false, ok: event.ok, seconds: event.seconds });
        }
        break;
      }
      case "output": {
        const going = commands.at(-1);
        if (going?.running) going.output += event.text;
        break;
      }
      case "baseline":
        checking = undefined;
        break;
      case "checks": {
        const step = last(event.step);
        if (step) step.checks = event.results;
        else checked = event.results;
        checking = undefined;
        break;
      }
      case "parts": {
        const step = last(event.step);
        if (step) step.parts = event.parts.map((p) => ({ ...p, running: true, tools: [], doing: { what: "thinking" }, cost: 0 }));
        break;
      }
      case "part": {
        const part = partIn(last(event.step), event.step);
        if (part) Object.assign(part, { running: false, doing: undefined, ...(event.broke && { unfinished: true }) });
        break;
      }
      case "steered": {
        heard++;
        const step = last(event.step);
        if (step) step.steers = [...(step.steers ?? []), event.said];
        break;
      }
      case "escalate":
        escalations.set(event.step, { from: event.from, to: event.to, reason: event.reason });
        break;
      case "ask":
        asking = event.command;
        askingTool = !!event.tool;
        askingWhy = event.why;
        break;
      case "mcp":
        if ("error" in event) unreached.push({ server: event.server, error: event.error });
        break;
      case "answer": {
        // The wait for the person is over, so the step isn't shown at what it did before it asked.
        const step = asking === undefined ? undefined : last(event.step);
        asking = undefined;
        if (step?.running) step.doing = { what: "thinking" };
        if (step) {
          const kind = event.allowed ? "allowed" : "refused";
          step[kind] = [...(step[kind] ?? []), event.command];
        }
        break;
      }
      case "compare":
        compare =
          event.status === "running"
            ? { running: true, pages: [] }
            : { running: false, pages: event.pages, ...(event.problem && { problem: event.problem }) };
        break;
      case "call": {
        cost += event.call.cost;
        const step = last(event.call.step);
        if (step) {
          step.cost += event.call.cost;
          const part = partIn(step, event.call.step);
          if (part) part.cost += event.call.cost;
          else step.context = { used: promptTokens(event.call), model: event.call.model };
          if (event.call.cleared) step.cleared = event.call.cleared;
        }
        break;
      }
      case "result":
        result = event.result;
        cost = event.result.cost;
        asking = undefined;
        checking = undefined;
        for (const ran of commands) ran.running = false;
        // The run ended as an answer, whichever step gave it.
        if (event.result.status === "answered" && steps.length) steps[steps.length - 1].name = "answer";
        for (const step of steps) {
          if (!step.running) continue;
          step.running = false;
          step.unfinished = true;
          step.doing = undefined;
          for (const part of step.parts ?? []) if (part.running) Object.assign(part, { running: false, unfinished: true, doing: undefined });
        }
        break;
    }
  }
  return {
    steps,
    result,
    cost,
    heard,
    tried,
    commands,
    ...(checking && { checking }),
    ...(checked && { checked }),
    ...(asking !== undefined && { asking, ...(askingTool && { askingTool }), ...(askingWhy && { askingWhy }) }),
    ...(unreached.length && { unreached }),
    ...(compare && { compare }),
    ...(title && { title }),
  };
}

/** What a step is doing, or did, in a few words. */
export function stepLabel(steps: StepView[], index: number): string {
  const step = steps[index];
  const tense = (running: string, done: string) => (step.running || step.unfinished ? running : done);
  const before = steps.slice(0, index);
  switch (step.name) {
    case "scout":
      return tense("Reading the code", "Read the code");
    case "plan":
      return tense("Planning the change", "Planned the change");
    case "build":
      return step.parts
        ? tense(`Building in ${step.parts.length} parts at once`, `Built in ${step.parts.length} parts at once`)
        : tense("Making the change", "Made the change");
    case "join":
      return tense("Joining the parts", "Joined the parts");
    case "changes":
      return tense("Making your changes", "Made your changes");
    case "answer":
      return tense("Reading the work to answer", "Answered");
    case "lead":
      return tense("Leading the work", "Led the work");
    case "review":
      return before.some((s) => s.name === "review")
        ? tense("Reviewing again", "Reviewed again")
        : tense("Reviewing the change", "Reviewed the change");
    default:
      return before.at(-1)?.name === "review"
        ? tense("Fixing what the review found", "Fixed what the review found")
        : tense("Fixing the failing checks", "Fixed the failing checks");
  }
}

/** What a running step is doing right now, in a few words. */
export function doingLabel(doing: Doing): string {
  if (doing.what === "thinking") return "Thinking";
  if (doing.what === "checks") return "Running the checks";
  if (doing.what === "opening") return "Opening the app to see the change";
  const target = doing.target ?? "";
  switch (doing.tool) {
    case "read_file":
      return `Reading ${target}`;
    case "list_files":
      return target && target !== "." ? `Looking through ${target}` : "Looking through the project";
    case "search":
      return `Searching for ${target}`;
    case "write_file":
    case "replace_in_file":
      return `Editing ${target}`;
    case "run_command":
      return `Running ${target}`;
    case "look_at_page":
      return `Looking at ${target}`;
    case "use_app":
      return target;
    case "read_skill":
      return `Reading the ${target} skill`;
    default:
      return target ? `Using ${target}` : "Working";
  }
}

/** What a running step is doing, for a row with room for one line: with several builders, how many are done. */
export function stepDoing(step: StepView): string | undefined {
  if (!step.parts) return step.doing && doingLabel(step.doing);
  return `${step.parts.filter((p) => !p.running).length} of ${step.parts.length} parts done`;
}

/** What the checks between two steps are doing, in a few words. */
export function checkingLabel({ before }: NonNullable<RunView["checking"]>): string {
  return before ? "Checking the project before the change" : "Running the checks";
}

/** A model's short name, as the conversation shows it beside each step. */
export function modelName(model: ModelId): string {
  const provider = providerOf(model);
  // A seat on one of the person's agents names the agent too, so it isn't taken for the same model on a key.
  return provider === "claude-code" || provider === "codex"
    ? `${shortName(labelOf(model))} in ${PROVIDER_NAMES[provider]}`
    : shortName(labelOf(model));
}

/** The models a step ran on, by name: several when its parts went to more than one. */
export const stepModels = (step: StepView): string =>
  step.parts ? [...new Set(step.parts.map((p) => modelName(p.model)))].join(", ") : modelName(step.model);

export function approves(review: string | undefined): boolean {
  return /^\s*VERDICT:\s*APPROVE/i.test(review ?? "");
}

/** The review without its verdict, seen and look lines. */
export function reviewNotes(review: string): string {
  return review
    .replace(/^\s*VERDICT:\s*\w+\s*/i, "")
    .replace(/^[ \t*]*(?:LOOK|SEEN):.*(?:\r?\n|$)/gim, "")
    .trim();
}

/** The look score the review gave the pages it saw, such as 8 for "LOOK: 8/10". */
export function lookScore(review: string | undefined): number | undefined {
  const found = (review ?? "").match(/^\s*LOOK:\s*(\d+(?:\.\d+)?)\s*(?:\/|out of|of)\s*10\b/im);
  const score = found ? Number(found[1]) : NaN;
  return score >= 0 && score <= 10 ? score : undefined;
}

/** Why the review didn't see the change in the running app, from its "SEEN: no, …" line. */
export function unseen(review: string | undefined): string | undefined {
  return (review ?? "").match(/^[ \t*]*SEEN:[ \t*]*no\b[ \t*]*[,.:;–—-]*[ \t]*(.+)$/im)?.[1].trim();
}

export function formatCost(dollars: number, like = dollars): string {
  return `$${dollars.toFixed(costPlaces(like))}`;
}

/** How many decimals an amount shows: enough to read a small one, two for the rest. A figure that counts to an
 *  amount takes that amount's places the whole way (`like` in formatCost). */
function costPlaces(dollars: number): number {
  return dollars === 0 || dollars >= 0.1 ? 2 : dollars < 0.01 ? 4 : 3;
}

/** Spend that is still moving, as a live run's: one number of decimals the whole way, so the figure doesn't
 *  change width or precision as it grows. */
export function formatLiveCost(dollars: number): string {
  return `$${dollars.toFixed(dollars >= 10 ? 2 : 3)}`;
}
