import type Anthropic from "@anthropic-ai/sdk";
import { isAgentModel } from "./agents";
import type { Mcp } from "./mcp";
import type { Meter } from "./meter";
import { OPEN_PREVIEW, type Preview, PREVIEW_OPENS, STARTS_SERVER } from "./preview";
import type { Skills } from "./skills";
import { steerNote, type Steering } from "./steer";
import type { Role, Seat } from "./stack";
import type { CheckResult } from "./events";
import { withoutTrim } from "./testing";
import { runTool, WRITE_TOOLS } from "./tools";
import type { AppUse } from "./use";
import type { Workspace } from "./workspace";

export const MAX_TOKENS = 16000;

/** How many times a step may go to its model unless it says otherwise: enough to read around and answer. */
export const TURNS = 12;

/** Build's turns. Each file it reads or edits and each check it runs takes one, so a task across several files
 *  needs more than reading does. The thread's spending limit is the guard on how far it goes. */
export const BUILD_TURNS = 30;

/** What a step answers when it used every turn without finishing. */
export const OUT_OF_TURNS = "(The step ran out of turns before it finished.)";

/** What a step that only reads is told on its last turn. Some models, many free ones among them, keep reading
 *  until the turns run out; told plainly, they answer from what they have. */
export const LAST_TURN =
  "This is your last turn: answer now, in words, from what you have read so far. Don't call any more tools.";

/** A step's answer ran past the length one answer can be, so what came back is only its start. */
export class CutOffError extends Error {}

/** What a step is told, once, when its answer was cut off. The cut-off answer isn't kept: a tool call in it
 *  may be half written, and half a file is worse than none. */
export const CARRY_ON =
  "Your last answer ran past the length one answer can be and was cut off, so none of it was kept. Carry on from where the work stands, and keep each answer short: make one tool call at a time, and build a long file up over several edits.";

/** A plan or a review, which is one answer. Cut off part way it reads as finished and isn't, so it's refused. */
export function whole(message: Anthropic.Message, what: "plan" | "review"): string {
  if (message.stop_reason === "max_tokens")
    throw new CutOffError(
      what === "plan"
        ? "The plan ran past the length one answer can be and was cut off, so Shoji didn't build from half a plan. Try again, or split the task into smaller ones."
        : "The review ran past the length one answer can be and was cut off before its verdict. The work so far is kept.",
    );
  return textOf(message);
}

export interface AgentRun {
  meter: Meter;
  workspace: Workspace;
  allowedCommands: string[];
  role: Role;
  step: string;
  seat: Seat;
  system: string;
  prompt: string | Anthropic.ContentBlockParam[];
  tools?: Anthropic.Tool[];
  maxTurns?: number;
  /** Called before each tool runs, so the app can show the work as it happens. */
  onTool?: (name: string, input: Record<string, string>) => void;
  /** Asks the person about a command, or an MCP tool that changes things, that isn't allowed yet. Without it,
   *  such a command or tool is refused. */
  ask?: (command: string, tool?: boolean, why?: string) => Promise<boolean>;
  /** Whether a command only tests or builds the project, so it runs without asking, as a check does. */
  runsFreely?: (command: string) => boolean;
  /** Runs a command in the project. Without it, a step can't run any. */
  command?: (command: string) => Promise<CheckResult>;
  /** The MCP servers' tools, called here when a role uses one. */
  mcp?: Mcp;
  /** The project's skills and the person's own, read here when a role asks for one. */
  skills?: Skills;
  /** The project's pages, which a role with the look_at_page tool can see. */
  preview?: Preview;
  /** The running app, which Review can use with the use_app tool. */
  app?: AppUse;
  /** Asks the app to start the dev server for the person once the run ends, for a role with the open_preview tool. */
  openPreview?: () => void;
  /** Why this step may not write a file, or undefined when it may: with several builders at work, some are another's. */
  notYours?: (path: string) => string | undefined;
  /** What the person writes while the step works. It's read at each turn, and once more before the step answers. */
  steering?: Steering;
  /** Called with what the person wrote, once the step has taken it in. */
  onSteer?: (said: string[]) => void;
  /** Told on its last turn to answer from what it has. On for steps that only read; a build that runs out of
   *  turns has half-done work, which is stopped rather than summed up. */
  wrapUp?: boolean;
}

const WRITES = new Set(WRITE_TOOLS.map((tool) => tool.name));

type ToolContent = Exclude<Anthropic.ToolResultBlockParam["content"], undefined>;

export function textOf(message: Anthropic.Message): string {
  return message.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("\n")
    .trim();
}

