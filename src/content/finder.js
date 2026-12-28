// Finds the videos in this frame, including those inside shadow DOM.
(() => {
  const GBB = globalThis.GBB;

  const shadowOf = (el) => {
    // Chrome has a function for this, Firefox a property.
    try { return chrome.dom?.openOrClosedShadowRoot(el) || el.openOrClosedShadowRoot || el.shadowRoot; } catch { return el.shadowRoot; }
  };

  GBB.findVideos = () => {
    const found = [];
    const walk = (root) => {
      found.push(...root.querySelectorAll("video"));
      for (const el of root.querySelectorAll("*")) {
        if (!el.localName.includes("-") && !el.shadowRoot) continue;
        const inner = shadowOf(el);
        if (inner) walk(inner);
      }
    };
    walk(document);
    return found;
  };

  // Parent in the tree as rendered, crossing shadow roots and slots.
  GBB.parentOf = (node) => node.assignedSlot || node.parentElement ||
    (node.getRootNode() instanceof ShadowRoot ? node.getRootNode().host : null);

  // The fullscreen element, followed down into shadow roots.
  GBB.fullscreenElement = () => {
    let el = document.fullscreenElement;
    for (let inner; el && (inner = shadowOf(el)?.fullscreenElement); ) el = inner;
    return el;
  };

  GBB.holdsChildren = (el) => !/^(video|iframe|img|canvas|object|embed)$/.test(el.localName);

  GBB.inFullscreen = (video) => {
    const full = GBB.fullscreenElement();
    if (!full) return false;
    for (let n = video; n; n = GBB.parentOf(n)) if (n === full) return true;
    return false;
  };

  // How likely this is the video the person is watching. 0 means ignore it.
  GBB.score = (video) => {
    if (!video.isConnected || !video.videoWidth) return 0;
    const r = video.getBoundingClientRect();
    const w = Math.min(r.right, innerWidth) - Math.max(r.left, 0);
    const h = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
    if (w < 160 || h < 90) return 0;
    if (video.checkVisibility && !video.checkVisibility({ visibilityProperty: true })) return 0;
    let score = w * h;
    if (!video.paused) score *= 4;
    if (!video.muted) score *= 2;
    if (GBB.inFullscreen(video)) score *= 100;
    return score;
  };
})();
