import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Confirm } from "./Confirm";

describe("a step that can't be taken back", () => {
  afterEach(cleanup);

  function ask() {
    const onYes = vi.fn();
    const onNo = vi.fn();
    render(<Confirm ask="Remove the key?" yes="Remove" onYes={onYes} onNo={onNo} />);
    return { onYes, onNo };
  }

  it("asks with Cancel first, and the focus on it", () => {
    ask();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Cancel", "Remove"]);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));
  });

  it("isn't answered by the second half of a double press", () => {
    const { onYes } = ask();
    fireEvent.click(screen.getByRole("button", { name: "Remove" }), { detail: 2 });
    expect(onYes).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Remove" }), { detail: 1 });
    expect(onYes).toHaveBeenCalledOnce();
  });

  it("backs out on Escape, and nothing around it hears the key", () => {
    const { onNo } = ask();
    const heard = vi.fn();
    window.addEventListener("keydown", heard);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    window.removeEventListener("keydown", heard);
    expect(onNo).toHaveBeenCalledOnce();
    expect(heard).not.toHaveBeenCalled();
  });
});
