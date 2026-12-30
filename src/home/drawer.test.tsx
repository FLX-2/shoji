import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import App from "../App";
import { fakeBridge } from "../test/fakeBridge";
import { STACKS, type Stack } from "../../runtime/src/stack";
import { CLAUDE_PLAN_STACK } from "../stack/agents";
import { describeStack, parseLock, serializeLock } from "../stack/lock";

describe("Home's stack drawer", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  const MINE: Stack = { ...STACKS.balanced, review: { model: "claude-sonnet-5-6", effort: "low" } };

  async function home(fake = fakeBridge(), fresh = true) {
    if (fresh) localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", setupDone: true }));
    await act(async () => {
      render(<App bridge={fake.bridge} />);
    });
    await screen.findByRole("textbox", { name: "Task" });
    return fake;
  }

  it("rests as a bar that names the stack and says its route in a sentence", async () => {
    await home();
    expect(screen.getByRole("button", { name: "Stack: Your stack" })).toBeTruthy();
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

  const pickStack = async (name: RegExp) => {
    fireEvent.click(screen.getByRole("button", { name: /^Stack: / }));
    await act(async () => {
      fireEvent.click(await screen.findByRole("menuitemradio", { name }));
    });
  };
  const pickReview = async (name: RegExp) => {
    if (screen.queryByRole("button", { name: "Show steps" })) fireEvent.click(screen.getByRole("button", { name: "Show steps" }));
    fireEvent.click(screen.getByRole("button", { name: "Review model" }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("listbox", { name: "Review model" })).getByRole("option", { name }));
    });
  };
  const send = async (text: string) => {
    const box = screen.getByRole("textbox", { name: "Task" });
    fireEvent.change(box, { target: { value: text } });
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
  };
  const bar = () => screen.getByRole("button", { name: /^Stack: / }).textContent;

  it("runs the next thread on a picked preset and never saves it as the person's stack", async () => {
    const fake = await home();
    await pickStack(/^Haiku/);
    expect(bar()).toBe("Haiku");
    expect(screen.getByText(describeStack(STACKS.haiku))).toBeTruthy();
    expect(fake.calls.lockWrites).toEqual([]);
    await send("Add a toggle");
    expect(fake.calls.starts[0].stack).toEqual(STACKS.haiku);
    expect(fake.calls.lockWrites).toEqual([]);
  });

  it("keeps the pick for the next launch, and goes back to the person's own stack", async () => {
    const fake = fakeBridge();
    fake.files.stackLock = serializeLock({ versions: [{ at: 1, stack: MINE, saved: true }] });
    await home(fake);
    expect(bar()).toBe("Your stack");
    await pickStack(/^Opus/);
    cleanup();
    await home(fake, false);
    expect(bar()).toBe("Opus");
    await pickStack(/^Your stack/);
    expect(bar()).toBe("Your stack");
    await send("Add a toggle");
    expect(fake.calls.starts[0].stack).toEqual(MINE);
    expect(fake.calls.lockWrites).toEqual([]);
  });

  it("holds a step's new model for the threads to come, and takes it to Stack to be saved", async () => {
    const fake = await home();
    await pickReview(/Sonnet 5\.6/);
    expect(screen.getByRole("button", { name: "Review model" }).textContent).toBe("Sonnet 5.6");
    expect(bar()).toBe("Your stack, edited");
    expect(fake.calls.lockWrites).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: /^Stack: / }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit your stack" }));
    expect(await screen.findByText("Review becomes Sonnet 5.6, low.")).toBeTruthy();
    expect(screen.getByText("Not saved yet. Threads start on the stack you changed on Home")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save as version 1" }));
    });
    expect(parseLock(fake.files.stackLock!).versions.map((v) => v.stack.review.model)).toEqual(["claude-sonnet-5-6"]);
    expect(screen.getByText("Applies from the next thread on")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Home" }));
    await screen.findByRole("textbox", { name: "Task" });
    expect(bar()).toBe("Your stack");
  });

  it("is the person's own stack again once a changed step is changed back", async () => {
    await home();
    await pickReview(/Sonnet 5\.6/);
    await pickReview(/Haiku 5\.5/);
    expect(bar()).toBe("Your stack");
    await pickStack(/^Haiku/);
    await pickReview(/Sonnet 5\.6/);
    expect(bar()).toBe("Haiku, edited");
  });

  it("says on Stack what threads start on while a preset is picked, and shows the person's own", async () => {
    const fake = fakeBridge();
    fake.files.stackLock = serializeLock({ versions: [{ at: 1, stack: MINE, saved: true }] });
    await home(fake);
    await pickStack(/^Haiku/);
    fireEvent.click(screen.getByRole("button", { name: /^Stack: / }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit your stack" }));
    expect(await screen.findByText("Threads start on Haiku, picked on Home")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Review model" }).textContent).toBe("Sonnet 5.6");
    expect(within(screen.getByRole("complementary", { name: "History" })).getAllByRole("listitem")).toHaveLength(1);
  });

  it("tells the versions the person made from the presets an earlier Shoji saved, and keeps running the last pick", async () => {
    const before56 = (s: Stack) => JSON.parse(JSON.stringify(s).replaceAll("-5-6", "-5-5")) as Stack;
    const fake = fakeBridge();
    const old = serializeLock({
      versions: [before56(STACKS.balanced), MINE, STACKS.opus, MINE, CLAUDE_PLAN_STACK, STACKS.haiku].map((stack, at) => ({ at, stack })),
    });
    fake.files.stackLock = old;
    await home(fake);
    expect(bar()).toBe("Haiku");
    fireEvent.click(screen.getByRole("button", { name: /^Stack: / }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit your stack" }));
    const history = await screen.findByRole("complementary", { name: "History" });
    expect(within(history).getAllByRole("listitem")).toHaveLength(1);
    expect(within(history).getByText("Version 1").closest("li")!.getAttribute("aria-current")).toBe("true");
    expect(screen.getByRole("button", { name: "Review model" }).textContent).toBe("Sonnet 5.6");
    // Nothing is taken out of the file.
    expect(fake.files.stackLock).toBe(old);
    fireEvent.click(screen.getByRole("tab", { name: "Home" }));
    await screen.findByRole("textbox", { name: "Task" });
    await pickStack(/^Your stack/);
    await send("Add a toggle");
    expect(fake.calls.starts[0].stack).toEqual(MINE);
  });

  it("says once that the steps run in Claude Code, and names it on each only on hover", async () => {
    localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", setupDone: true }));
    const fake = fakeBridge();
    fake.agents.found = ["claude-code"];
    await act(async () => {
      render(<App bridge={fake.bridge} />);
    });
    fireEvent.click(await screen.findByRole("button", { name: "Show steps" }));
    fireEvent.click(screen.getByRole("button", { name: "Stack: Your stack" }));
    await act(async () => {
      fireEvent.click(await screen.findByRole("menuitemradio", { name: /On my Claude plan/ }));
    });
    const plan = screen.getByRole("button", { name: "Plan model" });
    expect(plan.textContent).toBe("Opus 5.6");
    expect(plan.title).toBe("Opus 5.6 in Claude Code");
    expect(screen.getByText("Runs on Claude Code")).toBeTruthy();
  });

  it("offers the person's own stack first, then the presets, each with who builds", async () => {
    await home();
    fireEvent.click(screen.getByRole("button", { name: "Stack: Your stack" }));
    const mine = screen.getByRole("menuitemradio", { name: "Your stack", description: "Sonnet 5.6 builds" });
    expect(mine.getAttribute("aria-checked")).toBe("true");
    const offered = [...screen.getByRole("menu").querySelectorAll("button")].map((i) => i.textContent);
    expect(offered).toEqual([
      "Your stack",
      // The pencil that edits it, right after its name. What builds stands past it, out of the button.
      "",
      "BalancedSonnet 5.6 builds",
      "OpusOpus 5.6 builds",
      "HaikuHaiku 5.5 builds",
    ]);
    expect(within(screen.getByRole("group", { name: "Presets" })).getAllByRole("menuitemradio")).toHaveLength(3);
  });

  it("opens Stack from the pencil beside your stack", async () => {
    await home();
    fireEvent.click(screen.getByRole("button", { name: "Stack: Your stack" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit your stack" }));
    expect(await screen.findByRole("radio", { name: "Balanced" })).toBeTruthy();
  });
});
