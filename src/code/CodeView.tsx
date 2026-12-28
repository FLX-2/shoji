import { Fragment, useEffect, useRef, useState, type CSSProperties } from "react";
import { commentOn, isOn, type LineComment } from "./comments";
import type { DiffLine, FileDiff, Hunk } from "./diff";
import { highlight, languageOf } from "./syntax";
import type { Changes } from "./useChanges";
import { Confirm } from "../shell/Confirm";
import { stop } from "../shell/focus";
import { Menu, under } from "../shell/Menu";
import { nothingIn, UNCOMMITTED, type DiffScope, type Scopes } from "./scope";

/** What the person is part way through writing in Code, held by the thread so it's there when they come back to it:
 *  files edited by hand and not saved, each with the text it started from, and a comment not added yet. */
export interface CodeDrafts {
  edits: Map<string, { text: string; from: string }>;
  comment: { path: string; line: string; text: string } | null;
}

export const noDrafts = (): CodeDrafts => ({ edits: new Map(), comment: null });

/** How far in a line's own code starts, in characters, a tab being two. Past 16 a narrow panel has no room to keep it. */
const indentOf = (text: string) => Math.min(16, (/^[ \t]*/.exec(text)?.[0] ?? "").replaceAll("\t", "  ").length);

/** A line of a diff by name, since the diff is read afresh each time. */
const lineKey = (line: DiffLine) => `${line.kind}:${line.old ?? ""}:${line.new ?? ""}:${line.text}`;

interface CodeViewProps {
  changes: Changes | null;
  error: string | null;
  /** True while a run is editing the project, when files can't be accepted or reverted. */
  running: boolean;
  /** The path the person picked; the first file when it's null or gone. */
  chosen: string | null;
  onChoose: (path: string) => void;
  onAccept: (path: string) => void;
  onRevert: (path: string) => void;
  /** Comments on lines of the diff, waiting to go to Build. */
  comments: LineComment[];
  /** Set when the thread can take changes; without it, lines can't be commented on. */
  onComments?: (comments: LineComment[]) => void;
  /** Sends the comments to Build as one request for changes. */
  onSendComments: () => void;
  /** Reads a changed file's text for editing. */
  onRead: (path: string) => Promise<string>;
  /** Set when the work can still be edited by hand; saves the person's edit to a file. */
  onSave?: (path: string, text: string) => Promise<void>;
  /** Which of the thread's changes are shown. Only uncommitted ones can be kept, reverted or edited. */
  scope?: DiffScope;
  /** The thread's other views, with the choice between them; left out when it has none. */
  scopes?: Scopes;
  onScope?: (scope: DiffScope) => void;
  /** What to say of uncommitted work when there is none, where the thread knows why, such as a plan not built yet. */
  nothing?: { title: string; line: string };
  /** What's being written here, kept by the thread while Code is away. */
  drafts?: CodeDrafts;
  /** One began, changed or ended. */
  onDrafts?: () => void;
  /** Whether a file is open to edit or comments wait to go to Build, so what sends them on is the next move. */
  onWriting?: (writing: boolean) => void;
  /** Something is written in the thread's box, whose Send has the one filled button. */
  quiet?: boolean;
  /** Long lines go on under themselves, so a file is read without scrolling sideways. */
  wrap?: boolean;
}

