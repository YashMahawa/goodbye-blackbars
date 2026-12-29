(async () => {
  const GBB = globalThis.GBB;
  const $ = (id) => document.getElementById(id);
  let settings = await GBB.loadSettings();
  const mac = GBB.isMac();
  const layout = await navigator.keyboard?.getLayoutMap?.().catch(() => null);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const site = GBB.siteName(tab?.url || "");
  const siteOn = () => !settings.offSites.includes(site);

  let current = null, frameId = null, seen = 0, reachable = false;
  let holdUntil = 0; // while dragging, do not let older status messages fight the hand

  const tell = async (message, options) => {
    try { return await chrome.tabs.sendMessage(tab.id, message, options); } catch { return false; } // page without our script
  };
  const send = (action, value) => {
    if (frameId === null) return;
    tell({ type: "gbb:do", action, value }, { frameId });
    setTimeout(ask, 60);
  };

  // ---- shape buttons ----
  const shapes = [{ id: "", label: "Original" }, ...GBB.SHAPES];
  for (const s of shapes) {
    const b = document.createElement("button");
    b.textContent = s.label.replace(/(\.\d+):1$/, "$1");
    b.dataset.id = s.id;
    if (s.hint) b.title = `${s.label}, ${s.hint.toLowerCase()}`;
    b.onclick = () => send("shape", s.id);
    $("shapes").append(b);
  }

  for (const b of document.querySelectorAll(".choices button")) {
    b.onclick = () => {
      const { action } = b.parentNode.dataset;
      settings[action] = b.dataset.value;
      if (current) draw(current);
      send(action, b.dataset.value);
    };
  }

  // ---- drawing ----
  function empty(title, text, allow = false) {
    $("allow").hidden = !allow;
    $("controls").hidden = true;
    $("empty").hidden = false;
    $("empty-title").textContent = title;
    $("empty-text").textContent = text;
  }

  function drawWindow(s) {
    const box = $("finder").getBoundingClientRect(), a = s.aspect;
    const w = Math.min(box.width, box.height * a);
    $("frame").style.width = w + "px";
    $("frame").style.height = w / a + "px";
    const see = { w: Math.min(1, s.see.w), h: Math.min(1, s.see.h) };
    const left = GBB.clamp(s.fx - see.w / 2, 0, 1 - see.w), top = GBB.clamp(s.fy - see.h / 2, 0, 1 - see.h);
    Object.assign($("window").style, {
      left: left * 100 + "%", top: top * 100 + "%", width: see.w * 100 + "%", height: see.h * 100 + "%",
    });
    $("finder").classList.toggle("can-move", see.w < 0.995 || see.h < 0.995);
    const percent = Math.round(s.z * 100), slider = $("zoom");
    slider.min = Math.round(s.minZoom * 100);
    slider.value = percent;
    slider.style.setProperty("--at", GBB.clamp((percent - slider.min) / (slider.max - slider.min), 0, 1) * 100 + "%");
    $("percent").textContent = percent + "%";
  }

  function draw(s) {
    $("empty").hidden = true;
    $("controls").hidden = false;
    if (s.thumb) $("thumb").src = s.thumb; else if (s.access !== "ok") $("thumb").removeAttribute("src");
    if (performance.now() > holdUntil) drawWindow(s);
    $("crop").firstElementChild.textContent = s.changed ? "Show original" : "Crop black bars";
    $("crop").lastElementChild.textContent = GBB.keyParts(settings.keys.crop, mac, layout).join(mac ? "" : "+");
    $("crop").classList.toggle("undo", s.changed);
    $("auto").checked = s.auto;
    $("auto-note").textContent = s.paused ? "Paused for this video"
      : !s.auto ? "Crops by itself when bars appear"
      : s.kind === "manual" || s.kind === "shape" ? "Waiting while you use your own zoom"
      : settings.fullscreenOnly && !s.fullscreen ? "Starts in fullscreen"
      : "Follows the bars as they come and go";
    const notice = s.access === "hidden" ? "This site hides its picture from extensions, so bars can’t be found here. Pick a shape below or zoom by hand."
      : s.access === "locked" ? "This site limits what extensions can see. Bars are found once per video, and can’t be followed from scene to scene." : "";
    $("notice").hidden = !notice;
    $("notice").textContent = notice;
    $("subtitles").hidden = !s.subtitles;
    for (const b of document.querySelectorAll(".choices button")) {
      b.setAttribute("aria-pressed", String(settings[b.parentNode.dataset.action] === b.dataset.value));
    }
    for (const b of $("shapes").children) {
      b.setAttribute("aria-pressed", String(b.dataset.id ? s.shape === b.dataset.id : !s.changed));
    }
  }

  function drawSite() {
    $("site").hidden = !site;
    $("site-name").textContent = site === "Local files" ? "Use on local files" : `Use on ${site}`;
    $("site-on").checked = siteOn();
  }

  // ---- talking to the page ----
  let round = 0, best = null;
  chrome.runtime.onMessage.addListener((m, sender) => {
    if (m.type !== "gbb:status" || sender.tab?.id !== tab?.id || m.id !== round) return;
    if (best && best.score >= m.score) return;
    best = m;
    frameId = sender.frameId;
    current = m;
    seen = performance.now();
    draw(m);
  });

  let asked = 0;
  function ask() {
    round = Math.random();
    best = null;
    asked++;
    tell({ type: "gbb:query", id: round, thumb: asked % 2 === 1 });
  }

  const everywhere = { origins: ["<all_urls>"] };
  $("allow").onclick = () => {
    chrome.permissions.request(everywhere).then(() => tick());
    if (GBB.firefox) window.close(); // would cover Firefox's own question
  };

  async function tick() {
    if (!(await chrome.permissions.contains(everywhere))) {
      return empty("Needs your OK", "To find videos and crop them, the extension has to see the pages they are on. Everything stays on your computer.", true);
    }
    if (!siteOn()) { current = null; empty("Off for this site", "Turn it on below to crop and zoom videos here."); return; }
    ask();
    await new Promise((r) => setTimeout(r, 160));
    if (current && performance.now() - seen < 1500) return;
    current = null;
    frameId = null;
    reachable = await tell({ type: "gbb:ping" }, { frameId: 0 });
    if (reachable) empty("No video here yet", "Start a video on this page and the controls will show up.");
    else if (!site) empty("Nothing to crop here", "Open a page with a video, then come back.");
    else if (site === "Local files" && !GBB.firefox) empty("One more step", "For video files on your computer, turn on “Allow access to file URLs” in this extension’s details page.");
    else empty("Can’t reach this page", "Reload the page. If that doesn’t help, your browser doesn’t allow extensions here.");
  }

  // ---- input ----
  $("crop").onclick = () => send("crop");
  $("in").onclick = () => send("zoomIn");
  $("out").onclick = () => send("zoomOut");
  $("auto").onchange = (e) => send("auto", e.target.checked);
  $("settings").onclick = () => { chrome.runtime.openOptionsPage(); window.close(); };
  $("site-on").onchange = async (e) => {
    const list = settings.offSites.filter((s) => s !== site);
    if (!e.target.checked) list.push(site);
    settings.offSites = list;
    await chrome.storage.sync.set({ offSites: list });
    tick();
  };

  const local = (view) => {
    if (!current) return;
    const v = GBB.clampView(view, current.aspect, current.playerAspect, current.minZoom);
    Object.assign(current, v, { see: GBB.visible(v.z, current.aspect, current.playerAspect, v.sx) });
    holdUntil = performance.now() + 350;
    drawWindow(current);
    return v;
  };
  $("zoom").oninput = (e) => {
    if (!current) return;
    const v = local({ z: e.target.value / 100, fx: current.fx, fy: current.fy, sx: current.sx });
    send("zoomTo", v.z);
  };

  let grab = null;
  $("finder").onpointerdown = (e) => {
    if (!current || !$("finder").classList.contains("can-move")) return;
    grab = { x: e.clientX, y: e.clientY };
    $("finder").setPointerCapture(e.pointerId);
  };
  const move = (dx, dy) => { const v = local({ z: current.z, fx: current.fx + dx, fy: current.fy + dy, sx: current.sx }); send("lookAt", { fx: v.fx, fy: v.fy }); };
  $("finder").onpointermove = (e) => {
    if (!grab || !current) return;
    const f = $("frame").getBoundingClientRect();
    move((e.clientX - grab.x) / f.width, (e.clientY - grab.y) / f.height);
    grab = { x: e.clientX, y: e.clientY };
  };
  $("finder").onpointerup = $("finder").onpointercancel = () => (grab = null);
  $("finder").addEventListener("wheel", (e) => {
    e.preventDefault();
    if (!current) return;
    const v = local({ z: current.z * Math.exp(-GBB.clamp(e.deltaY, -200, 200) * 0.0011), fx: current.fx, fy: current.fy, sx: current.sx });
    send("zoomTo", v.z);
  }, { passive: false });
  $("finder").onkeydown = (e) => {
    const d = { ArrowLeft: [-0.03, 0], ArrowRight: [0.03, 0], ArrowUp: [0, -0.03], ArrowDown: [0, 0.03] }[e.key];
    if (d && current) { e.preventDefault(); move(...d); }
  };

  chrome.storage.onChanged.addListener(async () => { settings = await GBB.loadSettings(); drawSite(); });
  drawSite();
  await tick();
  setInterval(tick, 500);
})();
