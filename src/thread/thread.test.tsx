import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { CallRecord, RuntimeEvent, ThreadResult } from "../../runtime/src/events";
import type { ModelId } from "../../runtime/src/models";
import { DEFAULT_PRIVATE } from "../../runtime/src/private";
import { STACKS, type Role } from "../../runtime/src/stack";
import App from "../App";
import type { LedgerThread } from "../bridge";
import { fakeBridge } from "../test/fakeBridge";
import { foldRun, formatCost, stepLabel } from "./fold";

const OPUS = "claude-opus-5-6";
const SONNET = "claude-sonnet-5-6";
const HAIKU = "claude-haiku-5-5";

const ledgerCall = {
  at: 0,
  effort: "medium" as const,
  inputTokens: 1,
  outputTokens: 1,
  cacheWriteTokens: 0,
  cacheReadTokens: 0,
  seconds: 1,
};
const acceptedRecord = (): LedgerThread => ({
  id: 1,
  task: "Add an annual toggle to the pricing cards",
  repo: "/work/pricing-page",
  branch: "shoji/thread",
  stack: "balanced",
  startedAt: 0,
  committed: "a1b2c3d",
  committedAt: 0,
  runs: [
    {
      id: 1,
      kind: "task",
      startedAt: 0,
      status: "ready",
      calls: [
        { ...ledgerCall, step: "plan", role: "plan", model: OPUS, cost: 0.1 },
        { ...ledgerCall, step: "build", role: "build", model: SONNET, cost: 0.02 },
      ],
    },
  ],
});

const running = (step: string, role: Role, model: ModelId): RuntimeEvent => ({
  type: "step",
  step,
  role,
  model,
  status: "running",
});
const done = (step: string, role: Role, model: ModelId, output = ""): RuntimeEvent => ({
  type: "step",
  step,
  role,
  model,
  status: "done",
  output,
});
const call = (step: string, role: Role, model: ModelId, cost: number): RuntimeEvent => ({
  type: "call",
  call: { step, role, model, cost } as CallRecord,
});
const result = (status: ThreadResult["status"], cost: number, extra: Partial<ThreadResult> = {}): RuntimeEvent => ({
  type: "result",
  result: {
    status,
    plan: "1. Add a billing toggle.",
    diff: "",
    review: "VERDICT: APPROVE",
    checks: [{ command: "pnpm test", ok: true, output: "" }],
    escalated: false,
    cost,
    costByRole: { scout: 0, plan: 0, build: 0, review: 0 },
    ...extra,
  },
});

describe("folding a run", () => {
  it("puts tools, checks, costs and escalations on their steps", () => {
    const run = foldRun([
      running("build", "build", SONNET),
      { type: "tool", step: "build", tool: "write_file", target: "src/Card.tsx" },
      call("build", "build", SONNET, 0.02),
      done("build", "build", SONNET, "Added the toggle."),
      { type: "checks", step: "build", results: [{ command: "pnpm test", ok: false, output: "1 failed" }] },
      { type: "escalate", step: "fix-2", from: SONNET, to: OPUS, reason: "Checks failed twice." },
      running("fix-2", "build", OPUS),
      call("fix-2", "build", OPUS, 0.05),
    ]);

    expect(run.steps.map((s) => [s.name, s.running])).toEqual([
      ["build", false],
      ["fix-2", true],
    ]);
    expect(run.steps[0]).toMatchObject({ output: "Added the toggle.", tools: [{ target: "src/Card.tsx" }] });
    expect(run.steps[0].checks?.[0].ok).toBe(false);
    expect(run.steps[1].escalation).toMatchObject({ to: OPUS });
    expect(run.cost).toBeCloseTo(0.07);
    expect(stepLabel(run.steps, 0)).toBe("Made the change");
    expect(stepLabel(run.steps, 1)).toBe("Fixing the failing checks");
  });
});

describe("a run cut short", () => {
  it("marks a step cut short by the end of the run as unfinished", () => {
    const run = foldRun([
      running("scout", "scout", HAIKU),
      done("scout", "scout", HAIKU),
      running("plan", "plan", OPUS),
      result("failed", 0.01, { reason: "Boom" }),
    ]);

    expect(run.steps[0]).toMatchObject({ running: false });
    expect(run.steps[0].unfinished).toBeFalsy();
    expect(run.steps[1]).toMatchObject({ running: false, unfinished: true });
    expect(stepLabel(run.steps, 0)).toBe("Read the code");
    expect(stepLabel(run.steps, 1)).toBe("Planning the change");
  });
});

describe("formatting a cost", () => {
  it("shows nothing spent with two decimals", () => {
    expect(formatCost(0)).toBe("$0.00");
  });

  it("shows amounts under a cent with four decimals", () => {
    expect(formatCost(0.005)).toBe("$0.0050");
    expect(formatCost(0.0001)).toBe("$0.0001");
  });

  it("shows amounts under ten cents with three decimals", () => {
    expect(formatCost(0.01)).toBe("$0.010");
    expect(formatCost(0.05)).toBe("$0.050");
    expect(formatCost(0.099)).toBe("$0.099");
  });

  it("shows ten cents or more with two decimals", () => {
    expect(formatCost(0.1)).toBe("$0.10");
    expect(formatCost(1)).toBe("$1.00");
    expect(formatCost(1.5)).toBe("$1.50");
  });
});