/** The thread's Code: every changed file, its diff, and accept or revert for each. */
export function CodeView({
  changes,
  error,
  running,
  chosen,
  onChoose,
  onAccept,
  onRevert,
  comments,
  onComments,
  onSendComments,
  onRead,
  onSave,
  scope = UNCOMMITTED,
  scopes,
  onScope,
  nothing: why,
  drafts: given,
  onDrafts,
  onWriting,
  quiet,
  wrap = true,
}: CodeViewProps) {
  const [own] = useState(noDrafts);
  const drafts = given ?? own;
  const [, drawAgain] = useState(0);
  const editable = scope.kind === "uncommitted";
  const bar = scopes && onScope && <ScopeBar scope={scope} scopes={scopes} onScope={onScope} />;
  // chosen and onChoose come from the parent so the choice outlives this view.
  const files = changes?.files ?? [];
  const file = files.find((f) => f.path === chosen) ?? files[0];
  const list = useRef<HTMLElement>(null);
  const [editing, setEditing] = useState(false);
  // The person keeps files one after another: the next one still to read opens with its own Keep in focus.
  const [keeping, setKeeping] = useState<string | null>(null);
  const keep = (path: string) => {
    onAccept(path);
    const at = files.findIndex((f) => f.path === path);
    const next = [...files.slice(at + 1), ...files.slice(0, at)].find((f) => !changes?.accepted.has(f.path));
    if (!next) return;
    setKeeping(next.path);
    onChoose(next.path);
  };
  const writing = editing || comments.length > 0;
  useEffect(() => {
    onWriting?.(writing);
    return () => onWriting?.(false);
  }, [onWriting, writing]);

  /** Up and down arrows select and focus the previous or next file, stopping at the ends. */
  const move = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    if (e.altKey || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    const at = file ? files.indexOf(file) : 0;
    const next = Math.min(Math.max(at + (e.key === "ArrowDown" ? 1 : -1), 0), files.length - 1);
    if (next === at) return;
    onChoose(files[next].path);
    list.current?.querySelectorAll<HTMLButtonElement>("button.fl")[next]?.focus();
  };

  if (changes && files.length === 0) {
    const nothing = (editable && why) || nothingIn(scope);
    return (
      <div className={bar ? "codeview scoped" : "codeview"}>
        {bar}
        <div className="empty">
          <h2>{nothing.title}</h2>
          <p>{error ?? nothing.line}</p>
        </div>
      </div>
    );
  }

  return (
    <div className={bar ? "codeview scoped" : "codeview"} data-wrap={wrap || undefined}>
      {bar}
      <nav className="files-list" aria-label="Changed files" ref={list} onKeyDown={move}>
        {files.map((f) => {
          const accepted = editable && changes?.accepted.has(f.path);
          return (
            <button
              key={f.path}
              type="button"
              className="fl"
              aria-current={f === file ? "true" : undefined}
              onClick={() => onChoose(f.path)}
            >
              <span className="fn">
                <b>{baseName(f.path)}</b>
                <span>{dirName(f.path)}</span>
              </span>
              <span className="fm">
                {editable && drafts.edits.has(f.path) ? (
                  <span className="w">Not saved</span>
                ) : accepted ? (
                  <span className="w">Kept</span>
                ) : f.binary ? (
                  <span className="w">Binary</span>
                ) : (
                  <>
                    {/* A side with nothing to say is left out, so no red mark stands beside a new file. */}
                    {f.additions > 0 && <span className="good">+{f.additions}</span>}
                    {f.additions > 0 && f.deletions > 0 && " "}
                    {f.deletions > 0 && <span className="bad">−{f.deletions}</span>}
                  </>
                )}
              </span>
              <Bar file={f} />
            </button>
          );
        })}
      </nav>
      {file && (
        <FilePane
          key={file.path}
          file={file}
          accepted={editable && !!changes?.accepted.has(file.path)}
          running={running}
          error={error}
          {...(editable && { onAccept: () => keep(file.path), onRevert: () => onRevert(file.path) })}
          comments={comments}
          onComments={onComments}
          keeping={keeping === file.path}
          onRead={() => onRead(file.path)}
          onEditing={setEditing}
          quiet={quiet}
          drafts={drafts}
          onDraft={() => {
            drawAgain((n) => n + 1);
            onDrafts?.();
          }}
          {...(editable && onSave && { onSave: (text: string) => onSave(file.path, text) })}
        />
      )}
      {comments.length > 0 && (
        <div className="cbar solid">
          <span>{comments.length === 1 ? "1 comment" : `${comments.length} comments`} for Build</span>
          {onComments && (
            <button type="button" className="btn sm ghost" onClick={() => onComments([])}>
              Clear
            </button>
          )}
          <button type="button" className={quiet || editing ? "btn sm" : "btn sm solid"} disabled={!onComments} onClick={onSendComments}>
            Send to Build
          </button>
        </div>
      )}
    </div>
  );
}

