import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { CallRecord, RuntimeEvent } from "../../runtime/src/events";
import App from "../App";
import type { LedgerThread } from "../bridge";
import { fakeBridge } from "../test/fakeBridge";
import { Phone } from "./Phone";
import { keyOf, randomId, seal, unseal } from "./seal";
import { answerTo, ASK, NOT_PAIRED, type PhoneAnswer, type PhoneList, type PhoneRequest, type PhoneThread } from "./wire";

const REPO = "/work/pricing-page";
const SONNET = "claude-sonnet-5-6";
const DIFF = `diff --git a/src/Footer.tsx b/src/Footer.tsx
--- a/src/Footer.tsx
+++ b/src/Footer.tsx
@@ -1,2 +1,2 @@
-export const Footer = null;
+export const Footer = "links";
 export default Footer;
`;

const spent = (cost: number) => ({
  step: "build",
  role: "build",
  model: SONNET,
  cost,
  at: Date.now(),
  effort: "medium",
  inputTokens: 1,
  outputTokens: 1,
  cacheWriteTokens: 0,
  cacheReadTokens: 0,
  seconds: 1,
}) satisfies CallRecord & { at: number };
const building: RuntimeEvent = { type: "step", step: "build", role: "build", model: SONNET, status: "running" };
const ended = (status: "ready" | "needs-work" | "planned", more: object = {}): RuntimeEvent[] => [
  { type: "call", call: spent(0.1) },
  {
    type: "result",
    result: {
      status,
      plan: "1. Fix the links.",
      diff: "",
      review: "VERDICT: APPROVE",
      checks: [{ command: "pnpm test", ok: true, output: "" }],
      escalated: false,
      cost: 0.1,
      ...more,
    },
  } as unknown as RuntimeEvent,
];

const record = (id: number, task: string, status: "ready" | "needs-work" | "planned"): LedgerThread => ({
  id,
  task,
  repo: REPO,
  branch: `shoji/thread-${id}`,
  workdir: `/data/worktrees/thread-${id}`,
  stack: "balanced",
  startedAt: Date.now() - id * 1000,
  committed: null,
  committedAt: null,
  runs: [{ id: id * 10, kind: "task", startedAt: Date.now() - id * 1000, status, cap: 0.5, calls: [spent(0.1)] }],
});

type Asked<T = PhoneRequest> = T extends unknown ? Omit<T, "id" | "phone"> & { id?: string } : never;

/** The app with the phone turned on, and a phone that says what it's told to. */
async function launch(threads: LedgerThread[] = [], prefs: object = {}) {
  localStorage.setItem("shoji.prefs", JSON.stringify({ repo: REPO, planFirst: false, phone: true, cap: 0.5, dailyLimit: 5, ...prefs }));
  const fake = fakeBridge();
  fake.ledger.push(...threads);
  for (const t of threads) fake.logs[t.runs[0].id] = ended(t.runs[0].status as "ready");
  await act(async () => {
    render(<App bridge={fake.bridge} />);
  });
  const key = () => keyOf(fake.phone.key)!;
  const ask = async (what: Asked, using = key()): Promise<PhoneAnswer | string> => {
    const id = what.id ?? randomId();
    let body = "";
    await act(async () => {
      void fake.phone.carry(seal(using, ASK, { phone: { id: "p1", name: "iPhone" }, ...what, id })).then((said) => (body = said));
    });
    await waitFor(() => expect(body).not.toBe(""));
    return unseal<PhoneAnswer>(using, answerTo(id), body) ?? body;
  };
  const list = async () => (await ask({ op: "list" })) as { boot: string; list: PhoneList; seen: string };
  /** The thread once its files have been read too. */
  const thread = async (id: number) => {
    let got = (await ask({ op: "thread", thread: id })) as { boot: string; thread: PhoneThread; seen: string };
    if (!got.thread.files) got = (await ask({ op: "thread", thread: id, seen: got.seen })) as typeof got;
    return got;
  };
  const press = async (id: number, act: string, more: object = {}) => {
    const { boot } = await list();
    return ask({ op: "do", thread: id, act, boot, ...more } as Asked);
  };
  return { fake, ask, list, thread, press };
}

