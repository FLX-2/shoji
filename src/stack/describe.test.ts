import { beforeAll, describe, expect, it } from "vitest";
import { agentModels } from "../../runtime/src/found";
import { applyFound } from "../../runtime/src/models";
import { STACKS } from "../../runtime/src/stack";
import { CLAUDE_PLAN_STACK, CODEX_STACK } from "./agents";
import { describeStack } from "./lock";

describe("a stack in words", () => {
  // The app knows an agent's models once it has found the agent.
  beforeAll(() => applyFound("agents", agentModels(["claude-code", "codex"])));

  it("names the agent once for a stack wholly on the person's plan", () => {
    expect(describeStack(CLAUDE_PLAN_STACK)).toBe(
      "In Claude Code: Opus 5.5 plans, Sonnet 5.5 builds, and Haiku 5.5 scouts and reviews.",
    );
    expect(describeStack(CODEX_STACK)).toMatch(/^In Codex: /);
  });

  it("names only the steps a route runs", () => {
    expect(describeStack(STACKS.balanced, ["build", "review"])).toBe("Sonnet 5.5 builds and Haiku 5.5 reviews.");
    expect(describeStack(STACKS.haiku, ["build", "review"])).toBe("Haiku 5.5 builds and reviews.");
  });

  it("leaves a stack on keys as it was", () => {
    expect(describeStack(STACKS.balanced)).toBe("Opus 5.5 plans, Sonnet 5.5 builds, and Haiku 5.5 scouts and reviews.");
  });
});
