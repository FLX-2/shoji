import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import App from "../App";
import { ACCENTS, accentParts, contrast, type AccentId } from "./accent";
import { GROUNDS, groundFrom } from "./ground";
import { fakeBridge } from "../test/fakeBridge";

const prefs = () => JSON.parse(localStorage.getItem("shoji.prefs") ?? "{}");
const app = () => document.querySelector<HTMLElement>(".app")!;

describe("the Zone look", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  async function settings() {
    render(<App bridge={fakeBridge().bridge} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    });
    fireEvent.click(screen.getByRole("button", { name: "Look" }));
  }

  it("has a flat ground, and drops the field, frost and transparency settings saved before it", async () => {
    localStorage.setItem("shoji.prefs", JSON.stringify({ field: "code", frost: 80, opaque: true, look: 2 }));
    await settings();
    expect(document.querySelector("canvas.field")).toBeNull();
    expect(app().hasAttribute("data-opaque")).toBe(false);
    expect(screen.queryByRole("radiogroup", { name: "Background" })).toBeNull();
    expect(screen.queryByRole("slider", { name: /Main area frost/ })).toBeNull();
    expect(screen.queryByRole("switch", { name: "Reduce transparency" })).toBeNull();
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Light or dark" })).getByRole("radio", { name: "Light" }));
    expect(prefs().field).toBeUndefined();
    expect(prefs().frost).toBeUndefined();
    expect(prefs().opaque).toBeUndefined();
  });

  it("shows the first few theme colours as small pictures of the app, in the light or the dark that's on", async () => {
    await settings();
    const colours = () => within(screen.getByRole("radiogroup", { name: "Theme colour" })).getAllByRole("radio");
    const drawn = () => colours().map((c) => ({ ...c.querySelector<HTMLElement>(".mini")!.dataset }));
    expect(colours().map((c) => c.textContent)).toEqual(["Shoji", "Slate", "Pine", "Umber"]);
    expect(drawn()[1]).toEqual({ theme: "dark", ground: "slate" });
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Light or dark" })).getByRole("radio", { name: "Light" }));
    expect(drawn()[1]).toEqual({ theme: "light", ground: "slate" });
  });

  it("opens the rest of the theme colours under the few, and keeps one picked from them in the row", async () => {
    await settings();
    const colours = () =>
      within(screen.getByRole("radiogroup", { name: "Theme colour" })).getAllByRole("radio").map((c) => c.textContent);
    const pick = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(colours()).toHaveLength(Object.keys(GROUNDS).length);
    const before = colours();
    pick("Fig");
    // Nothing moves while they're out.
    expect(colours()).toEqual(before);
    expect(prefs().ground).toBe("fig");
    expect(document.documentElement.dataset.ground).toBe("fig");
    fireEvent.click(screen.getByRole("button", { name: "Fewer" }));
    expect(colours()).toEqual(["Shoji", "Slate", "Pine", "Fig"]);
    pick("Slate");
    expect(colours()).toEqual(["Shoji", "Slate", "Pine", "Fig"]);
    // One colour for both: paper stands on it too.
    fireEvent.click(screen.getAllByRole("radio", { name: "Light" })[0]!);
    expect({ ...document.documentElement.dataset }).toMatchObject({ theme: "light", ground: "slate" });
  });

  it("is dark by default, turns to paper, and follows the system when asked", async () => {
    const listeners: (() => void)[] = [];
    let light = false;
    const was = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      get matches() {
        return query.includes("light") && light;
      },
      addEventListener: (_: string, fn: () => void) => listeners.push(fn),
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
    try {
      await settings();
      const theme = screen.getByRole("radiogroup", { name: "Light or dark" });
      expect(within(theme).getByRole("radio", { name: "Dark" }).getAttribute("aria-checked")).toBe("true");
      expect(document.documentElement.dataset.theme).toBe("dark");

      fireEvent.click(within(theme).getByRole("radio", { name: "Light" }));
      expect(prefs().theme).toBe("light");
      expect(document.documentElement.dataset.theme).toBe("light");

      fireEvent.click(within(theme).getByRole("radio", { name: "Match system" }));
      expect(document.documentElement.dataset.theme).toBe("dark");
      light = true;
      act(() => listeners.forEach((fn) => fn()));
      expect(document.documentElement.dataset.theme).toBe("light");
    } finally {
      window.matchMedia = was;
    }
  });

  it("moves fully, follows the system when it asks for less, and can fade only or hold still", async () => {
    const listeners: (() => void)[] = [];
    let reduce = false;
    const was = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      get matches() {
        return query.includes("reduced-motion") && reduce;
      },
      addEventListener: (_: string, fn: () => void) => listeners.push(fn),
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
    try {
      await settings();
      const motion = screen.getByRole("radiogroup", { name: "Interface motion" });
      expect(within(motion).getByRole("radio", { name: "Match system" }).getAttribute("aria-checked")).toBe("true");
      expect(document.documentElement.dataset.motion).toBe("full");
      reduce = true;
      act(() => listeners.forEach((fn) => fn()));
      expect(document.documentElement.dataset.motion).toBe("reduced");

      fireEvent.click(within(motion).getByRole("radio", { name: "Full" }));
      expect(prefs().motion).toBe("full");
      expect(document.documentElement.dataset.motion).toBe("full");
      fireEvent.click(within(motion).getByRole("radio", { name: "Off" }));
      expect(document.documentElement.dataset.motion).toBe("off");
    } finally {
      window.matchMedia = was;
    }
  });

  it("keeps a motion switch someone turned off before motion had levels", async () => {
    localStorage.setItem("shoji.prefs", JSON.stringify({ motion: false }));
    await settings();
    const motion = screen.getByRole("radiogroup", { name: "Interface motion" });
    expect(within(motion).getByRole("radio", { name: "Off" }).getAttribute("aria-checked")).toBe("true");
    expect(document.documentElement.dataset.motion).toBe("off");
  });

  it("draws the Mono light in dark ink on paper", async () => {
    await settings();
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Running light" })).getByRole("radio", { name: "Mono" }));
    expect(document.documentElement.style.getPropertyValue("--safe-rgb")).toBe("248,246,242");
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Light or dark" })).getByRole("radio", { name: "Light" }));
    expect(document.documentElement.style.getPropertyValue("--safe-rgb")).toBe("18,17,15");
  });

  it("draws Safelight on paper in the Light theme's own red", async () => {
    await settings();
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Light or dark" })).getByRole("radio", { name: "Light" }));
    expect(document.documentElement.style.getPropertyValue("--safe-rgb")).toBe("210,63,31");
  });
});

