// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LAST_TURN } from "../src/agent";
import type { RuntimeEvent } from "../src/events";
import { diffOf } from "../src/git";
import { answerQuestion } from "../src/question";
import { STACKS } from "../src/stack";
import { Workspace } from "../src/workspace";
import { reply, roleOf, ScriptedProvider, team, tempRepo } from "./helpers";

describe("a question about the work", () => {
  it("is answered by the scout from the work so far, and changes nothing", async () => {
    const root = tempRepo({ "src/hello.js": "export default 'hello';\n", ".env": "TOKEN=secret-value\n" });
    fs.writeFileSync(path.join(root, "src/hello.js"), "export default 'hello, shoji';\n");
    fs.writeFileSync(path.join(root, ".env"), "TOKEN=other-secret\n");
    const before = diffOf(root);
    const provider = team(() => true);
    const events: RuntimeEvent[] = [];
    const result = await answerQuestion({
      task: "Make the greeting say hello to Shoji.",
      plan: "Change the greeting.",
      question: "Does it still export a default?",
      seat: STACKS.balanced.scout,
      stack: STACKS.balanced,
      provider,
      workspace: new Workspace(root, [".env"]),
      cap: 0.1,
      emit: (e) => events.push(e),
    });

    expect(result.status).toBe("answered");
    expect(provider.requests.every((r) => roleOf(r) === "scout" && r.model === STACKS.balanced.scout.model)).toBe(true);
    const prompt = JSON.stringify(provider.requests[0].messages[0]);
    expect(prompt).toContain("The person asks: Does it still export a default?");
    expect(prompt).toContain("+export default 'hello, shoji';");
    // "Which model is this?" gets a true answer: the stack is named.
    expect(prompt).toContain("one model per step: Scout: Haiku 5.5, Plan: Opus 5.5, Build: Sonnet 5.5, Review: Haiku 5.5. You are the Scout");
    expect(prompt).not.toContain("other-secret");
    expect(events.find((e) => e.type === "step" && e.status === "done")).toMatchObject({
      step: "answer",
      output: expect.stringContaining("The greeting lives in src/hello.js."),
    });
    expect(diffOf(root)).toBe(before);
  });
});

describe("a step that keeps reading", () => {
  it("is told on its last turn to answer from what it has, and its answer is kept", async () => {
    const root = tempRepo({ "src/hello.js": "export default 'hello';\n" });
    // Like some free models: it reads again and again until told plainly that it has no turns left.
    const provider = new ScriptedProvider((request) => {
      const last = request.messages[request.messages.length - 1];
      const told = Array.isArray(last.content) && last.content.some((b) => b.type === "text" && b.text === LAST_TURN);
      return told
        ? reply([{ text: "It still exports a default." }])
        : reply([{ tool: "read_file", input: { path: "src/hello.js" } }]);
    });
    const result = await answerQuestion({
      task: "Make the greeting say hello to Shoji.",
      plan: "Change the greeting.",
      question: "Does it still export a default?",
      seat: STACKS.balanced.scout,
      stack: STACKS.balanced,
      provider,
      workspace: new Workspace(root),
      cap: 0.1,
      emit: () => {},
    });

    expect(result.status).toBe("answered");
    expect(provider.requests).toHaveLength(8);
    expect(JSON.stringify(provider.requests.slice(0, 7))).not.toContain(LAST_TURN);
  });
});
