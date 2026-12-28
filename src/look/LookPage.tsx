import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { stop } from "../shell/focus";
import { TEXT_SIZES, type Prefs } from "../settings/prefs";
import { ACCENTS, accentParts, isHex, RUNNING, runningRgb, type Accent, type AccentId, type RunningId } from "./accent";
import { GROUNDS, type Ground } from "./ground";
import { isOwnLook, lookOf, lookVars, OWN_LOOK, SYSTEM_FONT, type Look } from "./look";
import { MOTION_NAMES, type MotionId } from "./motion";
import { THEME_NAMES, type ThemeId } from "./theme";

interface RowProps {
  prefs: Prefs;
  onChange: (change: Partial<Prefs>) => void;
}

/** A small drawing of Shoji's layout in a theme's own colours: the title bar with its tabs, the sidebar with its
 *  running light, and Home's line over the box, with Send in the accent. */
function Mini({ theme, ground, look }: { theme: "dark" | "light"; ground: Ground; look: Look }) {
  return (
    <span className="mini" data-theme={theme} data-ground={ground} style={lookVars(look, theme)}>
      <span className="mt">
        <i className="ml" />
        <i className="tab on" />
        <i className="tab" />
      </span>
      <span className="ms">
        <i className="on" />
        <i />
        <i />
        <i className="short" />
        <i className="light" />
      </span>
      <span className="mm">
        <i className="hello" />
        <i className="box" />
        <i className="drawer" />
        <i className="go" />
      </span>
    </span>
  );
}

function Row({ name, note, stack = false, children }: { name: string; note?: string; stack?: boolean; children: ReactNode }) {
  return (
    <div className={stack ? "srow stack" : "srow"}>
      <div>
        <b>{name}</b>
        {note && <span className="d">{note}</span>}
      </div>
      {children}
    </div>
  );
}

