// Runs the real extension in real Chrome, or Firefox with BROWSER=firefox,
// against small local pages.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import { startFirefox } from "./firefox.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
export const root = path.dirname(here);
export const firefox = process.env.BROWSER === "firefox";
const chrome = process.env.CHROME || {
  darwin: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  win32: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
}[process.platform] || "/opt/google/chrome/google-chrome";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const V = (name, attrs = "muted autoplay") => `<video ${attrs} src="${name.startsWith("http") ? name : "/clips/" + name + ".webm"}"></video>`;
const loop = `<script>document.querySelectorAll('video').forEach(v=>v.addEventListener('ended',()=>{v.currentTime=0;v.play()}))</script>`;
const page = (css, body) => `<!doctype html><style>body{margin:0;background:#0a0;height:2000px}.p{position:absolute;left:80px;top:60px;width:800px;height:450px;background:#000}${css}</style>${body}${loop}`;
const FILL = ".p video{width:100%;height:100%;display:block}";

const pages = (port, other) => ({
  "/letterbox": page(FILL, `<div class=p>${V("letterbox")}</div><input id=text>`),
  "/pillarbox": page(FILL, `<div class=p>${V("pillarbox")}</div>`),
  "/full": page(FILL, `<div class=p>${V("full")}</div>`),
  "/shifting": page(FILL, `<div class=p>${V("shifting")}</div>`),
  "/subtitles": page(FILL, `<div class=p>${V("subtitles")}</div>`),
  "/logo": page(FILL, `<div class=p>${V("logo")}</div>`),
  "/controls": page(FILL, `<div class=p>${V("letterbox", "muted autoplay controls")}</div>`),
  // centred with the site's own transform, in a player that hides overflow
  "/transform": page(".p{overflow:hidden}.p video{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:100%}", `<div class=p>${V("letterbox")}</div>`),
  "/mirrored": page(FILL + ".p video{transform:scaleX(-1);transform-origin:center}", `<div class=p>${V("letterbox")}</div>`),
  "/scaled": page(FILL + ".p{transform:scale(.8);transform-origin:0 0}", `<div class=p>${V("letterbox")}</div>`),
  // video sized to its picture, wide player draws side bars (like YouTube on ultrawide)
  "/wide": page(".p{width:1050px;overflow:hidden}.p video{position:absolute;left:125px;width:800px;height:450px}", `<div class=p>${V("letterbox")}</div>`),
  "/cover": page(".p{height:338px}.p video{width:100%;height:100%;object-fit:cover;display:block}", `<div class=p>${V("full")}</div>`),
  "/shadow": page("", `<div class=p><x-player></x-player></div><script>customElements.define('x-player',class extends HTMLElement{connectedCallback(){this.attachShadow({mode:'closed'}).innerHTML='<style>video{width:800px;height:450px;display:block}</style>${V("letterbox")}'}})</script>`),
  "/rewrite": page(FILL, `<div class=p>${V("letterbox")}</div><script>setInterval(()=>{document.querySelector('video').style.cssText='left:0px;top:0px'},900)</script>`),
  "/locked": page(FILL, `<div class=p>${V(`http://localhost:${other}/clips/letterbox.webm`)}</div>`),
  "/frame": page("iframe{position:absolute;left:80px;top:60px;width:800px;height:450px;border:0}", `<iframe allowfullscreen src="http://localhost:${other}/inner"></iframe><p tabindex=0 id=outer>text</p>`),
  "/inner": page("body{height:100vh;overflow:hidden}.p{left:0;top:0;width:100vw;height:100vh}" + FILL, `<div class=p>${V("letterbox")}</div>`),
  "/swap": page(FILL, `<div class=p>${V("letterbox")}</div>`),
  "/background": page(FILL, `<div class=p>${V("letterbox", "muted autoplay loop")}</div>`),
  "/demo": page(FILL + ".p{width:1120px;height:630px}", `<title>Night train</title><div class=p>${V("demo")}</div>`),
  // Two players side by side; only the main one (with sound) gets cropped. For the README clip.
  "/compare": page("html,body{background:#17150f;height:auto;overflow:hidden}.p{width:560px;height:315px;top:16px;border-radius:12px;overflow:hidden}" + FILL + "p{position:absolute;top:340px;font:600 17px system-ui;color:#fff;margin:0;width:560px;text-align:center}",
    `<div class=p style="left:16px">${V("demo")}</div><div class=p style="left:592px">${V("demo", "autoplay")}</div><p style="left:16px">Without</p><p style="left:592px;color:#ffc531">With Goodbye Blackbars</p>`),
  "/none": page("", "<p>no video</p>"),
});

const serve = (port, other) => new Promise((ok, fail) => {
  const table = pages(port, other);
  const s = http.createServer((q, r) => {
    const url = q.url.split("?")[0];
    if (url.startsWith("/clips/")) {
      const file = path.basename(url);
      const data = fs.readFileSync(file === "demo.webm" ? path.join(root, "src/options/demo.webm") : path.join(here, "clips", file));
      const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || "");
      const a = m ? +m[1] : 0, b = m && m[2] ? +m[2] : data.length - 1;
      r.writeHead(m ? 206 : 200, { "content-type": "video/webm", "accept-ranges": "bytes", "content-length": b - a + 1, ...(m && { "content-range": `bytes ${a}-${b}/${data.length}` }) });
      return r.end(data.subarray(a, b + 1));
    }
    r.writeHead(table[url] ? 200 : 404, { "content-type": "text/html" });
    r.end(table[url] || "");
  });
  s.on("error", fail).listen(port, () => ok(s));
});
async function serveTwo() {
  for (let tries = 0; ; tries++) {
    const port = 20000 + Math.floor(Math.random() * 6000) * 2;
    try {
      const first = await serve(port, port + 1);
      try { return { port, servers: [first, await serve(port + 1, port)] }; } catch (e) { first.close(); throw e; }
    } catch (e) { if (tries > 9) throw e; }
  }
}

