import { useState } from "react";
import { labelOf, PROVIDER_NAMES, providerOf, type ModelId } from "../../runtime/src/models";
import type { Role, Stack } from "../../runtime/src/stack";
import { below, Menu, SEPARATOR } from "../shell/Menu";
import { ModelPick } from "../stack/ModelPick";
import type { ProviderPreset } from "../stack/presets";
import { describeStack } from "../stack/lock";
import { editPick, OWN_STACK, pickName, type StackPick } from "../stack/pick";
import type { RouteKind } from "../thread/route";

interface StackDrawerProps {
  /** The stack a new thread runs on at the chosen quality, which the bar says in words. */
  stack: Stack;
  /** How the task in the box will be sent, so the bar and the steps say who runs it, not who would on the full route. */
  route?: RouteKind;
  /** The stacks a race runs the task on, by the quality each stands for. Set while one is on. */
  racing?: { name: string; stack: Stack }[];
  /** The person's own stack, which only Stack and Setup save. The drawer never changes it. */
  own: Stack;
  /** What new threads run on in its place: a preset, or a stack with a step changed here. Null is their own. */
  pick: StackPick | null;
  /** One-tap stacks: Claude's, and those on the providers the person has connected. */
  presets: ProviderPreset[];
  open: boolean;
  onToggle: () => void;
  /** Moves new threads to a preset, a stack with one step's model changed, or, with null, the person's own again. */
  onPick: (pick: StackPick | null) => void;
  onOpenStack: () => void;
  /** The quality picked beside Send, when it moves steps off the person's own stack, and how to go back to that. */
  quality?: { name: string; drop: () => void };
}

const PENCIL = "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4";

/** The five steps, as the drawer shows them: Check is the project's own tests, which no model runs. */
const STEPS: { label: string; role: Role | null; icon: string }[] = [
  { label: "Scout", role: "scout", icon: "M4 5.5c2.5-1 5-1 8 1 3-2 5.5-2 8-1V19c-2.5-1-5-1-8 1-3-2-5.5-2-8-1zM12 6.5V20" },
  { label: "Plan", role: "plan", icon: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" },
  { label: "Build", role: "build", icon: PENCIL },
  { label: "Check", role: null, icon: "M4 7l5 5-5 5M12 18h8" },
  { label: "Review", role: "review", icon: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" },
];

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
);

/** The steps a route runs, for the two that leave some out. An answer is Scout's alone. */
const RUNS: Partial<Record<RouteKind, Role[]>> = { quick: ["build", "review"], answer: ["scout"] };

/** The route in a sentence: who does what, on the models it will run on. */
function says(stack: Stack, route: RouteKind): string {
  if (route === "answer") return `${labelOf(stack.scout.model)} reads the project and answers.`;
  if (route === "led") return `${labelOf(stack.scout.model)} leads, and calls the others when it needs them.`;
  return describeStack(stack, RUNS[route]);
}

/** A race's runs differ in who builds, so that's what the bar says. */
const raceSays = (racing: { name: string; stack: Stack }[]) =>
  `${racing.map((r) => `${labelOf(r.stack.build.model)} builds ${r.name}`).join(", ")}.`;

/** Who the stack's models run on, as "Anthropic" or "Anthropic and Ollama". */
function runsOn(stack: Stack): string {
  const names = [...new Set(Object.values(stack).map((seat) => PROVIDER_NAMES[providerOf(seat.model)]))];
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0]!;
}

/**
 * The stack under Home's box, joined to its lower edge: a bar that names the stack and says its route in a
 * sentence, and opens like a drawer onto the five steps, each with its model to change.
 */
export function StackDrawer({ stack, route = "task", racing, own, pick, presets, open, onToggle, onPick, onOpenStack, quality }: StackDrawerProps) {
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const base = pick?.stack ?? own;
  const name = pickName(pick);
  const runs = RUNS[route];
  // The step the quality moved, which its pane says, so the model there isn't taken for the stack's own.
  const moved = (role: Role | null) => !!role && !!quality && stack[role].model !== base[role].model;
  const change = (role: Role, model: ModelId) => {
    // A pick there is the person's own, so the quality no longer decides that step.
    if (moved(role)) quality!.drop();
    onPick(editPick(pick, { ...base, [role]: { ...base[role], model } }, own, presets));
  };
  return (
    <div className="drawer" data-open={open || undefined}>
      <div className="dbar">
        <Icon d="M12 4l8 4-8 4-8-4 8-4zM4 12l8 4 8-4M4 16l8 4 8-4" />
        <button
          type="button"
          className="which"
          aria-label={`Stack: ${name}`}
          title={pick ? "New threads run on this until you pick another. Your own stack stays as you saved it" : undefined}
          aria-haspopup="menu"
          aria-expanded={!!menuAt}
          onClick={(e) => setMenuAt(menuAt ? null : below(e.currentTarget))}
        >
          {name}
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <path d="m3 4.5 3 3 3-3" />
          </svg>
        </button>
        <span className="says">{open ? `Runs on ${runsOn(stack)}` : racing ? raceSays(racing) : says(stack, route)}</span>
        <button type="button" className="toggle" aria-expanded={open} aria-controls="home-steps" onClick={onToggle}>
          {open ? "Hide steps" : "Show steps"}
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <path d={open ? "m3 7.5 3-3 3 3" : "m3 4.5 3 3 3-3"} />
          </svg>
        </button>
      </div>
      <div className="under" id="home-steps" hidden={!open}>
        <ul className="panes" aria-label="Steps">
          {STEPS.map(({ label, role, icon }) => (
            <li key={label} data-skipped={(runs && (role ? !runs.includes(role) : route === "answer")) || undefined}>
              <Icon d={icon} />
              <span className="step">
                {label}
                {moved(role) && <span title={`${quality!.name} puts this step on another model than the stack's ${labelOf(base[role!].model)}.`}> for {quality!.name}</span>}
              </span>
              {role ? (
                <ModelPick label={`${label} model`} value={stack[role].model} onPick={(model) => change(role, model)} brief />
              ) : (
                <span className="fixed">Your tests</span>
              )}
            </li>
          ))}
        </ul>
      </div>
      {menuAt && (
        <Menu
          at={menuAt}
          label="Stack"
          lit
          items={[
            {
              label: OWN_STACK,
              note: `${labelOf(own.build.model)} builds`,
              checked: !pick,
              oneOf: true,
              run: () => onPick(null),
              also: { label: "Edit your stack", mark: <Icon d={PENCIL} />, run: onOpenStack },
            },
            SEPARATOR,
            {
              group: "Presets",
              items: presets.map((p) => ({
                label: p.name,
                note: `${labelOf(p.stack.build.model)} builds`,
                checked: !!pick && !pick.edited && p.name === pick.name,
                run: () => onPick({ name: p.name, stack: p.stack }),
              })),
            },
          ]}
          onClose={() => setMenuAt(null)}
        />
      )}
    </div>
  );
}
