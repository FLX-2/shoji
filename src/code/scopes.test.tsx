import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import App from "../App";
import { fakeBridge } from "../test/fakeBridge";

const file = (path: string, from: string, to: string) => `diff --git a/${path} b/${path}
index 1111111..2222222 100644
--- a/${path}
+++ b/${path}
@@ -1 +1 @@
-${from}
+${to}
`;

const UNCOMMITTED = file("src/Card.tsx", "monthly", "annual");
const TURN = file("src/Toggle.tsx", "off", "on");
const BRANCH = UNCOMMITTED + file("src/Toggle.tsx", "off", "on") + file("src/Price.tsx", "12", "10");
const FIRST = file("src/Price.tsx", "12", "10");

describe("which of a thread's changes Code shows", () => {
  beforeEach(() => localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page" })));
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  async function openCode(scopes = true) {
    const fake = fakeBridge();
    fake.project.diff = UNCOMMITTED;
    if (scopes) {
      fake.project.scopes = {
        turn: true,
        commits: [
          { sha: "b".repeat(40), short: "bbbbbbb", subject: "Add the annual toggle", at: 2 },
          { sha: "a".repeat(40), short: "aaaaaaa", subject: "Show the yearly price", at: 1 },
        ],
      };
      fake.project.scoped = { turn: TURN, branch: BRANCH, ["a".repeat(40)]: FIRST };
    }
    render(<App bridge={fake.bridge} />);
    const task = await screen.findByRole("textbox", { name: "Task" });
    fireEvent.change(task, { target: { value: "Add annual pricing" } });
    await act(async () => {
      fireEvent.keyDown(task, { key: "Enter" });
    });
    await act(async () => fake.exit(0));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Side panel" }));
    });
    return fake;
  }

  const files = () =>
    within(screen.getByRole("navigation", { name: "Changed files" }))
      .getAllByRole("button")
      .map((b) => b.querySelector("b")?.textContent);
  const show = (name: string | RegExp) => within(screen.getByRole("radiogroup", { name: "Show" })).getByRole("radio", { name });

  it("starts on the uncommitted work, which alone can be kept, reverted or edited", async () => {
    await openCode();
    expect(show("Uncommitted").getAttribute("aria-checked")).toBe("true");
    expect(files()).toEqual(["Card.tsx"]);
    expect(screen.getByRole("button", { name: "Keep" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Revert" })).toBeTruthy();
  });

  it("shows the last turn and the whole branch, read-only", async () => {
    await openCode();
    await act(async () => fireEvent.click(show("Last turn")));
    expect(files()).toEqual(["Toggle.tsx"]);
    expect(screen.queryByRole("button", { name: "Keep" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Revert" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();

    await act(async () => fireEvent.click(show("Branch")));
    expect(files()).toEqual(["Card.tsx", "Toggle.tsx", "Price.tsx"]);
    // The tab still counts the uncommitted work, which is what Accept and commit takes.
    expect(screen.getByRole("tab", { name: /^Code/ }).textContent).toBe("Code1 file");
  });

  it("shows one commit picked from the branch's commits", async () => {
    await openCode();
    await act(async () => fireEvent.click(show("A commit")));
    const menu = screen.getByRole("menu", { name: "Commits on this branch" });
    expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent)).toEqual([
      "Add the annual togglebbbbbbb",
      "Show the yearly priceaaaaaaa",
    ]);
    await act(async () => fireEvent.click(within(menu).getByRole("menuitem", { name: /Show the yearly price/ })));
    expect(show("Commit aaaaaaa").getAttribute("aria-checked")).toBe("true");
    expect(document.querySelector(".cvsub")?.textContent).toBe("Show the yearly price");
    expect(files()).toEqual(["Price.tsx"]);
  });

  it("says plainly when a view has nothing in it", async () => {
    const fake = await openCode();
    fake.project.scoped.turn = "";
    await act(async () => fireEvent.click(show("Last turn")));
    expect(screen.getByText("The last turn didn't change any files.")).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: "Show" })).toBeTruthy();
  });

  it("offers no choice to a thread with nothing but its uncommitted work", async () => {
    await openCode(false);
    expect(screen.queryByRole("radiogroup", { name: "Show" })).toBeNull();
    expect(files()).toEqual(["Card.tsx"]);
  });
});
