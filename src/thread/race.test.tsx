import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { RuntimeEvent } from "../../runtime/src/events";
import { STACKS } from "../../runtime/src/stack";
import App from "../App";
import { ReceiptsView } from "../receipts/ReceiptsView";
import type { LedgerThread } from "../bridge";
import { tierStack } from "../stack/tier";
import { fakeBridge } from "../test/fakeBridge";
import { decide, outcomeLine, raceHint, raceLabel, raceTiers, type Race, type Standing } from "./race";

const SONNET = "claude-sonnet-5-5";
const ledgerCall = {
  at: 0,
  effort: "medium" as const,
  inputTokens: 1,
  outputTokens: 1,
  cacheWriteTokens: 0,
  cacheReadTokens: 0,
  seconds: 1,
};

describe("a race", () => {
  it("runs every tier from Draft up to the one chosen", () => {
    expect(raceTiers("draft", STACKS.balanced)).toEqual([]);
    expect(raceTiers("balanced", STACKS.balanced)).toEqual(["draft", "balanced"]);
    expect(raceTiers("max", STACKS.balanced)).toEqual(["draft", "balanced", "max"]);
    expect(raceLabel(raceTiers("balanced", STACKS.balanced))).toBe("Race Draft and Standard");
    expect(raceLabel(raceTiers("max", STACKS.balanced))).toBe("Race all three");
  });

  it("leaves out a quality that would run the same models as a higher one", () => {
    // One model takes every step, and nothing cheaper is on the same plan.
    const seat = STACKS.haiku.plan;
    const one = { scout: seat, plan: seat, build: seat, review: seat };
    expect(raceTiers("max", one)).toEqual([]);
    expect(raceTiers("max", STACKS.opus)).toEqual(["draft", "max"]);
  });

  const at = (draft: Partial<Standing>, balanced: Partial<Standing>, max?: Partial<Standing>): Standing[] => [
    { tier: "draft", thread: 1, state: "running", cost: 0, ...draft },
    { tier: "balanced", thread: 2, state: "running", cost: 0, ...balanced },
    ...(max ? [{ tier: "max" as const, thread: 3, state: "running" as const, cost: 0, ...max }] : []),
  ];

  it("waits while an entrant still running could come in cheaper", () => {
    expect(decide(at({}, {}))).toBeNull();
    expect(decide(at({ state: "passed", cost: 0.05 }, { cost: 0.03 }))).toBeNull();
    // Nothing has passed, and one still runs: it may yet.
    expect(decide(at({ state: "not passed", cost: 0.02 }, { cost: 0.09 }))).toBeNull();
  });

  it("is won by the cheapest to pass, and stops the ones that have already spent more", () => {
    expect(decide(at({ state: "passed", cost: 0.03 }, { cost: 0.05 }, { cost: 0.01 }))).toBeNull();
    expect(decide(at({ state: "passed", cost: 0.03 }, { cost: 0.05 }, { cost: 0.04 }))).toEqual({
      result: {
        winner: "draft",
        costs: { draft: 0.03, balanced: 0.05, max: 0.04 },
        passed: ["draft"],
        stopped: ["balanced", "max"],
      },
      stop: [2, 3],
    });
    // A pricier tier can still win, when it passes for less.
    expect(decide(at({ state: "passed", cost: 0.06 }, { state: "passed", cost: 0.04 }))?.result.winner).toBe("balanced");
    // Equal costs go to the cheaper tier.
    expect(decide(at({ state: "passed", cost: 0.04 }, { state: "passed", cost: 0.04 }))?.result.winner).toBe("draft");
    expect(decide(at({ state: "not passed", cost: 0.02 }, { state: "stopped", cost: 0.01 }))?.result.winner).toBeNull();
  });

  it("says how it went, and what the win saved", () => {
    const result = { winner: "draft" as const, costs: { draft: 0.03, balanced: 0.11 }, passed: ["draft" as const, "balanced" as const], stopped: [] };
    expect(outcomeLine(result)).toBe("Draft won. It passed for $0.030, $0.080 less than Standard.");
    expect(outcomeLine({ ...result, passed: ["draft"], stopped: ["balanced"] })).toBe("Draft won. It passed for $0.030.");
    expect(outcomeLine({ ...result, winner: null, passed: [] })).toBe("No tier passed its checks and review.");
  });

  it("tells the next race which tier has been winning in the project", () => {
    const race = (winner: Race["entrants"][number]["tier"] | null, repo = "/work/pricing-page"): Race => ({
      id: String(Math.random()),
      repo,
      task: "t",
      at: 0,
      entrants: [],
      result: { winner, costs: {}, passed: [], stopped: [] },
    });
    expect(raceHint([race("draft")], "/work/pricing-page")).toBeNull();
    expect(raceHint([race("draft"), race("draft"), race("balanced"), race("draft", "/work/other")], "/work/pricing-page")).toBe(
      "Draft won 2 of 3 races in this project",
    );
  });
});

