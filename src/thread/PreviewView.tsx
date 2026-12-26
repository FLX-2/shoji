import { type CSSProperties, useEffect, useRef, useState } from "react";
import { stop } from "../shell/focus";
import type { ComparedPage, ComparedShot } from "../../runtime/src/compare";
import { serverRunning, type Server } from "./useServers";
import type { TriedView } from "./fold";
import { isPicked, pickedName, type Picked } from "./pick";

/** The widths the spec asks for: a phone, a tablet and a laptop. */
export const WIDTHS = [360, 768, 1280] as const;
type Width = (typeof WIDTHS)[number];

/** Vite's own port, which most new projects use. */
export const DEFAULT_PREVIEW = "http://localhost:5173";

/** Only this computer's dev server is previewed: the app's content policy allows nothing else. */
export function isLocal(address: string): boolean {
  try {
    const url = new URL(address);
    return (url.protocol === "http:" || url.protocol === "https:") && ["localhost", "127.0.0.1"].includes(url.hostname);
  } catch {
    return false;
  }
}

/** Lines of a server's output shown when it stops or hasn't printed its address yet. */
const SHOWN_LINES = 12;

interface PreviewViewProps {
  /** The address saved for the project. A server Shoji started shows at the address it printed instead. */
  url: string;
  onUrl: (url: string) => void;
  /** Changes whenever a run ends, so the preview shows the latest work. */
  freshness: string;
  /** The dev server Shoji started in this thread's copy, if it did. */
  server?: Server;
  /** The command that starts the project's dev server. */
  command: string;
  onStartServer: (command: string) => void;
  onStopServer: () => void;
  /** The pages the work changed, before it and after it, once a run has compared them. */
  compare?: { pages: ComparedPage[]; problem?: string };
  /** What Review did in the running app, each with its picture. */
  tried?: TriedView[];
  /** Shows the comparison at a page, or one of the things Review tried, when it changes to a new time, as when the
   *  conversation asks for it. */
  compareAsk?: { page: number | "live"; tried?: number; at: number } | null;
  readShot: (path: string) => Promise<string>;
  /** The address that shows the page through Shoji's proxy, which adds the picker. */
  proxy: (url: string) => Promise<string>;
  /** Set while the work can take changes: sends what the person wrote about a picked element to Build. */
  onPick?: (picked: Picked, note: string) => void;
  /** Whether a note about a picked element is written, so sending it is the next move. */
  onWriting?: (writing: boolean) => void;
  /** Something is written in the thread's box, whose Send has the one filled button. */
  quiet?: boolean;
}

/** The project's own dev server, at a phone's, a tablet's and a laptop's width. */
/**
 * What the previewed page may do. It runs as it would in a browser, on its own origin, with its scripts, forms,
 * storage, dialogs and downloads. What's left out is navigating the window it's shown in: a page that breaks
 * out of frames, or a link that targets the top, would otherwise replace Shoji itself.
 */
const SANDBOX = "allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-downloads";

