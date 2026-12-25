import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Tabs, type TabItem } from "./Tabs";

const show = (...open: TabItem[]) =>
  render(
    <Tabs open={open} current={null} home onHome={() => {}} onOpen={() => {}} onClose={() => {}} onNew={() => {}} />,
  );
const tab = (id: number, status: string, waiting = false): TabItem => ({ id, title: `${status} ${id}`, status, waiting });

describe("the tabs' marks", () => {
  afterEach(cleanup);

  it("picks out the threads that wait for the person, each kind with its own mark", () => {
    show(
      tab(1, "Running", true),
      tab(2, "Plan ready"),
      tab(3, "Needs work"),
      tab(4, "Ready to accept"),
      tab(5, "Running"),
      tab(6, "Committed"),
      tab(7, "Failed"),
      tab(8, "Stopped"),
    );
    const tabs = [...document.querySelectorAll(".strip .tab")];
    expect(tabs.map((t) => t.hasAttribute("data-needs"))).toEqual([true, true, true, true, false, false, false, false]);
    // Shape and colour together: no two states are drawn alike.
    const drawn = tabs.map((t) => {
      const mark = t.querySelector(".tm")!;
      return mark.getAttribute("class") + (mark.querySelector("path")?.getAttribute("d") ?? "");
    });
    expect(new Set(drawn).size).toBe(8);
    expect(screen.getByRole("img", { name: "Waiting for you" })).toBeTruthy();
  });
});
