import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import App from "../App";
import { fakeBridge } from "../test/fakeBridge";
import { STACKS } from "../../runtime/src/stack";
import { describeStack, parseLock } from "../stack/lock";

describe("Home's stack drawer", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  async function home() {
    localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", setupDone: true }));
    const fake = fakeBridge();
    await act(async () => {
      render(<App bridge={fake.bridge} />);
    });
    await screen.findByRole("textbox", { name: "Task" });
    return fake;
  }

  it("rests as a bar that names the stack and says its route in a sentence", async () => {
    await home();
    expect(screen.getByRole("button", { name: "Stack: Balanced" })).toBeTruthy();
    expect(screen.getByText(describeStack(STACKS.balanced))).toBeTruthy();
    const toggle = screen.getByRole("button", { name: "Show steps" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("list", { name: "Steps" })).toBeNull();
  });

  it("opens onto the five steps, and remembers it is open", async () => {
    await home();
    fireEvent.click(screen.getByRole("button", { name: "Show steps" }));
    const steps = screen.getByRole("list", { name: "Steps" });
    expect(within(steps).getAllByRole("listitem").map((li) => li.querySelector(".step")!.textContent)).toEqual([
      "Scout",
      "Plan",
      "Build",
      "Check",
      "Review",
    ]);
    expect(within(steps).getByText("Your tests")).toBeTruthy();
    expect(screen.getByText("Runs on Anthropic")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("shoji.prefs")!).stepsOpen).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Hide steps" }));
    expect(screen.queryByRole("list", { name: "Steps" })).toBeNull();
  });

  it("saves a step's new model to stack.lock, and the bar says the new route", async () => {
    const fake = await home();
    fireEvent.click(screen.getByRole("button", { name: "Show steps" }));
    fireEvent.click(screen.getByRole("button", { name: "Review model" }));
    const models = screen.getByRole("listbox", { name: "Review model" });
    await act(async () => {
      fireEvent.click(within(models).getByRole("option", { name: /Sonnet 5\.6/ }));
    });
    const saved = parseLock(fake.files.stackLock!).versions.at(-1)!.stack;
    expect(saved.review.model).toBe("claude-sonnet-5-6");
    expect(screen.getByRole("button", { name: "Review model" }).textContent).toBe("Sonnet 5.6");
    fireEvent.click(screen.getByRole("button", { name: "Hide steps" }));
    expect(screen.getByText(describeStack(saved))).toBeTruthy();
  });

  it("says once that the steps run in Claude Code, and names it on each only on hover", async () => {
    localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", setupDone: true }));
    const fake = fakeBridge();
    fake.agents.found = ["claude-code"];
    await act(async () => {
      render(<App bridge={fake.bridge} />);
    });
    fireEvent.click(await screen.findByRole("button", { name: "Show steps" }));
    fireEvent.click(screen.getByRole("button", { name: "Stack: Balanced" }));
    await act(async () => {
      fireEvent.click(await screen.findByRole("menuitemradio", { name: /On my Claude plan/ }));
    });
    const plan = screen.getByRole("button", { name: "Plan model" });
    expect(plan.textContent).toBe("Opus 5.6");
    expect(plan.title).toBe("Opus 5.6 in Claude Code");
    expect(screen.getByText("Runs on Claude Code")).toBeTruthy();
  });

  it("calls a stack by one name, Stack's own, and offers the person's own once there is one", async () => {
    const fake = await home();
    const bar = () => screen.getByRole("button", { name: /^Stack: / });
    const offered = () =>
      [...screen.getByRole("menu").querySelectorAll("button")].map((i) => i.textContent!.replace("✓", "").replace(/[A-Z][a-z]+ [\d.]+ builds$/, ""));
    fireEvent.click(bar());
    expect(offered()).toEqual(["Your stack", "", "Balanced", "Opus", "Haiku"]);
    // Each says the one model that tells it apart.
    expect(screen.getByRole("menuitemradio", { name: /^Haiku/ }).textContent).toMatch(/^HaikuHaiku [\d.]+ builds$/);
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitemradio", { name: /^Opus/ }));
    });
    expect(bar().textContent).toBe("Opus");
    expect(parseLock(fake.files.stackLock!).versions.at(-1)!.stack).toEqual(STACKS.opus);

    fireEvent.click(screen.getByRole("button", { name: "Show steps" }));
    fireEvent.click(screen.getByRole("button", { name: "Review model" }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("listbox", { name: "Review model" })).getByRole("option", { name: /Sonnet 5\.6/ }));
    });
    expect(bar().textContent).toBe("Your stack");
    fireEvent.click(bar());
    expect(offered()).toEqual(["Your stack", "", "Balanced", "Opus", "Haiku"]);
    // Your stack stands apart: the presets are a group of their own.
    expect(within(screen.getByRole("group", { name: "Presets" })).queryByText("Your stack")).toBeNull();
  });

  it("opens Stack from the pencil beside your stack", async () => {
    await home();
    fireEvent.click(screen.getByRole("button", { name: "Stack: Balanced" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit your stack" }));
    expect(await screen.findByRole("radio", { name: "Balanced" })).toBeTruthy();
  });
});
