import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { RuntimeEvent, ThreadResult } from "../../runtime/src/events";
import App from "../App";
import type { LedgerThread, Pull } from "../bridge";
import { fakeBridge } from "../test/fakeBridge";
import { fixAsk, fixNotes, mergeable, pullLine, pullNews } from "./pull";

const HEAD = "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678";

const pull = (change: Partial<Pull> = {}): Pull => ({
  number: 12,
  url: "https://github.com/bob/app/pull/12",
  state: "open",
  head: HEAD,
  checks: [
    { name: "test", state: "running", url: "https://github.com/bob/app/actions/runs/1/job/7", job: 7 },
    { name: "Vercel", state: "passed", url: "https://vercel.com/x", job: null },
  ],
  said: [],
  ...change,
});

const failing = (head = HEAD): Pull =>
  pull({
    head,
    checks: [
      { name: "test", state: "failed", url: "https://github.com/bob/app/actions/runs/1/job/7", job: 7 },
      { name: "Vercel", state: "passed", url: null, job: null },
    ],
    said: [
      {
        id: "r501",
        author: "dev-ray",
        body: "Use the plans' own prices here.",
        path: "src/PricingCards.tsx",
        line: 14,
        url: null,
        changes: false,
      },
    ],
  });

describe("what a pull request says", () => {
  it("sums it up in a few words, marking only how things came out", () => {
    expect(pullLine(pull(), pullNews(pull(), []))).toEqual([{ text: "1 check running" }]);
    expect(pullLine(failing(), pullNews(failing(), []))).toEqual([
      { text: "test failed", mark: "bad" },
      { text: "1 new comment" },
    ]);
    const green = pull({ checks: [{ name: "test", state: "passed", url: null, job: null }] });
    expect(pullLine(green, pullNews(green, []))).toEqual([{ text: "Checks passed", mark: "good" }]);
    expect(pullLine(pull({ state: "merged" }), pullNews(pull(), []))).toEqual([{ text: "Merged", mark: "good" }]);
    // A cancelled run is skipped: nothing broke, so nothing is said about it.
    const skipped = pull({ checks: [{ name: "mac", state: "skipped", url: null, job: null }] });
    expect(pullLine(skipped, pullNews(skipped, []))).toEqual([{ text: "No checks" }]);
  });

  it("counts a failure as new again once the work moves to a new commit", () => {
    const seen = [`test@${HEAD}`, "r501"];
    expect(pullNews(failing(), seen)).toEqual({ failed: [], said: [] });
    expect(pullNews(failing("ffff"), seen).failed.map((c) => c.name)).toEqual(["test"]);
  });

  it("merges only when nothing runs, fails or waits for an answer", () => {
    const green = pull({ checks: [{ name: "test", state: "passed", url: null, job: null }] });
    expect(mergeable(green, pullNews(green, []))).toBe(true);
    expect(mergeable(pull(), pullNews(pull(), []))).toBe(false);
    const said = { ...green, said: failing().said };
    expect(mergeable(said, pullNews(said, []))).toBe(false);
    expect(mergeable(said, pullNews(said, ["r501"]))).toBe(true);
  });

  it("hands Build each failure's log and each comment where it was left", () => {
    const news = pullNews(failing(), []);
    expect(fixAsk(news)).toBe("Fix the failed check test and answer 1 comment on the pull request");
    const notes = fixNotes(news, { test: "FAIL src/basket.test.js\nExpected 3, got 2" });
    expect(notes).toContain('The check "test" failed. The end of its log:\n\n```\nFAIL src/basket.test.js');
    expect(notes).toContain("dev-ray wrote on src/PricingCards.tsx, line 14:\n\nUse the plans' own prices here.");
    expect(fixNotes({ failed: news.failed, said: [] }, {})).toContain("Its log isn't available here");
  });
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

const committed = (): LedgerThread => ({
  id: 1,
  task: "Add an annual toggle to the pricing cards",
  repo: "/work/pricing-page",
  branch: "shoji/thread",
  stack: "balanced",
  startedAt: 0,
  committed: "a1b2c3d",
  committedAt: 0,
  runs: [{ id: 1, kind: "task", startedAt: 0, status: "ready", calls: [] }],
});

describe("a pull request after Push", () => {
  beforeEach(() =>
    localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", cap: 0.5, planFirst: false })),
  );
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  async function committedThread(fake = fakeBridge()) {
    render(<App bridge={fake.bridge} />);
    const task = await screen.findByRole("textbox", { name: "Task" });
    fireEvent.change(task, { target: { value: "Add an annual toggle to the pricing cards" } });
    await act(async () => fireEvent.keyDown(task, { key: "Enter" }));
    fake.project.diff = "diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-a\n+b\n";
    fake.emit(result("ready", 0.12));
    await act(async () => fake.exit(0));
    fake.ledger.push(committed());
    await act(async () => fireEvent.click(await screen.findByRole("button", { name: "Accept and commit" })));
    return fake;
  }

  it("opens the pull request on Push and follows its checks", async () => {
    const fake = await committedThread();
    fake.github.pull = pull();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Push and open PR" })));
    // The thread's title goes with the push, so gh can open the pull request with it.
    expect(fake.calls.pushes[0].title).toBe("Add an annual toggle to the pricing cards");
    expect(document.querySelector(".review .done")?.textContent).toBe("Pull request #12 · 1 check running");
    // While a check runs there's nothing to press: no Push again, no Merge.
    expect(screen.queryByRole("button", { name: /^Push/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Merge pull request/ })).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Pull request #12" })));
    expect(fake.calls.revealed).toContain("https://github.com/bob/app/pull/12");
  });

  it("doesn't push with the second half of a double press on Accept and commit", async () => {
    const fake = await committedThread();
    fake.github.pull = pull();
    const push = screen.getByRole("button", { name: "Push and open PR" });
    await act(async () => fireEvent.click(push, { detail: 2 }));
    await act(async () => fireEvent.keyDown(document.body, { key: "Enter", ctrlKey: true }));
    expect(fake.calls.pushes).toHaveLength(0);

    // A moment later the press is meant for it.
    await act(async () => new Promise((done) => setTimeout(done, 550)));
    await act(async () => fireEvent.click(push, { detail: 1 }));
    expect(fake.calls.pushes).toHaveLength(1);
  });

  it("turns a failed check and a comment into a fix on the person's press, then pushes the fix", async () => {
    const fake = await committedThread();
    fake.github.pull = failing();
    fake.github.logs[7] = "FAIL src/basket.test.js\nExpected 3, got 2";
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Push and open PR" })));
    expect(document.querySelector(".review .done")?.textContent).toBe(
      "Pull request #12 · test failed, 1 new comment",
    );
    // Nothing runs until the person asks: a fix spends.
    expect(fake.calls.starts).toHaveLength(1);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Fix it" })));
    expect(fake.calls.starts).toHaveLength(2);
    const notes = (fake.calls.starts[1] as { changes: { notes: string } }).changes.notes;
    expect(notes).toContain("FAIL src/basket.test.js");
    expect(notes).toContain("dev-ray wrote on src/PricingCards.tsx, line 14");
    expect(screen.getByText("Fix the failed check test and answer 1 comment on the pull request")).toBeTruthy();

    fake.project.diff = "diff --git a/b.ts b/b.ts\n--- a/b.ts\n+++ b/b.ts\n@@ -1 +1 @@\n-a\n+b\n";
    fake.emit(result("ready", 0.05));
    await act(async () => fake.exit(0));
    // Accepting the fix pushes it to the same pull request in one press.
    fake.github.pull = pull({ head: "a1b2c3d00000", checks: [{ name: "test", state: "running", url: null, job: 7 }] });
    await act(async () => fireEvent.click(await screen.findByRole("button", { name: "Commit and push to #12" })));
    expect(fake.calls.commits).toHaveLength(2);
    expect(fake.calls.pushes).toHaveLength(2);
    expect(document.querySelector(".review .done")?.textContent).toBe("Pull request #12 · 1 check running");
    expect(screen.queryByRole("button", { name: /^Push/ })).toBeNull();
  });

  it("merges on the person's press once its checks pass", async () => {
    const fake = await committedThread();
    fake.github.pull = pull({ checks: [{ name: "test", state: "passed", url: null, job: 7 }] });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Push and open PR" })));
    expect(document.querySelector(".review .done")?.textContent).toBe("Pull request #12 · Checks passed");
    expect(fake.calls.merges).toEqual([]);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /^Merge pull request/ })));
    expect(fake.calls.merges).toEqual([{ repo: "/work/pricing-page", number: 12 }]);
    expect(document.querySelector(".review .done")?.textContent).toBe("Pull request #12 · Merged");
    expect(screen.queryByRole("button", { name: /^Merge pull request/ })).toBeNull();
    // The thread says so from then on, after Shoji stops following the pull request.
    expect(document.querySelector(".stage")?.textContent).toBe("Merged");
    expect(JSON.parse(localStorage.getItem("shoji.merged")!)).toHaveLength(1);
  });

  it("says why GitHub wouldn't merge", async () => {
    const fake = await committedThread();
    fake.github.pull = pull({ checks: [{ name: "test", state: "passed", url: null, job: 7 }] });
    fake.github.mergeError = "GitHub won't merge it yet: a required check or review is missing.";
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Push and open PR" })));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /^Merge pull request/ })));
    expect(screen.getByText(/GitHub won't merge it yet/)).toBeTruthy();
  });

  it("pushes as before, with no pull request line, when gh isn't there", async () => {
    const fake = await committedThread();
    fake.github.error = "Shoji follows pull requests through GitHub's gh.";
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Push and open PR" })));
    expect(document.querySelector(".review .done")?.textContent).toBe("Pushed shoji/thread to origin");
  });
});