describe("Shoji on the phone", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    vi.unstubAllGlobals();
    history.replaceState(null, "", "/");
  });

  it("opens nothing until it's turned on", async () => {
    const { fake } = await launch([], { phone: false });
    expect(fake.phone.open).toBe(false);
    expect(fake.phone.listeners).toHaveLength(0);
  });

  it("lists what waits for the person first, with the day's spend and where a task can start", async () => {
    const { list } = await launch([record(1, "Fix the footer", "ready"), record(2, "Cache the rates", "planned")]);
    const { list: at } = await list();
    expect(at.computer).toBe("Studio PC");
    expect(at.rows.map((r) => [r.title, r.says, r.group])).toEqual([
      ["Fix the footer", "Ready to accept", "needs"],
      ["Cache the rates", "Plan ready", "needs"],
    ]);
    expect(at.today).toEqual({ spent: "$0.20", limit: "$5.00" });
    expect(at.projects[0]).toEqual({ repo: REPO, name: "pricing-page" });
  });

  it("says nothing of money when costs are hidden", async () => {
    const { list, thread } = await launch([record(1, "Fix the footer", "ready")], { showCosts: false });
    expect((await list()).list.today).toBeUndefined();
    expect((await thread(1)).thread.money).toBeUndefined();
  });

  it("tells a phone with another key only that its code is old", async () => {
    const { fake, ask } = await launch([record(1, "Fix the footer", "ready")]);
    expect(await ask({ op: "list" }, keyOf("C".repeat(42) + "A")!)).toBe(NOT_PAIRED);
    expect(fake.calls.commits).toHaveLength(0);
  });

  it("keeps a question until there's something new to say", async () => {
    const { fake, ask, list } = await launch();
    const { boot, seen } = await list();
    let answered: PhoneAnswer | null = null;
    const id = randomId();
    const key = keyOf(fake.phone.key)!;
    await act(async () => {
      void fake.phone
        .carry(seal(key, ASK, { op: "list", id, seen, phone: { id: "p1", name: "iPhone" } }))
        .then((body) => (answered = unseal<PhoneAnswer>(key, answerTo(id), body)));
    });
    expect(answered).toBeNull();
    await ask({ op: "start", repo: REPO, task: "Fix the footer links", boot });
    expect(fake.calls.starts.map((s) => s.task)).toEqual(["Fix the footer links"]);
    await waitFor(() => expect(answered).toBeTruthy());
    expect((answered as unknown as { list: PhoneList }).list.rows[0]).toMatchObject({ title: "Fix the footer links", group: "working" });
  });

  it("shows a change, reads a file of it, and accepts it", async () => {
    const { fake, ask, thread, press } = await launch([record(1, "Fix the footer", "ready")]);
    fake.project.diff = DIFF;
    const { thread: at } = await thread(1);
    expect(at.files).toEqual([{ path: "src/Footer.tsx", status: "modified", added: 1, removed: 1 }]);
    expect(at.moves).toEqual([{ act: "commit", label: "Accept and commit", lead: true }]);
    const file = (await ask({ op: "file", thread: 1, path: "src/Footer.tsx" })) as { file: { hunks: { lines: { text: string }[] }[] } };
    expect(file.file.hunks[0].lines[1].text).toBe('export const Footer = "links";');

    expect(await press(1, "commit")).toMatchObject({ done: true });
    expect(fake.calls.commits).toHaveLength(1);
    // Nothing is left to accept.
    expect(await press(1, "commit")).toHaveProperty("problem");
    expect(fake.calls.commits).toHaveLength(1);
  });

  it("does a press once, and only for the opening of the app it was written for", async () => {
    const { fake, ask, list } = await launch([record(1, "Cache the rates", "planned")]);
    const { boot } = await list();
    const build = { op: "do", thread: 1, act: "build" } as const;
    expect(await ask({ ...build, boot: "an earlier one" })).toHaveProperty("stale", true);
    expect(await ask(build)).toHaveProperty("stale", true);
    expect(fake.calls.starts).toHaveLength(0);

    const id = randomId();
    expect(await ask({ ...build, boot, id })).toMatchObject({ done: true });
    expect(fake.calls.starts).toHaveLength(1);
    // Caught on the network and sent again: no answer, and nothing done.
    const key = keyOf(fake.phone.key)!;
    await act(async () => {
      void fake.phone.carry(seal(key, ASK, { ...build, boot, id, phone: { id: "p1", name: "iPhone" } }));
    });
    expect(fake.calls.starts).toHaveLength(1);
  });

  it("allows the command that was on the phone, never another that came up since", async () => {
    const { fake, list, ask, press } = await launch();
    const { boot } = await list();
    const { open } = (await ask({ op: "start", repo: REPO, task: "Fix the footer links", boot })) as { open: number };
    fake.emit(building, { type: "ask", step: "build", command: "rm -rf dist" });
    const at = (await ask({ op: "thread", thread: open })) as { thread: PhoneThread };
    expect(at.thread.asks).toMatchObject({ what: "rm -rf dist", step: "Build" });
    expect((await list()).list.rows[0]).toMatchObject({ group: "needs", says: "Asks to run a command" });

    expect(await press(open, "allow", { text: "pnpm add clsx" })).toHaveProperty("problem");
    expect(fake.calls.answers).toEqual([]);
    expect(await press(open, "allow", { text: "rm -rf dist" })).toMatchObject({ done: true });
    expect(fake.calls.answers).toEqual([true]);
  });

  it("asks before a task that could take the day past its limit", async () => {
    const { fake, list, ask } = await launch([record(1, "Fix the footer", "ready")], { dailyLimit: 0.5 });
    const { boot } = await list();
    const task = { op: "start", repo: REPO, task: "Fix the header links", boot } as const;
    expect(await ask(task)).toMatchObject({ past: expect.stringContaining("Today has cost $0.10 of your $0.50 daily limit.") });
    expect(fake.calls.starts).toHaveLength(0);
    expect(await ask({ ...task, over: true })).toMatchObject({ done: true });
    expect(fake.calls.starts).toHaveLength(1);
  });

  it("sends what's written to the step that's working", async () => {
    const { fake, list, ask, press } = await launch();
    const { boot } = await list();
    const { open } = (await ask({ op: "start", repo: REPO, task: "Fix the footer links", boot })) as { open: number };
    fake.emit(building);
    await press(open, "say", { text: "Keep the old class names" });
    expect(fake.calls.steers.map((s) => s.text)).toEqual(["Keep the old class names"]);
    await press(open, "stop");
    expect(fake.calls.stops).toBe(1);
  });

  it("counts a thread as seen once it's been on the phone", async () => {
    const { thread } = await launch([record(1, "Fix the footer", "ready")], { seen: { 1: "1:running" } });
    await thread(1);
    expect(JSON.parse(localStorage.getItem("shoji.prefs")!).seen).toEqual({ 1: "1:ready" });
  });

  it("goes from the code to an accepted change on the page itself", async () => {
    const { fake } = await launch([record(1, "Fix the footer", "ready")]);
    fake.project.diff = DIFF;
    vi.stubGlobal("fetch", async (_: string, { body, signal }: { body: string; signal: AbortSignal }) => {
      const said = await Promise.race([
        fake.phone.carry(body),
        new Promise<never>((_, no) => signal.addEventListener("abort", () => no(new Error("hung up")))),
      ]);
      return new Response(said);
    });
    history.replaceState(null, "", `/#${fake.phone.key}`);
    let page: HTMLElement;
    await act(async () => {
      page = render(<Phone />).container;
    });
    const on = () => within(page);
    fireEvent.click(await on().findByRole("button", { name: /Fix the footer.*Ready to accept/ }));
    fireEvent.click(await on().findByRole("button", { name: "Accept and commit" }));
    await waitFor(() => expect(fake.calls.commits).toHaveLength(1));
    expect(await on().findByText("Committed.")).toBeTruthy();
    expect(on().queryByRole("button", { name: "Accept and commit" })).toBeNull();
  });

  it("asks for the code when the link has none", async () => {
    render(<Phone />);
    expect(screen.getByRole("heading", { name: "Open Shoji from its code" })).toBeTruthy();
  });
});

