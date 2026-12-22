(() => {
  "use strict";

  // Pre-game player setup data/logic for wwwmame.
  // Pure module: no DOM access. Storage, device detection, gamepad lists and
  // control layout APIs are injected through arguments/context so this runs in
  // both the browser and Node tests.

  const STORAGE_KEY = "wwwmame.inputSetup.v1";
  const LEGACY_PRESET_KEY = "wwwmame.controlPreset";
  const LEGACY_TRACKBALL_KEY = "wwwmame.mouseTrackball.v1";
  const TRACKBALL_DEVICE_ID = "773";
  const MOUSE_TRACKBALL_OPTION_PREFIX = "controller-port-device-p";
  const MIN_PLAYERS = 1;
  const MAX_PLAYERS = 4;

  const METHODS = Object.freeze(["gamepad", "keyboard", "trackball", "touch"]);
  const METHOD_META = Object.freeze({
    gamepad: Object.freeze({ id: "gamepad", label: "Gamepad / controller", shortLabel: "Gamepad" }),
    keyboard: Object.freeze({ id: "keyboard", label: "Keyboard", shortLabel: "Keyboard" }),
    trackball: Object.freeze({ id: "trackball", label: "Mouse / trackball", shortLabel: "Trackball" }),
    touch: Object.freeze({ id: "touch", label: "Touchscreen", shortLabel: "Touch" }),
  });

  const KEYBOARD_LAYOUTS = Object.freeze(["keyboard-default", "keyboard-wasd", "keyboard-arrows"]);
  const ALL_LAYOUT_IDS = Object.freeze([
    "keyboard-default",
    "keyboard-wasd",
    "keyboard-arrows",
    "keyboard-companion-wasd",
    "keyboard-companion-arrows",
    "keyboard-companion-ijkl",
  ]);
  const KEYBOARD_LAYOUT_LABELS = Object.freeze({
    "keyboard-default": "Arrows + JKL",
    "keyboard-wasd": "WASD + JKL",
    "keyboard-arrows": "Arrows + ZXC",
    "keyboard-companion-wasd": "WASD + QERVBN",
    "keyboard-companion-arrows": "Arrows + QERVBN",
    "keyboard-companion-ijkl": "IJKL + QERUOP",
  });
  const COMPANION_LAYOUTS = Object.freeze({
    "keyboard-default": "keyboard-companion-wasd",
    "keyboard-wasd": "keyboard-companion-arrows",
    "keyboard-arrows": "keyboard-companion-ijkl",
    "keyboard-companion-wasd": "keyboard-default",
    "keyboard-companion-arrows": "keyboard-wasd",
    "keyboard-companion-ijkl": "keyboard-arrows",
  });
  const FALLBACK_LAYOUT_KEYS = Object.freeze({
    "keyboard-default": ["up arrow", "down arrow", "left arrow", "right arrow", "j", "k", "l", "u", "i", "o", "h", "f", "g", "t"],
    "keyboard-wasd": ["w", "a", "s", "d", "j", "k", "l", "u", "i", "o", "h", "f", "g", "t"],
    "keyboard-arrows": ["up arrow", "down arrow", "left arrow", "right arrow", "z", "x", "c", "a", "s", "d", "h", "f", "g", "t"],
    "keyboard-companion-wasd": ["w", "a", "s", "d", "q", "e", "r", "v", "b", "n"],
    "keyboard-companion-arrows": ["up arrow", "down arrow", "left arrow", "right arrow", "q", "e", "r", "v", "b", "n"],
    "keyboard-companion-ijkl": ["i", "j", "k", "l", "q", "e", "r", "u", "o", "p"],
  });

  const POINTER_CONTROLS = Object.freeze(["trackball", "dial", "paddle", "pedal", "mouse"]);
  const LEGACY_CONTROL_PRESETS = Object.freeze(["gamepad", "keyboard-default", "keyboard-wasd", "keyboard-arrows"]);
  const TRACKBALL_PREFS = Object.freeze(["auto", "on", "off"]);
  const WORD_NUMBERS = Object.freeze({
    one: 1, single: 1, solo: 1,
    two: 2, pair: 2, double: 2,
    three: 3, triple: 3,
    four: 4, quad: 4,
    multi: 4, multiple: 4,
  });

  function getControlsApi() {
    try {
      if (typeof window !== "undefined" && window.WWWMAMEControls) return window.WWWMAMEControls;
    } catch (_) { /* ignore */ }
    try {
      if (typeof globalThis !== "undefined" && globalThis.WWWMAMEControls) return globalThis.WWWMAMEControls;
    } catch (_) { /* ignore */ }
    if (typeof require === "function") {
      try { return require("./controls.cjs"); } catch (_) { /* ignore */ }
    }
    return null;
  }

  function clampInt(value, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return min;
    return Math.max(min, Math.min(max, Math.floor(n)));
  }

  function normalizeMethodName(value) {
    if (value === null || value === undefined) return null;
    const s = String(value).trim().toLowerCase();
    if (!s) return null;
    if (s === "gamepad" || s === "controller" || s === "pad" || s === "joypad") return "gamepad";
    if (s === "keyboard" || s === "keys" || s === "kb") return "keyboard";
    if (s === "trackball" || s === "mouse" || s === "mouse trackball" || s === "mouse-trackball" || s === "mouse/trackball") return "trackball";
    if (s === "touch" || s === "touchscreen" || s === "touch screen") return "touch";
    return null;
  }

  function normalizeKeyboardLayoutName(value) {
    const s = String(value === null || value === undefined ? "" : value).trim().toLowerCase();
    if (!s || s === "gamepad") return "keyboard-default";
    if (KEYBOARD_LAYOUTS.includes(s)) return s;
    if (s === "default" || s === "arrows" || s === "arrows+jkl" || s === "arrows-jkl" || s === "keyboard") return "keyboard-default";
    if (s === "wasd" || s === "wasd+jkl" || s === "wasd-jkl") return "keyboard-wasd";
    if (s === "zxc" || s === "arrows+zxc" || s === "arrows-zxc" || s === "keyboard-arrows-zxc") return "keyboard-arrows";
    const api = getControlsApi();
    if (api && typeof api.normalizeKeyboardLayout === "function") {
      try {
        const normalized = api.normalizeKeyboardLayout(s);
        if (KEYBOARD_LAYOUTS.includes(normalized)) return normalized;
      } catch (_) { /* ignore */ }
    }
    return "keyboard-default";
  }

  function normalizeStoredLayout(value) {
    if (value === null || value === undefined || String(value).trim() === "") return null;
    const s = String(value).trim().toLowerCase();
    if (ALL_LAYOUT_IDS.includes(s)) return s;
    if (KEYBOARD_LAYOUTS.includes(s)) return s;
    const api = getControlsApi();
    if (api && typeof api.normalizeKeyboardLayout === "function") {
      try {
        const normalized = api.normalizeKeyboardLayout(s);
        if (ALL_LAYOUT_IDS.includes(normalized)) return normalized;
      } catch (_) { /* ignore */ }
    }
    return null;
  }

  function normalizeLayoutId(value) {
    const s = String(value === null || value === undefined ? "" : value).trim().toLowerCase();
    if (ALL_LAYOUT_IDS.includes(s)) return s;
    return normalizeKeyboardLayoutName(s);
  }

  function companionLayoutFor(value) {
    const id = normalizeLayoutId(value);
    const api = getControlsApi();
    if (api && typeof api.getCompanionKeyboardLayout === "function") {
      try {
        const companion = api.getCompanionKeyboardLayout(id);
        if (ALL_LAYOUT_IDS.includes(companion)) return companion;
      } catch (_) { /* ignore */ }
    }
    return COMPANION_LAYOUTS[id] || "keyboard-companion-wasd";
  }

  function layoutKeysFor(value) {
    const id = normalizeLayoutId(value);
    const api = getControlsApi();
    if (api && typeof api.getKeyboardLayoutKeys === "function") {
      try {
        const keys = api.getKeyboardLayoutKeys(id);
        if (Array.isArray(keys) && keys.length) return keys.map((k) => String(k).toLowerCase());
      } catch (_) { /* ignore */ }
    }
    return (FALLBACK_LAYOUT_KEYS[id] || FALLBACK_LAYOUT_KEYS["keyboard-default"]).slice();
  }

  function layoutLabel(value) {
    const id = normalizeLayoutId(value);
    const api = getControlsApi();
    if (api && typeof api.getKeyboardLayoutMeta === "function") {
      try {
        const meta = api.getKeyboardLayoutMeta(id);
        if (meta && meta.label) return meta.label;
      } catch (_) { /* ignore */ }
    }
    return KEYBOARD_LAYOUT_LABELS[id] || KEYBOARD_LAYOUT_LABELS["keyboard-default"];
  }

  function createSetup() {
    return {
      version: 1,
      playerCount: 1,
      players: [
        { method: "gamepad" },
        { method: "gamepad" },
        { method: "gamepad" },
        { method: "gamepad" },
      ],
      keyboardLayout: "keyboard-default",
    };
  }

  function normalizeSetup(raw) {
    let input = raw;
    if (Array.isArray(raw)) {
      input = { playerCount: raw.length, players: raw };
    } else if (!raw || typeof raw !== "object") {
      input = {};
    }

    const source = Array.isArray(input.players)
      ? input.players
      : (Array.isArray(input.methods) ? input.methods : null);

    let countRaw = input.playerCount;
    if (countRaw === undefined) countRaw = input.count;
    if (countRaw === undefined) countRaw = input.playersCount;
    if (countRaw === undefined && Array.isArray(raw)) countRaw = raw.length;
    if (countRaw === undefined && source && source.length > 0) countRaw = source.length;
    const playerCount = countRaw === undefined ? 1 : clampInt(countRaw, MIN_PLAYERS, MAX_PLAYERS);

    const players = [];
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const rawPlayer = source ? source[i] : undefined;
      let methodRaw;
      let layoutRaw;
      let explicitMethod = false;
      if (rawPlayer && typeof rawPlayer === "object") {
        if (Object.prototype.hasOwnProperty.call(rawPlayer, "method")) {
          methodRaw = rawPlayer.method;
          explicitMethod = true;
        } else if (Object.prototype.hasOwnProperty.call(rawPlayer, "input")) {
          methodRaw = rawPlayer.input;
          explicitMethod = true;
        } else if (Object.prototype.hasOwnProperty.call(rawPlayer, "type")) {
          methodRaw = rawPlayer.type;
          explicitMethod = true;
        } else if (Object.prototype.hasOwnProperty.call(rawPlayer, "kind")) {
          methodRaw = rawPlayer.kind;
          explicitMethod = true;
        }
        if (rawPlayer.invalidMethod !== undefined && (methodRaw === null || methodRaw === undefined || methodRaw === "")) {
          explicitMethod = true;
        }
        layoutRaw = rawPlayer.layout;
        if (layoutRaw === undefined) layoutRaw = rawPlayer.keyboardLayout;
      } else {
        methodRaw = rawPlayer;
        explicitMethod = rawPlayer !== undefined && rawPlayer !== null && rawPlayer !== "";
      }

      const player = { method: "gamepad" };
      if (!explicitMethod || methodRaw === undefined || methodRaw === null || String(methodRaw).trim() === "") {
        if (explicitMethod && (methodRaw === null || (rawPlayer && typeof rawPlayer === "object" && rawPlayer.invalidMethod !== undefined))) {
          player.method = null;
          player.invalidMethod = rawPlayer && typeof rawPlayer === "object" && rawPlayer.invalidMethod !== undefined
            ? String(rawPlayer.invalidMethod)
            : "null";
        } else {
          player.method = "gamepad";
        }
      } else {
        const normalized = normalizeMethodName(methodRaw);
        if (normalized) {
          player.method = normalized;
        } else {
          player.method = null;
          player.invalidMethod = String(methodRaw);
        }
      }
      const layout = normalizeStoredLayout(layoutRaw);
      if (layout && (player.method === "keyboard" || player.method === "trackball" || player.method === "touch")) {
        player.layout = layout;
      }
      players.push(player);
    }

    let layoutSource = input.keyboardLayout;
    if (layoutSource === undefined) layoutSource = input.keyboardPreset;
    if (layoutSource === undefined) layoutSource = input.layout;
    if (layoutSource === undefined) layoutSource = input.preset;
    if (layoutSource === undefined && players[0] && players[0].layout) layoutSource = players[0].layout;

    return {
      version: 1,
      playerCount,
      players,
      keyboardLayout: normalizeKeyboardLayoutName(layoutSource),
    };
  }

  function safeGetItem(storage, key) {
    if (!storage || typeof storage.getItem !== "function") {
      return { ok: false, value: null, unavailable: true };
    }
    try {
      return { ok: true, value: storage.getItem(key) };
    } catch (error) {
      return { ok: false, value: null, error };
    }
  }

  /**
   * Read legacy preferences used only to seed a first-time setup. Legacy values
   * are hints, never authoritative: validation still applies to the context.
   */
  function readLegacyPreferences(storage) {
    const presetResult = safeGetItem(storage, LEGACY_PRESET_KEY);
    const trackballResult = safeGetItem(storage, LEGACY_TRACKBALL_KEY);
    const rawPreset = presetResult.ok && presetResult.value != null ? String(presetResult.value).trim().toLowerCase() : "";
    const rawTrackball = trackballResult.ok && trackballResult.value != null ? String(trackballResult.value).trim().toLowerCase() : "";
    const controlPreset = LEGACY_CONTROL_PRESETS.includes(rawPreset) ? rawPreset : null;
    const trackballPreference = TRACKBALL_PREFS.includes(rawTrackball) ? rawTrackball : "auto";
    const hasControlPreset = !!controlPreset;
    const hasTrackballPreference = trackballResult.ok && TRACKBALL_PREFS.includes(rawTrackball);
    return {
      available: hasControlPreset || hasTrackballPreference,
      hasControlPreset,
      hasTrackballPreference,
      controlPreset,
      keyboardLayout: controlPreset && controlPreset.indexOf("keyboard-") === 0
        ? normalizeKeyboardLayoutName(controlPreset)
        : "keyboard-default",
      trackballPreference,
      rawControlPreset: rawPreset || null,
      rawTrackballPreference: rawTrackball || null,
    };
  }

  function setupFromLegacy(preferences) {
    const prefs = preferences && typeof preferences === "object" ? preferences : {};
    const setup = createSetup();
    const layout = normalizeKeyboardLayoutName(prefs.keyboardLayout || prefs.controlPreset);
    setup.keyboardLayout = layout;
    if (prefs.controlPreset && prefs.controlPreset.indexOf("keyboard-") === 0) {
      setup.players[0] = { method: "keyboard", layout };
    } else if (prefs.controlPreset === "gamepad") {
      setup.players[0] = { method: "gamepad" };
    }
    return setup;
  }

  function makeReadResult(setup, meta) {
    const m = meta && typeof meta === "object" ? meta : {};
    const result = Object.assign({}, setup, {
      setup,
      status: m.status || "missing",
      source: m.source || "default",
      missing: !!m.missing,
      corrupt: !!m.corrupt,
      blocked: !!m.blocked,
      legacy: !!m.legacy,
      seeded: !!m.seeded,
      legacyPreferences: m.legacyPreferences || null,
    });
    if (m.error !== undefined) result.error = m.error;
    return result;
  }

  /**
   * Read the persisted setup. Never throws; returns normalized defaults plus a
   * clear status: "stored" | "missing" | "legacy" | "corrupt" | "blocked".
   */
  function readStoredSetup(storage) {
    const legacyPreferences = readLegacyPreferences(storage);
    if (!storage || typeof storage.getItem !== "function") {
      return makeReadResult(createSetup(), {
        status: "blocked",
        source: "default",
        missing: true,
        blocked: true,
        legacyPreferences,
      });
    }

    let raw;
    try {
      raw = storage.getItem(STORAGE_KEY);
    } catch (error) {
      return makeReadResult(createSetup(), {
        status: "blocked",
        source: "default",
        missing: true,
        blocked: true,
        error: error && error.message ? error.message : "storage blocked",
        legacyPreferences,
      });
    }

    if (raw === null || raw === undefined || String(raw).trim() === "") {
      if (legacyPreferences.available) {
        const seeded = legacyPreferences.hasControlPreset ? setupFromLegacy(legacyPreferences) : createSetup();
        return makeReadResult(seeded, {
          status: "legacy",
          source: "legacy",
          missing: true,
          legacy: true,
          seeded: legacyPreferences.hasControlPreset,
          legacyPreferences,
        });
      }
      return makeReadResult(createSetup(), {
        status: "missing",
        source: "default",
        missing: true,
        legacyPreferences,
      });
    }

    let parsed;
    try {
      parsed = JSON.parse(String(raw));
    } catch (error) {
      return makeReadResult(createSetup(), {
        status: "corrupt",
        source: "default",
        corrupt: true,
        error: "Invalid JSON",
        legacyPreferences,
      });
    }

    if (!parsed || typeof parsed !== "object") {
      return makeReadResult(createSetup(), {
        status: "corrupt",
        source: "default",
        corrupt: true,
        error: "Invalid setup payload",
        legacyPreferences,
      });
    }

    const setup = normalizeSetup(parsed);
    return makeReadResult(setup, {
      status: "stored",
      source: "storage",
      missing: false,
      legacyPreferences,
    });
  }

  function writeStoredSetup(storage, setup) {
    const normalized = normalizeSetup(setup);
    if (!storage || typeof storage.setItem !== "function") return false;
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      return true;
    } catch (_) {
      return false;
    }
  }

  function parseMaxPlayers(value) {
    if (value === null || value === undefined) return null;
    if (typeof value === "number") {
      if (!Number.isFinite(value) || value < 1) return null;
      return clampInt(value, MIN_PLAYERS, MAX_PLAYERS);
    }
    const raw = String(value).trim().toLowerCase();
    if (!raw) return null;
    if (Object.prototype.hasOwnProperty.call(WORD_NUMBERS, raw)) {
      return clampInt(WORD_NUMBERS[raw], MIN_PLAYERS, MAX_PLAYERS);
    }
    const nums = raw.match(/\d+/g);
    if (nums && nums.length) {
      const max = Math.max.apply(null, nums.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n >= 1));
      if (Number.isFinite(max) && max >= 1) return clampInt(max, MIN_PLAYERS, MAX_PLAYERS);
    }
    for (const word of Object.keys(WORD_NUMBERS)) {
      if (new RegExp("\\b" + word + "\\b").test(raw)) {
        return clampInt(WORD_NUMBERS[word], MIN_PLAYERS, MAX_PLAYERS);
      }
    }
    return null;
  }

  function getGameMaxPlayers(game, entry) {
    let value;
    if (game && typeof game === "object" && game.players !== undefined && game.players !== null && String(game.players).trim() !== "") {
      value = game.players;
    } else if (entry && typeof entry === "object" && entry.players !== undefined && entry.players !== null && String(entry.players).trim() !== "") {
      value = entry.players;
    }
    const parsed = parseMaxPlayers(value);
    return parsed || MAX_PLAYERS;
  }

  function isUsablePad(pad) {
    if (!pad || typeof pad !== "object") return false;
    if (pad.connected === false) return false;
    const id = String(pad.id || "");
    return !/virtual[^a-z0-9]*(?:tv[^a-z0-9]*)?remote|smart[^a-z0-9]*remote|webos[^a-z0-9]*remote/i.test(id);
  }

  function countPads(pads) {
    if (!pads || (typeof pads !== "object" && typeof pads !== "function")) return 0;
    let count = 0;
    try {
      const length = Number(pads.length);
      if (Number.isFinite(length) && length > 0) {
        for (let i = 0; i < length; i++) {
          let pad = null;
          try { pad = pads[i]; } catch (_) { pad = null; }
          if (isUsablePad(pad)) count += 1;
        }
        return count;
      }
      if (typeof pads[Symbol.iterator] === "function") {
        for (const pad of pads) if (isUsablePad(pad)) count += 1;
      }
    } catch (_) { /* ignore malformed collections */ }
    return count;
  }

  function normalizeContext(context) {
    const c = context && typeof context === "object" ? context : {};
    const game = c.game && typeof c.game === "object" ? c.game : null;
    const entry = c.entry && typeof c.entry === "object" ? c.entry : null;
    const dev = c.deviceInfo && typeof c.deviceInfo === "object" ? c.deviceInfo : {};
    const maxPlayers = getGameMaxPlayers(game, entry);
    let primaryControl = c.primaryControl;
    if (primaryControl === undefined && entry && entry.primaryControl !== undefined) primaryControl = entry.primaryControl;
    if (primaryControl === undefined && game && game.primaryControl !== undefined) primaryControl = game.primaryControl;
    primaryControl = String(primaryControl || "unknown").trim().toLowerCase();

    let hasFinePointer;
    if (dev.hasFinePointer !== undefined) hasFinePointer = !!dev.hasFinePointer;
    else if (c.hasFinePointer !== undefined) hasFinePointer = !!c.hasFinePointer;
    else hasFinePointer = !dev.isTV;

    const hasTouch = !!(
      dev.hasTouch
      || dev.isTouchPrimary
      || Number(dev.maxTouchPoints || 0) > 0
      || c.hasTouch
      || c.isTouchPrimary
    );

    let connectedPads;
    if (c.gamePads !== undefined) connectedPads = countPads(c.gamePads);
    else if (dev.gamePads !== undefined) connectedPads = countPads(dev.gamePads);
    else if (dev.pad) connectedPads = 1;
    else connectedPads = 0;

    let mappingClass = c.mappingClass;
    if (!mappingClass && entry && entry.mappingClass) mappingClass = entry.mappingClass;
    if (!mappingClass && game && game.mappingClass) mappingClass = game.mappingClass;
    mappingClass = String(mappingClass || "fbneo-generic");

    const keyboardLayout = normalizeKeyboardLayoutName(
      c.keyboardLayout
      || (c.setup && c.setup.keyboardLayout)
      || "keyboard-default"
    );

    return {
      raw: c,
      game,
      entry,
      deviceInfo: dev,
      maxPlayers,
      primaryControl,
      hasFinePointer,
      hasTouch,
      connectedPads,
      mappingClass,
      keyboardLayout,
      touchPreset: c.touchPreset || null,
      setup: c.setup || null,
    };
  }

  function normalizeSetupArg(context, setupArg) {
    if (setupArg !== undefined && setupArg !== null) return normalizeSetup(setupArg);
    const c = context && typeof context === "object" ? context : {};
    if (c.setup !== undefined && c.setup !== null) return normalizeSetup(c.setup);
    return null;
  }

  function getOptions(context, setupArg) {
    const ctx = normalizeContext(context);
    const setup = normalizeSetupArg(context, setupArg);
    const activeCount = setup ? setup.playerCount : 0;
    const activeMethods = setup ? setup.players.slice(0, activeCount).map((p) => p.method) : [];

    const players = [];
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const playerNo = i + 1;
      let otherKeyboard = 0;
      let otherTrackball = 0;
      let gamepadBefore = 0;
      if (setup) {
        for (let j = 0; j < activeCount; j++) {
          if (j === i) continue;
          if (activeMethods[j] === "keyboard") otherKeyboard += 1;
          else if (activeMethods[j] === "trackball") otherTrackball += 1;
          else if (activeMethods[j] === "gamepad" && j < i) gamepadBefore += 1;
        }
      }
      const methods = [];
      for (const id of METHODS) {
        const meta = METHOD_META[id];
        const reasons = [];
        let warning = "";
        if (id === "gamepad") {
          if (gamepadBefore >= ctx.connectedPads) {
            warning = `No connected controller for Player ${playerNo}; connect a gamepad or choose another method.`;
          }
        } else if (id === "keyboard") {
          if (otherKeyboard >= 2) reasons.push("At most two keyboard players can share one keyboard.");
        } else if (id === "trackball") {
          if (!POINTER_CONTROLS.includes(ctx.primaryControl)) {
            reasons.push("Mouse / trackball is only available for pointer-control games (trackball, dial, paddle, pedal, or mouse).");
          }
          if (!ctx.hasFinePointer) {
            reasons.push("Mouse / trackball requires a mouse or trackpad (fine pointer).");
          }
          if (otherTrackball >= 1) {
            reasons.push("Only one trackball player is supported.");
          }
        } else if (id === "touch") {
          if (playerNo !== 1) reasons.push("Touchscreen controls are only available for Player 1.");
          if (!ctx.hasTouch) reasons.push("Touchscreen controls require a touch-capable device.");
        }
        const available = reasons.length === 0;
        methods.push({
          id,
          method: id,
          label: meta.label,
          shortLabel: meta.shortLabel,
          available,
          disabled: !available,
          reason: reasons[0] || "",
          reasons,
          warning,
        });
      }
      const byMethod = {};
      for (const option of methods) byMethod[option.id] = option;
      players.push({
        player: playerNo,
        index: i,
        selectable: playerNo <= ctx.maxPlayers,
        methods,
        byMethod,
      });
    }

    const globalMethods = [];
    for (const id of METHODS) {
      const meta = METHOD_META[id];
      const reasons = [];
      if (id === "trackball") {
        if (!POINTER_CONTROLS.includes(ctx.primaryControl)) {
          reasons.push("Mouse / trackball is only available for pointer-control games (trackball, dial, paddle, pedal, or mouse).");
        }
        if (!ctx.hasFinePointer) {
          reasons.push("Mouse / trackball requires a mouse or trackpad (fine pointer).");
        }
      } else if (id === "touch") {
        if (!ctx.hasTouch) reasons.push("Touchscreen controls require a touch-capable device.");
      }
      const available = reasons.length === 0;
      globalMethods.push({
        id,
        method: id,
        label: meta.label,
        shortLabel: meta.shortLabel,
        available,
        disabled: !available,
        reason: reasons[0] || "",
        reasons,
      });
    }
    const byMethod = {};
    for (const option of globalMethods) byMethod[option.id] = option;

    return {
      maxPlayers: ctx.maxPlayers,
      playerCountLimit: ctx.maxPlayers,
      pointerGame: POINTER_CONTROLS.includes(ctx.primaryControl),
      primaryControl: ctx.primaryControl,
      hasFinePointer: ctx.hasFinePointer,
      hasTouch: ctx.hasTouch,
      connectedPads: ctx.connectedPads,
      keyboardLayout: ctx.keyboardLayout,
      players,
      methods: globalMethods,
      byMethod,
    };
  }

  function validateSetup(setup, context) {
    const ctx = normalizeContext(context);
    const norm = normalizeSetup(setup);
    const errors = [];
    const warnings = [];

    if (norm.playerCount > ctx.maxPlayers) {
      errors.push({
        code: "too-many-players",
        player: null,
        method: null,
        message: `This game supports up to ${ctx.maxPlayers} player${ctx.maxPlayers === 1 ? "" : "s"}.`,
        playerCount: norm.playerCount,
        maxPlayers: ctx.maxPlayers,
      });
    }

    const active = norm.players.slice(0, norm.playerCount);
    const keyboardPlayers = [];
    const trackballPlayers = [];
    let gamepadSeat = 0;

    for (let i = 0; i < active.length; i++) {
      const p = active[i] || {};
      const playerNo = i + 1;
      const method = p.method;

      if (!method) {
        const bad = p.invalidMethod ? `"${p.invalidMethod}"` : "an unknown input method";
        errors.push({
          code: "invalid-method",
          player: playerNo,
          method: null,
          message: `Player ${playerNo} has ${bad} and must choose an input method.`,
          invalidMethod: p.invalidMethod || null,
        });
        continue;
      }

      if (method === "gamepad") {
        const ordinal = gamepadSeat;
        gamepadSeat += 1;
        if (ordinal >= ctx.connectedPads) {
          warnings.push({
            code: "missing-gamepad",
            player: playerNo,
            method,
            message: `No connected controller for Player ${playerNo}; connect a gamepad or choose another method.`,
          });
        }
      } else if (method === "keyboard") {
        keyboardPlayers.push({ player: playerNo, index: i, layout: p.layout || null });
      } else if (method === "trackball") {
        trackballPlayers.push({ player: playerNo, index: i });
        if (!POINTER_CONTROLS.includes(ctx.primaryControl)) {
          errors.push({
            code: "trackball-unsupported-game",
            player: playerNo,
            method,
            message: `Player ${playerNo}: mouse / trackball is only available for pointer-control games (trackball, dial, paddle, pedal, or mouse).`,
          });
        }
        if (!ctx.hasFinePointer) {
          errors.push({
            code: "trackball-no-fine-pointer",
            player: playerNo,
            method,
            message: `Player ${playerNo}: mouse / trackball requires a mouse or trackpad (fine pointer).`,
          });
        }
      } else if (method === "touch") {
        if (playerNo !== 1) {
          errors.push({
            code: "touch-player-one-only",
            player: playerNo,
            method,
            message: "Touchscreen controls are only available for Player 1.",
          });
        }
        if (!ctx.hasTouch) {
          errors.push({
            code: "touch-unsupported-device",
            player: playerNo,
            method,
            message: `Player ${playerNo}: touchscreen controls require a touch-capable device.`,
          });
        }
      } else {
        errors.push({
          code: "invalid-method",
          player: playerNo,
          method: null,
          message: `Player ${playerNo} has an unsupported input method and must choose one.`,
          invalidMethod: String(method),
        });
      }
    }

    if (keyboardPlayers.length > 2) {
      for (const kp of keyboardPlayers.slice(2)) {
        errors.push({
          code: "too-many-keyboards",
          player: kp.player,
          method: "keyboard",
          message: `Player ${kp.player}: at most two keyboard players can share one keyboard.`,
        });
      }
    }

    const baseLayout = normalizeLayoutId(norm.keyboardLayout || ctx.keyboardLayout);
    let firstLayout = null;
    const usedKeys = new Map();
    for (let idx = 0; idx < keyboardPlayers.length; idx++) {
      const kp = keyboardPlayers[idx];
      let layout;
      if (idx === 0) layout = normalizeLayoutId(kp.layout || baseLayout);
      else layout = normalizeLayoutId(kp.layout || companionLayoutFor(firstLayout || baseLayout));
      const keys = layoutKeysFor(layout);
      let conflictReported = false;
      for (const key of keys) {
        if (usedKeys.has(key) && usedKeys.get(key) !== kp.player && !conflictReported) {
          errors.push({
            code: "keyboard-layout-conflict",
            player: kp.player,
            method: "keyboard",
            key,
            layout,
            message: `Player ${kp.player} keyboard layout (${layoutLabel(layout)}) conflicts with Player ${usedKeys.get(key)} on key "${key}".`,
          });
          conflictReported = true;
        }
        if (!usedKeys.has(key)) usedKeys.set(key, kp.player);
      }
      if (idx === 0) firstLayout = layout;
    }

    if (trackballPlayers.length > 1) {
      for (const tp of trackballPlayers.slice(1)) {
        errors.push({
          code: "too-many-trackballs",
          player: tp.player,
          method: "trackball",
          message: `Player ${tp.player}: only one trackball player is supported.`,
        });
      }
    }

    const needsRechoice = errors.some((err) => err.player !== null && err.player !== undefined);
    return {
      valid: errors.length === 0,
      ok: errors.length === 0,
      needsRechoice,
      errors,
      warnings,
      setup: norm,
      maxPlayers: ctx.maxPlayers,
    };
  }

  /**
   * Prepare a saved setup for launch: cap player count to the game's maximum,
   * validate methods, and report invalid players that need re-choosing. Never
   * modifies storage or silently replaces invalid methods.
   */
  function reconcileSetup(setup, context) {
    const ctx = normalizeContext(context);
    const normalized = normalizeSetup(setup);
    const originalPlayerCount = normalized.playerCount;
    const playerCount = Math.min(originalPlayerCount, ctx.maxPlayers);
    const reconciled = {
      version: 1,
      playerCount,
      players: normalized.players.map((p) => Object.assign({}, p)),
      keyboardLayout: normalized.keyboardLayout,
    };
    const capped = playerCount < originalPlayerCount;
    const removed = [];
    if (capped) {
      for (let i = playerCount; i < originalPlayerCount && i < MAX_PLAYERS; i++) {
        const p = normalized.players[i] || {};
        removed.push({ player: i + 1, index: i, method: p.method || null });
      }
    }

    const validation = validateSetup(reconciled, context);
    const errors = validation.errors;
    const warnings = validation.warnings;
    const invalidPlayers = [];
    for (const err of errors) {
      if (err.player === null || err.player === undefined) continue;
      let item = invalidPlayers.find((x) => x.player === err.player);
      if (!item) {
        const p = reconciled.players[err.player - 1] || {};
        item = {
          player: err.player,
          index: err.player - 1,
          method: p.method || null,
          invalidMethod: p.invalidMethod || null,
          codes: [],
          reasons: [],
          messages: [],
          errors: [],
        };
        invalidPlayers.push(item);
      }
      item.codes.push(err.code);
      item.reasons.push(err.message);
      item.messages.push(err.message);
      item.errors.push(err);
    }
    const needsRechoice = invalidPlayers.length > 0;

    return Object.assign({}, reconciled, {
      setup: reconciled,
      maxPlayers: ctx.maxPlayers,
      originalPlayerCount,
      playerCount,
      capped,
      changed: capped,
      removed,
      needsRechoice,
      invalidPlayers,
      errors,
      warnings,
      valid: validation.valid,
      ok: validation.valid,
    });
  }

  function resolvedLayoutsForSetup(setup) {
    const norm = normalizeSetup(setup);
    const layouts = [];
    let firstLayout = null;
    let keyboardSeats = 0;
    for (let i = 0; i < norm.playerCount; i++) {
      const p = norm.players[i] || {};
      let layout = null;
      if (p.method === "keyboard") {
        if (p.layout) layout = normalizeLayoutId(p.layout);
        else if (keyboardSeats === 0) layout = normalizeLayoutId(norm.keyboardLayout);
        else layout = companionLayoutFor(firstLayout || norm.keyboardLayout);
        if (keyboardSeats === 0) firstLayout = layout;
        keyboardSeats += 1;
      } else if (p.method === "trackball" || p.method === "touch") {
        layout = normalizeLayoutId(p.layout || norm.keyboardLayout);
      }
      layouts[i] = layout;
    }
    return layouts;
  }

  function summarizeSetup(setup, context) {
    const ctx = normalizeContext(context);
    const norm = normalizeSetup(setup);
    const layouts = resolvedLayoutsForSetup(norm);
    const players = [];
    for (let i = 0; i < norm.playerCount; i++) {
      const p = norm.players[i] || {};
      const method = p.method || null;
      const meta = method ? METHOD_META[method] : { label: "Needs input", shortLabel: "Needs input" };
      const layout = layouts[i] || null;
      let detail = meta.label;
      if (method === "keyboard" && layout) detail = `Keyboard (${layoutLabel(layout)})`;
      else if (method === "trackball") detail = "Mouse / trackball";
      const label = `P${i + 1}: ${detail}`;
      players.push({
        player: i + 1,
        index: i,
        method,
        methodLabel: meta.label,
        shortLabel: meta.shortLabel,
        label,
        detail,
        layout,
        layoutLabel: layout ? layoutLabel(layout) : null,
      });
    }
    const validation = validateSetup(norm, context);
    const countLabel = `${norm.playerCount} player${norm.playerCount === 1 ? "" : "s"}`;
    const shortLabel = players.map((p) => `P${p.player} ${p.shortLabel}`).join(" · ");
    const label = `${countLabel}: ${players.map((p) => `P${p.player}: ${p.detail}`).join(", ")}`;
    return {
      playerCount: norm.playerCount,
      maxPlayers: ctx.maxPlayers,
      keyboardLayout: norm.keyboardLayout,
      players,
      countLabel,
      shortLabel,
      label,
      errors: validation.errors,
      warnings: validation.warnings,
      valid: validation.valid,
    };
  }

  function buildLaunchConfig(setup, context) {
    const c = context && typeof context === "object" ? context : {};
    const ctx = normalizeContext(c);
    const reconciled = reconcileSetup(setup, c);
    const activeSetup = reconciled.setup;
    const explicitLayout = c.keyboardLayout;
    const keyboardLayout = normalizeKeyboardLayoutName(explicitLayout || activeSetup.keyboardLayout || "keyboard-default");
    const api = getControlsApi();
    let mappingClass = ctx.mappingClass;
    if (api && typeof api.normalizeMappingClass === "function") {
      try { mappingClass = api.normalizeMappingClass(mappingClass); } catch (_) { /* ignore */ }
    }

    const players = [];
    for (let i = 0; i < activeSetup.playerCount; i++) {
      const p = activeSetup.players[i] || {};
      const item = { player: i + 1, index: i, method: p.method || null };
      if (p.layout) item.layout = p.layout;
      players.push(item);
    }
    const assignments = activeSetup.players.slice(0, activeSetup.playerCount).map((p) => ({
      method: p.method,
      layout: p.layout || null,
    }));

    let controls = { 0: {}, 1: {}, 2: {}, 3: {} };
    if (api && typeof api.getControlsForAssignments === "function") {
      controls = api.getControlsForAssignments(assignments, {
        mappingClass,
        keyboardLayout,
        playerCount: activeSetup.playerCount,
      });
    } else if (api && typeof api.buildDefaultControls === "function") {
      controls = api.buildDefaultControls(assignments, {
        mappingClass,
        keyboardLayout,
        playerCount: activeSetup.playerCount,
      });
    }

    const trackballPlayer = players.find((p) => p.method === "trackball") || null;
    const trackball = trackballPlayer
      ? {
          enabled: true,
          port: trackballPlayer.player,
          portIndex: trackballPlayer.index,
          player: trackballPlayer.player,
          optionKey: MOUSE_TRACKBALL_OPTION_PREFIX + trackballPlayer.player,
          deviceId: TRACKBALL_DEVICE_ID,
          lockMouse: true,
        }
      : {
          enabled: false,
          port: null,
          portIndex: -1,
          player: null,
          optionKey: null,
          deviceId: null,
          lockMouse: false,
        };

    const touchPlayer = players.find((p) => p.method === "touch") || null;
    const touchPreset = c.touchPreset && typeof c.touchPreset === "object" ? c.touchPreset : null;
    const touch = {
      enabled: !!touchPlayer,
      player: touchPlayer ? touchPlayer.player : null,
      portIndex: touchPlayer ? touchPlayer.index : -1,
      presetId: touchPlayer && touchPreset && touchPreset.id ? touchPreset.id : null,
      preset: touchPlayer ? touchPreset : null,
    };

    const defaultOptions = {};
    if (trackball.enabled) {
      defaultOptions[trackball.optionKey] = trackball.deviceId;
      defaultOptions.lockMouse = "enabled";
    }
    if (touch.enabled) {
      defaultOptions["menu-bar-button"] = "hidden";
      defaultOptions["virtual-gamepad"] = "enabled";
    }

    const errors = reconciled.errors.slice();
    const warnings = reconciled.warnings.slice();
    const first = players[0] || null;
    const presetName = first && first.method && first.method !== "gamepad" ? keyboardLayout : "gamepad";

    return {
      ok: errors.length === 0 && !reconciled.needsRechoice,
      valid: errors.length === 0,
      needsRechoice: reconciled.needsRechoice,
      errors,
      warnings,
      playerCount: activeSetup.playerCount,
      count: activeSetup.playerCount,
      maxPlayers: reconciled.maxPlayers,
      capped: reconciled.capped,
      players,
      assignments,
      setup: activeSetup,
      keyboardLayout,
      mappingClass,
      presetName,
      controls,
      trackball,
      touch,
      defaultOptions,
      requiresNightly: trackball.enabled,
      reconciled,
    };
  }

  const api = {
    STORAGE_KEY,
    LEGACY_PRESET_KEY,
    LEGACY_TRACKBALL_KEY,
    METHODS,
    METHOD_META,
    KEYBOARD_LAYOUTS,
    POINTER_CONTROLS,
    MIN_PLAYERS,
    MAX_PLAYERS,
    TRACKBALL_DEVICE_ID,
    MOUSE_TRACKBALL_OPTION_PREFIX,
    normalizeMethodName,
    normalizeKeyboardLayoutName,
    createSetup,
    normalizeSetup,
    readLegacyPreferences,
    setupFromLegacy,
    readStoredSetup,
    writeStoredSetup,
    parseMaxPlayers,
    getGameMaxPlayers,
    getOptions,
    validateSetup,
    reconcileSetup,
    summarizeSetup,
    buildLaunchConfig,
  };

  if (typeof window !== "undefined") window.WWWMAMEInputSetup = api;
  if (typeof globalThis !== "undefined") globalThis.WWWMAMEInputSetup = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
