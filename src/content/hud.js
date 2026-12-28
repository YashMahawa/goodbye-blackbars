// Messages and buttons drawn over the video. Lives in the browser's top layer
// through a popover, so it also shows above fullscreen players.
(() => {
  const GBB = globalThis.GBB;
  const I = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  GBB.ICONS = {
    crop: I('<path d="M4 5h16M4 19h16M12 8v8M9.5 10 12 7.5 14.5 10M9.5 14l2.5 2.5 2.5-2.5"/>'),
    auto: I('<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M8.5 15.5 12 8l3.5 7.5M9.8 13h4.4"/>'),
    plus: I('<path d="M12 5v14M5 12h14"/>'),
    minus: I('<path d="M5 12h14"/>'),
    reset: I('<path d="M4 9a8.5 8.5 0 1 1-.5 5M4 4v5h5"/>'),
  };

  const CSS = `
    :host { all: initial !important; position: fixed !important; inset: 0 !important; width: 100vw !important;
      height: 100vh !important; max-width: none !important; max-height: none !important; margin: 0 !important;
      padding: 0 !important; border: 0 !important; background: none !important; overflow: visible !important;
      pointer-events: none !important; z-index: 2147483647 !important; color-scheme: dark !important; }
    :host(:not(:popover-open)) { display: none !important; }
    * { box-sizing: border-box; }
    .toast, .bar { position: absolute; color: #fff; background: rgba(20,20,20,.88); box-shadow: 0 4px 20px rgba(0,0,0,.35);
      font: 500 14px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif; opacity: 0; transition: opacity .16s, transform .16s; }
    .toast { padding: 9px 15px; border-radius: 19px; max-width: min(440px, 80vw); transform: translate(-50%, -6px);
      text-align: center; text-wrap: balance; width: max-content; }
    .toast.on { opacity: 1; transform: translate(-50%, 0); }
    .bar { display: grid; gap: 2px; padding: 5px; border-radius: 27px; transform: translate(6px, -50%); visibility: hidden; }
    .bar.on { opacity: 1; visibility: visible; transform: translate(0, -50%); pointer-events: auto; }
    button { all: unset; box-sizing: border-box; position: relative; width: 44px; height: 40px; border-radius: 20px; display: grid;
      place-items: center; cursor: pointer; color: #fff; }
    button:hover { background: rgba(255,255,255,.16); }
    button:active { background: rgba(255,255,255,.26); }
    button:focus-visible { outline: 2px solid #ffc531; outline-offset: -2px; }
    button[aria-pressed=true] { background: #ffc531; color: #1a1500; }
    button span { position: absolute; right: 54px; top: 50%; transform: translateY(-50%); white-space: nowrap; padding: 6px 11px;
      border-radius: 14px; background: rgba(20,20,20,.92); color: #fff; font-size: 13px; opacity: 0; pointer-events: none; transition: opacity .12s; }
    button:hover span, button:focus-visible span { opacity: 1; }
    output { text-align: center; font-size: 12px; font-variant-numeric: tabular-nums; padding: 1px 0; }
    @media (prefers-reduced-motion: reduce) { .toast, .bar { transition: none; } }`;

  GBB.Hud = class {
    constructor(onAction) {
      this.onAction = onAction;
      this.barOn = this.toastOn = false;
    }

    build() {
      const host = (this.host = document.createElement("goodbye-blackbars"));
      host.setAttribute("popover", "manual");
      const root = host.attachShadow({ mode: "closed" });
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS);
      root.adoptedStyleSheets = [sheet];
      this.toastEl = document.createElement("div");
      this.toastEl.className = "toast";
      this.toastEl.setAttribute("role", "status");
      this.bar = document.createElement("div");
      this.bar.className = "bar";
      this.bar.setAttribute("role", "toolbar");
      this.bar.setAttribute("aria-label", "Goodbye Blackbars");
      this.buttons = {};
      const make = (action, icon, label) => {
        const b = document.createElement("button");
        b.type = "button";
        b.append(new DOMParser().parseFromString(GBB.ICONS[icon].replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"'), "image/svg+xml").documentElement);
        const tip = document.createElement("span");
        tip.textContent = label;
        b.append(tip);
        b.addEventListener("click", (e) => { if (e.isTrusted) this.onAction(action); });
        this.buttons[action] = b;
        this.bar.append(b);
        return b;
      };
      make("crop", "crop", "Crop black bars");
      make("auto", "auto", "Auto-crop");
      make("zoomIn", "plus", "Zoom in");
      this.value = document.createElement("output");
      this.bar.append(this.value);
      make("zoomOut", "minus", "Zoom out");
      make("reset", "reset", "Back to original");
      // Keep the player underneath from reacting to clicks on our buttons.
      for (const t of ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick", "touchstart", "touchend", "keydown", "keyup"]) {
        this.bar.addEventListener(t, (e) => e.stopPropagation());
      }
      this.bar.addEventListener("mousedown", (e) => e.preventDefault());
      this.bar.addEventListener("pointerenter", () => (this.hover = true));
      this.bar.addEventListener("pointerleave", () => { this.hover = false; this.wake(); });
      root.append(this.toastEl, this.bar);
    }

    show() {
      if (!this.host) this.build();
      clearTimeout(this.closing);
      // In fullscreen, browsers ignore the mouse on everything outside the
      // fullscreen element, so the buttons have to be inside it.
      const full = GBB.fullscreenElement();
      const parent = full && GBB.holdsChildren(full) ? full : document.documentElement;
      if (this.host.parentNode !== parent) parent.append(this.host);
      // Reopen after a fullscreen change so we end up on top of it.
      if (this.host.matches(":popover-open") && this.over !== full) this.host.hidePopover();
      if (!this.host.matches(":popover-open")) this.host.showPopover();
      this.over = full;
    }

    leave() {
      this.sleep();
      this.toastOn = false;
      this.toastEl?.classList.remove("on");
      this.host?.remove();
    }

    maybeClose() {
      if (this.barOn || this.toastOn || !this.host) return;
      clearTimeout(this.closing);
      this.closing = setTimeout(() => this.host.isConnected && this.host.matches(":popover-open") && this.host.hidePopover(), 250);
    }

    toast(text, rect) {
      this.show();
      this.toastOn = true;
      this.toastEl.textContent = text;
      const x = rect ? GBB.clamp(rect.x + rect.w / 2, 120, innerWidth - 120) : innerWidth / 2;
      const y = rect ? GBB.clamp(rect.y + Math.min(rect.h * 0.08, 72), 12, innerHeight - 60) : 40;
      this.toastEl.style.left = x + "px";
      this.toastEl.style.top = y + "px";
      requestAnimationFrame(() => this.toastEl.classList.add("on"));
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => {
        this.toastOn = false;
        this.toastEl.classList.remove("on");
        this.maybeClose();
      }, Math.max(1500, text.length * 55));
    }

    // Show the buttons for a moment. Without a rect, only extends the time.
    wake(rect, status) {
      if (rect) {
        this.show();
        this.barOn = true;
        this.bar.style.right = Math.max(12, innerWidth - rect.x - rect.w + 18) + "px";
        this.bar.style.top = GBB.clamp(rect.y + rect.h / 2, 140, Math.max(140, innerHeight - 140)) + "px";
        this.update(status);
        requestAnimationFrame(() => this.barOn && this.bar.classList.add("on"));
      }
      clearTimeout(this.barTimer);
      this.barTimer = setTimeout(() => { if (!this.hover) this.sleep(); }, 2200);
    }

    sleep() {
      if (!this.barOn) return;
      this.barOn = false;
      this.hover = false;
      this.bar.classList.remove("on");
      this.maybeClose();
    }

    update(s) {
      if (!this.bar || !s) return;
      this.buttons.crop.setAttribute("aria-pressed", String(s.changed));
      this.buttons.crop.lastChild.textContent = s.changed ? "Show original" : "Crop black bars";
      this.buttons.auto.setAttribute("aria-pressed", String(s.auto));
      this.buttons.auto.lastChild.textContent = s.auto ? "Auto-crop is on" : "Auto-crop is off";
      this.value.textContent = Math.round(s.z * 100) + "%";
    }

    destroy() {
      for (const t of [this.closing, this.toastTimer, this.barTimer]) clearTimeout(t);
      this.host?.remove();
    }
  };
})();
