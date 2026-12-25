import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { RuntimeEvent, ThreadResult } from "../../runtime/src/events";
import App from "../App";
import { fakeBridge } from "../test/fakeBridge";
import { foldRun } from "./fold";

const SONNET = "claude-sonnet-5-5";
const HAIKU = "claude-haiku-5-5";
const build: RuntimeEvent = { type: "step", step: "build", role: "build", model: SONNET, status: "running" };
const built = (output: string): RuntimeEvent => ({ type: "step", step: "build", role: "build", model: SONNET, status: "done", output });
const starts = (command: string, before?: true): RuntimeEvent => ({
  type: "command",
  step: "build",
  command,
  status: "running",
  at: Date.now(),
  ...(before && { before }),
});
const prints = (text: string): RuntimeEvent => ({ type: "output", step: "build", text });
const ends = (command: string, ok = true): RuntimeEvent => ({ type: "command", step: "build", command, status: "done", ok, seconds: 2.4 });
const result = (status: ThreadResult["status"], plan = ""): RuntimeEvent => ({
  type: "result",
  result: {
    status,
    plan,
    diff: "",
    review: "",
    checks: [],
    escalated: false,
    cost: 0.01,
    costByRole: { scout: 0.01, plan: 0, build: 0, review: 0 },
  },
});

const shown = () => screen.queryByRole("tabpanel")?.getAttribute("aria-label") ?? null;
const log = () => screen.queryByRole("region", { name: "What Shoji ran" });

async function startThread(prefs: object = {}) {
  localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", planFirst: false, ...prefs }));
  const fake = fakeBridge();
  render(<App bridge={fake.bridge} />);
  const task = await screen.findByRole("textbox", { name: "Task" });
  fireEvent.change(task, { target: { value: "Add annual pricing" } });
  await act(async () => {
    fireEvent.keyDown(task, { key: "Enter" });
  });
  return fake;
}

/** Longer than a command goes on before the panel opens on it. */
const aMoment = () => act(async () => void (await new Promise((done) => setTimeout(done, 800))));

