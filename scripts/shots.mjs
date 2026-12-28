// Takes screenshots of every screen into the folder given as the first argument.
import { start, sleep } from "../test/harness.mjs";
const out = process.argv[2];
const T = await start();
const cdpDark = (p, dark) => p.emulateMediaFeatures([{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }]);
for (const dark of [false, true]) {
  const p = await T.browser.newPage(); await p.setViewport({ width: 1180, height: 900 }); await cdpDark(p, dark);
  await p.goto(`chrome-extension://${T.id}/src/options/options.html`); await sleep(dark ? 500 : 5200);
  await p.screenshot({ path: `${out}/options-${dark ? "dark" : "light"}.png`, fullPage: true });
  if (!dark) {
    await p.setViewport({ width: 420, height: 900 }); await sleep(300); await p.screenshot({ path: `${out}/options-narrow.png`, fullPage: true });
    await p.setViewport({ width: 1280, height: 720 });
    await p.evaluate(() => document.querySelector("#player").requestFullscreen()); await sleep(600);
    await p.evaluate(() => { const v = document.querySelector("video"); v.currentTime = 4.2; }); await sleep(1700);
    await p.mouse.move(600, 300); await sleep(200); await p.mouse.move(620, 310); await sleep(400);
    const w = await p.evaluate(() => innerWidth);
    await p.keyboard.down("Alt"); await p.keyboard.press("Equal"); await p.keyboard.up("Alt"); await sleep(350);
    await p.mouse.move(w - 45, 300); await sleep(300);
    await p.screenshot({ path: `${out}/fullscreen.png` });
  }
  await p.close();
}
const v = await T.open("/demo"); await sleep(5600); await v.evaluate(() => document.querySelector("video").pause());
for (const [name, dark, url] of [["popup-light", false, v.url()], ["popup-dark", true, v.url()], ["popup-empty", false, T.origin + "/nothing"]]) {
  const p = await T.browser.newPage(); await cdpDark(p, dark);
  await p.evaluateOnNewDocument((url) => { const q = chrome.tabs.query.bind(chrome.tabs); chrome.tabs.query = async () => { const t = (await q({})).find((t) => t.url === url); return [t || { id: -1, url: "chrome://newtab" }]; }; }, url);
  await p.setViewport({ width: 340, height: 560, deviceScaleFactor: 2 });
  await p.goto(`chrome-extension://${T.id}/src/popup/popup.html`); await sleep(1300);
  const h = await p.evaluate(() => document.body.offsetHeight);
  await p.screenshot({ path: `${out}/${name}.png`, clip: { x: 0, y: 0, width: 340, height: h } });
  await p.close();
}
const c = await T.browser.newPage(); await c.setViewport({ width: 1168, height: 376 });
await c.goto(T.origin + "/compare"); await c.bringToFront(); await T.settings({ toasts: false }); await sleep(300);
await c.evaluate(() => document.querySelectorAll("video").forEach((x) => { x.currentTime = 2.2; })); await sleep(300);
const rec = await c.screencast({ path: `${out}/compare.webm` }); await sleep(8000); await rec.stop();
await T.close();
