import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { RuntimeEvent } from "../../runtime/src/events";
import { STACKS } from "../../runtime/src/stack";
import App from "../App";
import { localStack } from "../stack/ollama";
import { handOffs, whoRuns } from "../stack/routes";
import { fakeBridge } from "../test/fakeBridge";

const LOCAL = localStack(["ollama/gemma4:31b", "ollama/qwen3:4b"]);

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("where a thread can be handed", () => {
  const all = () => true;

  it("offers the person's own stack and each preset they can run, marking the one in use", () => {
    const options = handOffs(STACKS.balanced, STACKS.balanced, [{ name: "On this computer", stack: LOCAL }], all);
    expect(options.map((o) => [o.name, o.who, o.current])).toEqual([
      ["Your stack", "Anthropic", true],
      ["On this computer", "Ollama", false],
    ]);
  });

  it("offers nothing when there's nowhere else to go, or nothing the person can run", () => {
    expect(handOffs(STACKS.balanced, STACKS.balanced, [], all)).toEqual([]);
    expect(
      handOffs(STACKS.balanced, STACKS.balanced, [{ name: "On this computer", stack: LOCAL }], (m) => !m.startsWith("ollama/")),
    ).toEqual([]);
  });

  it("names everyone a mixed stack runs on", () => {
    expect(whoRuns({ ...LOCAL, review: STACKS.balanced.review })).toBe("Ollama and Anthropic");
  });
});

describe("handing a thread to another stack", () => {
  const ready: RuntimeEvent = {
    type: "result",
    result: {
      status: "needs-work",
      plan: "1. Add a billing toggle.",
      diff: "",
      review: "VERDICT: REQUEST CHANGES",
      checks: [],
      escalated: false,
      cost: 0.02,
      costByRole: { scout: 0, plan: 0.01, build: 0.01, review: 0 },
    },
  };

  async function finishedThread(local: string[] | null) {
    const fake = fakeBridge();
    fake.ollama.models = local;
    localStorage.setItem("shoji.prefs", JSON.stringify({ setupDone: true, repo: "/work/pricing-page", planFirst: false }));
    render(<App bridge={fake.bridge} />);
    const task = await screen.findByRole("textbox", { name: "Task" });
    fireEvent.change(task, { target: { value: "Add an annual toggle" } });
    await act(async () => {
      fireEvent.keyDown(task, { key: "Enter" });
    });
    fake.emit(ready);
    fake.exit(0);
    await act(async () => {});
    return fake;
  }

  const chip = () => screen.getByRole("button", { name: /^Runs on / });

  it("moves the thread's next runs to Ollama at any time, and keeps it for a reopened thread", async () => {
    const fake = await finishedThread(["gemma4:31b", "qwen3:4b"]);
    expect(chip().textContent).toBe("Anthropic");
    await act(async () => fireEvent.click(chip()));
    const menu = screen.getByRole("menu", { name: "Hand this thread to" });
    expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent)).toEqual([
      "Your stack✓",
      "On this computerOllama",
      "Claude checksOllama and Anthropic",
    ]);
    await act(async () => fireEvent.click(within(menu).getByRole("menuitem", { name: /On this computer/ })));
    expect(chip().textContent).toBe("Ollama");
    expect(fake.calls.stacks).toEqual([{ thread: 1, stack: LOCAL }]);
    // Off the person's own stack, no tier is picked.
    const tiers = screen.getByRole("radiogroup", { name: "Quality" });
    expect(within(tiers).queryByRole("radio", { checked: true })).toBeNull();

    const box = screen.getByRole("textbox", { name: /Message|Task|Ask/ });
    fireEvent.change(box, { target: { value: "Make the toggle say Yearly" } });
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
    expect(fake.calls.starts[1]).toMatchObject({ stack: LOCAL, changes: { thread: 1 } });
  });

  it("goes back to the person's own stack by its tier", async () => {
    const fake = await finishedThread(["gemma4:31b", "qwen3:4b"]);
    await act(async () => fireEvent.click(chip()));
    await act(async () => fireEvent.click(screen.getByRole("menuitem", { name: /On this computer/ })));
    await act(async () =>
      fireEvent.click(within(screen.getByRole("radiogroup", { name: "Quality" })).getByRole("radio", { name: "Balanced" })),
    );
    expect(chip().textContent).toBe("Anthropic");
    expect(fake.calls.stacks.at(-1)?.stack).toEqual(STACKS.balanced);
  });

  it("takes the menu's first pick while the person is writing in the box", async () => {
    // The box opens when written in, and the menu is drawn outside it. Going to the menu once closed the box, so
    // the pick landed while it opened again and was dropped.
    await finishedThread(["gemma4:31b", "qwen3:4b"]);
    const box = screen.getAllByRole("textbox").at(-1)!;
    await act(async () => box.focus());
    // Past the moment just after the box opens, when a click is taken as the second press of a double click.
    await act(() => new Promise((done) => setTimeout(done, 550)));
    await act(async () => fireEvent.click(chip()));
    const item = screen.getByRole("menuitem", { name: /On this computer/ });
    await act(async () => item.focus());
    await act(async () => fireEvent.click(item, { detail: 1 }));
    expect(chip().textContent).toBe("Ollama");
  });

  it("isn't offered with nothing else connected", async () => {
    await finishedThread(null);
    expect(screen.queryByRole("button", { name: /^Runs on / })).toBeNull();
  });
});
