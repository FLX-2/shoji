import { useCallback, useEffect, useRef, useState } from "react";
import type { Bridge, LedgerThread, PhoneOpen } from "../bridge";
import { type FileDiff, parseDiff } from "../code/diff";
import type { Look } from "../look/look";
import { seenMark } from "../thread/notify";
import type { Thread } from "../thread/useThread";
import { keyOf, randomId, seal, unseal } from "./seal";
import { changeMark, phoneFile } from "./view";
import { answerTo, ASK, NOT_PAIRED, type PhoneAnswer, type PhoneList, type PhoneRequest, type PhoneThread } from "./wire";

/** What a press on the phone led to: done, with the thread to go to when it's another one, or why not. */
export type Pressed = { done: true; open?: number } | { problem: string } | { past: string };

type Press = Extract<PhoneRequest, { op: "do" }>;
type Start = Extract<PhoneRequest, { op: "start" }>;

/** What the phone reads and presses, as the app has it now. */
export interface PhoneDesk {
  look: Look;
  list: () => Omit<PhoneList, "computer">;
  /** The thread as the app holds it, when it does, which is always so for one that's running. */
  held: (id: number) => Thread | undefined;
  record: (id: number) => LedgerThread | undefined;
  /** Reads a past thread back from the ledger. */
  reopen: (record: LedgerThread) => Promise<Thread>;
  view: (thread: Thread, files: FileDiff[] | undefined) => PhoneThread;
  press: (thread: Thread, press: Press) => Promise<Pressed>;
  start: (start: Start) => Promise<Pressed>;
  /** Told while the phone has a thread on show: what's news there has been seen. */
  shown: (id: number) => void;
}

/** A phone that has the code, and when it last said something. */
export interface PairedPhone {
  id: string;
  name: string;
  at: number;
}

export interface PhoneLink {
  /** Where the page is open, once it is. */
  open: PhoneOpen | null;
  problem: string | null;
  phones: PairedPhone[];
  /** Makes a new code, which cuts off every phone that used the old one. */
  renew: () => Promise<void>;
  /** Looks again at which networks this computer is on, since a laptop moves between them. */
  look: () => void;
}

/** How long a question may be kept waiting for something new to say. The computer lets go of it a little after. */
const KEEP = 24_000;

