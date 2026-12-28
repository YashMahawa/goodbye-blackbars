// Loaded before main.js so that recording a shortcut wins over running one.
for (const type of ["keydown", "keyup"]) {
  window.addEventListener(type, (e) => globalThis.GBB.captureKeys?.(e), { capture: true });
}