function FilePane(props: {
  file: FileDiff;
  accepted: boolean;
  running: boolean;
  error: string | null;
  /** Left out where the view isn't the uncommitted work, which is the only work that can be kept or reverted. */
  onAccept?: () => void;
  onRevert?: () => void;
  /** Reached by keeping the file before it, so its Keep has the focus. */
  keeping: boolean;
  comments: LineComment[];
  onComments?: (comments: LineComment[]) => void;
  onRead: () => Promise<string>;
  onSave?: (text: string) => Promise<void>;
  drafts: CodeDrafts;
  /** An edit began or ended, for the list to say so. */
  onDraft: () => void;
  onEditing: (editing: boolean) => void;
  quiet?: boolean;
}) {
  const { file, accepted, running, comments, onComments, onSave, drafts, onDraft, onEditing, quiet } = props;
  const [confirming, setConfirming] = useState(false);
  const [dropping, setDropping] = useState(false);
  const busy = running ? "Wait for the run to finish" : undefined;
  // The file's text while the person edits it by hand, and why it couldn't be opened or saved.
  const [editing, setText] = useState<string | null>((onSave && drafts.edits.get(file.path)?.text) ?? null);
  const setEditing = (text: string | null, from = drafts.edits.get(file.path)?.from ?? "") => {
    setText(text);
    if (text === null || text === from) drafts.edits.delete(file.path);
    else drafts.edits.set(file.path, { text, from });
    onDraft();
  };
  const isEditing = editing !== null;
  useEffect(() => {
    onEditing(isEditing);
    return () => onEditing(false);
  }, [onEditing, isEditing]);
  // The text the edit began from, to tell when the file has changed under it since.
  const from = useRef(drafts.edits.get(file.path)?.from ?? "");
  const [editError, setEditError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const canEdit = !!onSave && !file.binary && file.status !== "deleted";

  const edit = () => {
    setEditError(null);
    props.onRead().then(
      (text) => {
        from.current = text;
        setEditing(text, text);
      },
      (e) => setEditError(String(e)),
    );
  };
  const save = () => {
    if (editing === null || !onSave) return;
    setSaving(true);
    setEditError(null);
    props
      .onRead()
      .then((now) => {
        // An edit can wait here while a run works on the same file. Saving over that takes a second press.
        if (now === from.current) return onSave(editing);
        from.current = now;
        throw new Error("This file has changed since you started editing it. Save again to replace it with yours.");
      })
      .then(
        () => setEditing(null),
        (e) => setEditError(String(e).replace(/^Error: /, "")),
      )
      .finally(() => setSaving(false));
  };

  return (
    <section className="diffpane" aria-label={file.path}>
      <header className="dh">
        <span className="path">{file.path}</span>
        {STATUS[file.status] && <span className="what">{STATUS[file.status]}</span>}
        {/* Each set of buttons is its own, so the focus never passes from Save to the Revert that takes its place. */}
        <span className="acts">
          {editing !== null && dropping ? (
            <Fragment key="dropping">
              <span className="ask">Drop what you changed here?</span>
              <button type="button" className="btn sm" autoFocus onClick={() => setDropping(false)}>
                Keep editing
              </button>
              <button
                type="button"
                className="btn sm"
                onClick={() => {
                  setDropping(false);
                  setEditing(null);
                }}
              >
                Drop it
              </button>
            </Fragment>
          ) : editing !== null ? (
            <Fragment key="editing">
              <button type="button" className="btn sm ghost" onClick={() => (editing === from.current ? setEditing(null) : setDropping(true))}>
                Cancel
              </button>
              <button type="button" className={quiet ? "btn sm" : "btn sm solid"} disabled={saving || running} title={busy} onClick={save}>
                Save
              </button>
            </Fragment>
          ) : confirming ? (
            <Fragment key="confirming">
              <Confirm
                ask={file.status === "added" ? "Delete this new file?" : "Discard this file's changes?"}
                yes={file.status === "added" ? "Delete" : "Discard"}
                onYes={() => {
                  setConfirming(false);
                  props.onRevert?.();
                }}
                onNo={() => setConfirming(false)}
              />
            </Fragment>
          ) : (
            <Fragment key="actions">
              {canEdit && (
                <button type="button" className="btn sm ghost" disabled={running} title={busy} onClick={edit}>
                  Edit
                </button>
              )}
              {props.onRevert && (
                <button
                  type="button"
                  className="btn sm ghost"
                  disabled={running}
                  title={busy}
                  onClick={() => setConfirming(true)}
                >
                  Revert
                </button>
              )}
              {/* Keeping one file stages it. Accept is said once, by Accept and commit in the box. */}
              {!props.onAccept ? null : accepted ? (
                <span className="done">Kept</span>
              ) : (
                <button
                  type="button"
                  className="btn sm"
                  disabled={running}
                  title={busy ?? "Marks this file as read and goes to the next. Nothing is committed yet."}
                  autoFocus={props.keeping}
                  // The second half of a double press lands on the next file's Keep, unread.
                  onClick={(e) => e.detail < 2 && props.onAccept?.()}
                >
                  Keep
                </button>
              )}
            </Fragment>
          )}
        </span>
      </header>
      {(editError ?? props.error) && <p className="derr">{editError ?? props.error}</p>}
      {editing !== null ? (
        <textarea
          className="editor"
          aria-label={`Edit ${file.path}`}
          spellCheck={false}
          autoFocus
          value={editing}
          onChange={(e) => setEditing(e.target.value, from.current)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
              e.preventDefault();
              save();
            } else if (e.key === "Escape") {
              // Esc leaves an edit that has nothing in it, and never throws one away.
              e.preventDefault();
              if (editing === from.current) setEditing(null);
              else setEditError("Not saved yet. Save it, or Cancel to drop it.");
            }
          }}
        />
      ) : (
        <div className="diff">
          {file.binary ? (
            <p className="note">This is a binary file, so there's no text to compare.</p>
          ) : (
            file.hunks.map((hunk, i) => (
              <HunkView
                key={i}
                hunk={hunk}
                gap={i > 0}
                notes={{ path: file.path, comments, drafts, ...(onComments && { onComments }) }}
                language={languageOf(file.path)}
              />
            ))
          )}
        </div>
      )}
    </section>
  );
}

