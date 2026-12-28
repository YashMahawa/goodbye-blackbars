// Firefox for the browser tests. Web pages are driven by puppeteer. It may not
// touch extension pages, so those go through Marionette, Firefox's own remote.
import net from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import puppeteer from "puppeteer-core";
import { NodeWebSocketTransport } from "puppeteer-core/internal/node/NodeWebSocketTransport.js";
import { buildFirefox, FIREFOX_ID } from "../scripts/firefox.mjs";

const exe = process.env.FIREFOX || {
  darwin: "/Applications/Firefox.app/Contents/MacOS/firefox",
  win32: "C:\\Program Files\\Mozilla Firefox\\firefox.exe",
}[process.platform] || "/usr/bin/firefox";
const UUID = "6f0d1c52-3b7e-4a55-9c1e-0a4b1f3c2d10";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((ok) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });

async function marionette(port) {
  let socket;
  for (let i = 0; !socket; i++) {
    socket = await new Promise((ok) => { const s = net.connect(port, "127.0.0.1", () => ok(s)).on("error", () => ok(null)); });
    if (!socket) { if (i > 100) throw new Error("Marionette did not start"); await sleep(100); }
  }
  let buffer = Buffer.alloc(0), id = 0;
  const waiting = new Map();
  socket.on("error", () => {});
  socket.on("data", (d) => {
    buffer = Buffer.concat([buffer, d]);
    for (let colon; (colon = buffer.indexOf(58)) > 0; ) {
      const size = +buffer.subarray(0, colon);
      if (buffer.length < colon + 1 + size) return;
      const m = JSON.parse(buffer.subarray(colon + 1, colon + 1 + size));
      buffer = buffer.subarray(colon + 1 + size);
      if (!Array.isArray(m)) continue; // greeting
      const [ok, fail] = waiting.get(m[1]);
      waiting.delete(m[1]);
      if (m[2]) fail(new Error(`${m[2].error}: ${m[2].message}`)); else ok(m[3]);
    }
  });
  const send = (name, params = {}) => new Promise((ok, fail) => {
    waiting.set(++id, [ok, fail]);
    const text = JSON.stringify([0, id, name, params]);
    socket.write(`${Buffer.byteLength(text)}:${text}`);
  });
  const { sessionId, capabilities } = await send("WebDriver:NewSession", { webSocketUrl: true });
  return { send, sessionId, capabilities, end: () => socket.destroy() };
}

// Firefox has room for one session, so puppeteer joins the one Marionette made
// instead of starting its own.
async function joinSession({ sessionId, capabilities }) {
  const ws = await NodeWebSocketTransport.create(capabilities.webSocketUrl);
  const transport = {
    send: (text) => {
      const m = JSON.parse(text);
      if (m.method !== "session.new") return ws.send(text);
      queueMicrotask(() => transport.onmessage?.(JSON.stringify({ type: "success", id: m.id, result: { sessionId, capabilities } })));
    },
    close: () => ws.close(),
  };
  ws.onmessage = (text) => transport.onmessage?.(text);
  ws.onclose = () => transport.onclose?.();
  return puppeteer.connect({ transport, protocol: "webDriverBiDi", defaultViewport: null });
}

const KEYS = { Alt: "\uE00A", Control: "\uE009", Shift: "\uE008", Escape: "\uE00C", Backspace: "\uE003" };
const keyOf = (k) => KEYS[k] || k.replace(/^Key/, "").toLowerCase();

// The parts of puppeteer's Page that the tests use.
class ExtensionPage {
  constructor(m, handle) { this.m = m; this.handle = handle; }
  // One command at a time, each in this tab.
  do(...steps) {
    const run = async () => {
      await this.m.send("WebDriver:SwitchToWindow", { handle: this.handle, focus: !this.quiet });
      let last;
      for (const [name, params] of steps) last = await this.m.send(name, params);
      return last;
    };
    return (this.m.queue = (this.m.queue || Promise.resolve()).then(run, run));
  }
  // Remotes may not navigate to extension pages, but the browser itself may.
  async goto(url) {
    const script = `gBrowser.selectedBrowser.loadURI(Services.io.newURI(arguments[0]), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });`;
    await this.do(["Marionette:SetContext", { value: "chrome" }], ["WebDriver:ExecuteScript", { script, args: [url] }]).finally(() => this.m.send("Marionette:SetContext", { value: "content" }));
    let at;
    for (let i = 0; i < 60; i++) {
      at = await this.evaluate("() => document.readyState === 'complete' && location.href").catch((e) => e.message);
      if (at === url) return;
      await sleep(100);
    }
    throw new Error(`could not open ${url}; ${at}`);
  }
  bringToFront() { return this.do(["WebDriver:GetTitle"]); }
  close() { return this.do(["WebDriver:CloseWindow"]); }
  async evaluate(fn, ...args) {
    const script = `const done = arguments[arguments.length - 1], chrome = window.chrome;
      const args = JSON.parse(arguments[0]);
      Promise.resolve((${fn})(...args)).then((v) => done(JSON.stringify([v])), (e) => done("ERR " + e));`;
    const { value } = await this.do(["WebDriver:ExecuteAsyncScript", { script, args: [JSON.stringify(args)], scriptTimeout: 20000 }]);
    if (value?.startsWith("ERR ")) throw new Error(value);
    return value ? JSON.parse(value)[0] : undefined;
  }
  $eval(selector, fn) { return this.evaluate(`(s) => (${fn})(document.querySelector(s))`, selector); }
  async waitForFunction(fn, { timeout = 8000 } = {}) {
    for (const end = Date.now() + timeout; Date.now() < end; await sleep(80)) if (await this.evaluate(fn)) return;
    throw new Error(`waited too long for ${fn}`);
  }
  waitForSelector(s, o) { return this.waitForFunction(`() => !!document.querySelector(${JSON.stringify(s)})`, o); }
  $(selector) {
    return { boundingBox: () => this.$eval(selector, (e) => { e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }) };
  }
  pointer(...actions) { return this.do(["WebDriver:PerformActions", { actions: [{ type: "pointer", id: "mouse", parameters: { pointerType: "mouse" }, actions }] }]); }
  async click(selector) {
    const b = await this.$(selector).boundingBox();
    await this.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await this.pointer({ type: "pointerDown", button: 0 }, { type: "pointerUp", button: 0 });
  }
  mouse = {
    move: (x, y) => this.pointer({ type: "pointerMove", x: Math.round(x), y: Math.round(y), duration: 30 }),
    down: () => this.pointer({ type: "pointerDown", button: 0 }),
    up: () => this.pointer({ type: "pointerUp", button: 0 }),
  };
  key(...actions) { return this.do(["WebDriver:PerformActions", { actions: [{ type: "key", id: "keys", actions }] }]); }
  keyboard = {
    down: (k) => this.key({ type: "keyDown", value: keyOf(k) }),
    up: (k) => this.key({ type: "keyUp", value: keyOf(k) }),
    press: (k) => this.key({ type: "keyDown", value: keyOf(k) }, { type: "keyUp", value: keyOf(k) }),
  };
  async screenshot({ path: file }) {
    const { value } = await this.do(["WebDriver:TakeScreenshot", { full: true }]);
    fs.writeFileSync(file, Buffer.from(value, "base64"));
  }
}

