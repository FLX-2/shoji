import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { applyCatalog, BUILT_IN, MODELS, providerOf } from "../../runtime/src/models";
import { ModelPick, modelGroups, priceLine } from "./ModelPick";
import { ReachContext } from "./reach";

/** With only Anthropic connected, as on a fresh install with a key. */
const anthropic = (id: string) => providerOf(id) === "anthropic";
const anthropicGroups = () => modelGroups(Object.keys(MODELS).filter(anthropic));
const renderPick = (pick: ReactElement) => render(<ReachContext.Provider value={anthropic}>{pick}</ReachContext.Provider>);

/** A catalog with more models than three, as it will hold once new ones come out. */
const GROWN = {
  updated: "2027-03-01",
  models: {
    "claude-opus-5": { label: "Opus 5", input: 5, output: 25, cacheRead: 0.5 },
    "claude-sonnet-6": { label: "Sonnet 6", input: 3, output: 15, cacheRead: 0.3 },
    "claude-haiku-5": { label: "Haiku 5", input: 0.8, output: 4, cacheRead: 0.08 },
    "claude-fable-5-1": { label: "Fable 5.1", input: 10, output: 50, cacheRead: 1 },
    "claude-sonnet-5": { label: "Sonnet 5", input: 3, output: 15, cacheRead: 0.3 },
    "claude-opus-4-8": { label: "Opus 4.8", input: 5, output: 25, cacheRead: 0.5 },
  },
};