/** One pick of a few, in a tray. */
function Tray<T extends string | number>({
  name,
  options,
  value,
  onPick,
}: {
  name: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onPick: (value: T) => void;
}) {
  // A value none of them holds, such as a text size set with the keys, leaves the first to be reached with Tab.
  const known = options.some(([id]) => id === value);
  return (
    <div className="seg" role="radiogroup" aria-label={name}>
      {options.map(([id, label], i) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={value === id}
          tabIndex={stop(value === id || (!known && i === 0))}
          onClick={() => onPick(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

const picks = <T extends string>(names: Record<T, string>) => Object.entries(names) as [T, string][];

const MODE_ICONS: Record<ThemeId, ReactNode> = {
  light: (
    <>
      <circle cx="8" cy="8" r="2.7" />
      <path d="M8 1.7v1.5M8 12.8v1.5M1.7 8h1.5M12.8 8h1.5M3.55 3.55l1.05 1.05M11.4 11.4l1.05 1.05M3.55 12.45l1.05-1.05M11.4 4.6l1.05-1.05" />
    </>
  ),
  dark: <path d="M13.2 9.6A5.6 5.6 0 0 1 6.4 2.8a5.6 5.6 0 1 0 6.8 6.8Z" />,
  system: (
    <>
      <rect x="2" y="2.8" width="12" height="8.4" rx="1.2" />
      <path d="M5.6 13.6h4.8M8 11.2v2.4" />
    </>
  ),
};

/** Light, dark or the computer's own, as a sun, a moon and a screen. */
function ModeTray({ prefs, onChange }: RowProps) {
  return (
    <div className="seg modes" role="radiogroup" aria-label="Light or dark">
      {picks<ThemeId>(THEME_NAMES).map(([id, name]) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={prefs.theme === id}
          aria-label={name}
          title={name}
          tabIndex={stop(prefs.theme === id)}
          onClick={() => onChange({ theme: id })}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            {MODE_ICONS[id]}
          </svg>
        </button>
      ))}
    </div>
  );
}

const ALL = Object.keys(GROUNDS) as Ground[];

/** How many pictures a row holds: five, or three with large text in a small window. */
function useAcross(row: RefObject<HTMLElement | null>) {
  const [across, setAcross] = useState(5);
  useLayoutEffect(() => {
    const el = row.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    // Without a layout to measure, as in tests, it holds five.
    const fit = () => el.offsetWidth && setAcross(el.offsetWidth < 480 ? 3 : 5);
    fit();
    const sizes = new ResizeObserver(fit);
    sizes.observe(el);
    return () => sizes.disconnect();
  }, [row]);
  return across;
}

/** The theme: light or dark, and the colour under everything, drawn in whichever of the two is on. */
function ThemeRow({ prefs, theme, onChange }: RowProps & { theme: "dark" | "light" }) {
  const look = lookOf(prefs);
  const row = useRef<HTMLDivElement>(null);
  const across = useAcross(row);
  const places = across - 1;
  const [open, setOpen] = useState(false);
  // The colours in the order they stand. While the rest are away the pick always shows: one from the rest takes the
  // last place of the row, and stays there after another in the row is picked. While they're out nothing moves.
  const [order, setOrder] = useState(ALL);
  if (!open && order.indexOf(prefs.ground) >= places) {
    const others = order.filter((id) => id !== prefs.ground);
    setOrder([...others.slice(0, places - 1), prefs.ground, ...others.slice(places - 1)]);
  }
  return (
    <div className="srow stack">
      <div className="themeh">
        <div>
          <b>Theme</b>
          <span className="d">The colour under everything. Each has a dark and a light version.</span>
        </div>
        <ModeTray prefs={prefs} onChange={onChange} />
      </div>
      <div className="themes" ref={row} style={{ "--across": across } as CSSProperties}>
        <div role="radiogroup" aria-label="Theme colour">
          {(open ? order : order.slice(0, places)).map((id, i) => (
            <button
              key={id}
              type="button"
              role="radio"
              className={i < places ? undefined : "rest"}
              style={i < places ? undefined : ({ "--row": Math.floor((i - places) / across) } as CSSProperties)}
              aria-checked={prefs.ground === id}
              tabIndex={stop(prefs.ground === id)}
              onClick={() => onChange({ ground: id })}
            >
              <span className="pic" aria-hidden="true">
                <Mini theme={theme} ground={id} look={look} />
              </span>
              {GROUNDS[id]}
            </button>
          ))}
        </div>
        <button type="button" className="more" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="pic" aria-hidden="true">
            <svg viewBox="0 0 16 16">
              <path d={open ? "M3.5 8h9" : "M8 3.5v9M3.5 8h9"} />
            </svg>
          </span>
          {open ? "Fewer" : "More"}
        </button>
      </div>
    </div>
  );
}

function AccentRow({ prefs, theme, onChange }: RowProps & { theme: "dark" | "light" }) {
  const own = isHex(prefs.accent) ? prefs.accent : null;
  // The colour the person mixed stays on offer while they look at the others.
  const [mixed, setMixed] = useState<string | null>(own);
  const start = accentParts("plum", theme)["--accent"]!;
  const chip = (accent: Accent) => ({ background: accentParts(accent, theme)["--accent"] ?? ACCENTS.ink[theme] });
  return (
    <Row
      name="Accent"
      note="The button that moves the work on, your pick in a list and the ring round what the keyboard is on."
      stack
    >
      <div className="accents" role="radiogroup" aria-label="Accent">
        {(Object.keys(ACCENTS) as AccentId[]).map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={prefs.accent === id}
            tabIndex={stop(prefs.accent === id)}
            onClick={() => onChange({ accent: id })}
          >
            <i style={chip(id)} aria-hidden="true" />
            {ACCENTS[id].name}
          </button>
        ))}
        {/* The system's own colour picker, behind a chip like the others. */}
        <label data-on={own ? "" : undefined}>
          <i className={mixed ? undefined : "none"} style={mixed ? chip(mixed as Accent) : undefined}>
            {!mixed && (
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M8 3.5v9M3.5 8h9" />
              </svg>
            )}
            <input
              type="color"
              aria-label="Your own accent"
              value={mixed ?? start}
              onClick={() => mixed && !own && onChange({ accent: mixed as Accent })}
              onChange={(e) => {
                setMixed(e.target.value);
                if (isHex(e.target.value)) onChange({ accent: e.target.value });
              }}
            />
          </i>
          Your own
        </label>
      </div>
    </Row>
  );
}

function RunningRow({ prefs, theme, onChange }: RowProps & { theme: "dark" | "light" }) {
  return (
    <Row name="Running light" note="Kept for one thing: something is running or spending.">
      <div className="swatches" role="radiogroup" aria-label="Running light">
        {(Object.keys(RUNNING) as RunningId[]).map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            className="swc"
            aria-checked={prefs.running === id}
            tabIndex={stop(prefs.running === id)}
            onClick={() => onChange({ running: id })}
          >
            <i style={{ background: `rgb(${runningRgb(id, theme)})` }} aria-hidden="true" />
            {RUNNING[id].name}
          </button>
        ))}
      </div>
    </Row>
  );
}

/** Whether this computer can draw a typeface: text in it comes out another width than in both of the fallbacks. */
export function hasFont(name: string): boolean {
  const pen = document.createElement("canvas").getContext?.("2d");
  if (!pen) return true;
  const width = (family: string) => {
    pen.font = `48px ${family}`;
    return pen.measureText("mmmwwwiiill0O@#").width;
  };
  const quoted = `"${name.replace(/["\\]/g, "")}"`;
  return ["monospace", "serif"].some((other) => width(`${quoted}, ${other}`) !== width(other));
}

/** A typeface: Shoji's own, the computer's, or any installed one by its name. */
function FontRow({
  name,
  note,
  own,
  hint,
  value,
  onPick,
}: {
  name: string;
  note: string;
  own: string;
  /** A typeface people might have, shown in the empty field. */
  hint: string;
  value: string;
  onPick: (font: string) => void;
}) {
  const named = value !== "" && value !== SYSTEM_FONT;
  const [writing, setWriting] = useState(named);
  const [text, setText] = useState(named ? value : "");
  // Put back from outside, as by Shoji's own look, the field goes with it.
  useEffect(() => {
    if (!named) setWriting(false);
  }, [named, value]);
  const missing = writing && text.trim() !== "" && !hasFont(text.trim());
  const save = () => {
    const font = text.trim();
    if (font && hasFont(font)) onPick(font);
  };
  return (
    <Row name={name} note={note}>
      <div className="fontpick">
        <Tray
          name={name}
          options={[["", own], [SYSTEM_FONT, "System"], ["other", "Another"]] as const}
          value={writing ? "other" : value}
          onPick={(id) => {
            setWriting(id === "other");
            if (id !== "other") onPick(id);
            else save();
          }}
        />
        {writing && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <input
              autoFocus={!named}
              aria-label={`${name}, by name`}
              placeholder={hint}
              spellCheck={false}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onBlur={save}
            />
            <span className="d" role="status">
              {missing ? "Not installed on this computer" : text.trim() && text.trim() !== value ? "Enter to use it" : ""}
            </span>
          </form>
        )}
      </div>
    </Row>
  );
}

