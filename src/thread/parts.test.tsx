import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CallRecord, RuntimeEvent } from "../../runtime/src/events";
import App from "../App";
import { fakeBridge } from "../test/fakeBridge";
import { foldRun, stepDoing, stepLabel, stepModels } from "./fold";

const OPUS = "claude-opus-5-6";
const SONNET = "claude-sonnet-5-6";
const HAIKU = "claude-haiku-5-5";

const PLAN = `Rates are kept for an hour.

PARTS:
- Keep the rates | src/rates.ts, src/rates.test.ts | full
- Say they're old | src/Price.tsx | light`;

const building: RuntimeEvent[] = [
  { type: "step", step: "build", role: "build", model: SONNET, status: "running" },
  {
    type: "parts",
    step: "build",
    parts: [
      { step: "part-1", name: "Keep the rates", files: ["src/rates.ts", "src/rates.test.ts"], model: SONNET },
      { step: "part-2", name: "Say they're old", files: ["src/Price.tsx"], model: HAIKU },
    ],
  },
];
const wrote = (step: string, target: string): RuntimeEvent => ({ type: "tool", step, tool: "write_file", target });
const paid = (step: string, model: string, cost: number): RuntimeEvent => ({
  type: "call",
  call: { step, role: "build", model, effort: "medium", inputTokens: 1, outputTokens: 1, cacheWriteTokens: 0, cacheReadTokens: 0, cost, seconds: 1, at: 0 } as CallRecord,
});

describe("a build in parts", () => {
  it("keeps what each builder does with its own part, and adds their costs to the step", () => {
    const { steps, cost } = foldRun([...building, wrote("part-1", "src/rates.ts"), paid("part-1", SONNET, 0.03), wrote("part-2", "src/Price.tsx"), paid("part-2", HAIKU, 0.01), { type: "part", step: "part-2", status: "done", output: "Done." }]);
    expect(steps).toHaveLength(1);
    expect(stepLabel(steps, 0)).toBe("Building in 2 parts at once");
    expect(stepModels(steps[0])).toBe("Sonnet, Haiku");
    expect(stepDoing(steps[0])).toBe("1 of 2 parts done");
    expect(steps[0].parts).toMatchObject([
      { running: true, cost: 0.03, doing: { tool: "write_file", target: "src/rates.ts" } },
      { running: false, cost: 0.01 },
    ]);
    expect(cost).toBeCloseTo(0.04);
    expect(steps[0].cost).toBeCloseTo(0.04);
    // A folded turn still lists every file they edited.
    expect(steps[0].tools.map((t) => t.target)).toEqual(["src/rates.ts", "src/Price.tsx"]);
  });

  it("names the step that ties up what was left between them", () => {
    const { steps } = foldRun([...building, { type: "step", step: "build", role: "build", model: SONNET, status: "done", output: "" }, { type: "step", step: "join", role: "build", model: SONNET, status: "running" }]);
    expect([stepLabel(steps, 0), stepLabel(steps, 1)]).toEqual(["Built in 2 parts at once", "Joining the parts"]);
  });

  it("marks a part the run ended in the middle of", () => {
    const result = { status: "failed", plan: "", diff: "", review: "", checks: [], escalated: false, cost: 0, costByRole: { scout: 0, plan: 0, build: 0, review: 0 } } as const;
    const { steps } = foldRun([...building, { type: "part", step: "part-2", status: "done", output: "Done." }, { type: "result", result: { ...result, checks: [] } }]);
    expect(steps[0].parts!.map((p) => [p.running, !!p.unfinished])).toEqual([[false, true], [false, false]]);
  });
});

describe("in the app", () => {
  beforeEach(() => localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", cap: 0.5 })));
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  const send = async (text = "Cache the rates") => {
    const task = await screen.findByRole("textbox", { name: "Task" });
    fireEvent.change(task, { target: { value: text } });
    await act(async () => {
      fireEvent.keyDown(task, { key: "Enter" });
    });
  };

  it("shows the plan's parts under it, without the lines they were written in", async () => {
    const fake = fakeBridge();
    render(<App bridge={fake.bridge} />);
    await send();
    expect(fake.calls.starts[0].parts).toBe(true);
    fake.emit(
      { type: "step", step: "plan", role: "plan", model: OPUS, status: "running" },
      { type: "step", step: "plan", role: "plan", model: OPUS, status: "done", output: PLAN },
    );
    await act(async () => fake.exit(0));
    expect(screen.getByText("Builds in 2 parts at once")).toBeTruthy();
    expect(document.body.textContent).not.toContain("PARTS:");
    expect([...document.querySelectorAll(".parts > li b")].map((b) => b.textContent)).toEqual(["Keep the rates", "Say they're old"]);
  });

  it("gives each builder a pane with its files, what it's doing and its cost", async () => {
    const fake = fakeBridge();
    render(<App bridge={fake.bridge} />);
    await send();
    fake.emit(...building, wrote("part-1", "src/rates.ts"), paid("part-1", SONNET, 0.03), wrote("part-2", "src/Price.tsx"), paid("part-2", HAIKU, 0.004), { type: "part", step: "part-2", status: "done", output: "Done." });
    const [first, second] = [...document.querySelectorAll<HTMLElement>(".parts > li")];
    expect(first.dataset.state).toBe("now");
    expect(within(first).getByText("Editing rates.ts")).toBeTruthy();
    expect(within(first).getByText("$0.030")).toBeTruthy();
    expect(second.dataset.state).toBe("done");
    expect(within(second).getByText("$0.004")).toBeTruthy();
    expect(within(second).getByRole("button", { name: "src/Price.tsx" })).toBeTruthy();
    expect(document.querySelector(".stage")?.textContent).toBe("Building in 2 parts at once");
  });

  it("gives the whole plan to one builder once it's turned off", async () => {
    localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", severalBuilders: false }));
    const fake = fakeBridge();
    render(<App bridge={fake.bridge} />);
    await send();
    expect(fake.calls.starts[0].parts).toBeUndefined();
  });
});
