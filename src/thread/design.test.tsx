import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { RuntimeEvent } from "../../runtime/src/events";
import App from "../App";
import { fakeBridge } from "../test/fakeBridge";
import { isPicked, pickedIn, pickedName, pickNote, type Picked } from "./pick";

const BUTTON: Picked = {
  page: "/pricing",
  tag: "button",
  selector: "main > section.cards > button.toggle",
  text: "Yearly",
  html: '<button class="toggle">Yearly</button>',
  styles: { "font-size": "14px", color: "rgb(20, 20, 20)" },
  size: { width: 96, height: 32 },
  component: { name: "BillingToggle", file: "src/BillingToggle.tsx:12" },
};

describe("a picked element", () => {
  it("goes to Build with what finds it and how it looks now", () => {
    const note = pickNote(BUTTON, "Make it the same height as the cards' buttons ");
    expect(note.split("\n").slice(0, 7)).toEqual([
      "On the page /pricing, change this element: Make it the same height as the cards' buttons",
      "",
      "- Element: `main > section.cards > button.toggle`",
      "- Drawn by: BillingToggle (src/BillingToggle.tsx:12)",
      '- Its text: "Yearly"',
      "- Size on screen: 96 × 32 px",
      "- Styles now: font-size: 14px; color: rgb(20, 20, 20)",
    ]);
    expect(note).toContain('```html\n<button class="toggle">Yearly</button>\n```');
  });

  it("reads back as the person's words and the element, for the conversation", () => {
    expect(pickedIn(pickNote(BUTTON, "Make it taller\nand bolder"))).toEqual({ note: "Make it taller\nand bolder", page: "/pricing", element: "button in BillingToggle" });
    expect(pickedIn(pickNote({ ...BUTTON, component: null }, "Make it taller"))?.element).toBe("button");
    expect(pickedIn("On the page /pricing, change this element: the button")).toBeUndefined();
  });

  it("is named by its component, or else by its words", () => {
    expect(pickedName(BUTTON)).toBe("button in BillingToggle");
    expect(pickedName({ ...BUTTON, component: null, text: "Choose the Business plan today\nNo card needed" })).toBe(
      "button “Choose the Business plan…”",
    );
    expect(pickedName({ ...BUTTON, component: null, text: "" })).toBe("button");
  });

  it("is only believed when the page's message has every field", () => {
    expect(isPicked({ shoji: "picked", ...BUTTON })).toBe(true);
    expect(isPicked({ shoji: "picked", ...BUTTON, component: null })).toBe(true);
    expect(isPicked({ shoji: "picked", ...BUTTON, styles: { color: 3 } })).toBe(false);
    expect(isPicked({ shoji: "picked", ...BUTTON, size: undefined })).toBe(false);
    expect(isPicked({ ...BUTTON })).toBe(false);
    expect(isPicked("picked")).toBe(false);
  });
});

const result: RuntimeEvent = {
  type: "result",
  result: {
    status: "ready",
    plan: "1. Add a billing toggle.",
    diff: "",
    review: "VERDICT: APPROVE",
    checks: [{ command: "pnpm test", ok: true, output: "" }],
    escalated: false,
    cost: 0.12,
    costByRole: { scout: 0, plan: 0, build: 0, review: 0 },
  },
};

