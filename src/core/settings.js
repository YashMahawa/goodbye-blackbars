// Shared settings, shortcut actions and key-name helpers.
(() => {
  const GBB = (globalThis.GBB = globalThis.GBB || {});

  GBB.firefox = !!globalThis.chrome?.runtime?.getURL?.("").startsWith("moz-");

  GBB.DEFAULTS = {
    auto: true,            // live auto-crop
    fullscreenOnly: false, // auto-crop only in fullscreen
    fill: "fill",          // "fill" the screen, keep the "whole" picture, or "stretch" it
    subtitles: "keep",     // subtitles in a black bar: "keep" in view, "stop" cropping, "ignore"
    limit: 1.75,           // the most auto-crop may zoom in
    button: "fullscreen",  // on-video buttons: "fullscreen" | "always" | "never"
    toasts: true,          // short messages on the video
    smooth: true,          // animate zoom changes
    keepZoom: false,       // keep my own zoom when the next video starts
    offSites: [],
    keys: {
      crop: "Alt+KeyC",
      auto: "Alt+KeyA",
      shape: "Alt+KeyV",
      zoomIn: "Alt+Equal",
      zoomOut: "Alt+Minus",
      reset: "Alt+Backspace",
      panLeft: "Alt+Shift+ArrowLeft",
      panRight: "Alt+Shift+ArrowRight",
      panUp: "Alt+Shift+ArrowUp",
      panDown: "Alt+Shift+ArrowDown",
    },
  };

  GBB.ACTIONS = [
    ["crop", "Crop black bars, or show the original"],
    ["auto", "Turn auto-crop on or off"],
    ["shape", "Switch picture shape"],
    ["zoomIn", "Zoom in"],
    ["zoomOut", "Zoom out"],
    ["reset", "Back to original"],
    ["panLeft", "Look left"],
    ["panRight", "Look right"],
    ["panUp", "Look up"],
    ["panDown", "Look down"],
  ];

  // Picture shapes, for videos the browser does not let extensions read.
  GBB.SHAPES = [
    { id: "2.39", ratio: 2.39, label: "2.39:1", hint: "Most films" },
    { id: "2.2", ratio: 2.2, label: "2.20:1", hint: "70 mm films" },
    { id: "2", ratio: 2, label: "2:1", hint: "Many series" },
    { id: "1.85", ratio: 1.85, label: "1.85:1", hint: "Some films" },
    { id: "4:3", ratio: 4 / 3, label: "4:3", hint: "Older TV" },
  ];

  GBB.mergeSettings = (raw) => {
    const s = { ...GBB.DEFAULTS, ...(raw || {}) };
    s.keys = { ...GBB.DEFAULTS.keys, ...((raw && raw.keys) || {}) };
    s.offSites = Array.isArray(s.offSites) ? s.offSites : [];
    return s;
  };

  GBB.loadSettings = async () => GBB.mergeSettings(await chrome.storage.sync.get(null));

  GBB.siteName = (url) => {
    try {
      const u = new URL(url);
      return /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, "") : u.protocol === "file:" ? "Local files" : "";
    } catch { return ""; }
  };

  const MODIFIERS = /^(Alt|Control|Shift|Meta|OS|CapsLock|Fn)/;

  // Physical key codes keep shortcuts working on every layout, and on macOS
  // where Option+letter types a symbol. Returns "" while only modifiers are held.
  GBB.keyFromEvent = (e) => {
    if (!e.code || MODIFIERS.test(e.code)) return "";
    // Firefox cannot tell us the keyboard layout, so settings could not show the
    // right letter for a physical key. There, go by the letter itself.
    const letter = GBB.firefox && e.keyCode >= 65 && e.keyCode <= 90;
    const code = letter ? "Key" + String.fromCharCode(e.keyCode) : e.code;
    return (e.ctrlKey ? "Ctrl+" : "") + (e.altKey ? "Alt+" : "") + (e.shiftKey ? "Shift+" : "") +
      (e.metaKey ? "Meta+" : "") + code;
  };

  const NAMES = {
    Equal: "+", Minus: "−", Backspace: "Backspace", ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓",
    BracketLeft: "[", BracketRight: "]", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/",
    Backslash: "\\", Backquote: "`", Escape: "Esc", Delete: "Del", PageUp: "Page Up", PageDown: "Page Down",
  };

  // -> ["Alt", "C"], or ["⌥", "C"] on a Mac.
  GBB.keyParts = (combo, mac, layout) => {
    if (!combo) return [];
    const parts = combo.split("+");
    const code = parts.pop();
    const mod = mac
      ? { Ctrl: "⌃", Alt: "⌥", Shift: "⇧", Meta: "⌘" }
      : { Ctrl: "Ctrl", Alt: "Alt", Shift: "Shift", Meta: "Win" };
    const typed = layout && layout.get && /^Key/.test(code) ? layout.get(code) : "";
    const name = typed ? typed.toUpperCase() : NAMES[code] ||
      code.replace(/^Key|^Digit/, "").replace(/^Numpad(.+)/, "Num $1");
    return [...parts.map((p) => mod[p] || p), name];
  };

  GBB.isMac = () => /mac/i.test(navigator.userAgentData?.platform || navigator.platform || "");

  if (typeof module !== "undefined") module.exports = GBB;
})();
