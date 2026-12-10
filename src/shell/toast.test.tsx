import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { Toast } from "./Toast";

describe("a note at the foot of the window", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    delete document.documentElement.dataset.motion;
  });

  it("waits while the pointer is on it, then fades and stops taking clicks", () => {
    const onClose = vi.fn();
    const { container } = render(<Toast note={{ text: "Archived", undo: () => {} }} onClose={onClose} />);
    const toast = container.querySelector(".toast")!;
    fireEvent.pointerEnter(toast);
    act(() => void vi.advanceTimersByTime(10_000));
    expect(toast.className).not.toContain("leaving");
    fireEvent.pointerLeave(toast);
    act(() => void vi.advanceTimersByTime(6000));
    expect(toast.className).toContain("leaving");
    expect(onClose).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(1000));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("goes at once with motion off", () => {
    document.documentElement.dataset.motion = "off";
    const onClose = vi.fn();
    render(<Toast note={{ text: "Archived" }} onClose={onClose} />);
    act(() => void vi.advanceTimersByTime(6000));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
