import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { applyFound, MODELS, NAMED } from "../../runtime/src/models";
import { STACKS } from "../../runtime/src/stack";
import App from "../App";
import { fakeBridge } from "../test/fakeBridge";
import { parseLock } from "./lock";
import { modelGroups, priceLine } from "./ModelPick";
import { RETRIES, RETRY_MS } from "./looking";
import { localStack } from "./ollama";
import { tierStack } from "./tier";

const click = (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });

/** Looks again in Ollama's own row: other rows look again for their own things. */
const lookAgain = () =>
  act(async () => {
    const row = screen.getByText("Ollama", { selector: "b" }).closest(".srow") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Look again" }));
  });

describe("Ollama", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    applyFound("ollama", {});
    applyFound(NAMED, {});
  });

  it("lets setup go on with models on this computer alone, on a stack that runs there", async () => {
    const fake = fakeBridge({ saved: false, fromEnv: false });
    fake.ollama.models = ["gemma4:31b", "qwen3:4b"];
    render(<App bridge={fake.bridge} />);
    await screen.findByRole("region", { name: "Setup" });
    expect(await screen.findByText("gemma4:31b, qwen3:4b. Free, and your code stays on this computer.")).toBeTruthy();
    expect(screen.getByText("Ollama is connected. Next, open a project")).toBeTruthy();

    // Anthropic's stacks need its key, so only the stack on this computer is offered.
    const stacks = within(screen.getByRole("radiogroup", { name: "Starting stack" }));
    expect(stacks.getAllByRole("radio").map((r) => r.textContent)).toEqual(["On this computer"]);
    expect(stacks.getByRole("radio", { name: "On this computer" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText("gemma4:31b plans and builds and qwen3:4b scouts and reviews.")).toBeTruthy();
    await click("Start using Shoji");
    expect(parseLock(fake.files.stackLock!).versions.at(-1)!.stack).toEqual(
      localStack(["ollama/gemma4:31b", "ollama/qwen3:4b"]),
    );
  });

  it("has setup's notes written by the local Scout, with no spending limit to name", async () => {
    const fake = fakeBridge({ saved: false, fromEnv: false });
    fake.ollama.models = ["gemma4:31b", "qwen3:4b"];
    localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page" }));
    render(<App bridge={fake.bridge} />);
    await screen.findByText("Project notes");
    expect(
      screen.getByText("qwen3:4b reads the project once and writes SHOJI.md: its commands and conventions. Plan reads it before every task."),
    ).toBeTruthy();
    await click("Write notes");
    expect(fake.calls.notes.at(-1)!.stack).toEqual(localStack(["ollama/gemma4:31b", "ollama/qwen3:4b"]));
  });

  it("says in Settings what Ollama has, and how to get it when it isn't running", async () => {
    const fake = fakeBridge();
    render(<App bridge={fake.bridge} />);
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Models and keys" }));
    expect(await screen.findByText(/Install Ollama from ollama.com/)).toBeTruthy();

    fake.ollama.models = ["gemma4:31b"];
    await lookAgain();
    expect(screen.getByText("gemma4:31b. Free, and your code stays on this computer.")).toBeTruthy();
    fake.ollama.models = [];
    await lookAgain();
    expect(screen.getByText(/none of its models can use tools/)).toBeTruthy();
  });

  it("finds Ollama when Shoji comes back into focus, as after the person opens it", async () => {
    const fake = fakeBridge();
    render(<App bridge={fake.bridge} />);
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Models and keys" }));
    expect(await screen.findByText(/Install Ollama from ollama.com/)).toBeTruthy();

    fake.ollama.models = ["gemma4:31b"];
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(await screen.findByText("gemma4:31b. Free, and your code stays on this computer.")).toBeTruthy();
  });

  it("keeps looking for a few seconds while Ollama starts, and says when it still didn't answer", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const fake = fakeBridge();
      render(<App bridge={fake.bridge} />);
      fireEvent.click(screen.getByRole("button", { name: "Settings" }));
      fireEvent.click(screen.getByRole("button", { name: "Models and keys" }));
      expect(await screen.findByText(/Install Ollama from ollama.com/)).toBeTruthy();

      // Ollama is still starting when the person looks again, and answers a moment later.
      await lookAgain();
      expect(screen.getByText("Looking for Ollama on this computer…")).toBeTruthy();
      fake.ollama.models = ["gemma4:31b"];
      await act(() => vi.advanceTimersByTimeAsync(RETRY_MS));
      expect(screen.getByText("gemma4:31b. Free, and your code stays on this computer.")).toBeTruthy();

      // Closed again, a look tries for a while, then says it found nothing rather than looking unchanged.
      fake.ollama.models = null;
      await lookAgain();
      await act(() => vi.advanceTimersByTimeAsync(RETRIES * RETRY_MS));
      expect(screen.getByText("Ollama didn't answer. Open it, give it a moment, then look again.")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("runs a stack on this computer without an Anthropic key", async () => {
    const fake = fakeBridge({ saved: false, fromEnv: false });
    fake.ollama.models = ["gemma4:31b"];
    fake.files.stackLock = JSON.stringify({ versions: [{ at: 1, stack: localStack(["ollama/gemma4:31b"]) }] });
    localStorage.setItem("shoji.prefs", JSON.stringify({ setupDone: true, repo: "/work/pricing-page" }));
    render(<App bridge={fake.bridge} />);
    await act(async () => {});
    expect(screen.queryByText(/needs your Anthropic API key/)).toBeNull();
  });

  it("keeps a gap before each effort in stack.lock, however long the id", async () => {
    const fake = fakeBridge();
    fake.ollama.models = ["qwen3-coder:30b"];
    fake.files.stackLock = JSON.stringify({ versions: [{ at: 1, stack: localStack(["ollama/qwen3-coder:30b"]) }] });
    localStorage.setItem("shoji.prefs", JSON.stringify({ setupDone: true, repo: "/work/pricing-page" }));
    render(<App bridge={fake.bridge} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Stack" }));
    const lock = within(await screen.findByRole("complementary", { name: "History" })).getByText(/^scout/);
    for (const line of lock.textContent!.split("\n")) expect(line).toMatch(/^\w+ +ollama\/qwen3-coder:30b {2,}\w+$/);
  });

  it("lists its models under Ollama, free, and keeps a draft on the same provider", () => {
    applyFound("ollama", {
      "ollama/gemma4:31b": { label: "gemma4:31b", input: 0, output: 0, cacheRead: 0, billing: "local" },
    });
    expect(modelGroups().map((g) => g.family)).toEqual(["OpenAI", "Opus", "Sonnet", "Haiku", "Ollama"]);
    expect(priceLine("ollama/gemma4:31b")).toBe("Free, on this computer");
    // Haiku is Anthropic's cheapest, so a draft keeps it rather than moving to a free model.
    expect(tierStack(STACKS.balanced, "draft").review.model).toBe("claude-haiku-5-5");
    expect(MODELS["ollama/gemma4:31b"].billing).toBe("local");
  });
});
