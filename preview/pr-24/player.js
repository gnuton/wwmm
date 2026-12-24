(() => {
  "use strict";

  const EJS_CDN = "https://cdn.emulatorjs.org/stable/data/";
  // FBNeo mouse/trackball device selection needs EmulatorJS 4.3+ and the
  // matching core build, currently published on the nightly CDN.
  const EJS_CDN_NIGHTLY = "https://cdn.emulatorjs.org/nightly/data/";
  // EmulatorJS has no ScummVM core on its CDN. This self-hosted data tree on
  // GitHub Pages carries the EmulatorJS runtime, the ScummVM wasm core, its
  // report, and the on-demand ScummVM engine-data files (see README). The
  // supporting files live in the gh-pages branch under scummvm-core/ and are
  // preserved by the Pages deploy workflow.
  const SCUMMVM_EJS_DATA = "https://gnuton.github.io/wwmm/scummvm-core/data/";
  const MOUSE_TRACKBALL_OPTION = "controller-port-device-p1";
  const MOUSE_TRACKBALL_DEVICE_ID = "773"; // FBNeo RETROMOUSE_BALL ("Mouse (ball only)")
  const LOCK_MOUSE_OPTION = "lockMouse";
  const $ = (s) => document.querySelector(s);

  function isArcadeGame(game) {
    return !!(game && (game.core === "arcade" || game.core === "fbneo" || game.platform === "mame"));
  }

  function isDosGame(game) {
    return !!(game && game.core === "dosbox_pure");
  }

  function isScummvmGame(game) {
    return !!(game && (game.core === "scummvm" || game.platform === "scummvm"));
  }

  function isThreadedCoreGame(game) {
    return isDosGame(game) || isScummvmGame(game);
  }

  function getScummvmDataUrl() {
    try {
      if (typeof window.WWWMAME_SCUMMVM_DATA_URL === "string" && window.WWWMAME_SCUMMVM_DATA_URL.trim() !== "") {
        const custom = window.WWWMAME_SCUMMVM_DATA_URL.trim();
        return custom.endsWith("/") ? custom : `${custom}/`;
      }
    } catch (_) { /* ignore */ }
    return SCUMMVM_EJS_DATA;
  }

  function hasCrossOriginIsolation() {
    try {
      return window.crossOriginIsolated === true && typeof SharedArrayBuffer === "function";
    } catch (_) {
      return false;
    }
  }

  function getStorage() {
    try { return window.localStorage; } catch (_) { return null; }
  }

  function getDeviceApi() {
    try { return window.WWWMAMEDevice || null; } catch (_) { return null; }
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
    dockShowBtn: $("#gc-dock-show-btn"),
    dockBackBtn: $("#gc-dock-back-btn"),
  };

  let started = false;          // real EJS loader has been appended
  let activeGame = null;
  let loadHintTimer = null;
  let coinTimer = null;
  let overlayPauseReasons = new Set();
  let pausedByOverlay = false;
  let pendingLaunch = null;     // { game, romSource, returnFocus }
  let activeControlsModel = null;
  let cardInputCleanup = null;
  let activeLaunchConfig = null;

  function isInputSetupOpen() {
    try {
      return !!(window.WWWMAMEInputSetupUI && typeof window.WWWMAMEInputSetupUI.isOpen === "function" && window.WWWMAMEInputSetupUI.isOpen());
    } catch (_) {
      return false;
    }
  }

  function closeInputSetupSilently() {
    if (!isInputSetupOpen()) return;
    try { window.WWWMAMEInputSetupUI.close({ restoreFocus: false }); } catch (_) { /* ignore */ }
  }

  function disposeCardInput() {
    if (typeof cardInputCleanup === "function") {
      try { cardInputCleanup(); } catch (_) { /* ignore */ }
    }
    cardInputCleanup = null;
  }

  function hideCardToDock(mode) {
    disposeCardInput();
    if (el.controlsOverlay) el.controlsOverlay.hidden = true;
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
  function clearGameHost() {
    try {
      if (window.PlayerArt && typeof window.PlayerArt.unmount === "function") {
        window.PlayerArt.unmount();
      }
    } catch (_) { /* side art is optional */ }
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
      if (pendingLaunch && !started) showInputSetupForLaunch();
      else if (started && !el.hud.hidden) showControlsCard("modal");
      else showControlsCard("loading");
    });
    if (el.dockBackBtn) el.dockBackBtn.addEventListener("click", backToLibrary);

    const gcBtn = document.getElementById("player-game-controls-btn");
    if (gcBtn) gcBtn.addEventListener("click", () => {
      if (!activeGame && !pendingLaunch) return;
      if (pendingLaunch && !started) showInputSetupForLaunch();
      else showControlsCard("modal");
    });

    if (el.controlsOverlay) el.controlsOverlay.addEventListener("click", (e) => {
      if (e.target !== el.controlsOverlay) return;
      if (started && el.hud.hidden) {
        hideCardToDock("loading");
      } else {
        hideControlsUi();
      }
    });

    document.addEventListener("keydown", (e) => {
      if (isInputSetupOpen()) return;
      if (!isBackEvent(e)) return;
      if (el.controlsOverlay && !el.controlsOverlay.hidden) {
        if (started && el.hud.hidden) {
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

  function getMappingClassForGame(game) {
    if (!isArcadeGame(game)) return "fbneo-generic";
    try {
      if (window.GameControls && typeof window.GameControls.getModel === "function") {
        const model = window.GameControls.getModel(game, "gamepad");
        return (model && model.mappingClass) || "fbneo-generic";
      }
    } catch (_) {}
    return "fbneo-generic";
  }

  function getReferencePresetForGame(game) {
    const core = window.WWWMAMEInputSetup;
    if (!core) return "gamepad";
    try {
      const read = core.readStoredSetup(getStorage());
      const setup = core.normalizeSetup(read.setup);
      const p1 = setup.players && setup.players[0] ? setup.players[0] : null;
      if (p1 && p1.method === "keyboard") {
        const id = core.normalizeKeyboardLayoutName(p1.layout || setup.keyboardLayout);
        return id || "keyboard-default";
      }
    } catch (_) { /* fall back to controller reference */ }
    return "gamepad";
  }

  function updateCoinHint(config, game) {
    if (!isArcadeGame(game)) {
      if (el.coinHint) {
        el.coinHint.hidden = true;
        el.coinHint.classList.add("is-hidden");
      }
      const hint = document.getElementById("coin-hint-text");
      if (hint) hint.innerHTML = "";
      return;
    }
    const hintText = document.getElementById("coin-hint-text");
    if (!hintText) return;
    const dev = getDeviceApi();
    const info = dev ? dev.detectBrowser() : null;
    const firstPlayer = config && Array.isArray(config.players) ? config.players[0] : null;
    const p1Method = firstPlayer ? firstPlayer.method : null;
    const touchEnabled = !!(config && config.touch && config.touch.enabled);
    if (touchEnabled) {
      hintText.innerHTML = '<kbd>Coin</kbd> then <kbd>Start</kbd> <span class="muted">(on-screen buttons)</span>';
    } else if (p1Method === "gamepad" && dev && info) {
      const labels = dev.getCoinStartLabels(Object.assign({}, info, { isTouchPrimary: false }));
      hintText.innerHTML = `<kbd>${labels.coin}</kbd> Coin <span class="muted">·</span> <kbd>${labels.start}</kbd> Start <span class="muted">(coin first · keyboard: <kbd>5</kbd>/<kbd>1</kbd>)</span>`;
    } else {
      hintText.innerHTML = '<kbd>5</kbd> Coin <span class="muted">·</span> <kbd>1</kbd> Start <span class="muted">(coin first)</span>';
    }
  }

  function resolveTouchPreset(game, mappingClass) {
    if (!isArcadeGame(game)) return null;
    const dev = getDeviceApi();
    const info = dev ? dev.detectBrowser() : null;
    if (!info || !(info.hasTouch || info.isTouchPrimary)) return null;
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

  function getConnectedPadsForSetup() {
    const dev = getDeviceApi();
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      if (dev && typeof dev.getConnectedPads === "function") return dev.getConnectedPads(pads);
      const out = [];
      for (let i = 0; i < (pads ? pads.length : 0); i += 1) {
        const pad = pads[i];
        if (pad && pad.connected !== false) out.push(pad);
      }
      return out;
    } catch (_) {
      return [];
    }
  }

  function buildSetupContext(game) {
    const dev = getDeviceApi();
    let deviceInfo = {};
    try { deviceInfo = dev && typeof dev.detectBrowser === "function" ? dev.detectBrowser() : {}; } catch (_) { deviceInfo = {}; }
    const arcade = isArcadeGame(game);
    const entry = arcade && window.GameControls && typeof window.GameControls.getEntry === "function"
      ? window.GameControls.getEntry(game && game.id)
      : null;
    const mappingClass = getMappingClassForGame(game);
    const touchPreset = resolveTouchPreset(game, mappingClass);
    return {
      game,
      entry,
      mappingClass,
      deviceInfo,
      gamePads: getConnectedPadsForSetup(),
      touchPreset,
    };
  }

  function captureLauncherReturnFocus() {
    const active = document.activeElement;
    if (active && active !== document.body && active !== document.documentElement
      && typeof active.focus === "function"
      && !(active.closest && active.closest("#input-setup-sheet"))
      && !(typeof active.getClientRects === "function" && active.getClientRects().length === 0)) {
      return active;
    }
    const stage = document.getElementById("stage");
    if (stage && typeof stage.getClientRects === "function" && stage.getClientRects().length > 0) return stage;
    return document.getElementById("play-btn") || null;
  }

  function showInputSetupForLaunch() {
    const ui = window.WWWMAMEInputSetupUI;
    if (!ui || typeof ui.open !== "function") {
      showError("Player setup is unavailable in this browser.");
      return;
    }
    if (!pendingLaunch || started) return;
    const game = pendingLaunch.game || activeGame;
    const ctx = buildSetupContext(game);
    ui.open({
      mode: "launch",
      storage: getStorage(),
      context: ctx,
      returnFocus: pendingLaunch.returnFocus || null,
      onStart: (config) => {
        startPendingLaunch(config);
      },
      onCancel: () => {
        backToLibrary();
      },
    });
  }

  function getDeviceCardOpts(game, trackball, touchPreset, config) {
    const dev = getDeviceApi();
    const info = dev ? dev.detectBrowser() : null;
    const hints = dev && info ? dev.hints(info) : [];
    const configTouch = !!(config && config.touch && config.touch.enabled);
    const firstPlayer = config && Array.isArray(config.players) ? config.players[0] : null;
    const p1Method = firstPlayer ? firstPlayer.method : null;
    const touchLabel = configTouch
      ? (config.touch.label || (touchPreset && touchPreset.label) || "on-screen layout")
      : "";
    let padLabels = null;
    if (dev && info) {
      if (configTouch) padLabels = { coin: "Coin", start: "Start" };
      else if (p1Method === "gamepad") padLabels = dev.getCoinStartLabels(Object.assign({}, info, { isTouchPrimary: false }));
      else padLabels = dev.getCoinStartLabels(Object.assign({}, info, { isTouchPrimary: false }));
    }
    return {
      trackballHint: isArcadeGame(game) && trackball && trackball.enabled
        ? "Mouse trackball is enabled for this game: click the game screen to capture the mouse, press Esc to release."
        : "",
      touch: configTouch,
      touchHint: configTouch ? `Touch controls: ${touchLabel}.` : "",
      deviceHint: configTouch ? (hints[1] || "") : (hints[0] || ""),
      padLabels,
    };
  }

  function hideControlsUi() {
    disposeCardInput();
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
    if (el.dockStatus) {
      el.dockStatus.textContent = mode === "loading" ? "Loading ROM… controls hidden" : "Controls hidden";
    }
  }

  function bindCardButtons(mode) {
    if (!el.controlsCard) return;
    const hideBtn = el.controlsCard.querySelector("#gc-hide-btn");
    const backBtn = el.controlsCard.querySelector("#gc-back-btn");
    const closeBtn = el.controlsCard.querySelector("#gc-close-btn");
    if (hideBtn) hideBtn.addEventListener("click", () => hideCardToDock("loading"));
    if (closeBtn) closeBtn.addEventListener("click", () => hideControlsUi());
    if (backBtn) backBtn.addEventListener("click", backToLibrary);
  }

  function escapeHtml(value) {
    return String(value === null || value === undefined ? "" : value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
    }[char]));
  }

  function buildScummvmLaunchConfig() {
    return {
      ok: true,
      controls: { 0: {}, 1: {}, 2: {}, 3: {} },
      players: [{ player: 1, index: 0, method: "trackball", layout: null }],
      mappingClass: "fbneo-generic",
      presetName: "gamepad",
      trackball: { enabled: false },
      touch: { enabled: false },
      defaultOptions: { [LOCK_MOUSE_OPTION]: "enabled" },
    };
  }

  function renderScummvmControlsCard(mode, loadingText) {
    const active = activeGame || (pendingLaunch && pendingLaunch.game) || {};
    const title = active.title || "ScummVM game";
    const showLoading = mode === "loading";
    el.controlsCard.innerHTML = `
      <div class="gc-card" data-mode="${escapeHtml(mode)}">
        <div class="gc-head">
          <div>
            <div class="gc-eyebrow">How to play</div>
            <h2 class="gc-title">${escapeHtml(title)}</h2>
            <div class="gc-badges"><span class="gc-badge gc-badge-muted">ScummVM</span></div>
          </div>
        </div>
        <p class="gc-status-line">Point-and-click adventure game running in ScummVM.</p>
        <ul class="gc-notes">
          <li>Move the pointer and click to interact with the scene.</li>
          <li>Use the game's own menus to save and load progress.</li>
          <li>Keyboard and gamepad controls depend on the game; change them in EmulatorJS's settings if needed.</li>
        </ul>
        <div class="gc-footer">
          <div class="gc-footer-left">
            ${showLoading
              ? `<div class="gc-loading-inline"><span class="gc-spinner" aria-hidden="true"></span><span id="gc-loading-text">${escapeHtml(loadingText || "Loading game…")}</span></div>`
              : `<div class="gc-loading-inline is-idle">${escapeHtml("Press Close to return to the game.")}</div>`}
          </div>
          <div class="gc-footer-right">
            ${mode === "modal" ? `<button type="button" class="hud-btn" id="gc-close-btn">Close</button>` : `<button type="button" class="hud-btn" id="gc-hide-btn">Hide controls</button>`}
            <button type="button" class="hud-btn" id="gc-back-btn">Back to library</button>
          </div>
        </div>
      </div>`;
    bindCardButtons(mode);
    return null;
  }

  function renderControlsCard(mode, loadingText) {
    if (!el.controlsOverlay || !el.controlsCard) return null;
    disposeCardInput();
    const active = activeGame || (pendingLaunch && pendingLaunch.game) || {};
    if (isScummvmGame(active)) {
      activeControlsModel = null;
      return renderScummvmControlsCard(mode, loadingText);
    }
    if (!window.GameControls) return null;
    // Non-arcade ids can collide with MAME ids (e.g. NES "contra" vs arcade
    // "contra"); namespace them so GameControls.getModel cannot resolve a MAME
    // entry, falling back to the generic model instead.
    const game = isArcadeGame(active)
      ? active
      : Object.assign({}, active, { id: `${active.platform || active.system || "game"}:${active.id}` });
    const presetName = getReferencePresetForGame(active);
    const model = window.GameControls.getModel(game, presetName, activeLaunchConfig ? { launchConfig: activeLaunchConfig } : undefined);
    activeControlsModel = model;
    const trackball = { enabled: !!(activeLaunchConfig && activeLaunchConfig.trackball && activeLaunchConfig.trackball.enabled) };
    const touchPreset = activeLaunchConfig && activeLaunchConfig.touch && activeLaunchConfig.touch.preset
      ? activeLaunchConfig.touch.preset
      : null;
    const opts = Object.assign({ mode, loadingText }, getDeviceCardOpts(game, trackball, touchPreset, activeLaunchConfig));
    el.controlsCard.innerHTML = window.GameControls.renderCard(model, opts);
    bindCardButtons(mode);
    return model;
  }

  function showControlsCard(mode, loadingText) {
    if (!el.controlsOverlay) return;
    const cardMode = mode || "loading";
    setHudMenuOpen(false);
    if (el.controlsDock) el.controlsDock.hidden = true;
    const model = renderControlsCard(cardMode, loadingText);
    el.controlsOverlay.hidden = false;
    if (cardMode === "modal") pauseForOverlay("game-controls");
    // focus primary action
    const primary = el.controlsCard && (el.controlsCard.querySelector("#gc-close-btn") || el.controlsCard.querySelector("#gc-hide-btn"));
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
    closeInputSetupSilently();
    started = false;
    activeGame = null;
    pendingLaunch = null;
    activeControlsModel = null;
    activeLaunchConfig = null;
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
      closeInputSetupSilently();
      window.location.href = window.location.pathname + window.location.hash.replace(/#.*/, "");
      return;
    }
    // Setup/prestart only: no loader was appended, safe to return without reload.
    closeInputSetupSilently();
    pendingLaunch = null;
    activeGame = null;
    activeControlsModel = null;
    activeLaunchConfig = null;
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

    // Capture where focus should return before the launcher is hidden.
    const returnFocus = captureLauncherReturnFocus();
    // If a setup sheet is already pending, replace it with the new selection.
    closeInputSetupSilently();
    activeLaunchConfig = null;
    activeGame = launchGame;
    pendingLaunch = { game: launchGame, romSource, returnFocus };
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

    // Open the pre-game player setup sheet. Do NOT load emulator/ROM until Start game.
    // ScummVM is mouse/keyboard driven and has no arcade control metadata, so it
    // skips the arcade input-setup flow and starts with core defaults.
    if (isScummvmGame(launchGame)) startPendingLaunch(buildScummvmLaunchConfig());
    else showInputSetupForLaunch();
  }

  function startPendingLaunch(config) {
    if (!pendingLaunch || started) return;
    if (!config || typeof config !== "object" || !config.controls || config.ok === false) {
      if (window.WWWMAMEInputSetupUI) showInputSetupForLaunch();
      return;
    }
    const { game, romSource } = pendingLaunch;
    const scummvm = isScummvmGame(game);
    const reloadKey = "wwwmame.coiReloadAttempted";
    const isolated = hasCrossOriginIsolation();
    if (isolated) {
      try { window.sessionStorage.removeItem(reloadKey); } catch (_) {}
    } else if (isThreadedCoreGame(game)) {
      // Threaded cores (DOSBox Pure, ScummVM) need wasm threads +
      // SharedArrayBuffer. The service worker adds COOP/COEP to same-origin
      // responses, so reload once to make the next navigation cross-origin
      // isolated on static hosts.
      let alreadyReloaded = false;
      try { alreadyReloaded = window.sessionStorage.getItem(reloadKey) === "1"; } catch (_) {}
      const canUseServiceWorker = typeof navigator !== "undefined"
        && navigator.serviceWorker
        && typeof navigator.serviceWorker.register === "function";
      if (!alreadyReloaded && canUseServiceWorker && window.isSecureContext !== false) {
        showLoading(
          scummvm ? "Preparing ScummVM" : "Preparing DOS emulation",
          "Reloading once to enable cross-origin isolation for wasm threads…"
        );
        window.setTimeout(async () => {
          try {
            await navigator.serviceWorker.register("./sw.js");
            await navigator.serviceWorker.ready;
            try { window.sessionStorage.setItem(reloadKey, "1"); } catch (_) {}
            window.location.reload();
          } catch (_) {
            try { window.sessionStorage.removeItem(reloadKey); } catch (_) {}
            hideControlsUi();
            showError(`${scummvm ? "ScummVM" : "DOS emulation"} requires the service worker for cross-origin isolation, but registration failed. Serve the app over HTTPS (or localhost) and reload.`);
          }
        }, 50);
        return;
      }
      // Consume the one-shot reload flag so a later user attempt retries.
      try { window.sessionStorage.removeItem(reloadKey); } catch (_) {}
      hideControlsUi();
      showError(`${scummvm ? "ScummVM" : "DOS emulation"} requires cross-origin isolation (SharedArrayBuffer). Reload the page, or serve it with COOP/COEP headers in a secure context.`);
      return;
    }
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
      hideControlsUi();
      return;
    }

    try {
      if (window.PlayerArt && typeof window.PlayerArt.mount === "function") {
        window.PlayerArt.mount(el.game, game);
      }
    } catch (_) { /* side art is decorative */ }

    const mappingClass = config.mappingClass || "fbneo-generic";
    const presetName = config.presetName || "gamepad";
    const arcade = isArcadeGame(game);
    const trackball = config.trackball && typeof config.trackball === "object" ? config.trackball : { enabled: false };
    // Trackball/FBNeo device options are arcade-only.
    const trackballEnabled = arcade && !!trackball.enabled;
    const touch = config.touch && typeof config.touch === "object" ? config.touch : { enabled: false };
    const touchEnabled = !!touch.enabled && touch.settings != null;
    const touchPresetId = touchEnabled && touch.presetId ? String(touch.presetId) : null;
    const cdnName = arcade ? ((trackball.cdn) || config.cdn || (trackballEnabled ? "nightly" : "stable")) : "stable";
    const ejsCdn = scummvm ? getScummvmDataUrl() : (cdnName === "nightly" ? EJS_CDN_NIGHTLY : EJS_CDN);
    const defaultOptions = Object.assign({}, config.defaultOptions || {});
    if (!arcade && !scummvm) {
      for (const key of Object.keys(defaultOptions)) {
        if (key === LOCK_MOUSE_OPTION || /^controller-port-device-p\d+$/.test(key)) delete defaultOptions[key];
      }
    }
    if (trackballEnabled) {
      const optionKey = trackball.optionKey || MOUSE_TRACKBALL_OPTION;
      const deviceId = trackball.deviceId || MOUSE_TRACKBALL_DEVICE_ID;
      defaultOptions[optionKey] = deviceId;
      if (trackball.lockMouse !== false) defaultOptions[LOCK_MOUSE_OPTION] = "enabled";
    }
    const effectiveConfig = arcade
      ? config
      : Object.assign({}, config, {
          trackball: Object.assign({}, trackball, { enabled: false, lockMouse: false, cdn: "stable" }),
        });
    activeLaunchConfig = effectiveConfig;
    updateCoinHint(effectiveConfig, game);
    showControlsCard("loading", scummvm ? "Loading ScummVM game…" : "Loading emulator and ROM…");

    window.EJS_player = "#game";
    window.EJS_core = game.core;
    if (isThreadedCoreGame(game)) window.EJS_threads = true;
    else {
      try { delete window.EJS_threads; } catch (_) { window.EJS_threads = false; }
    }
    window.EJS_gameUrl = gameUrl;
    window.EJS_gameName = game.gameKey || game.id || game.title || "game";
    window.EJS_pathtodata = ejsCdn;
    window.EJS_startOnLoaded = true;
    window.EJS_backgroundColor = "#000000";
    window.EJS_volume = 0.7;
    window.EJS_wwwmamePreset = presetName;
    window.EJS_wwwmameMappingClass = mappingClass;
    window.EJS_wwwmameTrackball = trackballEnabled;
    window.EJS_wwwmameTouchPreset = touchPresetId;
    if (scummvm) {
      // EmulatorJS replaces its built-in defaultControllers when this is set;
      // leave keyboard/gamepad defaults untouched for ScummVM.
      try { delete window.EJS_defaultControls; } catch (_) { window.EJS_defaultControls = undefined; }
    } else {
      window.EJS_defaultControls = config.controls;
    }
    window.EJS_defaultOptions = Object.keys(defaultOptions).length > 0 ? defaultOptions : undefined;
    try {
      if (touchEnabled) {
        window.EJS_VirtualGamepadSettings = touch.settings;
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
      if (isArcadeGame(game)) {
        el.coinHint.hidden = false;
        coinTimer = window.setTimeout(() => el.coinHint.classList.add("is-hidden"), 25000);
      } else {
        if (el.coinHint) {
          el.coinHint.hidden = true;
          el.coinHint.classList.add("is-hidden");
        }
      }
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
    script.onerror = () => {
      showError(scummvm
        ? `Failed to load the ScummVM EmulatorJS runtime from ${ejsCdn}. Check the self-hosted data tree (see README).`
        : "Failed to load EmulatorJS from CDN. Check your internet connection.");
      hideControlsUi();
    };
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

  function getState() { return { started, activeGame, pausedByModal: pausedByOverlay, controlsVisible: !!(el.controlsOverlay && !el.controlsOverlay.hidden), hasPendingLaunch: !!pendingLaunch, setupOpen: isInputSetupOpen() }; }
  function setPausedByModal(v) {
    if (v) pauseForOverlay("legacy-modal");
    else resumeFromOverlay("legacy-modal");
  }

  window.Player = { launch, backToLibrary, getState, setPausedByModal, pauseForOverlay, resumeFromOverlay, requestFullscreen, exitFullscreen, isFullscreen, openGameControlsModal, startPendingLaunch };
})();
