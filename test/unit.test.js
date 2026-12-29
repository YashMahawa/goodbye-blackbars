const test = require("node:test");
const assert = require("node:assert/strict");
require("../src/core/settings.js");
require("../src/core/detect.js");
const GBB = require("../src/core/geometry.js");

// Paint a fake frame with fn(x, y) -> brightness, x and y in 0..1.
let seed = 1;
const noise = (n) => { seed = (seed * 16807) % 2147483647; return (seed % (n + 1)); };
const plane = (w, h, fn) => {
  const v = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) v[y * w + x] = fn((x + 0.5) / w, (y + 0.5) / h);
  return { w, h, v };
};
const frame = (fn) => [plane(64, 540, fn), plane(960, 36, fn)];
const picture = (x, y) => 90 + 70 * Math.sin(x * 17 + y * 9) + noise(20);
const inBars = (t, r, b, l, inner = picture, black = 2) => (x, y) =>
  y < t || y >= 1 - b || x < l || x >= 1 - r ? black + noise(5) : inner(x, y);
const near = (a, b, tol = 0.006) => assert.ok(Math.abs(a - b) <= tol, `${a} is not close to ${b}`);

test("finds letterbox bars", () => {
  const d = GBB.detect(...frame(inBars(0.128, 0, 0.128, 0)));
  assert.equal(d.state, "bars"); assert.ok(d.sure && d.even);
  near(d.crop.t, 0.128); near(d.crop.b, 0.128); assert.equal(d.crop.l, 0); assert.equal(d.crop.r, 0);
});
test("finds pillarbox and window-box bars", () => {
  let d = GBB.detect(...frame(inBars(0, 0.125, 0, 0.125)));
  assert.equal(d.state, "bars"); near(d.crop.l, 0.125); near(d.crop.r, 0.125); assert.equal(d.crop.t, 0);
  d = GBB.detect(...frame(inBars(0.1, 0.125, 0.1, 0.125)));
  assert.ok(d.sure); near(d.crop.l, 0.125); near(d.crop.t, 0.1);
});
test("finds bars that are dark grey, not pure black", () => {
  const d = GBB.detect(...frame(inBars(0.13, 0, 0.13, 0, picture, 17)));
  assert.ok(d.sure); near(d.crop.t, 0.13);
});
test("a full frame has no bars", () => assert.equal(GBB.detect(...frame(picture)).state, "full"));
test("a black frame gives no answer", () => assert.equal(GBB.detect(...frame(() => noise(4))).state, "dark"));
test("subtitles inside the bottom bar do not hide it", () => {
  const base = inBars(0.128, 0, 0.128, 0);
  const text = (x, y) => (y > 0.91 && y < 0.95 && x > 0.3 && x < 0.7 && Math.floor(x * 200) % 3 === 0 ? 235 : base(x, y));
  const planes = frame(text), d = GBB.detect(...planes);
  assert.ok(d.sure && d.even); near(d.crop.b, 0.128, 0.01);
  assert.equal(GBB.hidesPicture(...planes, d.crop), false);
});
test("subtitles at the very edge and rounded corners do not hide a bar", () => {
  const base = inBars(0.128, 0, 0.128, 0);
  const d = GBB.detect(...frame((x, y) =>
    (x < 0.02 || x > 0.98) && (y < 0.03 || y > 0.97) ? 240
      : y > 0.94 && x > 0.25 && x < 0.75 && Math.floor(x * 200) % 3 === 0 ? 235 : base(x, y)));
  assert.ok(d.sure && d.even); near(d.crop.t, 0.128); near(d.crop.b, 0.128);
});
test("a junk line at the very edge does not hide a bar", () => {
  const base = inBars(0.128, 0, 0.128, 0);
  const d = GBB.detect(...frame((x, y) => (y < 0.0018 ? 120 : base(x, y))));
  assert.ok(d.sure); near(d.crop.t, 0.128);
});
test("compression specks next to the picture do not shrink the bar", () => {
  const base = inBars(0.128, 0, 0.128, 0);
  const d = GBB.detect(...frame((x, y) => (y > 0.108 && y < 0.128 && Math.floor(x * 64) % 8 === 0 ? 70 : base(x, y))));
  assert.ok(d.sure && d.even); near(d.crop.t, 0.128);
});
test("dark scenes and title cards are never certain", () => {
  const moon = (x, y) => (Math.hypot(x - 0.5, y - 0.5) < 0.12 ? 220 : 3 + noise(5));
  assert.equal(GBB.detect(...frame(moon)).sure, false);
  const title = (x, y) => (y > 0.45 && y < 0.55 && x > 0.35 && x < 0.65 && Math.floor(x * 150) % 3 === 0 ? 240 : 2 + noise(4));
  assert.equal(GBB.detect(...frame(title)).sure, false);
  const horizon = (x, y) => (y > 0.3 && y < 0.95 ? picture(x, y) : 4);
  assert.equal(GBB.detect(...frame(horizon)).even, false);
});
test("notices picture behind a crop, but not a small logo", () => {
  const crop = { t: 0.128, r: 0, b: 0.128, l: 0 };
  assert.equal(GBB.hidesPicture(...frame(picture), crop), true);
  assert.equal(GBB.hidesPicture(...frame(inBars(0.128, 0, 0.128, 0)), crop), false);
  const base = inBars(0.128, 0, 0.128, 0);
  assert.equal(GBB.hidesPicture(...frame((x, y) => (x > 0.88 && y < 0.08 ? 230 : base(x, y))), crop), false);
});

