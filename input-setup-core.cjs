(() => {
  "use strict";

  // Pre-game player setup data/logic for wwwmame.
  // Pure module: no DOM access. Storage, device detection, gamepad lists and
  // control layout APIs are injected through arguments/context (or discovered
  // from the global/Node module API) so this runs in both browser and Node.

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

  const KEYBOARD_LAYOUT_IDS = Object.freeze(["keyboard-default", "keyboard-wasd", "keyboard-arrows"]);
  const KEYBOARD_COMPANION_LAYOUT_IDS = Object.freeze([
    "keyboard-companion-wasd",
    "keyboard-companion-arrows",
    "keyboard-companion-ijkl",
  ]);
  const TRACKBALL_FALLBACK_LAYOUT_ID = "keyboard-trackball";
  const ALL_KEYBOARD_LAYOUT_IDS = Object.freeze(
    KEYBOARD_LAYOUT_IDS.concat(KEYBOARD_COMPANION_LAYOUT_IDS, [TRACKBALL_FALLBACK_LAYOUT_ID])
  );
  // Backward-compatible aliases; prefer the explicit *_IDS names.
  const KEYBOARD_LAYOUTS = KEYBOARD_LAYOUT_IDS;
  const ALL_KEYBOARD_LAYOUTS = ALL_KEYBOARD_LAYOUT_IDS;

  const POINTER_CONTROLS = Object.freeze(["trackball", "dial", "paddle", "pedal", "mouse"]);
  const LEGACY_CONTROL_PRESETS = Object.freeze(["gamepad", "keyboard-default", "keyboard-wasd", "keyboard-arrows"]);
  const TRACKBALL_PREFS = Object.freeze(["auto", "on", "off"]);
  const WORD_NUMBERS = Object.freeze({
    zero: 0, one: 1, single: 1, solo: 1,
    two: 2, pair: 2, double: 2,
    three: 3, triple: 3,
    four: 4, quad: 4,
    five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    multi: 4, multiple: 4, multiplayer: 4,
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

  function getDeviceApi() {
    try {
      if (typeof window !== "undefined" && window.WWWMAMEDevice) return window.WWWMAMEDevice;
    } catch (_) { /* ignore */ }
    try {
      if (typeof globalThis !== "undefined" && globalThis.WWWMAMEDevice) return globalThis.WWWMAMEDevice;
    } catch (_) { /* ignore */ }
    if (typeof require === "function") {
      try { return require("./device.cjs"); } catch (_) { /* ignore */ }
    }
    return null;
  }

  function getControlsApiForContext(context) {
    const c = context && typeof context === "object" ? context : {};
    if (Object.prototype.hasOwnProperty.call(c, "controlsApi")) return c.controlsApi || null;
    return getControlsApi();
  }

  function clampInt(value, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return min;
    return Math.max(min, Math.min(max, Math.floor(n)));
  }

  function hasOwn(obj, key) {
    return !!obj && typeof obj === "object" && Object.prototype.hasOwnProperty.call(obj, key);
  }

  function normalizeMethodName(value) {
    if (value === null || value === undefined) return null;
    const api = getControlsApi();
    if (api && typeof api.normalizeInputMethod === "function") {
      try { return api.normalizeInputMethod(value); } catch (_) { /* fall through */ }
    }
    const s = String(value).trim().toLowerCase();
    if (!s) return null;
    if (s === "gamepad" || s === "controller" || s === "pad" || s === "joypad") return "gamepad";
    if (s === "keyboard" || s === "keys" || s === "kb") return "keyboard";
    if (s === "trackball" || s === "mouse" || s === "mouse trackball" || s === "mouse-trackball" || s === "mouse/trackball") return "trackball";
    if (s === "touch" || s === "touchscreen" || s === "touch screen") return "touch";
    return null;
  }

  function allLayoutIds() {
    const api = getControlsApi();
    if (api && Array.isArray(api.ALL_KEYBOARD_LAYOUT_IDS)) return api.ALL_KEYBOARD_LAYOUT_IDS.slice();
    return ALL_KEYBOARD_LAYOUT_IDS.slice();
  }

  function normalizeKeyboardLayoutName(value) {
    const api = getControlsApi();
    if (api && typeof api.normalizeKeyboardLayout === "function") {
      try {
        const id = api.normalizeKeyboardLayout(value);
        if (allLayoutIds().includes(id)) return id;
      } catch (_) { /* fall through */ }
    }
    const s = String(value === null || value === undefined ? "" : value).trim().toLowerCase();
    if (!s || s === "gamepad" || s === "keyboard" || s === "default" || s === "arrows" || s === "arrows+jkl" || s === "arrows-jkl" || s === "keyboard-arrows-jkl") {
      return "keyboard-default";
    }
    if (s === "wasd" || s === "wasd+jkl" || s === "wasd-jkl" || s === "keyboard-wasd") return "keyboard-wasd";
    if (s === "zxc" || s === "arrows+zxc" || s === "arrows-zxc" || s === "keyboard-arrows" || s === "keyboard-arrows-zxc") return "keyboard-arrows";
    if (s === "keyboard-companion-wasd" || s === "keyboard-companion-arrows" || s === "keyboard-companion-ijkl") return s;
    if (s === "keyboard-trackball" || s === "trackball-fallback") return TRACKBALL_FALLBACK_LAYOUT_ID;
    return "keyboard-default";
  }

  function normalizeStoredLayout(value) {
    if (value === null || value === undefined || String(value).trim() === "") return null;
    const normalized = normalizeKeyboardLayoutName(value);
    return allLayoutIds().includes(normalized) ? normalized : null;
  }

  function layoutLabel(value, apiOverride) {
    const api = apiOverride || getControlsApi();
    if (api && typeof api.getKeyboardLayoutMeta === "function") {
      try {
        const meta = api.getKeyboardLayoutMeta(value);
        if (meta && meta.label) return meta.label;
      } catch (_) { /* ignore */ }
    }
    const id = normalizeKeyboardLayoutName(value);
    if (id === "keyboard-default") return "Arrows + JKL";
    if (id === "keyboard-wasd") return "WASD + JKL";
    if (id === "keyboard-arrows") return "Arrows + ZXC";
    if (id === "keyboard-companion-wasd") return "WASD + QERVBN";
    if (id === "keyboard-companion-arrows") return "Arrows + QERVBN";
    if (id === "keyboard-companion-ijkl") return "IJKL + QERUOP";
    if (id === TRACKBALL_FALLBACK_LAYOUT_ID) return "Trackball buttons (F1–F6)";
    return id;
  }

  function layoutKeysFor(value, apiOverride) {
    const api = apiOverride || getControlsApi();
    if (api && typeof api.getKeyboardLayoutKeys === "function") {
      try {
        const keys = api.getKeyboardLayoutKeys(value);
        if (Array.isArray(keys)) return keys.map((k) => String(k).toLowerCase());
      } catch (_) { /* ignore */ }
    }
    return [];
  }

  function createSetup() {
    return {
      version: 1,
      playerCount: 1,
      players: [
        { method: null },
        { method: null },
        { method: null },
        { method: null },
      ],
      keyboardLayout: "keyboard-default",
    };
  }

  function normalizePlayerEntry(rawPlayer) {
    const player = { method: null };
    let present = false;
    let methodRaw;
    let markerPresent = false;
    let marker;

    if (rawPlayer && typeof rawPlayer === "object" && !Array.isArray(rawPlayer)) {
      if (hasOwn(rawPlayer, "invalidMethod")) {
        markerPresent = true;
        marker = rawPlayer.invalidMethod;
      }
      if (hasOwn(rawPlayer, "method")) {
        present = true;
        methodRaw = rawPlayer.method;
      } else if (hasOwn(rawPlayer, "input")) {
        present = true;
        methodRaw = rawPlayer.input;
      } else if (hasOwn(rawPlayer, "type")) {
        present = true;
        methodRaw = rawPlayer.type;
      } else if (hasOwn(rawPlayer, "kind")) {
        present = true;
        methodRaw = rawPlayer.kind;
      }
    } else if (rawPlayer !== undefined) {
      present = true;
      methodRaw = rawPlayer;
    }

    if (!present) {
      if (markerPresent) {
        player.method = null;
        player.invalidMethod = marker;
      }
      return player;
    }

    if (methodRaw === undefined) {
      // Explicitly present but undefined behaves like an unanswered slot,
      // unless an invalid-method marker was already attached.
      if (markerPresent) player.invalidMethod = marker;
      return player;
    }

    if (methodRaw === null) {
      player.method = null;
      player.invalidMethod = markerPresent ? marker : null;
      return player;
    }

    if (typeof methodRaw === "string" && methodRaw.trim() === "") {
      player.method = null;
      player.invalidMethod = markerPresent ? marker : methodRaw;
      return player;
    }

    const normalized = normalizeMethodName(methodRaw);
    if (normalized) {
      player.method = normalized;
      return player;
    }

    player.method = null;
    player.invalidMethod = markerPresent && marker !== undefined ? marker : String(methodRaw);
    return player;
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
      const player = normalizePlayerEntry(rawPlayer);
      let layoutRaw;
      if (rawPlayer && typeof rawPlayer === "object") {
        if (rawPlayer.layout !== undefined) layoutRaw = rawPlayer.layout;
        else if (rawPlayer.keyboardLayout !== undefined) layoutRaw = rawPlayer.keyboardLayout;
      }
      const layout = normalizeStoredLayout(layoutRaw);
      if (layout) player.layout = layout;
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

  function hasExplicitKeyboardLayout(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
    for (const key of ["keyboardLayout", "keyboardPreset", "layout", "preset"]) {
      if (hasOwn(raw, key) && raw[key] !== undefined && raw[key] !== null && String(raw[key]).trim() !== "") return true;
    }
    if (Array.isArray(raw.players)) {
      for (const p of raw.players) {
        if (!p || typeof p !== "object") continue;
        if (hasOwn(p, "layout") && p.layout !== undefined && p.layout !== null && String(p.layout).trim() !== "") return true;
        if (hasOwn(p, "keyboardLayout") && p.keyboardLayout !== undefined && p.keyboardLayout !== null && String(p.keyboardLayout).trim() !== "") return true;
      }
    }
    return false;
  }

  /**
   * Resolve an entry point's setup argument consistently across all APIs.
   * An explicit setup parameter wins over context.setup. contextual
   * keyboardLayout only seeds when the setup truly lacks a layout value.
   */
  function normalizeSetupArg(setupArg, context) {
    const c = context && typeof context === "object" ? context : {};
    let raw;
    if (setupArg !== undefined && setupArg !== null) raw = setupArg;
    else if (c.setup !== undefined && c.setup !== null) raw = c.setup;
    const normalized = normalizeSetup(raw);
    if (!hasExplicitKeyboardLayout(raw) && c.keyboardLayout !== undefined && c.keyboardLayout !== null && String(c.keyboardLayout).trim() !== "") {
      normalized.keyboardLayout = normalizeKeyboardLayoutName(c.keyboardLayout);
    }
    return normalized;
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

  function normalizeLegacyControlPreset(value) {
    const s = String(value === null || value === undefined ? "" : value).trim().toLowerCase();
    if (!s) return null;
    if (s === "gamepad") return "gamepad";
    if (s === "keyboard-default" || s === "keyboard-wasd" || s === "keyboard-arrows" || s === "keyboard-arrows-zxc" ||
        s === "keyboard" || s === "default" || s === "wasd" || s === "zxc" || s === "arrows+jkl" || s === "arrows+zxc") {
      return normalizeKeyboardLayoutName(s);
    }
    return null;
  }

  /**
   * Read legacy preferences used only to seed/recommend a first-time setup.
   * Legacy values are never authoritative once wwwmame.inputSetup.v1 exists.
   * The legacy trackball preference is informational only; it never blocks or
   * overrides an explicit trackball/touch setup choice. The default "auto"
   * preference alone is not actionable legacy state.
   */
  function readLegacyPreferences(storage) {
    const presetResult = safeGetItem(storage, LEGACY_PRESET_KEY);
    const trackballResult = safeGetItem(storage, LEGACY_TRACKBALL_KEY);
    const rawPreset = presetResult.ok && presetResult.value != null ? String(presetResult.value).trim().toLowerCase() : "";
    const rawTrackball = trackballResult.ok && trackballResult.value != null ? String(trackballResult.value).trim().toLowerCase() : "";
    const controlPreset = normalizeLegacyControlPreset(rawPreset);
    const trackballPreference = TRACKBALL_PREFS.includes(rawTrackball) ? rawTrackball : "auto";
    const actionableTrackball = trackballResult.ok && (rawTrackball === "on" || rawTrackball === "off");
    const hasControlPreset = !!controlPreset;
    const hasTrackballPreference = actionableTrackball;
    return {
      available: hasControlPreset || hasTrackballPreference,
      hasControlPreset,
      hasTrackballPreference,
      controlPreset,
      keyboardLayout: controlPreset && controlPreset.indexOf("keyboard-") === 0
        ? normalizeKeyboardLayoutName(controlPreset)
        : "keyboard-default",
      trackballPreference,
      trackballRecommendation: rawTrackball === "on" ? "on" : (rawTrackball === "off" ? "off" : "auto"),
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

  function parseCountToken(token) {
    if (token === null || token === undefined) return null;
    const s = String(token).trim().toLowerCase();
    if (!s) return null;
    if (/^\d+$/.test(s)) return Number(s);
    if (hasOwn(WORD_NUMBERS, s)) return WORD_NUMBERS[s];
    return null;
  }

  /**
   * Parse only the leading player-count portion of a metadata value.
   * Accepts "2", "1-4", "two players", "up to 3 players", "2-player", etc.
   * Rejects negative/decimal/zero/malformed counts and non-player numbers
   * such as "4 buttons" or "4-way joystick".
   */
  function parseMaxPlayers(value) {
    if (value === null || value === undefined) return null;
    if (typeof value === "number") {
      if (!Number.isFinite(value) || !Number.isInteger(value) || value < 1) return null;
      return clampInt(value, MIN_PLAYERS, MAX_PLAYERS);
    }
    let raw = String(value).trim().toLowerCase();
    if (!raw) return null;
    raw = raw.replace(/[\u2013\u2014]/g, "-");
    if (/^-\s*\d/.test(raw) || /^\d*\.\d/.test(raw) || /^\.\d/.test(raw)) return null;
    raw = raw.replace(/^(?:up\s+to|max(?:imum)?|supports?|for)\s+/, "");
    if (!raw) return null;
    if (/^-\s*\d/.test(raw) || /^\d*\.\d/.test(raw)) return null;

    const token = "(?:\\d+|" + Object.keys(WORD_NUMBERS).join("|") + ")";
    const m = raw.match(new RegExp(`^(${token})(?:\\s*(?:-|to|~|through)\\s*(${token}))?(.*)$`));
    if (!m) return null;
    const first = parseCountToken(m[1]);
    if (first === null || first < 1) return null;

    let second = null;
    if (m[2] !== undefined) {
      second = parseCountToken(m[2]);
      if (second === null || second < 1 || second < first) return null;
    }

    let rest = String(m[3] || "").trim();
    if (/^[.\d]/.test(rest)) return null;
    if (/^-/.test(rest)) {
      const suffixPlayer = rest.match(/^-\s*players?\b/i);
      if (!suffixPlayer) return null;
      rest = rest.slice(suffixPlayer[0].length).trim();
    }
    if (rest) {
      if (/^(-?\s*)?(?:way|ways|button|buttons|joystick|joysticks|control|controls|axis|axes|key|keys|switch|switches)\b/i.test(rest)) {
        return null;
      }
      if (!/^(?:players?|people|persons?|p\b|simultaneous|alternating|co-?op|max(?:imum)?|\(|,)/i.test(rest)) {
        return null;
      }
    }

    const count = second === null ? first : second;
    if (!Number.isFinite(count) || count < 1) return null;
    return clampInt(count, MIN_PLAYERS, MAX_PLAYERS);
  }

  function getGameMaxPlayers(game, entry) {
    const gameValue = game && typeof game === "object" ? game.players : undefined;
    const fromGame = parseMaxPlayers(gameValue);
    if (fromGame !== null) return fromGame;
    const entryValue = entry && typeof entry === "object" ? entry.players : undefined;
    const fromEntry = parseMaxPlayers(entryValue);
    if (fromEntry !== null) return fromEntry;
    return MAX_PLAYERS;
  }

  function isUsablePad(pad) {
    if (!pad || typeof pad !== "object") return false;
    if (pad.connected === false) return false;
    const id = String(pad.id || "");
    return !/virtual[^a-z0-9]*(?:tv[^a-z0-9]*)?remote|smart[^a-z0-9]*remote|webos[^a-z0-9]*remote/i.test(id);
  }

  function countPads(pads) {
    if (!pads || (typeof pads !== "object" && typeof pads !== "function")) return 0;
    const api = getDeviceApi();
    if (api && typeof api.getConnectedPads === "function") {
      try { return api.getConnectedPads(pads).length; } catch (_) { /* fall through */ }
    }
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

  function connectedPadsFromContext(c, dev) {
    let source;
    if (c.gamePads !== undefined) source = c.gamePads;
    else if (c.pads !== undefined) source = c.pads;
    else if (dev.pads !== undefined) source = dev.pads;
    else if (dev.pad !== undefined && dev.pad !== null) source = [dev.pad];
    else source = [];
    return countPads(source);
  }

  function normalizeTouchPreset(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const id = value.id === undefined || value.id === null ? "" : String(value.id).trim();
    if (!id) return null;
    if (!Array.isArray(value.settings) || value.settings.length === 0) return null;
    for (const item of value.settings) {
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    }
    return value;
  }

  function isUsableTouchPreset(value) {
    return !!normalizeTouchPreset(value);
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

    const hasTouch = !!(
      dev.hasTouch
      || dev.isTouchPrimary
      || Number(dev.maxTouchPoints || 0) > 0
      || c.hasTouch
      || c.isTouchPrimary
    );

    // Trackball requires an explicit/derived fine pointer. Unknown capability
    // safely defaults to false rather than assuming a desktop pointer.
    let hasFinePointer;
    if (typeof dev.hasFinePointer === "boolean") hasFinePointer = dev.hasFinePointer;
    else if (typeof c.hasFinePointer === "boolean") hasFinePointer = c.hasFinePointer;
    else if (dev.coarsePointer === true || c.coarsePointer === true || dev.hasCoarsePointer === true || hasTouch || dev.isTouchPrimary || c.isTouchPrimary) hasFinePointer = false;
    else hasFinePointer = false;

    const connectedPads = connectedPadsFromContext(c, dev);

    let mappingClass = c.mappingClass;
    if (!mappingClass && entry && entry.mappingClass) mappingClass = entry.mappingClass;
    if (!mappingClass && game && game.mappingClass) mappingClass = game.mappingClass;
    mappingClass = String(mappingClass || "fbneo-generic");

    const keyboardLayout = normalizeKeyboardLayoutName(
      c.keyboardLayout
      || (c.setup && c.setup.keyboardLayout)
      || "keyboard-default"
    );

    const touchPreset = normalizeTouchPreset(c.touchPreset);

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
      touchPreset,
      setup: c.setup || null,
    };
  }

  function getOptions(context, setupArg) {
    const ctx = normalizeContext(context);
    const setup = normalizeSetupArg(setupArg, context);
    const activeCount = setup.playerCount;
    const activeMethods = setup.players.slice(0, activeCount).map((p) => p.method);

    const players = [];
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const playerNo = i + 1;
      let otherKeyboard = 0;
      let otherTrackball = 0;
      let gamepadBefore = 0;
      for (let j = 0; j < activeCount; j++) {
        if (j === i) continue;
        if (activeMethods[j] === "keyboard") otherKeyboard += 1;
        else if (activeMethods[j] === "trackball") otherTrackball += 1;
        else if (activeMethods[j] === "gamepad" && j < i) gamepadBefore += 1;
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
          if (!ctx.touchPreset) reasons.push("Touchscreen controls require a usable virtual gamepad preset for this game.");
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
        if (!ctx.touchPreset) reasons.push("Touchscreen controls require a usable virtual gamepad preset for this game.");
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
    const globalByMethod = {};
    for (const option of globalMethods) globalByMethod[option.id] = option;

    return {
      maxPlayers: ctx.maxPlayers,
      playerCountLimit: ctx.maxPlayers,
      pointerGame: POINTER_CONTROLS.includes(ctx.primaryControl),
      primaryControl: ctx.primaryControl,
      hasFinePointer: ctx.hasFinePointer,
      hasTouch: ctx.hasTouch,
      connectedPads: ctx.connectedPads,
      keyboardLayout: setup.keyboardLayout,
      players,
      methods: globalMethods,
      byMethod: globalByMethod,
    };
  }

  function resolvePlanForSetup(setup, ctx) {
    const api = getControlsApiForContext(ctx.raw);
    if (!api || typeof api.resolveControlsPlan !== "function") {
      return { api, planResult: null };
    }
    try {
      const assignments = setup.players.slice(0, setup.playerCount).map((p) => ({
        method: p.method || null,
        layout: p.layout || null,
      }));
      const planResult = api.resolveControlsPlan(assignments, {
        mappingClass: ctx.mappingClass,
        keyboardLayout: setup.keyboardLayout,
        playerCount: setup.playerCount,
      });
      if (!planResult || !Array.isArray(planResult.plan)) return { api, planResult: null };
      return { api, planResult };
    } catch (_) {
      return { api, planResult: null };
    }
  }

  function describeInvalidMethod(playerNo, player) {
    const markerPresent = hasOwn(player, "invalidMethod");
    if (markerPresent) {
      const marker = player.invalidMethod;
      const text = typeof marker === "string" ? marker.trim() : "";
      const safeText = text && text.toLowerCase() !== "null" && text.toLowerCase() !== "undefined" ? text : "";
      if (safeText) {
        return `Player ${playerNo} has an invalid input method ("${safeText}") and must choose one.`;
      }
      return `Player ${playerNo} has an empty input method and must choose one.`;
    }
    return `Player ${playerNo} has no input method selected. Choose gamepad, keyboard, trackball, or touchscreen.`;
  }

  function validateSetup(setup, context) {
    const ctx = normalizeContext(context);
    const norm = normalizeSetupArg(setup, context);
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
    const trackballPlayers = [];
    let keyboardCount = 0;
    let gamepadSeat = 0;

    for (let i = 0; i < active.length; i++) {
      const p = active[i] || { method: null };
      const playerNo = i + 1;
      const method = p.method;

      if (!method) {
        errors.push({
          code: "invalid-method",
          player: playerNo,
          method: null,
          invalidMethod: hasOwn(p, "invalidMethod") ? p.invalidMethod : undefined,
          message: describeInvalidMethod(playerNo, p),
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
        keyboardCount += 1;
        if (keyboardCount > 2) {
          errors.push({
            code: "too-many-keyboards",
            player: playerNo,
            method: "keyboard",
            message: `Player ${playerNo}: at most two keyboard players can share one keyboard.`,
          });
        }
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
        if (!ctx.touchPreset) {
          errors.push({
            code: "touch-preset-missing",
            player: playerNo,
            method,
            message: `Player ${playerNo}: touch controls require a virtual gamepad preset for this game.`,
          });
        }
      } else {
        errors.push({
          code: "invalid-method",
          player: playerNo,
          method: null,
          invalidMethod: String(method),
          message: `Player ${playerNo} has an unsupported input method and must choose one.`,
        });
      }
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

    let plan = null;
    const planInfo = resolvePlanForSetup(norm, ctx);
    if (!planInfo.planResult) {
      errors.push({
        code: "controls-unavailable",
        player: null,
        method: null,
        message: "Control layout resolver is unavailable; cannot verify keyboard layouts.",
      });
    } else {
      plan = planInfo.planResult.plan;
      const usedKeys = new Map();
      for (const entry of plan) {
        if (entry.method !== "keyboard") continue;
        const keys = layoutKeysFor(entry.layout, planInfo.api);
        let conflictReported = false;
        for (const key of keys) {
          if (usedKeys.has(key) && usedKeys.get(key) !== entry.player && !conflictReported) {
            errors.push({
              code: "keyboard-layout-conflict",
              player: entry.player,
              method: "keyboard",
              key,
              layout: entry.layout,
              message: `Player ${entry.player} keyboard layout (${layoutLabel(entry.layout, planInfo.api)}) conflicts with Player ${usedKeys.get(key)} on key "${key}".`,
            });
            conflictReported = true;
          }
          if (!usedKeys.has(key)) usedKeys.set(key, entry.player);
        }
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
      controlPlan: plan,
    };
  }

  /**
   * Prepare a saved setup for launch: cap player count to the game's maximum,
   * validate methods, and report invalid players that need re-choosing. Never
   * modifies storage or silently replaces invalid methods.
   */
  function reconcileSetup(setup, context) {
    const ctx = normalizeContext(context);
    const normalized = normalizeSetupArg(setup, context);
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
          invalidMethod: hasOwn(p, "invalidMethod") ? p.invalidMethod : null,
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
      controlPlan: validation.controlPlan,
    });
  }

  function summarizeSetup(setup, context) {
    const ctx = normalizeContext(context);
    const norm = normalizeSetupArg(setup, context);
    const planInfo = resolvePlanForSetup(norm, ctx);
    const planByIndex = {};
    if (planInfo.planResult) {
      for (const entry of planInfo.planResult.plan) planByIndex[entry.index] = entry;
    }
    const players = [];
    for (let i = 0; i < norm.playerCount; i++) {
      const p = norm.players[i] || {};
      const method = p.method || null;
      const meta = method ? METHOD_META[method] : { label: "Needs input", shortLabel: "Needs input" };
      const planEntry = planByIndex[i] || null;
      const layout = planEntry ? planEntry.layout : null;
      let detail = meta.label;
      if (method === "keyboard" && layout) detail = `Keyboard (${layoutLabel(layout, planInfo.api)})`;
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
        layoutLabel: layout ? layoutLabel(layout, planInfo.api) : null,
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
      controlPlan: validation.controlPlan,
    };
  }

  function buildLaunchConfig(setup, context) {
    const c = context && typeof context === "object" ? context : {};
    const ctx = normalizeContext(c);
    const normalized = normalizeSetupArg(setup, c);
    const reconciled = reconcileSetup(normalized, c);
    const activeSetup = reconciled.setup;
    const errors = reconciled.errors.slice();
    const warnings = reconciled.warnings.slice();

    const planInfo = resolvePlanForSetup(activeSetup, ctx);
    const api = planInfo.api;
    const plan = planInfo.planResult ? planInfo.planResult.plan : null;
    let controls = { 0: {}, 1: {}, 2: {}, 3: {} };
    let controlsReady = false;
    const addControlsError = () => {
      if (errors.some((e) => e.code === "controls-unavailable")) return;
      errors.push({
        code: "controls-unavailable",
        player: null,
        method: null,
        message: "Control layout generator is unavailable; cannot build launch controls.",
      });
    };
    if (!planInfo.planResult || !api) {
      addControlsError();
    } else if (typeof api.getControlsForAssignments !== "function") {
      addControlsError();
    } else {
      try {
        const assignments = activeSetup.players.slice(0, activeSetup.playerCount).map((p) => ({
          method: p.method,
          layout: p.layout || null,
        }));
        const built = api.getControlsForAssignments(assignments, {
          mappingClass: ctx.mappingClass,
          keyboardLayout: activeSetup.keyboardLayout,
          playerCount: activeSetup.playerCount,
        });
        if (built && typeof built === "object" && built[0] && typeof built[0] === "object") {
          controls = built;
          controlsReady = true;
        }
      } catch (_) {
        controlsReady = false;
      }
      if (!controlsReady) addControlsError();
    }

    const planByIndex = {};
    if (plan) {
      for (const entry of plan) planByIndex[entry.index] = entry;
    }
    const players = [];
    for (let i = 0; i < activeSetup.playerCount; i++) {
      const p = activeSetup.players[i] || {};
      const planEntry = planByIndex[i] || null;
      const item = {
        player: i + 1,
        index: i,
        method: p.method || null,
        layout: planEntry ? planEntry.layout : null,
      };
      if (p.layout) item.requestedLayout = p.layout;
      players.push(item);
    }

    const trackballPlayer = players.find((p) => p.method === "trackball") || null;
    const trackballErrors = trackballPlayer
      ? errors.filter((e) => e.player === trackballPlayer.player && (e.method === "trackball" || String(e.code || "").indexOf("trackball") === 0))
      : [];
    const trackballEnabled = !!trackballPlayer && trackballErrors.length === 0;
    const trackball = trackballPlayer
      ? {
          enabled: trackballEnabled,
          requested: true,
          port: trackballPlayer.player,
          portIndex: trackballPlayer.index,
          player: trackballPlayer.player,
          optionKey: MOUSE_TRACKBALL_OPTION_PREFIX + trackballPlayer.player,
          deviceId: TRACKBALL_DEVICE_ID,
          lockMouse: true,
          cdn: trackballEnabled ? "nightly" : "stable",
          reason: trackballEnabled ? null : (trackballErrors[0] ? trackballErrors[0].message : null),
        }
      : {
          enabled: false,
          requested: false,
          port: null,
          portIndex: -1,
          player: null,
          optionKey: null,
          deviceId: null,
          lockMouse: false,
          cdn: "stable",
          reason: null,
        };

    const touchPlayer = players.find((p) => p.method === "touch") || null;
    const touchPreset = normalizeTouchPreset(c.touchPreset);
    const touchPresetMissing = !!touchPlayer && !touchPreset;
    if (touchPresetMissing && !errors.some((e) => e.code === "touch-preset-missing" && e.player === touchPlayer.player)) {
      errors.push({
        code: "touch-preset-missing",
        player: touchPlayer.player,
        method: "touch",
        message: `Player ${touchPlayer.player}: touch controls require a virtual gamepad preset for this game.`,
      });
    }
    const touchErrors = touchPlayer
      ? errors.filter((e) => e.player === touchPlayer.player && e.method === "touch")
      : [];
    const touchEnabled = !!touchPlayer && !!touchPreset && touchErrors.length === 0;
    const touch = {
      enabled: touchEnabled,
      requested: !!touchPlayer,
      player: touchPlayer ? touchPlayer.player : null,
      portIndex: touchPlayer ? touchPlayer.index : -1,
      presetId: touchEnabled && touchPreset.id ? String(touchPreset.id) : null,
      preset: touchEnabled ? touchPreset : null,
      settings: touchEnabled && touchPreset.settings !== undefined ? touchPreset.settings : null,
      label: touchEnabled && typeof touchPreset.label === "string" ? touchPreset.label : null,
      reason: touchEnabled ? null : (touchErrors[0] ? touchErrors[0].message : null),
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

    const needsRechoice = errors.some((e) => e.player !== null && e.player !== undefined);
    const valid = errors.length === 0;
    const first = players[0] || null;
    const presetName = first && first.method === "keyboard"
      ? activeSetup.keyboardLayout
      : (first && first.method === "trackball" ? activeSetup.keyboardLayout : "gamepad");

    return {
      ok: valid,
      valid,
      needsRechoice,
      errors,
      warnings,
      playerCount: activeSetup.playerCount,
      count: activeSetup.playerCount,
      maxPlayers: reconciled.maxPlayers,
      capped: reconciled.capped,
      players,
      assignments: activeSetup.players.slice(0, activeSetup.playerCount).map((p) => ({
        method: p.method,
        layout: p.layout || null,
      })),
      setup: activeSetup,
      keyboardLayout: activeSetup.keyboardLayout,
      mappingClass: planInfo.planResult ? planInfo.planResult.mappingClass : ctx.mappingClass,
      presetName,
      controls,
      controlPlan: plan,
      trackball,
      touch,
      defaultOptions,
      requiresNightly: trackball.enabled,
      cdn: trackball.enabled ? "nightly" : "stable",
      reconciled,
    };
  }

  const api = {
    STORAGE_KEY,
    LEGACY_PRESET_KEY,
    LEGACY_TRACKBALL_KEY,
    METHODS,
    METHOD_META,
    KEYBOARD_LAYOUT_IDS,
    KEYBOARD_COMPANION_LAYOUT_IDS,
    ALL_KEYBOARD_LAYOUT_IDS,
    KEYBOARD_LAYOUTS,
    ALL_KEYBOARD_LAYOUTS,
    TRACKBALL_FALLBACK_LAYOUT_ID,
    POINTER_CONTROLS,
    MIN_PLAYERS,
    MAX_PLAYERS,
    TRACKBALL_DEVICE_ID,
    MOUSE_TRACKBALL_OPTION_PREFIX,
    normalizeMethodName,
    normalizeKeyboardLayoutName,
    normalizeSetupArg,
    normalizeTouchPreset,
    isUsableTouchPreset,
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
