import type { SettingsPage } from "./SettingsView";

/** One setting, as Search finds it: its name on its page, and the other words people have for it. */
export interface SettingEntry {
  page: SettingsPage;
  label: string;
  terms: string;
}

/** Every setting by name, so Search can open its page on its row. A test holds each name to the row it names. */
export const SETTINGS_ROWS: SettingEntry[] = [
  { page: "look", label: "Theme", terms: "dark light paper darkroom colour color appearance mode" },
  { page: "look", label: "Interface motion", terms: "animation reduce effects" },
  { page: "look", label: "Shade", terms: "colour color background ground black oled slate warm cool white" },
  { page: "look", label: "Accent", terms: "colour color button highlight custom hex indigo blue teal purple pink gold" },
  { page: "look", label: "Running light", terms: "colour color red running spending dot" },
  { page: "look", label: "Contrast", terms: "accessibility brighter readable" },
  { page: "look", label: "Interface font", terms: "typeface family geist system" },
  { page: "look", label: "Code font", terms: "typeface family mono monospace terminal jetbrains fira" },
  { page: "look", label: "Code size", terms: "font terminal larger smaller" },
  { page: "look", label: "Thread width", terms: "column wide narrow conversation reading" },
  { page: "look", label: "Corners", terms: "rounded round square radius" },
  { page: "look", label: "Density", terms: "compact comfortable spacing" },
  { page: "look", label: "Text size", terms: "font zoom larger smaller bigger scale" },
  { page: "interface", label: "Costs", terms: "price money spend spending hide show" },
  { page: "interface", label: "Model names", terms: "hide show" },
  { page: "interface", label: "Open the side panel by itself", terms: "code preview auto follow" },
  { page: "interface", label: "Wrap long lines in Code", terms: "diff sideways scroll word wrap" },
  { page: "interface", label: "Tell me when a thread needs me", terms: "notifications notify alert badge" },
  { page: "phone", label: "Shoji on your phone", terms: "mobile iphone android remote away pair qr code tailscale" },
  { page: "models", label: "Anthropic API key", terms: "claude sign in token credentials provider" },
  { page: "models", label: "OpenAI API key", terms: "gpt token credentials provider" },
  { page: "models", label: "OpenRouter", terms: "api key free models provider" },
  { page: "models", label: "Gemini API key", terms: "google free tier token credentials provider" },
  { page: "models", label: "Your coding agents", terms: "claude code codex plan subscription provider" },
  { page: "models", label: "ChatGPT", terms: "sign in plan subscription openai provider" },
  { page: "models", label: "Ollama", terms: "local models free offline provider" },
  { page: "models", label: "LM Studio and llama.cpp", terms: "local models server offline provider" },
  { page: "spending", label: "Limit per thread", terms: "cap budget money cost price most at most max maximum spend spending" },
  { page: "spending", label: "Daily limit", terms: "cap budget money cost price day today per max maximum spend spending" },
  { page: "threads", label: "Check the plan first", terms: "pause approve approval before building" },
  { page: "threads", label: "Several builders at once", terms: "parallel parts split plan faster agents subagents" },
  { page: "threads", label: "Pick the route for me", terms: "send as answer quick task" },
  { page: "threads", label: "Enter steers a running step", terms: "queue message while running" },
  { page: "tools", label: "MCP servers", terms: "tools integrations connect" },
  { page: "tools", label: "Let Build look at pages", terms: "browser screenshot preview headless" },
  { page: "tools", label: "Let Review judge the look", terms: "design screenshot score reviewer visual" },
  { page: "tools", label: "Commands", terms: "permissions allow asking approvals approve automatic auto-approve risky terminal shell run stop dont always full access before first without asks" },
  { page: "data", label: "Private files", terms: "secrets env ignore privacy hidden" },
  { page: "data", label: "Cost in commits and pull requests", terms: "git price receipt message" },
  { page: "data", label: "Keep models current", terms: "prices list download update" },
  { page: "data", label: "Check for updates", terms: "version upgrade new release" },
  { page: "data", label: "Diagnostics", terms: "bug report problem support help version" },
  { page: "data", label: "Old data", terms: "clear storage disk space delete clean" },
];
