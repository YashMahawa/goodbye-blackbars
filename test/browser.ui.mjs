import assert from "node:assert/strict";
import { run, sleep } from "./harness.mjs";
const alt = async (p, key) => { await p.keyboard.down("Alt"); await p.keyboard.press(key); await p.keyboard.up("Alt"); };
run("ui", [
  ["video the page may not read: found from the tab picture", async (T) => {
    const p = await T.open("/locked"); await T.barsGone(p, undefined, 9000);
    await alt(p, "KeyC"); await T.barsShown(p); await alt(p, "KeyC"); await T.barsGone(p, undefined, 5000);
  }],
  ["video in another site's frame, key pressed outside it", async (T) => {
    const p = await T.open("/frame"); await T.barsGone(p);
    await p.focus("#outer"); await alt(p, "KeyC"); await T.barsShown(p);
  }],
  ["popup drives the video", async (T) => {
    await T.settings({ auto: false });
    const v = await T.open("/letterbox"); await sleep(500);
    const p = await T.openPopup(v.url());
    await p.waitForSelector("#controls:not([hidden])", { timeout: 4000 });
    await p.waitForFunction(() => document.querySelector("#thumb").src.startsWith("data:"), { timeout: 4000 });
    await p.click("#crop");
    await p.waitForFunction(() => document.querySelector("#crop span").textContent === "Show original", { timeout: 4000 });
    await v.bringToFront(); await T.barsGone(v); await p.bringToFront();
    await p.evaluate(() => { const z = document.querySelector("#zoom"); z.value = 200; z.dispatchEvent(new Event("input")); });
    await T.until("zoomed to 200%", async () => Math.abs((await T.style(v)).scale - 2) < 0.02 || (await T.style(v)));
    const before = (await T.style(v)).all;
    const f = await (await p.$("#finder")).boundingBox();
    await p.mouse.move(f.x + 150, f.y + 90); await p.mouse.down(); await p.mouse.move(f.x + 180, f.y + 100, { steps: 3 }); await p.mouse.up(); await sleep(300);
    assert.notEqual((await T.style(v)).all, before);
    await p.click("#site-on"); await T.until("off for this site", async () => (await T.style(v)).all === "" || (await T.style(v)));
    assert.deepEqual((await T.stored("offSites")).offSites, ["localhost"]);
  }],
  ["popup: stretch, and what to do with subtitles", async (T) => {
    const v = await T.open("/subtitles"); await T.barsGone(v);
    const p = await T.openPopup(v.url());
    await p.waitForSelector("#controls:not([hidden])", { timeout: 4000 });
    await v.bringToFront(); await sleep(4000); await p.bringToFront();
    await p.waitForFunction(() => !document.querySelector("#subtitles").hidden, { timeout: 9000 });
    const tall = await p.evaluate(() => document.body.getBoundingClientRect().height);
    assert.ok(tall <= 600, `popup is ${tall}px tall`);
    await p.click("[data-value=ignore]"); await T.until("saved", async () => (await T.stored("subtitles")).subtitles === "ignore");
    await p.click("[data-value=stretch]"); await T.until("saved", async () => (await T.stored("fill")).fill === "stretch");
    await T.until("stretched", async () => { const r = await v.evaluate(() => { const r = document.querySelector("video").getBoundingClientRect(); return [r.width, r.height]; }); return (Math.abs(r[0] - 800) < 9 && r[1] > 585) || r; });
  }],
  ["popup explains when there is no video", async (T) => {
    const p = await T.openPopup((await T.open("/none")).url());
    await p.waitForFunction(() => /No video here yet/.test(document.body.innerText), { timeout: 4000 });
  }],
  ["buttons on the video work in fullscreen", async (T) => {
    const p = await T.open("/letterbox"); await T.barsGone(p);
    await p.evaluate(() => { document.querySelector(".p").requestFullscreen(); window.hits = 0; document.querySelector(".p").onclick = () => window.hits++; }); await sleep(900);
    const { w, h } = await p.evaluate(() => ({ w: innerWidth, h: innerHeight }));
    await p.mouse.move(w / 2, h / 2); await sleep(200); await p.mouse.move(w / 2 + 9, h / 2); await sleep(400);
    // The crop button is the first of six in a bar centred on the right edge.
    await p.mouse.click(w - 45, h / 2 - 108); await sleep(700);
    assert.equal((await T.style(p)).scale === 1, true, JSON.stringify(await T.style(p)));
    assert.equal(await p.evaluate(() => window.hits), 0, "click must not reach the player");
  }],
  ["shortcut can be changed, clashes are resolved", async (T) => {
    const p = await T.openExtension("src/options/options.html");
    await p.waitForSelector(".key .set"); await p.click(".key .set");
    await p.keyboard.down("Control"); await p.keyboard.press("KeyB"); await p.keyboard.up("Control");
    await T.until("saved", async () => (await T.stored("keys")).keys?.crop === "Ctrl+KeyB");
    await p.click(".key .set"); await alt(p, "KeyA");
    await T.until("swapped", async () => { const k = (await T.stored("keys")).keys; return (k.crop === "Alt+KeyA" && k.auto === "") || k; });
    assert.match(await p.$eval("#key-note", (e) => e.textContent), /has no shortcut now/);
    await p.click("#keys-reset");
    await T.until("restored", async () => (await T.stored("keys")).keys.crop === "Alt+KeyC");
  }],
  ["welcome clip crops itself", async (T) => {
    const p = await T.openExtension("src/options/options.html");
    await T.until("demo cropped", async () => (await T.style(p)).scale > 1.3 || (await T.style(p)), 9000);
  }],
]);