describe("racing a task", () => {
  beforeEach(() => {
    localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", planFirst: true }));
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  const call = (cost: number): RuntimeEvent => ({
    type: "call",
    call: { ...ledgerCall, step: "build", role: "build", model: SONNET, cost },
  });
  const ready = (cost: number): RuntimeEvent => ({
    type: "result",
    result: {
      status: "ready",
      plan: "1. Add a billing toggle.",
      diff: "",
      review: "VERDICT: APPROVE",
      checks: [{ command: "pnpm test", ok: true, output: "" }],
      escalated: false,
      cost,
      costByRole: { scout: 0, plan: 0, build: cost, review: 0 },
    },
  });
  const record = (id: number, status: LedgerThread["runs"][number]["status"], cost: number): LedgerThread => ({
    id,
    task: "Add an annual toggle to the pricing cards",
    repo: "/work/pricing-page",
    branch: `shoji/thread-${id}`,
    workdir: `/data/worktrees/thread-${id}`,
    stack: "balanced",
    startedAt: id,
    committed: null,
    committedAt: null,
    runs: [{ id, kind: "task", startedAt: id, status, calls: [{ ...ledgerCall, step: "build", role: "build", model: SONNET, cost }] }],
  });

  async function startRace() {
    const fake = fakeBridge();
    render(<App bridge={fake.bridge} />);
    const task = await screen.findByRole("textbox", { name: "Task" });
    fireEvent.change(task, { target: { value: "Add an annual toggle to the pricing cards" } });
    fireEvent.click(screen.getByRole("button", { name: "More for this task" }));
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: /^Race Draft and Standard/ }));
    // Before Send, the most both threads can spend together: each has a limit of its own.
    expect(document.querySelector(".est")?.textContent).toBe("at most $1.00");
    // A race runs the full route on each tier, so there's no pausing after the plan.
    fireEvent.click(screen.getByRole("button", { name: "More for this task" }));
    expect(screen.queryByRole("menuitemcheckbox", { name: /Check the plan first/ })).toBeNull();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    // The race stays said in the box, and a press there takes it back.
    expect(screen.getByRole("button", { name: /^Race Draft and Standard/ })).toBeTruthy();
    await act(async () => {
      fireEvent.keyDown(task, { key: "Enter" });
    });
    return fake;
  }

  it("starts the task on each tier at once, and shows the one chosen", async () => {
    const fake = await startRace();
    expect(fake.calls.starts.map((s) => [s.stack, s.planOnly])).toEqual([
      [tierStack(STACKS.balanced, "draft"), undefined],
      [STACKS.balanced, undefined],
    ]);
    const race = screen.getByRole("radiogroup", { name: "Race" });
    expect(Array.from(race.querySelectorAll("button")).map((b) => [b.getAttribute("aria-label"), b.getAttribute("aria-checked")])).toEqual([
      ["Draft, running, $0.00", "false"],
      ["Standard, running, $0.00", "true"],
    ]);
    expect(JSON.parse(localStorage.getItem("shoji.prefs")!).races[0].entrants).toEqual([
      { tier: "draft", thread: 1 },
      { tier: "balanced", thread: 2 },
    ]);
  });

  it("tells the race's threads apart on Agents, where they share a title", async () => {
    const fake = await startRace();
    fake.ledger.push(record(1, null, 0), record(2, null, 0));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Agents" }));
    });
    const cards = [...document.querySelectorAll(".agents article")].map((c) => c.querySelector("footer .meta")?.textContent);
    expect(cards.sort()).toEqual(["Draft", "Standard"]);
  });

  it("is won by Draft once it passes for less than Standard has spent, and Standard is stopped", async () => {
    const fake = await startRace();
    fake.emitTo(2, call(0.05));
    fake.emitTo(1, call(0.03), ready(0.03));
    fake.ledger.push(record(1, "ready", 0.03), record(2, null, 0.05));
    await act(async () => {
      fake.exitOf(1);
    });
    expect(fake.calls.stoppedRuns).toEqual([2]);
    expect(screen.getByText("Draft won. It passed for $0.030.")).toBeTruthy();
    // Standard is on show, and says who stopped it and why.
    await act(async () => {
      fake.exitOf(2);
    });
    expect(screen.getByText(/^Shoji stopped this thread: Draft passed for less than this one had already spent/)).toBeTruthy();
    const result = JSON.parse(localStorage.getItem("shoji.prefs")!).races[0].result;
    expect(result).toEqual({ winner: "draft", costs: { draft: 0.03, balanced: 0.05 }, passed: ["draft"], stopped: ["balanced"] });
  });

  it("waits for a pricier tier that's still cheaper so far", async () => {
    const fake = await startRace();
    fake.emitTo(2, call(0.01));
    fake.emitTo(1, call(0.03), ready(0.03));
    fake.ledger.push(record(1, "ready", 0.03), record(2, null, 0.01));
    await act(async () => {
      fake.exitOf(1);
    });
    expect(fake.calls.stoppedRuns).toEqual([]);
    expect(screen.getByText("The cheapest to pass its checks and review wins.")).toBeTruthy();
  });
});

describe("a raced thread's receipt", () => {
  afterEach(cleanup);

  it("lists each tier's cost and outcome, and what the race cost in all", async () => {
    const fake = fakeBridge();
    fake.ledger.push({
      id: 7,
      task: "Add an annual toggle",
      repo: "/work/pricing-page",
      branch: "shoji/a",
      stack: "balanced",
      startedAt: Date.now(),
      committed: null,
      committedAt: null,
      runs: [{ id: 7, kind: "task", startedAt: Date.now(), status: "ready", calls: [{ ...ledgerCall, step: "build", role: "build", model: SONNET, cost: 0.03 }] }],
    });
    const race: Race = {
      id: "r",
      repo: "/work/pricing-page",
      task: "Add an annual toggle",
      at: 0,
      entrants: [
        { tier: "draft", thread: 7 },
        { tier: "balanced", thread: 8 },
      ],
      result: { winner: "draft", costs: { draft: 0.03, balanced: 0.05 }, passed: ["draft"], stopped: ["balanced"] },
    };
    render(<ReceiptsView bridge={fake.bridge} open={7} races={[race]} />);
    const lines = await screen.findByRole("list", { name: "Race" });
    expect(Array.from(lines.querySelectorAll("li")).map((li) => li.textContent)).toEqual([
      "Draft · won$0.030",
      "Standard · stopped$0.050",
      "The race in all$0.080",
    ]);
    expect(screen.getByText("Draft won. It passed for $0.030.")).toBeTruthy();
  });
});
