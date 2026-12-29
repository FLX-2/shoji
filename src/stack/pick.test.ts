import { describe, expect, it } from "vitest";
import { STACKS, type Stack } from "../../runtime/src/stack";
import { parseLock, serializeLock } from "./lock";
import { ownVersions, pickLeft, presetSays } from "./pick";
import { tierStack } from "./tier";

const MINE: Stack = { ...STACKS.balanced, review: { model: "claude-sonnet-5-6", effort: "medium" } };
const before56 = (s: Stack) => JSON.parse(JSON.stringify(s).replaceAll("-5-6", "-5-5")) as Stack;
const lock = (...stacks: Stack[]) => ({ versions: stacks.map((stack, at) => ({ at, stack })) });

describe("which versions are the person's own", () => {
  it("leaves out the presets an earlier Shoji saved, and each going back to the same stack", () => {
    const old = lock(MINE, STACKS.haiku, MINE, STACKS.opus);
    expect(ownVersions(old)).toEqual([old.versions[0]]);
    expect(pickLeft(old)).toEqual({ name: "Opus", stack: STACKS.opus });
  });

  it("has nothing left over when the last version is the person's own", () => {
    expect(pickLeft(lock(MINE, STACKS.haiku, MINE))).toBeNull();
    expect(pickLeft({ versions: [] })).toBeNull();
  });

  it("keeps the last one when they never had anything but presets", () => {
    const old = lock(STACKS.balanced, STACKS.haiku);
    expect(ownVersions(old)).toEqual([old.versions[1]]);
    expect(pickLeft(old)).toBeNull();
  });

  it("keeps running a preset as it was before 5.6, rather than moving it to other models", () => {
    const old = lock(MINE, before56(STACKS.balanced));
    expect(ownVersions(old).at(-1)!.stack).toEqual(before56(STACKS.balanced));
    expect(pickLeft(old)).toBeNull();
  });

  it("keeps a preset the person saved themselves, and the file says so when read back", () => {
    const saved = parseLock(serializeLock({ versions: [...lock(MINE).versions, { at: 9, stack: STACKS.haiku, saved: true }] }));
    expect(ownVersions(saved)).toHaveLength(2);
    expect(pickLeft(saved)).toBeNull();
  });
});

it("names a thread's stack by the preset it started on, and the quality that moved it", () => {
  expect(presetSays(STACKS.opus)).toBe("Opus");
  expect(presetSays(tierStack(STACKS.opus, "draft"))).toBe("Opus, Draft");
  expect(presetSays(MINE)).toBeNull();
});
