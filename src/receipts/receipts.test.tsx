import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { applyFound } from "../../runtime/src/models";
import { ollamaModel } from "../../runtime/src/found";
import { cardOf } from "./card";
import App from "../App";
import type { LedgerCall, LedgerRun, LedgerThread } from "../bridge";
import { fakeBridge } from "../test/fakeBridge";
import {
  dailySpend,
  firstTry,
  isWork,
  reworked,
  monthOf,
  oneModelCost,
  outcome,
  priceAs,
  projectSpend,
  receipt,
  summarize,
  threadSpend,
  toCsv,
} from "./receipts";
import { formatCost } from "../thread/fold";

const OCT = new Date(2026, 9, 20, 14, 5).getTime();
const SEP = new Date(2026, 8, 12, 9, 30).getTime();

function call(step: string, role: string, model: string, tokens: Partial<LedgerCall> = {}): LedgerCall {
  const c = {
    at: OCT,
    step,
    role,
    model,
    effort: "medium",
    inputTokens: 1000,
    outputTokens: 500,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    seconds: 1,
    ...tokens,
  } as LedgerCall;
  return {
    ...c,
    cost:
      c.model in { "claude-opus-5-5": 1, "claude-sonnet-5-5": 1, "claude-haiku-5-5": 1 }
        ? priceAs(c.model as never, c)
        : 0.01,
  };
}

function run(kind: LedgerRun["kind"], status: LedgerRun["status"], calls: LedgerCall[]): LedgerRun {
  return { id: Math.random(), kind, startedAt: OCT, status, calls };
}

function thread(id: number, task: string, runs: LedgerRun[], extra: Partial<LedgerThread> = {}): LedgerThread {
  return {
    id,
    task,
    repo: "/work/pricing-page",
    branch: `shoji/t${id}`,
    stack: "balanced",
    startedAt: OCT,
    committed: null,
    committedAt: null,
    runs,
    ...extra,
  };
}

const routed = () => [
  call("scout", "scout", "claude-haiku-5-5"),
  call("plan", "plan", "claude-opus-5-5"),
  call("build", "build", "claude-sonnet-5-5"),
  call("build", "build", "claude-sonnet-5-5"),
  call("review", "review", "claude-haiku-5-5"),
];