test("auto-crop: slow in, instant out, quick for shapes it knows", () => {
  const auto = new GBB.AutoCrop();
  const boxed = { state: "bars", sure: true, even: true, crop: { t: 0.128, r: 0, b: 0.128, l: 0 } };
  const full = { state: "full", sure: true, even: true, crop: { t: 0, r: 0, b: 0, l: 0 } };
  const dark = { state: "dark", sure: false, even: true, crop: full.crop };
  let t = 0; const feed = (d, hides = false) => auto.feed(d, hides, (t += 160));
  assert.equal(feed(boxed), false); assert.equal(feed(boxed), false); assert.equal(feed(dark), false);
  assert.equal(feed(boxed), false); assert.equal(feed(boxed), true);
  for (let i = 0; i < 40; i++) assert.equal(feed(dark), false);
  near(auto.crop.t, 0.128);
  assert.equal(feed(full, true), true); assert.equal(auto.crop.t, 0);
  assert.equal(feed(boxed), false); assert.equal(feed(boxed), true);
});
test("auto-crop ignores one-off and lopsided readings", () => {
  const auto = new GBB.AutoCrop();
  for (let i = 0; i < 20; i++) {
    auto.feed({ state: "bars", sure: true, even: true, crop: { t: 0.05 + i * 0.02, r: 0, b: 0.05 + i * 0.02, l: 0 } }, false, i * 200);
    auto.feed({ state: "bars", sure: true, even: false, crop: { t: 0.3, r: 0, b: 0, l: 0 } }, false, i * 200 + 100);
  }
  assert.equal(auto.crop, null);
});

test("crop view fills the screen, or keeps the whole picture", () => {
  const crop = GBB.shapeCrop(2.39, 16 / 9);
  const v = GBB.cropView(crop, 16 / 9, 16 / 9);
  near(v.z, 2.39 / (16 / 9), 0.02); assert.equal(v.fx, 0.5);
  assert.equal(GBB.cropView(crop, 16 / 9, 16 / 9, { fill: "whole" }), null);
  near(GBB.cropView(crop, 16 / 9, 21 / 9, { fill: "whole" }).z, 1.313, 0.03);
  near(GBB.cropView(null, 2.39, 16 / 9).z, 1.344, 0.01);
});
test("the zoom limit protects vertical videos", () => {
  const crop = GBB.shapeCrop(9 / 16, 16 / 9);
  assert.equal(GBB.cropView(crop, 16 / 9, 16 / 9, { limit: 1.6 }), null);
  assert.ok(GBB.cropView(crop, 16 / 9, 16 / 9).z > 3);
});
test("zooming at the pointer keeps that point still and stays in the frame", () => {
  const a = 16 / 9, v0 = { z: 1.5, fx: 0.5, fy: 0.5 }, px = 0.2, py = -0.1;
  const point = (v) => { const s = GBB.visible(v.z, a, a); return [v.fx + px * s.w, v.fy + py * s.h]; };
  const v1 = GBB.zoomAt(v0, 2.2, px, py, a, a);
  near(point(v0)[0], point(v1)[0], 1e-9); near(point(v0)[1], point(v1)[1], 1e-9);
  const edge = GBB.clampView({ z: 2, fx: 0, fy: 1 }, a, a);
  assert.deepEqual(edge, { z: 2, fx: 0.25, fy: 0.75 });
  assert.equal(GBB.clampView({ z: 99, fx: 0.5, fy: 0.5 }, a, a).z, GBB.MAX_ZOOM);
});

