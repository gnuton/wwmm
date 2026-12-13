(() => {
  "use strict";

  const EJS_CDN = "https://cdn.emulatorjs.org/stable/data/";
  const $ = (s) => document.querySelector(s);

  const el = {
    view: $("#player-view"),
    game: $("#game"),
    hud: $("#player-hud"),
    loading: $("#loading"),
    loadingTitle: $("#loading-title"),
    loadingDetail: $("#loading-detail"),
    error: $("#error"),
    errorMessage: $("#error-message"),
    backBtn: $("#back-btn"),
    errorBackBtn: $("#error-back-btn"),
    reloadBtn: $("#reload-btn"),
    fullscreenBtn: $("#fullscreen-btn"),
    coinHint: $("#coin-hint"),
    nowPlaying: $("#now-playing-title"),
  };

  let started = false;
  let activeGame = null;
  let loadHintTimer = null;
  let coinTimer = null;
  let pausedByModal = false;

  let loadingSlideTimer = null;
  let loadingSlides = [];
  let loadingSlideIndex = 0;

  const slideEl = {
    root: $("#loading-slideshow"),
    image: $("#loading-slide-image"),
    fallback: $("#loading-slide-fallback"),
    fallbackLogo: $("#loading-slide-fallback-logo"),
    kicker: $("#loading-slide-kicker"),
    value: $("#loading-slide-value"),
    sub: $("#loading-slide-sub"),
    dots: $("#loading-slide-dots"),
  };

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function initials(title) {
    return String(title || "").split(/[^A-Za-z0-9]+/).filter(Boolean).slice(0, 3).map((w) => w[0]).join("").toUpperCase().slice(0, 4) || "ARC";
  }

  function formatPlayers(v) {
    if (v === null || v === undefined || v === "") return "—";
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) return `${n}P`;
    return String(v);
  }

  function displayDeveloper(g) {
    if (!g) return "—";
    return g.developer || g.manufacturer || "—";
  }

  function formatButtonsControl(g) {
    if (!g) return "—";
    const control = typeof g.control === "string" ? g.control.trim() : "";
    const raw = g.buttons;
    let buttons = "";
    if (raw !== null && raw !== undefined && raw !== "") {
      if (typeof raw === "number" && Number.isFinite(raw)) {
        buttons = raw === 1 ? "1 button" : `${raw} buttons`;
      } else {
        const s = String(raw).trim();
        if (s) {
          const n = Number(s);
          if (Number.isFinite(n) && String(n) === s) buttons = n === 1 ? "1 button" : `${n} buttons`;
          else buttons = s;
        }
      }
    }
    if (buttons && control) {
      const bLower = buttons.toLowerCase();
      const cLower = control.toLowerCase();
      if (cLower.includes(bLower)) return control;
      return `${buttons} · ${control}`;
    }
    return buttons || control || "—";
  }

  function gameImageCandidatesFor(g) {
    if (!g) return [];
    const out = [];
    const seen = new Set();
    const add = (url) => {
      if (typeof url !== "string") return;
      const clean = url.trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      out.push(clean);
    };
    const id = typeof g.id === "string" ? g.id.trim() : "";
    add(g.image || (id ? `https://adb.arcadeitalia.net/media/mame/machines/${encodeURIComponent(id)}/ingame` : ""));
    add(g.imageTitle || (id ? `https://adb.arcadeitalia.net/media/mame/machines/${encodeURIComponent(id)}/title` : ""));
    if (id) add(`https://adb.arcadeitalia.net/media/mame/machines/${encodeURIComponent(id)}/cabinet`);
    return out;
  }

  function buildLoadingSlides(game) {
    const g = game || {};
    const title = g.title || "Game";
    const dev = displayDeveloper(g);
    const year = g.year ? String(g.year) : "—";
    const genre = g.genre || "—";
    const players = formatPlayers(g.players);
    const controls = formatButtonsControl(g);
    const rom = g.romFileName || (g.id ? `${g.id}.zip` : "—");
    const core = g.core || "arcade";
    const status = g.status || (g.romUrl ? "remote" : "local");
    const images = gameImageCandidatesFor(g);
    const image = images[0] || "";
    const image2 = images[1] || image;
    const preset = getActivePresetName();
    const tip = preset === "gamepad"
      ? "Press Select for coin, Start to begin (keyboard: 5 / 1)."
      : "Press 5 for coin, 1 to start.";
    const slides = [
      { kicker: "Now loading", value: title, sub: [dev !== "—" ? dev : null, year !== "—" ? year : null].filter(Boolean).join(" • ") || "Arcade classic", image },
      { kicker: "Developer / Maker", value: dev, sub: "Who made it", image: image2 },
      { kicker: "Year / System", value: year, sub: `${String(g.system || "mame").toUpperCase()} / ${String(core).toUpperCase()}`, image: image2 },
      { kicker: "Genre", value: genre, sub: `Players: ${players}`, image },
      { kicker: "Players", value: players, sub: "Cabinet/player support", image: image2 },
      { kicker: "Buttons / Control", value: controls, sub: "Input required", image },
      { kicker: "ROM / Core", value: rom, sub: `Core: ${core} · Status: ${status}`, image: image2 },
      { kicker: "Tip", value: tip, sub: "You can also use your own local ROM file.", image: "" }
    ];
    return slides.filter((s) => s && s.value);
  }

  function renderLoadingSlide(idx) {
    if (!slideEl.root) return;
    if (!loadingSlides.length) {
      slideEl.kicker.textContent = "Now loading";
      slideEl.value.textContent = activeGame ? (activeGame.title || "Game") : "—";
      slideEl.sub.textContent = "";
      if (slideEl.image) {
        slideEl.image.onload = null;
        slideEl.image.onerror = null;
        slideEl.image.hidden = true;
        slideEl.image.removeAttribute("src");
      }
      if (slideEl.fallback) slideEl.fallback.hidden = false;
      if (slideEl.dots) slideEl.dots.innerHTML = "";
      return;
    }
    loadingSlideIndex = ((idx % loadingSlides.length) + loadingSlides.length) % loadingSlides.length;
    const s = loadingSlides[loadingSlideIndex];
    slideEl.root.classList.remove("is-fading");
    // restart fade animation unless reduced motion
    if (!prefersReducedMotion()) {
      // force reflow
      void slideEl.root.offsetWidth;
      slideEl.root.classList.add("is-fading");
    }
    slideEl.kicker.textContent = s.kicker || "";
    slideEl.value.textContent = s.value || "—";
    slideEl.sub.textContent = s.sub || "";
    if (slideEl.fallbackLogo) slideEl.fallbackLogo.textContent = initials((activeGame && activeGame.title) || s.value || "ARC");

    const url = s.image || "";
    if (url && slideEl.image) {
      if (slideEl.fallback) slideEl.fallback.hidden = false;
      slideEl.image.hidden = true;
      slideEl.image.alt = (activeGame && activeGame.title) ? `${activeGame.title} artwork` : "Game artwork";
      slideEl.image.onload = () => {
        // ignore stale loads after slide/url changes
        if (slideEl.image.getAttribute("src") !== url) return;
        slideEl.image.hidden = false;
        if (slideEl.fallback) slideEl.fallback.hidden = true;
      };
      slideEl.image.onerror = () => {
        if (slideEl.image.getAttribute("src") !== url) return;
        slideEl.image.hidden = true;
        slideEl.image.removeAttribute("src");
        if (slideEl.fallback) slideEl.fallback.hidden = false;
      };
      // only set src if changed to avoid flicker
      if (slideEl.image.getAttribute("src") !== url) slideEl.image.src = url;
      else if (slideEl.image.complete && slideEl.image.naturalWidth > 0) { slideEl.image.hidden = false; if (slideEl.fallback) slideEl.fallback.hidden = true; }
    } else {
      if (slideEl.image) {
        slideEl.image.onload = null;
        slideEl.image.onerror = null;
        slideEl.image.hidden = true;
        slideEl.image.removeAttribute("src");
      }
      if (slideEl.fallback) slideEl.fallback.hidden = false;
    }

    if (slideEl.dots) {
      slideEl.dots.innerHTML = loadingSlides.map((_, i) => `<span class="loading-slide-dot ${i === loadingSlideIndex ? "is-active" : ""}"></span>`).join("");
    }
  }

  function stopLoadingSlideshow() {
    if (loadingSlideTimer) {
      window.clearInterval(loadingSlideTimer);
      loadingSlideTimer = null;
    }
    loadingSlides = [];
    loadingSlideIndex = 0;
    if (slideEl.image) {
      slideEl.image.onload = null;
      slideEl.image.onerror = null;
    }
    if (slideEl.root) {
      slideEl.root.classList.remove("is-fading");
      slideEl.root.hidden = true;
    }
  }

  function startLoadingSlideshow(game) {
    stopLoadingSlideshow();
    if (!slideEl.root) return;
    const g = game || activeGame;
    if (!g) {
      slideEl.root.hidden = true;
      return;
    }
    slideEl.root.hidden = false;
    loadingSlides = buildLoadingSlides(g);
    renderLoadingSlide(0);
    if (loadingSlides.length > 1 && !prefersReducedMotion()) {
      loadingSlideTimer = window.setInterval(() => {
        renderLoadingSlide(loadingSlideIndex + 1);
      }, 3200);
    }
  }

  function showLoading(title, detail) {
    el.loadingTitle.textContent = title || "Loading game";
    el.loadingDetail.textContent = detail || "Fetching emulator…";
    el.loading.hidden = false;
    el.error.hidden = true;
    if (activeGame) startLoadingSlideshow(activeGame);
    else stopLoadingSlideshow();
  }
  function hideLoading() {
    stopLoadingSlideshow();
    el.loading.hidden = true;
  }
  function showError(msg) {
    window.clearTimeout(loadHintTimer);
    hideLoading();
    el.errorMessage.textContent = msg || "Unknown error.";
    el.error.hidden = false;
  }
  function clearGameHost() {
    el.game.innerHTML = "";
  }

  function isFullscreen() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
  function requestFullscreen() {
    const root = document.documentElement;
    try {
      const p = root.requestFullscreen ? root.requestFullscreen() : root.webkitRequestFullscreen && root.webkitRequestFullscreen();
      if (p && p.catch) p.catch(() => {});
    } catch {}
  }
  function exitFullscreen() {
    try {
      const fn = document.exitFullscreen || document.webkitExitFullscreen;
      if (fn) { const p = fn.call(document); if (p && p.catch) p.catch(() => {}); }
    } catch {}
  }
  function updateFullscreenBtn() {
    el.fullscreenBtn.textContent = isFullscreen() ? "Exit Fullscreen" : "Fullscreen";
  }

  function bindOnce() {
    if (el.backBtn.dataset.bound) return;
    el.backBtn.dataset.bound = "1";
    el.backBtn.addEventListener("click", backToLibrary);
    el.errorBackBtn.addEventListener("click", backToLibrary);
    el.reloadBtn.addEventListener("click", () => window.location.reload());
    el.fullscreenBtn.addEventListener("click", () => { isFullscreen() ? exitFullscreen() : requestFullscreen(); });
    document.addEventListener("fullscreenchange", updateFullscreenBtn);
    document.addEventListener("webkitfullscreenchange", updateFullscreenBtn);
  }

  function backToLibrary() {
    window.clearTimeout(loadHintTimer);
    window.clearTimeout(coinTimer);
    stopLoadingSlideshow();
    if (isFullscreen()) exitFullscreen();
    // EmulatorJS cannot be reliably re-initialized in-page; safest is reload when leaving after start.
    if (started) {
      window.location.href = window.location.pathname + window.location.hash.replace(/#.*/, "");
      return;
    }
    el.view.hidden = true;
    document.getElementById("launcher").hidden = false;
    hideLoading();
    el.error.hidden = true;
    el.hud.hidden = true;
  }

  function getActivePresetName() {
    try {
      if (window.ControlPresets && typeof window.ControlPresets.getActive === "function") {
        return window.ControlPresets.getActive();
      }
      return localStorage.getItem("wwwmame.controlPreset") || "gamepad";
    } catch (_) {
      return "gamepad";
    }
  }

  function applyControlPreset() {
    const presetName = getActivePresetName();
    if (window.WWWMAMEControls && typeof window.WWWMAMEControls.getControlsForPreset === "function") {
      window.EJS_defaultControls = window.WWWMAMEControls.getControlsForPreset(presetName);
    }
    // Keep coin/start hint consistent with the actual configured keyboard mapping.
    const hintText = document.getElementById("coin-hint-text");
    if (hintText) {
      if (presetName === "gamepad") {
        hintText.innerHTML = '<kbd>Select</kbd> Coin <span class="muted">·</span> <kbd>Start</kbd> Start <span class="muted">(keyboard: <kbd>5</kbd>/<kbd>1</kbd>)</span>';
      } else {
        hintText.innerHTML = '<kbd>5</kbd> Coin <span class="muted">·</span> <kbd>1</kbd> Start';
      }
    }
    return presetName;
  }

  async function launch(game, romSource) {
    bindOnce();
    if (started) {
      // Can't safely re-init EmulatorJS. Store intent and reload.
      const url = new URL(window.location.href);
      url.searchParams.set("game", game.id);
      url.searchParams.delete("autoplay");
      if (romSource instanceof Blob) {
        showError("A game is already loaded in this page session. Reload the page to play a different local ROM file.");
        el.view.hidden = false;
        document.getElementById("launcher").hidden = true;
        return;
      }
      window.location.href = url.toString();
      return;
    }

    activeGame = game;
    started = true;
    document.getElementById("launcher").hidden = true;
    el.view.hidden = false;
    el.error.hidden = true;
    el.hud.hidden = true;
    el.coinHint.hidden = true;
    el.coinHint.classList.remove("is-hidden");
    el.nowPlaying.textContent = game.title || "Game";
    clearGameHost();
    showLoading(`Loading ${game.title}`, "Starting EmulatorJS…");

    let gameUrl = "";
    let objectUrl = null;
    if (romSource instanceof Blob) {
      objectUrl = URL.createObjectURL(romSource);
      gameUrl = objectUrl;
    } else {
      gameUrl = String(romSource || game.romUrl || "");
    }
    if (!gameUrl) {
      showError("No ROM source provided. Use 'Load local ROM & Play' with a legally obtained ROM file.");
      started = false;
      return;
    }

    const activePreset = applyControlPreset();

    window.EJS_player = "#game";
    window.EJS_core = game.core || "arcade";
    window.EJS_gameUrl = gameUrl;
    window.EJS_gameName = game.id || game.title || "game";
    window.EJS_pathtodata = EJS_CDN;
    window.EJS_startOnLoaded = true;
    window.EJS_backgroundColor = "#000000";
    window.EJS_volume = 0.7;
    // Preserve the selected preset name for debugging/inspection.
    window.EJS_wwwmamePreset = activePreset;

    window.EJS_ready = () => { el.loadingDetail.textContent = "Emulator ready, starting ROM…"; };
    window.EJS_onGameStart = () => {
      window.clearTimeout(loadHintTimer);
      hideLoading();
      el.hud.hidden = false;
      el.coinHint.hidden = false;
      coinTimer = window.setTimeout(() => el.coinHint.classList.add("is-hidden"), 25000);
    };

    const existing = document.querySelector('script[data-ejs-loader="1"]');
    if (existing) existing.remove();
    const script = document.createElement("script");
    script.src = EJS_CDN + "loader.js";
    script.async = true;
    script.dataset.ejsLoader = "1";
    script.onerror = () => { showError("Failed to load EmulatorJS from CDN. Check your internet connection."); };
    document.body.appendChild(script);

    loadHintTimer = window.setTimeout(() => {
      if (el.loading.hidden) return;
      el.loadingDetail.textContent = "Still loading… large ROMs or slow connections can take a while. If it never starts, verify the ROM file is correct for this game/core.";
    }, 30000);

    // If the object URL was used, revoke later when page unloads.
    if (objectUrl) window.addEventListener("beforeunload", () => URL.revokeObjectURL(objectUrl), { once: true });
  }

  function getState() { return { started, activeGame, pausedByModal }; }
  function setPausedByModal(v) { pausedByModal = !!v; }

  window.Player = { launch, backToLibrary, getState, setPausedByModal, requestFullscreen, exitFullscreen, isFullscreen };
})();