describe("running a task", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response()),
    );
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("opens the side panel on a test run, live, once it takes a moment", async () => {
    const fake = await startThread();
    await fake.emit(build, starts("npm test"), prints("RUN v3\n"));
    expect(shown()).toBeNull();
    await aMoment();
    expect(shown()).toBe("Terminal");
    expect(log()!.textContent).toContain("npm test");
    expect(log()!.textContent).toContain("RUN v3");
    await fake.emit(prints("12 passed\n"), ends("npm test"));
    expect(log()!.textContent).toContain("12 passed");
    expect(log()!.querySelector("[aria-label='Passed']")).toBeTruthy();
  });

  it("moves on from the file it opened by itself, but not from a tab the person picked", async () => {
    const fake = await startThread();
    await fake.emit(build, { type: "tool", step: "build", tool: "write_file", target: "src/Card.tsx" });
    expect(shown()).toBe("Code");
    await fake.emit(starts("npm test"));
    await aMoment();
    expect(shown()).toBe("Terminal");
    await fake.emit(ends("npm test"));
    fireEvent.click(screen.getByRole("tab", { name: /^Code/ }));
    await fake.emit(starts("npm run build"));
    await aMoment();
    expect(shown()).toBe("Code");
  });

  it("goes back to what changed once the run ends, unless the person picked the tab", async () => {
    const fake = await startThread();
    await fake.emit(build, { type: "tool", step: "build", tool: "write_file", target: "src/Card.tsx" }, starts("npm test"));
    await aMoment();
    expect(shown()).toBe("Terminal");
    await fake.emit(ends("npm test"), result("ready"));
    await act(async () => fake.exit(0));
    expect(shown()).toBe("Code");
  });

  it("leaves the panel shut for a command that's over at once, and when that's switched off", async () => {
    const fake = await startThread();
    await fake.emit(build, starts("ls"), prints("a.ts\n"), ends("ls"));
    await aMoment();
    expect(shown()).toBeNull();
    cleanup();
    const off = await startThread({ autoPanel: false });
    await off.emit(build, starts("npm test"));
    await aMoment();
    expect(shown()).toBeNull();
  });

  it("says the checks are running between the steps, and which look at the project as it was", async () => {
    const fake = await startThread();
    await fake.emit(starts("npm test", true));
    expect(document.querySelector(".stage")?.textContent).toContain("Checking the project before the change");
    await fake.emit(ends("npm test"), { type: "baseline", failingBefore: [], failingTestsBefore: [] }, build, built("Done."));
    await fake.emit({ type: "doing", step: "build", what: "checks", at: Date.now() }, starts("npm test"));
    expect(document.querySelector(".stage")?.textContent).toContain("Running the checks");
    expect(document.querySelector(".st.now")?.textContent).toContain("Running npm test");
  });

  it("switches to Auto from the ask, and allows the one that waits", async () => {
    const fake = await startThread();
    await fake.emit(build, { type: "ask", step: "build", command: "npm install zod" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Stop asking" }));
    });
    expect(fake.calls.answers).toEqual([true]);
    expect(fake.calls.answeredWith).toEqual(["auto"]);
    expect(JSON.parse(localStorage.getItem("shoji.prefs")!).permission).toBe("auto");
    expect(screen.getByText("Commands run on their own now, except risky ones")).toBeTruthy();
  });

  it("still waits for an answer to a risky command after switching to Auto", async () => {
    const fake = await startThread();
    await fake.emit(build, { type: "ask", step: "build", command: "git push origin main" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Stop asking" }));
    });
    expect(fake.calls.answers).toEqual([]);
    const ask = screen.getByRole("alertdialog", { name: "Allow this command?" });
    expect(ask.textContent).toContain("this one changes git history or a remote");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    });
    expect(fake.calls.answeredWith).toEqual(["auto"]);
  });

  it("shows a task that only asked something as an answer", () => {
    const run = foldRun([
      { type: "step", step: "scout", role: "scout", model: HAIKU, status: "running" },
      { type: "step", step: "scout", role: "scout", model: HAIKU, status: "done", output: "TITLE: Run it\nANSWER: Run `npm run dev`." },
      result("answered"),
    ]);
    expect(run.steps.map((s) => [s.name, s.output])).toEqual([["answer", "Run `npm run dev`."]]);
  });

  it("keeps a thread ready when a change turns out to be a question", async () => {
    const fake = await startThread();
    await fake.emit(build, built("Added it."), result("ready", "1. Add it."));
    await fake.exit(0);
    const box = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(box, { target: { value: "make sense of the test setup for me" } });
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    expect(fake.calls.starts).toHaveLength(2);
    await fake.emit(
      { type: "step", step: "changes", role: "build", model: SONNET, status: "running" },
      { type: "step", step: "changes", role: "build", model: SONNET, status: "done", output: "ANSWER: Run `npm test`." },
      result("answered", "1. Add it."),
    );
    await fake.exit(0);
    await waitFor(() => expect(document.querySelector(".stage")?.textContent).toContain("Ready to accept"));
    expect(document.querySelector(".convo")?.textContent).not.toContain("ANSWER:");
  });

  it("leads with Accept when the thread began with a question and then changed something", async () => {
    const fake = await startThread();
    await fake.emit(
      { type: "step", step: "scout", role: "scout", model: HAIKU, status: "running" },
      { type: "step", step: "scout", role: "scout", model: HAIKU, status: "done", output: "ANSWER: 1. Round the corners." },
      result("answered"),
    );
    await fake.exit(0);
    const box = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(box, { target: { value: "do the first one" } });
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    fake.project.diff = "diff --git a/src/App.tsx b/src/App.tsx\n--- a/src/App.tsx\n+++ b/src/App.tsx\n@@ -1 +1 @@\n-old\n+new\n";
    await fake.emit(
      { type: "step", step: "changes", role: "build", model: SONNET, status: "running" },
      { type: "step", step: "changes", role: "build", model: SONNET, status: "done", output: "Rounded them." },
      result("ready"),
    );
    await fake.exit(0);
    await screen.findByRole("button", { name: "Accept and commit" });
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit the task" })).toBeNull();

    // A later run that breaks off picks that work up. Starting again would throw it away.
    fireEvent.change(box, { target: { value: "make them rounder" } });
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    await fake.emit(result("failed"));
    await fake.exit(1);
    await screen.findByRole("button", { name: /^Pick up where it stopped, up to/ });
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();

    // Build is told which request broke off, also when picking it up breaks off too.
    for (const _ of [1, 2]) {
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: /^Pick up where it stopped, up to/ }));
      });
      const { notes } = fake.calls.starts.at(-1)!.changes!;
      expect(notes).toMatch(/^The last run was stopped before it finished/);
      expect(notes).toMatch(/isn't finished:\nmake them rounder$/);
      await fake.emit(result("failed"));
      await fake.exit(1);
      await screen.findByRole("button", { name: /^Pick up where it stopped, up to/ });
    }
  });

  it("only runs the tests when that's all the person asked, and says how they came out", async () => {
    const fake = await startThread();
    await fake.emit(build, built("Added it."), result("needs-work", "1. Add it."));
    await fake.exit(0);
    const box = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(box, { target: { value: "try the testing once more" } });
    expect(screen.getByRole("button", { name: "How this is sent: Run the tests" })).toBeTruthy();
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    expect(fake.calls.starts[1].changes?.kind).toBe("checks");
    const ran = { command: "npm test", ok: false, output: "3 failed", failedBefore: true };
    const done = result("answered", "1. Add it.") as Extract<RuntimeEvent, { type: "result" }>;
    await fake.emit(
      { type: "checks", step: "checks", results: [ran] },
      { type: "result", result: { ...done.result, checks: [ran], reason: "npm test fails, and failed the same way before." } },
    );
    await fake.exit(0);
    expect(screen.getByText("npm test fails, and failed the same way before.")).toBeTruthy();
    expect(document.querySelector(".review .sum")?.textContent).toContain("1 check failing, as before");
    // The work stands where it stood.
    expect(document.querySelector(".stage")?.textContent).toContain("Needs work");
  });

  it("doesn't call a check old when it can't tell what fails in it", async () => {
    const fake = await startThread();
    const checks = [
      { command: "npm test", ok: true, output: "" },
      { command: "cargo test", ok: false, output: "error: no lock file", failedBefore: true, unsure: true },
    ];
    const done = result("ready", "1. Add it.") as Extract<RuntimeEvent, { type: "result" }>;
    await fake.emit(build, built("Added it."), { type: "checks", step: "build", results: checks }, { type: "result", result: { ...done.result, checks } });
    await fake.exit(0);
    expect(document.querySelector(".review .sum")?.textContent).toContain("1 check passed, 1 couldn't be compared");
  });
});