test("shortcut names", () => {
  const e = (code, m = {}) => ({ code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...m });
  assert.equal(GBB.keyFromEvent(e("KeyC", { altKey: true })), "Alt+KeyC");
  assert.equal(GBB.keyFromEvent(e("AltLeft", { altKey: true })), "");
  assert.deepEqual(GBB.keyParts("Alt+Shift+ArrowLeft", true), ["⌥", "⇧", "←"]);
  assert.deepEqual(GBB.keyParts("Alt+KeyA", false, new Map([["KeyA", "q"]])), ["Alt", "Q"]);
  assert.deepEqual(GBB.keyParts("", false), []);
  const combos = Object.values(GBB.DEFAULTS.keys);
  assert.equal(new Set(combos).size, combos.length);
  assert.deepEqual(Object.keys(GBB.DEFAULTS.keys).sort(), GBB.ACTIONS.map((a) => a[0]).sort());
});

test("Firefox goes by the typed letter, Chrome by the physical key", () => {
  const azertyA = { code: "KeyQ", keyCode: 65, altKey: true };
  assert.equal(GBB.keyFromEvent(azertyA), "Alt+KeyQ");
  GBB.firefox = true;
  try {
    assert.equal(GBB.keyFromEvent(azertyA), "Alt+KeyA");
    assert.equal(GBB.keyFromEvent({ code: "Equal", keyCode: 61, altKey: true }), "Alt+Equal");
    assert.equal(GBB.keyFromEvent({ code: "AltLeft", keyCode: 18, altKey: true }), "");
  } finally { GBB.firefox = false; }
});

test("Firefox manifest: background as scripts, nothing Chrome-only", async () => {
  const { firefoxManifest } = await import("../scripts/firefox.mjs");
  const m = firefoxManifest(require("../manifest.json"));
  assert.ok(m.background.scripts.every((f) => require("node:fs").existsSync(f)));
  assert.equal(m.background.service_worker, undefined);
  assert.equal(m.minimum_chrome_version, undefined);
  assert.deepEqual(m.browser_specific_settings.gecko.data_collection_permissions.required, ["none"]);
});

test("logos and title cards on black are not zoomed", () => {
  const box = (w, h) => (x, y) => (Math.abs(x - 0.5) < w / 2 && Math.abs(y - 0.5) < h / 2 ? 210 + noise(20) : 2 + noise(4));
  for (const [w, h] of [[0.3, 0.3], [0.4, 0.45], [0.65, 0.65], [0.8, 0.6]]) {
    const auto = new GBB.AutoCrop(), found = GBB.detect(...frame(box(w, h)));
    for (let now = 0; now < 5000; now += 150) auto.feed(found, false, now);
    assert.equal(auto.crop, null, `${w} x ${h}`);
  }
});

test("a small video in a black frame is cropped after a while", () => {
  const auto = new GBB.AutoCrop();
  const found = GBB.detect(...frame((x, y) => (Math.abs(x - 0.5) < 0.38 && Math.abs(y - 0.5) < 0.38 ? 120 + noise(60) : 2 + noise(4))));
  for (let now = 0; now < 7000; now += 150) auto.feed(found, false, now);
  assert.ok(Math.abs(auto.crop.t - 0.12) < 0.01 && Math.abs(auto.crop.l - 0.12) < 0.01);
});

test("letterbox bars count when the sides of the shot are dark", () => {
  const shot = inBars(0.18, 0, 0.175, 0, (x, y) => (x < 0.1 || x > 0.74 ? 3 + noise(5) : picture(x, y)));
  const auto = new GBB.AutoCrop();
  let at = null;
  for (let now = 0; now < 4000 && at === null; now += 200) if (auto.feed(GBB.detect(...frame(shot)), false, now)) at = now;
  assert.ok(at >= 1000 && at <= 1600, `cropped after ${at} ms`);
  near(auto.crop.t, 0.18, 0.01); near(auto.crop.b, 0.175, 0.01);
  assert.equal(auto.crop.l, 0); assert.equal(auto.crop.r, 0);
});

test("a lit band in a dark full-frame shot is not letterbox", () => {
  const auto = new GBB.AutoCrop();
  const room = (x, y) => (y > 0.3 && y < 0.72 && x > 0.1 && x < 0.8 ? picture(x, y) : 3 + noise(4));
  for (let now = 0; now < 5000; now += 200) auto.feed(GBB.detect(...frame(room)), false, now);
  assert.equal(auto.crop, null);
});

test("bars that open slowly are followed, a single odd reading is not", () => {
  const auto = new GBB.AutoCrop();
  const at = (b) => ({ state: "bars", sure: true, even: true, crop: { t: b, r: 0, b, l: 0 } });
  let now = 0;
  const feed = (b) => auto.feed(at(b), false, (now += 200));
  for (let i = 0; i < 6; i++) feed(0.17);
  near(auto.crop.t, 0.17);
  feed(0.1); near(auto.crop.t, 0.17); feed(0.17); feed(0.1); near(auto.crop.t, 0.17); feed(0.17);
  for (let b = 0.16; b > 0.03; b -= 0.012) { feed(b); assert.ok(auto.crop.t - b < 0.026, `${auto.crop.t} hides too much at ${b}`); }
});

