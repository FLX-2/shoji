// jsdom has no canvas or ResizeObserver. The background draws nothing in tests rather than logging that it
// can't. Runtime tests run in node, which has neither window nor canvas.
if (typeof HTMLCanvasElement !== "undefined") {
  HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// Tests never reach the network: a test that needs fetch stubs it.
if (typeof window !== "undefined") {
  globalThis.fetch = (() => Promise.reject(new TypeError("Tests have no network."))) as typeof fetch;
}

// Commands and skills from the person's own ~/.claude stay out of tests, which name their own.
process.env.SHOJI_CLAUDE_HOME = "/nonexistent/shoji-test-claude-home";

// Dates and times read the same on every computer the tests run on.
(globalThis as { shojiLocale?: string }).shojiLocale = "en-GB";

// Tests read every figure as it lands: the system asks for less motion, so nothing counts or travels in script
// (Match system is then Reduced). A test about motion levels stubs its own.
if (typeof window !== "undefined" && typeof window.matchMedia !== "function") {
  window.matchMedia = ((query: string) => ({
    matches: query.includes("prefers-reduced-motion: reduce"),
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}
