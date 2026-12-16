/** An open thread, as its tab shows it. */
export interface TabItem {
  id: number;
  title: string;
  /** How it stands, in the thread list's words, such as Running or Ready to accept. */
  status: string;
  /** It runs, and waits for the person to answer. */
  waiting: boolean;
}

interface TabsProps {
  /** The threads open as tabs, in the order they were opened. */
  open: TabItem[];
  /** The ledger id of the thread on show, or null when Home or another place is. */
  current: number | null;
  home: boolean;
  onHome: () => void;
  onOpen: (id: number) => void;
  onClose: (id: number) => void;
  onNew: () => void;
}

/** How a tab says where its thread stands: a red dot while it runs, a ring while it waits for the person, a tick
 *  when it's ready or committed, a cross when it failed. Nothing for the rest. */
function Mark({ status, waiting }: { status: string; waiting: boolean }) {
  if (waiting) return <span className="tm ring" role="img" aria-label="Waiting for you" />;
  if (status === "Running") return <span className="tm run" role="img" aria-label="Running" />;
  if (status === "Ready to accept" || status === "Committed")
    return (
      <svg className="tm good" viewBox="0 0 16 16" role="img" aria-label={status}>
        <path d="m3.5 8.5 3 3 6-7" />
      </svg>
    );
  if (status === "Failed")
    return (
      <svg className="tm bad" viewBox="0 0 16 16" role="img" aria-label="Failed">
        <path d="m4.5 4.5 7 7M11.5 4.5l-7 7" />
      </svg>
    );
  return null;
}

/** Home, then each open thread as a tab, in the title bar. Middle-click closes a tab, as in a browser. */
export function Tabs({ open, current, home, onHome, onOpen, onClose, onNew }: TabsProps) {
  return (
    <div className="tabs" role="tablist" aria-label="Open threads">
      <button
        type="button"
        role="tab"
        className="tab home"
        aria-label="Home"
        aria-selected={home}
        onClick={onHome}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />
        </svg>
      </button>
      {open.map(({ id, title, status, waiting }) => {
        const on = id === current;
        return (
          <div key={id} className="tab" data-on={on || undefined}>
            <button
              type="button"
              role="tab"
              aria-selected={on}
              title={title}
              onClick={() => !on && onOpen(id)}
              onAuxClick={(e) => e.button === 1 && onClose(id)}
            >
              <Mark status={status} waiting={waiting} />
              <span className="tt">{title}</span>
            </button>
            <button type="button" className="x" aria-label={`Close "${title}"`} onClick={() => onClose(id)}>
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="m4.5 4.5 7 7M11.5 4.5l-7 7" />
              </svg>
            </button>
          </div>
        );
      })}
      <button type="button" className="add" aria-label="New tab" title="New thread" onClick={onNew}>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 3.5v9M3.5 8h9" />
        </svg>
      </button>
    </div>
  );
}
