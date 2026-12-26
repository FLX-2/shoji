import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import App from "../App";
import { fakeBridge } from "../test/fakeBridge";

describe("what runs without asking", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  async function setUp(saved: object = {}) {
    localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", planFirst: false, ...saved }));
    const fake = fakeBridge();
    render(<App bridge={fake.bridge} />);
    return fake;
  }
  const send = async (text: string) => {
    const task = await screen.findByRole("textbox", { name: "Task" });
    fireEvent.change(task, { target: { value: text } });
    await act(async () => {
      fireEvent.keyDown(task, { key: "Enter" });
    });
  };

  it("is Ask until the person picks Auto or Full access in Settings, and each run carries it", async () => {
    const fake = await setUp();
    await send("Restyle the pricing table");
    expect(fake.calls.starts[0].permission).toBeUndefined();
    await act(async () => fake.exit(0));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    });
    fireEvent.click(screen.getByRole("button", { name: "Tools and commands" }));
    const ask = screen.getByRole("radio", { name: "Ask" });
    expect(ask.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: "Auto" }));
    // All three are explained at once, the one in use brighter.
    expect(document.querySelectorAll(".d.mode")).toHaveLength(3);
    expect(document.querySelector(".d.mode[data-on]")!.textContent).toMatch(/^Auto Commands run on their own, except/);
    expect(JSON.parse(localStorage.getItem("shoji.prefs")!).permission).toBe("auto");

    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Home" }));
    });
    await send("Add a footer");
    expect(fake.calls.starts[1].permission).toBe("auto");
  });

  it("says why a command still asks under Auto", async () => {
    const fake = await setUp({ permission: "auto" });
    await send("Ship it");
    fake.emit(
      { type: "step", step: "build", role: "build", model: "claude-sonnet-5-5", status: "running" },
      { type: "ask", step: "build", command: "git push origin main" },
    );
    expect(screen.getByRole("alertdialog", { name: "Allow this command?" }).textContent).toContain(
      "Auto runs commands on its own, but this one changes git history or a remote, so it waits for you.",
    );
  });
});
