import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { CallRecord, RuntimeEvent } from "../../runtime/src/events";
import App from "../App";
import { fakeBridge } from "../test/fakeBridge";
import { clearedNote, contextTitle, tokensShort } from "./context";

const HAIKU = "claude-haiku-5-5";
const SONNET = "claude-sonnet-5-5";

const call = (step: string, model: string, tokens: Partial<CallRecord> = {}): RuntimeEvent => ({
  type: "call",
  call: {
    role: "build",
    step,
    model,
    effort: "medium",
    inputTokens: 2_000,
    outputTokens: 300,
    cacheWriteTokens: 0,
    cacheReadTokens: 40_000,
    cost: 0.004,
    seconds: 3,
    ...tokens,
  },
});

beforeEach(() => localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", cap: 0.5 })));
afterEach(() => {
  cleanup();
  localStorage.clear();
});

async function startThread() {
  const fake = fakeBridge();
  render(<App bridge={fake.bridge} />);
  const task = await screen.findByRole("textbox", { name: "Task" });
  fireEvent.change(task, { target: { value: "Add an annual toggle to the pricing cards" } });
  await act(async () => {
    fireEvent.keyDown(task, { key: "Enter" });
  });
  return fake;
}

describe("a step's context", () => {
  it("says token counts as people do", () => {
    expect(tokensShort(850)).toBe("850");
    expect(tokensShort(42_400)).toBe("42K");
    expect(tokensShort(1_000_000)).toBe("1M");
    expect(tokensShort(1_250_000)).toBe("1.3M");
  });

  it("is shown beside the working step, against where Shoji clears old results", async () => {
    const fake = await startThread();
    fake.emit({ type: "step", step: "build", role: "build", model: SONNET, status: "running", at: Date.now() });
    expect(document.querySelector(".ctx")).toBeNull();

    // The prompt counts whether it was read from the cache or not.
    fake.emit(call("build", SONNET), { type: "doing", step: "build", what: "thinking", at: Date.now() });
    const meter = screen.getByRole("img", { name: /This step's context/ });
    expect(meter.getAttribute("aria-label")).toBe(
      "This step's context: 42K tokens, read again on each call. Past 750K, Shoji clears old tool results to stay inside the 1M tokens Sonnet 5.5 can read at once.",
    );
    expect(meter.textContent).toBe("42K");
    expect((meter.querySelector(".cbar i") as HTMLElement).style.width).toBe("6%");

    // A finished step doesn't keep it.
    fake.emit({ type: "step", step: "build", role: "build", model: SONNET, status: "done", output: "Done." });
    expect(document.querySelector(".ctx")).toBeNull();
  });

  it("measures Haiku 5.5 against its dearer price, and leaves out a point Shoji doesn't know", () => {
    expect(contextTitle(62_000, HAIKU)).toBe(
      "This step's context: 62K tokens, read again on each call. Past 90K, Shoji clears old tool results to stay under Haiku 5.5's higher price past 100K.",
    );
    expect(contextTitle(12_000, "openai/gpt-6.1-sol")).toBe("This step's context: 12K tokens, read again on each call.");
  });

  it("keeps a line on the step once old tool results were cleared, saying why there", async () => {
    const fake = await startThread();
    fake.emit({ type: "step", step: "build", role: "build", model: HAIKU, status: "running", at: Date.now() });
    fake.emit(
      call("build", HAIKU, {
        cacheReadTokens: 61_000,
        cleared: { results: 7, tokens: 38_000, over: 90_000, why: "price" },
      }),
    );
    fake.emit({ type: "step", step: "build", role: "build", model: HAIKU, status: "done", output: "Done." });
    expect(document.querySelector(".st.done")?.textContent).toContain(
      "Cleared 7 old tool results, about 38K tokens, to stay under Haiku 5.5's higher price past 100K.",
    );
  });

  it("says a local model's old results were cleared to fit what it can read", () => {
    expect(
      clearedNote({ results: 1, tokens: 900, over: 49_152, why: "window" }, "claude-sonnet-5-5"),
    ).toBe("Cleared 1 old tool result, about 900 tokens, to stay inside the 1M tokens Sonnet 5.5 can read at once.");
  });
});