interface Notes {
  path: string;
  comments: LineComment[];
  /** Without it, the lines show their comments but take no new ones. */
  onComments?: (comments: LineComment[]) => void;
  /** Where a comment being written waits while Code is away. */
  drafts?: CodeDrafts;
}

/** One stretch of change. `gap` marks the unchanged lines skipped since the last one. With `notes`,
 *  a line's number opens a comment on it, and its comments show beneath it. */
export function HunkView({
  hunk,
  gap,
  notes,
  language = null,
}: {
  hunk: Hunk;
  gap: boolean;
  notes?: Notes;
  /** The language to colour the code as, from languageOf. */
  language?: string | null;
}) {
  const kept = notes?.drafts?.comment?.path === notes?.path ? notes?.drafts?.comment : undefined;
  const [drafting, setDrafting] = useState<string | null>(
    () => hunk.lines.map(lineKey).find((key) => key === kept?.line) ?? null,
  );
  const draft = (key: string | null, text = "") => {
    setDrafting(key);
    if (notes?.drafts) notes.drafts.comment = key && text ? { path: notes.path, line: key, text } : null;
  };
  return (
    <div className="hunk">
      {gap && <div className="hk" aria-label="Unchanged lines" />}
      {hunk.lines.map((line, i) => {
        const number = line.kind === "del" ? line.old : line.new;
        const here = notes?.comments.filter((c) => isOn(c, notes.path, line)) ?? [];
        return (
          <div key={i}>
            <div className={`l ${line.kind}`}>
              <span className="ln">{line.old ?? ""}</span>
              {notes?.onComments ? (
                <button
                  type="button"
                  className="ln"
                  aria-label={`Comment on ${line.kind === "del" ? "removed " : ""}line ${number}`}
                  onClick={() => setDrafting(lineKey(line))}
                >
                  {line.new ?? ""}
                </button>
              ) : (
                <span className="ln">{line.new ?? ""}</span>
              )}
              <span className="tx" style={{ "--in": indentOf(line.text) } as CSSProperties}>
                {line.text
                  ? highlight(line.text, language).map((piece, n) =>
                      piece.kind === "plain" ? (
                        piece.text
                      ) : (
                        <span key={n} className={`sy-${piece.kind}`}>
                          {piece.text}
                        </span>
                      ),
                    )
                  : " "}
              </span>
            </div>
            {here.map((c, n) => (
              <div key={n} className="lc">
                <p>{c.text}</p>
                {notes?.onComments && (
                  <button
                    type="button"
                    className="btn sm ghost"
                    onClick={() => notes.onComments!(notes.comments.filter((x) => x !== c))}
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
            {drafting === lineKey(line) && notes?.onComments && (
              <Draft
                label={`Comment on line ${number}`}
                start={kept?.line === lineKey(line) ? kept.text : ""}
                onText={(text) => draft(lineKey(line), text)}
                // Esc closes it with its words kept for the next press on the line, and Cancel drops them.
                onClose={() => setDrafting(null)}
                onCancel={() => draft(null)}
                onAdd={(text) => {
                  notes.onComments!([...notes.comments, commentOn(notes.path, line, text)]);
                  draft(null);
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

/** A comment being written under a line. Enter adds it; Shift+Enter adds a line; Escape drops it. */
function Draft({
  label,
  start,
  onText,
  onAdd,
  onClose,
  onCancel,
}: {
  label: string;
  /** What was written before the person went elsewhere. */
  start: string;
  onText: (text: string) => void;
  onAdd: (text: string) => void;
  onClose: () => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(start);
  const add = () => text.trim() && onAdd(text);
  return (
    <div className="lc draft">
      <textarea
        aria-label={label}
        placeholder="What should change here?"
        autoFocus
        rows={2}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          onText(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            add();
          } else if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          }
        }}
      />
      <span className="acts">
        <button type="button" className="btn sm ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn sm" disabled={!text.trim()} onClick={add}>
          Add comment
        </button>
      </span>
    </div>
  );
}

/** How much of the file's change is added and how much removed. */
function Bar({ file }: { file: FileDiff }) {
  const total = file.additions + file.deletions;
  if (!total) return null;
  return (
    <span className="bar" aria-hidden="true">
      <i style={{ width: `${(file.additions / total) * 100}%` }} />
      <u style={{ width: `${(file.deletions / total) * 100}%` }} />
    </span>
  );
}

/** What to say of a file beside its path. That it changed goes without saying. */
const STATUS = { added: "New file", deleted: "Deleted", modified: null };

function baseName(path: string) {
  return path.split("/").pop();
}

function dirName(path: string) {
  return path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
}

/** Which of the thread's changes Code shows: what isn't committed, the last turn, the whole branch, or one of its
 *  commits, picked from a menu. */
function ScopeBar({
  scope,
  scopes,
  onScope,
}: {
  scope: DiffScope;
  scopes: Scopes;
  onScope: (scope: DiffScope) => void;
}) {
  const [menuAt, setMenuAt] = useState<ReturnType<typeof under> | null>(null);
  const commit = scope.kind === "commit" ? scopes.commits.find((c) => c.sha === scope.sha) : undefined;
  const pick = (kind: "uncommitted" | "turn" | "branch", label: string) => (
    <button type="button" role="radio" aria-checked={scope.kind === kind} tabIndex={stop(scope.kind === kind)} onClick={() => onScope({ kind })}>
      {label}
    </button>
  );
  return (
    <div className="cvbar">
      <div className="seg" role="radiogroup" aria-label="Show">
        {pick("uncommitted", "Uncommitted")}
        {scopes.turn && pick("turn", "Last turn")}
        {scopes.commits.length > 0 && pick("branch", "Branch")}
        {scopes.commits.length > 0 && (
          <button
            type="button"
            role="radio"
            aria-checked={!!commit}
            tabIndex={stop(!!commit)}
            aria-haspopup="menu"
            aria-expanded={!!menuAt}
            aria-label={commit ? `Commit ${commit.short}` : "A commit"}
            onClick={(e) => setMenuAt(menuAt ? null : under(e.currentTarget))}
          >
            {commit ? <span className="sha">{commit.short}</span> : "Commit"}
            <svg className="dn" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M3 4.5l3 3 3-3" />
            </svg>
          </button>
        )}
      </div>
      {commit && (
        <span className="cvsub" title={commit.subject}>
          {commit.subject}
        </span>
      )}
      {menuAt && (
        <Menu
          at={menuAt}
          label="Commits on this branch"
          items={scopes.commits.map((c) => ({
            label: c.subject,
            hint: c.short,
            run: () => onScope({ kind: "commit", sha: c.sha }),
          }))}
          onClose={() => setMenuAt(null)}
        />
      )}
    </div>
  );
}
