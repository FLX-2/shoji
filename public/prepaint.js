// Before the first paint, set the theme and the motion level the app will set once it starts, so a window that
// should be paper, or should hold still, never shows a frame of the darkroom or of motion first.
(function () {
  var prefs = {};
  try {
    prefs = JSON.parse(localStorage.getItem("shoji.prefs") || "{}") || {};
  } catch (e) {}
  var asks = function (query) {
    return typeof matchMedia === "function" && matchMedia(query).matches;
  };
  var root = document.documentElement;
  var theme = prefs.theme === "light" || prefs.theme === "dark" ? prefs.theme : prefs.theme === "system" && asks("(prefers-color-scheme: light)") ? "light" : prefs.theme === "system" ? "dark" : "dark";
  root.dataset.theme = theme;
  var motion = prefs.motion;
  if (motion === false) motion = "off";
  if (motion !== "full" && motion !== "reduced" && motion !== "off") motion = asks("(prefers-reduced-motion: reduce)") ? "reduced" : "full";
  root.dataset.motion = motion;
})();
