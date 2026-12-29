// Zoom maths. Pure functions, no DOM.
//
// A view is { z, fx, fy }: z is the zoom, where 1 shows the whole frame as
// large as it fits in the player, and fx, fy (0..1) is the point of the frame
// that sits in the middle of the player. A stretched view also has sx, how much
// wider than normal the picture is drawn (below 1: taller).
(() => {
  const GBB = (globalThis.GBB = globalThis.GBB || {});
  GBB.MAX_ZOOM = 5;

  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  GBB.clamp = clamp;

  // Share of the frame's width and height that fits in the player at zoom z.
  GBB.visible = (z, frame, player, sx = 1) => {
    const k = Math.min(player / frame, 1) * z; // px per unit, player height = 1
    return { w: player / (k * sx * frame), h: 1 / k };
  };

  const hold = (f, s) => (s >= 1 ? 0.5 : clamp(f, s / 2, 1 - s / 2));
  GBB.clampView = (view, frame, player, minZoom = 1) => {
    const z = clamp(view.z, minZoom, GBB.MAX_ZOOM);
    const see = GBB.visible(z, frame, player, view.sx);
    return { z, fx: hold(view.fx, see.w), fy: hold(view.fy, see.h), ...(view.sx && { sx: view.sx }) };
  };

  // The view that gets rid of the bars around `crop`.
  // frame and player are width / height. Returns null if nothing would change.
  // keep: subtitles in the bottom bar that must stay in view, { bottom, half }:
  // where they end, and how far they reach from the middle to either side.
  GBB.cropView = (crop, frame, player, { fill = "fill", limit = Infinity, keep = null } = {}) => {
    const c = crop || { t: 0, r: 0, b: 0, l: 0 };
    // Trim a hair more so no dark line is left along a soft edge.
    const trim = (x) => (x > 0 ? x + 0.0025 : 0);
    const t = trim(c.t), r = trim(c.r), l = trim(c.l);
    let b = trim(c.b);
    const text = keep && keep.bottom > 1 - b ? Math.min(1, keep.bottom + 0.012) : 0;
    if (text) b = 1 - text;
    const w = frame * (1 - l - r), h = 1 - t - b;
    const fit = Math.min(player / frame, 1);
    const cover = Math.max(player / w, 1 / h) / fit;
    const contain = Math.min(player / w, 1 / h) / fit;
    let z = fill === "whole" || cover > limit ? contain : cover, sx;
    if (fill === "stretch") {
      const pull = player / w * h; // width against height
      if (Math.max(pull, 1 / pull) <= limit) { sx = pull; z = 1 / h / fit; }
    }
    // Long lines must not be cut at the sides either.
    if (text && !sx) z = Math.min(z, Math.max(1, player / (fit * frame * Math.min(1, 2 * keep.half + 0.03))));
    z = clamp(z, 1, GBB.MAX_ZOOM);
    const view = { z, fx: l + (1 - l - r) / 2, fy: t + (1 - t - b) / 2 };
    if (sx && Math.abs(sx - 1) > 0.01) view.sx = sx;
    const see = GBB.visible(z, frame, player, view.sx);
    if (text) view.fy = hold(Math.max(view.fy, text - see.h / 2), see.h);
    if (!l && !r && see.w >= 1) view.fx = 0.5;
    if (!t && !b && see.h >= 1) view.fy = 0.5;
    if (z < 1.008 && !view.sx && Math.abs(view.fx - 0.5) < 0.01 && Math.abs(view.fy - 0.5) < 0.01) return null;
    return view;
  };

  GBB.shapeCrop = (ratio, frame) => {
    const tb = ratio > frame ? (1 - frame / ratio) / 2 : 0;
    const lr = ratio < frame ? (1 - ratio / frame) / 2 : 0;
    return { t: tb, r: lr, b: tb, l: lr };
  };

  // Zoom while the frame point under (px, py) stays put. px, py are measured
  // from the middle of the player, as a share of the player's size.
  GBB.zoomAt = (view, z, px, py, frame, player, minZoom = 1) => {
    const before = GBB.visible(view.z, frame, player, view.sx);
    const target = clamp(z, minZoom, GBB.MAX_ZOOM);
    const after = GBB.visible(target, frame, player, view.sx);
    return GBB.clampView({
      ...view,
      z: target,
      fx: view.fx + px * (before.w - after.w),
      fy: view.fy + py * (before.h - after.h),
    }, frame, player, minZoom);
  };

  if (typeof module !== "undefined") module.exports = GBB;
})();
