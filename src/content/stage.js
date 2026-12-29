// Measures a video on the page and applies a view to it.
//
// Two ways to zoom, both of which leave the site's own styles alone:
//   move: the separate CSS properties `scale` and `translate`, which stack
//         with whatever `transform` the site uses, plus a clip to the player.
//   box:  `object-view-box`, for videos with the browser's own controls. It
//         crops the picture inside the element, so the controls stay put.
//         Firefox does not have it. There such videos are moved too, and
//         main.js opens the picture up when you reach for the controls.
(() => {
  const GBB = globalThis.GBB;
  const OURS = ["scale", "translate", "clip-path", "object-view-box", "object-fit", "transition"];
  const HAS_BOX = CSS.supports("object-view-box", "inset(1%)");
  const px = (s) => parseFloat(s) || 0;

  GBB.Stage = class {
    constructor(video) {
      this.video = video;
      // Firefox stops the old copy of an extension without letting it tidy up.
      // Nobody else sets these two as important, so they are leftovers.
      if (["scale", "translate"].every((p) => video.style.getPropertyPriority(p))) {
        for (const p of OURS) if (video.style.getPropertyPriority(p)) video.style.removeProperty(p);
        video.style.removeProperty("transition");
      }
      this.saved = null;
      this.written = {};
      this.observer = new MutationObserver(() => this.onSiteChange?.());
    }

    // Where things are now, with our own zoom taken out of the numbers.
    measure() {
      const v = this.video, cs = getComputedStyle(v), r = v.getBoundingClientRect();
      if (!r.width || !r.height || !v.videoWidth) return null;
      const [sx, sy = sx] = cs.scale === "none" ? [1] : cs.scale.split(" ").map(px);
      const move = cs.translate === "none" ? [0, 0] : cs.translate.split(" ").map(px);
      const m = cs.transform === "none" ? new DOMMatrix() : new DOMMatrix(cs.transform);
      const [ox, oy] = cs.transformOrigin.split(" ").map(px);
      const lw = v.offsetWidth, lh = v.offsetHeight;
      if (!sx || !sy || !lw || !lh) return null;

      // Zoom applied by the page around the video (rare, usually 1).
      const siteW = Math.abs(m.a) * lw + Math.abs(m.c) * lh;
      let k = r.width / (sx * siteW);
      if (!(k > 0) || Math.abs(k - 1) < 0.004) k = 1;

      const tx = (move[0] || 0) * k, ty = (move[1] || 0) * k;
      const dx = lw / 2 - ox, dy = lh / 2 - oy;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const o = {
        x: cx - tx - sx * k * (m.a * dx + m.c * dy + m.e),
        y: cy - ty - sy * k * (m.b * dx + m.d * dy + m.f),
      };
      const base = { x: o.x + (r.left - o.x - tx) / sx, y: o.y + (r.top - o.y - ty) / sy, w: r.width / sx, h: r.height / sy };

      const full = GBB.fullscreenElement();
      const native = v.controls || full === v; // the browser's own player
      const box = native && HAS_BOX;
      const fullscreen = GBB.inFullscreen(v);
      const player = native ? base : fullscreen ? { x: 0, y: 0, w: innerWidth, h: innerHeight } : this.findPlayer(base);

      // Where the frame itself sits inside the element.
      const fitCss = native ? "contain" : cs.objectFit;
      const natural = v.videoWidth / v.videoHeight;
      let w = base.w, h = base.h;
      const cover = fitCss === "cover";
      if (fitCss !== "fill") {
        const wide = base.w / base.h > natural;
        if (cover ? !wide : wide) w = base.h * natural; else h = base.w / natural;
      }
      const pos = cs.objectPosition.split(" ").map((p) => (p.endsWith("%") ? px(p) / 100 : 0.5));
      const frame = {
        x: base.x + (base.w - w) * (native ? 0.5 : pos[0]), y: base.y + (base.h - h) * (native ? 0.5 : pos[1] ?? 0.5), w, h,
      };
      const fit = Math.min(player.w / frame.w, player.h / frame.h);
      return {
        base, player, frame, o, k, native, box, fullscreen, fit,
        // The site's own flip or scale, needed to clip in the video's coordinates.
        flip: !m.b && !m.c && m.a && m.d ? { x: m.a, y: m.d } : null,
        aspect: frame.w / frame.h,
        playerAspect: player.w / player.h,
        // A site that already crops cannot be zoomed out further than it does.
        minZoom: cover && !native ? Math.max(1, 1 / fit) : 1,
      };
    }

    // The black box around the video. Sites often size the video to its
    // picture and draw the bars themselves with a larger parent.
    findPlayer(base) {
      let player = base;
      let node = GBB.parentOf(this.video);
      for (let i = 0; node && node !== document.body && node !== document.documentElement && i < 8; i++, node = GBB.parentOf(node)) {
        const r = node.getBoundingClientRect();
        if (r.width < base.w - 2 || r.height < base.h - 2) continue;
        const sameW = Math.abs(r.width - base.w) <= 3, sameH = Math.abs(r.height - base.h) <= 3;
        if (!sameW && !sameH) break;
        const centred = Math.abs(r.left + r.width / 2 - base.x - base.w / 2) <= 3 &&
          Math.abs(r.top + r.height / 2 - base.y - base.h / 2) <= 3;
        if (!centred) break;
        const cs = getComputedStyle(node);
        const c = (cs.backgroundColor.match(/[\d.]+/g) || []).map(Number);
        const dark = c.length >= 3 && (c[3] ?? 1) > 0.9 && Math.max(c[0], c[1], c[2]) < 40;
        if (dark || /hidden|clip/.test(cs.overflowX + cs.overflowY)) {
          player = { x: r.left, y: r.top, w: r.width, h: r.height };
        }
      }
      return player;
    }

    // What the site shows without us, as a view.
    nativeView(g) { return { z: Math.max(1 / g.fit, 0.01), fx: 0.5, fy: 0.5 }; }

    apply(view, g, animate) {
      if (!view || !g) return this.clear(animate);
      const css = {};
      if (g.box) {
        const see = GBB.visible(view.z, g.aspect, g.playerAspect, view.sx);
        const cut = (f, s) => {
          const a = GBB.clamp(f - s / 2, 0, 1), b = GBB.clamp(1 - f - s / 2, 0, 1);
          return [a * 100, b * 100];
        };
        const [l, r] = cut(view.fx, see.w), [t, b] = cut(view.fy, see.h);
        css["object-view-box"] = `inset(${[t, r, b, l].map((n) => n.toFixed(3) + "%").join(" ")})`;
        css["object-fit"] = view.sx ? "fill" : "contain";
      } else {
        const Sy = view.z * g.fit, Sx = Sy * (view.sx || 1);
        const f = { x: g.frame.x + view.fx * g.frame.w, y: g.frame.y + view.fy * g.frame.h };
        const c = { x: g.player.x + g.player.w / 2, y: g.player.y + g.player.h / 2 };
        const T = { x: c.x - g.o.x - Sx * (f.x - g.o.x), y: c.y - g.o.y - Sy * (f.y - g.o.y) };
        if (g.native) css["object-fit"] = "contain";
        css.scale = Sy.toFixed(5);
        if (view.sx) css.scale = `${Sx.toFixed(5)} ${css.scale}`;
        css.translate = `${(T.x / g.k).toFixed(2)}px ${(T.y / g.k).toFixed(2)}px`;
        if (!g.fullscreen && g.flip) {
          const back = (edge, o, t, S) => o + (edge - o - t) / S;
          const cut = [
            back(g.player.y, g.o.y, T.y, Sy) - g.base.y,
            g.base.x + g.base.w - back(g.player.x + g.player.w, g.o.x, T.x, Sx),
            g.base.y + g.base.h - back(g.player.y + g.player.h, g.o.y, T.y, Sy),
            back(g.player.x, g.o.x, T.x, Sx) - g.base.x,
          ];
          if (g.flip.x < 0) [cut[1], cut[3]] = [cut[3], cut[1]];
          if (g.flip.y < 0) [cut[0], cut[2]] = [cut[2], cut[0]];
          const size = [g.flip.y, g.flip.x, g.flip.y, g.flip.x].map((n) => Math.abs(n) * g.k);
          css["clip-path"] = `inset(${cut.map((n, i) => Math.max(0, n / size[i]).toFixed(2) + "px").join(" ")})`;
        }
      }
      this.write(css, animate);
    }

    // True when the page already shows exactly this. Tiny rounding differences
    // are ignored so a running animation is not cut short.
    alreadyShown(css) {
      const style = this.video.style;
      const numbers = (s) => (s.match(/-?[\d.]+/g) || []).map(Number);
      return OURS.every((p) => {
        if (p === "transition") return true;
        if (!(p in css)) return !(p in this.written);
        if (!(p in this.written) || !style.getPropertyValue(p) || style.getPropertyPriority(p) !== "important") return false;
        const a = numbers(css[p]), b = numbers(this.written[p]);
        const slack = p === "scale" ? 0.0008 : p === "object-view-box" ? 0.02 : 0.4;
        return a.length === b.length && a.every((n, i) => Math.abs(n - b[i]) <= slack);
      });
    }

    write(css, animate) {
      clearTimeout(this.cleaner);
      this.leaving = false;
      if (this.saved && this.alreadyShown(css)) return;
      const style = this.video.style;
      this.saved ||= Object.fromEntries(OURS.map((p) => [p, [style.getPropertyValue(p), style.getPropertyPriority(p)]]));
      const ease = ["scale", "translate", "clip-path", "object-view-box"].map((p) => `${p} .22s cubic-bezier(.2,.8,.2,1)`).join(",");
      css.transition = animate ? ease : "none";
      for (const p of OURS) {
        if (p in css) style.setProperty(p, css[p], "important");
        else this.restore(p);
      }
      this.written = css;
      this.watch();
    }

    restore(p) {
      const [value, priority] = this.saved[p];
      if (value) this.video.style.setProperty(p, value, priority);
      else this.video.style.removeProperty(p);
    }

    clear(animate) {
      if (!this.saved || (animate && this.leaving)) return;
      clearTimeout(this.cleaner);
      this.leaving = false;
      const finish = () => {
        this.observer.disconnect();
        if (!this.saved) return;
        for (const p of OURS) this.restore(p);
        this.saved = null;
        this.written = {};
      };
      if (!animate || !this.written.scale) return finish();
      this.write({ scale: "1", translate: "0px 0px", ...(this.written["clip-path"] && { "clip-path": "inset(0px 0px 0px 0px)" }) }, true);
      this.leaving = true;
      this.cleaner = setTimeout(() => { this.leaving = false; finish(); }, 260);
    }

    // Some players rewrite the style attribute. Notice, and put ours back.
    watch() {
      this.observer.disconnect();
      this.observer.observe(this.video, { attributes: true, attributeFilter: ["style", "class", "controls"] });
    }

    destroy() { this.clear(false); this.observer.disconnect(); }
  };
})();
