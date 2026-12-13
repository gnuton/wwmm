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

  function showLoading(title, detail) {
    el.loadingTitle.textContent = title || "Loading game";
    el.loadingDetail.textContent = detail || "Fetching emulator…";
    el.loading.hidden = false;
    el.error.hidden = true;
  }
  function hideLoading() { el.loading.hidden = true; }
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
