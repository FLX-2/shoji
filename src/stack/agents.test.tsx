import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { applyFound, NAMED } from "../../runtime/src/models";
import App from "../App";
import { fakeBridge } from "../test/fakeBridge";
import { modelName } from "../thread/fold";
import { CLAUDE_PLAN_STACK } from "./agents";
import { parseLock, seatLabel } from "./lock";
import { modelGroups, priceLine } from "./ModelPick";

const click = (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });

const openModels = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  fireEvent.click(screen.getByRole("button", { name: "Models and keys" }));
  await act(async () => {});
};

describe("Claude Code and Codex as seats", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    applyFound("agents", {});
    applyFound(NAMED, {});
  });

  it("says in Settings which agents it found, and how to get one when it found none", async () => {
    const fake = fakeBridge();
    render(<App bridge={fake.bridge} />);
    await openModels();
    expect(screen.getByText(/Install Claude Code or Codex and sign in/)).toBeTruthy();

    fake.agents.found = ["claude-code", "codex"];
    const row = screen.getByText("Your coding agents", { selector: "b" }).closest(".srow") as HTMLElement;
    await act(async () => {
      fireEvent.click(within(row).getByRole("button", { name: "Look again" }));
    });
    expect(
      screen.getByText(
        "Claude Code and Codex found. Steps you seat on them run on your Claude and ChatGPT plan, through each one's own sign-in.",
      ),
    ).toBeTruthy();
  });

  it("lets setup go on with a Claude plan alone, every step in Claude Code", async () => {
    const fake = fakeBridge({ saved: false, fromEnv: false });
    fake.agents.found = ["claude-code"];
    render(<App bridge={fake.bridge} />);
    await screen.findByRole("region", { name: "Setup" });
    await act(async () => {});
    expect(screen.getByText("Claude Code is connected. Next, open a project")).toBeTruthy();
    const stacks = within(screen.getByRole("radiogroup", { name: "Starting stack" }));
    expect(stacks.getAllByRole("radio").map((r) => r.textContent)).toEqual(["On my Claude plan"]);
    await click("Start using Shoji");
    expect(parseLock(fake.files.stackLock!).versions.at(-1)!.stack).toEqual(CLAUDE_PLAN_STACK);
  });

  it("says on Home when the stack's agent has gone from this computer", async () => {
    const fake = fakeBridge({ saved: false, fromEnv: false });
    fake.files.stackLock = JSON.stringify({ versions: [{ at: 1, stack: CLAUDE_PLAN_STACK }] });
    localStorage.setItem("shoji.agents", JSON.stringify(["claude-code"]));
    localStorage.setItem("shoji.prefs", JSON.stringify({ setupDone: true, repo: "/work/pricing-page" }));
    render(<App bridge={fake.bridge} />);
    await act(async () => {});
    expect(screen.getByText(/Your stack runs steps in Claude Code, which Shoji can't find on this computer/)).toBeTruthy();
  });

  it("runs without any key when Claude Code takes every seat", async () => {
    const fake = fakeBridge({ saved: false, fromEnv: false });
    fake.agents.found = ["claude-code"];
    fake.files.stackLock = JSON.stringify({ versions: [{ at: 1, stack: CLAUDE_PLAN_STACK }] });
    localStorage.setItem("shoji.prefs", JSON.stringify({ setupDone: true, repo: "/work/pricing-page" }));
    render(<App bridge={fake.bridge} />);
    await act(async () => {});
    expect(screen.queryByText(/API key to run/)).toBeNull();
    expect(screen.queryByText(/can't find on this computer/)).toBeNull();
  });

  it("lists each agent's models in its own family, on the plan, and names the agent beside a step", async () => {
    const fake = fakeBridge();
    fake.agents.found = ["claude-code", "codex"];
    render(<App bridge={fake.bridge} />);
    await act(async () => {});
    const families = modelGroups().map((g) => g.family);
    expect(families).toEqual(expect.arrayContaining(["Claude Code", "Codex"]));
    expect(priceLine("claude-code/claude-opus-5-5")).toBe("Runs in Claude Code, on your Claude plan");
    expect(priceLine("codex/gpt-6.1-sol")).toBe("Runs in Codex, on your ChatGPT plan");
    expect(modelName("claude-code/claude-sonnet-5-5")).toBe("Sonnet in Claude Code");
    expect(modelName("claude-sonnet-5-5")).toBe("Sonnet");
  });
});

describe("seats on an agent", () => {
  it("name the agent wherever a seat is named, so they aren't taken for the same model on a key", () => {
    applyFound("agents", { "claude-code/claude-haiku-5-5": { label: "Haiku 5.5", input: 1, output: 5, cacheRead: 0.1, billing: "plan" } });
    expect(seatLabel({ model: "claude-code/claude-haiku-5-5", effort: "low" })).toBe("Haiku 5.5 in Claude Code, low");
    expect(seatLabel({ model: "claude-haiku-5-5", effort: "low" })).toBe("Haiku 5.5, low");
    applyFound("agents", {});
  });

  it("keeps the code that starts agents out of the app, which can't load Node's process modules", () => {
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? files(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : [],
      );
    const importers = files(path.resolve(__dirname, "..")).filter((f) => /runtime\/src\/agentCli"/.test(readFileSync(f, "utf8")));
    expect(importers).toEqual([]);
  });
});