describe("receipts", () => {
  it("prices the same tokens on another model", () => {
    const c = call("plan", "plan", "claude-haiku-5-5", {
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
      cacheWriteTokens: 1_000_000,
      cacheReadTokens: 1_000_000,
    });
    // Opus: $4 in, $20 out, $5 to write the cache, $0.20 to read it.
    expect(priceAs("claude-opus-5-5", c)).toBeCloseTo(29.2);
  });

  it("estimates a routed thread against its stack's Plan model", () => {
    const t = thread(1, "Add a toggle", [run("task", "ready", routed())]);
    // Five calls of 1,000 in and 500 out on Opus: 5 × ($0.004 + $0.01).
    expect(oneModelCost(t)).toBeCloseTo(0.07);
    expect(oneModelCost({ ...t, stack: "haiku" })).toBeCloseTo(5 * (0.0001 + 0.00025));
  });

  it("sums a month: spend, the saving, cost per accepted task and first-try accept", () => {
    const threads = [
      thread(1, "First try", [run("task", "ready", routed())], { committed: "a1" }),
      thread(2, "After changes", [run("task", "ready", routed()), run("changes", "ready", routed())], {
        committed: "b2",
      }),
      thread(3, "Abandoned", [run("task", "needs-work", routed())]),
      thread(4, "Last month", [run("task", "ready", routed())], { startedAt: SEP, committed: "c3" }),
    ];
    const s = summarize(threads, monthOf(OCT));
    const spentPerRun = routed().reduce((sum, c) => sum + c.cost, 0);
    expect(s.threads.map((t) => t.id)).toEqual([1, 2, 3]);
    expect(s.spent).toBeCloseTo(4 * spentPerRun);
    expect(s.saved).toBeCloseTo(4 * (0.07 - spentPerRun));
    expect(s.perAccepted).toBeCloseTo((4 * spentPerRun) / 2);
    // The third still waits for the person, so it hasn't come out either way.
    expect([s.firstTries, s.settled, s.firstTry]).toEqual([1, 2, 0.5]);
    const thrown = summarize([...threads, { ...threads[2], id: 5, discardedAt: OCT }], monthOf(OCT));
    expect([thrown.firstTries, thrown.settled]).toEqual([1, 3]);
    expect(firstTry(threads[1])).toBe(false);
  });

  it("doesn't count picking the work up where it stopped as a request for changes", () => {
    const pickedUp = (ask: string) => ({ ...run("changes", "ready", routed()), ask });
    const t = thread(1, "Add a toggle", [
      run("task", "stopped", routed()),
      pickedUp("Keep going"),
      pickedUp("Pick up where it stopped"),
      pickedUp("Carry on with Ollama"),
    ], { committed: "a1" });
    expect(t.runs.filter(reworked)).toHaveLength(0);
    expect(firstTry(t)).toBe(true);
    expect(reworked(pickedUp("Make it blue"))).toBe(true);
  });

  it("counts trials and project notes as spend, but not as work to accept", () => {
    const threads = [
      thread(1, "First try", [run("task", "ready", routed())], { committed: "a1" }),
      thread(2, "Review on Sonnet 5.5", [run("trial", "ready", routed())], { branch: "" }),
      thread(3, "Project notes", [run("notes", "ready", [call("notes", "scout", "claude-haiku-5-5")])], {
        branch: "",
      }),
    ];
    const s = summarize(threads, monthOf(OCT));
    expect([s.trials, s.notes, s.firstTry]).toEqual([1, 1, 1]);
    expect(s.spent).toBeCloseTo(2 * routed().reduce((sum, c) => sum + c.cost, 0) + threads[2].runs[0].calls[0].cost);
    expect(outcome(threads[2])).toBe("Notes written");
  });

  it("counts a stack test as spend, but not as work, a project or a thread to reopen", () => {
    const test = (id: number, status: "ready" | "failed" | null) =>
      thread(id, "Stack test", [run("test", status, [call("test", "scout", "claude-haiku-5-5")])], {
        branch: "",
        repo: "",
      });
    const threads = [thread(1, "First try", [run("task", "ready", routed())], { committed: "a1" }), test(2, "ready")];
    const s = summarize(threads, monthOf(OCT));
    expect([s.tests, s.firstTry, s.threads.length]).toEqual([1, 1, 2]);
    expect(s.spent).toBeCloseTo(routed().reduce((sum, c) => sum + c.cost, 0) + threads[1].runs[0].calls[0].cost);
    expect(s.saved).toBeCloseTo(summarize(threads.slice(0, 1), monthOf(OCT)).saved);
    expect([isWork(threads[0]), isWork(threads[1])]).toEqual([true, false]);
    expect([outcome(test(2, "ready")), outcome(test(2, "failed")), outcome(test(2, null))]).toEqual([
      "All answered",
      "Not all answered",
      "Running",
    ]);
  });

  it("writes a receipt line per step and model, in order", () => {
    const t = thread(1, "Add a toggle", [
      run("task", "ready", routed()),
      run("changes", "ready", [call("changes", "build", "claude-sonnet-5-5")]),
    ]);
    const r = receipt(t);
    expect(r.lines.map((l) => [l.step, l.model])).toEqual([
      ["scout", "claude-haiku-5-5"],
      ["plan", "claude-opus-5-5"],
      ["build", "claude-sonnet-5-5"],
      ["review", "claude-haiku-5-5"],
      ["changes", "claude-sonnet-5-5"],
    ]);
    expect(r.lines[2].cost).toBeCloseTo(2 * 0.007);
    expect(r.tokensIn).toBe(6000);
    expect(r.tokensOut).toBe(3000);
  });

  it("gathers a lead's turns on one line, where it first spoke", () => {
    const t = thread(1, "Greet Shoji", [
      run("task", "ready", [
        call("lead", "scout", "claude-haiku-5-5"),
        call("build", "build", "claude-sonnet-5-5"),
        call("lead", "scout", "claude-haiku-5-5"),
        call("review", "review", "claude-haiku-5-5"),
        call("lead", "scout", "claude-haiku-5-5"),
      ]),
    ]);
    const r = receipt(t);
    expect(r.lines.map((l) => l.step)).toEqual(["lead", "build", "review"]);
    expect(r.lines[0].cost).toBeCloseTo(3 * r.lines[2].cost);
    expect(cardOf(t).lines[0][0]).toBe("Lead · Haiku 5.5");
  });

  it("gathers several builders' calls on a line for each model, under Build", () => {
    const t = thread(1, "Cache the rates", [
      run("task", "ready", [
        call("part-1", "build", "claude-sonnet-5-6"),
        call("part-2", "build", "claude-haiku-5-5"),
        call("part-1", "build", "claude-sonnet-5-6"),
        call("part-3", "build", "claude-sonnet-5-6"),
        call("join", "build", "claude-sonnet-5-6"),
        call("review", "review", "claude-haiku-5-5"),
      ]),
    ]);
    expect(receipt(t).lines.map((l) => [l.step, l.model])).toEqual([
      ["build", "claude-sonnet-5-6"],
      ["build", "claude-haiku-5-5"],
      ["join", "claude-sonnet-5-6"],
      ["review", "claude-haiku-5-5"],
    ]);
  });

  it("sums each day of the month by when its calls were made, and each project", () => {
    const early = new Date(2026, 9, 3, 23, 50).getTime();
    const threads = [
      thread(1, "A", [
        run("task", "ready", [{ ...call("plan", "plan", "x"), at: early }, call("build", "build", "x")]),
      ]),
      thread(2, "B", [run("task", "ready", [call("build", "build", "x")])], { repo: "/work/docs" }),
      thread(3, "C", [run("task", "ready", [{ ...call("build", "build", "x"), at: SEP }])], { startedAt: SEP }),
    ];
    const days = dailySpend(threads, "2026-10");
    expect(days).toHaveLength(31);
    expect(days[2]).toBeCloseTo(0.01);
    expect(days[19]).toBeCloseTo(0.02);
    expect(days.reduce((a, b) => a + b)).toBeCloseTo(0.03);
    expect(dailySpend(threads, "2026-09")).toHaveLength(30);
    expect(projectSpend(threads, "2026-10").map((p) => [p.repo, +p.spent.toFixed(2)])).toEqual([
      ["/work/pricing-page", 0.02],
      ["/work/docs", 0.01],
    ]);
  });

  it("names how a thread ended", () => {
    expect(outcome(thread(1, "t", [run("task", "ready", [])], { committed: "a1" }))).toBe("Committed");
    expect(outcome(thread(1, "t", [run("task", "ready", [])]))).toBe("Ready to accept");
    expect(outcome(thread(1, "t", [run("task", "ready", [])], { discardedAt: 1 }))).toBe("Not accepted");
    expect(outcome(thread(1, "t", [run("task", "stopped", [])]))).toBe("Stopped");
    expect(outcome(thread(1, "t", [run("task", null, [])]))).toBe("Running");
    expect(outcome(thread(1, "Project notes", [run("notes", "stopped", [])]))).toBe("Stopped");
  });

  it("exports one CSV row per thread, quoting what needs it", () => {
    const csv = toCsv([thread(1, 'Say "hi", then\nwave', [run("task", "ready", routed())], { committed: "a1" })]);
    const [header, row] = csv.trimEnd().split("\n");
    expect(header).toBe(
      "started,task,project,branch,stack,outcome,commit,requests for changes,cost,one-model estimate,one model",
    );
    expect(row).toContain('"Say ""hi"", then"');
    expect(row).toContain(",Committed,a1,0,");
    expect(row.endsWith(",0.0700,Opus 5.5")).toBe(true);
  });
});

