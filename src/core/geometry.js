// Zoom maths. Pure functions, no DOM.
//
// A view is { z, fx, fy }: z is the zoom, where 1 shows the whole frame as
// large as it fits in the player, and fx, fy (0..1) is the point of the frame
// that sits in the middle of the player.
(() => {
  const GBB = (globalThis.GBB = globalThis.GBB || {});
  GBB.MAX_ZOOM = 5;

  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  GBB.clamp = clamp;

  // Share of the frame's width and height that fits in the player at zoom z.
  GBB.visible = (z, frame, player) => {
    const k = Math.min(player / frame, 1) * z; // px per unit, player height = 1
    return { w: player / (k * frame), h: 1 / k };
  };

  GBB.clampView = (view, frame, player, minZoom = 1) => {
    const z = clamp(view.z, minZoom, GBB.MAX_ZOOM);
    const see = GBB.visible(z, frame, player);
    const hold = (f, s) => (s >= 1 ? 0.5 : clamp(f, s / 2, 1 - s / 2));
    return { z, fx: hold(view.fx, see.w), fy: hold(view.fy, see.h) };
  };

  // The view that gets rid of the bars around `crop`.
  // frame and player are width / height. Returns null if nothing would change.
  GBB.cropView = (crop, frame, player, { fill = "fill", limit = Infinity } = {}) => {
    const c = crop || { t: 0, r: 0, b: 0, l: 0 };
    // Trim a hair more so no dark line is left along a soft edge.
    const trim = (x) => (x > 0 ? x + 0.0025 : 0);
    const t = trim(c.t), r = trim(c.r), b = trim(c.b), l = trim(c.l);
    const w = frame * (1 - l - r), h = 1 - t - b;
    const fit = Math.min(player / frame, 1);
    const cover = Math.max(player / w, 1 / h) / fit;
    const contain = Math.min(player / w, 1 / h) / fit;
    let z = fill === "whole" || cover > limit ? contain : cover;
    z = clamp(z, 1, GBB.MAX_ZOOM);
    const view = { z, fx: l + (1 - l - r) / 2, fy: t + (1 - t - b) / 2 };
    const see = GBB.visible(z, frame, player);
    if (!l && !r && see.w >= 1) view.fx = 0.5;
    if (!t && !b && see.h >= 1) view.fy = 0.5;
    if (z < 1.008 && Math.abs(view.fx - 0.5) < 0.01 && Math.abs(view.fy - 0.5) < 0.01) return null;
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
    const before = GBB.visible(view.z, frame, player);
    const target = clamp(z, minZoom, GBB.MAX_ZOOM);
    const after = GBB.visible(target, frame, player);
    return GBB.clampView({
      z: target,
      fx: view.fx + px * (before.w - after.w),
      fy: view.fy + py * (before.h - after.h),
    }, frame, player, minZoom);
  };

  if (typeof module !== "undefined") module.exports = GBB;
})();
