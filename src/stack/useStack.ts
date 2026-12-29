import { useCallback, useEffect, useMemo, useState } from "react";
import { STACKS, type Stack, type StackName } from "../../runtime/src/stack";
import type { Bridge } from "../bridge";
import { parseLock, serializeLock, type StackLock } from "./lock";
import { ownVersions, pickLeft } from "./pick";

/** The person's own stack, read from stack.lock, which only `save` changes. Before anything is saved it's `fallback`, the preset
 *  chosen in Settings before stack.lock existed. */
export function useStack(bridge: Bridge, fallback: StackName) {
  const [lock, setLock] = useState<StackLock>({ versions: [] });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    bridge
      .readStackLock()
      .then((text) => text && setLock(parseLock(text)))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [bridge]);

  const save = useCallback(
    async (stack: Stack) => {
      const next = { versions: [...lock.versions, { at: Date.now(), stack, saved: true as const }] };
      await bridge.writeStackLock(serializeLock(next));
      setLock(next);
      setError(null);
    },
    [bridge, lock],
  );

  const own = useMemo(() => ({ versions: ownVersions(lock) }), [lock]);
  /** The preset an earlier Shoji left in use, until the person picks another stack or saves one. */
  const left = useMemo(() => pickLeft(lock), [lock]);
  const stack = own.versions.at(-1)?.stack ?? STACKS[fallback] ?? STACKS.balanced;
  return { stack, lock: own, left, error, save };
}
