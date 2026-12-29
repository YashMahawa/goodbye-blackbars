import assert from "node:assert/strict";
import { run, sleep } from "./harness.mjs";
const simple = (page, rect) => async (T) => { const p = await T.open(page); await T.barsGone(p, rect); };
run("auto", [
  ["letterbox", simple("/letterbox")],
  ["pillarbox", simple("/pillarbox")],
  ["video file opened in its own tab", async (T) => {
    const p = await T.open("/clips/letterbox.webm");
    await T.until("cropped soon", async () => /inset/.test((await T.style(p)).all) || (await T.style(p)), 3000);
  }],
  ["full frame is left alone", async (T) => { const p = await T.open("/full"); await sleep(1800); assert.equal((await T.style(p)).all, ""); }],
  ["follows bars that come and go", async (T) => {
    const p = await T.open("/shifting");
    const at = (a, b) => p.waitForFunction((a, b) => { const t = document.querySelector("video").currentTime; return t > a && t < b; }, { timeout: 15000 }, a, b);
    await at(1.5, 2.9); assert.equal((await T.style(p)).scale, 1);
    await at(4.2, 5.8); assert.ok((await T.style(p)).scale > 1.3);
    await at(6.45, 7.5); assert.ok((await T.style(p)).scale < 1.01, "should open up right after the full frame returns");
    await at(9.6, 11.5); assert.ok((await T.style(p)).scale > 1.3, "second time should be quick");
  }],
  ["a solid logo on black is not zoomed", async (T) => {
    const p = await T.open("/logo"); let most = 1; // film for 2 s, then a logo for 4 s
    for (const end = Date.now() + 7000; Date.now() < end; await sleep(100)) most = Math.max(most, (await T.style(p)).scale);
    assert.ok(most < 1.4, `zoomed to ${most}`); assert.ok(most > 1.3, "the film itself is cropped");
  }],
  ["page backgrounds are left alone", async (T) => { const p = await T.open("/background"); await sleep(1500); assert.equal((await T.style(p)).all, ""); }],
  ["fullscreen only", async (T) => {
    await T.settings({ fullscreenOnly: true });
    const p = await T.open("/letterbox"); await sleep(1300);
    assert.equal((await T.style(p)).scale, 1);
    await p.evaluate(() => document.querySelector(".p").requestFullscreen());
    await T.until("crops in fullscreen", async () => (await T.style(p)).scale > 1.2 || (await T.style(p)));
    await p.evaluate(() => document.exitFullscreen());
    await T.until("original after fullscreen", async () => (await T.style(p)).all === "" || (await T.style(p)));
  }],
  ["subtitles in the bar stay in view while the rest is cropped", async (T) => {
    const p = await T.open("/subtitles"); await T.barsGone(p); const full = (await T.style(p)).scale;
    await T.until("makes room", async () => { const s = (await T.style(p)).scale; return (s > 1.1 && s < full - 0.05) || s; });
    await sleep(400); // the glide
    // The line ends at 0.95 of the frame. It has to be inside the player.
    const end = await p.evaluate(() => { const r = document.querySelector("video").getBoundingClientRect(); return r.y + r.height * 0.95; });
    assert.ok(end < 510, `text ends at ${end}, player at 510`);
    const s = await T.look(p); assert.ok(s.top < 0.5 && s.clean, JSON.stringify(s));
    const kept = (await T.style(p)).scale; await sleep(2500);
    assert.ok(Math.abs((await T.style(p)).scale - kept) < 0.03, "stays put between lines");
  }],
  ["subtitles: do not crop, or ignore them", async (T) => {
    await T.settings({ subtitles: "stop" });
    let p = await T.open("/subtitles"); await T.barsGone(p);
    await T.until("shows the original", async () => (await T.style(p)).scale === 1 || (await T.style(p)).scale);
    await T.settings({ subtitles: "ignore" });
    p = await T.open("/subtitles"); await T.barsGone(p); const full = (await T.style(p)).scale;
    await sleep(3500); assert.equal((await T.style(p)).scale, full);
  }],
  ["subtitles after a one-click crop", async (T) => {
    await T.settings({ auto: false });
    const p = await T.open("/subtitles"); await sleep(600);
    await p.keyboard.down("Alt"); await p.keyboard.press("KeyC"); await p.keyboard.up("Alt"); await T.barsGone(p);
    await T.until("makes room", async () => { const s = (await T.style(p)).scale; return (s > 1.1 && s < 1.3) || s; });
  }],
  ["stretch fills the player without cutting anything off", async (T) => {
    await T.settings({ fill: "stretch" });
    for (const page of ["/letterbox", "/pillarbox", "/transform", "/mirrored"]) {
      const p = await T.open(page); await T.barsGone(p);
      const r = await p.evaluate(() => { const r = document.querySelector("video").getBoundingClientRect(); return { w: r.width, h: r.height }; });
      const [long, short] = page === "/pillarbox" ? [r.w / 800, r.h / 450] : [r.h / 450, r.w / 800];
      assert.ok(long > 1.3 && Math.abs(short - 1) < 0.02, page + JSON.stringify(r));
    }
  }],
  ["whole-picture mode keeps the full picture", async (T) => {
    await T.settings({ fill: "whole" });
    const p = await T.open("/letterbox"); await sleep(1500); await T.barsShown(p);
  }],
]);
