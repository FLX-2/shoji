// @vitest-environment node
import { describe, expect, it } from "vitest";
import { type Earlier, lastChecks, readEarlier, saidBefore, trimEarlier } from "../src/earlier";
import { runThread } from "../src/pipeline";
import { answerQuestion } from "../src/question";
import { STACKS } from "../src/stack";
import { Workspace } from "../src/workspace";
import { CHECK, roleOf, team, tempRepo } from "./helpers";

const EARLIER: Earlier = {
  said: [
    { from: "shoji", text: "I added the badge in src/badge.js." },
    { from: "person", text: "would it work on phones?" },
    { from: "shoji", text: "Two ways: a smaller font, or an icon." },
  ],
  checks: [
    { command: "npm run lint", ok: true, output: "fine" },
    { command: "npm run test", ok: false, output: "TypeError: badge is not a function" },
  ],
};
const sent = (request: { messages: { content: unknown }[] }) => JSON.stringify(request.messages);

describe("what came before a follow-up", () => {
  it("reaches the answer to a question, before the question itself", async () => {
    const provider = team(() => true);
    await answerQuestion({
      task: "Add a badge.",
      plan: "Add it.",
      question: "what does that error mean?",
      seat: STACKS.balanced.scout,
      provider,
      workspace: new Workspace(tempRepo({ "src/hello.js": "export default 'hello';\n" })),
      cap: 1,
      emit: () => {},
      earlier: EARLIER,
    });
    const prompt = sent(provider.requests[0]);
    expect(prompt).toContain("npm run test: failed\\nTypeError: badge is not a function");
    expect(prompt).toContain("The person: would it work on phones?");
    expect(prompt.indexOf("Two ways")).toBeLessThan(prompt.indexOf("what does that error mean?"));
  });

  it("reaches Build with the last test output, and Review with the words only, since its checks are new", async () => {
    const provider = team(() => true);
    await runThread({
      task: "Make the greeting say hello to Shoji.",
      stack: STACKS.balanced,
      provider,
      workspace: new Workspace(tempRepo({ "src/hello.js": "export default 'hello';\n" })),
      checks: [CHECK],
      cap: 1,
      checkedBefore: true,
      changes: { plan: "Say hello.", notes: "do the second one" },
      earlier: EARLIER,
      emit: () => {},
    });
    const [build] = provider.requests.filter((r) => roleOf(r) === "builder");
    const [review] = provider.requests.filter((r) => roleOf(r) === "reviewer");
    expect(sent(build)).toContain("TypeError: badge is not a function");
    expect(sent(build)).toContain("Two ways: a smaller font, or an icon.");
    expect(sent(build)).toContain("don't do any of it again unless they ask");
    expect(sent(review)).toContain("Two ways: a smaller font, or an icon.");
    expect(sent(review)).not.toContain("TypeError: badge is not a function");
  });

  it("is kept short: the latest messages, and the end of what a check printed", () => {
    const long = trimEarlier({
      said: Array.from({ length: 9 }, (_, i) => ({ from: "person" as const, text: `${i} ${"x".repeat(5000)}` })),
      checks: [{ command: "npm test", ok: false, output: `start${"y".repeat(9000)}the end` }],
    });
    expect(long.said.map((s) => s.text[0])).toEqual(["3", "4", "5", "6", "7", "8"]);
    expect(saidBefore(long).length).toBeLessThan(10_000);
    expect(lastChecks(long)).toContain("the end");
    expect(lastChecks(long)).not.toContain("start");
  });

  it("is left out when there's none, or it can't be read", () => {
    expect(saidBefore(undefined) + lastChecks(undefined) + saidBefore({ said: [], checks: [] })).toBe("");
    expect(readEarlier("{not json")).toBeUndefined();
    expect(readEarlier("{}")).toEqual({ said: [], checks: [] });
  });
});
