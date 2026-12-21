(() => {
  "use strict";

  const EJS_CDN = "https://cdn.emulatorjs.org/stable/data/";
  // FBNeo mouse/trackball device selection needs EmulatorJS 4.3+ and the
  // matching core build, currently published on the nightly CDN.
  const EJS_CDN_NIGHTLY = "https://cdn.emulatorjs.org/nightly/data/";
  const MOUSE_TRACKBALL_OPTION = "controller-port-device-p1";
  const MOUSE_TRACKBALL_DEVICE_ID = "773"; // FBNeo RETROMOUSE_BALL ("Mouse (ball only)")
  const LOCK_MOUSE_OPTION = "lockMouse";
  const $ = (s) => document.querySelector(s);

  function getStorage() {
    try { return window.localStorage; } catch (_) { return null; }
  }

  function getDeviceApi() {
    try { return window.WWWMAMEDevice || null; } catch (_) { return null; }
  }

  function isArcadeCore(game) {
    const core = String((game && game.core) || "").toLowerCase();
    return core === "arcade" || core === "fbneo";
  }

  function isBackEvent(e) {
    if (!e) return false;
    if (e.key === "Escape" || e.key === "Esc") return true;
    const dev = getDeviceApi();
    return !!(dev && typeof dev.isBackEvent === "function" && dev.isBackEvent(e));
  }

  const el = {
    view: $("#player-view"),
    game: $("#game"),
    hud: $("#player-hud"),
    hudScrim: $("#player-hud-scrim"),
    loading: $("#loading"),
    loadingTitle: $("#loading-title"),
    loadingDetail: $("#loading-detail"),
    error: $("#error"),
    errorMessage: $("#error-message"),
    backBtn: $("#back-btn"),
    hudToggle: $("#player-hud-toggle"),
    errorBackBtn: $("#error-back-btn"),
    reloadBtn: $("#reload-btn"),
    fullscreenBtn: $("#fullscreen-btn"),
    coinHint: $("#coin-hint"),
    nowPlaying: $("#now-playing-title"),
    controlsOverlay: $("#game-controls-overlay"),
    controlsCard: $("#game-controls-card"),
    controlsDock: $("#game-controls-dock"),
    dockStatus: $("#gc-dock-status"),
    dockStartBtn: $("#gc-dock-start-btn"),
    dockShowBtn: $("#gc-dock-show-btn"),
    dockBackBtn: $("#gc-dock-back-btn"),
  };

  let started = false;          // real EJS loader has been appended
  let activeGame = null;
  let loadHintTimer = null;
  let coinTimer = null;
  let overlayPauseReasons = new Set();
  let pausedByOverlay = false;
  let pendingLaunch = null;     // { game, romSource }
  let preflightVisible = false;
  let activeControlsModel = null;
  let cardInputCleanup = null;

  function disposeCardInput() {
    if (typeof cardInputCleanup === "function") {
      try { cardInputCleanup(); } catch (_) { /* ignore */ }
    }
    cardInputCleanup = null;
  }

  function hideCardToDock(mode) {
    disposeCardInput();
    if (el.controlsOverlay) el.controlsOverlay.hidden = true;
    preflightVisible = false;
    showDock(mode);
  }

  function pauseForOverlay(reason) {
    const id = reason || "overlay";
    overlayPauseReasons.add(id);
    if (!started) return false;
    const emu = window.EJS_emulator;
    if (!emu || typeof emu.pause !== "function") return false;
    try {
      if (!emu.paused) {
        emu.pause();
        pausedByOverlay = true;
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function resumeFromOverlay(reason) {
    if (reason) overlayPauseReasons.delete(reason);
    if (overlayPauseReasons.size > 0) return;
    if (!pausedByOverlay) return;
    pausedByOverlay = false;
    const emu = window.EJS_emulator;
    try {
      if (emu && typeof emu.play === "function") emu.play();
    } catch (_) { /* ignore */ }
  }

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
  function clearGameHost() { el.game.innerHTML = ""; }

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
  function isHudMenuOpen() {
    return !!(el.hud && el.hud.classList.contains("is-open"));
  }
  function setHudMenuOpen(open) {
    const next = !!open;
    if (!next && isHudMenuOpen()) {
      const active = document.activeElement;
      if (active && active !== el.hudToggle && el.hud && el.hud.contains(active)) {
        const toggle = el.hudToggle;
        const visible = toggle && typeof toggle.getClientRects === "function" && toggle.getClientRects().length > 0;
        if (visible) {
          try { toggle.focus({ preventScroll: true }); } catch (_) { try { toggle.focus(); } catch (_) {} }
        }
      }
    }
    if (el.hud) el.hud.classList.toggle("is-open", next);
    if (el.hudScrim) el.hudScrim.hidden = !next;
    if (el.hudToggle) el.hudToggle.setAttribute("aria-expanded", next ? "true" : "false");
  }

  function bindOnce() {
    if (el.backBtn.dataset.bound) return;
    el.backBtn.dataset.bound = "1";
    el.backBtn.addEventListener("click", backToLibrary);
    el.errorBackBtn.addEventListener("click", backToLibrary);
    el.reloadBtn.addEventListener("click", () => window.location.reload());
    const root = document.documentElement;
    if (el.fullscreenBtn) {
      const hasFullscreenApi = !!(root.requestFullscreen || root.webkitRequestFullscreen);
      const fullscreenAllowed = document.fullscreenEnabled !== false && document.webkitFullscreenEnabled !== false;
      if (!hasFullscreenApi || !fullscreenAllowed) el.fullscreenBtn.hidden = true;
      el.fullscreenBtn.addEventListener("click", () => { isFullscreen() ? exitFullscreen() : requestFullscreen(); });
    }
    document.addEventListener("fullscreenchange", updateFullscreenBtn);
    document.addEventListener("webkitfullscreenchange", updateFullscreenBtn);

    if (el.hudToggle) {
      el.hudToggle.addEventListener("click", () => setHudMenuOpen(!isHudMenuOpen()));
    }
    if (el.hudScrim) {
      el.hudScrim.addEventListener("click", () => setHudMenuOpen(false));
    }
    if (el.hud) {
      el.hud.addEventListener("click", (e) => {
        const btn = e.target && typeof e.target.closest === "function" ? e.target.closest("button") : null;
        if (btn && btn !== el.hudToggle) setHudMenuOpen(false);
      });
    }
    try {
      if (typeof window.matchMedia === "function") {
        const compactHud = window.matchMedia("(max-width: 760px), (max-aspect-ratio: 4/5), (hover: none) and (pointer: coarse)");
        if (compactHud) {
          const onCompactChange = (event) => {
            setHudMenuOpen(false);
            if (!event || !event.matches) return;
            const active = document.activeElement;
            if (active && active !== el.hudToggle && el.hud && el.hud.contains(active)) {
              const toggle = el.hudToggle;
              if (toggle && typeof toggle.getClientRects === "function" && toggle.getClientRects().length > 0) {
                try { toggle.focus({ preventScroll: true }); } catch (_) { try { toggle.focus(); } catch (_) {} }
              }
            }
          };
          if (typeof compactHud.addEventListener === "function") compactHud.addEventListener("change", onCompactChange);
          else if (typeof compactHud.addListener === "function") compactHud.addListener(onCompactChange);
        }
      }
    } catch (_) { /* ignore */ }

    if (el.dockShowBtn) el.dockShowBtn.addEventListener("click", () => {
      if (pendingLaunch && !started) showControlsCard("preflight");
      else if (started && !el.hud.hidden) showControlsCard("modal");
      else showControlsCard("loading");
    });
    if (el.dockBackBtn) el.dockBackBtn.addEventListener("click", backToLibrary);
    if (el.dockStartBtn) el.dockStartBtn.addEventListener("click", startPendingLaunch);

    const gcBtn = document.getElementById("player-game-controls-btn");
    if (gcBtn) gcBtn.addEventListener("click", () => {
      if (!activeGame && !pendingLaunch) return;
      showControlsCard(pendingLaunch && !started ? "preflight" : "modal");
    });

    if (el.controlsOverlay) el.controlsOverlay.addEventListener("click", (e) => {
      if (e.target !== el.controlsOverlay) return;
      // Backdrop click: hide to dock during preflight/loading, close during modal.
      if (pendingLaunch && !started) {
        hideCardToDock("preflight");
      } else if (started && el.hud.hidden) {
        hideCardToDock("loading");
      } else {
        hideControlsUi();
      }
    });

    document.addEventListener("keydown", (e) => {
      if (!isBackEvent(e)) return;
      if (el.controlsOverlay && !el.controlsOverlay.hidden) {
        // Preflight: hide to dock (keeps start path). Loading: hide to loading dock. Modal during play: close.
        if (pendingLaunch && !started) {
          hideCardToDock("preflight");
        } else if (started && el.hud.hidden) {
          hideCardToDock("loading");
        } else {
          hideControlsUi();
        }
        e.preventDefault();
        return;
      }
      if (isHudMenuOpen()) {
        setHudMenuOpen(false);
        e.preventDefault();
      }
    });
  }

  function getActivePresetName() {
    try {
      if (window.WWWMAMEControls && typeof window.WWWMAMEControls.readStoredPreset === "function") {
        return window.WWWMAMEControls.readStoredPreset(getStorage());
      }
      if (window.ControlPresets && typeof window.ControlPresets.getActive === "function") {
        return window.ControlPresets.getActive();
      }
      return "gamepad";
    } catch (_) {
      return "gamepad";
    }
  }

  function getMappingClassForGame(game) {
    try {
      if (window.GameControls && typeof window.GameControls.getModel === "function") {
        const model = window.GameControls.getModel(game, getActivePresetName());
        return (model && model.mappingClass) || "fbneo-generic";
      }
    } catch (_) {}
    return "fbneo-generic";
  }

  function applyControlPreset(game) {
    const presetName = getActivePresetName();
    const mappingClass = getMappingClassForGame(game || activeGame);
    if (window.WWWMAMEControls && typeof window.WWWMAMEControls.getControlsForPreset === "function") {
      window.EJS_defaultControls = window.WWWMAMEControls.getControlsForPreset(presetName, mappingClass);
    }
    // Keep coin/start hint consistent with the configured mapping and the
    // detected controller family (Xbox View/Menu, PS Share/Options, touch, ...).
    const hintText = document.getElementById("coin-hint-text");
    if (hintText) {
      const dev = getDeviceApi();
      const info = dev ? dev.detectBrowser() : null;
      if (info && info.isTouchPrimary) {
        hintText.innerHTML = '<kbd>Coin</kbd> then <kbd>Start</kbd> <span class="muted">(on-screen buttons)</span>';
      } else if (presetName === "gamepad" && dev) {
        const labels = dev.getCoinStartLabels(info);
        hintText.innerHTML = `<kbd>${labels.coin}</kbd> Coin <span class="muted">·</span> <kbd>${labels.start}</kbd> Start <span class="muted">(coin first · keyboard: <kbd>5</kbd>/<kbd>1</kbd>)</span>`;
      } else {
        hintText.innerHTML = '<kbd>5</kbd> Coin <span class="muted">·</span> <kbd>1</kbd> Start <span class="muted">(coin first)</span>';
      }
    }
    return { presetName, mappingClass };
  }

  function resolveTrackballState(game) {
    const dev = getDeviceApi();
    if (!dev || !isArcadeCore(game)) {
      return { enabled: false, primaryControl: "unknown", preference: "auto", hasFinePointer: false };
    }
    const entry = window.GameControls && typeof window.GameControls.getEntry === "function"
      ? window.GameControls.getEntry(game && game.id)
      : null;
    const primaryControl = entry && entry.primaryControl ? entry.primaryControl : "unknown";
    const preference = dev.getTrackballPreference(getStorage());
    const info = dev.detectBrowser();
    const enabled = dev.shouldEnableMouseTrackball({
      primaryControl,
      preference,
      hasFinePointer: info.hasFinePointer,
    });
    return { enabled, primaryControl, preference, hasFinePointer: info.hasFinePointer };
  }

  function resolveTouchPreset(game, mappingClass) {
    const dev = getDeviceApi();
    const info = dev ? dev.detectBrowser() : null;
    if (!info || !info.isTouchPrimary) return null;
    const api = window.WWWMAMETouchControls;
    if (!api || typeof api.getPreset !== "function") return null;
    const entry = window.GameControls && typeof window.GameControls.getEntry === "function"
      ? window.GameControls.getEntry(game && game.id)
      : null;
    return api.getPreset({
      mappingClass: mappingClass || getMappingClassForGame(game),
      buttons: entry && typeof entry.buttons === "number" ? entry.buttons : null,
      primaryControl: entry && entry.primaryControl ? entry.primaryControl : "unknown",
      labels: entry && Array.isArray(entry.labels) ? entry.labels : [],
    });
  }

  function getDeviceCardOpts(game, trackball, touchPreset) {
    const dev = getDeviceApi();
    const info = dev ? dev.detectBrowser() : null;
    const hints = dev && info ? dev.hints(info) : [];
    return {
      trackballHint: trackball && trackball.enabled
        ? "Mouse trackball is enabled for this game: click the game screen to capture the mouse, press Esc to release."
        : "",
      touch: !!(info && info.isTouchPrimary),
      touchHint: touchPreset ? `Touch controls: ${touchPreset.label}.` : "",
      deviceHint: hints.length ? hints[0] : "",
      padLabels: dev && info ? dev.getCoinStartLabels(info) : null,
    };
  }

  function hideControlsUi() {
    disposeCardInput();
    preflightVisible = false;
    if (el.controlsOverlay) el.controlsOverlay.hidden = true;
    if (el.controlsDock) el.controlsDock.hidden = true;
    resumeFromOverlay("game-controls");
    // Closing the modal drops focus on a hidden button; return it to the HUD.
    if (started && el.hud && !el.hud.hidden) {
      const targets = [el.hudToggle, document.getElementById("player-game-controls-btn")];
      for (const target of targets) {
        if (!target || typeof target.getClientRects !== "function") continue;
        if (target.getClientRects().length === 0) continue;
        try { target.focus({ preventScroll: true }); } catch (_) { try { target.focus(); } catch (_) {} }
        break;
      }
    }
  }

  function showDock(mode) {
    if (!el.controlsDock) return;
    el.controlsDock.hidden = false;
    const hasPending = !!pendingLaunch && !started;
    if (el.dockStartBtn) el.dockStartBtn.hidden = !(hasPending && mode !== "loading");
    if (el.dockStatus) {
      if (mode === "loading") el.dockStatus.textContent = "Loading ROM… controls hidden";
      else if (hasPending) el.dockStatus.textContent = "Controls hidden — ready to start";
      else el.dockStatus.textContent = "Controls hidden";
    }
  }

  function bindCardButtons(mode) {
    if (!el.controlsCard) return;
    const startBtn = el.controlsCard.querySelector("#gc-start-btn");
    const hideBtn = el.controlsCard.querySelector("#gc-hide-btn");
    const backBtn = el.controlsCard.querySelector("#gc-back-btn");
    const closeBtn = el.controlsCard.querySelector("#gc-close-btn");
    if (startBtn) startBtn.addEventListener("click", startPendingLaunch);
    if (hideBtn) hideBtn.addEventListener("click", () => {
      hideCardToDock(started ? "loading" : "preflight");
    });
    if (closeBtn) closeBtn.addEventListener("click", () => hideControlsUi());
    if (backBtn) backBtn.addEventListener("click", backToLibrary);
  }

  function renderControlsCard(mode, loadingText) {
    if (!el.controlsOverlay || !el.controlsCard || !window.GameControls) return null;
    disposeCardInput();
    const presetName = getActivePresetName();
    const game = activeGame || (pendingLaunch && pendingLaunch.game) || {};
    const model = window.GameControls.getModel(game, presetName);
    activeControlsModel = model;
    const trackball = resolveTrackballState(game);
    const touchPreset = resolveTouchPreset(game, model.mappingClass);
    const opts = Object.assign({ mode, loadingText }, getDeviceCardOpts(game, trackball, touchPreset));
    el.controlsCard.innerHTML = window.GameControls.renderCard(model, opts);
    bindCardButtons(mode);
    return model;
  }

  function showControlsCard(mode, loadingText) {
    if (!el.controlsOverlay) return;
    setHudMenuOpen(false);
    if (el.controlsDock) el.controlsDock.hidden = true;
    const cardMode = mode || (pendingLaunch && !started ? "preflight" : "loading");
    const model = renderControlsCard(cardMode, loadingText);
    el.controlsOverlay.hidden = false;
    preflightVisible = true;
    if (cardMode === "modal") pauseForOverlay("game-controls");
    // focus primary action
    const primary = el.controlsCard && (el.controlsCard.querySelector("#gc-start-btn") || el.controlsCard.querySelector("#gc-close-btn") || el.controlsCard.querySelector("#gc-hide-btn"));
    if (primary) primary.focus({ preventScroll: true });
    if (model && el.controlsCard && cardInputCleanup === null && window.GameControls && typeof window.GameControls.bindCard === "function") {
      cardInputCleanup = window.GameControls.bindCard(el.controlsCard, model);
    }
  }

  function resolveLaunchInfo(game) {
    const api = typeof window !== "undefined" ? window.PlatformRegistry : null;
    if (!api || typeof api.getCurrent !== "function") {
      throw new Error("Platform registry is unavailable");
    }
    const current = api.getCurrent();
    if (!current) throw new Error("Platform registry is not loaded");
    if (typeof current.resolveGame !== "function") {
      throw new Error("Platform registry does not support resolveGame()");
    }
    return current.resolveGame(game);
  }

  function preparePlayerGame(game) {
    const info = resolveLaunchInfo(game);
    return {
      info,
      game: {
        ...game,
        core: info.core,
        platform: info.platform.id,
        system: info.platform.id,
        gameKey: info.gameKey,
      },
    };
  }

  function showLaunchError(game, error) {
    const title = game && typeof game === "object"
      ? (game.title || game.id || "game")
      : "game";
    const reason = error && error.message ? error.message : String(error);
    started = false;
    activeGame = null;
    pendingLaunch = null;
    activeControlsModel = null;
    hideControlsUi();
    hideLoading();
    window.clearTimeout(loadHintTimer);
    window.clearTimeout(coinTimer);
    const launcher = document.getElementById("launcher");
    if (launcher) launcher.hidden = true;
    el.view.hidden = false;
    if (el.hud) el.hud.hidden = true;
    setHudMenuOpen(false);
    if (el.coinHint) el.coinHint.hidden = true;
    if (el.nowPlaying) el.nowPlaying.textContent = title;
    clearGameHost();
    showError(`Cannot launch ${title}: ${reason}`);
  }

  function backToLibrary() {
    window.clearTimeout(loadHintTimer);
    window.clearTimeout(coinTimer);
    if (isFullscreen()) exitFullscreen();
    // EmulatorJS cannot be reliably re-initialized in-page; safest is reload when leaving after real start.
    if (started) {
      window.location.href = window.location.pathname + window.location.hash.replace(/#.*/, "");
      return;
    }
    // Preflight only: no loader was appended, safe to return without reload.
    pendingLaunch = null;
    activeGame = null;
    activeControlsModel = null;
    hideControlsUi();
    el.view.hidden = true;
    document.getElementById("launcher").hidden = false;
    hideLoading();
    el.error.hidden = true;
    el.hud.hidden = true;
    setHudMenuOpen(false);
    el.coinHint.hidden = true;
    clearGameHost();
  }

  async function launch(game, romSource) {
    bindOnce();
    let prepared;
    try {
      prepared = preparePlayerGame(game);
    } catch (error) {
      showLaunchError(game, error);
      return;
    }
    const launchGame = prepared.game;
    if (started) {
      // Can't safely re-init EmulatorJS. Store intent and reload.
      const url = new URL(window.location.href);
      url.searchParams.set("game", launchGame.gameKey);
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

    // If a preflight is already pending, replace it with the new selection.
    activeGame = launchGame;
    pendingLaunch = { game: launchGame, romSource };
    document.getElementById("launcher").hidden = true;
    el.view.hidden = false;
    el.error.hidden = true;
    el.hud.hidden = true;
    setHudMenuOpen(false);
    el.coinHint.hidden = true;
    el.coinHint.classList.remove("is-hidden");
    el.nowPlaying.textContent = launchGame.title || "Game";
    clearGameHost();
    hideLoading();

    // Ensure controls data is loaded (best effort; fallback is generic).
    try { if (window.GameControls && window.GameControls.load) await window.GameControls.load(); } catch (_) {}

    // Show pre-flight controls card. Do NOT load emulator/ROM until Start playing.
    showControlsCard("preflight");
  }

  function startPendingLaunch() {
    if (!pendingLaunch || started) return;
    const { game, romSource } = pendingLaunch;
    started = true; // real launch starts now (loader will be appended)

    let gameUrl = "";
    let objectUrl = null;
    if (romSource instanceof Blob) {
      objectUrl = URL.createObjectURL(romSource);
      gameUrl = objectUrl;
    } else {
      gameUrl = String(romSource || game.romUrl || "");
    }
    if (!gameUrl) {
      started = false;
      showError("No ROM source provided. Use 'Load local ROM & Play' with a legally obtained ROM file.");
      // Keep preflight state so user can go back; card hidden by error overlay is enough.
      hideCardToDock("preflight");
      return;
    }

    const { presetName, mappingClass } = applyControlPreset(game);
    const trackball = resolveTrackballState(game);
    const touchPreset = resolveTouchPreset(game, mappingClass);
    const ejsCdn = trackball.enabled ? EJS_CDN_NIGHTLY : EJS_CDN;
    const defaultOptions = {};
    if (trackball.enabled) {
      defaultOptions[MOUSE_TRACKBALL_OPTION] = MOUSE_TRACKBALL_DEVICE_ID;
      defaultOptions[LOCK_MOUSE_OPTION] = "enabled";
    }
    if (touchPreset) {
      // Hide EmulatorJS's floating menu button on touch (empty-zone bug #1221)
      // and enable the virtual gamepad on both stable and nightly builds.
      defaultOptions["menu-bar-button"] = "hidden";
      defaultOptions["virtual-gamepad"] = "enabled";
    }
    showControlsCard("loading", "Loading emulator and ROM…");

    window.EJS_player = "#game";
    window.EJS_core = game.core;
    window.EJS_gameUrl = gameUrl;
    window.EJS_gameName = game.gameKey || game.id || game.title || "game";
    window.EJS_pathtodata = ejsCdn;
    window.EJS_startOnLoaded = true;
    window.EJS_backgroundColor = "#000000";
    window.EJS_volume = 0.7;
    window.EJS_wwwmamePreset = presetName;
    window.EJS_wwwmameMappingClass = mappingClass;
    window.EJS_wwwmameTrackball = trackball.enabled;
    window.EJS_wwwmameTouchPreset = touchPreset ? touchPreset.id : null;
    window.EJS_defaultOptions = Object.keys(defaultOptions).length > 0 ? defaultOptions : undefined;
    try {
      if (touchPreset) {
        window.EJS_VirtualGamepadSettings = touchPreset.settings;
        // 1 = force mobile mode (stable 4.2.3 ignores string values; nightly accepts both).
        window.EJS_browserMode = 1;
      } else {
        delete window.EJS_VirtualGamepadSettings;
        delete window.EJS_browserMode;
      }
    } catch (_) { /* ignore */ }

    window.EJS_ready = () => {
      const t = document.getElementById("gc-loading-text");
      if (t) t.textContent = "Emulator ready, starting ROM…";
    };
    window.EJS_onGameStart = () => {
      window.clearTimeout(loadHintTimer);
      hideLoading();
      hideControlsUi();
      pendingLaunch = null;
      setHudMenuOpen(false);
      el.hud.hidden = false;
      el.coinHint.hidden = false;
      coinTimer = window.setTimeout(() => el.coinHint.classList.add("is-hidden"), 25000);
      // Stable EmulatorJS only auto-shows the virtual pad after a real touch
      // on its start button; with startOnLoaded we force it visible here.
      if (window.EJS_wwwmameTouchPreset) {
        try {
          const emu = window.EJS_emulator;
          if (emu && typeof emu.toggleVirtualGamepad === "function") {
            emu.toggleVirtualGamepad(true); // stable 4.2.3
          } else if (emu && emu.frontend && typeof emu.frontend.toggleVirtualGamepad === "function") {
            emu.frontend.toggleVirtualGamepad(true); // nightly 4.3+
          }
        } catch (_) { /* ignore */ }
      }
      // A Controls/Test Pad overlay may have been opened while the ROM was loading.
      if (overlayPauseReasons.size > 0) {
        const emu = window.EJS_emulator;
        try {
          if (emu && typeof emu.pause === "function" && !emu.paused) {
            emu.pause();
            pausedByOverlay = true;
          }
        } catch (_) { /* ignore */ }
      }
    };

    const existing = document.querySelector('script[data-ejs-loader="1"]');
    if (existing) existing.remove();
    const script = document.createElement("script");
    script.src = ejsCdn + "loader.js";
    script.async = true;
    script.dataset.ejsLoader = "1";
    script.onerror = () => { showError("Failed to load EmulatorJS from CDN. Check your internet connection."); hideControlsUi(); };
    document.body.appendChild(script);

    loadHintTimer = window.setTimeout(() => {
      const t = document.getElementById("gc-loading-text");
      if (t) t.textContent = "Still loading… large ROMs or slow connections can take a while. If it never starts, verify the ROM file is correct for this game/core.";
    }, 30000);

    if (objectUrl) window.addEventListener("beforeunload", () => URL.revokeObjectURL(objectUrl), { once: true });
  }

  function openGameControlsModal() {
    if (!activeGame) return;
    // Show controls as a modal overlay; showControlsCard("modal") pauses the game.
    showControlsCard("modal");
  }

  function getState() { return { started, activeGame, pausedByModal: pausedByOverlay, preflightVisible, hasPendingLaunch: !!pendingLaunch }; }
  function setPausedByModal(v) {
    if (v) pauseForOverlay("legacy-modal");
    else resumeFromOverlay("legacy-modal");
  }

  window.Player = { launch, backToLibrary, getState, setPausedByModal, pauseForOverlay, resumeFromOverlay, requestFullscreen, exitFullscreen, isFullscreen, openGameControlsModal, startPendingLaunch };
})();
