// Can a Tauri app's own window be seen and clicked through WebView2's DevTools port?
import { spawn, execSync } from "node:child_process";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const root = path.resolve("spike/tauri"), out = path.resolve("spike-out"); fs.mkdirSync(out, { recursive: true });
const lines = []; const say = (...a) => { const l = a.join(" "); lines.push(l); console.log(l); fs.writeFileSync(path.join(out, "said.txt"), lines.join("\n")); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const kill = (c) => { try { execSync(`taskkill /pid ${c.pid} /T /F`, { stdio: "ignore" }); } catch {} };
function run(cmd, env = {}) {
  const c = spawn(cmd, { cwd: root, shell: true, env: { ...process.env, ...env } }); c.said = "";
  for (const s of [c.stdout, c.stderr]) s.on("data", (d) => (c.said += d)); c.on("exit", (code) => (c.ended = code ?? "killed")); return c;
}
async function port(p, child, ms) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    try { const l = await (await fetch(`http://127.0.0.1:${p}/json/list`)).json(); const page = l.find((x) => x.type === "page" && !x.url.startsWith("about:")); if (page) return { page, all: l, s: (Date.now() - t) / 1000 }; } catch {}
    if (child.ended !== undefined && !child.away) throw new Error(`ended with ${child.ended} after ${(Date.now() - t) / 1000}s: ${child.said.slice(-500)}`);
    await wait(500);
  }
  throw new Error("no page: " + child.said.slice(-800));
}
async function connect(url) {
  const ws = new WebSocket(url); await new Promise((a, b) => { ws.onopen = a; ws.onerror = () => b(new Error("ws")); });
  let n = 0; const p = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { p.get(m.id)?.(m); p.delete(m.id); } };
  const send = (method, params = {}) => Promise.race([new Promise((r) => { p.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); }).then((m) => { if (m.error) throw new Error(m.error.message); return m.result; }), wait(8000).then(() => { throw new Error(method + " timed out"); })]);
  return { send, ev: async (x) => (await send("Runtime.evaluate", { expression: x, returnByValue: true, awaitPromise: true })).result.value,
    shot: async (name) => { try { const r = await send("Page.captureScreenshot", { format: "jpeg", quality: 60 }); fs.writeFileSync(path.join(out, name + ".jpg"), Buffer.from(r.data, "base64")); say("  shot", name, r.data.length); } catch (e) { say("  shot", name, "FAILED", e.message); } } };
}
const window_ = (what) => { fs.writeFileSync("w.ps1", `Add-Type -Namespace N -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h,int n);[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h,IntPtr a,int x,int y,int w,int t,uint f);'
$h=(Get-Process launcher | Where-Object {$_.MainWindowTitle -like '*Launcher*'} | Sort-Object StartTime | Select-Object -Last 1).MainWindowHandle; "handle $h"
${what === "min" ? "[N.U]::ShowWindow($h,6)" : "[N.U]::ShowWindow($h,9);[N.U]::SetWindowPos($h,0,-5000,-5000,0,0,1)"}`); say("  ", what, execSync("powershell -File w.ps1").toString().trim().replace(/\s+/g, " ")); };
const debug = (p) => ({ WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${p}`, WEBVIEW2_USER_DATA_FOLDER: fs.mkdtempSync(path.join(os.tmpdir(), "look-")) });
async function drive(label, cmd, p, full, env = debug(p)) {
  say("==", label); const c = run(cmd, env); c.away = cmd.startsWith("runas");
  try {
    const { page, all, s } = await port(p, c, 100_000); say("  page after", s, "s", page.url, "targets", all.length);
    const t = await connect(page.webSocketDebuggerUrl); await wait(2000);
    say("  visible", await t.ev("document.visibilityState"), "|", await t.ev("document.body.innerText")); await t.shot(label + "-1");
    const at = JSON.parse(await t.ev("(()=>{const r=evil.getBoundingClientRect();return JSON.stringify([r.x+r.width/2,r.y+r.height/2])})()"));
    for (const type of ["mousePressed", "mouseReleased"]) await t.send("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], button: "left", clickCount: 1 });
    await wait(400); say("  pressed after a click:", await t.ev("evil.getAttribute('aria-pressed')")); await t.shot(label + "-2-clicked");
    if (full) for (const w of ["min", "off"]) { window_(w); await wait(800); say("  visible", await t.ev("document.visibilityState")); await t.shot(label + "-" + w); }
  } catch (e) { say("  FAILED", e.message); }
  say("  app said:", c.said.replace(/\s+/g, " ").slice(-300)); kill(c); await wait(3000);
}
let t = Date.now(); execSync("cargo build", { cwd: path.join(root, "src-tauri"), stdio: "inherit" }); say("first Rust build", (Date.now() - t) / 1000, "s");
const exe = path.join(root, "src-tauri/target/debug/launcher.exe"), own = path.join(os.tmpdir(), "installed.exe"); fs.copyFileSync(exe, own);
const installed = spawn(own); await wait(4000); say("installed copy runs", installed.exitCode === null);
const conf = (o) => { const f = path.join(os.tmpdir(), `c${Math.random()}.json`); fs.writeFileSync(f, JSON.stringify(o)); return f; };
const mine = { identifier: "app.shoji.look" }, dev = (o) => `npx tauri dev --no-watch --config ${conf(o)}`;
const win = (more) => ({ ...mine, app: { windows: [{ title: "Launcher", width: 800, height: 600, ...more }] } });
say("runtime", execSync(`powershell -Command "(Get-ItemProperty 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}').pv"`).toString().trim());
// An ordinary person's Shoji isn't elevated, as everything on this machine is: the same command with that taken away.
{
  const env = debug(9334), log = path.join(os.tmpdir(), "plain.log"), cmd = path.join(os.tmpdir(), "plain.cmd");
  fs.writeFileSync(cmd, `@echo off\r\ncd /d ${root}\r\nset PATH=${process.env.PATH}\r\n${Object.entries(env).map(([k, v]) => `set ${k}=${v}`).join("\r\n")}\r\nwhoami /groups | findstr Label > ${log} 2>&1\r\n${dev(mine)} >> ${log} 2>&1\r\n`);
  await drive("plain-user", `runas /trustlevel:0x20000 "cmd /c ${cmd}"`, 9334, true, {});
  try { say("  log", fs.readFileSync(log, "utf8").replace(/\s+/g, " ").slice(0, 200), "...", fs.readFileSync(log, "utf8").replace(/\s+/g, " ").slice(-400)); } catch (e) { say("  no log", e.message); }
  try { execSync("taskkill /im launcher.exe /F", { stdio: "ignore" }); } catch {}
  try { execSync(`powershell -Command "Get-NetTCPConnection -LocalPort 1421 -State Listen | %{ Stop-Process -Id $_.OwningProcess -Force }"`, { stdio: "ignore" }); } catch {}
  await wait(2000);
}
await drive("by-config", dev(win({ additionalBrowserArgs: "--remote-debugging-port=9335" })), 9335, true);
execSync(`reg add "HKLM\\Software\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments" /v launcher.exe /t REG_SZ /d "--remote-debugging-port=9336" /f`);
await drive("by-policy", dev(mine), 9336, true);
await drive("by-policy-hidden", dev(win({ visible: false })), 9336, false);
say("installed copy still runs", installed.exitCode === null); kill(installed); process.exit(0);
