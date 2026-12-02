import { useCallback, useEffect, useRef, useState } from "react";
import type { TestEvent } from "../../runtime/src/testStack";
import { ROLES, type Role, type Seat, type Stack } from "../../runtime/src/stack";
import type { Bridge, RunExit } from "../bridge";
import { chargesNothing } from "../receipts/receipts";
import { ROLE_NAMES, sameSeat } from "./lock";

/** A test sends each seat's model one short message. It stops here, whatever it costs by then. */
export const TEST_CAP = 0.05;

export interface StackTest {
  /** The stack as it was when the test started. */
  stack: Stack;
  events: TestEvent[];
  /** Set once the runtime has exited. */
  exit?: RunExit;
  /** Set when the test couldn't start. */
  error?: string;
}

/** How one seat's model did: still being asked, answered in so many seconds, or why it can't take the seat. */
export type SeatOutcome =
  | { status: "asking" }
  | { status: "answered"; seconds: number }
  | { status: "failed"; problem: string };

/** Each role's outcome so far, what the test has cost, and whether it's still going. */
export function testProgress(test: StackTest) {
  const seats: Partial<Record<Role, SeatOutcome>> = {};
  let spent = 0;
  let done = false;
  for (const event of test.events) {
    if (event.type === "call") spent += event.call.cost;
    else if (event.type === "tested") done = true;
    else if (event.type === "seat") {
      seats[event.role] =
        event.status === "answered"
          ? { status: "answered", seconds: event.seconds }
          : event.status === "failed"
            ? { status: "failed", problem: event.problem }
            : { status: "asking" };
    }
  }
  const running = !done && !test.exit && !test.error;
  // A test that ended without a word about a seat, because the runtime couldn't start or was closed.
  const stopped = test.error ?? (!done && test.exit ? test.exit.error || "The test stopped before it finished." : null);
  return { seats, spent, running, done, stopped: stopped?.replace(/^Error: /, "") ?? null };
}

/** A role's outcome, while its seat is still the one that was tested. A model or effort picked since has no
 *  outcome yet. */
export function outcomeFor(test: StackTest | null, role: Role, seat: Seat): SeatOutcome | null {
  if (!test || !sameSeat(test.stack[role], seat)) return null;
  const { seats, running } = testProgress(test);
  const outcome = seats[role];
  // A seat still being asked when the test ended never got its answer.
  return outcome?.status === "asking" && !running ? null : (outcome ?? null);
}

/** Whether a test of this stack would cost anything: no, when every seat runs on this computer, a plan or a
 *  free tier. */
export const testIsFree = (stack: Stack) => ROLES.every((role) => chargesNothing(stack[role].model));

/** "Scout", "Scout and Review", "Plan, Build and Review". */
export function listed(names: string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : (names[0] ?? "");
}

/** What the test found, as lines: one for the roles that answered, and one for each problem with the roles it
 *  stops. Empty while nothing has ended. */
export function testLines(test: StackTest, stack: Stack): { ok: boolean; text: string }[] {
  const outcomes = ROLES.map((role) => ({ role, outcome: outcomeFor(test, role, stack[role]) }));
  const problems = new Map<string, Role[]>();
  for (const { role, outcome } of outcomes) {
    if (outcome?.status === "failed") problems.set(outcome.problem, [...(problems.get(outcome.problem) ?? []), role]);
  }
  const answered = outcomes.filter((o) => o.outcome?.status === "answered").map((o) => ROLE_NAMES[o.role].label);
  const lines = [...problems].map(([problem, roles]) => ({
    ok: false,
    text: `${listed(roles.map((role) => ROLE_NAMES[role].label))}: ${problem}`,
  }));
  if (answered.length === ROLES.length) return [{ ok: true, text: "Every model answered." }];
  if (answered.length) lines.push({ ok: true, text: `${listed(answered)} answered.` });
  return lines;
}

/** Tests one stack at a time and keeps the last test, wherever the person goes in the app. */
export function useStackTest(bridge: Bridge) {
  const [test, setTest] = useState<StackTest | null>(null);
  const current = useRef<number | "starting" | null>(null);
  // Events that arrived before the start call returned the test's run number.
  const early = useRef(new Map<number, { events: TestEvent[]; exit?: RunExit }>());

  useEffect(() => {
    const waitingOn = (run: number) => {
      if (current.current === run) return true;
      if (current.current === "starting" && !early.current.has(run)) early.current.set(run, { events: [] });
      return false;
    };
    const subscriptions = [
      bridge.onTestEvent((run, event) => {
        if (waitingOn(run)) {
          setTest((t) => t && { ...t, events: [...t.events, event] });
          // The last event: the stack can be tested again without waiting for the runtime to close.
          if (event.type === "tested") current.current = null;
        } else early.current.get(run)?.events.push(event);
      }),
      bridge.onExit((exit) => {
        if (waitingOn(exit.run)) {
          current.current = null;
          setTest((t) => t && { ...t, exit });
        } else {
          const held = early.current.get(exit.run);
          if (held) held.exit = exit;
        }
      }),
    ];
    return () => subscriptions.forEach((s) => s.then((unlisten) => unlisten()));
  }, [bridge]);

  const start = useCallback(
    async (stack: Stack, repo?: string | null) => {
      if (current.current !== null) return;
      setTest({ stack, events: [] });
      current.current = "starting";
      early.current.clear();
      try {
        const run = await bridge.startTest({ stack, cap: TEST_CAP, repo: repo ?? null });
        const held = early.current.get(run);
        early.current.clear();
        current.current = held?.exit ? null : run;
        if (held) setTest((t) => t && { ...t, events: [...t.events, ...held.events], exit: held.exit });
      } catch (error) {
        current.current = null;
        setTest((t) => t && { ...t, error: String(error) });
      }
    },
    [bridge],
  );

  return { test, start };
}

export type StackTesting = ReturnType<typeof useStackTest>;
