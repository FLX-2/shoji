import type Anthropic from "@anthropic-ai/sdk";
import type { Workspace } from "./workspace";

const MAX_LISTED = 400;
const MAX_MATCHES = 200;

function tool(name: string, description: string, properties: Record<string, string>): Anthropic.Tool {
  return {
    name,
    description,
    strict: true,
    input_schema: {
      type: "object",
      properties: Object.fromEntries(Object.entries(properties).map(([k, d]) => [k, { type: "string", description: d }])),
      required: Object.keys(properties),
      additionalProperties: false,
    },
  };
}

export const READ_TOOLS: Anthropic.Tool[] = [
  tool("list_files", "List the files under a folder of the project, skipping dependencies and build output.", {
    path: "Folder relative to the project root, or . for the root",
  }),
  tool("read_file", "Read a file from the project, with line numbers.", {
    path: "File path relative to the project root",
  }),
  tool("search", "Search the project's files for a regular expression. Returns path:line: text.", {
    pattern: "A JavaScript regular expression",
  }),
];

export const WRITE_TOOLS: Anthropic.Tool[] = [
  tool("write_file", "Create a file, or replace a file's whole content.", {
    path: "File path relative to the project root",
    content: "The complete new content of the file",
  }),
  tool("replace_in_file", "Replace one exact, unique piece of text in a file.", {
    path: "File path relative to the project root",
    old_text: "Text that appears exactly once in the file",
    new_text: "What to put in its place",
  }),
];

/** What Build needs to know about the shell on Windows, where the commands most models reach for don't exist. */
const SHELL =
  process.platform === "win32"
    ? " The shell is Windows' cmd.exe: there is no ls, cat, head, tail, grep or export. Join commands with &&."
    : "";

export const COMMAND_TOOLS: Anthropic.Tool[] = [
  tool(
    "run_command",
    `Run a command in the project and read the end of what it prints. Commands that test, lint, typecheck or build run at once, such as the project's checks or one test file. Any other command, such as installing a package, waits for the person to allow it, so run one only when the task needs it. Read, search and change files with the other tools, never with a command, and don't start a server that keeps running.${SHELL}`,
    { command: "The command to run" },
  ),
];

/** Runs one tool call on the project's files. Failures come back as text for the model to read, never as exceptions. */
export function runTool(workspace: Workspace, name: string, input: Record<string, string>): string {
  try {
    switch (name) {
      case "list_files": {
        const files = workspace.files(input.path);
        const more = files.length > MAX_LISTED ? `\n…and ${files.length - MAX_LISTED} more` : "";
        return files.slice(0, MAX_LISTED).join("\n") + more || "(no files)";
      }
      case "read_file":
        return workspace
          .read(input.path)
          .split(/\r?\n/)
          .map((line, i) => `${String(i + 1).padStart(4)} ${line}`)
          .join("\n");
      case "search":
        return search(workspace, input.pattern);
      case "write_file":
        workspace.write(input.path, asWritten(workspace, input.path, input.content));
        return "Written.";
      case "replace_in_file": {
        const text = workspace.read(input.path);
        // A file with Windows' line endings is read without them, so the text to find comes back without them too.
        const windows = usesCrlf(text);
        const old = windows ? toCrlf(input.old_text) : input.old_text;
        const count = old ? text.split(old).length - 1 : 0;
        if (count !== 1) return `Error: old_text appears ${count} times; it must appear exactly once.`;
        workspace.write(input.path, text.replace(old, () => (windows ? toCrlf(input.new_text) : input.new_text)));
        return "Replaced.";
      }
      default:
        return `Error: there is no tool called ${name}.`;
    }
  } catch (error) {
    return `Error: ${error instanceof Error ? error.message : String(error)}`;
  }
}

/** Whether most of a file's lines end the Windows way. */
function usesCrlf(text: string): boolean {
  const all = text.split("\n").length - 1;
  return all > 0 && text.split("\r\n").length - 1 > all / 2;
}

const toCrlf = (text: string) => text.replace(/\r?\n/g, "\r\n");

/** New content for a file, in the line endings the file already has. */
function asWritten(workspace: Workspace, file: string, content: string): string {
  try {
    return usesCrlf(workspace.read(file)) ? toCrlf(content) : content;
  } catch {
    // A new file, or one that can't be read, which writing will say.
    return content;
  }
}

function search(workspace: Workspace, pattern: string): string {
  const regex = new RegExp(pattern);
  const matches: string[] = [];
  for (const file of workspace.files()) {
    let text: string;
    try {
      text = workspace.read(file);
    } catch {
      continue;
    }
    if (text.includes("\u0000")) continue;
    text.split("\n").forEach((line, i) => {
      if (matches.length < MAX_MATCHES && regex.test(line)) matches.push(`${file}:${i + 1}: ${line.trim().slice(0, 200)}`);
    });
    if (matches.length >= MAX_MATCHES) break;
  }
  return matches.join("\n") || "(no matches)";
}
