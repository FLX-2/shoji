/** How often what a command prints is told, so a chatty one doesn't flood the app. */
const EVERY_MS = 250;
/** Past this much from one command, only the end of each batch is told. The model reads the end anyway. */
const MOST_CHARS = 200_000;
const THEN_CHARS = 400;

const COLOURS = new RegExp(String.raw`\u001b\[[0-9;?]*[A-Za-z]`, "g");

/** What a command printed as plain text. Some print colours even when they're told not to. */
export const plain = (text: string) => text.replace(COLOURS, "").replace(/\r\n?/g, "\n");

/** Gathers what a command prints and tells it in batches, in plain text. */
export function teller(tell: (text: string) => void) {
  let waiting = "";
  let told = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    const text = plain(waiting);
    waiting = "";
    if (!text) return;
    tell(told > MOST_CHARS && text.length > THEN_CHARS ? `…${text.slice(-THEN_CHARS)}` : text);
    told += text.length;
  };
  return {
    hear: (text: string) => {
      waiting += text;
      timer ??= setTimeout(flush, EVERY_MS);
    },
    /** The command has ended: tells what's left. */
    end: flush,
  };
}