describe("what the app shows", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  async function settings() {
    render(<App bridge={fakeBridge().bridge} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    });
    fireEvent.click(screen.getByRole("button", { name: "Look" }));
  }

  it("takes the running light everywhere running or spending is shown", async () => {
    await settings();
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Running light" })).getByRole("radio", { name: "Sodium" }));
    expect(prefs().running).toBe("sodium");
    expect(document.documentElement.style.getPropertyValue("--safe-rgb")).toBe("255,176,46");
  });

  it("can be compact, and hide model names", async () => {
    await settings();
    fireEvent.click(
      within(screen.getByRole("radiogroup", { name: "Density" })).getByRole("radio", { name: "Compact" }),
    );
    expect(app().getAttribute("data-density")).toBe("compact");
    fireEvent.click(screen.getByRole("button", { name: "Interface" }));
    fireEvent.click(screen.getByRole("switch", { name: "Model names" }));
    expect(app().getAttribute("data-models")).toBe("hidden");
  });

  const root = () => document.documentElement;
  const group = (name: string) => within(screen.getByRole("radiogroup", { name }));

  it("fills the button that moves the work on with the accent, with words that read on it, in both themes", async () => {
    await settings();
    // Ink is the tokens' own, so nothing is set over them.
    expect(root().style.getPropertyValue("--accent")).toBe("");
    fireEvent.click(group("Accent").getByRole("radio", { name: "Sky" }));
    expect(root().style.getPropertyValue("--accent")).toBe("#66b4e5");
    fireEvent.click(group("Light or dark").getByRole("radio", { name: "Light" }));
    expect(root().style.getPropertyValue("--accent")).toBe("#00628e");
    expect(root().style.getPropertyValue("--on-accent")).toBe("#ffffff");
    // The running light is its own.
    expect(root().style.getPropertyValue("--safe-rgb")).toBe("210,63,31");
  });

  it("takes a colour of the person's own, and moves it only as far as it takes to be seen", async () => {
    await settings();
    fireEvent.change(screen.getByLabelText("Your own accent"), { target: { value: "#101820" } });
    expect(prefs().accent).toBe("#101820");
    const [fill, words, line] = ["--accent", "--on-accent", "--accent-line"].map((v) => root().style.getPropertyValue(v));
    expect(contrast(fill!, words!)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(line!, "#1d1d1d")).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the words on every accent, and its line on the page, at 4.5 to 1", () => {
    for (const theme of ["dark", "light"] as const)
      for (const id of Object.keys(ACCENTS) as AccentId[]) {
        if (id === "ink") continue;
        const parts = accentParts(id, theme);
        expect(contrast(parts["--accent"]!, parts["--on-accent"]!), `${id} ${theme}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(parts["--accent-line"]!, theme === "dark" ? "#1d1d1d" : "#efece7")).toBeGreaterThanOrEqual(4.5);
      }
  });

  it("sets the theme colour, fonts, code size, width, corners and contrast, and puts Shoji's own look back and undoes that", async () => {
    await settings();
    expect(screen.queryByRole("button", { name: "Put Shoji's own look back" })).toBeNull();
    fireEvent.click(group("Theme colour").getByRole("radio", { name: "Slate" }));
    fireEvent.click(group("Thread width").getByRole("radio", { name: "Wide" }));
    fireEvent.click(group("Corners").getByRole("radio", { name: "Square" }));
    fireEvent.click(group("Contrast").getByRole("radio", { name: "High" }));
    fireEvent.click(group("Code size").getByRole("radio", { name: "Large" }));
    fireEvent.click(group("Code font").getByRole("radio", { name: "Another" }));
    const field = screen.getByRole("textbox", { name: "Code font, by name" });
    fireEvent.change(field, { target: { value: "Fira Code" } });
    fireEvent.submit(field.closest("form")!);
    expect({ ...root().dataset }).toMatchObject({ ground: "slate", column: "wide", corners: "square", contrast: "high" });
    expect(root().style.getPropertyValue("--mono")).toMatch(/^"Fira Code", "Geist Mono"/);
    expect(root().style.getPropertyValue("--code")).toBe("14px");

    fireEvent.click(screen.getByRole("button", { name: "Put Shoji's own look back" }));
    expect({ ...root().dataset }).toMatchObject({ ground: "shoji", column: "standard", corners: "light" });
    expect(root().style.getPropertyValue("--mono")).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Go back to mine" }));
    expect(prefs()).toMatchObject({ ground: "slate", codeFont: "Fira Code", codeSize: 14 });
  });

  it("walks the theme colours and the accents with the arrow keys, picking as it goes", async () => {
    await settings();
    const walk = (name: string, from: string) => {
      const at = group(name).getByRole("radio", { name: from });
      at.focus();
      fireEvent.keyDown(at, { key: "ArrowRight" });
    };
    walk("Theme colour", "Shoji");
    expect(prefs().ground).toBe("slate");
    walk("Accent", "Ink");
    expect(prefs().accent).toBe("indigo");
  });

  it("carries a shade picked before there were theme colours over to the nearest one", async () => {
    const from = (saved: object) => groundFrom(saved);
    expect(from({ theme: "dark", shadeDark: "umber", shadeLight: "mist" })).toBe("umber");
    expect(from({ theme: "light", shadeDark: "umber", shadeLight: "mist" })).toBe("slate");
    expect(from({ theme: "system", shadeDark: "darkroom", shadeLight: "straw" })).toBe("ochre");
    expect(from({ shadeDark: "darkroom", shadeLight: "paper" })).toBe("shoji");
    expect(from({ ground: "toString" })).toBe("shoji");
    localStorage.setItem("shoji.prefs", JSON.stringify({ theme: "light", shadeDark: "darkroom", shadeLight: "white" }));
    await settings();
    expect(root().dataset.ground).toBe("ink");
    fireEvent.click(group("Corners").getByRole("radio", { name: "Square" }));
    expect(prefs()).toMatchObject({ ground: "ink" });
    expect(prefs()).not.toHaveProperty("shadeDark");
    expect(prefs()).not.toHaveProperty("shadeLight");
  });

  it("keeps faint, passed and failed words at 4.5 to 1 on every theme colour, and the running light at 3", () => {
    const css = readFileSync(join(__dirname, "../styles/tokens.css"), "utf8");
    const block = (selector: string) => {
      const at = css.indexOf(`\n${selector} {`);
      expect(at, selector).toBeGreaterThan(-1);
      return Object.fromEntries(
        [...css.slice(at, css.indexOf("\n}", at)).matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]!]),
      );
    };
    for (const theme of ["dark", "light"] as const) {
      const own = block(`[data-theme="${theme}"]`);
      for (const id of Object.keys(GROUNDS)) {
        const now = id === "shoji" ? own : { ...own, ...block(`[data-theme="${theme}"][data-ground="${id}"]`) };
        for (const on of ["z0", "z1", "z2", "z3", "matte", "solid", "solid2"]) {
          for (const word of ["z6", "good", "bad"])
            expect(contrast(now[word]!, now[on]!), `${word} on ${id} ${on}, ${theme}`).toBeGreaterThanOrEqual(4.5);
          expect(contrast(now.safe!, now[on]!), `running on ${id} ${on}, ${theme}`).toBeGreaterThanOrEqual(3);
        }
        for (const accent of Object.keys(ACCENTS) as AccentId[]) {
          const line = accentParts(accent, theme)["--accent-line"] ?? now.z10!;
          expect(contrast(line, now.z3!), `${accent} on ${id}, ${theme}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it("keeps the running light someone picked when it was called the accent", async () => {
    localStorage.setItem("shoji.prefs", JSON.stringify({ accent: "sodium" }));
    await settings();
    expect(group("Running light").getByRole("radio", { name: "Sodium" }).getAttribute("aria-checked")).toBe("true");
    expect(group("Accent").getByRole("radio", { name: "Ink" }).getAttribute("aria-checked")).toBe("true");
  });
});
