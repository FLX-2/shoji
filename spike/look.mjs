// 1: the setting Shoji uses, in an app that an ordinary user runs. 2: Shoji's own code, from start to end.
import { spawn, execSync } from "node:child_process";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const root = path.resolve("spike/tauri"), out = path.resolve("spike-out"); fs.mkdirSync(out, { recursive: true });
const lines = []; const say = (...a) => { const l = a.join(" "); lines.push(l); console.log(l); fs.writeFileSync(path.join(out, "said.txt"), lines.join("\n")); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (code) => { fs.writeFileSync("p.ps1", code); try { return execSync("powershell -ExecutionPolicy Bypass -File p.ps1", { stdio: ["ignore", "pipe", "pipe"] }).toString().trim().replace(/\s+/g, " "); } catch (e) { return "PS FAILED " + String(e.stderr).slice(0, 500); } };
const pages = async (p) => { try { return await (await fetch(`http://127.0.0.1:${p}/json/list`)).json(); } catch { return []; } };
execSync("cargo build", { cwd: path.join(root, "src-tauri"), stdio: "inherit" });
const exe = path.join(root, "src-tauri/target/debug/launcher.exe");
fs.mkdirSync("C:\\plain"); fs.copyFileSync(exe, "C:\\plain\\plain.exe");
const vite = spawn("npx vite", { cwd: root, shell: true }); await wait(5000);
fs.writeFileSync("C:\\plain\\go.cmd", `@echo off\r\nwhoami /groups | findstr Label > C:\\plain\\log.txt\r\nset WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9341\r\nset WEBVIEW2_USER_DATA_FOLDER=C:\\plain\\data\r\nC:\\plain\\plain.exe >> C:\\plain\\log.txt 2>&1\r\necho ended %errorlevel% >> C:\\plain\\log.txt\r\n`);
say("== ordinary user"); say(ps(`$p = ConvertTo-SecureString 'Pl4in-user-x9!' -AsPlainText -Force
New-LocalUser -Name plain -Password $p | Out-Null; Add-LocalGroupMember -Group Users -Member plain
icacls C:\\plain /grant 'plain:(OI)(CI)F' /T | Out-Null
$c = New-Object System.Management.Automation.PSCredential("$env:COMPUTERNAME\\plain", $p)
Start-Process -FilePath C:\\plain\\go.cmd -Credential $c -WorkingDirectory C:\\plain -LoadUserProfile`));
let seen = []; for (let i = 0; i < 40 && !seen.length; i++) { await wait(1000); seen = await pages(9341); }
say("  pages", JSON.stringify(seen.map((p) => [p.type, p.url]))); try { say("  log", fs.readFileSync("C:\\plain\\log.txt", "utf8").replace(/\s+/g, " ")); } catch (e) { say("  no log", e.message); }
say("  processes", ps(`Get-Process plain,msedgewebview2 -IncludeUserName -ErrorAction SilentlyContinue | % { "$($_.Name) $($_.UserName)" }`).slice(0, 400));
ps("Stop-Process -Name plain -Force");
say("== Shoji's own code"); say("  before", execSync("git status --short spike/tauri").toString().trim() || "clean");
// Everything here is elevated, where Windows takes the setting only from the machine's policy, so Tauri's tool is wrapped to copy it there.
const bin = path.join(root, "node_modules/.bin/tauri.cmd"); fs.renameSync(bin, bin.replace("tauri.cmd", "tauri-real.cmd"));
fs.writeFileSync(bin, `@echo off\r\nreg add "HKLM\\Software\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments" /v launcher.exe /t REG_SZ /d "%WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS%" /f >nul\r\n"%~dp0tauri-real.cmd" %*\r\n`);
const own = path.join(os.tmpdir(), "installed.exe"); fs.copyFileSync(exe, own); const installed = spawn(own); await wait(3000);
try { say(execSync(`bun ${path.resolve("spike/drive.ts")}`, { env: { ...process.env, SPIKE_OUT: out }, timeout: 300000 }).toString()); } catch (e) { say("  FAILED", String(e.stdout).slice(-1500), String(e.stderr).slice(-1500)); }
say("  after", execSync("git status --short spike/tauri").toString().trim() || "clean", "| installed copy still runs", installed.exitCode === null);
say("  left running", ps("Get-Process launcher -ErrorAction SilentlyContinue | % { $_.Name }") || "none", "| data left", fs.readdirSync(process.env.APPDATA).concat(fs.readdirSync(process.env.LOCALAPPDATA)).filter((f) => f.startsWith("app.shoji")).join(" ") || "none");
installed.kill(); process.exit(0);
