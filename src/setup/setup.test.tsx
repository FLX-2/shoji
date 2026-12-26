import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { DEFAULT_PRIVATE } from "../../runtime/src/private";
import { STACKS } from "../../runtime/src/stack";
import App from "../App";
import { parseLock } from "../stack/lock";
import { fakeBridge } from "../test/fakeBridge";

const prefs = () => JSON.parse(localStorage.getItem("shoji.prefs") ?? "{}");

describe("first-run setup", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  async function open(fake = fakeBridge({ saved: false, fromEnv: false })) {
    render(<App bridge={fake.bridge} />);
    await screen.findByRole("region", { name: "Setup" });
    return fake;
  }

  const click = (name: string | RegExp) =>
    act(async () => {
      fireEvent.click(screen.getByRole("button", { name }));
    });

  it("opens on the first run, with the sidebar put away", async () => {
    await open();
    expect(screen.getByText("The right model for every step.")).toBeTruthy();
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("stays away for someone whose key is already saved", async () => {
    render(<App bridge={fakeBridge().bridge} />);
    await act(async () => {});
    expect(screen.queryByRole("region", { name: "Setup" })).toBeNull();
  });

  it("is one page, and starts only once a key is saved", async () => {
    const fake = await open();
    for (const name of ["Models", "Stack", "Project"]) expect(screen.getByRole("region", { name })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Continue" })).toBeNull();
    expect(screen.getByRole("button", { name: "Start using Shoji" }).hasAttribute("disabled")).toBe(true);
    fireEvent.change(screen.getByLabelText("Anthropic API key"), { target: { value: "sk-ant-test" } });
    // The first is Anthropic's; OpenAI's row has its own.
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: "Save" })[0]);
    });
    expect(fake.calls.savedKeys).toEqual(["sk-ant-test"]);
    // The key is saved, so this is no longer a first run, but setup stays until it's finished.
    expect(screen.getByText("connected")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start using Shoji" }).hasAttribute("disabled")).toBe(false);
  });

  it("offers a key found in the shell, and keeps it only when asked", async () => {
    const fake = await open(fakeBridge({ saved: false, fromEnv: true }));
    expect(screen.getByText("A key was found in your shell")).toBeTruthy();
    expect(fake.calls.savedKeys).toEqual([]);
    await click("Use it");
    expect(fake.calls.savedKeys).toEqual(["(from the shell)"]);
    expect(screen.queryByText("A key was found in your shell")).toBeNull();
  });

  it("takes a stack and a project, saving only what changed when it starts", async () => {
    const fake = fakeBridge();
    render(<App bridge={fake.bridge} />);
    // With a key already saved, setup comes from Settings.
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    await click("Run setup again");

    fireEvent.click(
      within(screen.getByRole("radiogroup", { name: "Starting stack" })).getByRole("radio", { name: "Haiku" }),
    );
    expect(screen.getByText("Haiku 5.5 takes every step.")).toBeTruthy();
    expect(fake.calls.lockWrites).toEqual([]);

    // Start is the filled button only once there's a project to start in.
    const start = () => screen.getByRole("button", { name: "Start using Shoji" });
    expect(start().classList.contains("solid")).toBe(false);
    await click("Open a folder…");
    expect(start().classList.contains("solid")).toBe(true);
    expect(prefs().repo).toBe("/work/pricing-page");
    expect(screen.getByRole("button", { name: /pricing-page/ }).getAttribute("aria-pressed")).toBe("true");
    await click("Start using Shoji");
    expect(parseLock(fake.files.stackLock!).versions.map((v) => v.stack)).toEqual([STACKS.haiku]);
    expect(prefs().setupDone).toBe(true);
    expect(screen.queryByRole("region", { name: "Setup" })).toBeNull();
    expect(screen.getByRole("textbox", { name: "Task" })).toBeTruthy();
  });

  it("says when a folder isn't a git repository", async () => {
    const fake = fakeBridge({ saved: true, fromEnv: false });
    fake.bridge.changes = async () => {
      throw new Error("not a git repository");
    };
    render(<App bridge={fake.bridge} />);
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    await click("Run setup again");
    await click("Open a folder…");
    expect(screen.getByText(/isn't a git repository/)).toBeTruthy();
    expect(screen.queryByText("Project notes")).toBeNull();
  });

  it("offers projects found in Claude Code and Codex after Shoji's own, each once", async () => {
    const fake = fakeBridge({ saved: false, fromEnv: false });
    fake.found.push(
      { path: "/code/axon", from: "Claude Code", at: 2 },
      { path: "/work/pricing-page", from: "Codex", at: 1 },
    );
    localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page" }));
    await open(fake);
    const project = screen.getByRole("region", { name: "Project" });
    await within(project).findByRole("button", { name: /axon/ });
    expect(within(project).getByText(/listed too/)).toBeTruthy();
    const rows = within(project)
      .getAllByRole("button")
      .filter((b) => b.classList.contains("proj"))
      .map((b) => b.textContent);
    expect(rows).toEqual(["pricing-page/work/pricing-page", "axonClaude Code · /code/axon"]);
    await click(/axon/);
    expect(prefs().repo).toBe("/code/axon");
  });

  it("doesn't list a stack test from before any project was open as a project", async () => {
    const fake = fakeBridge({ saved: false, fromEnv: false });
    fake.ledger.push({
      id: 1,
      task: "Stack test",
      repo: "",
      branch: "",
      stack: "balanced",
      startedAt: 1,
      committed: null,
      committedAt: null,
      runs: [{ id: 1, kind: "test", startedAt: 1, status: "ready", calls: [] }],
    });
    await open(fake);
    await act(async () => {});
    const project = screen.getByRole("region", { name: "Project" });
    expect(within(project).getAllByRole("button").filter((b) => b.classList.contains("proj"))).toEqual([]);
  });

  /** Opens setup with a project already chosen. */
  async function projectStep(fake = fakeBridge()) {
    localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page" }));
    render(<App bridge={fake.bridge} />);
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    await click("Run setup again");
    await screen.findByText("Project notes");
    return fake;
  }

  it("has Scout write the project's notes when asked, and shows what they cost", async () => {
    const fake = await projectStep();
    expect(screen.getByText(/Haiku 5.5 reads the project once and writes SHOJI.md/)).toBeTruthy();
    expect(fake.calls.notes).toEqual([]);
    await click("Write notes");
    expect(fake.calls.notes).toEqual([{ repo: "/work/pricing-page", stack: STACKS.balanced, cap: 0.05, privateFiles: DEFAULT_PRIVATE }]);
    expect(screen.getByText("Haiku 5.5 is reading pricing-page.")).toBeTruthy();
    expect(document.querySelector(".app")!.getAttribute("data-state")).toBe("running");

    const call = {
      role: "scout",
      step: "notes",
      model: "claude-haiku-5-5",
      effort: "low",
      inputTokens: 9000,
      outputTokens: 600,
      cacheWriteTokens: 0,
      cacheReadTokens: 0,
      cost: 0.0012,
      seconds: 2,
    } as const;
    fake.emitNotes(
      { type: "call", call },
      { type: "notes", result: { status: "ready", notes: "# Pricing page", cost: 0.0012 } },
    );
    fake.exit(0);
    expect(screen.getByText(/Written to SHOJI.md for \$0.0012/)).toBeTruthy();
    expect(screen.getByText("written")).toBeTruthy();
    expect(document.querySelector(".app")!.getAttribute("data-state")).toBe("idle");
  });

  it("tests the chosen stack once a provider is connected, and says which role can't run and why", async () => {
    const fake = await open();
    // Nothing to test until a provider is connected.
    expect(screen.queryByText("Test the stack")).toBeNull();
    fireEvent.change(screen.getByLabelText("Anthropic API key"), { target: { value: "sk-ant-test" } });
    // The first is Anthropic's; OpenAI's row has its own.
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: "Save" })[0]);
    });
    expect(screen.getByText(/Each model answers one short message.*It costs under a cent\./)).toBeTruthy();

    await click("Test");
    expect(fake.calls.tests).toEqual([expect.objectContaining({ stack: STACKS.balanced, cap: 0.05, repo: null })]);
    expect(screen.getByText("asking")).toBeTruthy();
    expect(document.querySelector(".app")!.getAttribute("data-state")).toBe("running");

    const gone = "Anthropic doesn't offer Opus 5.5 to your API key. Pick another model in Stack.";
    const seat = (role: "scout" | "plan" | "build" | "review") => ({ type: "seat" as const, role, model: STACKS.balanced[role].model });
    fake.emitTest(
      { ...seat("scout"), status: "answered", seconds: 0.6 },
      { ...seat("review"), status: "answered", seconds: 0.6 },
      { ...seat("build"), status: "answered", seconds: 0.9 },
      { ...seat("plan"), status: "failed", problem: gone },
      { type: "tested", result: { status: "failed", failed: ["plan"], cost: 0.0003 } },
    );
    fake.exit(1);
    expect(screen.getByText(`Plan: ${gone}`)).toBeTruthy();
    expect(screen.getByText("Scout, Build and Review answered.")).toBeTruthy();
    expect(document.querySelector(".app")!.getAttribute("data-state")).toBe("idle");

    // Another stack hasn't been tested, so the row offers the test again from the start.
    await act(async () => {
      fireEvent.click(screen.getByRole("radio", { name: "Haiku" }));
    });
    expect(screen.queryByText(`Plan: ${gone}`)).toBeNull();
    await click("Test");
    expect(fake.calls.tests[1].stack).toEqual(STACKS.haiku);
    fake.emitTest(
      ...(["scout", "plan", "build", "review"] as const).map((role) => ({
        type: "seat" as const,
        role,
        model: "claude-haiku-5-5",
        status: "answered" as const,
        seconds: 0.5,
      })),
      { type: "tested", result: { status: "ready", failed: [], cost: 0.0001 } },
    );
    expect(screen.getByText("Every model answered.")).toBeTruthy();
    expect(screen.getByText("answered")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Test/ })).toBeNull();
  });

  it("keeps notes the project already has", async () => {
    const fake = fakeBridge();
    fake.files.hasNotes = true;
    await projectStep(fake);
    await click("Write notes");
    expect(screen.getByText(/already has a SHOJI.md/)).toBeTruthy();
    expect(document.querySelector(".app")!.getAttribute("data-state")).toBe("idle");
  });

  it("says why the notes stopped, and offers to try again", async () => {
    const fake = await projectStep();
    await click("Write notes");
    fake.emitNotes({
      type: "notes",
      result: {
        status: "stopped",
        reason: "Stopped at $0.05: the next call could pass the $0.05 limit.",
        notes: "",
        cost: 0.05,
      },
    });
    fake.exit(1);
    expect(screen.getByText(/the next call could pass/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});