/** One role working on one step: a tool loop on the role's model until it answers. */
export async function runAgent(run: AgentRun): Promise<string> {
  const {
    meter,
    workspace,
    allowedCommands,
    role,
    step,
    seat,
    system,
    prompt,
    tools,
    maxTurns = TURNS,
    onTool,
    ask,
    runsFreely,
    mcp,
    skills,
    preview,
    app,
    openPreview,
    steering,
    onSteer,
    wrapUp = run.role !== "build",
  } = run;
  /** What the person wrote since the step last looked, told to the step as it takes it in. */
  const heard = () => {
    const said = steering?.take() ?? [];
    if (said.length) onSteer?.(said);
    return said;
  };
  if (isAgentModel(seat.model)) return agentSeat(run, heard);
  let last: Anthropic.Message | null = null;
  /** What the step wrote beside the call it's making, which says why it wants it: its first line, kept short. */
  const reason = () => {
    const [line = ""] = (last ? textOf(last) : "").trim().split("\n");
    return line.length > 200 ? `${line.slice(0, 199).trimEnd()}…` : line;
  };
  const use = async (name: string, input: Record<string, string>): Promise<ToolContent> => {
    if (preview?.owns(name)) {
      onTool?.(name, input);
      return preview.look(input.path, input.width);
    }
    if (app?.owns(name)) return app.use(input);
    if (name === OPEN_PREVIEW.name && openPreview) {
      openPreview();
      return PREVIEW_OPENS;
    }
    if (skills?.owns(name)) {
      onTool?.(name, input);
      return skills.read(input.name, input.file);
    }
    if (mcp?.owns(name)) {
      // A tool that only looks runs at once; one that may change something waits for the person, like a command.
      const label = mcp.label(name);
      if (!mcp.isReadOnly(name) && !allowedCommands.includes(label)) {
        if (!ask || !(await ask(label, true, reason())))
          return `Error: the person didn't allow ${label}. Do the task without it.`;
      }
      onTool?.(name, input);
      return mcp.call(name, input);
    }
    if (name === "run_command" && run.command) {
      const command = withoutTrim(input.command ?? "");
      if (openPreview && STARTS_SERVER.test(command) && !allowedCommands.includes(command))
        return "Error: a server doesn't end, so it can't be run as a command. If the person asked to run or see the app, use open_preview.";
      if (!allowedCommands.includes(command) && !runsFreely?.(command)) {
        // Shown as run only once the person allows it.
        if (!ask) return `Error: only these commands can run: ${allowedCommands.join(", ") || "none"}.`;
        if (!(await ask(command, false, reason()))) return `Error: the person didn't allow ${command}. Do the task without it.`;
      }
      onTool?.(name, { ...input, command });
      const result = await run.command(command);
      return `${result.ok ? "Passed" : "Failed"}.\n${result.output}`;
    }
    const owner = WRITES.has(name) ? run.notYours?.(input.path ?? "") : undefined;
    if (owner) return `Error: ${input.path} belongs to the builder of "${owner}". Leave it, and if your part can't work without a change there, say so on a NEEDS: line at the end.`;
    onTool?.(name, input);
    return runTool(workspace, name, input);
  };
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: prompt }];
  let cutOff = false;

  for (let turn = 0; turn < maxTurns; turn++) {
    if (wrapUp && turn === maxTurns - 1 && turn > 0) {
      const ask = messages[messages.length - 1];
      const content = typeof ask.content === "string" ? [{ type: "text" as const, text: ask.content }] : ask.content;
      ask.content = [...content, { type: "text", text: LAST_TURN }];
    }
    const response = await meter.send(role, step, {
      model: seat.model,
      effort: seat.effort,
      system,
      messages,
      tools,
      maxTokens: MAX_TOKENS,
    });
    // A cut-off answer isn't a finished one, and a tool call in it may be half written. The step is asked to
    // carry on once, in smaller steps; a second time ends it, with the work so far kept.
    if (response.stop_reason === "max_tokens") {
      if (cutOff)
        throw new CutOffError(
          "The step's answers kept running past the length one answer can be, so Shoji stopped it. The work so far is kept.",
        );
      cutOff = true;
      messages.push({ role: "user", content: CARRY_ON });
      continue;
    }
    last = response;
    // Thinking blocks go back unchanged, as the API expects.
    messages.push({ role: "assistant", content: response.content });
    const uses = response.content.filter((block) => block.type === "tool_use");
    if (response.stop_reason !== "tool_use" || uses.length === 0) {
      // The person wrote while the step was answering: it carries on with their words, while it has turns left.
      const said = turn < maxTurns - 1 ? heard() : [];
      if (!said.length) return textOf(response);
      messages.push({ role: "user", content: steerNote(said) });
      continue;
    }

    // One at a time, since a command may wait for the person.
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const call of uses) {
      const input = call.input as Record<string, string>;
      results.push({ type: "tool_result", tool_use_id: call.id, content: await use(call.name, input) });
    }
    // What the person wrote while the tools ran rides along with their results, so the next turn reads it.
    const said = heard();
    messages.push({
      role: "user",
      content: said.length ? [...results, { type: "text", text: steerNote(said) }] : results,
    });
  }
  // A step told it had no turns left that still reached for a tool may have said something worth keeping.
  return (wrapUp && last && textOf(last)) || OUT_OF_TURNS;
}

/**
 * A step on one of the person's agents, such as Claude Code: it reads, edits and runs the checks itself, in its own
 * loop, and answers once. What the person wrote meanwhile goes back to it once more, as a step's next turn would.
 */
async function agentSeat(run: AgentRun, heard: () => string[]): Promise<string> {
  const { meter, role, step, seat, system, prompt, allowedCommands, onTool } = run;
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: prompt }];
  const ask = async () =>
    textOf(
      await meter.send(role, step, {
        model: seat.model,
        effort: seat.effort,
        system,
        messages,
        maxTokens: MAX_TOKENS,
        agent: {
          write: role === "build",
          allowedCommands,
          onTool: (tool) => onTool?.(tool.name, tool.input),
        },
      }),
    );
  let answer = await ask();
  const said = heard();
  if (said.length) {
    messages.push({ role: "assistant", content: answer || "(No answer.)" }, { role: "user", content: steerNote(said) });
    answer = (await ask()) || answer;
  }
  return answer || OUT_OF_TURNS;
}
