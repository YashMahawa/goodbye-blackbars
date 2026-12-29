// Black bar detection. Pure functions, no DOM.
//
// Input is two small, squashed copies of one video frame:
//   rows: few columns, many rows  -> finds bars at the top and bottom
//   cols: many columns, few rows  -> finds bars at the left and right
// Each is { w, h, v } where v holds max(r, g, b) for every pixel.
(() => {
  const GBB = (globalThis.GBB = globalThis.GBB || {});

  const MAX_BLACK = 30;    // the brightest a "black" bar may be
  const NOISE = 14;        // compression noise allowed inside a bar
  const MIN_BAR = 0.012;   // thinner bars are not worth a zoom
  const SAME = 0.025;      // top and bottom bars this close are a pair
  const MIN_PICTURE = 0.25;
  const MAX_LETTERBOX = 0.2; // the bars of a 2.76:1 film, the widest there is, take 0.18

  GBB.toPlane = (image) => {
    const { data, width: w, height: h } = image;
    const v = new Uint8Array(w * h);
    for (let i = 0, p = 0; i < v.length; i++, p += 4) {
      v[i] = Math.max(data[p], data[p + 1], data[p + 2]);
    }
    return { w, h, v };
  };

  // View a plane as "lines" running parallel to the bars.
  const asLines = (plane, vertical) => vertical
    ? { n: plane.w, m: plane.h, at: (line, i) => plane.v[i * plane.w + line] }
    : { n: plane.h, m: plane.w, at: (line, i) => plane.v[line * plane.w + i] };

  const litShare = (L, line, threshold, from = 0, to = L.m) => {
    let lit = 0;
    for (let i = from; i < to; i++) if (L.at(line, i) > threshold) lit++;
    return lit / Math.max(1, to - from);
  };

  // Walk inwards from one side until the picture starts. The very ends of each
  // line are skipped, since players often have rounded corners.
  const scanEdge = (L, fromEnd) => {
    const from = Math.ceil(L.m * 0.03), to = L.m - from;
    const line = (d) => (fromEnd ? L.n - 1 - d : d);
    const skip = Math.max(1, Math.round(L.n * 0.004)); // encoders often leave a junk line at the very edge
    const sample = [];
    for (let i = from; i < to; i++) sample.push(L.at(line(skip), i));
    sample.sort((a, b) => a - b);
    const black = sample[sample.length >> 1];
    if (black > MAX_BLACK) return { depth: 0, threshold: MAX_BLACK + NOISE };
    const threshold = black + NOISE;
    let depth = skip;
    while (depth < L.n && litShare(L, line(depth), threshold, from, to) <= 0.03) depth++;
    if (depth === skip) return { depth: 0, threshold };
    // Compression smears specks of picture into the bar. The real edge is
    // where most of the line lights up, a little further in.
    const reach = Math.min(L.n, depth + Math.ceil(L.n * 0.025));
    let most = 0;
    for (let d = depth; d < reach; d++) most = Math.max(most, litShare(L, line(d), threshold + 6));
    if (most >= 0.2) while (depth < reach - 1 && litShare(L, line(depth), threshold + 6) < most * 0.7) depth++;
    return { depth, threshold };
  };

  // How much of the picture's width lights up right inside a possible edge.
  // Real bars end in one long straight line; dark scenes and text do not.
  const edgeStrength = (L, depth, fromEnd, threshold, from, to) => {
    const strip = Math.max(2, Math.ceil(L.n * 0.014));
    let lit = 0;
    for (let i = from; i < to; i++) {
      for (let d = depth; d < Math.min(L.n, depth + strip); d++) {
        if (L.at(fromEnd ? L.n - 1 - d : d, i) > threshold + 6) { lit++; break; }
      }
    }
    return lit / Math.max(1, to - from);
  };

  const bandLit = (L, a, b, threshold, from, to) => {
    let sum = 0;
    for (let l = a; l < b; l++) sum += litShare(L, l, threshold, from, to);
    return sum / Math.max(1, b - a);
  };

  const axis = (L, from, to) => {
    const A = scanEdge(L, false), B = scanEdge(L, true);
    if (A.depth >= L.n || B.depth >= L.n) return { dark: true };
    const a = A.depth / L.n, b = B.depth / L.n;
    const strongA = edgeStrength(L, A.depth, false, A.threshold, from, to) >= 0.5;
    const strongB = edgeStrength(L, B.depth, true, B.threshold, from, to) >= 0.5;
    const raw = { a, b };
    const long = Math.max(a, b);
    if (long < MIN_BAR) return { a: 0, b: 0, raw, sure: true, even: true };

    const pair = Math.abs(a - b) <= SAME && Math.min(a, b) >= MIN_BAR;
    const strong = { sure: strongA || strongB, clear: strongA && strongB };

    // One bar looks thinner. Something may be drawn on it: subtitles, a logo,
    // player buttons. Check whether the true edge mirrors the clean side.
    const cleanIsA = a > b;
    const clean = cleanIsA ? A : B;
    if (!(pair && Math.abs(a - b) <= 0.008) && (cleanIsA ? strongA : strongB)) {
      const mirror = clean.depth, end = cleanIsA; // other side is the end when A is clean
      const lo = end ? L.n - mirror : 0, hi = end ? L.n : mirror;
      const inside = edgeStrength(L, mirror, end, clean.threshold, from, to);
      const outer = Math.max(0, mirror - 3);
      const outside = litShare(L, end ? L.n - 1 - outer : outer, clean.threshold, from, to);
      const cluttered = bandLit(L, lo, hi, clean.threshold, from, to);
      // Next to a real pair the strip in question is thin. Text covers part of
      // its width, picture nearly all of it.
      if (inside >= 0.4 && outside < (pair ? 0.6 : 0.3) && cluttered < 0.2) {
        return { a: long, b: long, raw, ...strong, sure: true, even: true };
      }
    }
    if (pair) return { a, b, raw, ...strong, even: true };
    return { a: a < MIN_BAR ? 0 : a, b: b < MIN_BAR ? 0 : b, raw, sure: strongA && strongB, even: false };
  };

  // -> { state: "dark" | "full" | "bars", sure, even, crop: { t, r, b, l } }
  GBB.detect = (rows, cols) => {
    const R = asLines(rows, false), C = asLines(cols, true);
    const none = { t: 0, r: 0, b: 0, l: 0 };
    const left = scanEdge(C, false).depth / C.n, right = scanEdge(C, true).depth / C.n;
    const top = scanEdge(R, false).depth / R.n, bottom = scanEdge(R, true).depth / R.n;
    if (left >= 1 || top >= 1) return { state: "dark", sure: false, even: true, crop: none };
    const V = axis(R, Math.floor(left * R.m), Math.ceil((1 - right) * R.m));
    const H = axis(C, Math.floor(top * C.m), Math.ceil((1 - bottom) * C.m));
    if (V.dark || H.dark) return { state: "dark", sure: false, even: true, crop: none };
    const crop = { t: V.a, b: V.b, l: H.a, r: H.b };
    if (1 - crop.t - crop.b < MIN_PICTURE || 1 - crop.l - crop.r < MIN_PICTURE) {
      return { state: "dark", sure: false, even: true, crop: none };
    }
    const bars = crop.t + crop.b + crop.l + crop.r > 0;
    const found = { state: bars ? "bars" : "full", sure: V.sure && H.sure, even: V.even && H.even, crop };
    // Dark walls at the sides of a letterboxed shot look like uneven side bars.
    // The bars above and below still count if both have a long straight edge.
    if (V.clear && !(found.sure && found.even) && Math.max(V.a, V.b) <= MAX_LETTERBOX && 1 - crop.l - crop.r >= 0.5) {
      found.letterbox = { t: V.a, r: 0, b: V.b, l: 0 };
    }
    return found;
  };

  // True when real picture (not just subtitles or a logo) shows up in an area
  // the crop is hiding, so the crop has to open up at once.
  GBB.hidesPicture = (rows, cols, crop) => {
    const T = MAX_BLACK + NOISE;
    const side = (L, share, fromEnd, from, to) => {
      const depth = Math.floor(share * L.n) - 1;
      if (depth < 3) return false;
      let busy = 0;
      for (let d = 0; d < depth; d++) {
        if (litShare(L, fromEnd ? L.n - 1 - d : d, T, from, to) >= 0.25) busy++;
      }
      return busy / depth >= 0.35;
    };
    const R = asLines(rows, false), C = asLines(cols, true);
    return side(R, crop.t, false, 0, R.m) || side(R, crop.b, true, 0, R.m) ||
      side(C, crop.l, false, 0, C.m) || side(C, crop.r, true, 0, C.m);
  };

  GBB.sameCrop = (a, b, tolerance = 0.012) => !!a && !!b &&
    ["t", "r", "b", "l"].every((k) => Math.abs(a[k] - b[k]) <= tolerance);

  // Black on all four sides: a small video in a black frame, or a studio logo
  // or title card in the middle of the screen. One frame cannot tell which.
  GBB.isBoxed = (c) => Math.min(c.t, c.r, c.b, c.l) > 0;
  // No side bigger than before. `a` already differs from `b`, so one is smaller.
  const smaller = (a, b) => ["t", "r", "b", "l"].every((k) => a[k] <= b[k] + 0.004);
  const tooSmall = (c) => 1 - c.t - c.b < 0.5 || 1 - c.l - c.r < 0.5;

  // Decides over time when to change the crop. Slow to crop in, fast to open up.
  GBB.AutoCrop = class {
    constructor(limits = {}) {
      this.minHits = limits.minHits || 4;
      this.minTime = limits.minTime ?? 450;
      this.boxedTime = limits.boxedTime ?? 6000; // logos are gone by then
      this.letterboxTime = limits.letterboxTime ?? 1200; // sides unclear, so look a little longer
      this.known = [];
      this.reset();
    }
    reset(forget = true) {
      this.crop = null; // null: nothing learned yet
      this.next = null;
      this.shrinking = 0; // readings in a row with smaller bars than the crop
      if (forget) this.known = [];
    }
    isKnown(crop) { return this.known.some((k) => GBB.sameCrop(k, crop)); }
    // Feed one detection. Returns true when this.crop changed.
    feed(found, hidesPicture, now) {
      const current = this.crop;
      const partly = !(found.sure && found.even) && !!found.letterbox && found.state !== "dark" && !hidesPicture;
      if (partly) found = { state: "bars", sure: true, even: true, crop: found.letterbox };
      const boxed = GBB.isBoxed(found.crop);
      const usable = found.sure && found.even && found.state !== "dark" && !(boxed && tooSmall(found.crop));
      if (current && hidesPicture) {
        // The new shape if we can see it, else the whole frame. Never keep hiding picture.
        const opened = usable && !boxed ? found.crop : { t: 0, r: 0, b: 0, l: 0 };
        this.crop = opened;
        this.next = null;
        return !GBB.sameCrop(current, opened);
      }
      if (!usable) {
        if (this.next && now - this.next.last > 3000) this.next = null;
        return false;
      }
      if (current && GBB.sameCrop(current, found.crop)) { this.next = null; this.shrinking = 0; return false; }
      // Bars that slowly open never look the same twice. Follow them instead of
      // waiting for them to settle, or the crop hides picture all the while.
      if (current && !partly && smaller(found.crop, current)) {
        if (++this.shrinking >= 2) { this.crop = found.crop; this.next = null; return true; }
      } else this.shrinking = 0;
      if (!this.next || !GBB.sameCrop(this.next.crop, found.crop)) {
        this.next = { crop: found.crop, hits: 0, first: now, last: now };
      }
      this.next.hits++;
      this.next.last = now;
      const known = this.isKnown(found.crop);
      const enough = known ? this.next.hits >= 2
        : this.next.hits >= this.minHits && now - this.next.first >= (boxed ? this.boxedTime : partly ? this.letterboxTime : this.minTime);
      if (!enough) return false;
      this.crop = this.next.crop;
      this.next = null;
      if (!known) { this.known.push(this.crop); if (this.known.length > 6) this.known.shift(); }
      return true;
    }
  };

  // ---- subtitles that are part of the picture and sit in the bottom bar ----

  // Looks for a line or two of text in a small copy of the bar. -> where it
  // is, as shares of the bar's width and height, or null. Text is bright and
  // thin on black, near the middle. Logos in a corner and solid shapes are not.
  GBB.findText = ({ w, h, v }) => {
    const BRIGHT = 110;
    let dark = 0, lit = 0, top = -1, bottom = -1, runs = 0, rows = 0;
    const columns = new Uint8Array(w);
    for (let y = 0; y < h; y++) {
      let on = false, inRow = 0, count = 0;
      for (let x = 0; x < w; x++) {
        const p = v[y * w + x];
        if (p <= MAX_BLACK + NOISE) dark++;
        if (p > BRIGHT) { inRow++; columns[x] = 1; if (!on) count++; on = true; } else on = false;
      }
      if (!inRow) continue;
      if (inRow > w * 0.6) return null; // the picture itself
      if (top < 0) top = y;
      bottom = y;
      lit += inRow; runs += count; rows++;
    }
    if (rows < 3 || dark < w * h * 0.5) return null;
    const left = columns.indexOf(1), right = columns.lastIndexOf(1) + 1;
    const wide = right - left, share = lit / (wide * rows);
    if (wide < w * 0.03 || Math.abs((left + right) / 2 / w - 0.5) > 0.12) return null;
    if (runs / rows < 2.5 || share > 0.7) return null;
    return { l: left / w, r: right / w, t: top / h, b: (bottom + 1) / h };
  };

  // Remembers how much room the subtitles need. Rolling credits move, so text
  // has to stand still for three looks. The room stays through pauses in the
  // dialogue and only ever grows, so the picture does not jump with every line.
  GBB.SubtitleWatch = class {
    constructor(hold = 60000) { this.hold = hold; this.reset(); }
    reset() { this.keep = null; this.last = null; this.hits = 0; this.seen = 0; }
    // bar: height of the bottom bar. Returns true when this.keep changed.
    feed(text, bar, now) {
      const same = text && this.last && ["l", "r", "t", "b"].every((k) => Math.abs(text[k] - this.last[k]) < 0.05);
      this.hits = !text ? 0 : same ? this.hits + 1 : 1;
      this.last = text;
      if (this.hits < 3) {
        if (!this.keep || now - this.seen < this.hold) return false;
        this.keep = null;
        return true;
      }
      this.seen = now;
      const bottom = 1 - bar + bar * text.b, half = Math.max(0.5 - text.l, text.r - 0.5);
      if (this.keep && bottom <= this.keep.bottom + 0.004 && half <= this.keep.half + 0.01) return false;
      this.keep = { bottom: Math.max(bottom, this.keep?.bottom || 0), half: Math.max(half, this.keep?.half || 0) };
      return true;
    }
  };

  if (typeof module !== "undefined") module.exports = GBB;
})();
