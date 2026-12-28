import assert from "node:assert/strict";
import { run, sleep } from "./harness.mjs";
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
run("sites", [
  ["native controls stay in place", async (T) => {
    const p = await T.open("/controls");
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
]);