describe("a follow-up", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });
  const say = async (text: string) => {
    const box = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(box, { target: { value: text } });
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
  };
  type Sent = { changes?: { earlier?: { said: { from: string; text: string }[]; checks: { command: string; output: string }[] } } };

  it("carries what was said before it and what the checks last printed", async () => {
    const fake = await startThread();
    const failed = { command: "npm run test", ok: false, output: "TypeError: badge is not a function" };
    await fake.emit(build, built("Added the badge."), { type: "checks", step: "check", results: [failed] } as RuntimeEvent, result("needs-work"));
    await fake.exit(1);
    expect((fake.calls.starts[0] as Sent).changes).toBeUndefined();

    await say("how else could the badge look?");
    // The task itself goes with every run, so only the answer to it is passed on.
    expect((fake.calls.starts[1] as Sent).changes?.earlier).toEqual({
      said: [{ from: "shoji", text: "Added the badge." }],
      checks: [failed],
    });
    const answer = (status: "running" | "done") =>
      ({ type: "step", step: "answer", role: "scout", model: HAIKU, status, ...(status === "done" && { output: "Two ways: smaller, or an icon." }) }) as RuntimeEvent;
    await fake.emit(answer("running"), answer("done"), result("answered"));
    await fake.exit(0);

    await say("make it the second one");
    expect((fake.calls.starts[2] as Sent).changes?.earlier).toEqual({
      said: [
        { from: "shoji", text: "Added the badge." },
        { from: "person", text: "how else could the badge look?" },
        { from: "shoji", text: "Two ways: smaller, or an icon." },
      ],
      checks: [failed],
    });
  });
});
