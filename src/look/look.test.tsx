import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import App from "../App";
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
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Theme" })).getByRole("radio", { name: "Light" }));
    expect(prefs().field).toBeUndefined();
    expect(prefs().frost).toBeUndefined();
    expect(prefs().opaque).toBeUndefined();
  });

  it("shows each theme as a small picture of the app in its own colours", async () => {
    await settings();
    const theme = screen.getByRole("radiogroup", { name: "Theme" });
    const pic = (name: string) =>
      [...within(theme).getByRole("radio", { name }).querySelectorAll<HTMLElement>(".mini")].map(
        (m) => m.dataset.theme,
      );
    expect(pic("Dark")).toEqual(["dark"]);
    expect(pic("Light")).toEqual(["light"]);
    expect(pic("Match system")).toEqual(["dark", "light"]);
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
      const theme = screen.getByRole("radiogroup", { name: "Theme" });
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

  it("draws the Mono accent in dark ink on paper", async () => {
    await settings();
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Accent" })).getByRole("radio", { name: "Mono" }));
    expect(app().style.getPropertyValue("--safe-rgb")).toBe("248,246,242");
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Theme" })).getByRole("radio", { name: "Light" }));
    expect(app().style.getPropertyValue("--safe-rgb")).toBe("18,17,15");
  });

  it("draws Safelight on paper in the Light theme's own red", async () => {
    await settings();
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Theme" })).getByRole("radio", { name: "Light" }));
    expect(app().style.getPropertyValue("--safe-rgb")).toBe("210,63,31");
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

  it("takes the accent everywhere running or spending is shown", async () => {
    await settings();
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Accent" })).getByRole("radio", { name: "Sodium" }));
    expect(prefs().accent).toBe("sodium");
    expect(app().style.getPropertyValue("--safe-rgb")).toBe("255,176,46");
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
});
