// Shoji's picker, added to the project's own pages only when they're shown through Shoji's preview with Pick on.
// It does nothing until Shoji's window asks: then it outlines what the pointer is over, and a click sends that
// element's description to Shoji instead of doing what the page would do. Escape stops it.
(() => {
  if (window.top === window || window.__shojiPick) return;
  window.__shojiPick = true;
  const shoji = window.parent;
  let on = false;
  let box = null;
  // The element last picked stays outlined while the person writes about it.
  let held = null;
  // How far Shoji shrinks the page, so the outline stays as thick on screen however small the page is drawn.
  let scale = 1;

  const outline = () => {
    if (box) return box;
    box = document.createElement("div");
    box.style.cssText =
      "position:fixed;z-index:2147483647;pointer-events:none;box-sizing:border-box;display:none";
    document.documentElement.appendChild(box);
    return box;
  };
  const hide = () => box && (box.style.display = "none");
  const show = (el) => {
    const r = el.getBoundingClientRect();
    const b = outline();
    // Two rings, light over dark, so the outline shows on any page.
    const px = (n) => `${n / scale}px`;
    b.style.border = `${px(2)} solid rgba(255,255,255,0.95)`;
    b.style.boxShadow = `0 0 0 ${px(1)} rgba(0,0,0,0.7),inset 0 0 0 ${px(1)} rgba(0,0,0,0.7)`;
    b.style.display = "block";
    b.style.left = `${r.left}px`;
    b.style.top = `${r.top}px`;
    b.style.width = `${r.width}px`;
    b.style.height = `${r.height}px`;
  };

  /** A selector that finds this element again: ids where there are some, else tags and their places. */
  const selector = (el) => {
    const parts = [];
    for (let n = el; n && n.nodeType === 1 && n !== document.body && n !== document.documentElement && parts.length < 5; n = n.parentElement) {
      if (n.id) {
        parts.unshift(`#${CSS.escape(n.id)}`);
        break;
      }
      let part = n.tagName.toLowerCase();
      const cls = [...n.classList].slice(0, 2).map((c) => `.${CSS.escape(c)}`).join("");
      part += cls;
      const same = n.parentElement ? [...n.parentElement.children].filter((c) => c.tagName === n.tagName) : [];
      if (same.length > 1) part += `:nth-of-type(${same.indexOf(n) + 1})`;
      parts.unshift(part);
    }
    return parts.join(" > ");
  };

  /** The React component that drew the element, and where it's written when React says, in development. */
  const component = (el) => {
    const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$"));
    for (let f = key ? el[key] : null; f; f = f.return) {
      const t = f.type;
      if (typeof t === "function" || (t && typeof t === "object" && (t.render || t.type))) {
        const name = t.displayName || t.name || (t.render && (t.render.displayName || t.render.name));
        if (!name) continue;
        const src = f._debugSource;
        return { name, file: src ? `${src.fileName}:${src.lineNumber}` : null };
      }
    }
    return null;
  };

  /** What a person means when they point: a drawing's parts stand for the drawing, or the button it sits in. */
  const pickable = (el) => {
    const svg = el.closest("svg");
    if (!svg) return el;
    return svg.closest("button, a, [role=button]") || svg;
  };

  const STYLES = [
    "display", "position", "width", "height", "margin", "padding", "color", "background-color",
    "font-family", "font-size", "font-weight", "line-height", "border", "border-radius", "gap",
  ];
  const describe = (el) => {
    const cs = getComputedStyle(el);
    const html = el.outerHTML;
    const r = el.getBoundingClientRect();
    return {
      shoji: "picked",
      page: location.pathname + location.search,
      tag: el.tagName.toLowerCase(),
      selector: selector(el),
      text: (el.innerText || "").trim().slice(0, 200),
      html: html.length > 2000 ? `${html.slice(0, 2000)}…` : html,
      styles: Object.fromEntries(STYLES.map((s) => [s, cs.getPropertyValue(s)]).filter(([, v]) => v && v !== "normal" && v !== "none" && v !== "auto")),
      size: { width: Math.round(r.width), height: Math.round(r.height) },
      component: component(el),
    };
  };

  addEventListener("message", (e) => {
    if (e.source !== shoji || !e.data || e.data.shoji !== "pick") return;
    on = !!e.data.on;
    scale = e.data.scale > 0 ? e.data.scale : 1;
    document.documentElement.style.cursor = on ? "crosshair" : "";
    if (!e.data.hold) held = null;
    if (held) show(held);
    else if (!on) hide();
  });
  addEventListener("mousemove", (e) => on && e.target instanceof Element && e.target !== box && show(pickable(e.target)), true);
  const stop = (e) => {
    if (!on) return;
    e.preventDefault();
    e.stopPropagation();
  };
  addEventListener("mousedown", stop, true);
  addEventListener("mouseup", stop, true);
  addEventListener("click", (e) => {
    if (!on || !(e.target instanceof Element)) return;
    stop(e);
    held = pickable(e.target);
    shoji.postMessage(describe(held), "*");
  }, true);
  addEventListener("scroll", () => held && !on && show(held), true);
  addEventListener("resize", () => held && !on && show(held));
  addEventListener("keydown", (e) => {
    if (on && e.key === "Escape") shoji.postMessage({ shoji: "pick-off" }, "*");
  }, true);
  shoji.postMessage({ shoji: "pick-ready" }, "*");
})();
