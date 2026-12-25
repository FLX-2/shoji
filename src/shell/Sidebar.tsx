import type { ReactNode } from "react";
import { SECTIONS, type SectionId } from "./sections";

interface SidebarProps {
  current: SectionId;
  onSelect: (id: SectionId) => void;
  onNew: () => void;
  /** The shortcut for a new thread, as this platform writes it. */
  newKey: string;
  /** The person's threads, grouped by what needs them. */
  children?: ReactNode;
  /** Today's spend against the daily limit, at the foot. */
  foot?: ReactNode;
}

/** The places Shoji's sidebar opens, in order. Home is the first tab in the title bar; Settings sits at the foot. */
const PLACES: SectionId[] = ["receipts", "stack", "agents"];

/** What each place holds, said on hover, since a name alone can't. */
const HOLDS: Partial<Record<SectionId, string>> = {
  receipts: "What each thread cost, and which models it used",
  stack: "Which model takes each step",
  agents: "Every thread that's running or needs you, side by side",
};

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
);

/** One sidebar: a new thread, the places, then every thread by what needs the person, and the day's spend. */
export function Sidebar({ current, onSelect, onNew, newKey, children, foot }: SidebarProps) {
  return (
    <aside className="side solid">
      <nav className="places" aria-label="App sections">
        <button type="button" onClick={onNew}>
          <Icon d="M12 5v14M5 12h14" />
          New thread
          <kbd aria-hidden="true">{newKey}</kbd>
        </button>
        {PLACES.map((id) => (
          <button
            key={id}
            type="button"
            title={HOLDS[id]}
            aria-current={id === current ? "page" : undefined}
            onClick={() => onSelect(id)}
          >
            <Icon d={SECTIONS[id].icon} />
            {SECTIONS[id].label}
          </button>
        ))}
      </nav>
      {children}
      <div className="foot">
        <button
          type="button"
          className="gear"
          aria-current={current === "settings" ? "page" : undefined}
          onClick={() => onSelect("settings")}
        >
          <Icon d={SECTIONS.settings.icon} />
          Settings
        </button>
        {foot}
      </div>
    </aside>
  );
}
