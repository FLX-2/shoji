import { useEffect, useRef, useState } from "react";
import { keyOf, randomId, seal, unseal } from "./seal";
import { answerTo, ASK, NOT_PAIRED, type PhoneAnswer, type PhoneRequest } from "./wire";

// The phone's end of the line. The code's link ends in "#" and the key, a part of an address a browser never sends,
// so the key goes from the screen to the phone's camera and nowhere else.

type Asked<T = PhoneRequest> = T extends unknown ? Omit<T, "id" | "phone" | "boot"> : never;

/** The code no longer opens this computer: a new one was made since. */
export class Unpaired extends Error {}
/** The computer didn't answer: it's asleep, off, on another network, or Shoji is closed. */
export class Unreached extends Error {}

const kept = (name: string, make: () => string) => {
  try {
    const was = localStorage.getItem(name);
    if (was) return was;
    const made = make();
    localStorage.setItem(name, made);
    return made;
  } catch {
    return make();
  }
};

function deviceName(): string {
  const agent = navigator.userAgent;
  if (/iPhone/.test(agent)) return "iPhone";
  // An iPad says it's a Mac, though no Mac has a touch screen.
  if (/iPad/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)) return "iPad";
  if (/Android/.test(agent)) return /Mobile/.test(agent) ? "Android phone" : "Android tablet";
  return "Browser";
}

const phone = { id: kept("shoji.phone", randomId), name: deviceName() };
/** The key in the address. A link opened from the home screen still carries it. */
export const key = () => keyOf(location.hash.slice(1));
/** Which opening of the app last answered. A press names it, so one written for an earlier opening does nothing. */
let boot: string | undefined;

/** Longer than the computer holds a question. */
const GIVES_UP = 32_000;

/** Asks the computer something. Null when it had nothing new to say. */
export async function ask(what: Asked, stop?: AbortSignal): Promise<PhoneAnswer | null> {
  const secret = key();
  if (!secret) throw new Unpaired();
  const id = randomId();
  let said: string;
  const line = new AbortController();
  const hangUp = () => line.abort();
  const late = setTimeout(hangUp, GIVES_UP);
  stop?.addEventListener("abort", hangUp, { once: true });
  try {
    const response = await fetch("/ask", {
      method: "POST",
      body: seal(secret, ASK, { ...what, id, phone, boot }),
      signal: line.signal,
    });
    if (response.status === 204) return null;
    if (!response.ok) throw new Error(String(response.status));
    said = await response.text();
  } catch (error) {
    if (stop?.aborted) throw error;
    throw new Unreached();
  } finally {
    clearTimeout(late);
    stop?.removeEventListener("abort", hangUp);
  }
  if (said === NOT_PAIRED) throw new Unpaired();
  const answer = unseal<PhoneAnswer>(secret, answerTo(id), said);
  if (!answer) throw new Unreached();
  boot = answer.boot;
  return answer;
}

export type LinkState = "opening" | "open" | "lost" | "unpaired";

const wait = (ms: number, stop: AbortSignal) =>
  new Promise<void>((done) => {
    const timer = setTimeout(done, ms);
    stop.addEventListener("abort", () => (clearTimeout(timer), done()), { once: true });
  });

/** Keeps asking for one view for as long as it's on show, so it changes as the computer's does. The phone in a pocket
 *  asks nothing, and asks at once when it's looked at again. */
export function useView(what: { op: "list" } | { op: "thread"; thread: number }, onAnswer: (answer: PhoneAnswer) => void): LinkState {
  const [state, setState] = useState<LinkState>("opening");
  const heard = useRef(onAnswer);
  heard.current = onAnswer;
  const of = JSON.stringify(what);
  useEffect(() => {
    let line = new AbortController();
    let seen: string | undefined;
    const listen = async (stop: AbortSignal) => {
      let misses = 0;
      while (!stop.aborted) {
        try {
          const answer = await ask({ ...(JSON.parse(of) as typeof what), ...(seen && { seen }) }, stop);
          if (stop.aborted) return;
          misses = 0;
          // Nothing at all from an app that has never answered isn't an open line.
          if (answer || seen) setState("open");
          else setState("lost");
          if (answer && "seen" in answer) {
            seen = answer.seen;
            heard.current(answer);
          }
        } catch (error) {
          if (stop.aborted) return;
          if (error instanceof Unpaired) return setState("unpaired");
          // One miss can be the phone changing networks.
          if (++misses > 1) setState("lost");
          await wait(Math.min(8000, 700 * 2 ** misses), stop);
        }
      }
    };
    const look = () => {
      line.abort();
      line = new AbortController();
      if (document.visibilityState === "visible") void listen(line.signal);
    };
    look();
    document.addEventListener("visibilitychange", look);
    window.addEventListener("online", look);
    return () => {
      line.abort();
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("online", look);
    };
  }, [of]);
  return state;
}
