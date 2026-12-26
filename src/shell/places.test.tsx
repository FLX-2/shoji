import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import App from "../App";
import type { LedgerThread } from "../bridge";
import { SETTINGS_ROWS } from "../settings/find";
import { fakeBridge } from "../test/fakeBridge";
import { dayWords } from "../thread/ThreadList";
import { found, type SearchItem } from "./Search";

const thread = (id: number, task: string, status: LedgerThread["runs"][number]["status"], more: Partial<LedgerThread> = {}): LedgerThread => ({
  id,
  task,
  repo: "/work/pricing-page",
  branch: `shoji/thread-${id}`,
  workdir: `/data/worktrees/thread-${id}`,
  stack: "balanced",
  startedAt: Date.now() - id * 1000,
  committed: null,
  committedAt: null,
  runs: [{ id: id * 10, kind: "task", startedAt: Date.now() - id * 1000, status, calls: [] }],
  ...more,
});

async function launch(...threads: LedgerThread[]) {
  const fake = fakeBridge();
  fake.ledger.push(...threads);
  await act(async () => void render(<App bridge={fake.bridge} />));
  return fake;
}

const press = async (key: string, more: Partial<KeyboardEventInit> = {}, on: Element | Window = window) =>
  act(async () => void fireEvent.keyDown(on, { key, ...more }));
const click = async (el: Element) =>
  act(async () => {
    (el as HTMLElement).focus();
    fireEvent.click(el);
  });
const button = (name: string | RegExp) => screen.getAllByRole("button", { name })[0]!;
const row = (name: RegExp) => within(screen.getByRole("navigation", { name: "Threads" })).getAllByRole("button", { name })[0]!;
const box = (name = "Message") => screen.getByRole("textbox", { name });

