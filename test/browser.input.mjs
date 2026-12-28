import assert from "node:assert/strict";
import { run, sleep } from "./harness.mjs";
const alt = async (p, key) => { await p.keyboard.down("Alt"); await p.keyboard.press(key); await p.keyboard.up("Alt"); };
const scaleIs = (T, p, what, ok) => T.until(what, async () => { const s = (await T.style(p)).scale; return ok(s) || s; });
run("input", [
  ["crop shortcut toggles and pauses auto", async (T) => {
    const p = await T.open("/letterbox"); await T.barsGone(p);
    await alt(p, "KeyC"); await T.barsShown(p); await sleep(1200); await T.barsShown(p);
    await alt(p, "KeyC"); await T.barsGone(p);
  }],
  ["one-click crop with auto off", async (T) => {
    await T.settings({ auto: false });
    const p = await T.open("/letterbox"); await sleep(1000); await T.barsShown(p);
    await alt(p, "KeyC"); await T.barsGone(p);
    await alt(p, "KeyC"); await T.barsShown(p);
  }],
  ["auto shortcut is saved", async (T) => {
    const p = await T.open("/letterbox"); await T.barsGone(p);
    await alt(p, "KeyA"); await T.barsShown(p); assert.equal((await T.stored("auto")).auto, false);
    await alt(p, "KeyA"); await T.barsGone(p); assert.equal((await T.stored("auto")).auto, true);
  }],
  ["zoom, pan, shape and reset", async (T) => {
    await T.settings({ auto: false });
    const p = await T.open("/full"); await sleep(500);
    await alt(p, "Equal"); await alt(p, "Equal"); await scaleIs(T, p, "zoomed twice", (s) => Math.abs(s - 1.1025) < 0.01);
    const before = (await T.style(p)).all;
    await p.keyboard.down("Shift"); await alt(p, "ArrowRight"); await p.keyboard.up("Shift");
    assert.notEqual((await T.style(p)).all, before);
    await alt(p, "Minus"); await alt(p, "Minus"); await scaleIs(T, p, "back to original", (s) => s === 1);
    await alt(p, "KeyV"); await scaleIs(T, p, "2.39 shape", (s) => Math.abs(s - 1.35) < 0.02);
    await alt(p, "Backspace"); await T.until("no styles left", async () => (await T.style(p)).all === "" || (await T.style(p)));
  }],
  ["Alt+scroll zooms and Alt+drag moves, plain scroll scrolls", async (T) => {
    await T.settings({ auto: false });
    const p = await T.open("/full"); await sleep(500);
    await p.mouse.move(300, 200); await p.keyboard.down("Alt"); await p.mouse.wheel({ deltaY: -300 }); await sleep(200);
    const a = await T.style(p); assert.ok(a.scale > 1.1, JSON.stringify(a)); assert.equal(await p.evaluate(() => scrollY), 0);
    await p.mouse.down(); await p.mouse.move(340, 230, { steps: 4 }); await p.mouse.up(); await p.keyboard.up("Alt");
    assert.notEqual((await T.style(p)).all, a.all);
    const z = (await T.style(p)).scale;
    await p.mouse.wheel({ deltaY: 200 }); await sleep(400);
    assert.ok(await p.evaluate(() => scrollY) > 50); assert.equal((await T.style(p)).scale, z);
  }],
  ["typing is never intercepted", async (T) => {
    await T.settings({ auto: false, keys: { crop: "KeyC" } });
    const p = await T.open("/letterbox"); await sleep(500);
    await p.focus("#text"); await p.keyboard.type("cc"); await sleep(500);
    assert.equal(await p.$eval("#text", (e) => e.value), "cc"); await T.barsShown(p);
    await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press("KeyC"); await T.barsGone(p);
  }],
  ["your zoom survives an ad break, not the next video", async (T) => {
    await T.settings({ auto: false });
    const p = await T.open("/swap"); await sleep(500);
    await alt(p, "Equal"); await alt(p, "Equal");
    await p.evaluate(() => { document.querySelector("video").src = "/clips/full.webm"; }); await sleep(1100);
    await scaleIs(T, p, "kept", (s) => s > 1.09);
    await p.evaluate(() => { history.pushState({}, "", "/swap?v=2"); document.querySelector("video").src = "/clips/letterbox.webm"; });
    await scaleIs(T, p, "cleared", (s) => s === 1);
  }],
]);