describe("a thread in the app", () => {
  beforeEach(() => localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", cap: 0.5 })));
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  async function startThread(fake = fakeBridge()) {
    render(<App bridge={fake.bridge} />);
    const task = await screen.findByRole("textbox", { name: "Task" });
    fireEvent.change(task, { target: { value: "Add an annual toggle to the pricing cards" } });
    await act(async () => {
      fireEvent.keyDown(task, { key: "Enter" });
    });
    return fake;
  }

  it("starts the runtime on the open project and lights the running step with its model", async () => {
    const fake = await startThread();
    // Threads pause after the plan unless the person turns that off.
    expect(fake.calls.starts).toEqual([
      {
        repo: "/work/pricing-page",
        task: "Add an annual toggle to the pricing cards",
        stack: STACKS.balanced,
        cap: 0.5,
        planOnly: true,
        parts: true,
        privateFiles: DEFAULT_PRIVATE,
        ask: "Add an annual toggle to the pricing cards",
      },
    ]);

    fake.emit(running("scout", "scout", HAIKU), call("scout", "scout", HAIKU, 0.001), done("scout", "scout", HAIKU));
    fake.emit(running("plan", "plan", OPUS));

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Add an annual toggle to the pricing cards");
    expect(document.querySelector(".app")?.getAttribute("data-state")).toBe("running");
    const steps = Array.from(document.querySelectorAll(".st"));
    expect(steps.map((s) => s.className)).toEqual(["st done", "st now"]);
    expect(steps[0].textContent).toContain("Read the code");
    expect(steps[0].textContent).toContain("Haiku");
    expect(steps[1].textContent).toContain("Planning the change");
    expect(steps[1].textContent).toContain("Opus");
    // Only the step being worked on carries the working mark.
    expect(steps[1].querySelector(".c .working")).toBeTruthy();
    expect(steps[0].querySelector(".working")).toBeNull();
    expect(document.querySelector(".stage")?.textContent).toContain("Planning the change · Opus 5.6");
  });

  it("marks the step a failed run ended on with a still cross", async () => {
    const fake = await startThread();
    fake.emit(running("scout", "scout", HAIKU), done("scout", "scout", HAIKU));
    fake.emit(running("build", "build", SONNET));
    fake.emit(result("failed", 0.01, { reason: "The checks failed." }));
    fake.exit(1);

    const steps = Array.from(document.querySelectorAll(".st"));
    expect(steps.map((s) => s.className)).toEqual(["st done", "st failed"]);
    expect(steps[1].querySelector(".c .cross")).toBeTruthy();
  });

  it("shows the step a stopped run was on as unfinished", async () => {
    const fake = await startThread();
    fake.emit(running("scout", "scout", HAIKU), done("scout", "scout", HAIKU));
    fake.emit(running("plan", "plan", OPUS));
    fake.emit(result("stopped", 0.01, { reason: "The limit is spent." }));
    fake.exit(0);

    const steps = Array.from(document.querySelectorAll(".st"));
    expect(steps.map((s) => s.className)).toEqual(["st done", "st"]);
    // A finished step gets a check; one the run ended in the middle of gets no mark of its own.
    expect(steps[0].querySelector(".c svg")).toBeTruthy();
    expect(steps[1].querySelector(".c")?.childElementCount).toBe(0);
    expect(steps[1].textContent).toContain("Planning the change");
  });

  it("says under the working step what it's doing this moment, and for how long once that's a while", async () => {
    const fake = await startThread();
    const now = Date.now();
    fake.emit({ type: "step", step: "scout", role: "scout", model: HAIKU, status: "running", at: now - 50_000 });
    fake.emit({ type: "doing", step: "scout", what: "thinking", at: now - 42_000 });
    const doing = () => document.querySelector(".st.now .doing")?.textContent;
    expect(doing()).toBe("Thinking0:42");

    // A file read just now: no time yet, since it's only a moment.
    fake.emit({ type: "tool", step: "scout", tool: "read_file", target: "src/pricing.tsx", at: Date.now() });
    expect(doing()).toBe("Reading src/pricing.tsx");
    fake.emit({ type: "doing", step: "scout", what: "checks", at: now - 65_000 });
    expect(doing()).toBe("Running the checks1:05");

    // A finished step keeps its summary of the work, without the line.
    fake.emit(done("scout", "scout", HAIKU));
    expect(document.querySelector(".doing")).toBeNull();
    expect(document.querySelector(".st.done")?.textContent).toContain("Read pricing.tsx");
  });

  it("stops the run when asked", async () => {
    const fake = await startThread();
    fake.emit(running("scout", "scout", HAIKU), { type: "doing", step: "scout", what: "thinking", at: Date.now() - 42_000 });
    expect(document.querySelector(".doing")?.textContent).toContain("Thinking");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    });
    expect(fake.calls.stops).toBe(1);
    // Until it has let go, the step says so, and nothing says what would have come next.
    expect(document.querySelector(".doing .what")?.textContent).toBe("Stopping");
    expect(document.querySelector(".doing .for")).toBeNull();
    expect(document.querySelector(".then")).toBeNull();

    fake.exit(null);
    expect(document.querySelector(".app")?.getAttribute("data-state")).toBe("idle");
    expect(screen.getByText("You stopped this thread.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    // The box stays open after a stop, to say what's next.
    expect(screen.getByRole("textbox", { name: "Message" })).toBeTruthy();
  });

  it("leaves the cost off the review bar when costs are hidden", async () => {
    localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", showCosts: false }));
    const fake = await startThread();
    fake.emit(result("ready", 0.12));
    fake.exit(0);
    expect(document.querySelector(".review .sum")?.textContent).not.toContain("$");
  });

  it("sends requested changes with the plan, within what's left of the limit", async () => {
    const fake = await startThread();
    fake.emit(running("review", "review", HAIKU), done("review", "review", HAIKU, "VERDICT: APPROVE"));
    fake.emit(result("ready", 0.12));
    fake.exit(0);
    expect(document.querySelector(".outcome")?.textContent).toMatch(/^Ready to accept\. The review approved the change/);
    // The outcome has said so, and it isn't said again beside the buttons.
    expect(document.querySelector(".review .sum")?.textContent).toBe("");
    expect(document.querySelector(".receipt")?.textContent).toMatch(/^Spent\$0\.12Limit\$/);

    const notes = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(notes, { target: { value: "Make the badge smaller" } });
    // The words read as a change, built on top of the work, and the box says so before it's sent.
    expect(document.querySelector<HTMLElement>(".ctl.how")!.textContent).toBe("Change · Standard");
    expect(document.querySelector<HTMLElement>(".ctl.how")!.title).toContain("Change · Build on Sonnet 5.6. ");
    await act(async () => {
      fireEvent.keyDown(notes, { key: "Enter" });
    });

    expect(fake.calls.starts[1]).toMatchObject({
      task: "Add an annual toggle to the pricing cards",
      changes: { thread: 1, notes: "Make the badge smaller", plan: "1. Add a billing toggle.", branch: "shoji/thread" },
    });
    expect(fake.calls.starts[1].cap).toBeCloseTo(0.38);
    expect(screen.getByText("Make the badge smaller").className).toBe("umsg");
  });

  it("keeps the box at the bottom while running, with Stop inside it", async () => {
    const fake = await startThread();
    fake.emit(running("build", "build", SONNET));
    const box = screen.getByRole("textbox", { name: "Message" });
    const stop = screen.getByRole("button", { name: "Stop" });
    expect(stop.closest(".composer")).toBe(box.closest(".composer"));
    expect(document.querySelector(".composer .runkeys")?.textContent).toBe("Enter steers Build · Alt Enter queues for after");

    // Enter tells the working step at its next turn, without stopping the run.
    fireEvent.change(box, { target: { value: "Keep the badge lowercase" } });
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    expect(fake.calls.steers).toEqual([{ run: 1, text: "Keep the badge lowercase" }]);
    expect(fake.calls.starts.length).toBe(1);
    expect(document.querySelector(".tray .msg.on")?.textContent).toBe("For Build: “Keep the badge lowercase”");
    fake.emit({ type: "steered", step: "build", said: "Keep the badge lowercase" });
    expect(document.querySelector(".tray")).toBeNull();
    expect(document.querySelector(".steered")?.textContent).toBe("You, while it workedKeep the badge lowercase");

    // Alt+Enter keeps a message for after the run.
    fireEvent.change(box, { target: { value: "Make the badge smaller" } });
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter", altKey: true });
    });
    expect(fake.calls.steers.length).toBe(1);
    expect(document.querySelector(".tray .msg:not(.on)")?.textContent).toBe("Next: “Make the badge smaller”×");

    // Taken out of line by a press, its words come back with Undo.
    fireEvent.click(screen.getByRole("button", { name: "Take “Make the badge smaller” out of line" }));
    expect(document.querySelector(".tray")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(document.querySelector(".tray .msg:not(.on)")?.textContent).toBe("Next: “Make the badge smaller”×");

    // When the run ends by itself, what waited goes on as the next message, by the route its words take.
    fake.emit(result("ready", 0.12));
    await act(async () => fake.exit(0));
    expect(fake.calls.starts[1]).toMatchObject({ changes: { notes: "Make the badge smaller" } });
    expect(screen.getByText("Make the badge smaller").className).toBe("umsg");
    expect(document.querySelector(".tray")).toBeNull();
  });

  it("accepts the thread's work as one commit on its branch", async () => {
    const fake = await startThread();
    fake.project.diff = "diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-a\n+b\n";
    fake.emit(running("plan", "plan", OPUS), call("plan", "plan", OPUS, 0.1), done("plan", "plan", OPUS));
    fake.emit(
      running("build", "build", SONNET),
      call("build", "build", SONNET, 0.02),
      done("build", "build", SONNET, "Added a monthly and annual toggle above the pricing cards."),
    );
    fake.emit(running("review", "review", HAIKU), done("review", "review", HAIKU, "VERDICT: APPROVE"));
    fake.emit(result("ready", 0.12, { diff: fake.project.diff }));
    await act(async () => fake.exit(0));
    expect(document.querySelector(".titlebar .branch")?.textContent).toBe("shoji/thread");

    fake.ledger.push(acceptedRecord());
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Accept and commit" }));
    });
    expect(fake.calls.commits).toEqual([
      {
        repo: "/work/pricing-page",
        branch: "shoji/thread",
        message:
          "Add an annual toggle to the pricing cards\n\n" +
          "Shoji-Models: Opus 5.6 plan; Sonnet 5.6 build; Haiku 5.5 review",
        thread: 1,
      },
    ]);
    expect(document.querySelector(".review .done")?.textContent).toBe("a1b2c3d on shoji/threadUndo the commit");
    // The title bar says it too, as the sidebar does.
    expect(document.querySelector(".titlebar .stage")?.textContent).toBe("Committed");
    expect(document.querySelector(".receipt b")?.textContent).toBe("$0.12");
    // The next steps sit under the receipt, and the box stays open: committed work can still change, in the same thread.
    expect([...document.querySelectorAll(".review .btn")].map((b) => b.textContent)).toEqual(["Push and open PR", "Carry on in a new thread", "See changes"]);
    expect(screen.getByRole("textbox", { name: "Message" })).toBeTruthy();
    // Nothing is pushed until the person presses the button.
    expect(fake.calls.pushes).toEqual([]);

    fake.project.pushError = "fatal: could not read Username for 'https://github.com': terminal prompts disabled";
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Push and open PR" }));
    });
    expect(screen.getByText(/terminal prompts disabled/)).toBeTruthy();
    fake.project.pushError = null;
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Push and open PR" }));
    });
    expect(fake.calls.pushes).toMatchObject([
      { repo: "/work/pricing-page", branch: "shoji/thread" },
      { repo: "/work/pricing-page", branch: "shoji/thread" },
    ]);
    // The pull request's description leads with what changed and the files, and ends with Made with Shoji, no cost.
    expect(fake.calls.pushes[1].body).toBe(
      [
        "Added a monthly and annual toggle above the pricing cards.",
        "",
        "### Files changed",
        "",
        "- `a.ts`",
        "",
        "---",
        "",
        "<sub>Made with [Shoji](https://shoji-app.vercel.app/)</sub>",
      ].join("\n"),
    );
    expect(screen.getByText("Pushed shoji/thread to origin")).toBeTruthy();
    expect(screen.queryByText(/terminal prompts disabled/)).toBeNull();
  });

  it("carries committed work on in the same thread, which waits to be committed again", async () => {
    const fake = await startThread();
    fake.project.diff = "diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-a\n+b\n";
    fake.emit(result("ready", 0.12));
    await act(async () => fake.exit(0));
    fake.ledger.push(acceptedRecord());
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Accept and commit" }));
    });
    expect(document.querySelector(".review")?.textContent).toContain("a1b2c3d on");

    const box = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(box, { target: { value: "Make the badge smaller" } });
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    expect(fake.calls.starts[1]).toMatchObject({
      changes: { thread: 1, notes: "Make the badge smaller", branch: "shoji/thread" },
    });
    fake.project.diff = "diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-b\n+c\n";
    fake.emit(result("ready", 0.05));
    await act(async () => fake.exit(0));
    expect(document.querySelector(".review")?.textContent).not.toContain("Committed");
    expect(await screen.findByRole("button", { name: "Accept and commit" })).toBeTruthy();
  });

  it("hands a message to the seat named first, on the model named with it, for that message only", async () => {
    const fake = await startThread();
    fake.emit(result("ready", 0.12));
    await act(async () => fake.exit(0));
    const box = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(box, { target: { value: "@review on opus: is the toggle keyboard friendly?" } });
    expect(document.querySelector<HTMLElement>(".ctl.how")!.textContent).toBe("Review again on Opus 5.6 · Standard");
    expect(document.querySelector<HTMLElement>(".ctl.how")!.title).toContain("Review again · Review on Opus 5.6. ");
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    expect(fake.calls.starts[1].changes).toMatchObject({ kind: "review", notes: "is the toggle keyboard friendly?" });
    expect(fake.calls.starts[1].stack).toEqual({ ...STACKS.balanced, review: { ...STACKS.balanced.review, model: "claude-opus-5-6" } });
    fake.emit(result("ready", 0.01));
    await act(async () => fake.exit(0));
    // The next message runs on the thread's own stack again.
    fireEvent.change(box, { target: { value: "Make the badge smaller" } });
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    expect(fake.calls.starts[2].stack).toEqual(STACKS.balanced);
  });

  it("takes a route picked in the box over the one the words suggest", async () => {
    const fake = await startThread();
    fake.emit(result("ready", 0.12));
    await act(async () => fake.exit(0));
    const box = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(box, { target: { value: "The badge looks too big" } });
    const how = () => screen.getByRole("button", { name: /^How this is sent/ });
    expect(how().textContent).toBe("Change · Standard");
    expect(how().title).toMatch(/^Change · Build on Sonnet 5\.6\. /);
    fireEvent.click(how());
    fireEvent.click(screen.getByRole("menuitemradio", { name: /^Answer/ }));
    // An answer comes out the same on any tier, so none is named.
    expect(how().textContent).toBe("Answer");
    expect(how().className).toMatch(/picked/);
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    expect(fake.calls.starts[1].changes).toMatchObject({ kind: "question", notes: "The badge looks too big" });
  });

  it("does a next step said in words, as its chip does", async () => {
    const fake = await startThread();
    fake.emit(running("plan", "plan", OPUS), done("plan", "plan", OPUS, "1. Add a billing toggle."));
    fake.emit(result("planned", 0.04));
    fake.exit(0);
    const box = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(box, { target: { value: "go ahead" } });
    expect(document.querySelector(".ctl.how")?.textContent).toBe("Build it · Standard");
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    expect(fake.calls.starts[1]).toMatchObject({ changes: { kind: "build", plan: "1. Add a billing toggle." } });
  });

  it("queues with Enter and steers with Alt+Enter when Settings says so", async () => {
    localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", cap: 0.5, queueFirst: true }));
    const fake = await startThread();
    fake.emit(running("build", "build", SONNET));
    expect(document.querySelector(".composer .runkeys")?.textContent).toBe("Enter queues for after · Alt Enter steers Build");
    const box = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(box, { target: { value: "Then add a FAQ" } });
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    expect(fake.calls.steers).toEqual([]);
    fireEvent.change(box, { target: { value: "Use the old client" } });
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter", altKey: true });
    });
    expect(fake.calls.steers).toEqual([{ run: 1, text: "Use the old client" }]);
    // A run the person stops keeps the queue for them to send.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    });
    fake.emit(result("stopped", 0.1));
    await act(async () => fake.exit(null));
    expect(fake.calls.starts).toHaveLength(1);
    expect(document.querySelector(".tray .msg")?.textContent).toBe("Next: “Then add a FAQ”×");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send it now" }));
    });
    expect(fake.calls.starts[1]).toMatchObject({ changes: { notes: "Then add a FAQ" } });
  });

  it("keeps the next steps under the conversation, and only how it's sent in the box", async () => {
    const fake = await startThread();
    fake.emit(running("plan", "plan", OPUS), done("plan", "plan", OPUS, "1. Add a billing toggle."));
    fake.emit(result("planned", 0.04));
    fake.exit(0);
    expect(screen.getByRole("button", { name: /^Build it, up to/ }).className).toBe("btn solid");
    const box = document.querySelector<HTMLElement>(".composer")!;
    expect(within(box).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([
      "How this is sent: Standard",
      "Send",
    ]);
  });

  it("puts the cost in the commit and the pull request when Settings says so", async () => {
    localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", cap: 0.5, costInGit: true }));
    const fake = await startThread();
    fake.project.diff = "diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-a\n+b\n";
    fake.emit(result("ready", 0.12));
    await act(async () => fake.exit(0));
    fake.ledger.push(acceptedRecord());
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Accept and commit" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Push and open PR" }));
    });
    expect(fake.calls.commits[0].message).toMatch(/\nShoji-Cost: \$0\.1200$/);
    expect(fake.calls.pushes).toHaveLength(1);
    expect(fake.calls.pushes[0].body).toMatch(/^<sub>\$.+ · Made with \[Shoji\]\(https:\/\/shoji-app\.vercel\.app\/\)<\/sub>$/);
  });

  it("fills one button at a time, and offers the changes before accepting work that isn't ready", async () => {
    const fake = await startThread();
    fake.project.diff = "diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-a\n+b\n";
    fake.emit(result("needs-work", 0.01));
    await act(async () => fake.exit(0));
    await screen.findByRole("button", { name: "Accept and commit" });
    const ways = () => [...document.querySelectorAll<HTMLElement>(".review > .btn")];
    expect(ways().map((b) => b.textContent!.replace(/,.*/, ""))).toEqual(["Fix it", "See changes", "Accept and commit"]);
    expect(ways().map((b) => b.classList.contains("solid"))).toEqual([true, false, false]);
    // Once something is written, sending it is the next move.
    fireEvent.change(screen.getByRole("textbox", { name: "Message" }), { target: { value: "Make it blue" } });
    expect(ways().some((b) => b.classList.contains("solid"))).toBe(false);
  });

  it("says why a commit failed and lets it be tried again", async () => {
    const failing = fakeBridge();
    failing.bridge.commitThread = async () => {
      throw "Git doesn't know who you are yet.";
    };
    const fake = await startThread(failing);
    fake.project.diff = "diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-a\n+b\n";
    fake.emit(result("ready", 0.01));
    await act(async () => fake.exit(0));
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Accept and commit" }));
    });
    expect(screen.getByText("Git doesn't know who you are yet.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Accept and commit" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("pauses after the plan, then builds it or plans again from the person's notes", async () => {
    const fake = await startThread();
    fake.emit(running("plan", "plan", OPUS), done("plan", "plan", OPUS, "1. Add a billing toggle."));
    fake.emit(call("plan", "plan", OPUS, 0.04), result("planned", 0.04));
    fake.exit(0);

    expect(document.querySelector(".stage")?.textContent).toContain("Plan ready");
    expect(screen.getByText(/^Here's the plan\./)).toBeTruthy();
    expect(screen.getByText("The plan").closest("details")?.open).toBe(true);
    expect(screen.queryByRole("button", { name: "Accept and commit" })).toBeNull();

    const notes = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(notes, { target: { value: "Keep the monthly price visible" } });
    expect(document.querySelector<HTMLElement>(".ctl.how")!.textContent).toBe("Rethink the plan · Standard");
    expect(document.querySelector<HTMLElement>(".ctl.how")!.title).toContain("Rethink the plan · Plan on Opus 5.6. ");
    await act(async () => {
      fireEvent.keyDown(notes, { key: "Enter" });
    });
    expect(fake.calls.starts[1]).toMatchObject({
      planOnly: true,
      changes: { kind: "replan", notes: "Keep the monthly price visible", plan: "1. Add a billing toggle." },
    });
    fake.emit(done("plan", "plan", OPUS, "1. Add a toggle. 2. Keep monthly visible."));
    fake.emit(result("planned", 0.04, { plan: "1. Add a toggle. 2. Keep monthly visible." }));
    fake.exit(0);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Build it, up to/ }));
    });
    expect(fake.calls.starts[2]).toMatchObject({
      changes: { kind: "build", plan: "1. Add a toggle. 2. Keep monthly visible." },
    });
    expect(fake.calls.starts[2].planOnly).toBeUndefined();
    expect(screen.getByText("Build it").className).toBe("umsg");
  });

  it("takes notes on lines of the plan, and plans again from them", async () => {
    const fake = await startThread();
    const plan = "1. Add a billing toggle to `Pricing.tsx`.\n2. Show yearly prices.";
    fake.emit(running("plan", "plan", OPUS), done("plan", "plan", OPUS, plan));
    fake.emit(call("plan", "plan", OPUS, 0.04), result("planned", 0.04, { plan }));
    fake.exit(0);

    fireEvent.click(screen.getByRole("button", { name: "Note on “Add a billing toggle to Pricing.tsx.”" }));
    const box = screen.getByRole("textbox", { name: "Note on this line" });
    fireEvent.change(box, { target: { value: "Put it above the cards" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(screen.getByText("Put it above the cards")).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "Note on this line" })).toBeNull();
    // A second note, then one taken back.
    fireEvent.click(screen.getByRole("button", { name: "Note on “Show yearly prices.”" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Note on this line" }), { target: { value: "Monthly too" } });
    fireEvent.click(screen.getByRole("button", { name: "Add note" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove the note “Monthly too”" }));
    expect(screen.queryByText("Monthly too")).toBeNull();

    // The notes move the work on: plan again with them, or build the plan as it is.
    expect(screen.getByRole("button", { name: /^Build it as it is, up to/ })).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Plan again with 1 note, up to/ }));
    });
    expect(fake.calls.starts[1]).toMatchObject({
      planOnly: true,
      changes: { kind: "replan", notes: "Notes on lines of the plan:\n- On “Add a billing toggle to Pricing.tsx.”: Put it above the cards" },
    });
  });

  it("sends the notes on the plan with what the person writes", async () => {
    const fake = await startThread();
    const plan = "1. Add a billing toggle.";
    fake.emit(running("plan", "plan", OPUS), done("plan", "plan", OPUS, plan));
    fake.emit(call("plan", "plan", OPUS, 0.04), result("planned", 0.04, { plan }));
    fake.exit(0);
    fireEvent.click(screen.getByRole("button", { name: "Note on “Add a billing toggle.”" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Note on this line" }), { target: { value: "As a switch" } });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Note on this line" }), { key: "Enter" });
    const message = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(message, { target: { value: "Keep the monthly price visible" } });
    await act(async () => {
      fireEvent.keyDown(message, { key: "Enter" });
    });
    expect(fake.calls.starts[1].changes).toMatchObject({
      kind: "replan",
      notes: "Notes on lines of the plan:\n- On “Add a billing toggle.”: As a switch\n\nKeep the monthly price visible",
    });
  });

  it("builds straight away when the plan check is off on Home", async () => {
    const fake = fakeBridge();
    render(<App bridge={fake.bridge} />);
    fireEvent.click(await screen.findByRole("button", { name: "More for this task" }));
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: /Check the plan first/ }));
    expect(JSON.parse(localStorage.getItem("shoji.prefs")!).planFirst).toBe(false);
    const task = screen.getByRole("textbox", { name: "Task" });
    fireEvent.change(task, { target: { value: "Add a FAQ" } });
    await act(async () => {
      fireEvent.keyDown(task, { key: "Enter" });
    });
    expect(fake.calls.starts[0].planOnly).toBeUndefined();
  });

  it("offers to keep going with more when a thread stops at its limit", async () => {
    const fake = await startThread();
    fake.emit(running("plan", "plan", OPUS), done("plan", "plan", OPUS), call("build", "build", SONNET, 0.45));
    fake.emit(result("stopped", 0.45, { reason: "Stopped at $0.45: the next call could pass the $0.50 limit." }));
    fake.exit(1);

    expect(screen.getByText(/^Stopped at .*the next call could pass the .* limit/)).toBeTruthy();
    const keep = screen.getByRole("button", { name: "Keep going, up to $0.50 more" });
    // The line above the buttons offers the same money.
    expect(document.querySelector(".outcome")?.textContent).toContain("Press Keep going to allow up to $0.50 more");
    expect(keep.className).toBe("btn solid");
    await act(async () => {
      fireEvent.click(keep);
    });

    expect(fake.calls.starts[1]).toMatchObject({ changes: { thread: 1, plan: "1. Add a billing toggle." } });
    expect(fake.calls.starts[1].changes!.notes).toMatch(/^The last run stopped at its spending limit/);
    // Asking for passing checks made the review chase a failure that was there before Shoji started.
    expect(fake.calls.starts[1].changes!.notes).not.toMatch(/checks/);
    // What was left of the first limit, and the same again.
    expect(fake.calls.starts[1].cap).toBeCloseTo(0.55);
    expect(screen.getByText("Keep going").className).toBe("umsg");
  });

  it("offers to fix what the review found, leaving checks that failed before alone", async () => {
    const fake = await startThread();
    const checks = [
      { command: "pnpm test", ok: true, output: "" },
      { command: "pnpm lint", ok: false, output: "2 errors", failedBefore: true },
    ];
    fake.emit(running("build", "build", SONNET), done("build", "build", SONNET), {
      type: "checks",
      step: "build",
      results: checks,
    });
    fake.emit(
      running("review", "review", HAIKU),
      done("review", "review", HAIKU, "VERDICT: REVISE\n1. Fix the import."),
    );
    fake.emit(
      result("needs-work", 0.36, {
        review: "VERDICT: REVISE\n1. Fix the import.",
        failingBefore: ["pnpm lint"],
        failingTestsBefore: ["src/a.ts TS2322"],
        checks,
      }),
    );
    fake.exit(1);

    expect(document.querySelector(".review .sum")?.textContent).toContain("1 check passed, 1 failing as before");
    expect(screen.getByText(/^The review found problems/)).toBeTruthy();
    expect(screen.getByText("· failed before the change too")).toBeTruthy();
    const fix = screen.getByRole("button", { name: "Fix it, up to $0.14 more" });
    expect(fix.className).toBe("btn solid");
    await act(async () => {
      fireEvent.click(fix);
    });

    const changes = fake.calls.starts[1].changes!;
    expect(changes.notes).toMatch(/^The last run ended with work left to do\./);
    expect(changes.notes).not.toMatch(/checks passing/);
    expect(changes.notes).toContain("The review said:\n1. Fix the import.");
    expect(changes.failingBefore).toEqual(["pnpm lint"]);
    expect(changes.failingTestsBefore).toEqual(["src/a.ts TS2322"]);
    // Within the limit the person gave the thread, which this doesn't raise.
    expect(fake.calls.starts[1].cap).toBeCloseTo(0.14);
    expect(screen.getByText("Fix what the review found").className).toBe("umsg");
  });

  it("counts a check with new failures as failed, though it was failing before", async () => {
    const fake = await startThread();
    const checks = [{ command: "pnpm test", ok: false, output: " FAIL  b.test.ts", newFailures: ["FAIL b.test.ts"] }];
    fake.emit(running("build", "build", SONNET), done("build", "build", SONNET), {
      type: "checks",
      step: "build",
      results: checks,
    });
    fake.emit(result("needs-work", 0.2, { failingBefore: ["pnpm test"], checks }));
    fake.exit(1);

    expect(screen.getAllByText("The check failed").length).toBeGreaterThan(0);
    expect(screen.getByText("· failed before the change too, with 1 new failure")).toBeTruthy();
  });

  it("tells a later run that the checks ran before the first build, even when nothing failed then", async () => {
    const fake = await startThread();
    fake.emit({ type: "baseline", failingBefore: [], failingTestsBefore: [] });
    fake.emit(running("build", "build", SONNET), done("build", "build", SONNET));
    fake.emit(result("needs-work", 0.2, { review: "VERDICT: FIX\n1. Fix the import." }));
    fake.exit(1);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Fix it/ }));
    });

    const changes = fake.calls.starts[1].changes!;
    expect(changes.checkedBefore).toBe(true);
    expect(changes.failingBefore).toBeUndefined();
  });

  it("asks before an MCP tool that could change something", async () => {
    const fake = await startThread();
    fake.emit(running("build", "build", SONNET), {
      type: "ask",
      step: "build",
      command: "github: create_issue",
      tool: true,
    });
    const ask = screen.getByRole("alertdialog", { name: "Allow this tool?" });
    expect(ask.textContent).toContain("Build wants to use github: create_issue from an MCP server.");
    fake.emit({ type: "answer", step: "build", command: "github: create_issue", allowed: true });
    fake.emit({ type: "tool", step: "build", tool: "mcp__github__create_issue", target: "github: create_issue" });
    fake.emit({ type: "mcp", server: "postgres", error: "spawn psql-mcp ENOENT" });
    expect(screen.getByText("Used github: create_issue")).toBeTruthy();
    expect(
      screen.getByText("Couldn't reach the postgres MCP server, so this run went on without it. spawn psql-mcp ENOENT"),
    ).toBeTruthy();
  });

  it("says which skills a role read", async () => {
    const fake = await startThread();
    fake.emit(
      running("build", "build", SONNET),
      { type: "tool", step: "build", tool: "read_skill", target: "migrations" },
      { type: "tool", step: "build", tool: "read_skill", target: "migrations" },
      { type: "tool", step: "build", tool: "read_skill", target: "release-notes" },
    );
    expect(screen.getByText("Used the migrations skill and 1 more")).toBeTruthy();
  });

  it("says which pages Build looked at", async () => {
    const fake = await startThread();
    fake.emit(running("build", "build", SONNET), {
      type: "tool",
      step: "build",
      tool: "look_at_page",
      target: "/pricing at 360px",
    });
    expect(screen.getByText("Looked at /pricing at 360px")).toBeTruthy();
  });

  it("shows a long command in full inside the card, wrapped, rather than off its edge", async () => {
    const fake = await startThread();
    const command = "python - <<'PY'\nfrom pathlib import Path\nfor p in Path('src').glob('*.tsx'): print(p)\nPY";
    fake.emit(running("build", "build", SONNET), { type: "ask", step: "build", command });
    const ask = screen.getByRole("alertdialog", { name: "Allow this command?" });
    expect(ask.textContent).toContain("Build wants to run this command in the thread's own copy of pricing-page.");
    expect(ask.querySelector("pre.cmd")?.textContent).toBe(command);
  });

  it("takes a plain yes at an ask as yes, a question as one on the side, and anything else as no", async () => {
    const fake = await startThread();
    fake.emit(running("build", "build", SONNET), { type: "ask", step: "build", command: "npm install" });
    const box = screen.getByRole("textbox", { name: "Message" });
    const write = async (text: string, says: string) => {
      fireEvent.change(box, { target: { value: text } });
      expect(document.querySelector(".runkeys")!.textContent).toContain(`Enter ${says}`);
      await act(async () => {
        fireEvent.keyDown(box, { key: "Enter" });
      });
    };
    await write("What does it install?", "asks on the side");
    expect(fake.calls.answers).toEqual([]);
    expect(fake.calls.starts.at(-1)!.changes).toMatchObject({ kind: "aside" });
    await write("Yes, go ahead", "allows it");
    expect(fake.calls.answers).toEqual([true]);
  });

  it("says why the step wants the command, in its words, and what a yes leaves behind", async () => {
    const fake = await startThread();
    fake.emit(running("build", "build", SONNET), {
      type: "ask",
      step: "build",
      command: "pnpm add clsx",
      why: "The cards switch classes, and clsx keeps that readable.",
    });
    const ask = screen.getByRole("alertdialog", { name: "Allow this command?" });
    expect(ask.textContent).toContain("Build says: “The cards switch classes, and clsx keeps that readable.”");
    expect(ask.textContent).toContain("in every project");
  });

  it("runs the tests from an empty box, since they need no words", async () => {
    const fake = await startThread();
    fake.project.diff = "diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-a\n+b\n";
    fake.emit(result("ready", 0.1, { plan: "1. Add it.", diff: fake.project.diff }));
    await act(async () => fake.exit(0));
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(document.querySelector<HTMLElement>(".ctl.how")!);
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitemradio", { name: /Run the tests/ }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
    });
    expect(fake.calls.starts.at(-1)).toMatchObject({ ask: "Run the tests", changes: { kind: "checks" } });
  });

  it("rests the working mark while the run waits on the person, so nothing moving says it's busy", async () => {
    const fake = await startThread();
    fake.emit(running("build", "build", SONNET), { type: "ask", step: "build", command: "npm install" });
    const step = document.querySelector(".st.now")!;
    expect(step.querySelector(".working.rest")).toBeTruthy();
    // The ask says what it waits for, so the step doesn't say it again.
    expect(step.querySelector(".doing")).toBeNull();
    expect(screen.getByRole("alertdialog", { name: "Allow this command?" }).className).toContain("arrive");
    expect(document.querySelector(".stage[data-asking]")).toBeTruthy();
    // Red is for what spends, so the title bar's dot is live only while this thread itself runs.
    expect(document.querySelector(".stage .dot.live")).toBeNull();
    // The window says the same: nothing runs while every live thread waits on the person.
    expect(document.querySelector(".app")?.getAttribute("data-state")).toBe("waiting");
    expect(screen.getByRole("status").textContent).toContain("waiting for you");
    fake.emit({ type: "answer", step: "build", command: "npm install", allowed: true });
    expect(document.querySelector(".st.now .working.rest")).toBeNull();
    expect(document.querySelector(".stage .dot.live")).toBeTruthy();
    expect(document.querySelector(".app")?.getAttribute("data-state")).toBe("running");
  });

  it("has one move after a failure: picking it up", async () => {
    const fake = await startThread();
    fake.project.diff = "diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-a\n+b\n";
    fake.emit(running("plan", "plan", OPUS), done("plan", "plan", OPUS, "1. Add it."));
    fake.emit(running("build", "build", SONNET), result("failed", 0.1, { plan: "1. Add it.", diff: fake.project.diff }));
    await act(async () => fake.exit(1));
    const leads = Array.from(document.querySelectorAll(".review .btn.solid")).map((b) => b.textContent);
    expect(leads).toEqual(["Keep going, up to $0.40 more"]);
    // Committing a failed run's changes is a deliberate step, in the thread's menu, not a chip beside the lead.
    expect(screen.queryByRole("button", { name: "Accept and commit" })).toBeNull();
  });

  it("waits for the person before a command beyond the checks, and remembers one always allowed", async () => {
    const fake = await startThread();
    fake.emit(running("build", "build", SONNET), { type: "ask", step: "build", command: "npm install" });

    expect(document.querySelector(".stage")?.textContent).toContain("Waiting for you");
    const ask = screen.getByRole("alertdialog", { name: "Allow this command?" });
    expect(ask.textContent).toContain("Build wants to run npm install in the thread's own copy of pricing-page.");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Always allow this in pricing-page" }));
    });
    expect(fake.calls.answers).toEqual([true]);
    expect(JSON.parse(localStorage.getItem("shoji.prefs")!).allowedCommands).toEqual({
      "/work/pricing-page": ["npm install"],
    });

    fake.emit({ type: "answer", step: "build", command: "npm install", allowed: true });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fake.emit(done("build", "build", SONNET), result("stopped", 0.5, { plan: "1. Add it." }));
    fake.exit(1);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Keep going/ }));
    });
    expect(fake.calls.starts[1].allowedCommands).toEqual(["npm install"]);
  });

  it("tells the run when the person turns a command down", async () => {
    const fake = await startThread();
    fake.emit(running("build", "build", SONNET), { type: "ask", step: "build", command: "curl example.com" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Don't allow" }));
    });
    expect(fake.calls.answers).toEqual([false]);
    fake.emit({ type: "answer", step: "build", command: "curl example.com", allowed: false });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(JSON.parse(localStorage.getItem("shoji.prefs")!).allowedCommands ?? {}).toEqual({});
    expect(document.querySelector(".answered")?.textContent).toBe("You didn't allow curl example.com, so it went on without it.");
  });

  it("takes what's written at an ask as a no, with what to do instead", async () => {
    const fake = await startThread();
    fake.emit(running("build", "build", SONNET), { type: "ask", step: "build", command: "pnpm add clsx" });
    const box = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(box, { target: { value: "Use a template string" } });
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    expect(fake.calls.answers).toEqual([false]);
    expect(fake.calls.steers.map((s) => s.text)).toEqual(["Use a template string"]);
  });

  it("asks for more before the next message once a thread stopped at its limit, however little is left", async () => {
    const fake = await startThread();
    fake.emit(running("plan", "plan", OPUS), done("plan", "plan", OPUS), call("build", "build", SONNET, 0.4973));
    fake.emit(result("stopped", 0.4973));
    fake.exit(1);
    const box = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(box, { target: { value: "Use a shorter label" } });
    expect(screen.getByText("Up to $0.50 more")).toBeTruthy();
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    expect(fake.calls.starts[1].cap).toBeCloseTo(0.5027);
  });

  it("presses the filled button with Ctrl+Enter, from the box and whatever it is just then", async () => {
    const fake = await startThread();
    fake.emit(running("build", "build", SONNET), { type: "ask", step: "build", command: "npm install" });
    const press = () =>
      act(async () => {
        fireEvent.keyDown(screen.getByRole("textbox", { name: "Message" }), { key: "Enter", ctrlKey: true });
      });
    await press();
    expect(fake.calls.answers).toEqual([true]);
    fake.emit({ type: "answer", step: "build", command: "npm install", allowed: true });
    // Nothing is filled while the run works.
    await press();
    expect(fake.calls.answers).toEqual([true]);
    expect(fake.calls.starts).toHaveLength(1);
  });

  it("shows what a thread has cost while it runs, against its limit", async () => {
    const fake = await startThread();
    fake.emit(running("build", "build", SONNET), call("build", "build", SONNET, 0.11));
    expect(screen.getByText("$0.11 of $0.50")).toBeTruthy();
  });

  it("leads with another review once the person has changed what the review approved", async () => {
    const fake = await startThread();
    fake.project.diff = "diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-a\n+b\ndiff --git a/c.ts b/c.ts\n--- a/c.ts\n+++ b/c.ts\n@@ -1 +1 @@\n-c\n+d\n";
    fake.emit(running("build", "build", SONNET), done("build", "build", SONNET), result("ready", 0.1, { diff: fake.project.diff }));
    fake.ledger.push({ ...acceptedRecord(), committed: null, committedAt: null });
    await act(async () => fake.exit(0));
    const lead = () => document.querySelector(".convo > .review .btn.solid")?.textContent;
    expect(lead()).toBe("Accept and commit");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "See changes" }));
    });
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: /^Revert/ })[0]);
    });
    expect(lead()).toBe("Accept and commit");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    });
    expect(lead()).toBe("Review again, up to $0.40 more");
    expect(document.querySelector(".outcome")?.textContent).toMatch(/^You changed the work after the review/);
    // The title bar and the thread list stop saying it's ready too.
    expect(document.querySelector(".stage")?.textContent).toBe("Changed since review");
    expect(screen.getByRole("navigation", { name: "Threads" }).textContent).toContain("Changed since review");
    expect(screen.getByRole("button", { name: "Accept and commit" }).className).not.toContain("solid");
    // Committed as it is, it isn't recorded as approved.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Accept and commit" }));
    });
    expect(document.querySelector(".outcome")?.textContent).toMatch(/^Committed\. You had changed the work after the review/);
    // The commit can be taken back until it's pushed, and its work waits to be accepted again.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Undo the commit" }));
    });
    expect(fake.calls.uncommits).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Undo the commit" })).toBeNull();
    expect(document.querySelector(".stage")?.textContent).toBe("Changed since review");
  });

  it("draws the plan's markdown as text, not as marks", async () => {
    const fake = await startThread();
    fake.emit(
      running("plan", "plan", OPUS),
      done("plan", "plan", OPUS, "## Steps\n1. Add **the toggle** in `Card.tsx`\n   - keep it small\n2. Test it"),
    );
    fake.emit(result("planned", 0.04));
    fake.exit(0);

    const plan = screen.getByText("The plan").closest("details")!;
    expect(plan.querySelector("h3")?.textContent).toBe("Steps");
    expect(plan.textContent).not.toContain("#");
    expect(plan.querySelectorAll("ol > li")).toHaveLength(2);
    expect(plan.querySelector("ol li ul li")?.textContent).toBe("keep it small");
    expect(plan.querySelector("strong")?.textContent).toBe("the toggle");
    expect(plan.querySelector("code")?.textContent).toBe("Card.tsx");
  });

  it("says why the work needs more, in the runtime's words", async () => {
    const fake = await startThread();
    fake.emit(
      result("needs-work", 0.1, { reason: "Shoji couldn't run npm run lint: its program isn't on this computer." }),
    );
    fake.exit(1);
    expect(screen.getByText(/^Shoji couldn't run npm run lint/)).toBeTruthy();
  });

  it("offers to start again when the thread couldn't start", async () => {
    const fake = fakeBridge();
    let fail = true;
    const startRun = fake.bridge.startRun;
    fake.bridge.startRun = async (request) => {
      if (fail) throw new Error("The project has uncommitted changes.");
      return startRun(request);
    };
    render(<App bridge={fake.bridge} />);
    const task = await screen.findByRole("textbox", { name: "Task" });
    fireEvent.change(task, { target: { value: "Add a FAQ" } });
    await act(async () => {
      fireEvent.keyDown(task, { key: "Enter" });
    });
    expect(screen.getByText(/uncommitted changes/)).toBeTruthy();

    fail = false;
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again, up to $0.50" }));
    });
    expect(fake.calls.starts.map((s) => s.task)).toEqual(["Add a FAQ"]);
    expect(screen.queryByRole("button", { name: /^Try again/ })).toBeNull();
  });

  it("shows why the runtime couldn't start", async () => {
    const fake = await startThread();
    fake.exit(2, "The project has uncommitted changes. Commit or stash them, or pass --allow-dirty.");
    expect(screen.getByText(/^The project has uncommitted changes/)).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "Changes" })).toBeNull();
  });
});

