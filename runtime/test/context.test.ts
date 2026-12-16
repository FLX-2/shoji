// @vitest-environment node
import http from "node:http";
import type { AddressInfo } from "node:net";
import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { MAX_TOKENS } from "../src/agent";
import { CLEARED, clearPoint, resultsIn, windowOf, withCleared } from "../src/context";
import type { CallRecord } from "../src/events";
import { Meter } from "../src/meter";
import { applyFound, type ModelId } from "../src/models";
import { AnthropicProvider, type ModelRequest } from "../src/provider";
import { reply, ScriptedProvider } from "./helpers";

const HAIKU: ModelId = "claude-haiku-5-5";
const LOCAL: ModelId = "ollama/qwen3-coder";
applyFound("ollama", { [LOCAL]: { label: "Qwen3 Coder", input: 0, output: 0, cacheRead: 0, billing: "local" } });

/** A step's conversation after `n` file reads, each result `size` characters long. */
function readFiles(n: number, size: number): Anthropic.MessageParam[] {
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: "Make the greeting say hello to Shoji." }];
  for (let i = 1; i <= n; i++) {
    messages.push({
      role: "assistant",
      content: [{ type: "tool_use", id: `t${i}`, name: "read_file", input: { path: `src/${i}.ts` } }],
    });
    messages.push({
      role: "user",
      content: [{ type: "tool_result", tool_use_id: `t${i}`, content: `file ${i} `.repeat(size / 7) }],
    });
  }
  return messages;
}

const request = (model: ModelId, messages: Anthropic.MessageParam[]): ModelRequest => ({
  model,
  effort: "medium",
  system: "You are the builder.",
  messages,
  maxTokens: MAX_TOKENS,
});

const resultText = (message: Anthropic.MessageParam) =>
  typeof message.content === "string"
    ? message.content
    : message.content.map((b) => (b.type === "tool_result" ? String(b.content) : "")).join("");

describe("where a step's old results are cleared", () => {
  it("keeps Haiku 5.5 under its dearer price past 100K, and others inside three quarters of their window", () => {
    expect(clearPoint(HAIKU)).toEqual({ over: 90_000, why: "price" });
    expect(clearPoint("claude-sonnet-5-5")).toEqual({ over: 750_000, why: "window" });
    expect(clearPoint(LOCAL)).toEqual({ over: 49_152, why: "window" });
  });

  it("leaves a model whose window Shoji doesn't know alone", () => {
    expect(windowOf("openai/gpt-6.1-sol")).toBeUndefined();
    expect(clearPoint("openai/gpt-6.1-sol")).toBeUndefined();
  });
});

describe("clearing old results", () => {
  it("clears the first results in a copy, leaving the step's own conversation whole", () => {
    const messages = readFiles(5, 700);
    const { messages: sent, cleared } = withCleared(messages, 2);

    expect(cleared.results).toBe(2);
    expect(cleared.tokens).toBeGreaterThan(300);
    expect(resultText(sent[2])).toBe(CLEARED);
    expect(resultText(sent[4])).toBe(CLEARED);
    expect(resultText(sent[6])).toContain("file 3");
    expect(resultText(messages[2])).toContain("file 1");
    // The tool calls stay, so the model still knows what it read.
    expect(sent[1]).toBe(messages[1]);
    expect(resultsIn(sent)).toBe(5);
  });
});

describe("the meter on a long step", () => {
  it("asks Anthropic to clear on its side, so the conversation Shoji sends stays as it was", async () => {
    const provider = new ScriptedProvider(() => reply([{ text: "Done." }]));
    const meter = new Meter(provider, () => {}, 1);
    const messages = readFiles(4, 700);

    await meter.send("build", "build", request(HAIKU, messages));
    expect(provider.requests[0].clear).toEqual({ over: 90_000, keep: 3, atLeast: 22_500 });
    expect(provider.requests[0].messages).toEqual(messages);
  });

  it("clears a local model's old results itself once the step passes its point, and keeps them cleared", async () => {
    // Each call's prompt is as long as Ollama says: under the point at first, then past it.
    const sizes = [20_000, 52_000, 30_000];
    const provider = new ScriptedProvider((_, i) => reply([{ text: "Reading on." }], { input_tokens: sizes[i] }));
    const calls: CallRecord[] = [];
    const meter = new Meter(provider, (e) => e.type === "call" && calls.push(e.call), 1);
    const messages = readFiles(6, 700);

    await meter.send("build", "build", request(LOCAL, messages));
    await meter.send("build", "build", request(LOCAL, messages));
    expect(provider.requests[1].messages).toEqual(messages);

    // The last call came to 52K, past the 48K point: all but the latest three results go.
    messages.push(...readFiles(1, 700).slice(1));
    await meter.send("build", "build", request(LOCAL, messages));
    const sent = provider.requests[2].messages;
    expect(sent.filter((m) => resultText(m) === CLEARED)).toHaveLength(4);
    expect(resultText(sent[sent.length - 1])).toContain("file 1");
    expect(resultText(messages[2])).toContain("file 1");
    expect(calls[2].cleared).toMatchObject({ results: 4, over: 49_152, why: "window" });
    expect(calls[0].cleared).toBeUndefined();

    // Back under the point, what was cleared stays cleared, so the prompt reads the same and stays cached.
    await meter.send("build", "build", request(LOCAL, messages));
    expect(provider.requests[3].messages).toEqual(sent);
  });

  it("leaves a short step's prompt alone", async () => {
    const provider = new ScriptedProvider(() => reply([{ text: "Done." }], { input_tokens: 3_000 }));
    const meter = new Meter(provider, () => {}, 1);
    const messages = readFiles(6, 700);

    await meter.send("build", "build", request(LOCAL, messages));
    await meter.send("build", "build", request(LOCAL, messages));
    expect(provider.requests[1].messages).toEqual(messages);
  });
});

describe("Anthropic's clearing", () => {
  it("sends the edit under its beta and reads back what it cleared", async () => {
    let seen: { body: Record<string, unknown>; beta?: string } | undefined;
    const server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        seen = { body: JSON.parse(body), beta: req.headers["anthropic-beta"] as string | undefined };
        res.setHeader("content-type", "application/json");
        res.end(
          JSON.stringify({
            ...reply([{ text: "Done." }], { input_tokens: 41_000 }),
            context_management: {
              applied_edits: [{ type: "clear_tool_uses_20250919", cleared_tool_uses: 6, cleared_input_tokens: 52_000 }],
            },
          }),
        );
      });
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const { port } = server.address() as AddressInfo;
    try {
      const provider = new AnthropicProvider("test-key", `http://127.0.0.1:${port}`);
      const answer = await provider.send({ ...request(HAIKU, readFiles(2, 70)), clear: { over: 90_000, keep: 3, atLeast: 22_500 } });

      expect(seen?.beta).toContain("context-management-2025-06-27");
      expect(seen?.body.context_management).toEqual({
        edits: [
          {
            type: "clear_tool_uses_20250919",
            trigger: { type: "input_tokens", value: 90_000 },
            keep: { type: "tool_uses", value: 3 },
            clear_at_least: { type: "input_tokens", value: 22_500 },
          },
        ],
      });
      expect(answer.cleared).toEqual({ results: 6, tokens: 52_000 });
      expect(answer.content).toEqual([{ type: "text", text: "Done.", citations: null }]);
    } finally {
      server.close();
    }
  });
});