export function PreviewView({
  url: saved,
  onUrl,
  freshness,
  server,
  command,
  onStartServer,
  onStopServer,
  compare,
  tried = [],
  compareAsk,
  readShot,
  proxy,
  onPick,
  onWriting,
  quiet,
}: PreviewViewProps) {
  const serving = serverRunning(server);
  const url = serving && server?.url ? server.url : saved;
  const [typed, setTyped] = useState(url);
  const [typedCommand, setTypedCommand] = useState(command);
  const [width, setWidth] = useState<Width>(1280);
  const [reloads, setReloads] = useState(0);
  const [answering, setAnswering] = useState<boolean | null>(null);
  const [room, setRoom] = useState<{ width: number; height: number } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const local = isLocal(url);
  // Live is the dev server; Before and after is the comparison a run made, and Tried is what Review did in the app,
  // while there is one.
  const [mode, setMode] = useState<"live" | "compare" | "tried">(
    compareAsk?.tried !== undefined ? "tried" : compareAsk && compareAsk.page !== "live" ? "compare" : "live",
  );
  const [page, setPage] = useState(typeof compareAsk?.page === "number" ? compareAsk.page : 0);
  const [at, setAt] = useState(compareAsk?.tried ?? 0);
  const comparing = mode === "compare" && !!compare;
  const trying = mode === "tried" ? tried[Math.min(at, tried.length - 1)] : undefined;
  const place = trying ? tried.indexOf(trying) : 0;
  const live = !comparing && !trying;
  useEffect(() => {
    if (!compareAsk) return;
    if (compareAsk.tried !== undefined) {
      setAt(compareAsk.tried);
      return setMode("tried");
    }
    if (compareAsk.page === "live") return setMode("live");
    setMode("compare");
    setPage(compareAsk.page);
  }, [compareAsk]);

  useEffect(() => setTyped(url), [url]);
  useEffect(() => setTypedCommand(command), [command]);
  const output = server?.lines.slice(-SHOWN_LINES).join("\n");

  // Pick: the page loads through Shoji's proxy, which adds the picker, and a click on it describes that element.
  const frame = useRef<HTMLIFrameElement>(null);
  const [picking, setPicking] = useState(false);
  const [proxied, setProxied] = useState<{ url: string; at: string } | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [note, setNote] = useState("");
  const [pickError, setPickError] = useState<string | null>(null);
  const noting = note.trim() !== "";
  useEffect(() => {
    onWriting?.(noting);
    return () => onWriting?.(false);
  }, [onWriting, noting]);
  const through = proxied?.url === url ? proxied.at : null;
  const canPick = !!onPick && local && live;
  useEffect(() => {
    if (canPick) return;
    setPicking(false);
    setPicked(null);
  }, [canPick]);
  useEffect(() => {
    setPicking(false);
    setPicked(null);
    setPickError(null);
  }, [url]);

  // `hold` keeps the picked element outlined while the person writes about it. `scale` is how far the page is
  // shrunk, so its outline is drawn that much thicker and still shows.
  const tellPage = (on: boolean, hold = false) =>
    frame.current?.contentWindow?.postMessage({ shoji: "pick", on, ...(hold && { hold }), ...(scale < 1 && { scale }) }, "*");
  const togglePick = async () => {
    if (picking) {
      setPicking(false);
      tellPage(false);
      return;
    }
    setPickError(null);
    setPicking(true);
    if (through) {
      tellPage(true);
      return;
    }
    try {
      // The page reloads at the proxy's address; it asks to be told once its picker is ready.
      setProxied({ url, at: await proxy(url) });
    } catch (e) {
      setPicking(false);
      setPickError(String(e));
    }
  };

  useEffect(() => {
    if (!through) return;
    const origin = new URL(through).origin;
    const heard = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || e.origin !== origin) return;
      const kind = (e.data as { shoji?: unknown } | null)?.shoji;
      if (kind === "pick-ready") tellPage(picking);
      else if (kind === "pick-off") setPicking(false);
      else if (isPicked(e.data)) {
        const { shoji: _, ...element } = e.data;
        setPicked(element);
        setNote("");
        // One element at a time: the page works again while the person writes.
        setPicking(false);
        tellPage(false, true);
      }
    };
    window.addEventListener("message", heard);
    return () => window.removeEventListener("message", heard);
  }, [through, picking]);

  // Escape stops picking wherever the keyboard is; inside the page, the picker says so itself.
  useEffect(() => {
    if (!picking) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setPicking(false);
      tellPage(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [picking]);

  const unpick = () => {
    setPicked(null);
    tellPage(false);
  };
  const send = () => {
    if (!picked || !note.trim() || !onPick) return;
    onPick(picked, note);
    unpick();
    setNote("");
  };

  // A server that isn't running refuses the connection; one that is answers, whatever it says.
  useEffect(() => {
    if (!local) return;
    let current = true;
    setAnswering(null);
    fetch(url, { mode: "no-cors", cache: "no-store" }).then(
      () => current && setAnswering(true),
      () => current && setAnswering(false),
    );
    return () => {
      current = false;
    };
  }, [url, local, reloads, freshness]);

  useEffect(() => {
    const el = stage.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) =>
      setRoom({ width: entry.contentRect.width, height: entry.contentRect.height }),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Shrunk to fit, never enlarged, so 1280 px of page still lays out as 1280 px.
  const scale = room ? Math.min(1, room.width / width) : 1;

  const shown = compare?.pages[Math.min(page, compare.pages.length - 1)];
  const shot = shown?.shots.find((s) => s.width === width);

  return (
    <div className="preview">
      <div className="pvbar">
        {(compare || tried.length > 0) && (
          <div className="seg" role="radiogroup" aria-label="Show">
            <button type="button" role="radio" aria-checked={live} tabIndex={stop(live)} onClick={() => setMode("live")}>
              Live
            </button>
            {compare && (
              <button type="button" role="radio" aria-checked={comparing} tabIndex={stop(comparing)} onClick={() => setMode("compare")}>
                Before and after
              </button>
            )}
            {tried.length > 0 && (
              <button type="button" role="radio" aria-checked={!!trying} tabIndex={stop(!!trying)} onClick={() => setMode("tried")}>
                Tried
              </button>
            )}
          </div>
        )}
        {comparing && compare.pages.length > 1 && (
          <div className="seg" role="radiogroup" aria-label="Page">
            {compare.pages.map((p, i) => (
              <button key={p.path} type="button" role="radio" aria-checked={shown === p} tabIndex={stop(shown === p)} onClick={() => setPage(i)}>
                {p.path}
              </button>
            ))}
          </div>
        )}
        {comparing && compare.pages.length === 1 && <span className="pvpath">{compare.pages[0].path}</span>}
        {trying && (
          <div className="pvtried">
            <span className="did" title={trying.did}>
              {trying.did}
            </span>
            {tried.length > 1 && (
              <>
                <span className="n">
                  {place + 1} of {tried.length}
                </span>
                <button type="button" className="btn sm ghost" disabled={place === 0} onClick={() => setAt(place - 1)}>
                  Back
                </button>
                <button type="button" className="btn sm ghost" disabled={place === tried.length - 1} onClick={() => setAt(place + 1)}>
                  Next
                </button>
              </>
            )}
          </div>
        )}
        {live && (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const next = typed.trim();
                if (next === url) setReloads((n) => n + 1);
                else onUrl(next);
              }}
            >
              <input
                className="url"
                aria-label="Dev server address"
                spellCheck={false}
                autoComplete="off"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                onBlur={() => typed.trim() !== url && onUrl(typed.trim())}
              />
            </form>
            <button type="button" className="btn sm ghost" onClick={() => setReloads((n) => n + 1)}>
              Reload
            </button>
            {serving && (
              <button type="button" className="btn sm ghost" onClick={onStopServer}>
                Stop server
              </button>
            )}
          </>
        )}
        {canPick && (
          <button
            type="button"
            className="chip"
            aria-pressed={picking}
            title={picking ? "Stop picking" : "Pick a part of the page to change"}
            onClick={togglePick}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 5l5 13 2-5 5-2z" />
              <path d="M13 13l5 5" />
            </svg>
            Pick
          </button>
        )}
        {!trying && (
          <div className="seg" role="radiogroup" aria-label="Width">
            {WIDTHS.map((w) => (
              <button key={w} type="button" role="radio" aria-checked={width === w} tabIndex={stop(width === w)} onClick={() => setWidth(w)}>
                {w} px
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="pvstage" ref={stage}>
        {trying ? (
          <TriedShot tried={trying} readShot={readShot} />
        ) : comparing && shown ? (
          <div className="bawrap">
            {shot && <BeforeAfter key={shot.width} path={shown.path} shot={shot} room={room} readShot={readShot} />}
            {compare.problem && <p className="banote">{compare.problem}</p>}
          </div>
        ) : !local ? (
          <p className="note">
            Shoji previews this computer's dev server only, at an address on localhost or 127.0.0.1.
          </p>
        ) : serving && !server?.url ? (
          <div className="note">
            <p>Starting {server?.command} in this thread's copy…</p>
            {output && <pre className="pvlog">{output}</pre>}
          </div>
        ) : answering === false && !serving ? (
          <div className="note">
            <h2>{server?.exit ? "The dev server stopped" : "Nothing to preview yet"}</h2>
            <p>
              Nothing answers at {url}. Start the dev server in this
              thread's copy of the project, or change the address to one that's running.
            </p>
            {server?.error && <p role="alert">{server.error}</p>}
            {server?.exit && output && <pre className="pvlog">{output}</pre>}
            <form
              className="pvstart"
              onSubmit={(e) => {
                e.preventDefault();
                if (typedCommand.trim()) onStartServer(typedCommand.trim());
              }}
            >
              <input
                aria-label="Dev server command"
                placeholder="npm run dev"
                spellCheck={false}
                autoComplete="off"
                value={typedCommand}
                onChange={(e) => setTypedCommand(e.target.value)}
              />
              <button type="submit" className="btn sm" disabled={!typedCommand.trim()}>
                Start dev server
              </button>
            </form>
          </div>
        ) : (
          <div className="pvframe" style={{ width: width * scale }}>
            <iframe
              ref={frame}
              key={`${reloads}-${freshness}`}
              title={`Preview at ${width} px`}
              src={through ?? url}
              sandbox={SANDBOX}
              style={{
                width,
                height: room ? room.height / scale : "100%",
                transform: scale < 1 ? `scale(${scale})` : undefined,
              }}
            />
          </div>
        )}
      </div>
      {canPick && (picking || picked || pickError) && (
        <div className="pkbar solid">
          {pickError ? (
            <p role="alert">Couldn't show the page through Shoji's picker: {pickError}</p>
          ) : picked ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
            >
              <span className="pkwhat" title={picked.selector}>
                {pickedName(picked)}
              </span>
              <input
                aria-label="What should change"
                placeholder="What should change?"
                autoFocus
                spellCheck
                value={note}
                onChange={(e) => setNote(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && unpick()}
              />
              <button type="button" className="btn sm ghost" onClick={unpick}>
                Cancel
              </button>
              <button type="submit" className={quiet ? "btn sm" : "btn sm solid"} disabled={!noting}>
                Send to Build
              </button>
            </form>
          ) : (
            <p>Click a part of the page to change it. Esc stops picking.</p>
          )}
        </div>
      )}
    </div>
  );
}

/** The app's window after one thing Review did in it. The last picture stays until the next one is read. */
function TriedShot({ tried, readShot }: { tried: TriedView; readShot: (path: string) => Promise<string> }) {
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    setError(null);
    if (tried.shot)
      readShot(tried.shot).then(
        (read) => current && setSrc(read),
        (e) => current && setError(String(e)),
      );
    return () => {
      current = false;
    };
  }, [tried.shot, readShot]);
  if (error || !tried.shot) return <p className="banote">{error ? `Couldn't show the screenshot: ${error}` : "No screenshot was kept."}</p>;
  return src && <img className="pvshot" src={src} alt={`The app after Review ${tried.did[0].toLowerCase()}${tried.did.slice(1)}`} />;
}

/** How tall a page's screenshot is, as the runtime takes it. */
const SHOT_HEIGHT = 800;

/** One width of a page before and after the work, one over the other, with a handle to drag between them. */
function BeforeAfter({
  path,
  shot,
  room,
  readShot,
}: {
  path: string;
  shot: ComparedShot;
  room: { width: number; height: number } | null;
  readShot: (path: string) => Promise<string>;
}) {
  const [split, setSplit] = useState(50);
  const [src, setSrc] = useState<{ before?: string; after?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setSrc(null);
    setError(null);
    const read = (file?: string) => (file ? readShot(file) : Promise.resolve(undefined));
    Promise.all([read(shot.before), read(shot.after)]).then(
      ([before, after]) => current && setSrc({ before, after }),
      (e) => current && setError(String(e)),
    );
    return () => {
      current = false;
    };
  }, [shot.before, shot.after, readShot]);

  if (error) return <p className="banote">Couldn't show the screenshots: {error}</p>;
  // Shrunk to fit the panel both ways, never enlarged.
  const scale = room ? Math.min(1, room.width / shot.width, (room.height - 18) / SHOT_HEIGHT) : 1;
  const both = !!(src?.before && src.after);
  return (
    <figure
      className="ba"
      style={{ width: shot.width * scale, height: SHOT_HEIGHT * scale, "--split": `${split}%` } as CSSProperties}
    >
      {src?.after && <img className="after" src={src.after} alt={`${path} after the work, at ${shot.width} px`} />}
      {src?.before && <img className="before" src={src.before} alt={`${path} before the work, at ${shot.width} px`} />}
      {both ? (
        <>
          <span className="lbl b">Before</span>
          <span className="lbl a">After</span>
          <span className="handle" aria-hidden="true" />
          <input
            type="range"
            min={0}
            max={100}
            value={split}
            aria-label="Before and after"
            aria-valuetext={`${split}% before`}
            onChange={(e) => setSplit(Number(e.target.value))}
          />
        </>
      ) : (
        src && <span className={src.before ? "lbl b" : "lbl a"}>{src.before ? "Before" : "After"}</span>
      )}
    </figure>
  );
}
