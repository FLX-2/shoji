import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { draftFor, keepDraft } from "./drafts";
import { commandAt, matchCommands, matchFiles, matchThreads, mentionAt, type SlashCommand } from "./mention";

interface ComposerProps {
  label: string;
  placeholder: string;
  /** Why sending isn't possible yet, if it isn't. */
  blocked?: boolean;
  /** Returns, or resolves to, false to keep the text, when sending was held back. */
  onSend: (text: string) => void | boolean | Promise<void | boolean>;
  /** Controls beside the send button, such as the project. */
  children?: ReactNode;
  hero?: boolean;
  autoFocus?: boolean;
  /** Closes the composer without sending. Escape calls it. */
  onCancel?: () => void;
  /** Takes images pasted into the box. Without it, a paste is only text. */
  onPasteImages?: (images: File[]) => void;
  /** Shown between the text and the controls, such as attached files. */
  above?: ReactNode;
  /** The project's files. Typing @ offers them, and a picked one goes into the text as @path. */
  files?: string[];
  /** The commands a task can start with. Typing / first offers them, and a picked one starts the text. */
  commands?: SlashCommand[];
  /** Earlier threads, which typing @ offers after the files. A picked one goes into the text as @“its title”. */
  threads?: { id: number; title: string }[];
  /** Set while a run works: Stop sits beside Send. Without `onSteer` or `onQueue`, what's written waits until
   *  the run ends. */
  onStop?: () => void;
  /** While a run works: hands what's written to the step that's working. */
  onSteer?: (text: string) => void;
  /** While a run works: keeps what's written to send once the run ends. */
  onQueue?: (text: string) => void;
  /** While a run works, Enter queues and Alt+Enter steers, instead of the other way round. */
  queueFirst?: boolean;
  /** Seats a message can be handed to, which typing @ at the start of the box offers before the files. */
  seats?: { name: string; detail: string }[];
  /** Told what's in the box as it changes, so what's around it can follow, as the route does. */
  onText?: (text: string) => void;
  /** What an empty box sends, when what was picked needs no words, as running the tests does. */
  wordless?: string;
  /** The run was asked to stop and hasn't yet. */
  stopping?: boolean;
  /** Text to start with, such as a task brought back to edit. */
  initial?: string;
  /** Where the composer is, such as "task" or a thread, to keep what's written there and not sent. */
  draft?: string;
  /** What Send says it does, when not just sending. */
  sendLabel?: string;
  /** A task to offer in the empty box, which Tab places. */
  suggestion?: string;
  /** In a short window, rests as one line until it is written in, so what's above it keeps the room. */
  rests?: boolean;
}

/** One line of the list under the text: a file after @, or a command after a leading /. */
interface Offer {
  key: string;
  name: string;
  /** Shown beside the name, dimmer: the file's folder, or what the command does. */
  detail: string;
  /** What picking it puts in place of what was typed. */
  insert: string;
}