describe("home", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("checks the folder before starting, and keeps the task until it's sorted out", async () => {
    localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", setupDone: true }));
    const fake = fakeBridge();
    fake.project.git = false;
    render(<App bridge={fake.bridge} />);
    const task = await screen.findByRole("textbox", { name: "Task" });
    fireEvent.change(task, { target: { value: "Add a FAQ" } });
    await act(async () => {
      fireEvent.keyDown(task, { key: "Enter" });
    });
    expect(screen.getByRole("alert").textContent).toBe(
      "pricing-page isn't a git repository. Shoji works in git so every change can be reviewed and undone.",
    );
    expect(fake.calls.starts).toEqual([]);
    expect((task as HTMLTextAreaElement).value).toBe("Add a FAQ");

    // Changes the person hasn't committed don't hold a thread up: it works in its own copy.
    fake.project.git = true;
    fake.project.diff = "diff --git a/x b/x";
    await act(async () => {
      fireEvent.keyDown(task, { key: "Enter" });
    });
    expect(fake.calls.starts.map((s) => s.task)).toEqual(["Add a FAQ"]);
  });

  it("asks for a key before anything can run", async () => {
    localStorage.setItem("shoji.prefs", JSON.stringify({ setupDone: true }));
    render(<App bridge={fakeBridge({ saved: false, fromEnv: false }).bridge} />);
    expect(await screen.findByText("Add it in Settings")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start now" }).hasAttribute("disabled")).toBe(true);
  });
});

describe("settings", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("lets the limit be typed a character at a time and keeps only a positive amount", async () => {
    render(<App bridge={fakeBridge().bridge} />);
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Spending" }));
    const limit = screen.getByRole("spinbutton", { name: /Limit per thread/ }) as HTMLInputElement;
    for (const typed of ["", "0", "0.0", "0.03"]) fireEvent.change(limit, { target: { value: typed } });
    expect(limit.value).toBe("0.03");
    expect(JSON.parse(localStorage.getItem("shoji.prefs")!).cap).toBe(0.03);
  });
});
