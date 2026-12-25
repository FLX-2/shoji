import type { CSSProperties } from "react";
import { stop } from "../shell/focus";
import { TEXT_SIZES, type Prefs } from "../settings/prefs";
import { ACCENTS, type AccentId } from "./accent";
import { MOTION_NAMES, type MotionId } from "./motion";
import { THEME_NAMES, type ThemeId } from "./theme";

interface RowProps {
  prefs: Prefs;
  onChange: (change: Partial<Prefs>) => void;
}

/** A small drawing of Shoji's layout in one theme's own colours: the title bar with its tabs, the sidebar, and
 *  Home's line over the box and its drawer. */
function Mini({ theme }: { theme: "dark" | "light" }) {
  return (
    <span className="mini" data-theme={theme}>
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
      </span>
      <span className="mm">
        <i className="hello" />
        <i className="box" />
        <i className="drawer" />
      </span>
    </span>
  );
}

export function ThemeRow({ prefs, onChange }: RowProps) {
  return (
    <div className="srow stack">
      <div>
        <b>Theme</b>
        <span className="d">Dark is the darkroom. Light is paper, like the screens Shoji is named for.</span>
      </div>
      <div className="themes" role="radiogroup" aria-label="Theme">
        {(Object.keys(THEME_NAMES) as ThemeId[]).map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={prefs.theme === id}
            tabIndex={stop(prefs.theme === id)}
            onClick={() => onChange({ theme: id })}
          >
            <span className="pic" aria-hidden="true">
              {id === "system" ? (
                <>
                  <Mini theme="dark" />
                  <Mini theme="light" />
                </>
              ) : (
                <Mini theme={id} />
              )}
            </span>
            {THEME_NAMES[id]}
          </button>
        ))}
      </div>
    </div>
  );
}

export function MotionRow({ prefs, onChange }: RowProps) {
  return (
    <div className="srow">
      <div>
        <b>Interface motion</b>
        <span className="d">
          Full lets things rise and hand over as they change. Reduced keeps short fades. Off holds everything still.
        </span>
      </div>
      <div className="seg" role="radiogroup" aria-label="Interface motion">
        {(Object.keys(MOTION_NAMES) as MotionId[]).map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={prefs.motion === id}
            tabIndex={stop(prefs.motion === id)}
            onClick={() => onChange({ motion: id })}
          >
            {MOTION_NAMES[id]}
          </button>
        ))}
      </div>
    </div>
  );
}

export function AccentRow({ prefs, onChange }: RowProps) {
  return (
    <div className="srow">
      <div>
        <b>Accent</b>
        <span className="d">Used for one thing only: something is running or spending.</span>
      </div>
      <div className="swatches" role="radiogroup" aria-label="Accent">
        {(Object.keys(ACCENTS) as AccentId[]).map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            className="swc"
            aria-checked={prefs.accent === id}
            tabIndex={stop(prefs.accent === id)}
            onClick={() => onChange({ accent: id })}
          >
            <i
              style={{ background: id === "mono" ? "var(--z10)" : `rgb(${ACCENTS[id].rgb.join(",")})` }}
              aria-hidden="true"
            />
            {ACCENTS[id].name}
          </button>
        ))}
      </div>
    </div>
  );
}

export function DensityRow({ prefs, onChange }: RowProps) {
  return (
    <div className="srow">
      <div>
        <b>Density</b>
        <span className="d">Compact fits more on screen, with smaller text and tighter rows.</span>
      </div>
      <div className="seg" role="radiogroup" aria-label="Density">
        {(["comfortable", "compact"] as const).map((density) => (
          <button
            key={density}
            type="button"
            role="radio"
            aria-checked={prefs.density === density}
            tabIndex={stop(prefs.density === density)}
            onClick={() => onChange({ density })}
          >
            {density === "comfortable" ? "Comfortable" : "Compact"}
          </button>
        ))}
      </div>
    </div>
  );
}

export function TextSizeRow({ prefs, onChange }: RowProps) {
  return (
    <div className="srow">
      <div>
        <b>Text size</b>
        <span className="d">Draws all of Shoji larger or smaller. Ctrl or ⌘ with + and − does the same, and 0 sets it back.</span>
      </div>
      <div className="seg" role="radiogroup" aria-label="Text size">
        {TEXT_SIZES.map((size) => (
          <button
            key={size}
            type="button"
            role="radio"
            aria-checked={prefs.textSize === size}
            tabIndex={stop(prefs.textSize === size || (!TEXT_SIZES.includes(prefs.textSize) && size === 1))}
            onClick={() => onChange({ textSize: size })}
          >
            {Math.round(size * 100)}%
          </button>
        ))}
      </div>
    </div>
  );
}

/** An on or off setting. */
export function SwitchRow({
  label,
  description,
  on,
  onToggle,
}: {
  label: string;
  description: string;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="srow">
      <div>
        <b>{label}</b>
        <span className="d">{description}</span>
      </div>
      <button type="button" className="sw" role="switch" aria-checked={on} aria-label={label} onClick={onToggle} />
    </div>
  );
}

/** The accents that turn over on paper. Safelight takes the red tokens.css gives the Light theme, which a small dot
 *  needs to be seen there, and Mono the darkest ink, z10. */
const ON_PAPER: Partial<Record<AccentId, readonly number[]>> = { safelight: [210, 63, 31], mono: [18, 17, 15] };

/** The accent as the CSS the app reads. */
export function lookStyle(prefs: Prefs, theme: "dark" | "light" = "dark") {
  const rgb = ((theme === "light" && ON_PAPER[prefs.accent]) || ACCENTS[prefs.accent].rgb).join(",");
  return {
    "--safe": `rgb(${rgb})`,
    "--safe-rgb": rgb,
  } as CSSProperties;
}
