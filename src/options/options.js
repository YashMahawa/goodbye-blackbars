(async () => {
  const GBB = globalThis.GBB;
  const $ = (id) => document.getElementById(id);
  const mac = GBB.isMac();
  const layout = await navigator.keyboard?.getLayoutMap?.().catch(() => null);
  let settings = await GBB.loadSettings();
  const save = (patch) => { Object.assign(settings, patch); draw(); return chrome.storage.sync.set(patch); };

  const showKeys = (el, combo) => {
    el.replaceChildren();
    const parts = GBB.keyParts(combo, mac, layout);
    parts.forEach((p, i) => {
      if (i) el.append(" ");
      const k = document.createElement("kbd");
      k.textContent = p;
      el.append(k);
    });
  };

  // ---- demo clip ----
  const demo = $("demo");
  demo.addEventListener("ended", () => { demo.currentTime = 0; demo.play(); });
  demo.play().catch(() => {});
  $("full").onclick = () => $("player").requestFullscreen();
  document.querySelectorAll("[data-alt]").forEach((k) => (k.textContent = mac ? "⌥" : "Alt"));

  // ---- switches and choices ----
  for (const el of document.querySelectorAll("[data-set]")) {
    el.onchange = () => save({ [el.dataset.set]: el.checked });
  }
  for (const el of document.querySelectorAll("[type=radio]")) {
    el.onchange = () => save({ [el.name]: el.value });
  }
  const showLimit = (v) => {
    $("limit-value").textContent = v + "%";
    $("limit").style.setProperty("--at", ((v - 120) / 230) * 100 + "%");
  };
  $("limit").oninput = (e) => showLimit(e.target.value);
  $("limit").onchange = (e) => save({ limit: e.target.value / 100 });

  // ---- shortcuts ----
  let recording = null;
  const rows = {};
  for (const [action, label] of GBB.ACTIONS) {
    const row = document.createElement("div");
    row.className = "key";
    const name = document.createElement("span");
    name.textContent = label;
    const set = document.createElement("button");
    set.className = "set";
    set.onclick = () => (recording === action ? cancel() : record(action));
    set.onblur = () => recording === action && cancel();
    const clear = document.createElement("button");
    clear.className = "icon-button";
    clear.textContent = "×";
    clear.title = "Remove shortcut";
    clear.setAttribute("aria-label", `Remove the shortcut for: ${label}`);
    clear.onclick = () => { save({ keys: { ...settings.keys, [action]: "" } }); note(""); };
    row.append(name, set, clear);
    $("keys").append(row);
    rows[action] = { set, clear, label };
  }
  const note = (text) => ($("key-note").textContent = text);
  function record(action) {
    recording = action;
    note("Press the new keys. Esc cancels.");
    draw();
  }
  function cancel() { recording = null; note(""); draw(); }

  // Called by recorder.js.
  const capture = (e) => {
    if (!recording || GBB.keyFromEvent(e) === "Tab") return; // Tab moves on, which cancels
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type !== "keydown" || e.repeat) return;
    if (e.code === "Escape") return cancel();
    const combo = GBB.keyFromEvent(e);
    if (!combo) return;
    const action = recording;
    const keys = { ...settings.keys, [action]: combo };
    const clash = Object.keys(settings.keys).find((a) => a !== action && settings.keys[a] === combo);
    if (clash) keys[clash] = "";
    recording = null;
    save({ keys });
    note(clash ? `Saved. “${rows[clash].label}” used those keys, so it has no shortcut now.`
      : combo.includes("+") ? "Saved." : "Saved. A single key can clash with a site’s own shortcuts. If it does, add Alt or Ctrl.");
  };
  GBB.captureKeys = capture;
  $("keys-reset").onclick = () => { save({ keys: { ...GBB.DEFAULTS.keys } }); note("Default shortcuts restored."); };

  // ---- drawing ----
  function draw() {
    for (const el of document.querySelectorAll("[data-set]")) el.checked = !!settings[el.dataset.set];
    for (const el of document.querySelectorAll("[type=radio]")) el.checked = settings[el.name] === el.value;
    for (const el of document.querySelectorAll("[data-key]")) showKeys(el, settings.keys[el.dataset.key]);
    $("limit").value = Math.round(settings.limit * 100);
    showLimit($("limit").value);
    $("fill-note").textContent = {
      fill: "No bars at all. The far edges of the picture may be cut off.",
      whole: "Never cuts the picture. Best on ultrawide screens.",
      stretch: "No bars and nothing cut off, but people and things look too tall or too wide.",
    }[settings.fill];
    $("subtitles-note").textContent = {
      keep: "When text that is part of the video sits in the bottom bar, crop less so you can still read it.",
      stop: "When text that is part of the video sits in the bottom bar, show the original.",
      ignore: "Crop the bar, even if there is text in it.",
    }[settings.subtitles];
    for (const [action, { set, clear, label }] of Object.entries(rows)) {
      const combo = settings.keys[action], active = recording === action;
      set.classList.toggle("wait", active);
      set.classList.toggle("none", !combo && !active);
      if (active) set.textContent = "Press keys…";
      else if (combo) showKeys(set, combo);
      else set.textContent = "Not set";
      set.setAttribute("aria-label", `${label}: ${GBB.keyParts(combo, mac, layout).join(" ") || "not set"}. Click to change.`);
      clear.style.visibility = combo ? "" : "hidden";
    }
    $("sites").hidden = !settings.offSites.length;
    $("site-list").replaceChildren(...settings.offSites.map((s) => {
      const row = document.createElement("div");
      row.className = "line";
      const b = document.createElement("button");
      b.className = "plain";
      b.textContent = "Turn on again";
      b.onclick = () => save({ offSites: settings.offSites.filter((x) => x !== s) });
      row.append(s, b);
      return row;
    }));
  }
  chrome.storage.onChanged.addListener(async () => { settings = await GBB.loadSettings(); draw(); });
  draw();
})();
