import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { CallRecord, RuntimeEvent, ThreadResult } from "../../runtime/src/events";
import App from "../App";
import type { LedgerThread } from "../bridge";
import { fakeBridge } from "../test/fakeBridge";
import { reopen } from "./reopen";
import { threadCost } from "./useThread";

const SONNET = "claude-sonnet-5-5";

const spend = (cost: number): RuntimeEvent => ({
  type: "call",
  call: { step: "build", role: "build", model: SONNET, cost } as CallRecord,
});
const result = (status: ThreadResult["status"], cost: number): RuntimeEvent => ({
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
  },
});

describe("rewinding a thread", () => {
  beforeEach(() =>
    localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", cap: 0.5, planFirst: false })),
  );
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  /** A thread with three turns: the task, then two changes, each costing a little. */
  async function threeTurns() {
    const fake = fakeBridge();
    render(<App bridge={fake.bridge} />);
    const task = await screen.findByRole("textbox", { name: "Task" });
    fireEvent.change(task, { target: { value: "Add an annual toggle to the pricing cards" } });
    await act(async () => fireEvent.keyDown(task, { key: "Enter" }));
    fake.emit(spend(0.1), result("ready", 0.1));
    await act(async () => fake.exit(0));
    for (const [ask, cost] of [
      ["Make the badge blue", 0.05],
      ["Make it bigger", 0.04],
    ] as const) {
      const box = screen.getByRole("textbox", { name: "Message" });
      fireEvent.change(box, { target: { value: ask } });
      await act(async () => fireEvent.keyDown(box, { key: "Enter" }));
      fake.emit(spend(cost), result("ready", cost));
      await act(async () => fake.exit(0));
    }
    return fake;
  }

  it("edits an earlier message, puts the files and the conversation back, and sends the edit", async () => {
    const fake = await threeTurns();
    // The first message is the task: it can't be edited from here. Each later one can.
    expect(screen.getAllByRole("button", { name: "Edit from here" })).toHaveLength(2);
    await act(async () => fireEvent.click(screen.getAllByRole("button", { name: "Edit from here" })[0]));
    const box = screen.getByRole("textbox", { name: "Message" }) as HTMLTextAreaElement;
    expect(box.value).toBe("Make the badge blue");
    expect(document.activeElement).toBe(box);
    expect(document.querySelector(".editing")?.textContent).toContain("Editing from “Make the badge blue”");
    // Nothing is undone until the edit is sent.
    expect(fake.calls.rewinds).toEqual([]);

    fireEvent.change(box, { target: { value: "Make the badge green" } });
    await act(async () => fireEvent.keyDown(box, { key: "Enter" }));
    // The ledger's second run is where the thread goes back to.
    expect(fake.calls.rewinds).toEqual([{ thread: 1, fromRun: 102 }]);
    expect(fake.calls.starts).toHaveLength(4);
    expect(fake.calls.starts[3]).toMatchObject({ changes: { thread: 1, notes: "Make the badge green" } });
    const said = [...document.querySelectorAll(".umsg")].map((m) => m.textContent);
    expect(said).toEqual(["Add an annual toggle to the pricing cards", "Make the badge green"]);
    expect(document.querySelector(".editing")).toBeNull();
    // What the rewound turns spent still counts against the limit: 0.5 less 0.1, 0.05 and 0.04.
    expect(fake.calls.starts[3].cap).toBeCloseTo(0.31);
  });

  it("puts the box back as it was on Cancel, and says why a rewind failed", async () => {
    const fake = await threeTurns();
    await act(async () => fireEvent.click(screen.getAllByRole("button", { name: "Edit from here" })[1]));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Cancel" })));
    expect(document.querySelector(".editing")).toBeNull();
    expect((screen.getByRole("textbox", { name: "Message" }) as HTMLTextAreaElement).value).toBe("");

    fake.project.rewindError = "This work was committed after that turn, so it can't be rewound past the commit.";
    await act(async () => fireEvent.click(screen.getAllByRole("button", { name: "Edit from here" })[1]));
    await act(async () => fireEvent.keyDown(screen.getByRole("textbox", { name: "Message" }), { key: "Enter" }));
    expect(screen.getByText(/can't be rewound past the commit/)).toBeTruthy();
    // Nothing was sent, and the conversation is as it was.
    expect(fake.calls.starts).toHaveLength(3);
    expect(document.querySelectorAll(".umsg")).toHaveLength(3);
  });

  it("offers no rewind while a run is going", async () => {
    const fake = await threeTurns();
    const box = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(box, { target: { value: "One more" } });
    await act(async () => fireEvent.keyDown(box, { key: "Enter" }));
    expect(screen.queryByRole("button", { name: "Edit from here" })).toBeNull();
    fake.emit(result("ready", 0));
    await act(async () => fake.exit(0));
    expect(screen.getAllByRole("button", { name: "Edit from here" })).toHaveLength(3);
  });

  it("reads a rewound thread back without the turns it went past, still counting their cost", async () => {
    const fake = fakeBridge();
    const call = { at: 0, effort: "medium" as const, inputTokens: 1, outputTokens: 1, cacheWriteTokens: 0, cacheReadTokens: 0, seconds: 1, step: "build", role: "build" as const, model: SONNET };
    const record: LedgerThread = {
      id: 1,
      task: "Add an annual toggle",
      repo: "/work/pricing-page",
      branch: "shoji/thread",
      workdir: "/data/worktrees/thread",
      stack: "balanced",
      startedAt: 0,
      committed: null,
      committedAt: null,
      runs: [
        { id: 1, kind: "task", startedAt: 0, status: "ready", calls: [{ ...call, cost: 0.1 }] },
        { id: 2, kind: "changes", startedAt: 1, status: "ready", ask: "Make it blue", rewoundAt: 5, calls: [{ ...call, cost: 0.05 }] },
        { id: 3, kind: "changes", startedAt: 6, status: "ready", ask: "Make it green", calls: [{ ...call, cost: 0.02 }] },
      ],
    };
    const thread = await reopen(fake.bridge, record, 0.5);
    expect(thread.turns.map((t) => [t.ask, t.entry])).toEqual([
      ["Add an annual toggle", 1],
      ["Make it green", 3],
    ]);
    expect(thread.rewoundSpent).toBeCloseTo(0.05);
    expect(threadCost(thread)).toBeCloseTo(0.17);
  });
});
