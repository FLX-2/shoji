import fs from "node:fs";
for (const f of fs.existsSync("spike-out") ? fs.readdirSync("spike-out") : []) {
  const text = f.endsWith(".txt") ? fs.readFileSync(`spike-out/${f}`, "utf8") : fs.readFileSync(`spike-out/${f}`).toString("base64");
  const r = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/check-runs`, { method: "POST", headers: { authorization: `Bearer ${process.env.GH_TOKEN}` },
    body: JSON.stringify({ name: `spike ${f}`, head_sha: process.env.GITHUB_SHA, status: "completed", conclusion: "neutral", output: { title: f, summary: `${text.length} characters`, text: text.slice(0, 65000) } }) });
  console.log(f, r.status);
}
