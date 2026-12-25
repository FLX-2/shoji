import { OUT_OF_TURNS, runAgent } from "./agent";
import { type Earlier, lastChecks, saidBefore } from "./earlier";
import type { Emit, ThreadResult } from "./events";
import { diffOf } from "./git";
import { projectInstructions } from "./instructions";
import { type Mcp, NO_MCP } from "./mcp";
import { BudgetExceeded, Meter, RefusedError } from "./meter";
import * as prompts from "./prompts";
import type { ModelProvider } from "./provider";
import { findSkills } from "./skills";
import { expandCommand } from "./slash";
import { MODELS } from "./models";
import { ROLES, type Role, type Seat, type Stack } from "./stack";
import type { Steering } from "./steer";
import { READ_TOOLS } from "./tools";
import type { Workspace } from "./workspace";

/** Most of the diff the answer sees; the rest it can read from the files. */
const MOST_DIFF_CHARS = 40_000;

export interface QuestionInput {
  task: string;
  /** The thread's latest plan. */
  plan: string;
  question: string;
  /** The stack's scout seat, which reads the code and answers. */
  seat: Seat;
  /** The thread's whole stack, so a question about which models do the work gets a true answer. */
  stack?: Stack;
  provider: ModelProvider;
  workspace: Workspace;
  /** Hard spending cap, in dollars. */
  cap: number;
  emit: Emit;
  /** The person's MCP servers; the answer uses only the tools that look. */
  mcp?: Mcp;
  /** The conversation before the question, and how the checks last came out. */
  earlier?: Earlier;
  /** What the person writes while the answer is worked out. */
  steering?: Steering;
}

/**
 * Answers the person's question about a thread's work, reading the project but changing nothing.
 * Ends with an "answered" result, which leaves the thread where it was.
 */
export async function answerQuestion(input: QuestionInput): Promise<ThreadResult> {
  const { plan, seat, workspace, emit } = input;
  const task = expandCommand(input.task, workspace);
  const question = expandCommand(input.question, workspace);
  const skills = findSkills(workspace);
  // Only the tools that look: an answer changes nothing.
  const mcp = input.mcp ?? NO_MCP;
  const meter = new Meter(input.provider, emit, input.cap, { cwd: workspace.root, privateFiles: workspace.privateFiles });
  const step = "answer";
  const finish = (status: ThreadResult["status"], reason?: string): ThreadResult => {
    const costByRole = Object.fromEntries(
      ROLES.map((role) => [role, meter.calls.filter((c) => c.role === role).reduce((sum, c) => sum + c.cost, 0)]),
    ) as Record<Role, number>;
    const result: ThreadResult = {
      status,
      reason,
      plan: "",
      diff: "",
      review: "",
      checks: [],
      escalated: false,
      cost: meter.spent,
      costByRole,
    };
    emit({ type: "result", result });
    return result;
  };

  try {
    emit({ type: "step", step, role: "scout", model: seat.model, status: "running", at: Date.now() });
    const diff = diffOf(workspace.root, (file) => workspace.isPrivate(file));
    const shown =
      diff.length > MOST_DIFF_CHARS ? `${diff.slice(0, MOST_DIFF_CHARS)}\n(The rest of the diff was cut.)` : diff;
    const answer = await runAgent({
      meter,
      workspace,
      allowedCommands: [],
      role: "scout",
      step,
      seat,
      system: prompts.QUESTION,
      prompt: `${asked(task, question)}${projectInstructions(workspace)}${stackNote(input.stack)}${plan ? `\n\nPlan:\n${plan}` : ""}\n\nThe work so far:\n${shown || "(no changes yet)"}${lastChecks(input.earlier)}${saidBefore(input.earlier)}\n\nThe person asks: ${question}${skills.note}`,
      tools: [...READ_TOOLS, ...skills.tools, ...mcp.readOnly],
      mcp,
      skills,
      maxTurns: 8,
      ...(input.steering && {
        steering: input.steering,
        onSteer: (said: string[]) => said.forEach((text) => emit({ type: "steered", step, said: text })),
      }),
      onTool: (tool, input) =>
        emit({
          type: "tool",
          step,
          at: Date.now(),
          tool,
          target: mcp.owns(tool)
            ? mcp.label(tool)
            : skills.owns(tool)
              ? input.name
              : (input.path ?? input.pattern ?? ""),
        }),
    });
    emit({ type: "step", step, role: "scout", model: seat.model, status: "done", output: answer });
    if (!answer || answer === OUT_OF_TURNS) return finish("failed", "The answer ran out of turns before it finished.");
    return finish("answered");
  } catch (error) {
    if (error instanceof BudgetExceeded) return finish("stopped", error.message);
    if (error instanceof RefusedError) return finish("failed", error.message);
    return finish("failed", error instanceof Error ? error.message : String(error));
  }
}

/** The thread's task, unless the question is the whole of it, as when a thread starts with a question. */
function asked(task: string, question: string): string {
  return task.trim() === question.trim() ? "A question about the project, before any work." : `Task: ${task}`;
}

/** Which model takes each step of this thread, as the person picked them in Stack. */
function stackNote(stack: Stack | undefined): string {
  if (!stack) return "";
  const named = ROLES.map((role) => `${role[0].toUpperCase()}${role.slice(1)}: ${MODELS[stack[role].model]?.label ?? stack[role].model}`);
  return `\n\nShoji runs this thread on the person's stack, one model per step: ${named.join(", ")}. You are the Scout, answering.`;
}
