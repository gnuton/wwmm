(() => {
  "use strict";

  // Pre-game player setup sheet UI for wwwmame.
  // The DOM-free state/view-model helpers are exported for Node tests; the
  // overlay controller only touches the DOM when open() is called in a browser.

  const METHODS_ORDER = Object.freeze(["gamepad", "keyboard", "trackball", "touch"]);
  const METHOD_LABELS = Object.freeze({
    gamepad: "Controller",
    keyboard: "Keyboard",
    trackball: "Mouse / trackball",
    touch: "Touchscreen",
  });
  const METHOD_SHORT = Object.freeze({
    gamepad: "Controller",
    keyboard: "Keyboard",
    trackball: "Trackball",
    touch: "Touch",
  });
  const METHOD_DESC = Object.freeze({
    gamepad: "Pad buttons & sticks",
    keyboard: "Keys + layout",
    trackball: "Pointer capture",
    touch: "On-screen controls",
  });
  const LAYOUT_LABELS = Object.freeze({
    "keyboard-default": "Arrows + JKL",
    "keyboard-wasd": "WASD + JKL",
    "keyboard-arrows": "Arrows + ZXC",
    "keyboard-companion-wasd": "WASD + QERVBN",
    "keyboard-companion-arrows": "Arrows + QERVBN",
    "keyboard-companion-ijkl": "IJKL + QERUOP",
    "keyboard-trackball": "Trackball buttons (F1–F6)",
  });
  const LAYOUT_META_FALLBACK = Object.freeze({
    "keyboard-default": Object.freeze({ movement: { 4: "up arrow", 5: "down arrow", 6: "left arrow", 7: "right arrow" }, actions: ["j", "k", "l", "u", "i", "o"] }),
    "keyboard-wasd": Object.freeze({ movement: { 4: "w", 5: "s", 6: "a", 7: "d" }, actions: ["j", "k", "l", "u", "i", "o"] }),
    "keyboard-arrows": Object.freeze({ movement: { 4: "up arrow", 5: "down arrow", 6: "left arrow", 7: "right arrow" }, actions: ["z", "x", "c", "a", "s", "d"] }),
    "keyboard-companion-wasd": Object.freeze({ movement: { 4: "w", 5: "s", 6: "a", 7: "d" }, actions: ["q", "e", "r", "v", "b", "n"] }),
    "keyboard-companion-arrows": Object.freeze({ movement: { 4: "up arrow", 5: "down arrow", 6: "left arrow", 7: "right arrow" }, actions: ["q", "e", "r", "v", "b", "n"] }),
    "keyboard-companion-ijkl": Object.freeze({ movement: { 4: "i", 5: "k", 6: "j", 7: "l" }, actions: ["q", "e", "r", "u", "o", "p"] }),
    "keyboard-trackball": Object.freeze({ movement: {}, actions: ["f1", "f2", "f3", "f4", "f5", "f6"] }),
  });

  const ICONS = Object.freeze({
    gamepad: `<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path d="M10.2 9.5h11.6c2.7 0 4.7 1.9 5.3 4.5l1.5 6.1c.6 2.6-1.5 4.8-3.9 4.1-1.2-.3-2.1-1.1-2.8-2.1l-1.6-2.5h-8.6l-1.6 2.5c-.7 1-1.6 1.8-2.8 2.1-2.4.7-4.5-1.5-3.9-4.1l1.5-6.1c.6-2.6 2.6-4.5 5.3-4.5Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M11.5 14.3v4.2M9.4 16.4h4.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="20.9" cy="14.8" r="1.35" fill="currentColor"/><circle cx="23.6" cy="17.5" r="1.35" fill="currentColor"/><circle cx="18.3" cy="17.6" r="1.35" fill="currentColor"/></svg>`,
    keyboard: `<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><rect x="3.5" y="8" width="25" height="16" rx="3.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 12.5h1.6M12.4 12.5h1.6M16.8 12.5h1.6M21.2 12.5h2.2M8 16.4h2.2M13.1 16.4h1.6M17.5 16.4h1.6M21.8 16.4h1.6M10.4 20.2h11.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
    trackball: `<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><circle cx="16" cy="16" r="10.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7.2 12.5c5.6 1.6 11.7 1.6 17.6 0M6.4 18.8c6.3 2 12.8 2 19.2 0M16 5.5c-3.1 4-4.4 8.5-4 12.7M16 5.5c3.1 4 4.4 8.5 4 12.7M16 26.5c-1.8-2.2-2.4-4.5-2.2-6.8M16 26.5c1.8-2.2 2.4-4.5 2.2-6.8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="20.4" cy="12.2" r="1.3" fill="currentColor"/></svg>`,
    touch: `<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><rect x="8" y="3.5" width="16" height="25" rx="3.4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M13.8 24.8h4.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M19.2 12.3c1.9 0 3.4 1.5 3.4 3.4v3.6c0 1.9-1.5 3.4-3.4 3.4h-2.1l-3.7-4.8c-.6-.8-.4-1.9.5-2.4.8-.5 1.9-.3 2.4.5l.8 1.2v-2.5c0-1.3.9-2.4 2.1-2.4Z" fill="currentColor" opacity=".92"/></svg>`,
    close: `<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="m5 5 10 10M15 5 5 15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
    check: `<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="m4.5 10.4 3.5 3.4 7.5-7.7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    warning: `<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M10 3.2 17.2 15H2.8L10 3.2Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M10 7.5v4.1" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="10" cy="13.7" r=".9" fill="currentColor"/></svg>`,
  });

  let dom = null;
  let activeSession = null;
  let padRaf = null;
  let padPrev = null;
  let padId = null;

  function getWindow() {
    return typeof window !== "undefined" ? window : null;
  }

  function getCoreApi() {
    const w = getWindow();
    if (w && w.WWWMAMEInputSetup) return w.WWWMAMEInputSetup;
    try {
      if (typeof globalThis !== "undefined" && globalThis.WWWMAMEInputSetup) return globalThis.WWWMAMEInputSetup;
    } catch (_) { /* ignore */ }
    return null;
  }

  function getControlsApi() {
    const w = getWindow();
    if (w && w.WWWMAMEControls) return w.WWWMAMEControls;
    try {
      if (typeof globalThis !== "undefined" && globalThis.WWWMAMEControls) return globalThis.WWWMAMEControls;
    } catch (_) { /* ignore */ }
    return null;
  }

  function getDeviceApi() {
    const w = getWindow();
    if (w && w.WWWMAMEDevice) return w.WWWMAMEDevice;
    try {
      if (typeof globalThis !== "undefined" && globalThis.WWWMAMEDevice) return globalThis.WWWMAMEDevice;
    } catch (_) { /* ignore */ }
    return null;
  }

  function escapeHtml(value) {
    return String(value === null || value === undefined ? "" : value).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[ch]));
  }

  function hasOwn(obj, key) {
    return !!obj && typeof obj === "object" && Object.prototype.hasOwnProperty.call(obj, key);
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function normalizeLayoutName(value) {
    const core = getCoreApi();
    if (core && typeof core.normalizeKeyboardLayoutName === "function") {
      try { return core.normalizeKeyboardLayoutName(value); } catch (_) { /* ignore */ }
    }
    const s = String(value || "").trim().toLowerCase();
    if (s === "keyboard-wasd" || s === "wasd") return "keyboard-wasd";
    if (s === "keyboard-arrows" || s === "zxc") return "keyboard-arrows";
    if (s === "keyboard-companion-wasd" || s === "keyboard-companion-arrows" || s === "keyboard-companion-ijkl" || s === "keyboard-trackball") return s;
    return "keyboard-default";
  }

  function normalizeMethod(value) {
    const core = getCoreApi();
    if (core && typeof core.normalizeMethodName === "function") {
      try { return core.normalizeMethodName(value); } catch (_) { /* ignore */ }
    }
    const s = String(value || "").trim().toLowerCase();
    return METHODS_ORDER.includes(s) ? s : null;
  }

  function layoutLabel(layout) {
    const controls = getControlsApi();
    const id = normalizeLayoutName(layout);
    if (controls && typeof controls.getKeyboardLayoutMeta === "function") {
      try {
        const meta = controls.getKeyboardLayoutMeta(id);
        if (meta && meta.label) return meta.label;
      } catch (_) { /* ignore */ }
    }
    return LAYOUT_LABELS[id] || LAYOUT_LABELS["keyboard-default"];
  }

  function layoutMeta(layout) {
    const controls = getControlsApi();
    const id = normalizeLayoutName(layout);
    if (controls && typeof controls.getKeyboardLayoutMeta === "function") {
      try {
        const meta = controls.getKeyboardLayoutMeta(id);
        if (meta && (meta.movement || meta.actions)) return meta;
      } catch (_) { /* ignore */ }
    }
    return Object.assign({ id, label: layoutLabel(id) }, LAYOUT_META_FALLBACK[id] || LAYOUT_META_FALLBACK["keyboard-default"]);
  }

  function formatKeyDetail(layout) {
    const meta = layoutMeta(layout);
    const arrows = { "up arrow": "↑", "down arrow": "↓", "left arrow": "←", "right arrow": "→" };
    const movementMap = meta.movement || {};
    const movement = [4, 6, 5, 7]
      .map((index) => movementMap[index] || movementMap[String(index)])
      .filter(Boolean)
      .map((key) => arrows[String(key).toLowerCase()] || String(key).toUpperCase())
      .join(" ");
    const actions = (meta.actions || [])
      .filter(Boolean)
      .slice(0, 6)
      .map((key) => String(key).toUpperCase())
      .join(" ");
    return [movement, actions].filter(Boolean).join(" · ");
  }

  function clonePlayer(player) {
    const src = player && typeof player === "object" ? player : {};
    const out = {};
    if (src.method) out.method = src.method;
    if (hasOwn(src, "layout") && src.layout) out.layout = src.layout;
    if (hasOwn(src, "invalidMethod")) out.invalidMethod = src.invalidMethod;
    return out;
  }

  function cloneSetup(setup) {
    const src = setup && typeof setup === "object" ? setup : {};
    const players = Array.isArray(src.players) ? src.players : [];
    return {
      version: 1,
      playerCount: clamp(Math.floor(Number(src.playerCount) || 1), 1, 4),
      players: [0, 1, 2, 3].map((index) => clonePlayer(players[index])),
      keyboardLayout: normalizeLayoutName(src.keyboardLayout),
    };
  }

  function blankSetup(seedLayout) {
    return {
      version: 1,
      playerCount: 1,
      players: [{}, {}, {}, {}],
      keyboardLayout: normalizeLayoutName(seedLayout || "keyboard-default"),
    };
  }

  function stripActiveLayouts(setup) {
    for (const player of setup.players) {
      if (player && hasOwn(player, "layout")) delete player.layout;
    }
    return setup;
  }

  function seedLayoutFromRead(core, read) {
    const prefs = read && read.legacyPreferences;
    let layout = null;
    if (read && read.status === "legacy" && prefs && prefs.keyboardLayout) layout = prefs.keyboardLayout;
    if (!layout && read && read.setup && read.setup.keyboardLayout) layout = read.setup.keyboardLayout;
    if (!layout && prefs && prefs.keyboardLayout) layout = prefs.keyboardLayout;
    const normalized = normalizeLayoutName(layout || "keyboard-default");
    const fallback = ["keyboard-default", "keyboard-wasd", "keyboard-arrows"];
    const allowed = read && read.status === "stored" && core && Array.isArray(core.ALL_KEYBOARD_LAYOUT_IDS)
      ? core.ALL_KEYBOARD_LAYOUT_IDS
      : (core && Array.isArray(core.KEYBOARD_LAYOUT_IDS) ? core.KEYBOARD_LAYOUT_IDS : fallback);
    return allowed.includes(normalized) ? normalized : "keyboard-default";
  }

  function canonicalSetup(setup) {
    const src = setup || {};
    const count = clamp(Math.floor(Number(src.playerCount) || 1), 1, 4);
    return JSON.stringify({
      playerCount: count,
      keyboardLayout: normalizeLayoutName(src.keyboardLayout),
      players: Array.from({ length: count }, (_, i) => {
        const p = (src.players && src.players[i]) || {};
        const out = { method: p.method || null };
        if (p.layout) out.layout = p.layout;
        return out;
      }),
    });
  }

  function buildContext(options) {
    const o = options && typeof options === "object" ? options : {};
    const c = o.context && typeof o.context === "object" ? o.context : o;
    const out = {
      game: c.game || null,
      entry: c.entry || null,
      deviceInfo: c.deviceInfo && typeof c.deviceInfo === "object" ? Object.assign({}, c.deviceInfo) : {},
      mappingClass: c.mappingClass || null,
      touchPreset: c.touchPreset || null,
    };
    if (c.primaryControl !== undefined) out.primaryControl = c.primaryControl;
    if (Array.isArray(c.gamePads)) out.gamePads = c.gamePads.slice();
    else if (Array.isArray(c.pads)) out.gamePads = c.pads.slice();
    else if (out.deviceInfo && Array.isArray(out.deviceInfo.pads)) out.gamePads = out.deviceInfo.pads.slice();
    if (c.hasTouch !== undefined) out.hasTouch = !!c.hasTouch;
    if (c.hasFinePointer !== undefined) out.hasFinePointer = !!c.hasFinePointer;
    if (c.coarsePointer !== undefined) out.coarsePointer = !!c.coarsePointer;
    return out;
  }

  function getCoreContext(options) {
    return buildContext(options);
  }

  function createSession(options) {
    const core = getCoreApi();
    if (!core) throw new Error("Input setup core is unavailable");
    const o = options && typeof options === "object" ? options : {};
    const mode = o.mode === "settings" ? "settings" : "launch";
    const storage = hasOwn(o, "storage") ? o.storage : null;
    const context = buildContext(o);
    const read = o.stored && typeof o.stored === "object" ? o.stored : core.readStoredSetup(storage);
    const seedLayout = seedLayoutFromRead(core, read);
    const base = {
      mode,
      storage,
      context,
      activePlayer: 0,
      lastDirection: "none",
      cappedInfo: null,
      playerIssues: {},
      storedStatus: read.status || "missing",
      saveAttempted: false,
      saveOk: null,
      saveError: null,
      completed: false,
      savedProfile: null,
      editBaseline: null,
    };

    if (mode === "launch" && read.status === "stored") {
      const storedSetup = cloneSetup(core.normalizeSetup(read.setup));
      const reconciled = core.reconcileSetup(storedSetup, context);
      const cappedInfo = reconciled.capped ? {
        capped: true,
        originalPlayerCount: reconciled.originalPlayerCount,
        playerCount: reconciled.playerCount,
        maxPlayers: reconciled.maxPlayers,
        removed: reconciled.removed,
      } : null;
      if (reconciled.valid && !reconciled.needsRechoice) {
        return Object.assign({}, base, {
          step: "ready",
          setup: cloneSetup(reconciled.setup),
          activePlayer: 0,
          source: "stored",
          cappedInfo,
          savedProfile: cloneSetup(storedSetup),
        });
      }
      const setup = cloneSetup(reconciled.setup);
      stripActiveLayouts(setup);
      const issues = {};
      for (const item of reconciled.invalidPlayers || []) {
        const index = typeof item.index === "number" ? item.index : (item.player - 1);
        if (index < 0 || index >= setup.playerCount) continue;
        const messages = Array.isArray(item.messages) && item.messages.length
          ? item.messages
          : (Array.isArray(item.reasons) && item.reasons.length ? item.reasons : [item.message || "Choose another input method."]);
        issues[index] = messages.slice();
        setup.players[index] = {};
      }
      let active = 0;
      if (Array.isArray(reconciled.invalidPlayers) && reconciled.invalidPlayers.length) {
        const first = reconciled.invalidPlayers[0];
        active = typeof first.index === "number" ? first.index : Math.max(0, (first.player || 1) - 1);
      }
      active = clamp(active, 0, setup.playerCount - 1);
      return Object.assign({}, base, {
        step: "methods",
        setup,
        activePlayer: active,
        playerIssues: issues,
        source: "reconciled",
        cappedInfo,
        savedProfile: cloneSetup(storedSetup),
        editBaseline: cloneSetup(setup),
      });
    }

    if (mode === "settings") {
      if (read.status === "stored") {
        const setup = cloneSetup(core.normalizeSetup(read.setup));
        return Object.assign({}, base, {
          step: "count",
          setup,
          activePlayer: 0,
          source: "settings-stored",
        });
      }
      return Object.assign({}, base, {
        step: "count",
        setup: blankSetup(seedLayout),
        activePlayer: 0,
        source: "settings-fresh",
        firstRun: true,
      });
    }

    return Object.assign({}, base, {
      step: "count",
      setup: blankSetup(seedLayout),
      activePlayer: 0,
      source: "fresh",
      firstRun: true,
    });
  }

  function getMaxPlayers(state) {
    const core = getCoreApi();
    if (!core) return 4;
    try {
      const opts = core.getOptions(state.context);
      if (opts && Number.isFinite(opts.maxPlayers)) return clamp(opts.maxPlayers, 1, 4);
    } catch (_) { /* ignore */ }
    return 4;
  }

  function selectCount(state, count) {
    const n = Math.floor(Number(count));
    const max = getMaxPlayers(state);
    if (!Number.isFinite(n) || n < 1 || n > max) return state;
    if (n === state.setup.playerCount) return state;
    const setup = cloneSetup(state.setup);
    setup.playerCount = n;
    for (let i = n; i < 4; i += 1) setup.players[i] = {};
    const issues = Object.assign({}, state.playerIssues || {});
    for (let i = n; i < 4; i += 1) delete issues[i];
    return Object.assign({}, state, {
      setup,
      playerIssues: issues,
      saveError: null,
      activePlayer: clamp(state.activePlayer, 0, n - 1),
      lastDirection: "none",
    });
  }

  function findFirstNeedsChoice(state) {
    const core = getCoreApi();
    const count = state.setup.playerCount;
    if (state.playerIssues) {
      for (let i = 0; i < count; i += 1) {
        if (state.playerIssues[i] && state.playerIssues[i].length && !state.setup.players[i].method) return i;
      }
    }
    if (core) {
      try {
        const validation = core.validateSetup(state.setup, state.context);
        for (const error of validation.errors || []) {
          const idx = typeof error.player === "number" ? error.player - 1 : -1;
          if (idx >= 0 && idx < count) return idx;
        }
      } catch (_) { /* ignore */ }
    }
    for (let i = 0; i < count; i += 1) {
      if (!state.setup.players[i] || !state.setup.players[i].method) return i;
    }
    return 0;
  }

  function countContinue(state) {
    if (state.step !== "count") return state;
    const max = getMaxPlayers(state);
    if (state.setup.playerCount > max) return state;
    return Object.assign({}, state, {
      step: "methods",
      activePlayer: findFirstNeedsChoice(state),
      lastDirection: "forward",
    });
  }

  function methodsBack(state) {
    if (state.step !== "methods") return state;
    return Object.assign({}, state, {
      step: "count",
      lastDirection: "back",
    });
  }

  function selectPlayer(state, index) {
    if (state.step !== "methods") return state;
    const n = Math.floor(Number(index));
    if (!Number.isFinite(n) || n < 0 || n >= state.setup.playerCount) return state;
    if (n === state.activePlayer) return state;
    return Object.assign({}, state, {
      activePlayer: n,
      lastDirection: "none",
    });
  }

  function findNextUnanswered(setup, fromIndex) {
    const count = setup.playerCount;
    for (let offset = 1; offset < count; offset += 1) {
      const idx = (fromIndex + offset) % count;
      if (!setup.players[idx] || !setup.players[idx].method) return idx;
    }
    return fromIndex;
  }

  function chooseMethod(state, method, playerIndex) {
    if (state.step !== "methods") return state;
    const core = getCoreApi();
    const normalized = normalizeMethod(method);
    if (!core || !normalized) return state;
    const index = clamp(Number.isFinite(Number(playerIndex)) ? Math.floor(Number(playerIndex)) : state.activePlayer, 0, state.setup.playerCount - 1);
    let available = false;
    try {
      const opts = core.getOptions(state.context, state.setup);
      const option = opts && opts.players && opts.players[index] && opts.players[index].byMethod
        ? opts.players[index].byMethod[normalized]
        : null;
      available = !!(option && option.available);
    } catch (_) {
      available = false;
    }
    if (!available) return state;
    const setup = cloneSetup(state.setup);
    setup.players[index] = { method: normalized };
    const issues = Object.assign({}, state.playerIssues || {});
    delete issues[index];
    const nextActive = findNextUnanswered(setup, index);
    return Object.assign({}, state, {
      setup,
      activePlayer: clamp(nextActive, 0, setup.playerCount - 1),
      playerIssues: issues,
      lastDirection: "none",
    });
  }

  function chooseKeyboardLayout(state, layout) {
    if (state.step !== "methods") return state;
    const core = getCoreApi();
    const id = normalizeLayoutName(layout);
    const allowed = core && Array.isArray(core.KEYBOARD_LAYOUT_IDS) ? core.KEYBOARD_LAYOUT_IDS : ["keyboard-default", "keyboard-wasd", "keyboard-arrows"];
    if (!allowed.includes(id)) return state;
    if (state.setup.keyboardLayout === id) return state;
    const setup = cloneSetup(state.setup);
    setup.keyboardLayout = id;
    for (let i = 0; i < setup.playerCount; i += 1) {
      if (setup.players[i] && hasOwn(setup.players[i], "layout")) delete setup.players[i].layout;
    }
    return Object.assign({}, state, {
      setup,
      lastDirection: "none",
    });
  }

  function mergeSavedProfile(savedSetup, viewSetup) {
    const merged = cloneSetup(savedSetup);
    const activeCount = viewSetup.playerCount;
    for (let i = 0; i < activeCount; i += 1) {
      const next = (viewSetup.players && viewSetup.players[i]) || {};
      const previous = (savedSetup.players && savedSetup.players[i]) || {};
      const player = {};
      if (next.method) player.method = next.method;
      if (next.layout) player.layout = next.layout;
      else if (next.method && previous.method === next.method && previous.layout && savedSetup.keyboardLayout === viewSetup.keyboardLayout) {
        player.layout = previous.layout;
      }
      merged.players[i] = player;
    }
    merged.keyboardLayout = normalizeLayoutName(viewSetup.keyboardLayout);
    return merged;
  }

  function readyFromSavedProfile(state, profile, core) {
    const reconciled = core.reconcileSetup(profile, state.context);
    const baseSetup = reconciled.valid ? cloneSetup(reconciled.setup) : cloneSetup(profile);
    const cappedInfo = reconciled.capped ? {
      capped: true,
      originalPlayerCount: reconciled.originalPlayerCount,
      playerCount: reconciled.playerCount,
      maxPlayers: reconciled.maxPlayers,
      removed: reconciled.removed,
    } : null;
    return { setup: baseSetup, cappedInfo };
  }

  function methodsContinue(state) {
    if (state.step !== "methods") return state;
    const core = getCoreApi();
    if (!core) return state;
    const validation = core.validateSetup(state.setup, state.context);
    if (!validation || !validation.valid) return state;
    const viewSetup = cloneSetup(core.normalizeSetup(state.setup));
    const saveAttempted = true;
    let saveOk = false;

    if (state.mode === "settings") {
      try { saveOk = !!core.writeStoredSetup(state.storage, viewSetup); } catch (_) { saveOk = false; }
      if (!saveOk) {
        return Object.assign({}, state, {
          setup: viewSetup,
          saveAttempted,
          saveOk: false,
          saveError: "Could not save setup — browser storage is unavailable or full. This setup is session-only and has not been saved.",
          lastDirection: "none",
        });
      }
      return Object.assign({}, state, {
        setup: viewSetup,
        step: "done",
        completed: true,
        saveAttempted,
        saveOk: true,
        saveError: null,
        lastDirection: "forward",
      });
    }

    const baseline = state.editBaseline || null;
    const noOp = !!(baseline && canonicalSetup(baseline) === canonicalSetup(viewSetup));
    if (noOp) {
      return Object.assign({}, state, {
        setup: viewSetup,
        step: "ready",
        completed: true,
        saveAttempted: state.saveAttempted || false,
        saveOk: state.saveOk,
        saveError: null,
        lastDirection: "forward",
      });
    }

    const saved = state.savedProfile ? cloneSetup(state.savedProfile) : null;
    const baselineCount = baseline ? baseline.playerCount : (saved ? saved.playerCount : viewSetup.playerCount);
    const keepSavedCount = !!(saved && viewSetup.playerCount === baselineCount);
    const profile = keepSavedCount ? mergeSavedProfile(saved, viewSetup) : viewSetup;
    const changedFromSaved = !saved || canonicalSetup(profile) !== canonicalSetup(saved);
    if (!changedFromSaved) {
      const readyState = readyFromSavedProfile(state, saved, core);
      return Object.assign({}, state, {
        setup: readyState.setup,
        cappedInfo: readyState.cappedInfo,
        step: "ready",
        completed: true,
        saveAttempted: state.saveAttempted || false,
        saveOk: state.saveOk,
        saveError: null,
        playerIssues: {},
        editBaseline: null,
        lastDirection: "forward",
      });
    }
    try { saveOk = !!core.writeStoredSetup(state.storage, profile); } catch (_) { saveOk = false; }
    const readyState = keepSavedCount ? readyFromSavedProfile(state, profile, core) : { setup: profile, cappedInfo: null };
    return Object.assign({}, state, {
      setup: readyState.setup,
      step: "ready",
      completed: true,
      saveAttempted,
      saveOk,
      saveError: null,
      cappedInfo: readyState.cappedInfo,
      playerIssues: {},
      savedProfile: profile,
      editBaseline: null,
      source: "edited",
      lastDirection: "forward",
    });
  }

  function editSetup(state) {
    if (state.step !== "ready") return state;
    const setup = stripActiveLayouts(cloneSetup(state.setup));
    return Object.assign({}, state, {
      setup,
      step: "methods",
      activePlayer: findFirstNeedsChoice(Object.assign({}, state, { setup })),
      editBaseline: cloneSetup(setup),
      saveError: null,
      lastDirection: "back",
    });
  }

  function buildConfigForState(state) {
    const core = getCoreApi();
    if (!core || state.step !== "ready") return null;
    try {
      return core.buildLaunchConfig(state.setup, state.context);
    } catch (_) {
      return null;
    }
  }

  function updateContext(state, patch) {
    if (!state || !patch || typeof patch !== "object") return state;
    const nextContext = Object.assign({}, state.context, patch);
    return Object.assign({}, state, { context: nextContext });
  }

  function shortReasonFor(reason, method) {
    const text = String(reason || "").trim();
    if (!text) return "";
    if (/touch-capable device|requires a touch/i.test(text)) return "No touchscreen";
    if (/only available for Player 1/i.test(text)) return "Player 1 only";
    if (/At most two keyboard/i.test(text)) return "Max 2 keyboards";
    if (/Only one trackball/i.test(text)) return "One trackball only";
    if (/pointer-control games/i.test(text)) return "Pointer games only";
    if (/fine pointer/i.test(text)) return "Needs mouse/trackpad";
    if (/preset/i.test(text) && /touch/i.test(text)) return "No touch preset";
    if (method === "touch") return "Not available";
    return text.length > 26 ? `${text.slice(0, 25).trim()}…` : text;
  }

  function shortWarningFor(warning) {
    const text = String(warning || "");
    if (!text) return "";
    if (/No connected controller for Player/i.test(text)) return "No controller awake";
    if (/No connected controller/i.test(text)) return "No controller awake";
    return text.length > 24 ? `${text.slice(0, 23).trim()}…` : text;
  }

  function aggregateWarnings(warnings) {
    const missing = [];
    const rest = [];
    for (const warning of warnings || []) {
      if (!warning) continue;
      if (warning.code === "missing-gamepad") {
        if (Number.isFinite(warning.player)) missing.push(warning.player);
        continue;
      }
      if (warning.message) rest.push(warning);
    }
    const out = [];
    if (missing.length) {
      const unique = [...new Set(missing)].sort((a, b) => a - b);
      const names = unique.map((n) => `P${n}`).join(", ");
      out.push({
        code: "missing-gamepad",
        tone: "warn",
        text: `No controller detected for ${names} — connect or wake a gamepad. Not blocking start.`,
        shortText: `No controller awake for ${names}`,
        title: `No connected controller for Player ${unique.join(", ")}`,
      });
    }
    for (const warning of rest) {
      const text = String(warning.message || "");
      out.push({
        code: warning.code || "warning",
        tone: "warn",
        text,
        shortText: shortWarningFor(text) || text,
        title: text,
      });
    }
    return out;
  }

  function formatPlayersList(players) {
    return players.map((n) => `Player ${n}`).join(", ");
  }

  function getStoredTouchLabel(context) {
    const preset = context && context.touchPreset;
    if (preset && typeof preset === "object") {
      if (typeof preset.label === "string" && preset.label.trim()) return preset.label.trim();
      if (preset.id) return `Touch layout ${preset.id}`;
    }
    return "";
  }

  function getViewModel(state) {
    const core = getCoreApi();
    const controls = getControlsApi();
    if (!core) throw new Error("Input setup core is unavailable");
    const setup = state.setup;
    const context = state.context;
    const maxPlayers = getMaxPlayers(state);
    const options = core.getOptions(context, setup);
    const validation = core.validateSetup(setup, context);
    const errors = validation.errors || [];
    const warnings = validation.warnings || [];
    const warningItems = aggregateWarnings(warnings);
    const errorsByPlayer = new Map();
    const otherErrors = [];
    for (const error of errors) {
      if (Number.isFinite(error.player)) {
        const idx = error.player - 1;
        if (!errorsByPlayer.has(idx)) errorsByPlayer.set(idx, []);
        errorsByPlayer.get(idx).push(error);
      } else {
        otherErrors.push(error);
      }
    }
    const issues = state.playerIssues || {};
    const activeIndex = clamp(Number.isFinite(state.activePlayer) ? state.activePlayer : 0, 0, setup.playerCount - 1);
    const activePlayer = setup.players[activeIndex] || {};
    const selectedMethod = activePlayer.method || null;
    const gameTitle = String((context.game && (context.game.title || context.game.id)) || "Game");
    const countLabel = `${setup.playerCount} player${setup.playerCount === 1 ? "" : "s"}`;
    const countOptions = [1, 2, 3, 4].map((count) => {
      const disabled = count > maxPlayers;
      const reason = disabled
        ? `Max ${maxPlayers} player${maxPlayers === 1 ? "" : "s"} for this game`
        : "";
      return {
        count,
        label: `${count} player${count === 1 ? "" : "s"}`,
        selected: setup.playerCount === count,
        disabled,
        reason,
        shortReason: disabled ? `Max ${maxPlayers}` : "",
        ariaLabel: `${count} player${count === 1 ? "" : "s"}${disabled ? `, unavailable: ${reason}` : ""}`,
      };
    });
    const countSubtitle = state.mode === "settings"
      ? (state.source === "settings-stored" ? "Saved setup loaded — adjust players and inputs." : "Defaults for every game. Choose players and inputs.")
      : (maxPlayers < 4 ? `This game supports up to ${maxPlayers} player${maxPlayers === 1 ? "" : "s"}.` : "Choose how many people are playing.");

    const playerTabs = [];
    for (let i = 0; i < setup.playerCount; i += 1) {
      const player = setup.players[i] || {};
      const method = player.method || null;
      const playerIssue = Array.isArray(issues[i]) && issues[i].length;
      const hasInvalidMarker = hasOwn(player, "invalidMethod");
      const playerErrors = errorsByPlayer.get(i) || [];
      const attention = hasInvalidMarker || playerIssue || (!!method && playerErrors.length > 0);
      let status = "set";
      if (attention) status = "invalid";
      else if (!method) status = "choose";
      const label = method ? (METHOD_SHORT[method] || method) : (attention ? "Fix" : "Choose");
      const ariaStatus = status === "choose" ? "needs an input method" : (status === "invalid" ? "needs attention" : "configured");
      const ariaName = method ? (METHOD_LABELS[method] || method) : (attention ? "Input needs attention" : "Choose");
      playerTabs.push({
        index: i,
        player: i + 1,
        method,
        label,
        status,
        active: i === activeIndex,
        ariaLabel: `Player ${i + 1}: ${ariaName}, ${ariaStatus}`,
      });
    }

    const allPlayerOptions = options && Array.isArray(options.players) ? options.players[activeIndex] : null;
    const methodOptions = METHODS_ORDER.map((id) => {
      const source = allPlayerOptions && allPlayerOptions.byMethod ? allPlayerOptions.byMethod[id] : null;
      const available = !!(source && source.available !== false);
      const disabled = !available;
      const reason = source && source.reason ? String(source.reason) : "";
      const warning = source && source.warning ? String(source.warning) : "";
      const label = METHOD_LABELS[id];
      const shortReason = disabled ? (shortReasonFor(reason, id) || "Unavailable") : "";
      const shortWarning = !disabled && warning ? shortWarningFor(warning) : "";
      const ariaBits = [label];
      if (disabled) ariaBits.push(`unavailable: ${reason || "not available"}`);
      else if (setup.players[activeIndex] && setup.players[activeIndex].method === id) ariaBits.push("selected");
      return {
        id,
        method: id,
        label,
        shortLabel: METHOD_SHORT[id],
        description: METHOD_DESC[id],
        icon: id,
        available,
        disabled,
        selected: selectedMethod === id,
        reason,
        shortReason,
        warning,
        shortWarning,
        title: disabled ? `${label}: ${reason}` : (warning ? `${label}: ${warning}` : label),
        ariaLabel: ariaBits.join(", "),
      };
    });

    const activeHasInvalidMarker = hasOwn(activePlayer, "invalidMethod");
    const activeStoredIssues = Array.isArray(issues[activeIndex]) && issues[activeIndex].length ? issues[activeIndex] : null;
    const activeErrors = errorsByPlayer.get(activeIndex) || [];
    const activeIssueMessages = [];
    if (activeStoredIssues) activeIssueMessages.push(...activeStoredIssues);
    if (activeErrors.length && (selectedMethod || activeHasInvalidMarker)) {
      for (const error of activeErrors) {
        if (error && error.message && !activeIssueMessages.includes(error.message)) activeIssueMessages.push(error.message);
      }
    }
    const activeIssue = activeIssueMessages.length ? activeIssueMessages.join(" ") : "";

    const layoutOptions = (Array.isArray(core.KEYBOARD_LAYOUT_IDS) ? core.KEYBOARD_LAYOUT_IDS : ["keyboard-default", "keyboard-wasd", "keyboard-arrows"]).map((id) => ({
      id,
      label: layoutLabel(id),
      selected: setup.keyboardLayout === id,
    }));
    const showLayout = selectedMethod === "keyboard";
    const activeSlice = setup.players.slice(0, setup.playerCount);
    const keyboardPlayers = [];
    activeSlice.forEach((p, i) => { if (p && p.method === "keyboard") keyboardPlayers.push(i); });
    const keyboardPlayerCount = keyboardPlayers.length;
    const keyboardSeatIndex = keyboardPlayers.indexOf(activeIndex);
    const isCompanionKeyboard = keyboardSeatIndex > 0;
    const primaryKeyboardIndex = keyboardPlayers.length ? keyboardPlayers[0] : activeIndex;
    let resolvedLayoutId = normalizeLayoutName(setup.keyboardLayout);
    let resolvedLayoutLabel = layoutLabel(resolvedLayoutId);
    if (showLayout) {
      try {
        const summaryForLayout = core.summarizeSetup(setup, context);
        const playerSummary = summaryForLayout && summaryForLayout.players ? summaryForLayout.players[activeIndex] : null;
        if (playerSummary && playerSummary.layout) {
          resolvedLayoutId = normalizeLayoutName(playerSummary.layout);
          resolvedLayoutLabel = playerSummary.layoutLabel || layoutLabel(resolvedLayoutId);
        }
      } catch (_) { /* fall back to primary label */ }
    }
    let layoutNote = "";
    if (showLayout) {
      if (isCompanionKeyboard) {
        layoutNote = `P${activeIndex + 1} companion: ${resolvedLayoutLabel}; auto-matched to P${primaryKeyboardIndex + 1} primary.`;
      } else if (keyboardPlayerCount > 1) {
        layoutNote = `P${activeIndex + 1} primary; other keyboard players get a matching companion layout.`;
      } else {
        layoutNote = `Applies to P${activeIndex + 1} when using the keyboard.`;
      }
    }
    const touchLabel = getStoredTouchLabel(context);
    let detailText = "";
    let detailTitle = "";
    if (selectedMethod === "keyboard") {
      detailTitle = isCompanionKeyboard ? `Primary layout (P${primaryKeyboardIndex + 1})` : "Keyboard layout";
      detailText = layoutNote;
    } else if (selectedMethod === "gamepad") {
      detailTitle = "Controller";
      const gamepadWarning = methodOptions.find((item) => item.id === "gamepad")?.warning || "";
      detailText = gamepadWarning
        ? `${gamepadWarning} You can still start and connect later.`
        : "D-pad or stick plus action buttons; View/Menu are Coin/Start.";
    } else if (selectedMethod === "trackball") {
      detailTitle = "Mouse / trackball";
      detailText = "Click the game screen to capture the pointer; Esc releases it. F1–F6 are keyboard fallbacks.";
    } else if (selectedMethod === "touch") {
      detailTitle = "Touchscreen";
      detailText = touchLabel
        ? `${touchLabel} plus on-screen Coin/Start.`
        : "On-screen D-pad or analog zone plus buttons and Coin/Start, matched per game.";
    } else {
      detailTitle = "Input method";
      detailText = activeIssue ? "" : `Choose how Player ${activeIndex + 1} will play. Unavailable choices show why.`;
    }
    if (state.mode === "settings" && selectedMethod === "touch" && !activeIssue) {
      detailText = "On-screen controls matched per game on touch devices; Coin/Start are always available.";
    }
    if (state.mode === "settings" && selectedMethod === "trackball" && !activeIssue) {
      detailText = "Used for pointer-control games when a mouse/trackpad is present. Other games will ask this player to choose again at launch.";
    }

    const missingPlayers = [];
    const attentionPlayers = [];
    for (let i = 1; i <= setup.playerCount; i += 1) {
      const idx = i - 1;
      const p = setup.players[idx] || {};
      const errs = errorsByPlayer.get(idx) || [];
      const issue = Array.isArray(issues[idx]) && issues[idx].length;
      const marker = hasOwn(p, "invalidMethod");
      const attention = marker || issue || (!!p.method && errs.length > 0);
      if (attention) attentionPlayers.push(i);
      else if (!p.method) missingPlayers.push(i);
    }
    let methodsStatus = "";
    if (activeIssue) methodsStatus = activeIssue;
    else if (state.saveError) methodsStatus = state.saveError;
    else if (attentionPlayers.length) methodsStatus = `${attentionPlayers.length} player${attentionPlayers.length === 1 ? "" : "s"} need attention — review the error.`;
    else if (missingPlayers.length) methodsStatus = `${missingPlayers.length} player${missingPlayers.length === 1 ? "" : "s"} still need an input method.`;
    else if (!validation.valid && otherErrors.length) methodsStatus = otherErrors[0].message;
    else methodsStatus = state.mode === "settings" ? "Ready to save." : "All players ready — continue to review.";

    const countStatus = `${countLabel} selected.`;
    const liveParts = [];
    if (state.step === "methods") liveParts.push(methodsStatus);
    else if (state.step === "count") liveParts.push(countStatus);

    const vm = {
      mode: state.mode,
      step: state.step,
      title: state.mode === "settings" ? "Players & inputs" : "Player setup",
      subtitle: state.mode === "settings" ? "Defaults for every game" : gameTitle,
      subtitleFull: state.mode === "settings"
        ? "Defaults for every game. If a saved input is not available for a game, launch asks you to choose another."
        : gameTitle,
      stepLabel: state.step === "ready" ? "Ready" : (state.step === "count" ? "1 / 2" : "2 / 2"),
      cancelLabel: "Cancel",
      cancelAria: state.mode === "settings" ? "Cancel and close without saving" : "Cancel setup and return to library",
      gameTitle,
      maxPlayers,
      count: {
        value: setup.playerCount,
        label: countLabel,
        title: "How many players?",
        subtitle: countSubtitle,
        options: countOptions,
        canContinue: setup.playerCount <= maxPlayers,
        continueLabel: "Continue",
      },
      countOptions,
      countStatus,
      playerTabs,
      methods: {
        activePlayer: activeIndex,
        playerTitle: `Player ${activeIndex + 1}`,
        players: playerTabs,
        headHint: activeIssue
          ? (state.mode === "settings" ? "Fix this player's input setup to save." : "Saved choice needs attention — pick another.")
          : `Configure Player ${activeIndex + 1}`,
        options: methodOptions,
        selectedMethod,
        issue: activeIssue,
        saveError: state.saveError || "",
        detail: {
          title: detailTitle,
          text: detailText,
          showLayout,
        },
        layout: {
          show: showLayout,
          note: layoutNote,
          noteTitle: layoutNote,
          options: layoutOptions,
          value: setup.keyboardLayout,
          label: resolvedLayoutLabel,
          resolvedLayout: resolvedLayoutId,
          resolvedLabel: resolvedLayoutLabel,
          primaryLabel: layoutLabel(setup.keyboardLayout),
          isCompanion: isCompanionKeyboard,
          primaryPlayer: primaryKeyboardIndex + 1,
        },
        warnings: warningItems,
        globalErrors: otherErrors.map((error) => ({ code: error.code, text: error.message, tone: "error" })),
        allValid: !!validation.valid,
        continueDisabled: !validation.valid,
        continueLabel: state.mode === "settings" ? "Save setup" : "Continue",
        statusText: methodsStatus,
        liveText: liveParts.join(" "),
      },
      ready: null,
      liveText: liveParts.join(" "),
    };

    if (state.step === "ready") {
      const summary = core.summarizeSetup(setup, context);
      const config = buildConfigForState(state);
      const readyErrors = config && !config.ok ? (config.errors || []) : [];
      const readyWarningItems = warningItems.slice();
      if (state.saveAttempted && state.saveOk === false) {
        readyWarningItems.push({
          code: "save-failed",
          tone: "warn",
          text: "Could not save setup in this browser — using it for this launch only.",
          shortText: "Setup not saved",
          title: "Could not save setup in this browser — using it for this launch only.",
        });
      }
      for (const error of readyErrors) {
        if (error && error.message && !readyWarningItems.some((w) => w.text === error.message)) {
          readyWarningItems.push({
            code: error.code || "launch-error",
            tone: "error",
            text: error.message,
            shortText: error.message,
            title: error.message,
          });
        }
      }
      const cards = [];
      for (const item of summary.players || []) {
        const method = item.method || null;
        const label = method ? METHOD_LABELS[method] || item.methodLabel : "Needs input";
        let layoutText = "";
        let detail = "";
        if (method === "keyboard") {
          const layout = item.layout || setup.keyboardLayout;
          layoutText = item.layoutLabel || layoutLabel(layout);
          detail = formatKeyDetail(layout);
        } else if (method === "gamepad") {
          detail = "D-pad / stick + buttons · View/Menu Coin/Start";
        } else if (method === "trackball") {
          layoutText = "F1–F6 keyboard fallback";
          detail = "Mouse pointer · click screen to capture · Esc releases";
        } else if (method === "touch") {
          detail = `${touchLabel || "On-screen pad + buttons"} · Coin/Start`;
        } else {
          detail = "Choose an input method";
        }
        const ariaBits = [`Player ${item.player}`, label];
        if (layoutText) ariaBits.push(layoutText);
        if (detail) ariaBits.push(detail);
        cards.push({
          player: item.player,
          index: item.index,
          method,
          methodLabel: label,
          shortLabel: METHOD_SHORT[method] || "Needs input",
          icon: method || "gamepad",
          layout: item.layout || null,
          layoutText,
          detail,
          ariaLabel: ariaBits.join(", "),
        });
      }
      const cappedNote = state.cappedInfo && state.cappedInfo.capped
        ? `Using ${setup.playerCount} of ${state.cappedInfo.originalPlayerCount} saved players for this game. Saved setup is unchanged.`
        : "";
      const readyStatus = cappedNote || (readyWarningItems.length ? readyWarningItems[0].shortText : `${countLabel} ready.`);
      vm.ready = {
        countLabel,
        cappedNote,
        cards,
        warnings: readyWarningItems,
        warningsText: readyWarningItems.map((w) => w.text).join(" "),
        canStart: !!(config && config.ok),
        startLabel: "Start game",
        editLabel: "Edit setup",
        statusText: readyStatus,
        summary,
      };
      vm.liveText = `Ready to play. ${summary.label || countLabel}. ${readyWarningItems.map((w) => w.text).join(" ")}`.trim();
    }

    return vm;
  }

  function renderSheetHtml(state, vm) {
    const view = vm || getViewModel(state);
    const head = `
      <button type="button" class="is-cancel-btn" data-is-action="cancel" aria-label="${escapeHtml(view.cancelAria)}">
        ${ICONS.close}<span class="is-cancel-label">${escapeHtml(view.cancelLabel)}</span>
      </button>
      <div class="is-head-copy">
        <h2 id="is-sheet-title" class="is-sheet-title">${escapeHtml(view.title)}</h2>
        <p id="is-sheet-sub" class="is-sheet-sub" title="${escapeHtml(view.subtitleFull)}">${escapeHtml(view.subtitle)}</p>
      </div>
      <span class="is-step-pill" aria-hidden="true">${escapeHtml(view.stepLabel)}</span>`;

    let body = "";
    let foot = "";

    if (state.step === "count") {
      const tiles = view.count.options.map((option) => `
        <button type="button" role="radio" aria-checked="${option.selected ? "true" : "false"}"
          class="is-count-tile${option.selected ? " is-selected" : ""}${option.disabled ? " is-disabled" : ""}"
          data-is-action="count" data-count="${option.count}" aria-label="${escapeHtml(option.ariaLabel)}"
          ${option.disabled ? `disabled aria-disabled="true" aria-describedby="is-count-reason-${option.count}"` : ""}>
          <span class="is-count-num" aria-hidden="true">${option.count}</span>
          <span class="is-count-word">${option.count === 1 ? "Player" : "Players"}</span>
          ${option.disabled
            ? `<span class="is-count-reason" id="is-count-reason-${option.count}">${escapeHtml(option.shortReason)}</span>`
            : `<span class="is-count-check" aria-hidden="true">${option.selected ? ICONS.check : ""}</span>`}
        </button>`).join("");
      body = `
        <div class="is-step is-step-count">
          <div class="is-step-head">
            <h3 class="is-step-title">${escapeHtml(view.count.title)}</h3>
            <p class="is-step-sub">${escapeHtml(view.count.subtitle)}</p>
          </div>
          <div class="is-count-grid" role="radiogroup" aria-label="Number of players">
            ${tiles}
          </div>
        </div>`;
      foot = `
        <div class="is-foot-left"><span class="is-foot-status" title="${escapeHtml(view.countStatus)}">${escapeHtml(view.countStatus)}</span></div>
        <span class="is-foot-center" aria-hidden="true"></span>
        <div class="is-foot-right">
          <button type="button" class="is-btn is-btn-primary" data-is-action="count-continue" ${view.count.canContinue ? "" : "disabled"}>${escapeHtml(view.count.continueLabel)}</button>
        </div>`;
    } else if (state.step === "methods") {
      const tabs = view.methods.players.map((tab) => `
        <button type="button" role="tab" id="is-player-tab-${tab.index}" aria-selected="${tab.active ? "true" : "false"}"
          aria-controls="is-player-panel" tabindex="${tab.active ? "0" : "-1"}"
          class="is-player-tab${tab.active ? " is-active" : ""}${tab.status !== "set" ? " is-needs" : ""}"
          data-is-action="player" data-player="${tab.index}" aria-label="${escapeHtml(tab.ariaLabel)}">
          <span class="is-tab-num">P${tab.player}</span>
          <span class="is-tab-method">${escapeHtml(tab.label)}</span>
        </button>`).join("");
      const methods = view.methods.options.map((option) => `
        <button type="button" role="radio" aria-checked="${option.selected ? "true" : "false"}"
          class="is-method${option.selected ? " is-selected" : ""}${option.disabled ? " is-disabled" : ""}${option.warning ? " has-warning" : ""}"
          data-is-action="method" data-method="${option.id}" aria-label="${escapeHtml(option.ariaLabel)}"
          title="${escapeHtml(option.title)}"
          ${option.disabled ? `disabled aria-disabled="true" aria-describedby="is-method-reason-${option.id}"` : ""}>
          <span class="is-method-icon" aria-hidden="true">${ICONS[option.icon]}</span>
          <span class="is-method-copy">
            <span class="is-method-label">${escapeHtml(option.label)}</span>
            <span class="is-method-desc">${escapeHtml(option.description)}</span>
            ${option.disabled
              ? `<span class="is-method-reason" id="is-method-reason-${option.id}">${escapeHtml(option.shortReason)}</span>`
              : (option.warning ? `<span class="is-method-warning">${escapeHtml(option.shortWarning)}</span>` : "")}
          </span>
          <span class="is-method-indicator" aria-hidden="true">${option.selected ? ICONS.check : ""}</span>
        </button>`).join("");
      const layoutHtml = view.methods.layout.show
        ? `<div class="is-detail-row">
             <span class="is-detail-label">${escapeHtml(view.methods.detail.title)}</span>
             <span class="is-detail-note" title="${escapeHtml(view.methods.layout.noteTitle || view.methods.layout.note)}">${escapeHtml(view.methods.layout.note)}</span>
           </div>
           <div class="is-layout-options" role="radiogroup" aria-label="Primary keyboard layout">
             ${view.methods.layout.options.map((option) => `
               <button type="button" role="radio" aria-checked="${option.selected ? "true" : "false"}"
                 class="is-layout-btn${option.selected ? " is-selected" : ""}"
                 data-is-action="layout" data-layout="${option.id}" title="${escapeHtml(option.label)}"
                 aria-label="${escapeHtml(option.label)}${option.selected ? ", selected" : ""}">
                 <span class="is-layout-label">${escapeHtml(option.label)}</span>
               </button>`).join("")}
           </div>`
        : `<p class="is-detail-text">${escapeHtml(view.methods.detail.text)}</p>`;
      const warningLines = [];
      if (view.methods.saveError) {
        warningLines.push(`<p class="is-warning-line is-error">${ICONS.warning}<span title="${escapeHtml(view.methods.saveError)}">${escapeHtml(view.methods.saveError)}</span></p>`);
      }
      if (view.methods.issue) {
        warningLines.push(`<p class="is-warning-line is-error">${ICONS.warning}<span title="${escapeHtml(view.methods.issue)}">${escapeHtml(view.methods.issue)}</span></p>`);
      }
      for (const warning of view.methods.warnings) {
        warningLines.push(`<p class="is-warning-line${warning.tone === "error" ? " is-error" : ""}">${ICONS.warning}<span title="${escapeHtml(warning.text)}">${escapeHtml(warning.text)}</span></p>`);
      }
      for (const error of view.methods.globalErrors) {
        warningLines.push(`<p class="is-warning-line is-error">${ICONS.warning}<span>${escapeHtml(error.text)}</span></p>`);
      }
      body = `
        <div class="is-step is-step-methods">
          <div class="is-methods-layout">
            <div class="is-player-rail" role="tablist" aria-label="Players">
              ${tabs}
            </div>
            <section class="is-player-panel" id="is-player-panel" role="tabpanel"
              aria-labelledby="is-player-tab-${view.methods.activePlayer}" tabindex="-1">
              <div class="is-player-head">
                <span class="is-player-ghost" aria-hidden="true">${String(view.methods.activePlayer + 1).padStart(2, "0")}</span>
                <div class="is-player-head-copy">
                  <h3 class="is-player-title">${escapeHtml(view.methods.playerTitle)}</h3>
                  <p class="is-player-head-hint">${escapeHtml(view.methods.headHint)}</p>
                </div>
              </div>
              <div class="is-method-grid" role="radiogroup" aria-label="Input method for ${escapeHtml(view.methods.playerTitle)}">
                ${methods}
              </div>
              <div class="is-detail" data-kind="${view.methods.layout.show ? "layout" : "text"}">
                ${layoutHtml}
              </div>
              <div class="is-warning-area" role="status" aria-live="polite">
                ${warningLines.join("")}
              </div>
            </section>
          </div>
        </div>`;
      foot = `
        <div class="is-foot-left">
          <button type="button" class="is-btn is-btn-secondary" data-is-action="back">← Back</button>
        </div>
        <span class="is-foot-status" title="${escapeHtml(view.methods.statusText)}">${escapeHtml(view.methods.statusText)}</span>
        <div class="is-foot-right">
          <button type="button" class="is-btn is-btn-primary" data-is-action="methods-continue"
            ${view.methods.continueDisabled ? "disabled aria-disabled=\"true\"" : ""}>${escapeHtml(view.methods.continueLabel)}</button>
        </div>`;
    } else if (state.step === "ready" && view.ready) {
      const cards = view.ready.cards.map((card) => `
        <article class="is-ready-card" data-method="${card.method || "none"}" aria-label="${escapeHtml(card.ariaLabel)}">
          <div class="is-ready-card-head">
            <span class="is-ready-player">P${card.player}</span>
            <span class="is-ready-icon" aria-hidden="true">${ICONS[card.icon] || ICONS.gamepad}</span>
          </div>
          <div class="is-ready-method">${escapeHtml(card.methodLabel)}</div>
          ${card.layoutText ? `<div class="is-ready-layout">${escapeHtml(card.layoutText)}</div>` : ""}
          <div class="is-ready-detail" title="${escapeHtml(card.detail)}">${escapeHtml(card.detail)}</div>
        </article>`).join("");
      const notes = [];
      if (view.ready.cappedNote) {
        notes.push(`<p class="is-ready-note" title="${escapeHtml(view.ready.cappedNote)}">${ICONS.warning}<span>${escapeHtml(view.ready.cappedNote)}</span></p>`);
      }
      for (const warning of view.ready.warnings) {
        if (warning.code === "missing-gamepad") {
          notes.push(`<p class="is-ready-note is-warn" title="${escapeHtml(warning.text)}">${ICONS.warning}<span>${escapeHtml(warning.text)}</span></p>`);
        } else {
          notes.push(`<p class="is-ready-note${warning.tone === "error" ? " is-error" : " is-warn"}" title="${escapeHtml(warning.text)}">${ICONS.warning}<span>${escapeHtml(warning.text)}</span></p>`);
        }
      }
      body = `
        <div class="is-step is-step-ready">
          <div class="is-ready-head">
            <h3 class="is-ready-title">Ready to play</h3>
            <p class="is-ready-sub">${escapeHtml(view.ready.countLabel)} · ${escapeHtml(view.gameTitle)}</p>
          </div>
          <div class="is-ready-grid">
            ${cards}
          </div>
          <div class="is-ready-notes" role="status" aria-live="polite">
            ${notes.join("")}
          </div>
        </div>`;
      foot = `
        <div class="is-foot-left">
          <button type="button" class="is-btn is-btn-secondary" data-is-action="edit">${escapeHtml(view.ready.editLabel)}</button>
        </div>
        <span class="is-foot-status" title="${escapeHtml(view.ready.statusText)}">${escapeHtml(view.ready.statusText)}</span>
        <div class="is-foot-right">
          <button type="button" class="is-btn is-btn-primary" data-is-action="start" ${view.ready.canStart ? "" : "disabled"}>${escapeHtml(view.ready.startLabel)}</button>
        </div>`;
    }

    return { head, body, foot, view };
  }

  function describeSavedSetup(storage, context) {
    const core = getCoreApi();
    if (!core) {
      return {
        hasSaved: false,
        status: "unavailable",
        keyboardLayout: "keyboard-default",
        title: "Player setup storage unavailable",
        detail: "Reload the page to manage players and inputs.",
      };
    }
    let read;
    try {
      read = core.readStoredSetup(storage);
    } catch (_) {
      read = { status: "blocked", setup: core.createSetup(), legacyPreferences: null };
    }
    const seedLayout = seedLayoutFromRead(core, read);
    if (read && read.status === "stored") {
      const setup = core.normalizeSetup(read.setup);
      const summaryContext = Object.assign({ game: null, entry: null, primaryControl: "trackball", gamePads: [] }, buildContext({ context: context || {} }));
      summaryContext.game = null;
      summaryContext.entry = null;
      let summary = null;
      try { summary = core.summarizeSetup(setup, summaryContext); } catch (_) { summary = null; }
      const countLabel = `${setup.playerCount} player${setup.playerCount === 1 ? "" : "s"}`;
      const shortLabel = summary && summary.shortLabel ? summary.shortLabel : "";
      const detail = summary && Array.isArray(summary.players)
        ? summary.players.map((player) => `P${player.player}: ${player.detail}`).join(" · ")
        : "";
      return {
        hasSaved: true,
        status: "stored",
        playerCount: setup.playerCount,
        keyboardLayout: seedLayout,
        title: `${countLabel} saved${shortLabel ? ` · ${shortLabel}` : ""}`,
        detail: detail || `Keyboard layout: ${layoutLabel(seedLayout)}`,
        summary,
      };
    }
    if (read && read.status === "legacy") {
      return {
        hasSaved: false,
        legacy: true,
        status: "legacy",
        keyboardLayout: seedLayout,
        title: "Legacy control setting detected",
        detail: `Open Edit setup to confirm players and inputs. Legacy keys only seed the keyboard layout (${layoutLabel(seedLayout)}).`,
      };
    }
    if (read && read.status === "corrupt") {
      return {
        hasSaved: false,
        status: "corrupt",
        keyboardLayout: "keyboard-default",
        title: "Saved player setup was unreadable",
        detail: "Open Edit setup to choose players and inputs again.",
      };
    }
    if (read && read.status === "blocked") {
      return {
        hasSaved: false,
        status: "blocked",
        keyboardLayout: "keyboard-default",
        title: "Browser storage is unavailable",
        detail: "Player setup can be used for this session but cannot be saved.",
      };
    }
    return {
      hasSaved: false,
      status: "missing",
      keyboardLayout: seedLayout,
      title: "No saved player setup yet",
      detail: "Open Edit setup to choose how many players and each player's input.",
    };
  }

  // ------------------------------------------------------------------------
  // DOM controller (browser only)
  // ------------------------------------------------------------------------

  function ensureDom() {
    if (typeof document === "undefined") return null;
    const overlay = document.getElementById("input-setup-overlay");
    const sheet = document.getElementById("input-setup-sheet");
    const head = document.getElementById("is-head");
    const body = document.getElementById("is-body");
    const foot = document.getElementById("is-foot");
    const live = document.getElementById("is-live");
    if (!overlay || !sheet || !head || !body || !foot) return null;
    if (!dom || dom.overlay !== overlay) {
      dom = { overlay, sheet, head, body, foot, live };
      sheet.addEventListener("click", onSheetClick);
    }
    return dom;
  }

  function captureInert() {
    const records = [];
    for (const id of ["launcher", "settings-view", "player-view"]) {
      const el = document.getElementById(id);
      if (!el) continue;
      let prevInert = false;
      try { prevInert = !!el.inert; } catch (_) { prevInert = el.hasAttribute("inert"); }
      records.push({ el, prevInert, hadAttr: el.hasAttribute("inert") });
      try { el.inert = true; } catch (_) { /* ignore */ }
      el.setAttribute("inert", "");
    }
    return records;
  }

  function restoreInert(records) {
    for (const record of records || []) {
      const el = record.el;
      if (!el) continue;
      try { el.inert = record.prevInert; } catch (_) { /* ignore */ }
      if (record.hadAttr) el.setAttribute("inert", "");
      else el.removeAttribute("inert");
    }
  }

  function restoreFocusTarget(target) {
    if (!target || typeof target.focus !== "function") return;
    try {
      if (target.isConnected === false) return;
      if (typeof target.getClientRects === "function" && target.getClientRects().length === 0) return;
      target.focus({ preventScroll: true });
    } catch (_) {
      try { target.focus(); } catch (__) { /* ignore */ }
    }
  }

  function getFocusable() {
    if (!dom) return [];
    const selector = 'button:not([disabled]):not([hidden]), [href], [tabindex]:not([tabindex="-1"])';
    return Array.from(dom.sheet.querySelectorAll(selector)).filter((el) => {
      if (!el || el.disabled) return false;
      if (el.getAttribute("aria-disabled") === "true") return false;
      if (el.hidden) return false;
      if (el.closest && el.closest("[hidden]")) return false;
      if (typeof el.getClientRects === "function" && el.getClientRects().length === 0) return false;
      return true;
    });
  }

  function defaultFocusSelector(state) {
    if (state.step === "ready") return '[data-is-action="start"]:not([disabled])';
    if (state.step === "count") return ".is-count-tile.is-selected:not([disabled])";
    if (state.step === "methods") {
      return ".is-method.is-selected:not([disabled])";
    }
    return null;
  }

  function focusSheetTarget(selector) {
    if (!dom || !selector) return false;
    let el = null;
    try { el = dom.sheet.querySelector(selector); } catch (_) { el = null; }
    if (!el) {
      if (selector === ".is-method.is-selected:not([disabled])") {
        try { el = dom.sheet.querySelector(".is-method:not([disabled])"); } catch (_) { el = null; }
      }
      if (!el && selector === ".is-count-tile.is-selected:not([disabled])") {
        try { el = dom.sheet.querySelector(".is-count-tile:not([disabled])"); } catch (_) { el = null; }
      }
    }
    if (!el && stateForFallbackFocus() === "methods") {
      try { el = dom.sheet.querySelector(".is-player-tab.is-active"); } catch (_) { el = null; }
    }
    if (!el) el = dom.sheet;
    try { el.focus({ preventScroll: true }); } catch (_) {
      try { el.focus(); } catch (__) { /* ignore */ }
    }
    return true;
  }

  function stateForFallbackFocus() {
    return activeSession ? activeSession.state.step : "";
  }

  function renderSheet(options) {
    if (!activeSession || !dom) return null;
    const opts = options && typeof options === "object" ? options : {};
    const session = activeSession;
    const state = session.state;
    const vm = getViewModel(state);
    const parts = renderSheetHtml(state, vm);
    dom.head.innerHTML = parts.head;
    dom.body.innerHTML = parts.body;
    dom.foot.innerHTML = parts.foot;
    dom.sheet.dataset.step = state.step;
    dom.sheet.dataset.mode = state.mode;
    const stepEl = dom.body.querySelector(".is-step");
    if (stepEl && session.prev && session.prev.step && session.prev.step !== state.step) {
      stepEl.classList.add(state.lastDirection === "back" ? "is-anim-back" : "is-anim-forward");
    } else if (stepEl && session.prev && session.prev.step === "methods" && state.step === "methods"
      && session.prev.activePlayer !== state.activePlayer) {
      const panel = dom.body.querySelector(".is-player-panel");
      if (panel) panel.classList.add("is-anim-player");
    }
    session.prev = {
      step: state.step,
      activePlayer: state.activePlayer,
      method: state.setup.players[state.activePlayer] ? state.setup.players[state.activePlayer].method : null,
    };
    if (dom.live) {
      const text = opts.announce || vm.liveText || "";
      if (dom.live.textContent !== text) dom.live.textContent = text;
    }
    if (opts.focus !== false) {
      const selector = typeof opts.focus === "string" ? opts.focus : defaultFocusSelector(state);
      focusSheetTarget(selector);
    }
    return vm;
  }

  function announce(text) {
    if (!dom || !dom.live || !text) return;
    if (dom.live.textContent === text) {
      dom.live.textContent = `${text} `;
      requestAnimationFrame(() => { if (dom && dom.live) dom.live.textContent = text; });
    } else {
      dom.live.textContent = text;
    }
  }

  function captureFocusDescriptor() {
    if (!dom) return null;
    const el = document.activeElement;
    if (!el || !dom.sheet.contains(el)) return null;
    if (el.id) return `#${el.id}`;
    const action = el.getAttribute && el.getAttribute("data-is-action");
    if (!action) return null;
    if (action === "method") return `[data-is-action="method"][data-method="${String(el.dataset.method || "").replace(/"/g, '\\"')}"]`;
    if (action === "layout") return `[data-is-action="layout"][data-layout="${String(el.dataset.layout || "").replace(/"/g, '\\"')}"]`;
    if (action === "player") return `[data-is-action="player"][data-player="${String(el.dataset.player || "")}"]`;
    if (action === "count") return `[data-is-action="count"][data-count="${String(el.dataset.count || "")}"]`;
    return `[data-is-action="${action}"]`;
  }

  function trapTab(event) {
    if (!dom) return;
    const nodes = getFocusable();
    if (!nodes.length) {
      event.preventDefault();
      try { dom.sheet.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
      return;
    }
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    const active = document.activeElement;
    const inside = !!(active && dom.sheet.contains(active));
    if (event.shiftKey) {
      if (!inside || active === first || active === dom.sheet) {
        event.preventDefault();
        last.focus();
      }
    } else if (!inside || active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function moveMethodChoice(state, direction) {
    const vm = getViewModel(state);
    const options = vm.methods.options;
    const currentIndex = Math.max(0, options.findIndex((option) => option.selected));
    for (let offset = 1; offset <= options.length; offset += 1) {
      const candidate = options[(currentIndex + offset * direction + options.length * options.length) % options.length];
      if (!candidate || candidate.disabled) continue;
      const next = chooseMethod(state, candidate.id);
      if (next !== state) return next;
    }
    return state;
  }

  function moveLayoutChoice(state, direction) {
    const vm = getViewModel(state);
    const options = vm.methods.layout.options;
    const currentIndex = Math.max(0, options.findIndex((option) => option.selected));
    for (let offset = 1; offset <= options.length; offset += 1) {
      const candidate = options[(currentIndex + offset * direction + options.length * options.length) % options.length];
      if (!candidate) continue;
      const next = chooseKeyboardLayout(state, candidate.id);
      if (next !== state) return next;
    }
    return state;
  }

  function movePlayerTab(state, direction) {
    const count = state.setup.playerCount;
    if (count <= 1) return state;
    const nextIndex = (state.activePlayer + direction + count) % count;
    return selectPlayer(state, nextIndex);
  }

  function moveFootFocus(direction) {
    if (!dom) return false;
    const buttons = Array.from(dom.foot.querySelectorAll("button:not([disabled])")).filter((button) => {
      return button.getAttribute("aria-disabled") !== "true";
    });
    if (!buttons.length) return false;
    const current = buttons.indexOf(document.activeElement);
    if (current === -1) {
      buttons[0].focus();
      return true;
    }
    const next = (current + direction + buttons.length) % buttons.length;
    buttons[next].focus();
    return true;
  }

  function resolvePadDirection(step, focusGroup, direction, options) {
    const opts = options && typeof options === "object" ? options : {};
    const hasLayout = !!opts.hasLayout;
    if (step === "count") {
      const group = focusGroup === "footer" ? "footer" : "body";
      if (group === "body" && direction === "down") return "focus-footer";
      if (group === "footer" && direction === "up") return "focus-body";
      return "context";
    }
    if (step === "methods") {
      if (direction === "left" || direction === "right") return "context";
      const group = ["rail", "methods", "layout", "footer"].includes(focusGroup) ? focusGroup : "methods";
      if (direction === "up") {
        if (group === "footer") return hasLayout ? "focus-layout" : "focus-methods";
        if (group === "layout") return "focus-methods";
        if (group === "methods") return "focus-rail";
        return "context";
      }
      if (direction === "down") {
        if (group === "rail") return "focus-methods";
        if (group === "methods") return hasLayout ? "focus-layout" : "focus-footer";
        if (group === "layout") return "focus-footer";
        return "context";
      }
    }
    return "context";
  }

  function focusSheetElement(el) {
    if (!el) return false;
    try { el.focus({ preventScroll: true }); } catch (_) { try { el.focus(); } catch (__) { return false; } }
    return true;
  }

  function getFocusGroup(active) {
    if (!dom || !active) return "none";
    if (dom.foot.contains(active)) return "footer";
    if (active.closest && active.closest(".is-player-rail")) return "rail";
    if (active.closest && active.closest(".is-method-grid")) return "methods";
    if (active.closest && active.closest(".is-layout-options")) return "layout";
    if (active.closest && active.closest(".is-count-grid")) return "counts";
    if (dom.body && dom.body.contains(active)) return "body";
    return "none";
  }

  function focusGroupTarget(group, state) {
    if (!dom || !activeSession) return false;
    const current = state || activeSession.state;
    if (group === "footer") return focusFooterAction();
    if (group === "body") {
      focusSheetTarget(defaultFocusSelector(current));
      return true;
    }
    if (group === "rail") {
      const tab = dom.sheet.querySelector(`#is-player-tab-${current.activePlayer}`) || dom.sheet.querySelector(".is-player-tab.is-active");
      return focusSheetElement(tab);
    }
    if (group === "methods") {
      const target = dom.sheet.querySelector(".is-method.is-selected:not([disabled])")
        || dom.sheet.querySelector(".is-method:not([disabled])");
      if (target) return focusSheetElement(target);
      focusSheetTarget(defaultFocusSelector(current));
      return true;
    }
    if (group === "layout") {
      const vm = getViewModel(current);
      if (!vm.methods.layout.show) return false;
      const value = vm.methods.layout.value;
      const target = dom.sheet.querySelector(`[data-is-action="layout"][data-layout="${value}"]:not([disabled])`)
        || dom.sheet.querySelector('[data-is-action="layout"]:not([disabled])');
      return focusSheetElement(target);
    }
    return false;
  }

  function focusInFooter() {
    if (!dom) return false;
    const active = document.activeElement;
    return !!(active && dom.foot.contains(active));
  }

  function focusFooterAction() {
    if (!dom || !activeSession) return false;
    const active = document.activeElement;
    if (!focusInFooter()) {
      const bodyFocus = captureFocusDescriptor() || defaultFocusSelector(activeSession.state);
      if (bodyFocus) activeSession.lastBodyFocus = bodyFocus;
    }
    const primary = dom.foot.querySelector(
      '[data-is-action="count-continue"]:not([disabled]), [data-is-action="methods-continue"]:not([disabled]), [data-is-action="start"]:not([disabled])'
    );
    const target = primary || dom.foot.querySelector("button:not([disabled])");
    if (!target) return false;
    try { target.focus({ preventScroll: true }); } catch (_) { try { target.focus(); } catch (__) { /* ignore */ } }
    return true;
  }

  function focusBodyFromFooter() {
    if (!dom || !activeSession) return false;
    const session = activeSession;
    const selector = session.lastBodyFocus || defaultFocusSelector(session.state);
    session.lastBodyFocus = null;
    if (selector) {
      try {
        const target = dom.sheet.querySelector(selector);
        if (target && !target.disabled && target.getAttribute("aria-disabled") !== "true") {
          try { target.focus({ preventScroll: true }); } catch (_) { try { target.focus(); } catch (__) { /* ignore */ } }
          return true;
        }
      } catch (_) { /* fall through */ }
    }
    focusSheetTarget(defaultFocusSelector(session.state));
    return true;
  }

  function handleArrow(key, fromPad) {
    if (!activeSession) return false;
    const state = activeSession.state;
    const isUp = key === "ArrowUp" || key === "up";
    const isDown = key === "ArrowDown" || key === "down";
    const isLeft = key === "ArrowLeft" || key === "left";
    const isRight = key === "ArrowRight" || key === "right";
    const dir = (isLeft || isUp) ? -1 : 1;
    if (fromPad && dom) {
      const active = document.activeElement;
      const group = getFocusGroup(active);
      const direction = isUp ? "up" : (isDown ? "down" : (isLeft ? "left" : (isRight ? "right" : "")));
      const hasLayout = state.step === "methods" && !!getViewModel(state).methods.layout.show;
      const move = resolvePadDirection(state.step, group, direction, { hasLayout });
      if (move === "focus-footer") return focusFooterAction();
      if (move === "focus-body") return focusBodyFromFooter();
      if (move === "focus-layout") return focusGroupTarget("layout", state);
      if (move === "focus-methods") return focusGroupTarget("methods", state);
      if (move === "focus-rail") return focusGroupTarget("rail", state);
      if (group === "footer" && state.step !== "ready") {
        if (isLeft || isRight) return moveFootFocus(dir);
        return true;
      }
      if (state.step === "methods" && group === "rail" && isUp) return true;
    }
    if (state.step === "count") {
      const vm = getViewModel(state);
      const nextCount = clamp(vm.count.value + dir, 1, vm.maxPlayers);
      if (nextCount !== vm.count.value) {
        activeSession.state = selectCount(state, nextCount);
      }
      renderSheet({ focus: ".is-count-tile.is-selected:not([disabled])" });
      return true;
    }
    if (state.step === "ready") {
      if (fromPad) {
        const active = document.activeElement;
        if (active && dom && dom.foot.contains(active)) {
          if (isLeft || isRight) return moveFootFocus(dir);
          return true;
        }
        focusSheetTarget(defaultFocusSelector(state));
        return true;
      }
      const active = document.activeElement;
      if (active && dom && dom.foot.contains(active)) return moveFootFocus(dir);
      return false;
    }
    if (state.step === "methods") {
      const active = document.activeElement;
      const methodBtn = active && active.closest ? active.closest('[data-is-action="method"]') : null;
      const layoutBtn = active && active.closest ? active.closest('[data-is-action="layout"]') : null;
      const playerTab = active && active.closest ? active.closest('[data-is-action="player"]') : null;
      if (methodBtn) {
        const next = moveMethodChoice(state, dir);
        if (next !== state) activeSession.state = next;
        renderSheet();
        return true;
      }
      if (layoutBtn) {
        const next = moveLayoutChoice(state, dir);
        if (next !== state) activeSession.state = next;
        const vm = getViewModel(activeSession.state);
        renderSheet({ focus: `[data-is-action="layout"][data-layout="${vm.methods.layout.value}"]` });
        return true;
      }
      if (playerTab) {
        const next = movePlayerTab(state, dir);
        activeSession.state = next;
        renderSheet({ focus: `#is-player-tab-${next.activePlayer}` });
        return true;
      }
      if (fromPad && active && dom && dom.foot.contains(active)) {
        return moveFootFocus(dir);
      }
      if (fromPad) {
        focusSheetTarget(defaultFocusSelector(state));
        return true;
      }
      return false;
    }
    return false;
  }

  function handleNumberKey(number) {
    if (!activeSession) return;
    const state = activeSession.state;
    const vm = getViewModel(state);
    if (state.step === "count") {
      const option = vm.count.options.find((item) => item.count === number);
      if (!option || option.disabled) {
        if (option) announce(option.reason || `${number} players is unavailable.`);
        return;
      }
      activeSession.state = selectCount(state, number);
      const nextVm = getViewModel(activeSession.state);
      renderSheet({ focus: `.is-count-tile[data-count="${nextVm.count.value}"]`, announce: `${nextVm.count.value} player${nextVm.count.value === 1 ? "" : "s"} selected.` });
      return;
    }
    if (state.step === "methods") {
      const method = METHODS_ORDER[number - 1];
      if (!method) return;
      const option = vm.methods.options.find((item) => item.id === method);
      if (!option || option.disabled) {
        if (option) announce(option.reason || `${option.label} is unavailable.`);
        return;
      }
      const next = chooseMethod(state, method);
      if (next !== state) {
        activeSession.state = next;
        renderSheet({ announce: `Player ${state.activePlayer + 1}: ${METHOD_LABELS[method]} selected.` });
      }
    }
  }

  function onDocKeyDown(event) {
    if (!activeSession || !event) return;
    const key = event.key;
    const device = getDeviceApi();
    if (key === "Escape" || key === "Esc" || (device && typeof device.isBackEvent === "function" && device.isBackEvent(event))) {
      event.preventDefault();
      if (typeof event.stopPropagation === "function") event.stopPropagation();
      if (typeof event.stopImmediatePropagation === "function") event.stopImmediatePropagation();
      cancelCurrent();
      return;
    }
    if (key === "Tab") {
      if (typeof event.stopPropagation === "function") event.stopPropagation();
      trapTab(event);
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const active = document.activeElement;
    const tag = active && active.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (active && active.isContentEditable)) return;
    if (activeSession.state.step !== "ready" && /^[1-4]$/.test(key)) {
      event.preventDefault();
      if (typeof event.stopPropagation === "function") event.stopPropagation();
      handleNumberKey(Number(key));
      return;
    }
    if (key === "ArrowLeft" || key === "ArrowRight" || key === "ArrowUp" || key === "ArrowDown") {
      if (handleArrow(key, false)) {
        event.preventDefault();
        if (typeof event.stopPropagation === "function") event.stopPropagation();
      }
    }
  }

  function onSheetClick(event) {
    if (!activeSession || !dom) return;
    const target = event && event.target && event.target.closest ? event.target.closest("[data-is-action]") : null;
    if (!target || !dom.sheet.contains(target)) return;
    if (target.disabled || target.getAttribute("aria-disabled") === "true") return;
    const action = target.getAttribute("data-is-action");
    const session = activeSession;
    const state = session.state;
    if (action === "cancel") {
      cancelCurrent();
      return;
    }
    if (action === "count") {
      const next = selectCount(state, Number(target.dataset.count));
      if (next !== state) {
        session.state = next;
        const vm = getViewModel(next);
        renderSheet({ focus: `.is-count-tile[data-count="${vm.count.value}"]`, announce: `${vm.count.value} player${vm.count.value === 1 ? "" : "s"} selected.` });
      }
      return;
    }
    if (action === "count-continue") {
      const next = countContinue(state);
      if (next !== state) {
        session.state = next;
        renderSheet();
      }
      return;
    }
    if (action === "back") {
      const next = methodsBack(state);
      if (next !== state) {
        session.state = next;
        renderSheet({ focus: ".is-count-tile.is-selected:not([disabled])" });
      }
      return;
    }
    if (action === "player") {
      const next = selectPlayer(state, Number(target.dataset.player));
      if (next !== state) session.state = next;
      renderSheet({ focus: `#is-player-tab-${session.state.activePlayer}` });
      return;
    }
    if (action === "method") {
      const next = chooseMethod(state, target.dataset.method);
      if (next !== state) {
        session.state = next;
        renderSheet({ announce: `Player ${state.activePlayer + 1}: ${METHOD_LABELS[target.dataset.method] || target.dataset.method} selected.` });
      }
      return;
    }
    if (action === "layout") {
      const next = chooseKeyboardLayout(state, target.dataset.layout);
      if (next !== state) {
        session.state = next;
        renderSheet({ focus: `[data-is-action="layout"][data-layout="${normalizeLayoutName(target.dataset.layout)}"]` });
      }
      return;
    }
    if (action === "methods-continue") {
      if (target.disabled) return;
      submitCurrent();
      return;
    }
    if (action === "edit") {
      const next = editSetup(state);
      if (next !== state) {
        session.state = next;
        renderSheet({ focus: `#is-player-tab-${next.activePlayer}` });
      }
      return;
    }
    if (action === "start") {
      if (target.disabled) return;
      startCurrent();
    }
  }

  function submitCurrent() {
    if (!activeSession) return;
    const session = activeSession;
    const state = session.state;
    const next = methodsContinue(state);
    if (next === state) {
      const vm = getViewModel(state);
      announce(vm.methods.statusText || "Finish every player's input method first.");
      return;
    }
    session.state = next;
    if (next.mode === "settings") {
      if (next.step !== "done" || next.saveOk === false) {
        const vm = getViewModel(next);
        renderSheet({ announce: next.saveError || vm.methods.statusText || "Could not save setup." });
        return;
      }
      finishSheet("save", { setup: next.setup, savedOk: next.saveOk });
      return;
    }
    renderSheet({
      announce: next.saveOk === false
        ? `Could not save setup; using it for this launch only. Ready to start ${getViewModel(next).gameTitle}.`
        : `Setup saved. Ready to start ${getViewModel(next).gameTitle}.`,
    });
  }

  function cancelCurrent() {
    if (!activeSession) return;
    finishSheet("cancel", {});
  }

  function startCurrent() {
    if (!activeSession) return;
    const state = activeSession.state;
    const config = buildConfigForState(state);
    if (!config || !config.ok) {
      const reason = config && config.errors && config.errors[0] ? config.errors[0].message : "Setup is not ready to start.";
      announce(reason);
      return;
    }
    finishSheet("start", { config });
  }

  function cleanupDomListeners() {
    if (typeof document !== "undefined" && document.removeEventListener) {
      document.removeEventListener("keydown", onDocKeyDown, true);
    }
    if (typeof window !== "undefined" && window.removeEventListener) {
      window.removeEventListener("gamepadconnected", onGamepadDeviceChange);
      window.removeEventListener("gamepaddisconnected", onGamepadDeviceChange);
    }
  }

  function teardownSheet() {
    const session = activeSession;
    if (!session) return null;
    activeSession = null;
    cleanupDomListeners();
    stopPadPolling();
    const overlay = dom && dom.overlay;
    if (dom) {
      dom.overlay.classList.remove("is-open");
      dom.overlay.hidden = true;
      dom.head.innerHTML = "";
      dom.body.innerHTML = "";
      dom.foot.innerHTML = "";
      if (dom.live) dom.live.textContent = "";
    }
    if (overlay && dom) {
      delete dom.sheet.dataset.step;
      delete dom.sheet.dataset.mode;
    }
    restoreInert(session.inertRecords);
    return session;
  }

  function finishSheet(action, payload) {
    const session = teardownSheet();
    if (!session) return;
    const options = session.options || {};
    const data = payload || {};
    try {
      if (action === "cancel" && typeof options.onCancel === "function") options.onCancel();
      else if (action === "save" && typeof options.onSaved === "function") options.onSaved(data.setup, !!data.savedOk);
      else if (action === "start" && typeof options.onStart === "function") options.onStart(data.config);
      if (typeof options.onClosed === "function") {
        options.onClosed({ reason: action, setup: data.setup || null, savedOk: data.savedOk, config: data.config || null });
      }
    } catch (error) {
      if (typeof console !== "undefined" && console.error) console.error(error);
    }
    if (action !== "start") restoreFocusTarget(session.lastFocused);
  }

  function closeSheet(options) {
    const opts = options && typeof options === "object" ? options : {};
    const session = activeSession;
    if (!session) return false;
    const last = session.lastFocused;
    teardownSheet();
    if (opts.restoreFocus !== false) restoreFocusTarget(last);
    return true;
  }

  function readConnectedPads() {
    try {
      const nav = typeof navigator !== "undefined" ? navigator : null;
      const pads = nav && typeof nav.getGamepads === "function" ? nav.getGamepads() : [];
      const dev = getDeviceApi();
      if (dev && typeof dev.getConnectedPads === "function") return dev.getConnectedPads(pads);
      let out = [];
      for (let i = 0; i < (pads ? pads.length : 0); i += 1) {
        const pad = pads[i];
        if (pad && pad.connected !== false) out.push(pad);
      }
      return out;
    } catch (_) {
      return [];
    }
  }

  function padsSignature(pads) {
    return (pads || []).map((pad) => `${pad.index}:${pad.id || "pad"}:${pad.mapping || ""}`).join("|");
  }

  function onGamepadDeviceChange() {
    if (!activeSession) return;
    const pads = readConnectedPads();
    const nextContext = Object.assign({}, activeSession.state.context, { gamePads: pads });
    const prevSig = padsSignature(activeSession.state.context.gamePads || []);
    const nextSig = padsSignature(pads);
    if (prevSig === nextSig) return;
    const focus = captureFocusDescriptor();
    activeSession.state = updateContext(activeSession.state, { gamePads: pads });
    const device = getDeviceApi();
    if (device && typeof device.detectBrowser === "function") {
      try {
        const info = device.detectBrowser();
        activeSession.state = updateContext(activeSession.state, { deviceInfo: Object.assign({}, activeSession.state.context.deviceInfo || {}, info) });
      } catch (_) { /* ignore */ }
    }
    renderSheet({ focus: focus || undefined });
  }

  function getActivePad() {
    try {
      const nav = typeof navigator !== "undefined" ? navigator : null;
      if (!nav || typeof nav.getGamepads !== "function") return null;
      const pads = nav.getGamepads();
      const dev = getDeviceApi();
      if (dev && typeof dev.selectPad === "function") return dev.selectPad(pads);
      for (let i = 0; i < (pads ? pads.length : 0); i += 1) {
        const pad = pads[i];
        if (pad && pad.connected !== false) return pad;
      }
    } catch (_) { /* ignore */ }
    return null;
  }

  function pollPadOnce() {
    if (!activeSession) return;
    const pad = getActivePad();
    if (!pad) {
      padPrev = null;
      padId = null;
      return;
    }
    const id = `${pad.index === undefined ? "" : pad.index}:${pad.id || "pad"}`;
    const buttons = pad.buttons || [];
    const axes = pad.axes || [];
    const down = (index) => {
      const btn = buttons[index];
      if (btn === undefined || btn === null) return false;
      if (typeof btn === "number") return btn > 0.5;
      return !!(btn.pressed || Number(btn.value) > 0.5);
    };
    const axisX = Number(axes[0] || 0);
    const axisY = Number(axes[1] || 0);
    const current = {
      a: down(0),
      b: down(1),
      l1: down(4),
      r1: down(5),
      start: down(9),
      up: down(12) || axisY < -0.55,
      down: down(13) || axisY > 0.55,
      left: down(14) || axisX < -0.55,
      right: down(15) || axisX > 0.55,
    };
    if (padId !== id || !padPrev) {
      padId = id;
      padPrev = current;
      return;
    }
    const pressed = (key) => !!current[key] && !padPrev[key];
    const edges = {
      a: pressed("a"),
      b: pressed("b"),
      l1: pressed("l1"),
      r1: pressed("r1"),
      start: pressed("start"),
      up: pressed("up"),
      down: pressed("down"),
      left: pressed("left"),
      right: pressed("right"),
    };
    padPrev = current;
    if (edges.b) {
      cancelCurrent();
      return;
    }
    if (edges.start) {
      activatePrimaryAction();
      return;
    }
    if (edges.l1 || edges.r1) {
      if (focusInFooter()) focusBodyFromFooter();
      else focusFooterAction();
      return;
    }
    if (edges.a) {
      activateFocused();
      return;
    }
    let direction = null;
    if (edges.up) direction = "up";
    else if (edges.down) direction = "down";
    else if (edges.left) direction = "left";
    else if (edges.right) direction = "right";
    if (direction) {
      if (!handleArrow(direction, true)) {
        /* direction not handled in this state */
      }
    }
  }

  function activatePrimaryAction() {
    if (!dom || !activeSession) return;
    const state = activeSession.state;
    const selector = state.step === "count"
      ? '[data-is-action="count-continue"]'
      : (state.step === "methods" ? '[data-is-action="methods-continue"]' : '[data-is-action="start"]');
    const btn = dom.foot.querySelector(selector);
    if (btn && !btn.disabled && btn.getAttribute("aria-disabled") !== "true") {
      btn.click();
      return;
    }
    if (state.step === "methods") announce("Finish every player's input method first.");
  }

  function activateFocused() {
    if (!dom || !activeSession) return;
    const active = document.activeElement;
    if (active && dom.sheet.contains(active) && typeof active.click === "function"
      && !active.disabled && active.getAttribute("aria-disabled") !== "true") {
      const tab = active.closest ? active.closest('[data-is-action="player"]') : null;
      if (tab) {
        const state = activeSession.state;
        const index = Number(tab.dataset.player);
        if (Number.isFinite(index) && state.activePlayer !== index) {
          activeSession.state = selectPlayer(state, index);
          renderSheet();
        } else {
          focusGroupTarget("methods", state);
        }
        return;
      }
      const methodBtn = active.closest ? active.closest('[data-is-action="method"]') : null;
      if (methodBtn) {
        const state = activeSession.state;
        const selected = methodBtn.getAttribute("aria-checked") === "true";
        if (selected && methodBtn.dataset.method === "keyboard") {
          const vm = getViewModel(state);
          if (vm.methods.layout.show && focusGroupTarget("layout", state)) return;
        }
        active.click();
        return;
      }
      active.click();
      return;
    }
    const primary = dom.sheet.querySelector('[data-is-action="start"]:not([disabled]), [data-is-action="methods-continue"]:not([disabled]), [data-is-action="count-continue"]:not([disabled])');
    if (primary) primary.click();
  }

  function startPadPolling() {
    if (typeof requestAnimationFrame !== "function") return;
    if (padRaf !== null) return;
    padPrev = null;
    padId = null;
    const loop = () => {
      padRaf = requestAnimationFrame(loop);
      if (!activeSession) return;
      try { pollPadOnce(); } catch (_) { /* ignore malformed pads */ }
    };
    padRaf = requestAnimationFrame(loop);
  }

  function stopPadPolling() {
    if (padRaf !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(padRaf);
    }
    padRaf = null;
    padPrev = null;
    padId = null;
  }

  function open(options) {
    const o = options && typeof options === "object" ? options : {};
    const d = ensureDom();
    if (!d) {
      if (typeof console !== "undefined" && console.error) console.error("Input setup overlay markup is missing");
      return false;
    }
    if (activeSession) closeSheet({ restoreFocus: false });
    const lastFocused = o.returnFocus && typeof o.returnFocus.focus === "function" ? o.returnFocus : document.activeElement;
    const inertRecords = captureInert();
    let state;
    try {
      state = createSession({
        mode: o.mode,
        storage: hasOwn(o, "storage") ? o.storage : null,
        context: o.context,
        stored: o.stored,
      });
    } catch (error) {
      restoreInert(inertRecords);
      if (typeof console !== "undefined" && console.error) console.error(error);
      return false;
    }
    activeSession = {
      state,
      options: o,
      lastFocused,
      inertRecords,
      prev: null,
      lastBodyFocus: null,
    };
    dom.overlay.hidden = false;
    dom.overlay.classList.remove("is-open");
    // Force a style flush so the enter transform/opacity animation restarts.
    try { void dom.overlay.offsetWidth; } catch (_) { /* ignore */ }
    dom.overlay.classList.add("is-open");
    if (typeof document !== "undefined" && document.addEventListener) {
      document.addEventListener("keydown", onDocKeyDown, true);
    }
    if (typeof window !== "undefined" && window.addEventListener) {
      window.addEventListener("gamepadconnected", onGamepadDeviceChange);
      window.addEventListener("gamepaddisconnected", onGamepadDeviceChange);
    }
    if (typeof navigator !== "undefined") {
      const pads = readConnectedPads();
      if (pads.length || Array.isArray(state.context.gamePads)) {
        activeSession.state = updateContext(state, { gamePads: pads });
      }
    }
    renderSheet();
    startPadPolling();
    return true;
  }

  function isOpen() {
    return !!activeSession;
  }

  function getState() {
    return activeSession ? activeSession.state : null;
  }

  const api = {
    open,
    close: closeSheet,
    isOpen,
    getState,
    createSession,
    selectCount,
    countContinue,
    methodsBack,
    selectPlayer,
    chooseMethod,
    chooseKeyboardLayout,
    methodsContinue,
    editSetup,
    buildConfigForState,
    updateContext,
    resolvePadDirection,
    getViewModel,
    renderSheetHtml,
    describeSavedSetup,
    getCoreContext,
    METHODS_ORDER,
    METHOD_LABELS,
    LAYOUT_LABELS,
  };

  if (typeof window !== "undefined") window.WWWMAMEInputSetupUI = api;
  if (typeof globalThis !== "undefined") globalThis.WWWMAMEInputSetupUI = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
