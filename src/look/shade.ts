/** The grounds each theme can stand on. The colours are in tokens.css; the first of each is the theme's own. */
export const SHADES = {
  dark: { darkroom: "Darkroom", ink: "Ink", slate: "Slate", umber: "Umber" },
  light: { paper: "Paper", white: "White", mist: "Mist", straw: "Straw" },
} as const;

export type DarkShade = keyof typeof SHADES.dark;
export type LightShade = keyof typeof SHADES.light;