/** Where the person writes a task or the changes they want. Enter sends; Shift+Enter adds a line; Escape cancels, where that's offered. */
export function Composer({
  label,
  placeholder,
  blocked,
  onSend,
  children,
  hero,
  autoFocus,
  onCancel,
  onPasteImages,
  above,
  files,
  commands,
  threads,
  onStop,
  stopping,
  initial = "",
  draft,
  sendLabel = "Send",
  suggestion,
  rests,
  onSteer,
  onQueue,
  queueFirst,
  seats,
  onText,
  wordless,
}: ComposerProps) {
  const [text, setText] = useState(() => initial || (draft ? draftFor(draft) : ""));
  const form = useRef<HTMLFormElement>(null);
  // Opened by the focus, and kept open by anything written. The styles only draw it resting in a short window.
  const [opened, setOpened] = useState(false);
  const openedAt = useRef(-Infinity);
  const resting = !!rests && !opened && text === "";
  useEffect(() => {
    if (!rests || !opened) return;
    // It closes when a press or the focus lands outside it, not when the text loses the focus: on macOS a button
    // pressed inside it takes no focus, and closing under the pointer would move that button away.
    // A menu opened from one of its controls is drawn outside it, but belongs to it: going there keeps it open, or the
    // menu's first pick would land while it opens again and be dropped.
    const outside = (e: Event) => {
      const target = e.target as Element | null;
      if (form.current?.contains(target) || target?.closest?.('[role="menu"]')) return;
      setOpened(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [rests, opened]);
  useEffect(() => {
    if (draft) keepDraft(draft, text);
  }, [draft, text]);
  useEffect(() => onText?.(text), [onText, text]);
  // Words put back to be changed are added to at their end.
  useEffect(() => {
    if (initial && autoFocus) box.current?.setSelectionRange(initial.length, initial.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // While a run works, what's written can go to the step that's working, or wait for the run's end.
  const whileRunning = !!onStop && !!(onSteer || onQueue);
  const ready = (text.trim() !== "" || (!!wordless && !onStop)) && !blocked && (!onStop || whileRunning);
  // Send and Stop take each other's place as a run starts and ends. A second press meant for the one that was there
  // mustn't press the other: it would stop the run just sent, or send what's written.
  const swapped = useRef(-Infinity);
  const hadStop = useRef(!!onStop);
  if (hadStop.current !== !!onStop) {
    hadStop.current = !!onStop;
    swapped.current = performance.now();
  }
  const box = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const [caret, setCaret] = useState(0);
  const [active, setActive] = useState(0);
  // Escape closes the list for the @ or / it was open on; typing another opens it again.
  const [dismissed, setDismissed] = useState<number | null>(null);
  const command = commands?.length ? commandAt(text, caret) : null;
  const mention = !command && (files?.length || threads?.length || seats?.length) ? mentionAt(text, caret) : null;
  const typed = command ? { start: 0, query: command.query } : mention;
  const matches: Offer[] =
    !typed || typed.start === dismissed
      ? []
      : command
        ? matchCommands(commands!, command.query).map((c) => ({
            key: c.name,
            name: c.hint ? `/${c.name} ${c.hint}` : `/${c.name}`,
            detail: c.description,
            insert: `/${c.name} `,
          }))
        : [
            // A seat is named first in the message, so it's offered only there.
            ...(mention!.start === 0 ? (seats ?? []) : [])
              .filter((seat) => seat.name.startsWith(mention!.query.toLowerCase()))
              .map((seat) => ({ key: `seat-${seat.name}`, name: `@${seat.name}`, detail: seat.detail, insert: `@${seat.name} ` })),
            ...matchFiles(files ?? [], mention!.query).map((file) => {
              const cut = file.lastIndexOf("/") + 1;
              return {
                key: file,
                name: file.slice(cut),
                detail: cut > 0 ? file.slice(0, cut - 1) : "",
                insert: `@${file} `,
              };
            }),
            ...matchThreads(threads ?? [], mention!.query).map((t) => ({
              key: `thread-${t.id}`,
              name: t.title,
              detail: "Thread",
              insert: `@“${t.title}” `,
            })),
          ];
  const open = matches.length > 0;
  const picked = Math.min(active, matches.length - 1);
  const moveTo = useRef<number | null>(null);

  useEffect(() => setActive(0), [typed?.query]);
  useEffect(() => {
    if (moveTo.current === null || !box.current) return;
    box.current.setSelectionRange(moveTo.current, moveTo.current);
    setCaret(moveTo.current);
    moveTo.current = null;
  }, [text]);

  const choose = (offer: Offer) => {
    if (!typed) return;
    moveTo.current = typed.start + offer.insert.length;
    setText(text.slice(0, typed.start) + offer.insert + text.slice(caret));
  };
  const send = async (other = false) => {
    if (!ready) return;
    const sent = text.trim() || (wordless ?? "");
    if (whileRunning) {
      // Enter does one, Alt+Enter the other; with only one of them, both keys do it.
      const steer = onSteer && (!onQueue || other === !!queueFirst);
      (steer ? onSteer : onQueue)!(sent);
      if (draft) keepDraft(draft, "");
      setText("");
      setDismissed(null);
      return;
    }
    if ((await onSend(sent)) !== false) {
      // Cleared here too, since sending can take the composer off screen before its text empties.
      if (draft) {
        keepDraft(draft, "");
        keepDraft(`last:${draft}`, sent);
      }
      setText("");
      setDismissed(null);
    }
  };

  return (
    <form
      ref={form}
      className={hero ? "composer hero" : resting ? "composer resting" : "composer"}
      onFocus={(e) => {
        // Put there by the app rather than the person, it stays one line until it's written in or pressed.
        if (!rests || opened || form.current?.dataset.quiet !== undefined) return;
        // Only the text opens it under the pointer. A choice that takes the focus as it's pressed, as buttons do on
        // Windows and Linux, was already in view, so that press is the person's own pick.
        if ((e.target as Element) === box.current) openedAt.current = performance.now();
        setOpened(true);
      }}
      // Opening moves the choices under the pointer, where the text was. The second press of a double click
      // mustn't pick one of them.
      onClickCapture={(e) => {
        const early = (at: number) => performance.now() - at < 500;
        const onSend = !!(e.target as Element).closest?.(".send");
        if (e.detail > 0 && e.target !== box.current && (early(openedAt.current) || (onSend && early(swapped.current)))) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <textarea
        ref={box}
        aria-label={label}
        placeholder={suggestion ? `${suggestion}  (Tab to use it)` : placeholder}
        value={text}
        autoFocus={autoFocus}
        rows={hero ? 3 : 2}
        aria-autocomplete={files || commands ? "list" : undefined}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${picked}` : undefined}
        onChange={(e) => {
          setText(e.target.value);
          setCaret(e.target.selectionStart);
        }}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
        onPointerDown={() => {
          if (!rests || opened) return;
          openedAt.current = performance.now();
          setOpened(true);
        }}
        onPaste={(e) => {
          const images = [...e.clipboardData.files].filter((file) => file.type.startsWith("image/"));
          if (!onPasteImages || !images.length) return;
          e.preventDefault();
          onPasteImages(images);
        }}
        onKeyDown={(e) => {
          if (open && !e.nativeEvent.isComposing) {
            const move = { ArrowDown: 1, ArrowUp: -1 }[e.key];
            if (move) {
              e.preventDefault();
              setActive((picked + move + matches.length) % matches.length);
              return;
            }
            if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
              e.preventDefault();
              choose(matches[picked]);
              return;
            }
            if (e.key === "Escape") {
              e.preventDefault();
              setDismissed(typed!.start);
              return;
            }
          }
          if (e.key === "Tab" && !e.shiftKey && text === "" && suggestion) {
            e.preventDefault();
            setText(suggestion);
          } else if (e.key === "ArrowUp" && text === "" && draft && draftFor(`last:${draft}`)) {
            // An empty box brings back what was last sent from it.
            e.preventDefault();
            setText(draftFor(`last:${draft}`));
          } else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send(e.altKey);
          } else if (e.key === "Escape" && onCancel && !e.nativeEvent.isComposing) {
            e.preventDefault();
            onCancel();
          }
        }}
      />
      {open && (
        <ul
          className={command ? "mentions commands" : "mentions"}
          id={listId}
          role="listbox"
          aria-label={command ? "Commands" : "Project files"}
        >
          {matches.map((offer, i) => (
            <li
              key={offer.key}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === picked}
              // Picking mustn't take the focus from the text.
              onMouseDown={(e) => {
                e.preventDefault();
                choose(offer);
              }}
              onMouseMove={() => i !== picked && setActive(i)}
            >
              <b>{offer.name}</b>
              {offer.detail && <span>{offer.detail}</span>}
            </li>
          ))}
        </ul>
      )}
      {above}
      <div className="row">
        {children}
        {onStop ? (
          // Keys of their own: were Stop's button reused for Send, the press that stopped the run would also send.
          <div key="stop" className="sends">
            <button
              type="button"
              className="send stop"
              aria-label="Stop"
              title="Stop this run"
              onClick={onStop}
              disabled={stopping}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <rect x="7" y="7" width="10" height="10" rx="1.5" />
              </svg>
            </button>
            {whileRunning && text.trim() !== "" && (
              <button type="submit" className="send" aria-label={sendLabel} title={sendLabel} disabled={!ready}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 19V5M5 12l7-7 7 7" />
                </svg>
              </button>
            )}
          </div>
        ) : (
          <div key="send" className="sends">
            <button type="submit" className="send" aria-label={sendLabel} title={sendLabel} disabled={!ready}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 19V5M5 12l7-7 7 7" />
              </svg>
            </button>
          </div>
        )}
      </div>
    </form>
  );
}
