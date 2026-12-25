import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { RuntimeEvent, ThreadResult } from "../../runtime/src/events";
import App from "../App";
import type { LedgerThread } from "../bridge";
import { fakeBridge } from "../test/fakeBridge";
import { reopen, savedCap } from "./reopen";
import { threadStatus } from "./ThreadList";
import { ASIDE_MOST } from "./useThread";

const HAIKU = "claude-haiku-5-5";
const SONNET = "claude-sonnet-5-5";

const result = (status: ThreadResult["status"], cost = 0, reason?: string): RuntimeEvent => ({
  type: "result",
  result: {
    status,
    ...(reason && { reason }),
    plan: "",
    diff: "",
    review: "",
    checks: [],
    escalated: false,
    cost,
    costByRole: { scout: cost, plan: 0, build: 0, review: 0 },
  },
});

const answer = (output: string, cost = 0.0012): RuntimeEvent[] => [
  { type: "step", step: "answer", role: "scout", model: HAIKU, status: "running" },
  {
    type: "call",
    call: { role: "scout", model: HAIKU, inputTokens: 9000, outputTokens: 300, cost },
  } as RuntimeEvent,
  { type: "step", step: "answer", role: "scout", model: HAIKU, status: "done", output },
  result("answered", cost),
];

async function startWorking(fake: ReturnType<typeof fakeBridge>) {
  render(<App bridge={fake.bridge} />);
  const task = await screen.findByRole("textbox", { name: "Task" });
  fireEvent.change(task, { target: { value: "Add annual pricing" } });
  await act(async () => {
    fireEvent.keyDown(task, { key: "Enter" });
  });
  fake.emit(
    { type: "step", step: "plan", role: "plan", model: SONNET, status: "running" },
    { type: "step", step: "plan", role: "plan", model: SONNET, status: "done", output: "1. Price cards yearly." },
    { type: "step", step: "build", role: "build", model: SONNET, status: "running" },
  );
}

async function openAsk() {
  fireEvent.click(screen.getByRole("button", { name: "Side panel" }));
  await act(async () => {
    fireEvent.click(await screen.findByRole("tab", { name: "Ask" }));
  });
  return screen.getByRole("textbox", { name: "Ask on the side" });
}

