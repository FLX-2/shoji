/** The theme colours: the ground everything stands on, each in a dark and a light version (tokens.css). The page shows
 *  the first few, so the ones furthest apart lead. */
export const GROUNDS = {
  shoji: "Shoji",
  slate: "Slate",
  pine: "Pine",
  umber: "Umber",
  ink: "Ink",
  graphite: "Graphite",
  steel: "Steel",
  midnight: "Midnight",
  tide: "Tide",
  moss: "Moss",
  ochre: "Ochre",
  rosewood: "Rosewood",
  fig: "Fig",
  iris: "Iris",
} as const;

export type Ground = keyof typeof GROUNDS;

const isGround = (id: unknown): id is Ground => typeof id === "string" && Object.hasOwn(GROUNDS, id);

/** The shades each theme had before one colour covered both, by the colour nearest to them. */
const SHADES: Record<string, Ground> = {
  slate: "slate",
  umber: "umber",
  ink: "ink",
  mist: "slate",
  white: "ink",
  straw: "ochre",
};

/** The theme colour in saved prefs. A shade picked before there were theme colours carries over: the one of the theme in
 *  use, else the other's. */
export function groundFrom(saved: { ground?: unknown; theme?: unknown; shadeDark?: unknown; shadeLight?: unknown }): Ground {
  if (isGround(saved.ground)) return saved.ground;
  const [first, second] =
    saved.theme === "light" ? [saved.shadeLight, saved.shadeDark] : [saved.shadeDark, saved.shadeLight];
  return SHADES[String(first)] ?? SHADES[String(second)] ?? "shoji";
}
