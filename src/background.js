// Chrome runs this as a service worker. Firefox loads these from the manifest.
if (typeof importScripts === "function") importScripts("core/settings.js", "core/detect.js", "content/sampler.js");

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  chrome.action.setBadgeBackgroundColor({ color: "#ffc531" });
  chrome.action.setBadgeTextColor?.({ color: "#1a1500" });
  if (reason === "install") chrome.runtime.openOptionsPage();
  if (!GBB.firefox) startInOpenTabs(); // Firefox does this by itself
});
chrome.permissions.onAdded.addListener(({ origins }) => { if (origins?.length) startInOpenTabs(); });

// Start working in tabs that are already open, with no reload needed.
async function startInOpenTabs() {
  const [script] = chrome.runtime.getManifest().content_scripts;
  for (const tab of await chrome.tabs.query({ url: ["http://*/*", "https://*/*"] })) {
    if (tab.discarded) continue;
    chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: script.js }).catch(() => {});
  }
}

// A shortcut pressed in a frame without a video: pass it to the frame that has it.
async function relay(tabId, action) {
  const id = crypto.randomUUID();
  let best = null;
  const collect = (m, sender) => {
    if (m.type === "gbb:status" && m.id === id && sender.tab?.id === tabId && (!best || m.score > best.score)) {
      best = { score: m.score, frameId: sender.frameId };
    }
  };
  chrome.runtime.onMessage.addListener(collect);
  chrome.tabs.sendMessage(tabId, { type: "gbb:query", id }).catch(() => {});
  await wait(90);
  chrome.runtime.onMessage.removeListener(collect);
  if (best) chrome.tabs.sendMessage(tabId, { type: "gbb:do", action }, { frameId: best.frameId }).catch(() => {});
}

// For videos that cannot be read directly: look at the visible tab, find the
// bars, throw the picture away. Nothing is stored or sent anywhere.
async function shot(tab, rect, width) {
  const now = await chrome.tabs.get(tab.id);
  if (!now.active) return {};
  const url = await chrome.tabs.captureVisibleTab(now.windowId, { format: "jpeg", quality: 80 });
  const image = await createImageBitmap(await (await fetch(url)).blob());
  const k = image.width / width;
  try {
    const planes = await GBB.planesFrom(image, rect.x * k, rect.y * k, rect.w * k, rect.h * k);
    // Player buttons may be on screen, so judge "nothing there" by the middle.
    const [p] = planes;
    let lit = 0;
    for (let y = Math.floor(p.h * 0.25); y < p.h * 0.75; y++) for (let x = 0; x < p.w; x++) if (p.v[y * p.w + x] > 12) lit++;
    return { ...GBB.detect(...planes), blank: lit < p.w * p.h * 0.002 };
  } finally { image.close(); }
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!sender.tab) return;
  if (m.type === "gbb:relay") relay(sender.tab.id, m.action);
  else if (m.type === "gbb:badge") {
    chrome.action.setBadgeText({ tabId: sender.tab.id, text: m.zoom && m.zoom !== 100 ? String(m.zoom) : "" }).catch(() => {});
  } else if (m.type === "gbb:shot") {
    shot(sender.tab, m.rect, m.width).then(reply, () => reply({}));
    return true;
  }
});
