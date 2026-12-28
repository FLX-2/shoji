import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import App from "../App";
import type { LedgerThread } from "../bridge";
import { fakeBridge } from "../test/fakeBridge";

const thread = (id: number, task: string): LedgerThread => ({
  id,
  task,
  repo: "/work/pricing-page",
  branch: `shoji/thread-${id}`,
  workdir: `/data/worktrees/thread-${id}`,
  stack: "balanced",
  startedAt: Date.now() - id * 1000,
  committed: null,
  committedAt: null,
  runs: [{ id: id * 10, kind: "task", startedAt: Date.now(), status: "needs-work", calls: [] }],
});

const list = () => screen.getByRole("navigation", { name: "Threads" });
const open = async (task: string) =>
  act(async () => {
    fireEvent.click(within(list()).getAllByRole("button", { name: new RegExp(`^${task}`) })[0]!);
  });
const split = async () =>
  act(async () => {
    fireEvent.keyDown(window, { key: "\\", ctrlKey: true });
  });
const sides = () => [...document.querySelectorAll<HTMLElement>(".tside[data-at]")];
const names = () => sides().map((s) => s.getAttribute("aria-label"));
const here = () => document.querySelector(".tside[data-on]")?.getAttribute("aria-label");

async function launch(...threads: LedgerThread[]) {
  const fake = fakeBridge();
  fake.ledger.push(...threads);
  await act(async () => {
    render(<App bridge={fake.bridge} />);
  });
  return fake;
}

describe("two threads side by side", () => {
  beforeEach(() => {
    localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", planFirst: false }));
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("puts the next tab beside the thread on show, and puts it away again", async () => {
    await launch(thread(1, "Fix the footer"), thread(2, "Add a FAQ"));
    await open("Add a FAQ");
    await open("Fix the footer");
    expect(sides()).toHaveLength(0);

    await split();
    expect(names()).toEqual(["Fix the footer", "Add a FAQ"]);
    expect(here()).toBe("Add a FAQ");
    // What's typed next goes to the thread whose name is lit.
    expect(sides()[1]!.contains(document.activeElement)).toBe(true);

    // The other side goes, and the one the person is at has the page.
    await split();
    expect(sides()).toHaveLength(0);
    expect(document.querySelectorAll(".convo")).toHaveLength(1);
  });

  it("follows the person from side to side, and sends what's written to that thread", async () => {
    const fake = await launch(thread(1, "Fix the footer"), thread(2, "Add a FAQ"));
    await open("Add a FAQ");
    await open("Fix the footer");
    await split();
    const left = within(sides()[0]!);
    const box = left.getByRole("textbox", { name: "Message" });
    await act(async () => fireEvent.focus(box));
    expect(here()).toBe("Fix the footer");
    expect(names()).toEqual(["Fix the footer", "Add a FAQ"]);

    await act(async () => fireEvent.change(box, { target: { value: "Make the links larger" } }));
    await act(async () => fireEvent.keyDown(box, { key: "Enter" }));
    expect(fake.calls.starts).toHaveLength(1);
    expect(JSON.stringify(fake.calls.starts[0])).toContain("thread-1");
    expect(within(sides()[0]!).getByText("Make the links larger")).toBeTruthy();
    expect(within(sides()[1]!).queryByText("Make the links larger")).toBeNull();
  });

  it("closes a side and keeps its tab, and says so when there's nothing to put beside", async () => {
    await launch(thread(1, "Fix the footer"), thread(2, "Add a FAQ"));
    await open("Add a FAQ");
    await split();
    expect(screen.getByText(/Open another thread/)).toBeTruthy();
    await open("Fix the footer");
    await split();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /^Close this side, “Fix the footer”/ })));
    expect(sides()).toHaveLength(0);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(expect.arrayContaining([expect.stringContaining("Fix the footer"), expect.stringContaining("Add a FAQ")]));
  });
});
