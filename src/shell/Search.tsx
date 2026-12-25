import { useEffect, useMemo, useRef, useState } from "react";
import { useFocusBack } from "./focus";

export interface SearchItem {
  id: string;
  /** The group it's listed under: Threads, Projects, Go to or Settings. */
  group: string;
  label: string;
  /** A second, quieter line, such as a thread's status. */
  detail?: string;
  /** Other words it goes by, which find it but aren't shown, such as "budget" for the daily limit. */
  terms?: string;
  /** The keys that do the same, shown on the right, so the palette teaches them. */
  keys?: string[];
  run: () => void;
}

/** Most items shown from one group before anything is typed, and once something is. */
const MOST = 6;
const MOST_FOUND = 30;

const words = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean);

/** How well an item answers the words typed: 0 when its name starts with them, then its name, its second line, and
 *  last its other words. Null when a word is nowhere in it. */
function rank(item: SearchItem, wanted: string[]): number | null {
  const label = item.label.toLowerCase();
  if (wanted.every((w) => label.includes(w))) return label.startsWith(wanted[0] ?? "") ? 0 : 1;
  const shown = `${label} ${item.detail ?? ""}`.toLowerCase();
  if (wanted.every((w) => shown.includes(w))) return 2;
  const all = `${shown} ${item.terms ?? ""}`.toLowerCase();
  return wanted.every((w) => all.includes(w)) ? 3 : null;
}

/** The items that hold every word typed, best first, by group: the group with the best answer leads. With nothing
 *  typed, each group's first few in their own order. `more` is how many a group left out. */
export function found(items: SearchItem[], query: string): { items: SearchItem[]; more: Map<string, number> } {
  const wanted = words(query);
  const groups = new Map<string, { item: SearchItem; rank: number }[]>();
  for (const item of items) {
    const at = rank(item, wanted);
    if (at !== null) groups.set(item.group, [...(groups.get(item.group) ?? []), { item, rank: at }]);
  }
  const sorted = [...groups].map(([group, all]) => ({ group, all: wanted.length ? all.sort((a, b) => a.rank - b.rank) : all }));
  if (wanted.length) sorted.sort((a, b) => a.all[0].rank - b.all[0].rank);
  const most = wanted.length ? MOST_FOUND : MOST;
  return {
    items: sorted.flatMap(({ all }) => all.slice(0, most).map((x) => x.item)),
    more: new Map(sorted.flatMap(({ group, all }) => (all.length > most ? [[group, all.length - most] as const] : []))),
  };
}

/** The items alone, for a caller that doesn't say what was left out. */
export const matching = (items: SearchItem[], query: string): SearchItem[] => found(items, query).items;

interface SearchProps {
  items: SearchItem[];
  onClose: () => void;
}

/** Find a thread, project, view or setting by name, and go to it. */
export function Search({ items, onClose }: SearchProps) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState(0);
  const { items: hits, more } = useMemo(() => found(items, query), [items, query]);
  useFocusBack();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => input.current?.focus(), []);
  useEffect(() => setPicked(0), [query]);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [picked]);

  const go = (item: SearchItem | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };

  return (
    <div className="scrim top" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="search"
        role="dialog"
        aria-modal="true"
        aria-label="Search"
        // The focus stays in the box while Search is open, so what's typed and Esc always reach it.
        onMouseDown={(e) => e.target !== input.current && e.preventDefault()}
      >
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls="search-list"
          aria-activedescendant={hits[picked] ? `search-${hits[picked].id}` : undefined}
          aria-label="Search threads, projects, views and settings"
          placeholder="Search, or type what to do"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            else if (e.key === "ArrowDown") setPicked((p) => Math.min(p + 1, hits.length - 1));
            else if (e.key === "ArrowUp") setPicked((p) => Math.max(p - 1, 0));
            else if (e.key === "Enter") go(hits[picked]);
            else if (e.key === "Tab") setPicked((p) => (p + (e.shiftKey ? -1 : 1) + hits.length) % (hits.length || 1));
            else return;
            e.preventDefault();
          }}
        />
        {hits.length > 0 ? (
          <ul id="search-list" role="listbox" aria-label="Results" ref={list}>
            {hits.map((item, i) => (
              <li key={item.id} role="presentation">
                {item.group !== hits[i - 1]?.group && (
                  <span className="k" role="presentation">
                    {item.group}
                  </span>
                )}
                <div
                  id={`search-${item.id}`}
                  role="option"
                  aria-selected={i === picked}
                  onMouseMove={() => i !== picked && setPicked(i)}
                  onClick={() => go(item)}
                >
                  <b>{item.label}</b>
                  {item.detail && <span>{item.detail}</span>}
                  {item.keys && (
                    <span className="kbds" aria-hidden="true">
                      {item.keys.map((key) => (
                        <kbd key={key}>{key}</kbd>
                      ))}
                    </span>
                  )}
                </div>
                {hits[i + 1]?.group !== item.group && more.has(item.group) && (
                  <p className="more">
                    {more.get(item.group)} more. {query.trim() ? "Add a word" : "Type"} to find one.
                  </p>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="none">Nothing matches "{query.trim()}".</p>
        )}
      </div>
    </div>
  );
}
