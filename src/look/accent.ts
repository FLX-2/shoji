/** The running light marks one thing: something is running or spending. Safelight is the Zone red. */
export const RUNNING = {
  safelight: { name: "Safelight", rgb: [255, 91, 58] },
  sodium: { name: "Sodium", rgb: [255, 176, 46] },
  mono: { name: "Mono", rgb: [248, 246, 242] },
} as const;

export type RunningId = keyof typeof RUNNING;

/** The running lights that turn over on paper. Safelight takes the red tokens.css gives the Light theme, which a
 *  small dot needs to be seen there, and Mono the darkest ink, z10. */
const ON_PAPER: Partial<Record<RunningId, readonly number[]>> = { safelight: [210, 63, 31], mono: [18, 17, 15] };

export const runningRgb = (id: RunningId, theme: Theme) =>
  ((theme === "light" && ON_PAPER[id]) || RUNNING[id].rgb).join(",");

type Theme = "dark" | "light";

/** The accent fills the button that moves the work on, and marks the pick and the keyboard's place. Ink is Zone's
 *  own, white in the dark and black on paper. The rest are screen painters' pigments, each mixed once for the dark
 *  and once for paper, all at one lightness so none shouts over another. None is close to the running light or to
 *  passed and failed. */
export const ACCENTS = {
  ink: { name: "Ink", dark: "#ededeb", light: "#23211e" },
  indigo: { name: "Indigo", dark: "#94a7ed", light: "#475595" },
  sky: { name: "Sky", dark: "#66b4e5", light: "#00628e" },
  lagoon: { name: "Lagoon", dark: "#48beca", light: "#006a77" },
  wisteria: { name: "Wisteria", dark: "#b59ce3", light: "#644b8d" },
  plum: { name: "Plum", dark: "#da90ba", light: "#834068" },
  gold: { name: "Gold leaf", dark: "#c9a658", light: "#765500" },
} as const;

export type AccentId = keyof typeof ACCENTS;

/** One of the accents, or a colour of the person's own as #rrggbb. */
export type Accent = AccentId | `#${string}`;

type Rgb = readonly [number, number, number];

const HEX = /^#[0-9a-f]{6}$/i;
export const isHex = (text: string): text is `#${string}` => HEX.test(text);

const rgbOf = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb;
const hexOf = (rgb: Rgb) => `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
const mix = (from: Rgb, to: Rgb, by: number) => from.map((c, i) => c + (to[i]! - c) * by) as unknown as Rgb;

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [10, 10, 10];

function luminance(rgb: Rgb) {
  const [r, g, b] = rgb.map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** How far apart two colours read, from 1 to 21, as WCAG counts it. */
export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(rgbOf(a)), luminance(rgbOf(b))].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/** The colour, moved towards the theme's ink until it stands out from the surface by this much. */
function clear(rgb: Rgb, theme: Theme, least: number): Rgb {
  // The lifted surface of the theme colour closest to the ink, where anything is hardest to see.
  const surface = theme === "dark" ? "#2d2d2c" : "#e7ecfc";
  const ink = theme === "dark" ? WHITE : BLACK;
  for (let by = 0; by < 1; by += 0.05) {
    const now = mix(rgb, ink, by);
    if (contrast(hexOf(now), surface) >= least) return now;
  }
  return ink;
}

/** The accent's parts in a theme: the fill, the fill under the pointer, the words on it, and the same colour as a
 *  line or a mark on the page. A colour of the person's own is moved only as far as it takes to be seen. Ink has
 *  none: the tokens say it already. */
export function accentParts(accent: Accent, theme: Theme): Record<string, string> {
  if (accent === "ink" || (!isHex(accent) && !(accent in ACCENTS))) return {};
  const chosen = rgbOf(isHex(accent) ? accent : ACCENTS[accent as AccentId][theme]);
  const fill = clear(chosen, theme, 2);
  const onDark = contrast(hexOf(fill), hexOf(BLACK)) >= contrast(hexOf(fill), "#ffffff");
  return {
    "--accent": hexOf(fill),
    "--accent-over": hexOf(mix(fill, onDark ? WHITE : BLACK, 0.14)),
    "--on-accent": onDark ? hexOf(BLACK) : "#ffffff",
    "--accent-line": hexOf(clear(chosen, theme, 4.5)),
  };
}
