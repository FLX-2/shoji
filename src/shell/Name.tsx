/** For names that start alike, how each one ends, so both ends are read where the middle is cut: "Tidy the… (4)".
 *  `start` is about how many letters show before the cut. A numbered name, "(4)", always keeps its number: the others
 *  may not be in this list. Names that don't share their start aren't listed otherwise. */
export function endings(names: string[], start: number): Map<string, string> {
  const by = new Map<string, Set<string>>();
  for (const name of names) {
    const key = name.slice(0, start).toLowerCase();
    by.set(key, (by.get(key) ?? new Set()).add(name));
  }
  const ends = new Map<string, string>();
  for (const name of names) {
    const number = / \(\d+\)$/.exec(name)?.[0];
    if (number && name.length > start) ends.set(name, number);
  }
  for (const alike of by.values()) {
    if (alike.size < 2) continue;
    for (const name of alike) {
      // The name the others only add to, such as a "(2)", is the one with no such ending.
      if ([...alike].some((other) => other !== name && other.startsWith(name))) continue;
      const last = name.length > start ? name.slice(name.lastIndexOf(" ")) : "";
      if (last && last.length <= 12 && last.length < name.length) ends.set(name, last);
    }
  }
  return ends;
}

/** A name on one line. With an `end`, the cut comes before it. */
export function Name({ text, end }: { text: string; end?: string }) {
  if (!end) return <>{text}</>;
  return (
    <span className="ends">
      <span>{text.slice(0, -end.length)}</span>
      <span>{end}</span>
    </span>
  );
}