test("stretch fills the screen and shows the whole picture", () => {
  const a = 16 / 9;
  const v = GBB.cropView(GBB.shapeCrop(2.39, a), a, a, { fill: "stretch" });
  near(v.z, 1.35, 0.01); near(v.z * v.sx, 1, 0.01);
  near(GBB.visible(v.z, a, a, v.sx).w, 1, 0.01);
  const wide = GBB.cropView(null, a, 21 / 9, { fill: "stretch" });
  near(wide.z, 1, 0.001); near(wide.sx, 21 / 16, 0.01);
  assert.equal(GBB.cropView(null, a, a, { fill: "stretch" }), null);
  // Vertical video: far too much, so it is left alone.
  assert.equal(GBB.cropView(null, 9 / 16, a, { fill: "stretch", limit: 1.75 }), null);
  assert.equal(GBB.zoomAt(v, 2, 0, 0, a, a).sx, v.sx);
});

const bar = (fn) => plane(480, 48, fn);
const line = (y0, y1, x0, x1) => (x, y) => (y > y0 && y < y1 && x > x0 && x < x1 && Math.floor(x * 480) % 4 < 2 ? 235 : 2 + noise(5));
test("finds subtitles in the bar, not logos, shapes or picture", () => {
  const text = GBB.findText(bar(line(0.3, 0.6, 0.3, 0.7)));
  near(text.t, 0.3, 0.03); near(text.b, 0.6, 0.03); near(text.l, 0.3, 0.01); near(text.r, 0.7, 0.01);
  assert.equal(GBB.findText(bar(() => noise(8))), null);
  assert.equal(GBB.findText(bar(line(0.3, 0.6, 0.85, 0.97))), null, "logo in the corner");
  assert.equal(GBB.findText(bar((x, y) => (Math.abs(x - 0.5) < 0.1 && y > 0.3 && y < 0.7 ? 230 : 3))), null, "solid shape");
  assert.equal(GBB.findText(bar(picture)), null, "picture");
});
test("subtitle room: needs steady text, survives pauses, ends in time", () => {
  const w = new GBB.SubtitleWatch(), text = { l: 0.3, r: 0.7, t: 0.3, b: 0.6 };
  assert.equal(w.feed(text, 0.13, 0), false); assert.equal(w.feed(text, 0.13, 200), false); assert.equal(w.feed(text, 0.13, 400), true);
  near(w.keep.bottom, 0.948, 0.001); near(w.keep.half, 0.2);
  assert.equal(w.feed(null, 0.13, 50000), false); assert.ok(w.keep);
  assert.equal(w.feed(null, 0.13, 61000), true); assert.equal(w.keep, null);
  for (let i = 0; i < 20; i++) assert.equal(w.feed({ ...text, t: 0.9 - i * 0.08, b: 1 - i * 0.08 }, 0.13, i * 200), false, "credits roll");
});
test("subtitles stay in view, the picture is still zoomed", () => {
  const a = 16 / 9, crop = GBB.shapeCrop(2.39, a), keep = { bottom: 0.95, half: 0.3 };
  const v = GBB.cropView(crop, a, a, { keep }), see = GBB.visible(v.z, a, a);
  assert.ok(v.z > 1.15 && v.z < 1.3, `zoom ${v.z}`);
  assert.ok(v.fy + see.h / 2 >= 0.95 && v.fy - see.h / 2 >= 0.12, "bottom kept, top bar gone");
  const wide = GBB.cropView(crop, a, a, { keep: { bottom: 0.95, half: 0.45 } });
  assert.ok(GBB.visible(wide.z, a, a).w >= 0.9 && wide.fy + GBB.visible(wide.z, a, a).h / 2 >= 0.95);
});

test("text that touches the picture does not make the bar look thinner", () => {
  const base = inBars(0.13, 0, 0.13, 0);
  const d = GBB.detect(...frame((x, y) => (y > 0.85 && y < 0.893 && x > 0.33 && x < 0.67 && Math.floor(x * 200) % 3 ? 235 : base(x, y))));
  assert.ok(d.sure && d.even); near(d.crop.b, 0.13); near(d.crop.t, 0.13);
  // Bars that really differ a little stay as they are.
  const off = GBB.detect(...frame(inBars(0.13, 0, 0.11, 0)));
  near(off.crop.t, 0.13); near(off.crop.b, 0.11);
});