export async function startFirefox({ root, early, prefs }) {
  const port = await freePort();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "gbb-firefox-"));
  buildFirefox(process.env.EXTENSION || root, folder, { keepManifest: !!process.env.EXTENSION });
  // The popup asks for the current tab. As a normal page it has to be told which one.
  fs.writeFileSync(path.join(folder, "blank.html"), "<!doctype html>");
  const popup = path.join(folder, "src/popup/");
  fs.writeFileSync(popup + "pick.js", `const query = chrome.tabs.query.bind(chrome.tabs), wanted = decodeURIComponent(location.hash.slice(1));
    chrome.tabs.query = async () => { const t = (await query({})).filter((t) => t.url === wanted); return t.length ? t : [{ id: -1, url: "about:newtab" }]; };`);
  fs.writeFileSync(popup + "test.html", fs.readFileSync(popup + "popup.html", "utf8").replace("<script", '<script src="pick.js"></script><script'));

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "gbb-profile-"));
  const all = {
    "marionette.port": port, "media.autoplay.default": 0, "full-screen-api.warning.timeout": 0,
    "full-screen-api.allow-trusted-requests-only": false, "extensions.webextensions.uuids": JSON.stringify({ [FIREFOX_ID]: UUID }),
    "browser.shell.checkDefaultBrowser": false, "browser.aboutwelcome.enabled": false, "termsofuse.bypassNotification": true,
    "datareporting.policy.dataSubmissionEnabled": false, "toolkit.telemetry.reportingpolicy.firstRun": false,
    "app.update.enabled": false, ...prefs,
  };
  fs.writeFileSync(path.join(profile, "user.js"), Object.entries(all).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join("\n"));
  const child = spawn(exe, ["--marionette", "--remote-debugging-port", String(await freePort()), "--profile", profile, "--no-remote",
    ...(process.env.HEADFUL ? [] : ["--headless"]), "--width=1300", "--height=860"], { env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1" }, stdio: process.env.DEBUG ? "inherit" : "ignore" });
  const ended = new Promise((ok) => child.on("close", ok));
  process.on("exit", () => child.kill());
  // Written once puppeteer's side is ready, which is needed for a shared session.
  for (let i = 0; !fs.existsSync(path.join(profile, "WebDriverBiDiServer.json")); i++) {
    if (i > 300) throw new Error("Firefox did not start");
    await sleep(100);
  }
  const m = await marionette(port);
  const browser = await joinSession(m);
  if (early) await early(browser);
  const install = () => browser.installExtension(folder);
  await install();
  await sleep(600);
  const base = `moz-extension://${UUID}/`;
  const open = async (url) => {
    const { handle } = await m.send("WebDriver:NewWindow", { type: "tab", focus: true });
    const p = new ExtensionPage(m, handle);
    await p.goto(url);
    return p;
  };
  const worker = await open(base + "blank.html"); // any extension page can use the storage API
  worker.quiet = true;
  const handles = async () => { await m.queue?.catch(() => {}); return m.send("WebDriver:GetWindowHandles"); };
  return {
    browser, worker, install, handles,
    openExtension: (file) => open(base + file),
    openPopup: (url) => open(`${base}src/popup/test.html#${encodeURIComponent(url)}`),
    closeExtras: async (keep) => { for (const h of await handles()) if (!keep.includes(h)) await new ExtensionPage(m, h).close().catch(() => {}); },
    urls: async () => { const out = []; for (const h of await handles()) out.push((await new ExtensionPage(m, h).do(["WebDriver:GetCurrentURL"])).value); return out; },
    close: async () => { await Promise.race([browser.close().catch(() => {}), sleep(3000)]);
      m.end();
      await Promise.race([ended, sleep(5000)]);
      for (const f of [folder, profile]) {
        // Windows can hold on to these for a while. They are in the temp folder, so leaving one is fine.
        try { fs.rmSync(f, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* in use */ }
      }
    },
  };
}
