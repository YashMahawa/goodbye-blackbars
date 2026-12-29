// Ties it together: picks the video, runs auto-crop, handles keys, mouse and messages.
(() => {
  const GBB = globalThis.GBB;
  const TAKEOVER = "goodbye-blackbars:takeover";
  // After an update, the copy from the old version steps aside for this one.
  document.dispatchEvent(new CustomEvent(TAKEOVER));
  document.querySelectorAll("goodbye-blackbars").forEach((el) => el.remove());

  const stop = new AbortController();
  const on = (target, type, fn, options = {}) => target.addEventListener(type, fn, { signal: stop.signal, ...options });
  const alive = () => !!globalThis.chrome?.runtime?.id;
  const send = async (message) => {
    if (!alive()) { destroy(); return; }
    try { return await chrome.runtime.sendMessage(message); } catch { /* nobody listening */ }
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const twoFrames = () => Promise.race([new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), wait(150)]);

  const site = (() => {
    const outer = location.ancestorOrigins;
    return GBB.siteName(outer?.length ? outer[outer.length - 1] : location.href);
  })();

  // Identifies "the same video page", so an ad break does not lose your zoom.
  const pageKey = () => {
    try {
      const u = new URL(location.href);
      for (const p of ["t", "time_continue", "start", "list", "index", "pp", "si", "ab_channel"]) u.searchParams.delete(p);
      return u.origin + u.pathname + u.search;
    } catch { return location.href; }
  };

  let settings = GBB.mergeSettings();
  let ready = false;
  let videos = [];
  let main = null; // the controller for the video being watched
  const controllers = new Map();
  let remembered = null; // { key, kind, view, crop, shape } of your last own zoom

  const enabled = () => ready && !settings.offSites.includes(site);
  const hud = new GBB.Hud((action) => main && act(main, action));
  const say = (c, text) => { if (settings.toasts) hud.toast(text, c.stage.measure()?.player); };

  class Controller {
    constructor(video) {
      this.video = video;
      this.stage = new GBB.Stage(video);
      this.stage.onSiteChange = () => { cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(() => this.render()); };
      this.auto = new GBB.AutoCrop();
      this.subs = new GBB.SubtitleWatch();
      this.kind = "none"; // none | auto | crop | shape | manual
      this.view = null;
      this.crop = null;
      this.shape = null;
      this.paused = false; // auto-crop paused by "show original"
      this.access = "ok";  // ok | locked (needs a tab picture) | hidden (nothing can read it)
      this.empty = 0;
      this.key = pageKey();
      this.awake = performance.now() + 1500;
      this.resize = new ResizeObserver(() => this.render());
      this.resize.observe(video);
      const o = { signal: stop.signal };
      video.addEventListener("loadedmetadata", () => this.newSource(), o);
      video.addEventListener("resize", () => this.render(), o);
      for (const t of ["seeked", "playing", "loadeddata"]) {
        video.addEventListener(t, () => (this.awake = performance.now() + 1500), o);
      }
      this.recall();
    }

    // Your own zoom carries over ad breaks, and to the next video if you asked for that.
    recall() {
      if (!remembered || !(settings.keepZoom || remembered.key === pageKey())) return false;
      Object.assign(this, { kind: remembered.kind, view: remembered.view, crop: remembered.crop, shape: remembered.shape });
      this.render();
      return true;
    }

    newSource() {
      this.access = "ok";
      this.empty = this.shots = 0;
      this.blind = false;
      this.awake = performance.now() + 1500;
      this.auto.reset(false);
      this.subs.reset();
      if (this.kind === "auto") this.set("none", null);
      clearTimeout(this.settle);
      // Sites often update the address just after swapping the video.
      this.settle = setTimeout(() => {
        const key = pageKey(), moved = key !== this.key;
        this.key = key;
        if (!moved) return;
        this.auto.reset();
        this.paused = this.told = this.toldSubs = false;
        if (!settings.keepZoom && this.kind !== "auto") { remembered = null; this.set("none", null); }
      }, 600);
      this.render();
    }

    set(kind, next, animate = settings.smooth) {
      this.kind = kind;
      if (kind !== "shape") this.shape = null;
      if (kind === "manual") { this.view = next; this.crop = null; }
      else if (kind === "none") { this.view = this.crop = null; }
      else this.crop = next;
      this.render(animate);
      if (kind !== "none" && kind !== "auto") {
        remembered = { key: pageKey(), kind, view: this.view, crop: this.crop, shape: this.shape };
      }
    }

    render(animate = false) {
      if (!enabled()) { this.stage.clear(false); return; }
      const g = this.stage.measure();
      if (!g) return;
      this.g = g;
      let view = this.view;
      if (this.kind === "none") view = null;
      else if (this.kind === "manual") view = GBB.clampView(view, g.aspect, g.playerAspect, g.minZoom);
      else {
        const keep = this.hasSubs() && settings.subtitles !== "ignore" ? this.subs.keep : null;
        view = keep && settings.subtitles === "stop" ? null : GBB.cropView(this.crop, g.aspect, g.playerAspect, {
          fill: settings.fill, limit: this.kind === "auto" ? settings.limit : Infinity, keep,
        });
        if (view && !view.sx && g.minZoom > 1) {
          view = view.z <= g.minZoom * 1.008 ? null : view;
        }
      }
      this.view = view;
      const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
      this.stage.apply(this.peeking && g.native && !g.box ? null : view, g, animate && !calm);
      const badge = view ? Math.round(view.z * 100) : 0;
      if (this === main && badge !== this.badge) { this.badge = badge; send({ type: "gbb:badge", zoom: badge }); }
      if (this === main) hud.update(this.status());
    }

    // Without `object-view-box` the browser's own controls get zoomed out of
    // sight. Show the original while the pointer is down where they live.
    peek(e, p) {
      const g = this.g;
      if (!g?.native || g.box || !this.view || e.altKey) return;
      const fromBottom = p.y + p.h - e.clientY;
      const near = fromBottom < (this.peeking ? p.h * 0.6 : Math.max(70, p.h * 0.16));
      if (near && !this.peeking) { this.peeking = true; this.render(settings.smooth); }
      if (this.peeking) this.endPeek(near ? 2500 : 500);
    }

    endPeek(ms) {
      clearTimeout(this.peekTimer);
      this.peekTimer = setTimeout(() => { this.peeking = false; this.render(settings.smooth); }, ms);
    }

    status() {
      const g = this.g;
      const view = this.view || (g ? this.stage.nativeView(g) : { z: 1, fx: 0.5, fy: 0.5 });
      return {
        auto: settings.auto && !this.paused, paused: settings.auto && this.paused, kind: this.kind, shape: this.shape,
        changed: !!this.view, z: view.z, fx: view.fx, fy: view.fy,
        sx: view.sx, subtitles: this.hasSubs(),
        see: g ? GBB.visible(view.z, g.aspect, g.playerAspect, view.sx) : { w: 1, h: 1 },
        crop: this.crop || this.auto.crop, aspect: g?.aspect || 16 / 9, playerAspect: g?.playerAspect || 16 / 9,
        minZoom: g?.minZoom || 1, access: this.access, fullscreen: !!g?.fullscreen, following: this.autoAllowed(),
      };
    }

    autoAllowed() {
      if (!enabled() || !settings.auto || this.paused || !["none", "auto"].includes(this.kind)) return false;
      const g = this.g;
      if (!g) return false;
      if (g.fullscreen) return true;
      // Leave page backgrounds and small clips in feeds alone.
      return !settings.fullscreenOnly && g.player.w >= 400 && !(this.video.muted && this.video.loop);
    }

    // Subtitles sit in the bar that the current crop hides.
    hasSubs() { return !!this.subs.keep && !!this.crop?.b && this.subs.keep.bottom > 1 - this.crop.b; }

    // A crop you asked for is not changed, except to make room for subtitles.
    watchesSubs() {
      return enabled() && !!this.g && ["crop", "shape"].includes(this.kind) && !!this.crop?.b && this.access === "ok" && settings.subtitles !== "ignore";
    }

    lookForText(planes, bar) {
      const text = planes[2] ? GBB.findText(planes[2]) : null;
      if (this.subs.feed(text, bar, performance.now())) {
        const had = this.view;
        this.render(settings.smooth);
        if (this.hasSubs() && had && settings.subtitles !== "ignore" && !this.toldSubs) {
          this.toldSubs = true;
          say(this, settings.subtitles === "stop" ? "Subtitles detected. Not cropping" : "Subtitles detected. Keeping them in view");
        }
      }
      return text;
    }

    // One step of live auto-crop.
    async step() {
      if (!this.g) this.render();
      if (!this.autoAllowed()) {
        if (this.kind === "auto") { this.auto.reset(false); this.set("none", null); }
        if (!this.watchesSubs() || this.video.paused) return;
        const { b } = this.crop, s = await GBB.sample(this.video, b);
        if (s.state === "ok" && this.watchesSubs() && this.crop.b === b) this.lookForText(s.planes, b);
        return;
      }
      const now = performance.now();
      if (this.video.paused && now > this.awake) return;
      if (this.access !== "ok") return this.stepFromTab(now);
      const source = this.video.currentSrc;
      const bar = this.auto.crop?.b || 0;
      const s = await GBB.sample(this.video, bar);
      // Things may have changed while the frame was being read.
      if (source !== this.video.currentSrc || !this.autoAllowed()) return;
      if (s.state === "locked") { this.access = "locked"; return; }
      if (s.state !== "ok") return;
      if (s.empty && !this.video.paused) {
        if (++this.empty >= 6) this.access = "locked";
        return;
      }
      this.empty = 0;
      const [rows, cols] = s.planes;
      const found = GBB.detect(rows, cols);
      const text = this.lookForText(s.planes, bar);
      // Subtitles are no reason to open up, or to think that the bar got thinner.
      const hides = !!this.auto.crop && GBB.hidesPicture(rows, cols, text ? { ...this.auto.crop, b: 0 } : this.auto.crop);
      if (text && !hides) return;
      if (this.auto.feed(found, hides, now)) this.follow();
    }

    follow() {
      this.set("auto", this.auto.crop);
      if (this.view && !this.told) { this.told = true; say(this, "Black bars cropped"); }
    }

    // Videos we cannot read directly: look at the visible tab instead. That only
    // shows the bars while uncropped, so once found the crop is kept.
    async stepFromTab(now) {
      if (this.view || this.access === "hidden" || now < (this.nextShot || 0)) return;
      this.shots = (this.shots || 0) + 1;
      this.nextShot = now + (this.shots < 12 ? 1200 : 8000);
      const found = await this.shoot();
      if (!found || this.view || !this.autoAllowed()) return;
      // A logo in the middle looks boxed too, and a wrong crop would stay.
      if (found.sure && found.even && found.state !== "dark" && !GBB.isBoxed(found.crop)) {
        if (this.lastShot && GBB.sameCrop(this.lastShot, found.crop)) {
          this.auto.crop = found.crop;
          this.follow();
        }
        this.lastShot = found.crop;
      }
    }

    async shoot() {
      const g = this.stage.measure();
      if (!g || document.hidden || !(window.top === window || g.fullscreen)) return null;
      const f = g.frame;
      if (f.x < -2 || f.y < -2 || f.x + f.w > innerWidth + 2 || f.y + f.h > innerHeight + 2) return null;
      const found = await send({ type: "gbb:shot", rect: { x: f.x, y: f.y, w: f.w, h: f.h }, width: innerWidth });
      if (found?.blank && !this.video.paused) {
        this.blanks = (this.blanks || 0) + 1;
        if (this.blanks >= 6) this.access = "hidden";
      } else if (found && !found.blank) this.blanks = 0;
      return found?.state ? found : null;
    }

    // One look for bars, on request. Tries for a moment in case the scene is dark.
    async find() {
      let maybe = null;
      const tries = this.video.paused ? 2 : 10;
      for (let i = 0; i < tries && this.access === "ok"; i++) {
        const s = await GBB.sample(this.video);
        if (s.state === "locked" || (s.empty && i >= 4)) { this.access = "locked"; break; }
        if (s.state === "ok" && !s.empty) {
          const d = GBB.detect(...s.planes);
          if (d.sure && d.state !== "dark") return d;
          if (d.state === "bars" && d.even) maybe = d;
        }
        await wait(100);
      }
      if (this.access === "ok") return maybe;
      hud.sleep();
      if (hud.host?.matches(":popover-open")) hud.host.hidePopover();
      this.stage.clear(false);
      await twoFrames();
      for (let i = 0; i < (this.video.paused ? 1 : 3); i++) {
        if (i) await wait(550); // Chrome allows two tab pictures a second
        const d = await this.shoot();
        if (d && (d.sure || (d.state === "bars" && d.even)) && d.state !== "dark") return d;
      }
      return null;
    }

    original() {
      this.paused = settings.auto;
      remembered = null;
      this.auto.reset(false);
      this.set("none", null);
    }

    async cropNow() {
      if (this.busy) return;
      if (this.view) {
        this.original();
        say(this, settings.auto ? "Original picture. Auto-crop paused for this video" : "Original picture");
        return;
      }
      this.busy = true;
      const found = await this.find().catch(() => null);
      this.busy = false;
      if (!enabled()) return;
      this.paused = false;
      if (!found) {
        const tip = (() => { const k = keyName("shape"); return k ? `press ${k}` : "open the extension"; })();
        return say(this, this.access === "ok"
          ? "Too dark to see the bars. Try again in a brighter scene"
          : `This site hides its video. To pick a shape, ${tip}`);
      }
      this.told = true;
      this.auto.crop = found.crop;
      this.set("auto", found.crop);
      if (!this.autoAllowed() || !this.view || !found.even) this.set("crop", found.crop);
      if (this.view) return say(this, "Black bars cropped");
      if (this.hasSubs() && settings.subtitles === "stop") return say(this, "Subtitles detected. Not cropping");
      this.set("none", null);
      say(this, found.state === "bars" && settings.fill === "whole"
        ? "The whole picture already fits. To crop these bars, choose “Fill the screen” in settings"
        : "No black bars found");
    }

    // Fill, whole or stretch, picked in the popup.
    pickFill(value) {
      settings.fill = value;
      chrome.storage.sync.set({ fill: value });
      this.render(settings.smooth);
      say(this, { fill: "Fill the screen", whole: "Keep whole picture", stretch: "Stretch to fill" }[value]);
      if (value === "stretch" && !this.view && !this.autoAllowed()) this.cropNow();
    }

    base() { return this.view || (this.g ? this.stage.nativeView(this.g) : { z: 1, fx: 0.5, fy: 0.5 }); }

    zoom(z, px = 0, py = 0, animate = settings.smooth) {
      this.render();
      const g = this.g;
      if (!g) return;
      const next = GBB.zoomAt(this.base(), z, px, py, g.aspect, g.playerAspect, g.minZoom);
      const native = this.stage.nativeView(g).z;
      if (next.z <= Math.max(g.minZoom, 1) + 0.004 && Math.abs(native - next.z) < 0.01) {
        this.original();
      } else this.set("manual", next, animate);
      say(this, Math.round(next.z * 100) + "%");
    }

    pan(dx, dy, animate = settings.smooth) {
      this.render();
      const g = this.g;
      if (!g || !this.view) return;
      const v = this.view;
      this.set("manual", GBB.clampView({ ...v, fx: v.fx + dx, fy: v.fy + dy }, g.aspect, g.playerAspect, g.minZoom), animate);
    }

    pickShape(id) {
      this.render();
      const shape = GBB.SHAPES.find((s) => s.id === id);
      if (!shape || !this.g) {
        this.original();
        return say(this, "Original picture");
      }
      this.shape = id;
      this.set("shape", GBB.shapeCrop(shape.ratio, this.g.aspect));
      this.shape = id;
      say(this, `${shape.label} (${shape.hint.toLowerCase()})`);
    }

    destroy() {
      clearTimeout(this.settle);
      clearTimeout(this.peekTimer);
      cancelAnimationFrame(this.raf);
      this.resize.disconnect();
      this.stage.destroy();
    }
  }

  const keyName = (action) => GBB.keyParts(settings.keys[action], GBB.isMac()).join(GBB.isMac() ? "" : "+");

  function act(c, action, value) {
    switch (action) {
      case "crop": return c.cropNow();
      case "auto": {
        // While paused for this video, the switch means "carry on".
        const next = typeof value === "boolean" ? value : !(settings.auto && !c.paused);
        c.paused = false;
        c.told = true;
        settings.auto = next;
        chrome.storage.sync.set({ auto: next });
        c.auto.reset(false);
        if (next || c.kind === "auto") { remembered = null; c.set("none", null); }
        c.awake = performance.now() + 1500;
        hud.update(c.status());
        return say(c, next ? "Auto-crop on" : "Auto-crop off");
      }
      case "shape": {
        if (value !== undefined) return c.pickShape(value);
        const i = GBB.SHAPES.findIndex((s) => s.id === c.shape);
        return c.pickShape(GBB.SHAPES[i + 1]?.id);
      }
      case "fill": return c.pickFill(value);
      case "subtitles":
        settings.subtitles = value;
        chrome.storage.sync.set({ subtitles: value });
        return c.render(settings.smooth);
      case "zoomIn": return c.zoom(c.base().z * 1.05);
      case "zoomOut": return c.zoom(c.base().z / 1.05);
      case "zoomTo": return c.zoom(value, 0, 0, false);
      case "lookAt": {
        const v = c.base();
        return c.pan(value.fx - v.fx, value.fy - v.fy, false);
      }
      case "reset": { const had = c.view; c.original(); return had && say(c, "Original picture"); }
      case "panLeft": return c.pan(-0.03, 0);
      case "panRight": return c.pan(0.03, 0);
      case "panUp": return c.pan(0, -0.03);
      case "panDown": return c.pan(0, 0.03);
    }
  }

  // ---- choosing the video ----

  let lastScan = 0;
  function refresh(force) {
    const now = performance.now();
    if (force || now - lastScan > 3000) { videos = GBB.findVideos(); lastScan = now; }
    let best = null, top = 0;
    for (const v of videos) {
      let s = GBB.score(v);
      if (main?.video === v) s *= 1.2; // do not flip between two similar videos
      if (s > top) { top = s; best = v; }
    }
    for (const [v, c] of controllers) if (!v.isConnected) { c.destroy(); controllers.delete(v); if (main === c) main = null; }
    if (!best) { if (main && !GBB.score(main.video)) main = null; return main; }
    let c = controllers.get(best);
    if (!c) controllers.set(best, (c = new Controller(best)));
    if (main !== c) { main = c; }
    return main;
  }

  let loopTimer, lastRefresh = 0;
  async function loop() {
    if (stop.signal.aborted) return;
    if (!alive()) return destroy();
    let pause = 700;
    if (enabled() && !document.hidden) {
      const start = performance.now();
      if (start - lastRefresh > 700) {
        lastRefresh = start;
        // Full scans are rare, but do one right away for a video not seen before.
        const first = document.querySelector("video");
        refresh(!!first && !videos.includes(first));
        for (const c of controllers.values()) c.render();
      }
      if (main) {
        const t = performance.now();
        await main.step().catch(() => {});
        // Slow down a little on computers where reading a frame takes long.
        const cost = main.access === "ok" ? performance.now() - t : 0;
        if ((main.autoAllowed() || main.watchesSubs()) && (!main.video.paused || performance.now() < main.awake)) {
          pause = GBB.clamp(cost * 12, 120, 300);
        }
      }
    }
    clearTimeout(loopTimer);
    loopTimer = setTimeout(loop, pause);
  }

  // ---- keyboard ----

  const typing = (e) => {
    const el = e.composedPath()[0];
    if (!(el instanceof Element)) return false;
    if (el.isContentEditable || /^(TEXTAREA|SELECT)$/.test(el.tagName)) return true;
    return el.tagName === "INPUT" && !/^(button|checkbox|radio|range|submit|reset|color|file|image)$/i.test(el.type);
  };
  const REPEATS = /^(zoom|pan)/;

  on(window, "keydown", (e) => {
    if (e.altKey) armWheel(true);
    if (!enabled() || e.isComposing || !e.isTrusted) return;
    const combo = GBB.keyFromEvent(e);
    if (!combo) return;
    const action = Object.keys(settings.keys).find((a) => settings.keys[a] === combo);
    if (!action || typing(e)) return;
    const c = refresh(!main);
    if (!c) { if (!e.repeat) send({ type: "gbb:relay", action }); return; }
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat && !REPEATS.test(action)) return;
    act(c, action);
  }, { capture: true });

  // ---- Alt + scroll to zoom, Alt + drag to move ----

  const inside = (e) => {
    const p = main?.stage.measure()?.player;
    return p && e.clientX >= p.x && e.clientX <= p.x + p.w && e.clientY >= p.y && e.clientY <= p.y + p.h ? p : null;
  };

  let armed = false, usedAlt = false;
  const wheel = (e) => {
    if (!e.altKey || e.ctrlKey || !enabled()) return;
    const c = refresh(), p = inside(e);
    if (!c || !p) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    usedAlt = true;
    const delta = (e.deltaY || e.deltaX) * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
    c.zoom(c.base().z * Math.exp(-GBB.clamp(delta, -200, 200) * 0.0011),
      (e.clientX - p.x) / p.w - 0.5, (e.clientY - p.y) / p.h - 0.5, false);
  };
  // This listener blocks fast scrolling, so it only exists while Alt is held.
  function armWheel(yes) {
    if (armed === yes) return;
    armed = yes;
    if (yes) window.addEventListener("wheel", wheel, { capture: true, passive: false });
    else window.removeEventListener("wheel", wheel, { capture: true });
  }
  on(window, "keyup", (e) => {
    if (e.key !== "Alt") return;
    armWheel(false);
    if (usedAlt) e.preventDefault(); // stops Windows from focusing the browser menu
    usedAlt = false;
  }, { capture: true });
  on(window, "blur", () => armWheel(false));

  let drag = null, swallow = false;
  on(window, "pointerdown", (e) => {
    swallow = false;
    if (!e.altKey || e.button || !enabled() || !main?.view || !inside(e)) return;
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    swallow = usedAlt = true;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, { capture: true });
  for (const t of ["mousedown", "mouseup", "click"]) {
    on(window, t, (e) => {
      if (!swallow) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (t === "click") swallow = false;
    }, { capture: true });
  }
  for (const t of ["pointerup", "pointercancel"]) {
    on(window, t, (e) => { if (drag) { drag = null; e.stopImmediatePropagation(); } }, { capture: true });
  }

  let lastMove = 0;
  on(window, "pointermove", (e) => {
    if (!enabled()) return;
    if (drag && main?.g) {
      const g = main.g, k = main.base().z * g.fit;
      main.pan(-(e.clientX - drag.x) / (k * g.frame.w), -(e.clientY - drag.y) / (k * g.frame.h), false);
      drag.x = e.clientX; drag.y = e.clientY;
      e.stopImmediatePropagation();
      return;
    }
    armWheel(e.altKey);
    const now = performance.now();
    if (now - lastMove < 150 || !main || !e.isTrusted) return;
    lastMove = now;
    const p = inside(e);
    if (p) main.peek(e, p); else if (main.peeking) main.endPeek(500);
    if (settings.button === "never") return;
    const full = GBB.fullscreenElement();
    if (!p || p.w < 480 || p.h < 300 || (full && !GBB.holdsChildren(full))) return;
    if (settings.button === "always" || GBB.inFullscreen(main.video)) hud.wake(p, main.status());
  }, { capture: true, passive: true });

  // ---- page events ----

  on(document, "fullscreenchange", () => {
    hud.leave();
    refresh(true);
    for (const ms of [0, 80, 300, 800]) setTimeout(() => !stop.signal.aborted && controllers.forEach((c) => c.render()), ms);
  });
  on(window, "resize", () => controllers.forEach((c) => c.render()));
  for (const t of ["play", "loadedmetadata"]) {
    on(document, t, () => { if (enabled()) { refresh(true); clearTimeout(loopTimer); loop(); } }, { capture: true });
  }
  on(document, TAKEOVER, () => destroy());

  // ---- messages from the popup and the background ----

  const onMessage = (m, _sender, reply) => {
    if (m.type === "gbb:query") {
      if (!ready) return;
      const off = settings.offSites.includes(site);
      const c = off ? null : refresh(!main);
      if (c && !c.g) c.render();
      if (c) {
        send({ type: "gbb:status", id: m.id, score: GBB.score(c.video) || 1, ...c.status(),
          thumb: m.thumb && c.access === "ok" ? GBB.thumbnail(c.video) : "" });
      }
    } else if (m.type === "gbb:do") {
      const c = enabled() && refresh(!main);
      if (c) act(c, m.action, m.value);
    } else if (m.type === "gbb:ping") reply(true);
  };
  chrome.runtime.onMessage.addListener(onMessage);

  const reload = async () => {
    const before = settings;
    settings = await GBB.loadSettings();
    ready = true;
    if (!enabled()) { controllers.forEach((c) => c.destroy()); controllers.clear(); main = null; hud.sleep(); send({ type: "gbb:badge", zoom: 0 }); return; }
    if (before.auto !== settings.auto) controllers.forEach((c) => {
      c.paused = false;
      c.awake = performance.now() + 1500;
      if (!settings.auto && c.kind === "auto") c.set("none", null);
    });
    if (settings.button === "never") hud.sleep();
    controllers.forEach((c) => c.render(settings.smooth));
    if (main) hud.update(main.status());
  };
  const onStorage = (_changes, area) => { if (area === "sync") reload(); };
  chrome.storage.onChanged.addListener(onStorage);

  function destroy() {
    if (stop.signal.aborted) return;
    stop.abort();
    clearTimeout(loopTimer);
    armWheel(false);
    controllers.forEach((c) => c.destroy());
    controllers.clear();
    hud.destroy();
    try { chrome.runtime.onMessage.removeListener(onMessage); chrome.storage.onChanged.removeListener(onStorage); } catch { /* old version */ }
  }

  reload().then(loop);
})();
