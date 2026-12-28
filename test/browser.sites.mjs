import assert from "node:assert/strict";
import { run, sleep, firefox } from "./harness.mjs";
const simple = (page, rect) => async (T) => { const p = await T.open(page); await T.barsGone(p, rect); };
const fullscreen = (page, selector) => async (T) => {
  const p = await T.open(page);
  await p.evaluate((s) => document.querySelector(s).requestFullscreen(), selector);
  await sleep(500);
  const r = await p.evaluate(() => ({ x: 0, y: 0, w: innerWidth, h: innerHeight }));
  await p.evaluate(() => document.querySelector("video").removeAttribute("controls"));
  await T.barsGone(p, r);
  await p.evaluate(() => document.exitFullscreen());
  await sleep(300);
  await T.barsGone(p);
};
// Firefox has no view box: the video grows, and opens up when you reach for the controls.
async function controlsInFirefox(T, p) {
  await T.barsGone(p);
  await p.mouse.move(400, 200); await sleep(200); await p.mouse.move(410, 210); await sleep(500);
  await T.barsGone(p, undefined, 500);
  await p.mouse.move(410, 495); await sleep(200); await p.mouse.move(420, 497);
  await T.until("opens up for the controls", async () => (await T.style(p)).scale === 1 || (await T.style(p)));
  await p.mouse.move(400, 200); await sleep(200); await p.mouse.move(410, 700);
  await T.barsGone(p);
}
run("sites", [
  ["native controls stay in place", async (T) => {
    const p = await T.open("/controls");
    if (firefox) return controlsInFirefox(T, p);
    await T.until("uses view box", async () => { const s = await T.style(p); return (s.box.includes("inset") && s.scale === 1) || s; });
  }],
  ["site centres video with a transform", simple("/transform")],
  ["mirrored video", simple("/mirrored")],
  ["zoomed page area", simple("/scaled", { x: 80, y: 60, w: 640, h: 360 })],
  ["player wider than its video", simple("/wide", { x: 80, y: 60, w: 1050, h: 450 })],
  ["site rewrites the style attribute", async (T) => {
    const p = await T.open("/rewrite"); await T.barsGone(p); await sleep(1000);
    for (let i = 0; i < 5; i++) { await sleep(300); await T.barsGone(p, undefined, 400); }
  }],
  ["site that crops already is not disturbed", async (T) => { const p = await T.open("/cover"); await sleep(1500); assert.equal((await T.style(p)).all, ""); }],
  ["closed shadow DOM", simple("/shadow")],
  ["player goes fullscreen", fullscreen("/letterbox", ".p")],
  ["video element itself goes fullscreen", fullscreen("/controls", "video")],
  ...(firefox ? [["controls can be reached in the browser's own fullscreen", async (T) => {
    const p = await T.open("/controls"); await T.barsGone(p);
    await p.evaluate(() => document.querySelector("video").requestFullscreen()); await sleep(600);
    const { w, h } = await p.evaluate(() => ({ w: innerWidth, h: innerHeight }));
    await T.until("cropped", async () => (await T.style(p)).scale > 1.2 || (await T.style(p)));
    await p.mouse.move(w / 2, h - 30); await sleep(200); await p.mouse.move(w / 2 + 9, h - 22);
    await T.until("opens up", async () => (await T.style(p)).scale === 1 || (await T.style(p)));
    await T.until("crops again when the mouse rests", async () => (await T.style(p)).scale > 1.2 || (await T.style(p)));
  }]] : []),
]);
