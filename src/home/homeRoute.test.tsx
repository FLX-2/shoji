import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { STACKS } from "../../runtime/src/stack";
import App from "../App";
import { fakeBridge } from "../test/fakeBridge";

/** Home with the plan check on, so a full task pauses after its plan. */
async function home(prefs: object = {}) {
  localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", cap: 0.5, ...prefs }));
  const fake = fakeBridge();
  render(<App bridge={fake.bridge} />);
  const box = (await screen.findByRole("textbox", { name: "Task" })) as HTMLTextAreaElement;
  const type = (text: string) => fireEvent.change(box, { target: { value: text } });
  const send = async () => {
    await act(async () => {
      fireEvent.keyDown(box, { key: "Enter" });
    });
  };
  const how = () => screen.getByRole("button", { name: /^How this is sent/ });
  /** What the box says, then the seat and model its tooltip names. */
  const mark = () => [how().textContent, how().title.split(/\. (?=[A-Z])/)[0]];
  const pick = (route: RegExp) => {
    fireEvent.click(how());
    fireEvent.click(screen.getByRole("menuitemradio", { name: route }));
  };
  /** Whether the + menu offers to check the plan. */
  const checksPlan = () => {
    fireEvent.click(screen.getByRole("button", { name: "More for this task" }));
    const offered = screen.queryByRole("menuitemcheckbox", { name: /Check the plan first/ }) !== null;
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    return offered;
  };
  return { fake, type, send, mark, pick, checksPlan };
}

describe("routing from Home", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("takes the full route for a task, and checks the plan first", async () => {
    const { fake, type, send, mark, checksPlan } = await home();
    type("Add an annual toggle to the pricing cards");
    expect(mark()).toEqual(["Full task · Standard", "Full task · Plan on Opus 5.5"]);
    expect(checksPlan()).toBe(true);
    await send();
    expect(fake.calls.starts[0].planOnly).toBe(true);
    expect(fake.calls.starts[0].quick).toBeUndefined();
  });

  it("skips the plan for a small edit", async () => {
    const { fake, type, send, mark, checksPlan } = await home();
    type("Rename the Save button to Keep");
    expect(mark()).toEqual(["Quick change · Standard", "Quick change · Build on Sonnet 5.5"]);
    // A quick change has no plan to check.
    expect(checksPlan()).toBe(false);
    await send();
    expect(fake.calls.starts[0]).toMatchObject({ task: "Rename the Save button to Keep", quick: true });
    expect(fake.calls.starts[0].planOnly).toBeUndefined();
  });

  it("answers a question without changing anything", async () => {
    const { fake, type, send, mark } = await home();
    type("Where is the pricing data loaded?");
    expect(mark()).toEqual(["Answer", "Answer · Scout on Haiku 5.5"]);
    await send();
    expect(fake.calls.starts[0]).toMatchObject({ task: "Where is the pricing data loaded?", answer: true });
    expect(fake.calls.starts[0].planOnly).toBeUndefined();
    await act(async () => {
      fake.emit(
        { type: "step", step: "answer", role: "scout", model: "claude-haiku-5-5", status: "running" },
        { type: "step", step: "answer", role: "scout", model: "claude-haiku-5-5", status: "done", output: "In api.ts." },
        {
          type: "result",
          result: {
            status: "answered",
            plan: "",
            diff: "",
            review: "",
            checks: [],
            escalated: false,
            cost: 0.01,
            costByRole: { scout: 0.01, plan: 0, build: 0, review: 0 },
          },
        },
      );
      fake.exit(0);
    });
    expect(screen.getByText("In api.ts.")).toBeTruthy();
    // An answer has nothing to try again.
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("takes the route picked in the menu, and only Shoji's guess when Settings allows it", async () => {
    const { fake, type, send, mark, pick } = await home({ routeForMe: false });
    type("Rename the Save button to Keep");
    // Without guessing, every task takes the full route.
    expect(mark()).toEqual(["Full task · Standard", "Full task · Plan on Opus 5.5"]);
    pick(/^Quick change/);
    expect(mark()).toEqual(["Quick change · Standard", "Quick change · Build on Sonnet 5.5"]);
    await send();
    expect(fake.calls.starts[0].quick).toBe(true);
  });

  it("hands the task to a lead only when the person picks it, and shows the lead's answer", async () => {
    const { fake, type, send, mark, pick, checksPlan } = await home();
    type("Is the pricing data cached?");
    expect(mark()[0]).not.toMatch(/^Lead decides/);
    pick(/^Lead decides/);
    expect(mark()).toEqual(["Lead decides · Standard", "Lead decides · Lead on Haiku 5.5"]);
    // A lead decides whether to plan, so there's no plan to check first.
    expect(checksPlan()).toBe(false);
    await send();
    expect(fake.calls.starts[0]).toMatchObject({ task: "Is the pricing data cached?", lead: true });
    expect(fake.calls.starts[0].planOnly).toBeUndefined();
    await act(async () => {
      fake.emit(
        { type: "step", step: "lead", role: "scout", model: "claude-haiku-5-5", status: "running" },
        { type: "step", step: "scout", role: "scout", model: "claude-haiku-5-5", status: "running" },
        { type: "step", step: "scout", role: "scout", model: "claude-haiku-5-5", status: "done", output: "It's read once." },
        { type: "step", step: "lead", role: "scout", model: "claude-haiku-5-5", status: "done", output: "" },
        { type: "step", step: "answer", role: "scout", model: "claude-haiku-5-5", status: "running" },
        { type: "step", step: "answer", role: "scout", model: "claude-haiku-5-5", status: "done", output: "Yes, for an hour." },
        {
          type: "result",
          result: {
            status: "answered",
            plan: "",
            diff: "",
            review: "",
            checks: [],
            escalated: false,
            cost: 0.01,
            costByRole: { scout: 0.01, plan: 0, build: 0, review: 0 },
          },
        },
      );
      fake.exit(0);
    });
    expect(document.querySelector(".amsg .route")?.textContent).toMatch(/^Lead /);
    expect(screen.getByText("Yes, for an hour.")).toBeTruthy();
  });

  it("starts with a named seat on a named model, for that run only", async () => {
    const { fake, type, send, mark } = await home({ planFirst: false });
    type("@plan on sonnet: add a FAQ page");
    expect(mark()).toEqual(["Full task on Sonnet 5.5 · Standard", "Full task · Plan on Sonnet 5.5"]);
    await send();
    expect(fake.calls.starts[0]).toMatchObject({ task: "add a FAQ page", ask: "add a FAQ page" });
    expect(fake.calls.starts[0].stack).toEqual({
      ...STACKS.balanced,
      plan: { ...STACKS.balanced.plan, model: "claude-sonnet-5-5" },
    });
  });
});