describe("Settings' Phone page", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });
  const open = async () => {
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    });
    fireEvent.click(screen.getByRole("button", { name: "Phone" }));
  };

  it("shows the code once it's on, hides it once a phone has it, and makes a new one after asking", async () => {
    const { fake, list, ask } = await launch([], { phone: false });
    await open();
    expect(screen.queryByRole("img", { name: "Code for your phone's camera" })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: /Shoji on your phone/ }));
    });
    expect(fake.phone.open).toBe(true);
    expect(await screen.findByRole("img", { name: "Code for your phone's camera" })).toBeTruthy();

    await list();
    expect(screen.queryByRole("img", { name: "Code for your phone's camera" })).toBeNull();
    expect(screen.getByText("iPhone")).toBeTruthy();

    const was = keyOf(fake.phone.key)!;
    fireEvent.click(screen.getByRole("button", { name: "Make a new code" }));
    expect(fake.phone.key).toBe("A".repeat(43));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Make a new code" }));
    });
    expect(screen.queryByText("iPhone")).toBeNull();
    expect(await ask({ op: "list" }, was)).toBe(NOT_PAIRED);

    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: /Shoji on your phone/ }));
    });
    expect(fake.phone.open).toBe(false);
  });

  it("offers a second code for Tailscale", async () => {
    const fake = fakeBridge();
    fake.phone.tailscale = "100.64.0.7";
    localStorage.setItem("shoji.prefs", JSON.stringify({ phone: true }));
    await act(async () => {
      render(<App bridge={fake.bridge} />);
    });
    await open();
    fireEvent.click(screen.getByRole("radio", { name: "From anywhere" }));
    expect(screen.getByText(/signed in to the same Tailscale/)).toBeTruthy();
  });

  it("says when the page couldn't open", async () => {
    localStorage.setItem("shoji.prefs", JSON.stringify({ phone: true }));
    const broken = fakeBridge();
    broken.phone.error = "No port was free.";
    await act(async () => {
      render(<App bridge={broken.bridge} />);
    });
    await open();
    expect(screen.getByText(/No port was free\./)).toBeTruthy();
  });
});
