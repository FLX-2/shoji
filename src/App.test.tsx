import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import App from "./App";
import { fakeBridge } from "./test/fakeBridge";

afterEach(cleanup);

describe("app shell", () => {
  it("opens on Home, with the places in the sidebar and Home as the first tab", () => {
    render(<App bridge={fakeBridge().bridge} />);
    const places = screen.getByRole("navigation", { name: "App sections" });
    const labels = Array.from(places.querySelectorAll("button")).map((b) => b.textContent);
    expect(labels).toEqual(["New threadCtrl N", "Receipts", "Stack", "Agents"]);
    expect(screen.getByRole("tab", { name: "Home" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("button", { name: "Settings" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "The right model for every step." })).toBeTruthy();
  });

  it("switches place from the sidebar", () => {
    render(<App bridge={fakeBridge().bridge} />);
    fireEvent.click(screen.getByRole("button", { name: "Receipts" }));
    expect(screen.getByRole("button", { name: "Receipts" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("tab", { name: "Home" }).getAttribute("aria-selected")).toBe("false");
    expect(screen.getByRole("heading", { level: 1, name: "Receipts" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Home" }));
    expect(screen.getByRole("heading", { level: 1, name: "The right model for every step." })).toBeTruthy();
  });

  it("starts idle, so nothing is lit red", () => {
    render(<App bridge={fakeBridge().bridge} />);
    expect(document.querySelector(".app")?.getAttribute("data-state")).toBe("idle");
    expect(screen.getByRole("status").textContent).toBe("idle");
  });

  it("draws its own window buttons where the system's title bar is off", () => {
    render(<App bridge={fakeBridge().bridge} />);
    const titlebar = document.querySelector(".titlebar")!;
    const buttons = Array.from(titlebar.querySelectorAll("button")).map(
      (b) => b.getAttribute("aria-label") ?? b.textContent,
    );
    expect(buttons).toEqual(["Hide the sidebar", "Home", "New thread", "Search", "Minimize", "Maximize", "Close"]);
  });
});
