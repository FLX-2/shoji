import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { STACKS } from "../../runtime/src/stack";
import App from "../App";
import type { LedgerCall, LedgerRun, LedgerThread } from "../bridge";
import { fakeBridge } from "../test/fakeBridge";
import { alike, priceLine, priceSays, quantile, routePrice, taskPrice } from "./price";

const SONNET = "claude-sonnet-5-5";
const OPUS = "claude-opus-5-5";

/** A call whose output is priced on its role's model in the balanced stack. */
function call(role: LedgerCall["role"], model: string, outputTokens: number): LedgerCall {
  return {
    at: 0,
    step: role,
    role,
    model,
    effort: "medium",
    inputTokens: 0,
    outputTokens,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    cost: 0,
    seconds: 1,
  };
}

/** A finished thread: its task run built `buildTokens` on Sonnet ($10/M), after a plan unless it was quick. */
function thread(id: number, task: string, buildTokens: number, opts: { quick?: boolean; later?: LedgerRun[] } = {}): LedgerThread {
  return {
    id,
    task,
    repo: "/work/pricing-page",
    branch: `shoji/${id}`,
    stack: "balanced",
    startedAt: id,
    committed: null,
    committedAt: null,
    runs: [
      {
        id: id * 10,
        kind: "task",
        startedAt: id,
        status: "ready",
        calls: [...(opts.quick ? [] : [call("plan", OPUS, 0)]), call("build", SONNET, buildTokens)],
      },
      ...(opts.later ?? []),
    ],
  };
}

describe("the price before Send", () => {
  it("reads quantiles between the values either side", () => {
    expect(quantile([1, 2, 3], 0.25)).toBe(1.5);
    expect(quantile([1, 2, 3, 4], 0.75)).toBe(3.25);
    expect(quantile([5], 0.25)).toBe(5);
  });

  it("finds tasks alike by the words that say what they're about", () => {
    expect(alike("Add a yearly price to the pricing cards", "Show the yearly price on each pricing card")).toBeGreaterThan(0.2);
    expect(alike("Add a yearly price to the pricing cards", "Fix the flaky login test")).toBe(0);
    expect(alike("", "anything")).toBe(0);
  });

  it("reads tasks like this one when there are enough, and recent ones when there aren't", () => {
    const history = [
      thread(1, "Add a yearly price to the pricing cards", 10_000),
      thread(2, "Show the yearly price on each pricing card", 12_000),
      thread(3, "Yearly price badge on the pricing cards", 14_000),
      thread(4, "Rewrite the checkout flow", 90_000),
      thread(5, "Migrate the database to Postgres", 100_000),
      thread(6, "Move auth into its own service", 110_000),
    ];
    const like = taskPrice(history, STACKS.balanced, "Put the yearly price on the pricing cards")!;
    expect(like).toMatchObject({ from: 3, like: true });
    expect([like.low, like.high].map((n) => Number(n.toFixed(3)))).toEqual([0.11, 0.13]);

    const recent = taskPrice(history, STACKS.balanced, "Add dark mode")!;
    expect(recent).toMatchObject({ from: 6, like: false });
  });

  it("prices a quick change from quick changes, once there are enough of them", () => {
    const history = [
      thread(1, "a", 50_000),
      thread(2, "b", 60_000),
      thread(3, "c", 70_000),
      thread(4, "d", 1_000, { quick: true }),
      thread(5, "e", 2_000, { quick: true }),
    ];
    // Two quick ones aren't enough, so it reads them all.
    expect(taskPrice(history, STACKS.balanced, "x", true)!.from).toBe(5);
    history.push(thread(6, "f", 3_000, { quick: true }));
    const quick = taskPrice(history, STACKS.balanced, "x", true)!;
    expect(quick.from).toBe(3);
    expect(quick.high).toBeLessThan(0.05);
  });

  it("prices a request for changes from the person's past ones", () => {
    const changes = (id: number, tokens: number): LedgerRun => ({
      id,
      kind: "changes",
      startedAt: id,
      status: "ready",
      calls: [call("build", SONNET, tokens)],
    });
    const history = [
      thread(1, "a", 50_000, { later: [changes(11, 2_000)] }),
      thread(2, "b", 50_000, { later: [changes(21, 4_000), changes(22, 6_000)] }),
    ];
    const p = routePrice(history, STACKS.balanced, "change")!;
    expect([p.low, p.high].map((n) => Number(n.toFixed(3)))).toEqual([0.03, 0.05]);
    expect(routePrice(history, STACKS.balanced, "review")).toBeNull();
  });

  it("says the range and the most the limit allows, or only the most", () => {
    const p = { low: 0.034, high: 0.112, from: 6, like: true };
    expect(priceLine(p, 0.5)).toBe("$0.034–$0.11 · at most $0.50");
    expect(priceLine({ ...p, high: 0.0341 }, 0.5)).toBe("about $0.034 · at most $0.50");
    expect(priceLine(null, 0.5)).toBe("at most $0.50");
    expect(priceSays(p, 0.5)).toBe(
      "The middle half of what 6 of your tasks most like this one cost, priced on the models this would run on. Shoji stops the thread before any call that could take it past $0.50.",
    );
  });
});

describe("the price in a thread's box", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("prices a request for changes from past ones, up to what's left of the thread's limit", async () => {
    localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", planFirst: false }));
    const fake = fakeBridge();
    const changes = (id: number, tokens: number): LedgerRun => ({
      id,
      kind: "changes",
      startedAt: id,
      status: "ready",
      calls: [call("build", SONNET, tokens)],
    });
    fake.ledger.push(thread(91, "old", 1, { later: [changes(911, 2_000), changes(912, 4_000), changes(913, 6_000)] }));
    render(<App bridge={fake.bridge} />);
    const task = await screen.findByRole("textbox", { name: "Task" });
    fireEvent.change(task, { target: { value: "Add an annual toggle" } });
    await act(async () => {
      fireEvent.keyDown(task, { key: "Enter" });
    });
    fake.emit(
      { type: "call", call: { ...call("build", SONNET, 1), cost: 0.1, step: "build" } },
      {
        type: "result",
        result: {
          status: "ready",
          plan: "1. Add it.",
          diff: "",
          review: "VERDICT: APPROVE",
          checks: [],
          escalated: false,
          cost: 0.1,
          costByRole: { scout: 0, plan: 0, build: 0.1, review: 0 },
        },
      },
    );
    fake.exit(0);
    const box = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(box, { target: { value: "Make the badge smaller" } });
    expect(document.querySelector(".composer .est")?.textContent).toBe("$0.030–$0.050 · at most $0.40");
  });
});