describe("asking on the side", () => {
  beforeEach(() =>
    localStorage.setItem(
      "shoji.prefs",
      JSON.stringify({ repo: "/work/pricing-page", planFirst: false, showCosts: true }),
    ),
  );
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("answers while the run works, without steering it or joining the conversation", async () => {
    const fake = fakeBridge();
    const ledgerThreads = vi.spyOn(fake.bridge, "ledgerThreads");
    const ledgerReads = () => ledgerThreads.mock.calls.length;
    await startWorking(fake);
    const box = await openAsk();
    expect(screen.getByText("Ask on the side")).toBeTruthy();

    fireEvent.change(box, { target: { value: "Which file holds the prices?" } });
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    // A second run on the same thread, as a question on the side, with the plan so far.
    expect(fake.calls.starts).toHaveLength(2);
    expect(fake.calls.starts[1].changes).toMatchObject({
      thread: 1,
      kind: "aside",
      notes: "Which file holds the prices?",
      plan: "1. Price cards yearly.",
    });
    expect(fake.calls.starts[1].cap).toBeLessThanOrEqual(ASIDE_MOST);
    expect(fake.calls.steers).toEqual([]);
    // One at a time.
    expect((screen.getByRole("button", { name: "Ask" }) as HTMLButtonElement).disabled).toBe(true);
    expect(document.querySelector(".asdoing")?.textContent).toBe("Reading the work");

    // The work's events still reach the conversation, and the aside's reach Ask.
    fake.emitTo(1, { type: "tool", step: "build", tool: "edit_file", target: "src/Pricing.tsx" });
    fake.emitTo(2, ...answer("The prices are in `src/prices.ts`."));
    const readsBefore = ledgerReads();
    await act(async () => fake.exitOf(2));

    const pane = document.querySelector(".asides")!;
    expect(pane.textContent).toContain("The prices are in src/prices.ts.");
    expect(pane.querySelector(".asm")?.textContent).toBe("Haiku · $0.0012");
    // What it cost reaches today's spend and the receipt's figures, read again from the ledger as it ends.
    expect(ledgerReads()).toBeGreaterThan(readsBefore);
    // The conversation has only the task, and the run is still at work.
    const conversation = document.querySelector(".tcol")!;
    expect(conversation.textContent).not.toContain("Which file holds the prices?");
    expect(conversation.textContent).not.toContain("src/prices.ts");
    expect(document.querySelector(".st.now")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy();
  });

  it("says why an answer didn't come, and keeps what was asked", async () => {
    const fake = fakeBridge();
    await startWorking(fake);
    const box = await openAsk();
    fireEvent.change(box, { target: { value: "Is the toggle tested?" } });
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    fake.emitTo(2, result("failed", 0, "The answer ran out of turns before it finished."));
    await act(async () => fake.exitOf(2, 1));
    const pane = document.querySelector(".asides")!;
    expect(pane.querySelector(".umsg")?.textContent).toBe("Is the toggle tested?");
    expect(pane.querySelector(".esc")?.textContent).toBe("The answer ran out of turns before it finished.");
    // The box is free again.
    expect((screen.getByRole("textbox", { name: "Ask on the side" }) as HTMLTextAreaElement).value).toBe("");
  });

  it("isn't offered before the thread is in the ledger", () => {
    const fake = fakeBridge();
    fake.bridge.startRun = () => new Promise(() => {});
    return (async () => {
      await startWorking(fake);
      fireEvent.click(screen.getByRole("button", { name: "Side panel" }));
      expect(screen.queryByRole("tab", { name: "Ask" })).toBeNull();
      expect(screen.getByRole("tab", { name: "Code" })).toBeTruthy();
    })();
  });
});

describe("a thread read back with asides", () => {
  const record = (): LedgerThread => ({
    id: 4,
    task: "Add annual pricing",
    repo: "/work/pricing-page",
    branch: "shoji/add-annual-pricing",
    stack: "balanced",
    startedAt: 1,
    runs: [
      { id: 10, kind: "task", startedAt: 1, status: "ready", ask: "Add annual pricing", cap: 1, calls: [] },
      {
        id: 11,
        kind: "aside",
        startedAt: 2,
        status: "answered",
        ask: "Which file holds the prices?",
        cap: ASIDE_MOST,
        calls: [{ at: 2, role: "scout", model: HAIKU, inputTokens: 9000, outputTokens: 300, cost: 0.0012 }],
      },
    ],
  }) as LedgerThread;

  it("keeps them out of the conversation, the thread's place and its limit", async () => {
    const fake = fakeBridge();
    fake.logs[10] = [result("ready")];
    fake.logs[11] = answer("In src/prices.ts.");
    const thread = await reopen(fake.bridge, record(), 2);
    expect(thread.turns.map((t) => t.ask)).toEqual(["Add annual pricing"]);
    expect(thread.asides?.map((a) => a.ask)).toEqual(["Which file holds the prices?"]);
    expect(thread.asides?.[0].exit?.code).toBe(0);
    // Ready stays ready, and the limit is the work's, not the aside's small one.
    expect(threadStatus(record())).toBe("Ready to accept");
    expect(savedCap(record())).toBe(1);
    const slivers = [0.0011, 0.0022, 0.0033].map((cost, id) => ({ ...record().runs[0], id, cap: undefined, calls: [{ ...record().runs[0].calls[0], cost }] }));
    const last = { ...record().runs[0], id: 9, cap: 0.1 - 0.0011 - 0.0022 - 0.0033, calls: [] };
    expect(savedCap({ ...record(), runs: [...slivers, last] })).toBe(0.1);
  });
});