describe("Pick in Preview", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response()));
    localStorage.setItem("shoji.prefs", JSON.stringify({ repo: "/work/pricing-page", planFirst: false }));
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  async function openPreview(fake = fakeBridge()) {
    render(<App bridge={fake.bridge} />);
    const task = await screen.findByRole("textbox", { name: "Task" });
    fireEvent.change(task, { target: { value: "Add a toggle" } });
    await act(async () => {
      fireEvent.keyDown(task, { key: "Enter" });
    });
    await act(async () => {
      fireEvent.keyDown(window, { key: "3", ctrlKey: true });
    });
    return fake;
  }

  /** A message as the previewed page sends it, from its own window and address. */
  const fromPage = (data: unknown, origin = "http://127.0.0.1:47100") => {
    const frame = screen.getByTitle(/^Preview at/) as HTMLIFrameElement;
    act(() => {
      window.dispatchEvent(new MessageEvent("message", { data, origin, source: frame.contentWindow }));
    });
  };

  it("isn't offered while the work is running", async () => {
    await openPreview();
    expect(screen.getByTitle("Preview at 1280 px")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pick" })).toBeNull();
  });

  it("loads the page through the picker, and sends the picked element and the person's words to Build", async () => {
    const fake = await openPreview();
    fake.emit(result);
    fake.exit(0);

    const pick = screen.getByRole("button", { name: "Pick" });
    await act(async () => {
      fireEvent.click(pick);
    });
    expect(fake.calls.proxied).toEqual(["http://localhost:5173"]);
    const frame = screen.getByTitle("Preview at 1280 px") as HTMLIFrameElement;
    expect(frame.getAttribute("src")).toBe("http://127.0.0.1:47100");
    expect(pick.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText(/^Click a part of the page to change it/)).toBeTruthy();

    // The page's picker says it's ready, and is told to start.
    const told = vi.spyOn(frame.contentWindow!, "postMessage");
    fromPage({ shoji: "pick-ready" });
    expect(told).toHaveBeenCalledWith({ shoji: "pick", on: true }, "*");

    // Anything from another address is not the page's picker.
    fromPage({ shoji: "picked", ...BUTTON }, "http://localhost:9999");
    expect(screen.queryByRole("textbox", { name: "What should change" })).toBeNull();

    fromPage({ shoji: "picked", ...BUTTON });
    expect(document.querySelector(".pkwhat")?.textContent).toBe("button in BillingToggle");
    expect(pick.getAttribute("aria-pressed")).toBe("false");
    expect(told).toHaveBeenLastCalledWith({ shoji: "pick", on: false, hold: true }, "*");

    const words = screen.getByRole("textbox", { name: "What should change" });
    const send = screen.getByRole("button", { name: "Send to Build" }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(words, { target: { value: "Make it the same height as the cards' buttons" } });
    await act(async () => {
      fireEvent.click(send);
    });
    expect(fake.calls.starts[1].changes?.notes).toBe(
      pickNote(BUTTON, "Make it the same height as the cards' buttons"),
    );
    expect([...document.querySelectorAll(".umsg")].at(-1)!.textContent).toBe("Make it the same height as the cards' buttonsbutton in BillingToggle");
    expect(document.querySelector(".pkbar")).toBeNull();
    // The page stops outlining it once it's sent.
    expect(told).toHaveBeenLastCalledWith({ shoji: "pick", on: false }, "*");
  });

  it("stops picking on Escape, and a second Pick needs no new proxy", async () => {
    const fake = await openPreview();
    fake.emit(result);
    fake.exit(0);
    const pick = screen.getByRole("button", { name: "Pick" });
    await act(async () => {
      fireEvent.click(pick);
    });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(pick.getAttribute("aria-pressed")).toBe("false");
    expect(document.querySelector(".pkbar")).toBeNull();

    const frame = screen.getByTitle("Preview at 1280 px") as HTMLIFrameElement;
    const told = vi.spyOn(frame.contentWindow!, "postMessage");
    await act(async () => {
      fireEvent.click(pick);
    });
    expect(told).toHaveBeenCalledWith({ shoji: "pick", on: true }, "*");
    expect(fake.calls.proxied).toHaveLength(1);
    // The page can stop it too.
    fromPage({ shoji: "pick-off" });
    expect(pick.getAttribute("aria-pressed")).toBe("false");
  });

  it("says when the picker can't be added", async () => {
    const fake = fakeBridge();
    fake.bridge.previewProxy = async () => {
      throw "Preview proxies only a dev server on this computer";
    };
    await openPreview(fake);
    fake.emit(result);
    fake.exit(0);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Pick" }));
    });
    expect(screen.getByRole("alert").textContent).toMatch(/only a dev server on this computer/);
    expect(screen.getByRole("button", { name: "Pick" }).getAttribute("aria-pressed")).toBe("false");
  });
});
