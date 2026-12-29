// Runs one Build step on the real Claude Code with a stand-in model: which = old | new.
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { spawn } from "node:child_process";
import * as now from "../../runtime/src/agentCli"; import * as old from "../../runtime/src/agentCliOld";
const [which, program] = process.argv.slice(2) as [string, string];
const work = fs.mkdtempSync(path.join(os.tmpdir(), "work "));
fs.writeFileSync(path.join(work, "package.json"), '{"scripts":{"test":"echo tested"}}'); fs.writeFileSync(path.join(work, ".env"), "S=1");
const cmd = `node -e "console.log(1+(2*3))"`;
fs.writeFileSync(path.join(work, "..", "cmds.json"), JSON.stringify([cmd, "npm test", `node -e "console.log('no')"`, { tool: "Read", input: { file_path: path.join(work, ".env") } }]));
const fake = spawn("node", ["scripts/tmp/fake.mjs", path.join(work, "..", "cmds.json")], { stdio: "inherit" });
await new Promise((r) => setTimeout(r, 1500));
const { AgentCli } = which === "old" ? old : now;
try {
  const out = await new AgentCli("claude-code", program).run({ model: "claude-code/claude-sonnet-5-6" as never, effort: "medium", prompt: "go", cwd: work, write: true, allowedCommands: ["npm test", cmd], privateFiles: [".env"] }, (t) => console.log("tool", JSON.stringify(t)));
  console.log(which, "FINISHED", out.text);
} catch (e) { console.log(which, "THREW", (e as Error).message); }
console.log("left behind:", fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith("shoji-rules")).length);
fake.kill(); process.exit(0);
