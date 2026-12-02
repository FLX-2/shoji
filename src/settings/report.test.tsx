import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { RuntimeEvent } from "../../runtime/src/events";
import App from "../App";
import { Broken } from "../shell/Crash";
import { fakeBridge } from "../test/fakeBridge";
import { reportFields, systemOf } from "./report";

const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Edg/141.0";

const field = (fields: [string, string][], name: string) => fields.find(([id]) => id === name)?.[1];

describe("a bug report's fields", () => {
  it("names the system as the form's list does", () => {
    expect([systemOf(MAC), systemOf(WINDOWS), systemOf("Mozilla/5.0 (X11; Linux x86_64)"), systemOf("")]).toEqual([
      "macOS",
      "Windows",
      "Linux",
      "",
    ]);
  });

  it("carries the version, the system and the diagnostics, and leaves the rest for the person", () => {
    const fields = reportFields({ version: "0.6.0", userAgent: WINDOWS, diagnostics: "Shoji 0.6.0\nLast error: none" });
    expect(fields).toEqual([
      ["version", "0.6.0"],
      ["os", "Windows"],
      ["extra", "Shoji 0.6.0\nLast error: none"],
    ]);
  });

  it("starts from what went wrong: a title from its first sentence, and the whole of it under What happened", () => {
    const problem = "Gemini's free tier doesn't include Gemini Pro Latest. Pick another model in Stack.";
    const fields = reportFields({ version: "0.6.0", userAgent: MAC, diagnostics: "d", problem });
    expect(field(fields, "title")).toBe("Gemini's free tier doesn't include Gemini Pro Latest.");
    expect(field(fields, "what")).toBe(`Shoji showed: ${problem}`);
    // The diagnostics stay last, so they're what a long link loses.
    expect(fields.at(-1)![0]).toBe("extra");
    const long = reportFields({ version: "1", userAgent: MAC, diagnostics: "d", problem: "x".repeat(200) });
    expect(field(long, "title")).toHaveLength(80);
  });
});

describe("Report a problem", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("opens a bug report from Settings with the diagnostics filled in, and no keys or account names", async () => {
    const fake = fakeBridge();
    fake.chatgpt.email = "bob@example.com";
    localStorage.setItem("shoji.prefs", JSON.stringify({ setupDone: true, repo: "/work/pricing-page" }));
    render(<App bridge={fake.bridge} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Data" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Report a problem" }));
    });
    expect(fake.calls.reports).toHaveLength(1);
    const fields = fake.calls.reports[0];
    expect(field(fields, "version")).toMatch(/^\d+\.\d+\.\d+$/);
    expect(field(fields, "extra")).toContain("Stack: scout claude-haiku-5-5 (low)");
    expect(field(fields, "what")).toBeUndefined();
    expect(JSON.stringify(fields)).not.toContain("bob@example.com");
    expect(JSON.stringify(fields)).not.toContain("pricing-page");
  });

  it("is in reach during setup, where there's no Settings yet", async () => {
    const fake = fakeBridge({ saved: false, fromEnv: false });
    render(<App bridge={fake.bridge} />);
    await screen.findByRole("region", { name: "Setup" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Report a problem" }));
    });
    expect(field(fake.calls.reports[0], "extra")).toContain("Anthropic key: none");
  });

  it("names the stack chosen in setup, which isn't saved yet", async () => {
    const fake = fakeBridge();
    render(<App bridge={fake.bridge} />);
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Run setup again" }));
    });
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Starting stack" })).getByRole("radio", { name: "Haiku" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Report a problem" }));
    });
    expect(field(fake.calls.reports[0], "extra")).toContain("plan claude-haiku-5-5");
  });

  it("reports a failed run from where it failed, with what it said", async () => {
    localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", planFirst: false }));
    const fake = fakeBridge();
    await act(async () => {
      render(<App bridge={fake.bridge} />);
    });
    const box = await screen.findByRole("textbox", { name: "Task" });
    fireEvent.change(box, { target: { value: "Add a billing toggle" } });
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    // While it works, and when the person stops it, there's nothing to report.
    expect(screen.queryByRole("button", { name: "Report this" })).toBeNull();
    const reason = "Ollama doesn't have qwen3. Pull it, or pick another model in Stack.";
    const failed: RuntimeEvent = {
      type: "result",
      result: {
        status: "failed",
        reason,
        plan: "",
        diff: "",
        review: "",
        checks: [],
        escalated: false,
        cost: 0,
        costByRole: { scout: 0, plan: 0, build: 0, review: 0 },
      },
    };
    fake.emit(failed);
    fake.exit(1);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Report this" }));
    });
    const fields = fake.calls.reports[0];
    expect(field(fields, "title")).toBe("Ollama doesn't have qwen3.");
    expect(field(fields, "what")).toBe(`Shoji showed: ${reason}`);
    expect(field(fields, "extra")).toContain(`Last error: ${reason}`);
  });

  it("is offered on a screen that couldn't be drawn, when there's a way to send it", () => {
    let reported = 0;
    const problem = new Error("x is not a function");
    const { rerender } = render(<Broken problem={problem} version="0.6.0" onAgain={() => {}} onReport={() => reported++} />);
    fireEvent.click(screen.getByRole("button", { name: "Report a problem" }));
    expect(reported).toBe(1);
    rerender(<Broken problem={problem} version="0.6.0" onAgain={() => {}} />);
    expect(screen.queryByRole("button", { name: "Report a problem" })).toBeNull();
  });
});