describe("going from place to place", () => {
  beforeEach(() => localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", planFirst: false })));
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("starts with the cursor in Home's box, and puts it in a new thread's", async () => {
    await launch(thread(1, "Fix the footer", "needs-work"));
    expect(document.activeElement).toBe(box("Task"));
    await click(row(/^Fix the footer/));
    await press("n", { ctrlKey: true });
    expect(document.activeElement).toBe(box("Task"));
  });

  it("gives the focus back when Search or a menu closes, and lands it where Search went", async () => {
    await launch(thread(1, "Fix the footer", "needs-work"));
    await click(row(/^Fix the footer/));
    await click(button("Thread actions"));
    await press("Escape", {}, document.activeElement!);
    expect(document.activeElement).toBe(button("Thread actions"));

    await press("k", { ctrlKey: true });
    const search = screen.getByRole("combobox");
    await press("Tab", {}, search);
    expect(document.activeElement).toBe(search);
    await press("Escape", {}, search);
    expect(document.activeElement).toBe(button("Thread actions"));

    await press("k", { ctrlKey: true });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "budget daily" } });
    await press("Enter", {}, screen.getByRole("combobox"));
    expect(screen.getByRole("heading", { level: 1, name: "Spending" })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("spinbutton", { name: /^Daily limit/ }));
    await press("Escape", {}, window);
    expect(document.activeElement).toBe(box());
  });

  it("keeps a thread's side panel and its view while the person is elsewhere", async () => {
    const fake = fakeBridge();
    fake.ledger.push(thread(1, "Fix the footer", "needs-work"), thread(2, "Add a FAQ", "ready"));
    await act(async () => void render(<App bridge={fake.bridge} />));
    await click(row(/^Fix the footer/));
    await press("3", { ctrlKey: true });
    expect(screen.getByRole("tab", { name: "Preview" }).getAttribute("aria-selected")).toBe("true");
    await click(button("Receipts"));
    await click(row(/^Add a FAQ/));
    expect(screen.queryByRole("complementary", { name: "Side panel" })).toBeNull();
    await click(row(/^Fix the footer/));
    expect(screen.getByRole("tab", { name: "Preview" }).getAttribute("aria-selected")).toBe("true");
  });

  it("keeps the steps a person opened, and leaves a written field before Settings on Esc", async () => {
    const fake = fakeBridge();
    for (const id of [1, 2]) {
      fake.ledger.push(thread(id, id === 1 ? "Fix the footer" : "Add a FAQ", "ready"));
      fake.logs[id * 10] = [
        { type: "step", step: "build", role: "build", model: "claude-haiku-5-5", status: "running" },
        { type: "step", step: "build", role: "build", model: "claude-haiku-5-5", status: "done", output: "Done." },
        { type: "result", result: { status: "ready", plan: "1. Fix it.", diff: "", review: "VERDICT: APPROVE", checks: [], escalated: false, cost: 0.1, costByRole: { scout: 0, plan: 0, build: 0.1, review: 0 } } },
      ];
    }
    await act(async () => void render(<App bridge={fake.bridge} />));
    await click(row(/Fix the footer/));
    const steps = () => document.querySelector<HTMLButtonElement>(".route")!;
    expect(steps().getAttribute("aria-expanded")).toBe("false");
    await click(steps());
    await click(button("Receipts"));
    await click(row(/Fix the footer/));
    expect(steps().getAttribute("aria-expanded")).toBe("true");
    await click(row(/Add a FAQ/));
    expect(steps().getAttribute("aria-expanded")).toBe("false");

    await click(button("Settings"));
    await click(button("Tools and commands"));
    const box = screen.getByRole("textbox", { name: /^MCP servers/ });
    box.focus();
    fireEvent.change(box, { target: { value: "{" } });
    await press("Escape", {}, box);
    expect(document.activeElement).toBe(button("Tools and commands"));
    await press("Escape", {}, document.activeElement!);
    expect(screen.queryByRole("button", { name: "Tools and commands" })).toBeNull();
  });

  it("keeps Stack's picks that aren't saved", async () => {
    await launch();
    await click(button("Stack"));
    await click(screen.getAllByRole("radio").find((r) => r.getAttribute("aria-checked") === "false")!);
    const said = document.querySelector(".savebar")!.textContent;
    await click(button("Agents"));
    await click(button("Stack"));
    expect(document.querySelector(".savebar")!.textContent).toBe(said);
  });

  it("goes from a receipt to its thread, and from Agents to its changes", async () => {
    const fake = await launch(thread(1, "Fix the footer", "needs-work"));
    fake.project.diff = "diff --git a/a.css b/a.css\n--- a/a.css\n+++ b/a.css\n@@ -1 +1 @@\n-a\n+b\n";
    await click(button("Receipts"));
    await click(button("Open the thread"));
    expect(screen.getByRole("heading", { level: 1, name: "Fix the footer" })).toBeTruthy();
    expect(screen.queryByRole("complementary", { name: "Side panel" })).toBeNull();
    await click(button("Agents"));
    await click(button("See what to fix"));
    expect(screen.getByRole("navigation", { name: "Changed files" })).toBeTruthy();
  });

  it("keeps what's half written in the side panel: a file, a comment and a question", async () => {
    const fake = await launch(thread(1, "Fix the footer", "needs-work"));
    fake.project.diff = "diff --git a/a.css b/a.css\n--- a/a.css\n+++ b/a.css\n@@ -1 +1 @@\n-a\n+b\n";
    fake.project.contents["a.css"] = "b";
    await click(row(/^Fix the footer/));
    await click(button("See changes"));
    await click(button("Comment on line 1"));
    fireEvent.change(box("Comment on line 1"), { target: { value: "Say why" } });
    await click(button("Edit"));
    fireEvent.change(box("Edit a.css"), { target: { value: "half an edit" } });
    expect(document.querySelector(".fl")!.textContent).toContain("Not saved");
    await press("5", { ctrlKey: true });
    fireEvent.change(box("Ask on the side"), { target: { value: "Is the" } });
    await click(button("Receipts"));
    await click(row(/^Fix the footer/));
    expect((box("Ask on the side") as HTMLTextAreaElement).value).toBe("Is the");
    await press("2", { ctrlKey: true });
    expect((box("Edit a.css") as HTMLTextAreaElement).value).toBe("half an edit");
    await click(within(screen.getByRole("region", { name: "a.css" })).getByRole("button", { name: "Cancel" }));
    // Dropping an edit asks first, since nothing brings it back.
    expect((box("Edit a.css") as HTMLTextAreaElement).value).toBe("half an edit");
    await click(button("Drop it"));
    expect((box("Comment on line 1") as HTMLTextAreaElement).value).toBe("Say why");
  });

  it("doesn't accept while an edit isn't saved, and shows which", async () => {
    const fake = await launch(thread(1, "Fix the footer", "ready"));
    fake.project.diff = "diff --git a/a.css b/a.css\n--- a/a.css\n+++ b/a.css\n@@ -1 +1 @@\n-a\n+b\n";
    fake.project.contents["a.css"] = "b";
    await click(row(/^Fix the footer/));
    await click(button("See changes"));
    await click(button("Edit"));
    fireEvent.change(box("Edit a.css"), { target: { value: "mine" } });
    // One filled button at a time: while the file is edited, that's Save.
    expect(button("Save").className).toContain("solid");
    expect(button("Accept and commit").className).not.toContain("solid");
    await click(button("Accept and commit"));
    expect(screen.getByText("Save your edit to a.css first, or cancel it.")).toBeTruthy();
    expect(fake.calls.commits).toHaveLength(0);
    await click(button("Save"));
    expect(screen.queryByText(/Save your edit/)).toBeNull();
    // What had the focus went with the editor, so it's on the file's own first button.
    await act(async () => void (await new Promise((r) => setTimeout(r, 60))));
    expect(document.activeElement!.outerHTML).toBe(button("Edit").outerHTML);
  });

  it("asks again before an edit replaces a file that has changed since", async () => {
    const fake = await launch(thread(1, "Fix the footer", "needs-work"));
    fake.project.diff = "diff --git a/a.css b/a.css\n--- a/a.css\n+++ b/a.css\n@@ -1 +1 @@\n-a\n+b\n";
    fake.project.contents["a.css"] = "b";
    await click(row(/^Fix the footer/));
    await click(button("See changes"));
    await click(button("Edit"));
    fireEvent.change(box("Edit a.css"), { target: { value: "mine" } });
    // Esc doesn't throw it away.
    await press("Escape", {}, box("Edit a.css"));
    expect((box("Edit a.css") as HTMLTextAreaElement).value).toBe("mine");
    fake.project.contents["a.css"] = "theirs";
    await click(button("Save"));
    expect(screen.getByText(/has changed since you started/)).toBeTruthy();
    expect(fake.project.contents["a.css"]).toBe("theirs");
    await click(button("Save"));
    expect(fake.project.contents["a.css"]).toBe("mine");
  });

  it("goes from Code's tab into the changed files with ↓, and along the panel's tabs with →", async () => {
    const fake = await launch(thread(1, "Fix the footer", "needs-work"));
    fake.project.diff = "diff --git a/a.css b/a.css\n--- a/a.css\n+++ b/a.css\n@@ -1 +1 @@\n-a\n+b\n";
    await click(row(/^Fix the footer/));
    await press("2", { ctrlKey: true });
    await press("ArrowDown", {}, document.activeElement!);
    expect(document.activeElement!.classList.contains("fl")).toBe(true);
    screen.getByRole("tab", { name: /^Code/ }).focus();
    await press("ArrowRight", {}, document.activeElement!);
    expect(screen.getByRole("tab", { name: "Preview" }).getAttribute("aria-selected")).toBe("true");
  });

  it("puts the cursor in the box from a New thread button, and on the first card and the preset from Search", async () => {
    await launch(thread(1, "Fix the footer", "needs-work"));
    await click(button("New thread"));
    expect(document.activeElement).toBe(box("Task"));
    for (const [word, at] of [["agents", "Fix the footer"], ["review model", "Balanced"]]) {
      await press("k", { ctrlKey: true });
      fireEvent.change(screen.getByRole("combobox"), { target: { value: word } });
      await press("Enter", {}, screen.getByRole("combobox"));
      expect(document.activeElement!.textContent).toBe(at);
    }
  });

  it("opens a committed thread's Code on its branch, not on nothing", async () => {
    const fake = await launch(thread(1, "Fix the footer", "ready", { committed: "abc1234", committedAt: Date.now() }));
    fake.project.scopes = { turn: false, commits: [{ sha: "a".repeat(40), short: "aaaaaaa", subject: "Fix the footer", at: 1 }] };
    fake.project.scoped = { branch: "diff --git a/a.css b/a.css\n--- a/a.css\n+++ b/a.css\n@@ -1 +1 @@\n-a\n+b\n" };
    await click(row(/^Fix the footer/));
    await click(button("See changes"));
    expect(screen.getByRole("radio", { name: "Branch" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("navigation", { name: "Changed files" }).textContent).toContain("a.css");
  });

  it("shows the sidebar again from the title bar, and every project when a thread of another is opened", async () => {
    localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", listProject: "/work/pricing-page" }));
    await launch(thread(1, "Fix the footer", "needs-work"), thread(2, "Write docs", "ready", { repo: "/work/docs" }));
    await click(button("Hide the sidebar"));
    expect(screen.queryByRole("navigation", { name: "Threads" })).toBeNull();
    await click(button("Show the sidebar"));
    expect(screen.queryByRole("button", { name: /^Write docs/ })).toBeNull();
    await press("k", { ctrlKey: true });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "write docs" } });
    await press("Enter", {}, screen.getByRole("combobox"));
    expect(row(/^Write docs/).getAttribute("aria-current")).toBe("true");
  });

  it("goes to the next thread that needs the person in a project the list leaves out", async () => {
    localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/docs", planFirst: false, listProject: "/work/docs" }));
    await launch(thread(1, "Fix the footer", "needs-work"), thread(2, "Tidy the guide", "ready", { repo: "/work/docs", committed: "abc" }));
    expect(within(screen.getByRole("navigation", { name: "Threads" })).queryByRole("button", { name: /^Fix the footer/ })).toBeNull();
    await press("A", { ctrlKey: true, shiftKey: true });
    expect(screen.getByRole("heading", { name: "Fix the footer" })).toBeTruthy();
    expect(row(/Fix the footer/).getAttribute("aria-current")).toBe("true");
  });

  it("is one stop for Tab in the list and in the tabs, with the arrows inside", async () => {
    await launch(thread(1, "Fix the footer", "needs-work"), thread(2, "Add a FAQ", "ready"));
    await click(row(/^Add a FAQ/));
    const rows = [...document.querySelectorAll<HTMLElement>(".tlist button[data-row]")];
    expect(rows.map((r) => r.tabIndex)).toEqual([-1, 0]);
    await press("ArrowRight", {}, rows[1]);
    expect(document.activeElement).toBe(button('More for "Add a FAQ"'));
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.tabIndex)).toEqual([-1, 0]);
    tabs[1].focus();
    await press("ArrowLeft", {}, tabs[1]);
    expect(document.activeElement).toBe(tabs[0]);
  });
});

