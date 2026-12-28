import type { OpenRouter } from "../stack/openrouter";
import { ProviderMark } from "./ProviderMark";

/** What OpenRouter gives Shoji, in a sentence. */
export function openrouterNote(openrouter: OpenRouter): string {
  if (openrouter.error) return openrouter.error;
  switch (openrouter.status) {
    case "looking":
      return "Checking for OpenRouter…";
    case "connecting":
      return "Finish connecting in your browser. Shoji waits here.";
    case "disconnected":
      return "Hundreds of models from many providers on one account, billed to your OpenRouter credit. Some are free.";
    case "connected": {
      const how = openrouter.fromShell ? "Using the key from your shell." : "Connected.";
      if (openrouter.count === null) return how;
      const listed = `${how} ${openrouter.count} models that can use tools, at OpenRouter's prices.`;
      // OpenRouter allows 50 free requests a day until $10 of credit is bought, and a task takes about ten.
      return openrouter.free.length
        ? `${listed} ${openrouter.free.length === 1 ? "1 is" : `${openrouter.free.length} are`} free, for about five tasks a day until you've bought $10 of credit.`
        : `${listed} Pick them in Stack.`;
    }
  }
}

/** OpenRouter's row: connect once in the browser, and its models join Stack's lists. */
export function OpenRouterRow({ openrouter }: { openrouter: OpenRouter }) {
  return (
    <div className="srow marked">
      <ProviderMark of="openrouter" />
      <div>
        <b>OpenRouter</b>
        <span className="d" role="status">
          {openrouterNote(openrouter)}
        </span>
      </div>
      {openrouter.status === "connected" ? (
        !openrouter.fromShell && (
          <button type="button" className="btn sm" onClick={openrouter.disconnect}>
            Disconnect
          </button>
        )
      ) : (
        <button
          type="button"
          className="btn sm"
          disabled={openrouter.status !== "disconnected"}
          onClick={openrouter.connect}
        >
          Connect OpenRouter
        </button>
      )}
    </div>
  );
}
