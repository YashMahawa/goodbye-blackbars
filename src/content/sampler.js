// Reads small copies of the current video frame.
(() => {
  const GBB = globalThis.GBB;
  const canvas = (w, h, options) => new OffscreenCanvas(w, h).getContext("2d", { alpha: false, ...options });
  let small, reader;
  const TEXT = { w: 480, h: 48 }; // the bottom bar, to look for subtitles

  // Shrink on the graphics card first, then read back only the small copy.
  // Reading the video directly copies every full frame and makes 4K stutter.
  // bar: share of the height taken by a bottom bar to read as a third plane.
  GBB.planesFrom = async (source, sx, sy, sw, sh, bar = 0) => {
    const H = Math.min(540, Math.max(90, Math.round(sh))), W = Math.min(960, Math.max(160, Math.round(sw)));
    const w = Math.max(TEXT.w, W), h = H + 36 + TEXT.h;
    if (!small || small.canvas.width !== w || small.canvas.height !== h) {
      small = canvas(w, h, { willReadFrequently: false });
      reader = canvas(w, h, { willReadFrequently: true });
    }
    const from = small, to = reader;
    from.drawImage(source, sx, sy, sw, sh, 0, 0, 64, H);
    from.drawImage(source, sx, sy, sw, sh, 0, H, W, 36);
    // Start a little below the picture, whose edge is often soft.
    if (bar) from.drawImage(source, sx, sy + sh * (1 - bar * 0.96), sw, sh * bar * 0.96, 0, H + 36, TEXT.w, TEXT.h);
    const copy = await createImageBitmap(from.canvas);
    to.drawImage(copy, 0, 0);
    copy.close();
    const planes = [GBB.toPlane(to.getImageData(0, 0, 64, H)), GBB.toPlane(to.getImageData(0, H, W, 36))];
    if (bar) planes.push(GBB.toPlane(to.getImageData(0, H + 36, TEXT.w, TEXT.h)));
    return planes;
  };

  // "ok" with planes, "wait" when there is no frame yet, or "locked" when the
  // browser refuses to let extensions read this video.
  GBB.sample = async (video, bar) => {
    if (video.readyState < 2 || !video.videoWidth) return { state: "wait" };
    try {
      const planes = await GBB.planesFrom(video, 0, 0, video.videoWidth, video.videoHeight, bar);
      const empty = !!video.mediaKeys && planes.every((p) => p.v.every((x) => x === 0));
      return { state: "ok", planes, empty };
    } catch (e) {
      small = reader = null; // a canvas that touched a locked video stays locked
      return { state: e.name === "SecurityError" ? "locked" : "wait" };
    }
  };

  GBB.thumbnail = (video) => {
    try {
      const w = 320, h = Math.max(2, Math.round((w * video.videoHeight) / video.videoWidth));
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      c.getContext("2d").drawImage(video, 0, 0, w, h);
      return c.toDataURL("image/jpeg", 0.6);
    } catch { return ""; }
  };
})();