const CODE_SIZES = [
  [11.5, "Small"],
  [12.5, "Standard"],
  [14, "Large"],
  [16, "Larger"],
] as const;

function Part({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="sgroup" aria-labelledby={id}>
      <h2 id={id} className="k">
        {title}
      </h2>
      <div className="card">{children}</div>
    </section>
  );
}

/** Settings' Look page: everything about how Shoji looks. The app around it wears each choice as it's made. */
export function LookPage({ prefs, theme, onChange }: RowProps & { theme: "dark" | "light" }) {
  const row = { prefs, onChange };
  // What was there before Shoji's own look was put back, to undo it until something else is changed.
  const [before, setBefore] = useState<Look | null>(null);
  const own = isOwnLook(prefs);
  return (
    <>
      <Part id="s-colour" title="Colour">
        <ThemeRow theme={theme} {...row} />
        <AccentRow theme={theme} {...row} />
        <RunningRow theme={theme} {...row} />
        <Row name="Contrast" note="High brightens the quiet words and the lines between things.">
          <Tray
            name="Contrast"
            options={[["standard", "Standard"], ["high", "High"]] as const}
            value={prefs.contrast}
            onPick={(contrast) => onChange({ contrast })}
          />
        </Row>
      </Part>
      <Part id="s-type" title="Type">
        <FontRow
          name="Interface font"
          note="Any typeface installed on this computer works, by its name."
          own="Geist"
          hint="Inter"
          value={prefs.uiFont}
          onPick={(uiFont) => onChange({ uiFont })}
        />
        <FontRow
          name="Code font"
          note="For code, the terminal, file names and commands."
          own="Geist Mono"
          hint="JetBrains Mono"
          value={prefs.codeFont}
          onPick={(codeFont) => onChange({ codeFont })}
        />
        <Row name="Code size" note="Code and the terminal, on their own. Text size draws everything larger.">
          <Tray
            name="Code size"
            options={CODE_SIZES}
            value={prefs.codeSize}
            onPick={(codeSize) => onChange({ codeSize })}
          />
        </Row>
        <Row
          name="Text size"
          note="Draws all of Shoji larger or smaller. Ctrl or ⌘ with + and − does the same, and 0 sets it back."
        >
          <Tray
            name="Text size"
            options={TEXT_SIZES.map((size) => [size, `${Math.round(size * 100)}%`] as const)}
            value={prefs.textSize}
            onPick={(textSize) => onChange({ textSize })}
          />
        </Row>
      </Part>
      <Part id="s-space" title="Space and shape">
        <Row name="Density" note="Compact fits more on screen, with smaller text and tighter rows.">
          <Tray
            name="Density"
            options={[["comfortable", "Comfortable"], ["compact", "Compact"]] as const}
            value={prefs.density}
            onPick={(density) => onChange({ density })}
          />
        </Row>
        <Row name="Thread width" note="How wide a conversation runs when the window has the room.">
          <Tray
            name="Thread width"
            options={[["narrow", "Narrow"], ["standard", "Standard"], ["wide", "Wide"]] as const}
            value={prefs.column}
            onPick={(column) => onChange({ column })}
          />
        </Row>
        <Row name="Corners">
          <Tray
            name="Corners"
            options={[["square", "Square"], ["light", "Light"], ["round", "Round"]] as const}
            value={prefs.corners}
            onPick={(corners) => onChange({ corners })}
          />
        </Row>
      </Part>
      <Part id="s-motion" title="Motion">
        <Row
          name="Interface motion"
          note="Full lets things rise and hand over as they change. Reduced keeps short fades. Off holds everything still."
        >
          <Tray
            name="Interface motion"
            options={picks<MotionId>(MOTION_NAMES)}
            value={prefs.motion}
            onPick={(motion) => onChange({ motion })}
          />
        </Row>
      </Part>
      {(!own || before) && (
        <p className="ownlook">
          {own && before ? (
            <>
              This is Shoji's own look.
              <button
                type="button"
                className="link"
                onClick={() => {
                  onChange(before);
                  setBefore(null);
                }}
              >
                Go back to mine
              </button>
            </>
          ) : (
            <button
              type="button"
              className="link"
              onClick={() => {
                setBefore(lookOf(prefs));
                onChange(OWN_LOOK);
              }}
            >
              Put Shoji's own look back
            </button>
          )}
        </p>
      )}
    </>
  );
}