describe("what Search finds", () => {
  const item = (group: string, label: string, more: Partial<SearchItem> = {}): SearchItem => ({ id: label, group, label, run: () => {}, ...more });

  it("finds by other words, puts a name before them, and says what it left out", () => {
    const items = [
      item("Actions", "Larger text", { terms: "limit" }),
      ...Array.from({ length: 9 }, (_, i) => item("Threads", `Thread ${i}`)),
      item("Settings", "Daily limit", { terms: "budget" }),
    ];
    expect(found(items, "limit").items.map((i) => i.label)).toEqual(["Daily limit", "Larger text"]);
    expect(found(items, "budget").items.map((i) => i.label)).toEqual(["Daily limit"]);
    expect(found(items, "").more).toEqual(new Map([["Threads", 3]]));
    expect(found(items, "thread").items).toHaveLength(9);
    // A word of its own beats the same letters somewhere in a path.
    const code = [item("Projects", "teashop", { detail: "/Users/sam/Code/teashop" }), item("Settings", "Side panel", { terms: "code preview" })];
    expect(found(code, "code").items.map((i) => i.label)).toEqual(["Side panel", "teashop"]);
    // A question's small words are passed over, and receipts wait for their word.
    expect(found(items, "what is the budget").items.map((i) => i.label)).toEqual(["Daily limit"]);
    const receipt = item("Receipts", "Thread 1", { detail: "Receipt · $0.17", needs: "receipts" });
    expect(found([...items, receipt], "thread 1").items).not.toContain(receipt);
    expect(found([...items, receipt], "thread 1 receipt").items).toEqual([receipt]);
  });

  it("knows a thread's day in the words people use", () => {
    const friday = new Date(2026, 11, 25, 12);
    const on = (day: number) => dayWords(new Date(2026, 11, day, 9).getTime(), friday);
    expect(on(25)).toMatch(/^today .*Friday/);
    expect(on(24)).toMatch(/^yesterday .*Thursday/);
    expect(on(21)).not.toMatch(/last week/);
    expect(on(20)).toMatch(/last week Sunday/);
    expect(on(14)).toMatch(/last week .*December/);
    expect(on(13)).not.toMatch(/last week/);
  });

  it("names every setting as its page does", async () => {
    await launch();
    await click(button("Settings"));
    const pages = { look: "Look", interface: "Interface", models: "Models and keys", spending: "Spending", threads: "How threads run", tools: "Tools and commands", data: "Data", shortcuts: "Shortcuts" };
    for (const [page, name] of Object.entries(pages)) {
      await click(within(screen.getByRole("navigation", { name: "Settings pages" })).getByRole("button", { name }));
      const onPage = [...document.querySelectorAll(".srow b")].map((b) => b.textContent!);
      const named = SETTINGS_ROWS.filter((r) => r.page === page).map((r) => r.label);
      for (const label of named) expect(onPage.some((b) => b.startsWith(label)), `${label} on ${name}`).toBe(true);
      // And the other way: a row added to a page is findable too. Stack is a place of its own.
      if (page !== "shortcuts")
        for (const b of onPage) expect(b === "Stack" || named.some((label) => b.startsWith(label)), `${b} in find.ts`).toBe(true);
    }
  });
});
