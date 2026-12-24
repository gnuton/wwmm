(() => {
  "use strict";

  const LAYER_ID = "player-art";
  const VIEW_CLASS = "has-player-art";
  const PLATFORM_ATTR = "data-player-art-platform";
  const DEFAULT_HUE = 38;
  const DEFAULT_HUE2 = 8;

  let observer = null;
  let layer = null;
  let hostEl = null;
  let viewEl = null;
  let currentArt = null;
  let currentId = null;
  let reattaching = false;
  let contextMenuHandler = null;

  function resolveArt(gameOrPlatform) {
    try {
      const core = window.PlayerArtCore;
      if (!core || typeof core.getArt !== "function") return null;
      return window.PlayerArtCore.getArt(gameOrPlatform) || null;
    } catch (_) {
      return null;
    }
  }

  function resolveView(host) {
    try {
      if (host && typeof host.closest === "function") {
        const view = host.closest("#player-view");
        if (view) return view;
      }
    } catch (_) { /* fall through */ }
    try {
      return document.getElementById("player-view");
    } catch (_) {
      return null;
    }
  }

  function disconnectObserver() {
    if (!observer) return;
    try { observer.disconnect(); } catch (_) { /* ignore */ }
    observer = null;
  }

  function removeLayer() {
    if (layer && layer.parentNode) {
      try { layer.parentNode.removeChild(layer); } catch (_) { /* ignore */ }
    }
    layer = null;
  }

  function unmount() {
    disconnectObserver();
    removeLayer();
    if (hostEl && contextMenuHandler) {
      try { hostEl.removeEventListener("contextmenu", contextMenuHandler); } catch (_) { /* ignore */ }
    }
    contextMenuHandler = null;
    if (viewEl) {
      if (viewEl.classList) {
        try { viewEl.classList.remove(VIEW_CLASS); } catch (_) { /* ignore */ }
      }
      try { viewEl.removeAttribute(PLATFORM_ATTR); } catch (_) { /* ignore */ }
      if (viewEl.dataset && Object.prototype.hasOwnProperty.call(viewEl.dataset, "playerArtPlatform")) {
        try { delete viewEl.dataset.playerArtPlatform; } catch (_) { /* ignore */ }
      }
    }
    if (hostEl) {
      try {
        if (hostEl.dataset && Object.prototype.hasOwnProperty.call(hostEl.dataset, "playerArtPlatform")) {
          delete hostEl.dataset.playerArtPlatform;
        }
      } catch (_) { /* ignore */ }
      try { hostEl.removeAttribute(PLATFORM_ATTR); } catch (_) { /* ignore */ }
    }
    currentArt = null;
    currentId = null;
    hostEl = null;
    viewEl = null;
    reattaching = false;
  }

  function appendSource(picture, source) {
    if (!source || !source.media) return;
    const src = source.srcset || source.src;
    if (!src) return;
    const node = document.createElement("source");
    node.setAttribute("media", source.media);
    node.setAttribute("srcset", src);
    picture.appendChild(node);
  }

  function buildWing(art, side, onBroken) {
    const picture = document.createElement("picture");
    picture.className = `player-art-side player-art-${side}`;
    const sources = Array.isArray(art.sources) ? art.sources : [];
    const mediaSources = sources.filter((source) => source && source.media).slice(0, 2);
    for (const source of mediaSources) appendSource(picture, source);
    const fallbackSource = sources.find((source) => source && !source.media && (source.src || source.srcset));
    const desktopSrc = (art.assets && art.assets.desktop)
      || (fallbackSource && (fallbackSource.src || fallbackSource.srcset))
      || "";
    const img = document.createElement("img");
    img.alt = "";
    img.setAttribute("alt", "");
    img.draggable = false;
    img.setAttribute("draggable", "false");
    img.decoding = "async";
    img.setAttribute("decoding", "async");
    img.setAttribute("src", desktopSrc);
    img.src = desktopSrc;
    img.addEventListener("error", () => {
      try { picture.classList.add("is-broken"); } catch (_) { /* ignore */ }
      if (typeof onBroken === "function") onBroken();
    });
    picture.appendChild(img);
    return picture;
  }

  function buildLayer(art, onBroken) {
    const node = document.createElement("div");
    node.id = LAYER_ID;
    node.className = "player-art";
    node.setAttribute("aria-hidden", "true");
    const hue = art.hue !== undefined && art.hue !== null ? art.hue : DEFAULT_HUE;
    const hue2 = art.hue2 !== undefined && art.hue2 !== null ? art.hue2 : DEFAULT_HUE2;
    if (node.style && typeof node.style.setProperty === "function") {
      node.style.setProperty("--player-art-h", String(hue));
      node.style.setProperty("--player-art-h2", String(hue2));
    }
    node.appendChild(buildWing(art, "left", onBroken));
    node.appendChild(buildWing(art, "right", onBroken));
    return node;
  }

  // EmulatorJS positions its right-click menu from offsetX/offsetY relative to
  // the event target, but appends the menu to #game. Because our art inset
  // shifts the canvas inside #game, re-anchor the menu to the actual pointer
  // coordinates after EmulatorJS's own handler has run. Right-click menus
  // opened from the toolbar (no contextmenu event) are left untouched.
  function placeContextMenu(event) {
    try {
      if (!event || (event.clientX === 0 && event.clientY === 0)) return;
      const root = document.documentElement;
      if (root && root.getAttribute && root.getAttribute("data-side-art") === "off") return;
      if (!hostEl || !viewEl || !viewEl.classList || !viewEl.classList.contains(VIEW_CLASS)) return;
      const menu = hostEl.querySelector(".ejs_context_menu");
      if (!menu || !menu.style || menu.style.display === "none") return;
      if (typeof menu.getBoundingClientRect !== "function" || typeof hostEl.getBoundingClientRect !== "function") return;
      const hostRect = hostEl.getBoundingClientRect();
      const menuRect = menu.getBoundingClientRect();
      const x = event.clientX - hostRect.left;
      const y = event.clientY - hostRect.top;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const flipX = x + menuRect.width > hostRect.width - 5;
      const flipY = y + menuRect.height > hostRect.height - 25;
      menu.style.left = `${Math.max(0, x - (flipX ? menuRect.width : 0))}px`;
      menu.style.top = `${Math.max(0, y - (flipY ? menuRect.height : 0))}px`;
    } catch (_) { /* decorative positioning best effort */ }
  }

  function mount(host, gameOrPlatform) {
    if (!host || typeof host.appendChild !== "function") {
      unmount();
      return null;
    }
    const art = resolveArt(gameOrPlatform);
    if (!art) {
      unmount();
      return null;
    }

    // Idempotently replace any previous observer/layer before mounting fresh.
    unmount();

    let nextLayer = null;
    nextLayer = buildLayer(art, () => {
      if (layer === nextLayer) unmount();
    });
    const nextView = resolveView(host);
    hostEl = host;
    viewEl = nextView;
    layer = nextLayer;
    currentArt = art;
    currentId = art.id || null;

    if (nextView && nextView.classList) {
      try { nextView.classList.add(VIEW_CLASS); } catch (_) { /* ignore */ }
    }
    if (currentId !== null) {
      try { host.setAttribute(PLATFORM_ATTR, String(currentId)); } catch (_) { /* ignore */ }
      if (nextView && nextView !== host) {
        try { nextView.setAttribute(PLATFORM_ATTR, String(currentId)); } catch (_) { /* ignore */ }
      }
    }

    try {
      if (typeof host.insertBefore === "function") host.insertBefore(nextLayer, host.firstChild || null);
      else host.appendChild(nextLayer);
    } catch (_) {
      try { host.appendChild(nextLayer); } catch (_) { /* ignore */ }
    }

    contextMenuHandler = placeContextMenu;
    if (typeof host.addEventListener === "function") {
      try { host.addEventListener("contextmenu", contextMenuHandler); } catch (_) { contextMenuHandler = null; }
    }

    const MutationObserverCtor = window.MutationObserver
      || (typeof MutationObserver !== "undefined" ? MutationObserver : null);
    if (typeof MutationObserverCtor === "function") {
      try {
        observer = new MutationObserverCtor(() => {
          if (reattaching || !layer || !hostEl || !currentArt) return;
          if (layer.parentNode === hostEl) return;
          reattaching = true;
          try {
            if (typeof hostEl.insertBefore === "function") {
              hostEl.insertBefore(layer, hostEl.firstChild || null);
            } else {
              hostEl.appendChild(layer);
            }
          } catch (_) {
            try { hostEl.appendChild(layer); } catch (_) { /* ignore */ }
          } finally {
            reattaching = false;
            if (observer && typeof observer.takeRecords === "function") {
              try { observer.takeRecords(); } catch (_) { /* ignore */ }
            }
          }
        });
        observer.observe(host, { childList: true });
      } catch (_) {
        observer = null;
      }
    }

    return art;
  }

  function getCurrent() {
    return currentId;
  }

  window.PlayerArt = { mount, unmount, getCurrent };
})();
