/**
 * How much a thread's steps may do without asking the person. Every thread works in its own copy of the project,
 * so changing files never asks, and neither do the checks or a command that only tests or builds (testing.ts).
 * What asks is any other command, or an MCP tool that may change something.
 *
 * - ask: every such command and tool waits for the person, once a thread, unless they always allowed it.
 * - auto: commands run, except ones that reach past the thread's copy or can't be undone; MCP tools that
 *   change things still ask, since they act outside the copy by design.
 * - full: nothing asks.
 */
export type Permission = "ask" | "auto" | "full";

export const PERMISSIONS: Permission[] = ["ask", "auto", "full"];

export const isPermission = (value: unknown): value is Permission => PERMISSIONS.includes(value as Permission);

/** What a command does that Auto won't do without asking, matched on its words. */
const RISKS: [RegExp, string][] = [
  [/\bsudo\b|\bdoas\b|\brunas\b/, "runs as an administrator"],
  [/\brm\s+(-\w*[rf]\w*\s+)*(\/|~|\$HOME|\.\.)/, "deletes outside the project"],
  [/\brm\s+-\w*r\w*\s+-?\w*f|\brm\s+-\w*f\w*\s+-?\w*r|\brm\s+-(rf|fr)\b/, "deletes folders without asking"],
  [/\b(Remove-Item|rmdir|rd|del)\b.*(-Recurse|\/s)\b/i, "deletes folders without asking"],
  [/\bgit\s+(push|reset\s+--hard|clean\s+-\w*f|checkout\s+--\s|branch\s+-D|rebase|filter-branch)\b/, "changes git history or a remote"],
  [/\b(npm|pnpm|yarn|bun)\s+publish\b|\bcargo\s+publish\b|\btwine\s+upload\b|\bgem\s+push\b/, "publishes a package"],
  [/\b(docker|podman)\s+(push|login)\b|\bkubectl\b|\bhelm\b|\bterraform\s+(apply|destroy)\b/, "changes running services"],
  [/\b(vercel|netlify|fly|heroku|firebase|wrangler)\b.*\b(deploy|--prod)\b/, "deploys"],
  [/\b(curl|wget|iwr|Invoke-WebRequest)\b[^|]*\|\s*(sh|bash|zsh|iex|pwsh|python)/i, "runs a script from the internet"],
  [/\b(ssh|scp|sftp|rsync)\b/, "connects to another computer"],
  [/\b(dd|mkfs|diskpart|format)\b\s/, "writes to a disk"],
  [/\b(shutdown|reboot|halt|kill\s+-9\s+1\b|killall|pkill)\b/, "stops programs or the computer"],
  [/\bchmod\s+-R\b|\bchown\s+-R\b/, "changes permissions on many files"],
  [/(^|[\s;&|])(\/etc|\/usr|\/bin|\/System|C:\\Windows|C:\\Program Files)\b/i, "touches system folders"],
  [/\b(printenv|env)\s*$|\bcat\s+[^|]*\.env\b|\bsecurity\s+find-|\bgh\s+auth\s+token\b/, "reads secrets"],
  [/\bcrontab\b|\blaunchctl\b|\bsystemctl\b|\bschtasks\b/, "changes what the computer runs on its own"],
];

/** Why Auto asks before this command, or null when it runs. */
export function riskOf(command: string): string | null {
  const words = command.trim();
  for (const [pattern, why] of RISKS) if (pattern.test(words)) return why;
  return null;
}

/** Whether a command or MCP tool runs without asking under this permission. */
export function runsUnasked(permission: Permission, command: string, tool = false): boolean {
  if (permission === "full") return true;
  if (permission === "auto") return !tool && riskOf(command) === null;
  return false;
}