describe("the Receipts view", () => {
  afterEach(cleanup);

  async function openReceipts(threads: LedgerThread[]) {
    const fake = fakeBridge();
    fake.ledger.push(...threads);
    render(<App bridge={fake.bridge} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Receipts" }));
    });
    return fake;
  }

  it("shows the month's figures and a receipt for the chosen thread", async () => {
    await openReceipts([
      thread(2, "Escape closes the box", [run("task", "ready", routed())], { committed: "b2c3d4e" }),
      thread(1, "Add formatCost tests", [run("task", "stopped", [call("scout", "scout", "claude-haiku-5-5")])]),
    ]);
    expect(screen.getByText("October 2026")).toBeTruthy();
    expect(screen.getByText("Saved")).toBeTruthy();
    expect(screen.getByText("An estimate, against every step on Opus 5.5")).toBeTruthy();
    expect(screen.getByText("50%")).toBeTruthy();
    expect(screen.getByText("1 of 2 settled threads, with no request for changes")).toBeTruthy();

    const pane = screen.getByRole("complementary", { name: "Receipt" });
    expect(within(pane).getByText("Escape closes the box")).toBeTruthy();
    expect(within(pane).getByText(/Committed as b2c3d4e/)).toBeTruthy();

    fireEvent.click(screen.getByRole("row", { name: /Add formatCost tests/ }));
    expect(within(pane).getByText("Add formatCost tests")).toBeTruthy();
    expect(within(pane).getByText("Stopped")).toBeTruthy();
    expect(within(pane).getByText("Scout")).toBeTruthy();
  });

  it("says a step on a ChatGPT plan or on this computer charged nothing, in place of dollars", async () => {
    const free = (c: LedgerCall) => ({ ...c, cost: 0 });
    await openReceipts([
      thread(1, "Run it on the plan", [
        run("task", "ready", [
          free(call("plan", "plan", "chatgpt/gpt-5.5")),
          free(call("build", "build", "ollama/gemma4:31b")),
        ]),
      ]),
    ]);
    const pane = screen.getByRole("complementary", { name: "Receipt" });
    expect(within(pane).getByText("On your ChatGPT plan")).toBeTruthy();
    expect(within(pane).getByText("On this computer")).toBeTruthy();
  });

  it("shows each day's spend, and one project at a time when there are several", async () => {
    await openReceipts([
      thread(2, "Fix the docs nav", [run("task", "ready", [call("build", "build", "x")])], { repo: "/work/docs" }),
      thread(1, "Escape closes the box", [run("task", "ready", routed())]),
    ]);
    const chart = screen.getByRole("list", { name: "What each day of October 2026 cost" });
    expect(within(chart).getAllByRole("listitem")).toHaveLength(31);
    expect(within(chart).getByRole("listitem", { name: /^20 Oct: \$0\.\d+$/ })).toBeTruthy();

    const projects = screen.getByRole("navigation", { name: "Projects" });
    expect(
      within(projects)
        .getAllByRole("button")
        .map((b) => b.querySelector("b")!.textContent),
    ).toEqual(["All projects", "pricing-page", "docs"]);
    expect(screen.getAllByRole("row")).toHaveLength(3);
    fireEvent.click(within(projects).getByRole("button", { name: /^docs/ }));
    expect(screen.getAllByRole("row").map((r) => r.textContent)).toEqual([
      "ThreadStartedModelsOutcomeCost",
      expect.stringMatching(/^Fix the docs nav/),
    ]);
    expect(within(screen.getByRole("complementary", { name: "Receipt" })).getByText("Fix the docs nav")).toBeTruthy();
  });

  it("lists one day's threads when its bar is pressed, and the month's again when it's let go", async () => {
    const OTHER = new Date(2026, 9, 12, 9).getTime();
    await openReceipts([
      thread(2, "On the 20th", [run("task", "ready", routed())]),
      thread(1, "On the 12th", [run("task", "ready", routed().map((c) => ({ ...c, at: OTHER })))], { startedAt: OTHER }),
    ]);
    const tasks = () => screen.getAllByRole("row").slice(1).map((r) => r.querySelector(".task")!.textContent);
    expect(tasks()).toEqual(["On the 20th", "On the 12th"]);
    fireEvent.click(screen.getByRole("button", { name: /^Only 12 Oct/ }));
    expect(tasks()).toEqual(["On the 12th"]);
    expect(within(screen.getByRole("complementary", { name: "Receipt" })).getByText("On the 12th")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show the whole month" }));
    expect(tasks()).toEqual(["On the 20th", "On the 12th"]);
  });

  it("totals each week, and lists one week's threads when it's pressed", async () => {
    const at = (day: number) => new Date(2026, 9, day, 9).getTime();
    const on = (day: number) => ({ startedAt: at(day) });
    const calls = (day: number) => routed().map((c) => ({ ...c, at: at(day) }));
    await openReceipts([
      thread(3, "On the 20th", [run("task", "ready", calls(20))], on(20)),
      thread(2, "On the 13th", [run("task", "ready", calls(13))], on(13)),
      thread(1, "On the 12th", [run("task", "ready", calls(12))], on(12)),
    ]);
    const tasks = () => screen.getAllByRole("row").slice(1).map((r) => r.querySelector(".task")!.textContent);
    // October 2026 begins on a Thursday and ends on a Saturday.
    const weeks = within(screen.getByRole("list", { name: "What each week of October 2026 cost" })).getAllByRole("listitem");
    expect(weeks.map((w) => w.querySelector("span")!.textContent)).toEqual(["1–4", "5–11", "12–18", "19–25", "26–31"]);
    const spent = threadSpend(thread(1, "x", [run("task", "ready", calls(12))]));
    expect(weeks[2].querySelector("b")!.textContent).toBe(formatCost(spent * 2));
    fireEvent.click(within(weeks[2]).getByRole("button"));
    expect(tasks()).toEqual(["On the 13th", "On the 12th"]);
    fireEvent.click(within(weeks[2]).getByRole("button"));
    expect(tasks()).toHaveLength(3);
  });

  it("lists the dearest first when Cost is pressed, and the cheapest on a second press", async () => {
    const dear = routed().map((c) => ({ ...c, cost: 1 }));
    await openReceipts([
      thread(2, "Cheap", [run("task", "ready", routed())]),
      thread(1, "Dear", [run("task", "ready", dear)]),
      thread(0, "Free", [run("task", "failed", [])]),
    ]);
    const tasks = () => screen.getAllByRole("row").slice(1).map((r) => r.querySelector(".task")!.textContent);
    const cost = () => screen.getByRole("columnheader", { name: "Cost" });
    expect(tasks()).toEqual(["Cheap", "Dear", "Free"]);
    fireEvent.click(within(cost()).getByRole("button"));
    expect(tasks()).toEqual(["Dear", "Cheap", "Free"]);
    expect(cost().getAttribute("aria-sort")).toBe("descending");
    fireEvent.click(within(cost()).getByRole("button"));
    expect(tasks()).toEqual(["Free", "Cheap", "Dear"]);
  });

  it("says when a thread never reached a model", async () => {
    await openReceipts([thread(1, "Rename x to y", [run("task", "failed", [])])]);
    const pane = screen.getByRole("complementary", { name: "Receipt" });
    expect(within(pane).getByText("No model was called.")).toBeTruthy();
    expect(within(pane).queryByText("Tokens in and out")).toBeNull();
  });

  it("steps between months that have threads", async () => {
    await openReceipts([
      thread(2, "This month", [run("task", "ready", routed())]),
      thread(1, "Last month", [run("task", "ready", routed())], { startedAt: SEP }),
    ]);
    expect(screen.getByRole("button", { name: "Later month" })).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("button", { name: "Earlier month" }));
    expect(screen.getByText("September 2026")).toBeTruthy();
    expect(screen.getByRole("row", { name: /Last month/ })).toBeTruthy();
    expect(screen.queryByRole("row", { name: /This month/ })).toBeNull();
  });

  it("exports the month as CSV", async () => {
    const fake = await openReceipts([thread(1, "Add a toggle", [run("task", "ready", routed())])]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    });
    expect(fake.calls.exports[0].name).toBe("shoji-receipts-2026-10.csv");
    expect(fake.calls.exports[0].contents).toContain("Add a toggle");
    expect(screen.getByText("Saved shoji-receipts-2026-10.csv")).toBeTruthy();
  });

  it("says what Receipts will hold before any thread has run", async () => {
    await openReceipts([]);
    expect(screen.getByText("No receipts yet")).toBeTruthy();
  });

  describe("free work", () => {
    const LOCAL = "ollama/gemma4:31b";
    const checked = JSON.stringify({
      scout: { model: LOCAL, effort: "low" },
      plan: { model: LOCAL, effort: "medium" },
      build: { model: LOCAL, effort: "medium" },
      review: { model: "claude-haiku-5-5", effort: "low" },
    });
    const free = (c: LedgerCall) => ({ ...c, cost: 0 });
    const work = () =>
      thread(
        3,
        "Fix the basket total",
        [
          run("task", "ready", [
            free(call("scout", "scout", LOCAL)),
            free(call("plan", "plan", LOCAL)),
            free(call("build", "build", LOCAL)),
            call("review", "review", "claude-haiku-5-5"),
          ]),
        ],
        { stack: checked, committed: "c3d4e5f" },
      );

    afterEach(() => {
      applyFound("ollama", {});
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    it("is compared with what Claude's Balanced stack would have charged", () => {
      applyFound("ollama", Object.fromEntries([ollamaModel("gemma4:31b")]));
      const t = work();
      expect(receipt(t).baselineName).toBe("Claude");
      const [scout, plan, build, review] = t.runs[0].calls;
      expect(oneModelCost(t)).toBeCloseTo(
        priceAs("claude-haiku-5-5", scout) +
          priceAs("claude-opus-5-5", plan) +
          priceAs("claude-sonnet-5-5", build) +
          priceAs("claude-haiku-5-5", review),
      );
      expect(cardOf(t)).toMatchObject({
        title: "Fix the basket total",
        meta: "pricing-page · Committed",
        lines: [
          ["Scout · gemma4:31b", "On this computer"],
          ["Plan · gemma4:31b", "On this computer"],
          ["Build · gemma4:31b", "On this computer"],
          ["Review · Haiku 5.5", "<$0.001"],
        ],
        compared: ["On Claude, estimated", `$${oneModelCost(t).toFixed(3)}`],
      });
    });

    it("says so on the receipt, and copies the receipt as a picture drawn here", async () => {
      // Shoji keeps the Ollama models it has found, so older threads keep their names while Ollama is closed.
      localStorage.setItem("shoji.ollama", JSON.stringify(["gemma4:31b"]));
      await openReceipts([work()]);
      const pane = screen.getByRole("complementary", { name: "Receipt" });
      expect(within(pane).getByText("On Claude, estimated")).toBeTruthy();
      expect(screen.getByText("An estimate, against every step on Claude's Balanced stack")).toBeTruthy();

      const drawn: string[] = [];
      const context = new Proxy({} as Record<string, unknown>, {
        get: (target, name) =>
          name === "measureText"
            ? (text: string) => ({ width: text.length * 10 })
            : name === "fillText"
              ? (text: string) => drawn.push(text)
              : name in target
                ? target[name as string]
                : () => {},
        set: (target, name, value) => {
          target[name as string] = value;
          return true;
        },
      });
      vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
      vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(new Blob(["png"])));
      const write = vi.fn(async () => {});
      vi.stubGlobal("navigator", { ...navigator, clipboard: { write } });
      vi.stubGlobal(
        "ClipboardItem",
        class {
          constructor(readonly items: Record<string, Blob>) {}
        },
      );

      await act(async () => {
        fireEvent.click(within(pane).getByRole("button", { name: "Copy as image" }));
      });
      expect(write).toHaveBeenCalledTimes(1);
      expect(within(pane).getByText("Copied as an image")).toBeTruthy();
      expect(drawn).toContain("Fix the basket total");
      expect(drawn).toContain("On Claude, estimated");
    });
  });
});