/** A short mark of what was last sent, so the same thing isn't sent again. */
function markOf(value: unknown): string {
  const text = JSON.stringify(value);
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 2654435761);
    b = Math.imul(b ^ text.charCodeAt(i), 1597334677);
  }
  return `${text.length}.${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

/**
 * Answers the person's phone while `on`. A question about the list or a thread is answered at once when there's
 * something the phone hasn't seen, and otherwise kept until there is, so the phone shows a change as it happens. A
 * press is done once: it names the opening of the app it was written for, and its own name is never taken twice, so
 * a message caught on the network and sent again does nothing.
 */
export function usePhone(bridge: Bridge, on: boolean, desk: PhoneDesk): PhoneLink {
  const now = useRef(desk);
  now.current = desk;
  const [open, setOpen] = useState<PhoneOpen | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [phones, setPhones] = useState<PairedPhone[]>([]);
  // Moves on when something the answers wait for has been read.
  const [, setRead] = useState(0);
  const key = useRef<Uint8Array | null>(null);
  const name = useRef("");
  const [boot] = useState(randomId);
  const taken = useRef(new Set<string>());
  const waiting = useRef<{ at: number; to: number; ask: PhoneRequest }[]>([]);
  const past = useRef(new Map<number, { mark: string; thread?: Thread; reading?: Promise<void> }>());
  const changes = useRef(new Map<number, { mark: string; files?: FileDiff[] }>());

  const answer = useCallback(
    (to: number, id: string, said: PhoneAnswer extends infer A ? (A extends unknown ? Omit<A, "boot" | "look"> : never) : never) => {
      if (!key.current) return;
      const whole = { boot, look: now.current.look, ...said } as PhoneAnswer;
      bridge.answerPhone(to, seal(key.current, answerTo(id), whole)).catch(() => {});
    },
    [bridge, boot],
  );

  /** The thread, from the app or read back from the ledger. Undefined while it's being read, null when there's none. */
  const threadOf = useCallback((id: number): Thread | undefined | null => {
    const held = now.current.held(id);
    if (held) return held;
    const record = now.current.record(id);
    if (!record) return null;
    const mark = `${seenMark(record)}:${record.committed}:${record.title}`;
    const kept = past.current.get(id);
    if (kept?.mark === mark) return kept.thread;
    const reading = now.current.reopen(record).then(
      (thread) => {
        past.current.set(id, { mark, thread });
        setRead((n) => n + 1);
      },
      () => void past.current.delete(id),
    );
    past.current.set(id, { mark, thread: kept?.thread, reading });
    return kept?.thread;
  }, []);

  /** The files a thread's work changed, or what they were until they've been read again. */
  const filesOf = useCallback(
    (thread: Thread): FileDiff[] | undefined => {
      const id = thread.id!;
      const mark = changeMark(thread);
      const kept = changes.current.get(id);
      if (kept?.mark === mark) return kept.files;
      changes.current.set(id, { mark, files: kept?.files });
      const reading = thread.discarded
        ? Promise.resolve("")
        : thread.committed
          ? bridge.scopedDiff(id, "branch")
          : bridge.changes(thread.workdir ?? thread.repo).then((c) => c.diff);
      const put = (files: FileDiff[]) => {
        if (changes.current.get(id)?.mark !== mark) return;
        changes.current.set(id, { mark, files });
        setRead((n) => n + 1);
      };
      reading.then((diff) => put(parseDiff(diff)), () => put([]));
      return kept?.files;
    },
    [bridge],
  );

  /** Answers a question if there's something new to say. */
  const tell = useCallback(
    (to: number, ask: PhoneRequest): boolean => {
      if (ask.op === "list") {
        const list = { ...now.current.list(), computer: name.current };
        const seen = markOf([boot, now.current.look, list]);
        if (seen === ask.seen) return false;
        answer(to, ask.id, { list, seen });
        return true;
      }
      if (ask.op !== "thread") return true;
      const thread = threadOf(ask.thread);
      if (thread === undefined) return false;
      if (thread) now.current.shown(ask.thread);
      const view = thread && now.current.view(thread, filesOf(thread));
      const seen = markOf([boot, now.current.look, view]);
      if (seen === ask.seen) return false;
      answer(to, ask.id, { thread: view, seen });
      return true;
    },
    [answer, boot, filesOf, threadOf],
  );

  // Whatever was drawn may be news to a phone that waits for some.
  useEffect(() => {
    if (!waiting.current.length) return;
    const from = Date.now() - KEEP;
    waiting.current = waiting.current.filter((w) => w.at > from && !tell(w.to, w.ask));
  });

  const hear = useCallback(
    async (to: number, body: string) => {
      const ask = key.current && unseal<PhoneRequest>(key.current, ASK, body);
      if (!ask) return void bridge.answerPhone(to, NOT_PAIRED).catch(() => {});
      const { id, name } = ask.phone;
      setPhones((all) => {
        const was = all.find((p) => p.id === id);
        // Every question says the phone is there, so the time only moves on by the half minute.
        if (was && Date.now() - was.at < 30_000) return all;
        return [{ id, name, at: Date.now() }, ...all.filter((p) => p.id !== id)];
      });
      if (ask.op === "list" || ask.op === "thread") {
        if (!tell(to, ask)) waiting.current.push({ at: Date.now(), to, ask });
        return;
      }
      if (ask.op === "file") {
        const thread = threadOf(ask.thread);
        const file = thread && filesOf(thread)?.find((f) => f.path === ask.path);
        return answer(to, ask.id, { file: file ? phoneFile(file) : null });
      }
      if (ask.boot !== boot) return answer(to, ask.id, { stale: true });
      if (taken.current.has(ask.id)) return;
      taken.current.add(ask.id);
      try {
        if (ask.op === "start") return answer(to, ask.id, await now.current.start(ask));
        // One pressed before it has been read, as right after the app opened, is read first.
        if (threadOf(ask.thread) === undefined) await past.current.get(ask.thread)?.reading;
        const thread = threadOf(ask.thread);
        if (!thread) return answer(to, ask.id, { problem: "That thread isn't here any more." });
        answer(to, ask.id, await now.current.press(thread, ask));
      } catch (error) {
        answer(to, ask.id, { problem: String(error) });
      }
    },
    [answer, boot, bridge, filesOf, tell, threadOf],
  );

  useEffect(() => {
    if (!on) return;
    let here = true;
    const listening = bridge.onPhoneAsk(({ id, body }) => void hear(id, body));
    listening
      .then(() => bridge.openPhone())
      .then(
        (at) => {
          if (!here) return;
          key.current = keyOf(at.key);
          name.current = at.name;
          setOpen(at);
          setProblem(null);
        },
        (error) => here && setProblem(String(error)),
      );
    return () => {
      here = false;
      key.current = null;
      waiting.current = [];
      setOpen(null);
      setPhones([]);
      listening.then((stop) => stop());
      bridge.closePhone().catch(() => {});
    };
  }, [bridge, on, hear]);

  const renew = useCallback(async () => {
    const made = await bridge.newPhoneKey();
    key.current = keyOf(made);
    waiting.current = [];
    setPhones([]);
    setOpen((at) => at && { ...at, key: made });
  }, [bridge]);

  const look = useCallback(() => {
    if (!key.current) return;
    bridge.openPhone().then(
      (at) => key.current && setOpen((was) => (was && JSON.stringify(was) === JSON.stringify(at) ? was : at)),
      () => {},
    );
  }, [bridge]);

  return { open, problem, phones, renew, look };
}
