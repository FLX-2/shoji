import { useLayoutEffect } from "react";
import type { Prefs } from "../settings/prefs";
import { accentParts, runningRgb } from "./accent";

/** What Look sets, as a person sees it before touching anything. Putting Shoji's own look back writes these. */
export const OWN_LOOK = {
  theme: "dark",
  shadeDark: "darkroom",
  shadeLight: "paper",
  accent: "ink",
  running: "safelight",
  uiFont: "",
  codeFont: "",
  codeSize: 12.5,
  density: "comfortable",
  textSize: 1,
  column: "standard",
  corners: "light",
  motion: "system",
  contrast: "standard",
} satisfies Partial<Prefs>;

export type Look = Pick<Prefs, keyof typeof OWN_LOOK>;

export const lookOf = (prefs: Prefs) =>
  Object.fromEntries(Object.keys(OWN_LOOK).map((key) => [key, prefs[key as keyof Look]])) as unknown as Look;

export const isOwnLook = (prefs: Prefs) =>
  Object.entries(OWN_LOOK).every(([key, value]) => prefs[key as keyof Look] === value);

/** "system" is the computer's own typeface. */
export const SYSTEM_FONT = "system";

const FALLBACK = {
  "--sans": "ui-sans-serif, system-ui, sans-serif",
  "--mono": "ui-monospace, Menlo, Consolas, monospace",
};

/** A typeface as CSS: Shoji's own when nothing is picked, the computer's, or one by name, Shoji's own behind it. */
function family(token: "--sans" | "--mono", name: string): Record<string, string> {
  if (!name) return {};
  if (name === SYSTEM_FONT) return { [token]: FALLBACK[token] };
  const own = token === "--sans" ? '"Geist Sans"' : '"Geist Mono"';
  return { [token]: `"${name.replace(/["\\]/g, "")}", ${own}, ${FALLBACK[token]}` };
}

/** The look as the variables the app reads, beside those tokens.css sets from the root's data attributes. */
export function lookVars(prefs: Look, theme: "dark" | "light"): Record<string, string> {
  const rgb = runningRgb(prefs.running, theme);
  return {
    "--safe": `rgb(${rgb})`,
    "--safe-rgb": rgb,
    ...accentParts(prefs.accent, theme),
    ...family("--sans", prefs.uiFont),
    ...family("--mono", prefs.codeFont),
    ...(prefs.codeSize !== OWN_LOOK.codeSize && { "--code": `${prefs.codeSize}px` }),
  };
}

/** Draws the look on the page's root, so menus and dialogs, which stand outside the app's own element, wear it too. */
export function useLook(prefs: Prefs, theme: "dark" | "light") {
  const look = lookOf(prefs);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const { shadeDark, shadeLight, corners, contrast, column } = look;
    const attributes = { shade: theme === "dark" ? shadeDark : shadeLight, corners, contrast, column };
    const vars = lookVars(look, theme);
    Object.assign(root.dataset, attributes);
    for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
    return () => {
      for (const name of Object.keys(vars)) root.style.removeProperty(name);
    };
  }, [theme, ...Object.values(look)]);
}