async function startChrome({ early }) {
  const browser = await puppeteer.launch({
    executablePath: chrome,
    headless: !process.env.HEADFUL, pipe: true, enableExtensions: early ? true : [root], defaultViewport: null,
    args: ["--window-size=1300,860", "--screen-info={1920x1080}", "--no-first-run", "--autoplay-policy=no-user-gesture-required", ...(process.env.CI ? ["--no-sandbox"] : [])],
  });
  if (early) { await early(browser); await browser.installExtension(root); }
  const target = await browser.waitForTarget((t) => t.type() === "service_worker" && t.url().includes("background.js"), { timeout: 15000 });
  const worker = await target.worker();
  const id = new URL(target.url()).host;
  await sleep(600); // the welcome page opens on install
  const openExtension = async (file) => { const p = await browser.newPage(); await p.goto(`chrome-extension://${id}/${file}`); return p; };
  return {
    browser, worker, id, openExtension,
    // The popup as a normal page, pointed at the video tab.
    openPopup: async (url) => {
      const p = await browser.newPage();
      await p.evaluateOnNewDocument((url) => {
        const query = chrome.tabs.query.bind(chrome.tabs);
        chrome.tabs.query = async () => (await query({})).filter((t) => t.url === url);
      }, url);
      await p.setViewport({ width: 340, height: 600 });
      await p.goto(`chrome-extension://${id}/src/popup/popup.html`);
      return p;
    },
    // Loads the scripts a second time, as an update does.
    install: () => worker.evaluate(async () => {
      const files = chrome.runtime.getManifest().content_scripts[0].js;
      const tab = (await chrome.tabs.query({})).find((t) => t.url?.includes("/letterbox"));
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files });
    }),
    urls: async () => (await browser.pages()).map((p) => p.url()),
    close: () => browser.close(),
  };
}