describe("choosing a role's model", () => {
  afterEach(() => {
    cleanup();
    applyCatalog(null);
  });

  it("lists the built-in models by family, dearest first, with their prices", () => {
    expect(anthropicGroups().map((g) => g.ids)).toEqual([
      ["claude-fable-5-2"],
      ["claude-opus-5-6", "claude-opus-5-5"],
      ["claude-sonnet-5-6", "claude-sonnet-5-5"],
      ["claude-haiku-5-5"],
    ]);
    expect(priceLine("claude-opus-5-5")).toBe("$4 in, $20 out");
    expect(priceLine("claude-haiku-5-5")).toBe("$0.10 in, $0.50 out");

    const pick = vi.fn();
    renderPick(<ModelPick label="Build model" value="claude-sonnet-5-5" onPick={pick} />);
    const button = screen.getByRole("button", { name: "Build model" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(button);
    const list = screen.getByRole("listbox", { name: "Build model" });
    // Two versions of a model, so the families are named; too few models for a box to find one.
    expect(within(list).getAllByRole("group")).toHaveLength(4);
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(
      within(list)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual([
      "Fable 5.2$8 in, $40 out",
      "Opus 5.6$4 in, $20 out",
      "Opus 5.5$4 in, $20 out",
      "Sonnet 5.6$2 in, $10 out",
      "Sonnet 5.5$2 in, $10 out",
      "Haiku 5.5$0.10 in, $0.50 out",
    ]);
    expect(
      within(list)
        .getByRole("option", { name: /Sonnet 5\.5/ })
        .getAttribute("aria-selected"),
    ).toBe("true");
  });

  it("moves through the list with the keyboard, and Escape leaves the pick as it was", () => {
    const pick = vi.fn();
    renderPick(<ModelPick label="Plan model" value="claude-opus-5-5" onPick={pick} />);
    fireEvent.click(screen.getByRole("button", { name: "Plan model" }));
    const list = screen.getByRole("listbox", { name: "Plan model" });
    expect(document.activeElement).toBe(list);
    for (let i = 0; i < 3; i++) fireEvent.keyDown(list, { key: "ArrowDown" });
    expect(list.getAttribute("aria-activedescendant")).toContain("claude-haiku-5-5");
    fireEvent.keyDown(list, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(pick).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Plan model" }));

    fireEvent.click(screen.getByRole("button", { name: "Plan model" }));
    // From one end to the other: up from the first model is the last.
    for (let i = 0; i < 3; i++) fireEvent.keyDown(screen.getByRole("listbox"), { key: "ArrowUp" });
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Enter" });
    expect(pick).toHaveBeenCalledWith("claude-haiku-5-5");
  });

  it("groups a longer list by family, newest first in each, and finds a model by name", () => {
    applyCatalog(GROWN);
    expect(anthropicGroups().map((g) => [g.family, g.ids])).toEqual([
      ["Fable", ["claude-fable-5-2", "claude-fable-5-1"]],
      ["Opus", ["claude-opus-5-6", "claude-opus-5-5", "claude-opus-5", "claude-opus-4-8"]],
      ["Sonnet", ["claude-sonnet-6", "claude-sonnet-5-6", "claude-sonnet-5-5", "claude-sonnet-5"]],
      ["Haiku", ["claude-haiku-5-5", "claude-haiku-5"]],
    ]);

    const pick = vi.fn();
    renderPick(<ModelPick label="Review model" value="claude-haiku-5-5" onPick={pick} />);
    fireEvent.click(screen.getByRole("button", { name: "Review model" }));
    const list = screen.getByRole("listbox", { name: "Review model" });
    expect(
      within(list)
        .getAllByRole("group")
        .map((g) => g.getAttribute("aria-labelledby") && g.previousSibling?.textContent),
    ).toEqual(["Fable", "Opus", "Sonnet", "Haiku"]);

    const find = screen.getByRole("combobox", { name: "Find a model for review" });
    expect(document.activeElement).toBe(find);
    fireEvent.change(find, { target: { value: "sonnet" } });
    expect(
      within(list)
        .getAllByRole("option")
        .map((o) => o.querySelector("b")?.textContent),
    ).toEqual(["Sonnet 6", "Sonnet 5.6", "Sonnet 5.5", "Sonnet 5"]);
    fireEvent.keyDown(find, { key: "Enter" });
    expect(pick).toHaveBeenCalledWith("claude-sonnet-6");
  });

  it("adds OpenAI's models in a group of their own, dearest first, once its key is saved", () => {
    expect(modelGroups().map((g) => [g.family, g.ids])).toContainEqual([
      "OpenAI",
      ["openai/gpt-6-astra", "openai/gpt-6.1-sol", "openai/gpt-6.1-terra", "openai/gpt-6-luna"],
    ]);
    render(<ModelPick label="Build model" value="openai/gpt-6.1-sol" onPick={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Build model" }));
    expect(within(screen.getByRole("listbox")).getByRole("option", { name: /GPT-6.1 Sol/ }).textContent).toBe(
      "GPT-6.1 Sol$2 in, $10 out",
    );
  });

  it("opens up when the button sits near the window's lower edge, and only as tall as fits", () => {
    const at = (top: number) => {
      const spy = vi
        .spyOn(HTMLButtonElement.prototype, "getBoundingClientRect")
        .mockReturnValue({ top, bottom: top + 24 } as DOMRect);
      renderPick(<ModelPick label="Build model" value="claude-sonnet-5-5" onPick={vi.fn()} />);
      fireEvent.click(screen.getByRole("button", { name: "Build model" }));
      const list = screen.getByRole("listbox");
      const placed = { up: list.parentElement!.dataset.up, tall: list.style.maxHeight };
      spy.mockRestore();
      cleanup();
      return placed;
    };
    // jsdom's window is 768 tall.
    expect(at(100)).toEqual({ up: undefined, tall: "330px" });
    expect(at(700)).toEqual({ up: "true", tall: "330px" });
    // Halfway in a short window, neither side has room for all of it.
    vi.stubGlobal("innerHeight", 480);
    expect(at(200)).toEqual({ up: undefined, tall: "168px" });
    vi.unstubAllGlobals();
  });

  it("keeps a built-in model the catalog leaves out", () => {
    applyCatalog({ updated: "2027-03-01", models: {} });
    expect(Object.keys(BUILT_IN).every((id) => modelGroups().some((g) => g.ids.includes(id)))).toBe(true);
  });
});
