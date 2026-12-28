import { describe, expect, it } from "vitest";
import { minorOf, newsIsIn, whatsNew, WHATS_NEW } from "./whatsNew";

describe("What's new", () => {
  it("tells someone who used an earlier version, once per release, and a point release adds nothing", () => {
    expect(whatsNew("0.2.0", null, true)).toBe(WHATS_NEW["0.2"]);
    expect(whatsNew("0.2.0", "0.1", true)).toBe(WHATS_NEW["0.2"]);
    expect(whatsNew("0.2.1", "0.2", true)).toBeNull();
    expect(minorOf("0.2.3")).toBe("0.2");
    expect(whatsNew("0.3.0", "0.2", true)).toBe(WHATS_NEW["0.3"]);
  });

  it("points to where the news is: Stack for 0.6's test, Models and keys before it", () => {
    expect(whatsNew("0.6.0", "0.5", true)).toContain("Test the stack");
    expect([newsIsIn("0.6.0"), newsIsIn("0.5.2")]).toEqual(["stack", "models"]);
    // 0.7's plans are connected where the other providers are.
    expect(whatsNew("0.7.0", "0.6", true)).toContain("Claude Code or Codex");
    expect(newsIsIn("0.7.0")).toBe("models");
    // 1.0's phone has to be turned on, so its page is where to go.
    expect(whatsNew("1.0.0", "0.7", true)).toContain("your phone");
    expect(newsIsIn("1.0.0")).toBe("phone");
  });

  it("says nothing at a first setup, or for a release with no news", () => {
    expect(whatsNew("0.2.0", null, false)).toBeNull();
    expect(whatsNew("0.1.4", null, true)).toBeNull();
  });
});
