// A model on this computer for checking the installed app. It answers as LM Studio does, on port 1234, with answers a
// real model gave to the same task (answers.json), so a check costs nothing and needs no key.
//
//   node scripts/installed/model.mjs            answers from answers.json
//   node scripts/installed/model.mjs --record   asks Haiku on SHOJI_API_KEY, and writes its answers down
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const FILE = join(dirname(fileURLToPath(import.meta.url)), "answers.json");
const MODEL = "haiku-5.5-recorded";
const CAP = 0.05;
const recording = process.argv.includes("--record");
/** Each step's answers, in the order it asked for them. */
const answers = recording ? {} : JSON.parse(readFileSync(FILE, "utf8"));
const asked = {};
let spent = 0;

/** The step a call is for, by the start of its instructions, which name its role. */
const stepOf = (body) => String(body.messages[0]?.content ?? "").trim().split("\n")[0].slice(0, 80);

async function ask(body) {
  if (spent > CAP) throw new Error(`The recording reached its limit of $${CAP}.`);
  const { reasoning_effort: _, ...rest } = body;
  const answer = await fetch("https://api.anthropic.com/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.SHOJI_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ ...rest, model: "claude-haiku-5-5" }),
  });
  const said = await answer.json();
  if (!answer.ok) throw new Error(JSON.stringify(said).slice(0, 300));
  spent += ((said.usage?.prompt_tokens ?? 0) * 0.1 + (said.usage?.completion_tokens ?? 0) * 0.5) / 1e6;
  const { message, finish_reason } = said.choices[0];
  return { finish_reason, content: message.content ?? null, tool_calls: message.tool_calls };
}

const server = createServer(async (req, res) => {
  const reply = (status, value) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(value));
  };
  if (req.method === "GET") return reply(200, { data: [{ id: MODEL }] });
  let text = "";
  for await (const part of req) text += part;
  const body = JSON.parse(text);
  const step = stepOf(body);
  // A thread opens with the scout's first call, so each one starts again from the first answers.
  if (/scout/i.test(step) && body.messages.length === 2) for (const key of Object.keys(asked)) delete asked[key];
  const n = asked[step] ?? 0;
  asked[step] = n + 1;
  try {
    if (recording) {
      answers[step] ??= [];
      answers[step][n] = await ask(body);
      writeFileSync(FILE, `${JSON.stringify(answers, null, 1)}\n`);
    }
    const { finish_reason, ...message } = answers[step]?.[n] ?? {};
    const did = message.tool_calls?.map((c) => c.function.name).join(", ") ?? (message.content ? "words" : "nothing recorded");
    console.log(`${step.slice(0, 50)} #${n + 1}: ${did}${recording ? ` ($${spent.toFixed(4)} so far)` : ""}`);
    if (!finish_reason) return reply(400, { error: { message: `No answer ${n + 1} was recorded for "${step}".` } });
    reply(200, {
      choices: [{ finish_reason, message: { role: "assistant", ...message } }],
      usage: { prompt_tokens: Math.ceil(text.length / 4), completion_tokens: Math.ceil(JSON.stringify(message).length / 4) },
    });
  } catch (error) {
    console.log(`error: ${error.message}`);
    reply(500, { error: { message: error.message } });
  }
});
server.listen(1234, "127.0.0.1", () => console.log(`${MODEL} on http://127.0.0.1:1234`));
