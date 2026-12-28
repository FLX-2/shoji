/** What each minor release brings, said once on the first open after the update. A release with nothing worth
 *  saying has no entry, and says nothing. */
export const WHATS_NEW: Record<string, string> = {
  "0.2": "Shoji 0.2 runs more models: ChatGPT, OpenAI, OpenRouter and Ollama.",
  "0.3": "Shoji 0.3 adds free ways to run: Gemini's free tier, OpenRouter's free models and Claude checks.",
  "0.4": "Shoji 0.4 carries a thread on with another provider when a free limit runs out, gives Ollama models room to work, and runs LM Studio and llama.cpp.",
  "0.5": "Shoji 0.5 gives every thread one open box: write while a run works, let Shoji pick the route, call a seat by name, note the lines of a plan, or let a lead decide.",
  "0.6": "Shoji 0.6 tests your stack before you rely on it: Test the stack in Stack has each model answer once. Report a problem in Settings opens a bug report with the details filled in.",
  "0.7": "Shoji 0.7 has a new look, and runs Claude Code or Codex as steps in your stack, on the plan you already pay for. Also new: Edit from here, Race, Pick in Preview, and Ask on the side.",
  "1.0": "Shoji 1.0 follows you to your phone, shows two threads side by side, and puts several builders on one plan. Settings, Look has theme colours, and an accent of your own.",
};

/** Where a release's news is to be seen: Stack for 0.6's test, Settings' Phone for 1.0, and its Models and keys for the rest. */
export const newsIsIn = (version: string): "stack" | "models" | "phone" =>
  minorOf(version) === "0.6" ? "stack" : minorOf(version) === "1.0" ? "phone" : "models";

/** "0.2" for 0.2.3. Point releases share their minor release's news. */
export const minorOf = (version: string) => version.split(".").slice(0, 2).join(".");

/** The news to show on this open, if any: only to someone who used an earlier version, never at a first setup,
 *  and once per release. */
export function whatsNew(version: string, seen: string | null, setupDone: boolean): string | null {
  const minor = minorOf(version);
  if (!setupDone || seen === minor) return null;
  return WHATS_NEW[minor] ?? null;
}
