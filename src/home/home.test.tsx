import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import App from "../App";
import type { LedgerThread } from "../bridge";
import { fakeBridge } from "../test/fakeBridge";

function thread(
  id: number,
  task: string,
  repo: string,
  status: LedgerThread["runs"][number]["status"],
  committed = false,
) {
  const at = Date.now() - id * 60_000;
  return {
    id,
    task,
    repo,
    branch: `shoji/${id}`,
    stack: "balanced",
    startedAt: at,
    committed: committed ? "abc1234" : null,
    committedAt: committed ? at : null,
    runs: [{ id, kind: "task", startedAt: at, status, calls: [] }],
  } satisfies LedgerThread;
}

describe("Home", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.useRealTimers();
  });

  async function home(ledger: LedgerThread[], more: object = {}) {
    localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", setupDone: true, ...more }));
    const fake = fakeBridge();
    fake.ledger.push(...ledger);
    fake.logs[1] = [];
    await act(async () => {
      render(<App bridge={fake.bridge} />);
    });
    return fake;
  }

  it("says how each project stands in the project chip's menu, and switches between them", async () => {
    // Minutes ago is a time only on the same day, so just past midnight the menu would say the day.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 29, 12) });
    await home([
      thread(1, "Add a FAQ", "/work/pricing-page", "ready"),
      thread(2, "Fix the build", "/work/docs-site", "needs-work"),
      thread(3, "Tidy the nav", "/work/docs-site", "needs-work"),
      thread(4, "Old work", "/work/blog", "ready", true),
    ], { listHidden: true });
    expect(screen.queryByRole("navigation", { name: "Projects" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "pricing-page" }));
    const rows = [...screen.getByRole("menu").querySelectorAll("button")].map((b) => b.textContent);
    expect(rows[0]).toBe("pricing-page");
    expect(screen.getByRole("menuitemradio", { checked: true }).textContent).toBe("pricing-page");
    expect(rows[1]).toBe("docs-site2 need you");
    expect(rows[2]).toMatch(/^blog\d\d:\d\d$/);

    fireEvent.click(screen.getByRole("menuitemradio", { name: /^docs-site/ }));
    expect(JSON.parse(localStorage.getItem("shoji.prefs")!).repo).toBe("/work/docs-site");
    // Several threads waiting are one line, which opens Agents to look after them. It counts every project, as Agents does.
    const recent = screen.getByRole("region", { name: "Pick up where you left off" });
    const line = within(recent).getByRole("button");
    expect(line.querySelector("b")!.textContent).toBe("3 threads need you");
    await act(async () => {
      fireEvent.click(line);
    });
    fireEvent.click(screen.getByRole("button", { name: "Show the sidebar" }));
    expect(screen.getByRole("button", { name: "Agents" }).getAttribute("aria-current")).toBe("page");
  });

  it("opens a thread to pick up", async () => {
    await home([
      thread(1, "Add a FAQ", "/work/pricing-page", "ready"),
      thread(2, "Old", "/work/pricing-page", "ready", true),
    ], { listHidden: true });
    const recent = screen.getByRole("region", { name: "Pick up where you left off" });
    expect(within(recent).getAllByRole("button")).toHaveLength(1);
    await act(async () => {
      fireEvent.click(within(recent).getByRole("button", { name: /^Add a FAQ/ }));
    });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Add a FAQ");
  });

  it("leaves the threads that need you to the sidebar while it lists them", async () => {
    const threads = [thread(1, "Add a FAQ", "/work/pricing-page", "ready")];
    await home(threads);
    expect(screen.queryByRole("region", { name: "Pick up where you left off" })).toBeNull();
    cleanup();
    await home(threads, { foldedGroups: ["Needs you"] });
    expect(screen.getByRole("region", { name: "Pick up where you left off" })).toBeTruthy();
  });

  it("says how Shoji works until the first thread, then makes room for the work", async () => {
    await home([]);
    const help = screen.getByRole("region", { name: "How Shoji works" });
    expect(help.textContent).toContain("Nothing is committed or pushed until you say so.");
    cleanup();
    await home([thread(1, "Add a FAQ", "/work/pricing-page", "ready", true)]);
    expect(screen.queryByRole("region", { name: "How Shoji works" })).toBeNull();
  });
});
