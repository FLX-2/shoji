import { describe, expect, it } from "vitest";
import { keyOf, randomId, seal, unseal } from "./seal";

const key = keyOf("A".repeat(43))!;
const other = keyOf("B".repeat(42) + "A")!;

describe("the seal between the phone and the app", () => {
  it("opens with the same key, in any language", () => {
    const said = { op: "do", text: "Räume auf, 直してください 🙂" };
    expect(unseal(key, "ask", seal(key, "ask", said))).toEqual(said);
  });

  it("opens for no other key, as no other kind of message, and not once it's changed", () => {
    const sealed = seal(key, "answer:1", { ok: true });
    expect(unseal(other, "answer:1", sealed)).toBeNull();
    expect(unseal(key, "answer:2", sealed)).toBeNull();
    const at = 40;
    const changed = sealed.slice(0, at) + (sealed[at] === "x" ? "y" : "x") + sealed.slice(at + 1);
    expect(unseal(key, "answer:1", changed)).toBeNull();
    expect(unseal(key, "answer:1", "not sealed at all")).toBeNull();
    expect(unseal(key, "answer:1", "")).toBeNull();
  });

  it("never seals the same message the same way twice", () => {
    expect(seal(key, "ask", "Allow")).not.toBe(seal(key, "ask", "Allow"));
    expect(randomId()).not.toBe(randomId());
  });

  it("takes only a whole key from the link", () => {
    expect(keyOf("")).toBeNull();
    expect(keyOf("A".repeat(20))).toBeNull();
    expect(keyOf("%%%")).toBeNull();
    // As the computer writes it, with letters a link can hold.
    expect(keyOf("-_" + "A".repeat(41))).toHaveLength(32);
  });
});
