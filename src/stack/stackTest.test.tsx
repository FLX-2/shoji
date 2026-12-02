import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { CallRecord } from "../../runtime/src/events";
import { STACKS } from "../../runtime/src/stack";
import type { TestEvent } from "../../runtime/src/testStack";
import App from "../App";
import { fakeBridge } from "../test/fakeBridge";
import { outcomeFor, testLines, testProgress, type StackTest } from "./useStackTest";

const GONE = "Anthropic doesn't offer Opus 5.5 to your API key. Pick another model in Stack.";

const asking = (role: "scout" | "plan" | "build" | "review"): TestEvent => ({
  type: "seat",
  role,
  model: STACKS.balanced[role].model,
  status: "asking",
  at: 0,
});
const answered = (role: "scout" | "plan" | "build" | "review", seconds = 0.8): TestEvent => ({
  type: "seat",
  role,
  model: STACKS.balanced[role].model,
  status: "answered",
  seconds,
});
const failed = (role: "scout" | "plan" | "build" | "review", problem = GONE): TestEvent => ({
  type: "seat",
  role,
  model: STACKS.balanced[role].model,
  status: "failed",
  problem,
});
const call = (cost: number): TestEvent => ({
  type: "call",
  call: { role: "scout", step: "test", model: "claude-haiku-5-5", effort: "low", cost } as CallRecord,
});
const tested = (...roles: ("scout" | "plan" | "build" | "review")[]): TestEvent => ({
  type: "tested",
  result: { status: roles.length ? "failed" : "ready", failed: roles, cost: 0 },
});

describe("a stack test's findings", () => {
  const test = (...events: TestEvent[]): StackTest => ({ stack: STACKS.balanced, events });

  it("keeps each role's latest word, the spend, and whether it's still going", () => {
    const going = testProgress(test(asking("scout"), asking("plan"), call(0.0002), answered("scout", 1.25)));
    expect(going.seats).toEqual({ scout: { status: "answered", seconds: 1.25 }, plan: { status: "asking" } });
    expect([going.spent, going.running]).toEqual([0.0002, true]);
    expect(testProgress(test(answered("scout"), tested())).running).toBe(false);
  });

  it("says nothing about a seat whose model or effort has changed since", () => {
    const done = test(answered("plan"), tested());
    expect(outcomeFor(done, "plan", STACKS.balanced.plan)).toEqual({ status: "answered", seconds: 0.8 });
    expect(outcomeFor(done, "plan", { ...STACKS.balanced.plan, effort: "high" })).toBeNull();
    expect(outcomeFor(done, "plan", STACKS.haiku.plan)).toBeNull();
  });

  it("groups the roles one problem stops, and names the ones that answered", () => {
    const done = test(failed("scout", "No."), failed("review", "No."), answered("plan"), answered("build"), tested("scout", "review"));
    expect(testLines(done, STACKS.balanced)).toEqual([
      { ok: false, text: "Scout and Review: No." },
      { ok: true, text: "Plan and Build answered." },
    ]);
    const fine = test(answered("scout"), answered("plan"), answered("build"), answered("review"), tested());
    expect(testLines(fine, STACKS.balanced)).toEqual([{ ok: true, text: "Every model answered." }]);
  });

  it("says why a test that ended early stopped", () => {
    const early: StackTest = { stack: STACKS.balanced, events: [asking("scout")], exit: { run: 1, code: 2, error: "" } };
    expect(testProgress(early).stopped).toBe("The test stopped before it finished.");
    expect(outcomeFor(early, "scout", STACKS.balanced.scout)).toBeNull();
    const refused: StackTest = { stack: STACKS.balanced, events: [], error: "Error: Add your Gemini API key in Settings first." };
    expect(testProgress(refused).stopped).toBe("Add your Gemini API key in Settings first.");
  });
});

describe("Test the stack, in Stack", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  async function openStack(fake = fakeBridge()) {
    render(<App bridge={fake.bridge} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Stack" }));
    });
    return fake;
  }
  const row = (role: string) => screen.getByText(role, { selector: ".srow.role b" }).closest(".srow") as HTMLElement;
  const press = (name: string) =>
    act(async () => {
      fireEvent.click(screen.getByRole("button", { name }));
    });

  it("asks each seat's model, and marks each role with how it went", async () => {
    const fake = await openStack();
    await press("Test the stack");
    expect(fake.calls.tests).toHaveLength(1);
    expect(fake.calls.tests[0]).toMatchObject({ stack: STACKS.balanced, cap: 0.05 });
    // No files are read, so no private patterns go with it.
    expect("privateFiles" in fake.calls.tests[0]).toBe(false);
    expect(screen.getByRole("button", { name: "Testing" }).hasAttribute("disabled")).toBe(true);

    fake.emitTest(asking("scout"), asking("plan"), asking("build"), asking("review"));
    expect(within(row("Plan")).getByText("asking")).toBeTruthy();

    fake.emitTest(call(0.0004), answered("scout"), answered("review"), answered("build", 1.31), failed("plan"), tested("plan"));
    expect(within(row("Build")).getByText("answered in 1.3 s")).toBeTruthy();
    expect(within(row("Plan")).getByText("can't run")).toBeTruthy();
    // The role's line says why, in place of what the role does.
    expect(within(row("Plan")).getByText("Anthropic doesn't offer Opus 5.5 to your API key. Pick another model.")).toBeTruthy();
    expect(within(row("Plan")).queryByText("Writes the steps the build follows.")).toBeNull();
    expect(screen.getByText("Plan can't run as it is. Pick another model, then test again.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Test the stack" }).hasAttribute("disabled")).toBe(false);
  });

  it("says what a clean test cost, and forgets a seat's mark once its model changes", async () => {
    const fake = await openStack();
    await press("Test the stack");
    fake.emitTest(call(0.0004), answered("scout"), answered("plan"), answered("build"), answered("review"), tested());
    expect(screen.getByText("Every model answered. The test cost $0.0004.")).toBeTruthy();

    // Another effort for Plan is another seat: its mark goes, and so does the line that spoke for all four.
    await act(async () => {
      fireEvent.click(within(screen.getByRole("radiogroup", { name: "Plan effort" })).getByRole("radio", { name: "High" }));
    });
    expect(within(row("Plan")).queryByText(/answered in/)).toBeNull();
    expect(within(row("Build")).getByText(/answered in/)).toBeTruthy();
    expect(screen.queryByText(/Every model answered/)).toBeNull();

    // The draft is what gets tested next, before it's saved.
    await press("Test the stack");
    expect(fake.calls.tests[1].stack.plan).toEqual({ model: "claude-opus-5-5", effort: "high" });
  });

  it("says why when the test can't start", async () => {
    const fake = fakeBridge();
    fake.bridge.startTest = async () => {
      throw new Error("Add your Anthropic API key in Settings first.");
    };
    await openStack(fake);
    await press("Test the stack");
    expect(screen.getByText("The test couldn't run: Add your Anthropic API key in Settings first.")).toBeTruthy();
  });
});
