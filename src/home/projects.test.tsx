import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { RuntimeEvent } from "../../runtime/src/events";
import { STACKS } from "../../runtime/src/stack";
import App from "../App";
import type { LedgerThread } from "../bridge";
import { fakeBridge } from "../test/fakeBridge";
import { startersIn } from "./starters";

const thread = (id: number, task: string, repo: string): LedgerThread => ({
  id,
  task,
  repo,
  branch: `shoji/thread-${id}`,
  workdir: `/data/worktrees/thread-${id}`,
  stack: "balanced",
  startedAt: Date.now() - id * 60_000,
  committed: null,
  committedAt: null,
  runs: [{ id: id * 10, kind: "task", startedAt: Date.now(), status: "needs-work", calls: [] }],
});

const needsWork: RuntimeEvent[] = [
  {
    type: "result",
    result: {
      status: "needs-work",
      plan: "1. Add faq.html.",
      diff: "",
      review: "",
      checks: [],
      escalated: false,
      cost: 0.01,
      costByRole: { scout: 0.01, plan: 0, build: 0, review: 0 },
    },
  },
];

const prefs = () => JSON.parse(localStorage.getItem("shoji.prefs")!);
const click = async (el: HTMLElement) =>
  act(async () => {
    fireEvent.click(el);
  });

async function launch(saved: object, ...threads: LedgerThread[]) {
  localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", planFirst: false, ...saved }));
  const fake = fakeBridge();
  fake.ledger.push(...threads);
  for (const t of threads) fake.logs[t.id * 10] = needsWork;
  await act(async () => {
    render(<App bridge={fake.bridge} />);
  });
  return fake;
}

describe("projects", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("picks a known project from the composer's project chip", async () => {
    await launch({}, thread(1, "Fix the build", "/work/docs-site"), thread(2, "Add a FAQ", "/work/pricing-page"));
    const chip = screen.getByRole("button", { name: "pricing-page" });
    expect(chip.getAttribute("aria-haspopup")).toBe("menu");
    await click(chip);
    expect([...screen.getByRole("menu").querySelectorAll("button")].map((m) => m.textContent)).toEqual([
      "docs-site1 needs you",
      "pricing-page",
      "Open another folder…",
      "Show in folder",
      "Remove from the list…",
    ]);
    expect(screen.getByRole("menuitemradio", { checked: true }).textContent).toBe("pricing-page");
    await click(screen.getByRole("menuitemradio", { name: /^docs-site/ }));
    expect(prefs().repo).toBe("/work/docs-site");
    // The sidebar's filter says how each project stands too.
    await click(screen.getByRole("button", { name: "Show threads of" }));
    expect([...screen.getByRole("menu").querySelectorAll("button")].map((m) => m.textContent)).toEqual([
      "All projects",
      "docs-site1 needs you",
      "pricing-page1 needs you",
    ]);
    expect(screen.getByRole("menuitemradio", { checked: true }).textContent).toBe("All projects");
  });

  it("removes a project from the list, with an undo, and keeps its threads", async () => {
    const fake = await launch(
      {},
      thread(1, "Fix the build", "/work/docs-site"),
      thread(2, "Add a FAQ", "/work/pricing-page"),
      thread(3, "Old post", "/work/blog"),
    );
    const chip = () => screen.getByRole("button", { name: "pricing-page" });
    const names = () => [...screen.getByRole("menu").querySelectorAll("button")].map((m) => m.textContent);
    await click(chip());
    await click(screen.getByRole("menuitem", { name: "Show in folder" }));
    expect(fake.calls.revealed).toEqual(["/work/pricing-page"]);
    await click(chip());
    await click(screen.getByRole("menuitem", { name: "Remove from the list…" }));
    // The open project can't be taken off, so only the others are offered.
    expect(screen.getByRole("menu", { name: "Remove from the list" })).toBeTruthy();
    expect(names()).toEqual(["docs-site", "blog"]);
    await click(screen.getByRole("menuitem", { name: "blog" }));
    await click(chip());
    expect(names().some((n) => n?.startsWith("blog"))).toBe(false);
    await act(async () => {
      fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    });
    expect(fake.ledger).toHaveLength(3);
    await click(screen.getByRole("button", { name: "Undo" }));
    await click(chip());
    expect(names().some((n) => n?.startsWith("blog"))).toBe(true);
  });

  it("changes the quality of a thread's next run from its composer", async () => {
    const fake = await launch({}, thread(1, "Add a FAQ", "/work/pricing-page"));
    await click(within(screen.getByRole("navigation", { name: "Threads" })).getByRole("button", { name: /^Add a FAQ/ }));
    await click(screen.getByRole("button", { name: "How this is sent: Standard" }));
    expect(screen.getByRole("menuitemradio", { name: /^Standard/ }).getAttribute("aria-checked")).toBe("true");
    await click(screen.getByRole("menuitemradio", { name: /^Max/ }));
    const box = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(box, { target: { value: "Make it blue" } });
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    expect(fake.calls.starts[0].stack.build).toEqual(STACKS.balanced.plan);
  });
});

describe("starter tasks", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("come from the notes' First tasks section", () => {
    expect(
      startersIn("# Site\n\nRun `npm test`.\n\n## First tasks\n\n- Add alt text to the logo\n2. Fix the footer year\n\n## Other\n- no"),
    ).toEqual(["Add alt text to the logo", "Fix the footer year"]);
    expect(startersIn("# Site")).toEqual([]);
  });

  it("are offered on a first run, put in the box by a click or Tab, and cost nothing until sent", async () => {
    const fake = await launch({ starters: { "/work/pricing-page": ["Add alt text to the logo", "Fix the footer year"] } });
    const box = () => screen.getByRole("textbox", { name: "Task" }) as HTMLTextAreaElement;
    expect(box().placeholder).toMatch(/^Add alt text to the logo/);
    await act(async () => {
      fireEvent.keyDown(box(), { key: "Tab" });
    });
    expect(box().value).toBe("Add alt text to the logo");
    await click(screen.getByRole("button", { name: "Fix the footer year" }));
    expect(box().value).toBe("Fix the footer year");
    expect(fake.calls.starts).toEqual([]);
  });
});
