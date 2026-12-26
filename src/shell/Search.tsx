import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useFocusBack } from "./focus";
import { Name, endings } from "./Name";

export interface SearchItem {
  id: string;
  /** The group it's listed under: Threads, Projects, Go to or Settings. */
  group: string;
  label: string;
  /** A second, quieter line, such as a thread's status, and that status's mark. */
  detail?: string;
  mark?: ReactNode;
  /** Other words it goes by, which find it but aren't shown, such as "budget" for the daily limit. */
  terms?: string;
  /** Words that mean this as much as its own name does, such as "review" for Stack, which says who reviews. */
  names?: string;
  /** A word to be typed, or begun, before this shows at all. */
  needs?: string;
  /** The keys that do the same, shown on the right, so the palette teaches them. */
  keys?: string[];
  run: () => void;
}

/** Most items shown from one group before anything is typed, and once something is. */
const MOST = 6;
const MOST_FOUND = 30;

/** Words of a question that say nothing about what it's after. */
const FILLER = new Set("a an the my me i is are do does how what which who where when to of for in on it".split(" "));

/** The words to look for. A question's small words are left out, unless there's nothing else, and "don't" is "dont". */
function words(text: string): string[] {
  const all = text.toLowerCase().replace(/['’]/g, "").split(/\s+/).filter(Boolean);
  const said = all.filter((w) => !FILLER.has(w));
  return said.length ? said : all;
}

/** How well an item answers the words typed: 0 when its name starts with them, then its name or the start of its
 *  second line, one of its other words whole, that line, and last a part of any. Null when a word is nowhere in it. */
function rank(item: SearchItem, typed: string[]): number | null {
  const wanted = item.needs ? typed.filter((w) => w.length < 4 || !item.needs!.startsWith(w)) : typed;
  if (item.needs && wanted.length === typed.length) return null;
  if (item.needs && !wanted.length) return 1;
  const label = item.label.toLowerCase();
  if (wanted.every((w) => label.includes(w))) return label.startsWith(wanted[0] ?? "") ? 0 : 1;
  const names = item.names?.split(" ") ?? [];
  if (names.length && wanted.every((w) => w.length > 2 && names.some((n) => n.startsWith(w)))) return 0;
  const detail = (item.detail ?? "").toLowerCase();
  const shown = `${label} ${detail}`;
  if (wanted.every((w) => shown.includes(w)) && detail.startsWith(wanted[0])) return 1;
  if (wanted.every((w) => ` ${item.terms ?? ""} `.toLowerCase().includes(` ${w} `))) return 1.5;
  if (wanted.every((w) => shown.includes(w))) return 2;
  const all = `${shown} ${item.names ?? ""} ${item.terms ?? ""}`.toLowerCase();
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
  const ends = useMemo(() => endings(hits.map((h) => h.label), 40), [hits]);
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
    <div className="scrim top" onMouseDown={(e) => {
        if (e.target !== e.currentTarget) return;
        // Or the press itself would take the focus Search gives back.
        e.preventDefault();
        onClose();
      }}>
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
                  <b>
                    <Name text={item.label} end={ends.get(item.label)} />
                  </b>
                  {item.detail && (
                    <span>
                      {item.mark}
                      {item.detail}
                    </span>
                  )}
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
          <p className="none">Nothing matches "{query.trim()}". Try a thread, a setting or a place by name.</p>
        )}
      </div>
    </div>
  );
}