export async function start({ openFirst, prefs } = {}) {
  const { port, servers } = await serveTwo();
  const early = openFirst && (async (b) => { await (await b.newPage()).goto(`http://localhost:${port}${openFirst}`); });
  const B = await (firefox ? startFirefox({ root, early, prefs }) : startChrome({ early }));
  const { browser, worker } = B;
  const eyes = await browser.newPage(); // decodes screenshots

  // Share of dark pixels along lines 5px inside the player, and the page colour outside it.
  const look = async (tab, r = { x: 80, y: 60, w: 800, h: 450 }, file) => {
    const png = await tab.screenshot({ encoding: "base64", ...(file && { path: file }) });
    return eyes.evaluate(async (data, r) => {
      const im = await createImageBitmap(await (await fetch("data:image/png;base64," + data)).blob());
      const c = new OffscreenCanvas(im.width, im.height).getContext("2d");
      c.drawImage(im, 0, 0);
      const dark = (x, y, w, h) => { const d = c.getImageData(x, y, w, h).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.max(d[i], d[i + 1], d[i + 2]) < 40) n++; return n / (d.length / 4); };
      const green = (x, y) => { const d = c.getImageData(x, y, 1, 1).data; return d[0] < 20 && Math.abs(d[1] - 170) < 12 && d[2] < 20; };
      return {
        top: dark(r.x + 20, r.y + 5, r.w - 40, 1), bottom: dark(r.x + 20, r.y + r.h - 6, r.w - 40, 1),
        left: dark(r.x + 5, r.y + 20, 1, r.h - 40), right: dark(r.x + r.w - 6, r.y + 20, 1, r.h - 40),
        clean: r.x < 10 || [[r.x - 6, r.y + r.h / 2], [r.x + r.w + 6, r.y + r.h / 2], [r.x + r.w / 2, r.y - 6], [r.x + r.w / 2, r.y + r.h + 6]].every(([x, y]) => green(x, y)),
      };
    }, png, r);
  };
  const T = {
    ...B, look, origin: `http://localhost:${port}`,
    open: async (name) => { const p = await browser.newPage(); await p.goto(`http://localhost:${port}${name}`); await p.bringToFront(); return p; },
    settings: (patch) => worker.evaluate((s) => chrome.storage.sync.clear().then(() => chrome.storage.sync.set(s)), patch),
    stored: (key) => worker.evaluate((k) => chrome.storage.sync.get(k), key),
    style: (p) => p.evaluate(() => { const v = document.querySelector("video"); return { scale: +(v.style.scale || 1), box: v.style.getPropertyValue("object-view-box"), all: v.style.cssText }; }),
    until: async (what, fn, ms = 6000) => {
      const end = Date.now() + ms;
      let last;
      while (Date.now() < end) { last = await fn(); if (last === true) return; await sleep(80); }
      throw new Error(`${what}; last: ${JSON.stringify(last)}`);
    },
    close: async () => { await B.close(); servers.forEach((s) => s.close()); },
  };
  T.barsGone = (p, r, ms) => T.until("bars should be gone", async () => { const s = await look(p, r); return s.top < 0.5 && s.bottom < 0.5 && s.left < 0.5 && s.right < 0.5 && s.clean ? true : s; }, ms);
  T.barsShown = (p, r, ms) => T.until("bars should be visible", async () => { const s = await look(p, r); return s.top > 0.95 && s.bottom > 0.95 ? true : s; }, ms);
  return T;
}

export async function run(name, tests) {
  const T = await start();
  let failed = 0;
  const keep = await T.handles?.();
  for (const [title, fn] of tests) {
    const t = Date.now();
    try {
      await T.settings({});
      await fn(T);
      console.log(`ok   ${name}: ${title} (${Date.now() - t} ms)`);
    } catch (e) { failed++; console.log(`FAIL ${name}: ${title}\n     ${e.message}`); }
    if (keep) await T.closeExtras(keep);
    else for (const p of (await T.browser.pages()).slice(2)) await p.close().catch(() => {});
  }
  await T.close();
  process.exit(failed ? 1 : 0);
}
