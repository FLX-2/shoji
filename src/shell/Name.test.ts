import { expect, it } from "vitest";
import { endings } from "./Name";

it("gives the ending of names that start alike, and of no others", () => {
  const ends = endings(["Tidy the order emails", "Tidy the order emails (4)", "Tidy the shelves", "Fix the footer", "Tidy up"], 8);
  expect([...ends]).toEqual([
    ["Tidy the order emails (4)", " (4)"],
    ["Tidy the shelves", " shelves"],
  ]);
  expect([...endings(["Tidy the order emails (4)", "Fix the footer"], 8)]).toEqual([["Tidy the order emails (4)", " (4)"]]);
  expect(endings(["Fix it", "Fix it"], 3).size).toBe(0);
});
