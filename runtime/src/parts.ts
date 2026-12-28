import { isAgentModel } from "./agents";
import { MODELS } from "./models";
import type { Seat, Stack } from "./stack";
import type { Steering } from "./steer";

/** A piece of a plan that one builder can make without waiting for another's. */
export interface Part {
  name: string;
  /** Its own files, which no other builder changes while they all work. */
  files: string[];
  /** Simple enough for the cheaper of the stack's models. */
  light: boolean;
}

/** More builders than this and the pieces get too small to be worth a reader each. */
export const MOST_PARTS = 4;

const HEAD = /^[ \t*#]*PARTS:?[ \t*]*:?[ \t*]*$/im;

/** A file as the planner may write it, `./src/App.tsx` say, the way the project's own paths read. */
function plain(file: string): string {
  const steps: string[] = [];
  const written = file.trim().replace(/^[`"']+|[`"']+$/g, "").replace(/\\/g, "/");
  if (written.startsWith("/")) return "";
  for (const step of written.split("/")) {
    if (step === ".." && !steps.length) return "";
    if (step === "..") steps.pop();
    else if (step && step !== ".") steps.push(step);
  }
  return steps.join("/");
}

/**
 * The plan as people read it, and the parts it can be built in at once. The planner lists them at the end, a line each:
 * "- Name | file, file | light". Parts that share a file aren't apart after all, so they become one, and fewer than two
 * leave the plan to one builder.
 */
export function partsOf(plan: string): { plan: string; parts: Part[] } {
  const at = HEAD.exec(plan);
  if (!at) return { plan, parts: [] };
  const lines = plan.slice(at.index + at[0].length).split("\n");
  const parts: Part[] = [];
  let read = 0;
  for (const line of lines) {
    if (line.trim()) {
      const [name, files, weight = ""] = line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").split("|").map((s) => s.trim());
      if (files === undefined) break;
      const own = [...new Set(files.split(",").map(plain).filter(Boolean))];
      const part = { name: name.replace(/[*`]/g, "").replace(/[.:]+$/, "").trim(), files: own, light: /^\W*light/i.test(weight) };
      if (own.length && part.name) add(parts, part);
    }
    read++;
  }
  const rest = lines.slice(read).join("\n").trim();
  const words = [plan.slice(0, at.index).trimEnd(), rest].filter(Boolean).join("\n\n");
  return { plan: words, parts: parts.length > 1 && parts.length <= MOST_PARTS ? parts : [] };
}

/** Adds a part, joined with any that wants one of its files. */
function add(parts: Part[], part: Part) {
  const shared = parts.findIndex((p) => p.files.some((f) => part.files.some((own) => holds(f, own) || holds(own, f))));
  if (shared < 0) return void parts.push(part);
  const [other] = parts.splice(shared, 1);
  // The two together are the bigger job, so it takes the stronger model unless both were light.
  add(parts, { name: other.name, files: [...new Set([...other.files, ...part.files])], light: other.light && part.light });
}

/** Whether a listed path is this file, or a folder it's in. */
const holds = (listed: string, file: string) => file === listed || file.startsWith(`${listed}/`);

/** The seat for a light part: Scout's model where it costs less than Build's, at the effort Build works at. */
export function lightSeat(stack: Stack): Seat {
  const { scout, build } = stack;
  const cheaper = MODELS[scout.model].output < MODELS[build.model].output;
  const same = MODELS[scout.model].billing === MODELS[build.model].billing;
  return cheaper && same ? { model: scout.model, effort: build.effort } : build;
}

/**
 * Whether several builders at once would help on this stack. A computer's own model and a free tier's few calls a
 * minute are shared, so more builders wouldn't be faster. Claude Code and Codex use their own tools, so Shoji couldn't
 * keep one's hands off another's files.
 */
export const canSplit = (stack: Stack): boolean => {
  const { billing } = MODELS[stack.build.model];
  return !isAgentModel(stack.build.model) && billing !== "local" && billing !== "free" && !/:free$/.test(stack.build.model);
};

/** Whose file each one is while the parts are built. One nobody listed goes to the first builder that writes it. */
export class Claims {
  private taken = new Map<string, number>();

  constructor(private parts: Part[]) {}

  /** The name of the other part this file belongs to, or undefined when this one may write it. */
  other(index: number, file: string): string | undefined {
    const own = plain(file);
    const listed = this.parts.findIndex((p) => p.files.some((f) => holds(f, own)));
    const owner = listed >= 0 ? listed : (this.taken.get(own) ?? index);
    if (owner !== index) return this.parts[owner].name;
    if (listed < 0) this.taken.set(own, index);
    return undefined;
  }
}

/** What the person writes goes to every builder at work, each taking it at its own next turn. `onTake` hears it once. */
export function shareSteering(from: Steering, among: number, onTake: (said: string[]) => void): Steering[] {
  const held = Array.from({ length: among }, () => [] as string[]);
  return held.map((mine) => ({
    take: () => {
      const said = from.take();
      if (said.length) {
        onTake(said);
        for (const each of held) each.push(...said);
      }
      return mine.splice(0);
    },
  }));
}

/** What the planner is told when the work can go to several builders. */
export const PLAN_PARTS = `Several builders can work on this plan at the same time, each on files of its own. When the work is large, with two to ${MOST_PARTS} pieces that each take real work and change different files, end the plan after DONE WHEN with a line "PARTS:" and then a line for each piece:
- Name in four words or fewer | path, path | full
List every file that has to be made or changed, each under one part only, with a test beside what it tests. Write "light" in place of "full" for a piece that only follows the plan with little to work out, such as styles, copy, configuration or simple tests: a cheaper model builds those.
The builders can't see each other's work or run commands, so the plan itself must give every name, path, type and signature that one part uses from another, exactly as both will write it.
Most tasks are one builder's: when the work is small, when the pieces share a file, when one has to be finished before another can start, or when a package has to be installed, write no PARTS line, and don't mention parts or builders in the plan.`;

/** What one builder of several is told about its share. */
export function partNote(parts: Part[], index: number): string {
  const mine = parts[index];
  const others = parts.filter((_, i) => i !== index).map((p) => `- ${p.name}: ${p.files.join(", ")}`);
  return `You are one of ${parts.length} builders on this plan, all working now. Build only your part: ${mine.name}. Its files are ${mine.files.join(", ")}.
Others are building these, so don't change their files, and don't wait for them. They may not be there yet, or be half written:
${others.join("\n")}
Use what the others make by the names and signatures the plan gives. You can't run commands: Shoji runs the checks once every part is in, so don't report that yours are still to run. Say what you made in a sentence or two.
If the plan can't work without a change in someone else's file, finish yours and end your reply with a line "NEEDS:" that names the file and the change. Leave that line out when nothing is needed.`;
}

/** What a builder said another's file still needs, from its NEEDS: line. "NEEDS: none" asks for nothing. */
export function needsIn(reply: string): string | undefined {
  const needs = reply.match(/^[ \t*]*NEEDS:[ \t*]*([\s\S]+)$/im)?.[1].trim();
  return needs && !/^\W*(none|nothing|no changes?|n\/a)\b[^\n]{0,40}$/i.test(needs) ? needs : undefined;
}
