// @vitest-environment node
import { describe, expect, it } from "vitest";
import { applyFound, type ModelInfo } from "../src/models";
import { STACKS, type Stack } from "../src/stack";
import { testStack, type TestEvent } from "../src/testStack";
import { reply, ScriptedProvider } from "./helpers";

const seats = (events: TestEvent[]) =>
  events.flatMap((e) => (e.type === "seat" && e.status !== "asking" ? [`${e.role} ${e.status}`] : []));

describe("testing a stack", () => {
  it("asks each seat's model once, on its own effort and with a tool on offer", async () => {
    const provider = new ScriptedProvider(() => reply([{ text: "ok" }]));
    const events: TestEvent[] = [];
    const result = await testStack({ stack: STACKS.balanced, provider, cap: 0.05, emit: (e) => events.push(e) });

    expect(result.status).toBe("ready");
    expect(result.failed).toEqual([]);
    // Scout and Review share Haiku at low effort, so three calls cover four roles.
    expect(provider.requests.map((r) => `${r.model} ${r.effort}`).sort()).toEqual([
      "claude-haiku-5-5 low",
      "claude-opus-5-5 medium",
      "claude-sonnet-5-5 medium",
    ]);
    expect(provider.requests.every((r) => r.tools?.length === 1 && r.maxTokens <= 256)).toBe(true);
    expect(seats(events).sort()).toEqual(["build answered", "plan answered", "review answered", "scout answered"]);
    // What it cost is counted like any other call, and ends the test's events.
    expect(result.cost).toBeGreaterThan(0);
    expect(events.filter((e) => e.type === "call")).toHaveLength(3);
    expect(events.at(-1)).toEqual({ type: "tested", result });
  });

  it("names the roles whose model can't answer, in the provider's plain words, and carries on with the rest", async () => {
    const gone = "Gemini no longer offers Gemini 2.5 Flash to new keys. Pick another model in Stack.";
    const provider = new ScriptedProvider((request) => {
      if (request.model === "claude-haiku-5-5") throw new Error(gone);
      return reply([{ text: "ok" }]);
    });
    const events: TestEvent[] = [];
    const result = await testStack({ stack: STACKS.balanced, provider, cap: 0.05, emit: (e) => events.push(e) });

    expect(result.status).toBe("failed");
    expect(result.failed).toEqual(["scout", "review"]);
    expect(seats(events).sort()).toEqual(["build answered", "plan answered", "review failed", "scout failed"]);
    expect(events).toContainEqual({ type: "seat", role: "scout", model: "claude-haiku-5-5", status: "failed", problem: gone });
  });

  it("gives a model that never answers a minute, then says so", async () => {
    const provider = { send: () => new Promise<never>(() => {}) };
    const events: TestEvent[] = [];
    const result = await testStack({
      stack: STACKS.haiku,
      provider,
      cap: 0.05,
      emit: (e) => events.push(e),
      within: { cloud: 10, local: 10 },
    });

    expect(result.failed).toEqual(["scout", "plan", "build", "review"]);
    expect(events.find((e) => e.type === "seat" && e.status === "failed")).toMatchObject({
      problem: "Haiku 5.5 didn't answer within a minute. Try again, or pick another model.",
    });
  });

  it("asks this computer's own models one after another", async () => {
    const info = (label: string): ModelInfo => ({ label, input: 0, output: 0, cacheRead: 0, billing: "local" });
    applyFound("test", { "ollama/a": info("A"), "ollama/b": info("B") });
    const a = { model: "ollama/a", effort: "low" as const };
    const b = { model: "ollama/b", effort: "low" as const };
    const stack: Stack = { scout: a, plan: b, build: b, review: a };
    let going = 0;
    let most = 0;
    const provider = new ScriptedProvider(() => reply([{ text: "ok" }]));
    const slow = {
      send: async (request: Parameters<typeof provider.send>[0]) => {
        most = Math.max(most, ++going);
        await new Promise((done) => setTimeout(done, 5));
        going--;
        return provider.send(request);
      },
    };
    const result = await testStack({ stack, provider: slow, cap: 0.05, emit: () => {} });
    applyFound("test", {});

    expect(result.status).toBe("ready");
    expect(provider.requests).toHaveLength(2);
    expect(most).toBe(1);
  });
});
