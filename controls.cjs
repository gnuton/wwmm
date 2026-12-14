(() => {
  "use strict";

  // EmulatorJS defaultControls indices (docs):
  // 0:B,1:Y,2:SELECT,3:START,4:UP,5:DOWN,6:LEFT,7:RIGHT,8:A,9:X,10:L,11:R,12:L2,13:R2,14:L3,15:R3,
  // 16-19 left stick, 20-23 right stick, 24-26 quick state, 27-29 ff/rewind/slow motion.
  //
  // Logical arcade action buttons 1..10 are mapped to EJS indices by mapping class.
  // The mapping class is per-game (FBNeo has per-game layouts). The card and the
  // generated EJS_defaultControls must use the SAME mapping class.

  const MAPPING_CLASSES = {
    "fbneo-generic":        [0, 8, 1, 9, 11, 10, 13, 12, 15, 14],
    "fbneo-street-fighter": [1, 9, 10, 0, 8, 11, 13, 12, 15, 14],
    "mame-classic":         [0, 8, 1, 9, 10, 11, 12, 13, 14, 15],
  };

  const PAD_BY_LOGICAL = [
    null,
    { id: "BUTTON_1", label: "A" },
    { id: "BUTTON_2", label: "B" },
    { id: "BUTTON_3", label: "X" },
    { id: "BUTTON_4", label: "Y" },
    { id: "LEFT_TOP_SHOULDER", label: "L1" },
    { id: "RIGHT_TOP_SHOULDER", label: "R1" },
    { id: "RIGHT_BOTTOM_SHOULDER", label: "R2" },
    { id: "LEFT_BOTTOM_SHOULDER", label: "L2" },
    { id: "RIGHT_STICK", label: "R3" },
    { id: "LEFT_STICK", label: "L3" },
  ];

  const KEYS_BY_PRESET = {
    "gamepad":          ["j","k","l","u","i","o","","","",""],
    "keyboard-default": ["j","k","l","u","i","o","","","",""],
    "keyboard-wasd":    ["j","k","l","u","i","o","","","",""],
    "keyboard-arrows":  ["z","x","c","a","s","d","","","",""],
  };

  function cloneDefaults() {
    return {
      0: { value: "x", value2: "BUTTON_2" },       // B
      1: { value: "s", value2: "BUTTON_4" },       // Y
      2: { value: "v", value2: "SELECT" },          // SELECT / Coin
      3: { value: "enter", value2: "START" },       // START
      4: { value: "up arrow", value2: "DPAD_UP" },
      5: { value: "down arrow", value2: "DPAD_DOWN" },
      6: { value: "left arrow", value2: "DPAD_LEFT" },
      7: { value: "right arrow", value2: "DPAD_RIGHT" },
      8: { value: "z", value2: "BUTTON_1" },        // A
      9: { value: "a", value2: "BUTTON_3" },        // X
      10: { value: "q", value2: "LEFT_TOP_SHOULDER" },   // L
      11: { value: "e", value2: "RIGHT_TOP_SHOULDER" },  // R
      12: { value: "tab", value2: "LEFT_BOTTOM_SHOULDER" },  // L2
      13: { value: "r", value2: "RIGHT_BOTTOM_SHOULDER" },   // R2
      14: { value: "", value2: "LEFT_STICK" },
      15: { value: "", value2: "RIGHT_STICK" },
      16: { value: "h", value2: "LEFT_STICK_X:+1" },
      17: { value: "f", value2: "LEFT_STICK_X:-1" },
      18: { value: "g", value2: "LEFT_STICK_Y:+1" },
      19: { value: "t", value2: "LEFT_STICK_Y:-1" },
      // Right-stick keyboard fallbacks intentionally remain unbound: the default
      // L/J/K/I keys collide with the action keys used by the arcade presets.
      20: { value: "", value2: "RIGHT_STICK_X:+1" },
      21: { value: "", value2: "RIGHT_STICK_X:-1" },
      22: { value: "", value2: "RIGHT_STICK_Y:+1" },
      23: { value: "", value2: "RIGHT_STICK_Y:-1" },
      24: { value: "f7" }, // QUICK SAVE STATE
      25: { value: "f8" }, // QUICK LOAD STATE
      26: { value: "f9" }, // CHANGE STATE SLOT
      // Current EmulatorJS leaves 27-29 (fast-forward/rewind/slow motion) empty.
      27: {},
      28: {},
      29: {},
    };
  }

  function applyKeyboard(map, overrides) {
    for (const [idx, key] of Object.entries(overrides)) {
      if (!map[idx]) map[idx] = { value: "" };
      map[idx].value = key;
    }
    return map;
  }

  // Common arcade keyboard layout used by this site's UI presets.
  // Keeps gamepad (value2) defaults intact. Moves quick save/load/slot off 1/2/3
  // because this site uses 1/Start and 5/Coin (classic MAME-style) to avoid conflicts.
  function arcadeKeyboardBase() {
    const m = cloneDefaults();
    // Movement (arrows) matches defaults already.
    // Action buttons: A=index8, B=index0, X=index9, Y=index1, L=index10, R=index11
    applyKeyboard(m, {
      8: "j",  // A / Btn 1
      0: "k",  // B / Btn 2
      9: "l",  // X / Btn 3
      1: "u",  // Y / Btn 4
      10: "i", // L / Btn 5
      11: "o", // R / Btn 6
      2: "5",  // SELECT / Coin (classic MAME)
      3: "1",  // START (classic MAME)
      // Keep L2/R2/L3/R3/sticks defaults where not conflicting.
      // Move quick state keys away from 1/2/3 to prevent double-mapping.
      24: "f7", // quick save
      25: "f8", // quick load
      26: "f9", // change state slot
    });
    return m;
  }

  function presetKeyboardArrows() {
    const m = cloneDefaults();
    applyKeyboard(m, {
      4: "up arrow",
      5: "down arrow",
      6: "left arrow",
      7: "right arrow",
      8: "z",  // A / Btn 1
      0: "x",  // B / Btn 2
      9: "c",  // X / Btn 3
      1: "a",  // Y / Btn 4
      10: "s", // L / Btn 5
      11: "d", // R / Btn 6
      2: "5",  // SELECT / Coin
      3: "1",  // START
      24: "f7",
      25: "f8",
      26: "f9",
    });
    return m;
  }

  function presetKeyboardWasd() {
    const m = cloneDefaults();
    applyKeyboard(m, {
      4: "w",
      5: "s",
      6: "a",
      7: "d",
      8: "j",  // A / Btn 1
      0: "k",  // B / Btn 2
      9: "l",  // X / Btn 3
      1: "u",  // Y / Btn 4
      10: "i", // L / Btn 5
      11: "o", // R / Btn 6
      2: "5",  // SELECT / Coin
      3: "1",  // START
      24: "f7",
      25: "f8",
      26: "f9",
    });
    return m;
  }

  function presetKeyboardDefault() {
    const m = arcadeKeyboardBase();
    // Arrows for movement are already the EJS defaults.
    applyKeyboard(m, {
      4: "up arrow",
      5: "down arrow",
      6: "left arrow",
      7: "right arrow",
    });
    return m;
  }

  function presetGamepad() {
    // Gamepad uses EJS default value2 bindings; keep keyboard fallback aligned with keyboard-default
    // so a keyboard still works when "gamepad" preset is active.
    const m = presetKeyboardDefault();
    // Ensure gamepad bindings are the standard defaults (already are from cloneDefaults).
    return m;
  }

  const PRESETS = {
    "gamepad": presetGamepad,
    "keyboard-arrows": presetKeyboardArrows,
    "keyboard-wasd": presetKeyboardWasd,
    "keyboard-default": presetKeyboardDefault,
  };

  function normalizePresetName(name) {
    return Object.prototype.hasOwnProperty.call(PRESETS, name) ? name : "gamepad";
  }

  const PRESET_ORDER = ["gamepad", "keyboard-arrows", "keyboard-wasd", "keyboard-default"];
  const STORAGE_KEY = "wwwmame.controlPreset";
  let memoryPreset = null;
  let memoryDirty = false;

  const PRESET_META = {
    "gamepad": {
      label: "Gamepad",
      sublabel: "Steam Deck / Xbox",
      type: "gamepad",
      image: "assets/controls-steamdeck.svg",
      imageAlt: "Steam Deck gamepad control mapping",
      note: "Gamepad bindings stay active in every preset. Keyboard fallback: arrows + JKL, Coin 5 / Start 1.",
    },
    "keyboard-arrows": {
      label: "Arrows + ZXC",
      sublabel: "Left-hand actions",
      type: "keyboard",
      note: "Arrow keys move; Z X C and A S D handle the six arcade action buttons.",
    },
    "keyboard-wasd": {
      label: "WASD + JKL",
      sublabel: "Right-hand actions",
      type: "keyboard",
      note: "WASD moves; J K L and U I O handle the six arcade action buttons.",
    },
    "keyboard-default": {
      label: "Arrows + JKL",
      sublabel: "Classic layout",
      type: "keyboard",
      note: "A familiar arcade layout: arrows move, J K L and U I O fire.",
    },
  };

  function getPresetMeta(name) {
    const id = normalizePresetName(name);
    return Object.assign({ id }, PRESET_META[id]);
  }

  function getActionKeys(name) {
    const id = normalizePresetName(name);
    return (KEYS_BY_PRESET[id] || KEYS_BY_PRESET.gamepad).slice(0, 6);
  }

  function getMovementKeys(name) {
    const id = normalizePresetName(name);
    if (id === "keyboard-wasd") {
      return [
        { key: "w", label: "W" },
        { key: "a", label: "A" },
        { key: "s", label: "S" },
        { key: "d", label: "D" },
      ];
    }
    return [
      { key: "up arrow", label: "↑" },
      { key: "down arrow", label: "↓" },
      { key: "left arrow", label: "←" },
      { key: "right arrow", label: "→" },
    ];
  }

  function getKeyboardVisualMap(name) {
    const id = normalizePresetName(name);
    if (id === "gamepad") return {};
    const map = {};
    const isWasd = id === "keyboard-wasd";
    const movementCodes = isWasd
      ? ["KeyW", "KeyA", "KeyS", "KeyD"]
      : ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
    const movementLabels = ["Up", "Down", "Left", "Right"];
    movementCodes.forEach((code, i) => { map[code] = movementLabels[i]; });
    const actionCodes = id === "keyboard-arrows"
      ? ["KeyZ", "KeyX", "KeyC", "KeyA", "KeyS", "KeyD"]
      : ["KeyJ", "KeyK", "KeyL", "KeyU", "KeyI", "KeyO"];
    actionCodes.forEach((code, i) => { map[code] = `B${i + 1}`; });
    map.Digit5 = "Coin";
    map.Digit1 = "Start";
    return map;
  }

  function codeToKey(code) {
    const c = String(code || "");
    if (c.startsWith("Key") && c.length === 4) return c.slice(3).toLowerCase();
    if (c.startsWith("Digit") && c.length === 6) return c.slice(5);
    const arrows = { ArrowUp: "up arrow", ArrowDown: "down arrow", ArrowLeft: "left arrow", ArrowRight: "right arrow" };
    if (arrows[c]) return arrows[c];
    if (c === "Space") return "space";
    if (c === "Enter") return "enter";
    return c.toLowerCase();
  }

  function normalizeEventKey(key) {
    const k = String(key || "").toLowerCase();
    const aliases = {
      arrowup: "up arrow",
      arrowdown: "down arrow",
      arrowleft: "left arrow",
      arrowright: "right arrow",
      " ": "space",
      spacebar: "space",
      esc: "escape",
    };
    return aliases[k] || k;
  }

  function readStoredPreset(storage) {
    if (!memoryDirty) {
      try {
        const value = storage && storage.getItem(STORAGE_KEY);
        if (value) memoryPreset = normalizePresetName(value);
      } catch (_) {
        // Storage can be blocked in private mode or by policy; keep the session value.
      }
    }
    return normalizePresetName(memoryPreset);
  }

  function writeStoredPreset(storage, name) {
    const normalized = normalizePresetName(name);
    memoryPreset = normalized;
    try {
      if (!storage) {
        memoryDirty = true;
        return false;
      }
      storage.setItem(STORAGE_KEY, normalized);
      memoryDirty = false;
      return true;
    } catch (_) {
      // Keep the choice in memory for this session even if persistence fails.
      memoryDirty = true;
      return false;
    }
  }

  function normalizeMappingClass(name) {
    return Object.prototype.hasOwnProperty.call(MAPPING_CLASSES, name) ? name : "fbneo-generic";
  }

  function getMappingTable(mappingClass) {
    return MAPPING_CLASSES[normalizeMappingClass(mappingClass)].slice();
  }

  function clearActionSlots(map) {
    // Clear all indices that can be used as action buttons so class remapping
    // never leaves a stale binding behind.
    const indices = [0, 1, 8, 9, 10, 11, 12, 13, 14, 15];
    for (const idx of indices) {
      if (!map[idx]) map[idx] = { value: "" };
      map[idx].value = "";
      // Preserve value2 only as a placeholder; will be overwritten for mapped buttons.
      delete map[idx].value2;
    }
  }

  function applyActionMapping(map, presetName, mappingClass) {
    const preset = normalizePresetName(presetName);
    const cls = normalizeMappingClass(mappingClass);
    const table = getMappingTable(cls);
    const keys = KEYS_BY_PRESET[preset] || KEYS_BY_PRESET["gamepad"];
    clearActionSlots(map);
    // Keep keyboard bindings unique: action keys must never double as stick keys.
    for (const idx of [20, 21, 22, 23]) {
      if (!map[idx]) map[idx] = {};
      map[idx].value = "";
    }
    for (let logical = 1; logical <= 10; logical++) {
      const ejsIndex = table[logical - 1];
      const pad = PAD_BY_LOGICAL[logical];
      if (ejsIndex === undefined || !pad) continue;
      if (!map[ejsIndex]) map[ejsIndex] = { value: "" };
      map[ejsIndex].value = keys[logical - 1] || "";
      map[ejsIndex].value2 = pad.id;
    }
    return map;
  }

  function getControlsForPreset(name, mappingClass) {
    const key = normalizePresetName(name);
    const p1 = PRESETS[key]();
    // Default to generic for backward compat; callers can pass a per-game class.
    const cls = normalizeMappingClass(mappingClass || "fbneo-generic");
    applyActionMapping(p1, key, cls);
    // EJS_defaultControls structure: players 0-3
    return {
      0: p1,
      1: {},
      2: {},
      3: {},
    };
  }

  function buildActionBindings({ mappingClass, presetName, labels, buttons }) {
    const cls = normalizeMappingClass(mappingClass || "fbneo-generic");
    const preset = normalizePresetName(presetName);
    const table = getMappingTable(cls);
    const keys = KEYS_BY_PRESET[preset] || KEYS_BY_PRESET["gamepad"];
    const count = typeof buttons === "number" && buttons >= 0 ? Math.min(buttons, 10) : 0;
    const out = [];
    for (let i = 1; i <= count; i++) {
      const pad = PAD_BY_LOGICAL[i] || { id: "", label: "?" };
      const ejsIndex = table[i - 1];
      const label = (labels && labels[i - 1]) ? String(labels[i - 1]) : "";
      out.push({
        buttonNum: i,
        ejsIndex,
        key: keys[i - 1] || "",
        padId: pad.id,
        padLabel: pad.label,
        label: label || `Button ${i}`,
        labelIsGeneric: !(label && String(label).trim()),
      });
    }
    return out;
  }

  // Human-readable labels for the UI (kept in sync with actual mapping).
  function getPresetUi(presetName) {
    const key = normalizePresetName(presetName);
    const common = {
      coinKey: "5",
      startKey: "1",
    };
    if (key === "keyboard-arrows") {
      return Object.assign(common, {
        moveHtml: `<kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd>`,
        buttonsHtml: `<kbd>Z</kbd> <kbd>X</kbd> <kbd>C</kbd> <span class="muted">(Buttons 1–3)</span> <span class="muted">·</span> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> <span class="muted">(Buttons 4–6)</span>`,
        coinHtml: `<kbd>5</kbd> <span class="muted">Coin</span> <span class="muted">·</span> <kbd>1</kbd> <span class="muted">Start</span>`,
      });
    }
    if (key === "keyboard-wasd") {
      return Object.assign(common, {
        moveHtml: `<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>`,
        buttonsHtml: `<kbd>J</kbd> <kbd>K</kbd> <kbd>L</kbd> <span class="muted">(Buttons 1–3)</span> <span class="muted">·</span> <kbd>U</kbd> <kbd>I</kbd> <kbd>O</kbd> <span class="muted">(Buttons 4–6)</span>`,
        coinHtml: `<kbd>5</kbd> <span class="muted">Coin</span> <span class="muted">·</span> <kbd>1</kbd> <span class="muted">Start</span>`,
      });
    }
    // keyboard-default and gamepad keyboard fallback
    return Object.assign(common, {
      moveHtml: `<kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd>`,
      buttonsHtml: `<kbd>J</kbd> <kbd>K</kbd> <kbd>L</kbd> <span class="muted">(Buttons 1–3)</span> <span class="muted">·</span> <kbd>U</kbd> <kbd>I</kbd> <kbd>O</kbd> <span class="muted">(Buttons 4–6)</span>`,
      coinHtml: `<kbd>5</kbd> <span class="muted">Coin</span> <span class="muted">·</span> <kbd>1</kbd> <span class="muted">Start</span>`,
    });
  }

  function getCoinStartForPreset(name) {
    const key = normalizePresetName(name);
    // All keyboard presets use 5/1; gamepad preset uses gamepad Select/Start but we show keyboard hint too.
    if (key === "gamepad") return { coin: "Select", start: "Start", coinKey: "5", startKey: "1" };
    return { coin: "Coin (5)", start: "Start (1)", coinKey: "5", startKey: "1" };
  }

  const api = {
    PRESETS: Object.keys(PRESETS),
    PRESET_ORDER: PRESET_ORDER.slice(),
    PRESET_META,
    MAPPING_CLASSES: Object.keys(MAPPING_CLASSES),
    STORAGE_KEY,
    normalizePresetName,
    normalizeMappingClass,
    getMappingTable,
    getControlsForPreset,
    buildActionBindings,
    getPresetMeta,
    getActionKeys,
    getMovementKeys,
    getKeyboardVisualMap,
    codeToKey,
    normalizeEventKey,
    readStoredPreset,
    writeStoredPreset,
    getPresetUi,
    getCoinStartForPreset,
    // exposed for tests
    _cloneDefaults: cloneDefaults,
    _applyActionMapping: applyActionMapping,
  };

  if (typeof window !== "undefined") window.WWWMAMEControls = api;
  if (typeof globalThis !== "undefined") globalThis.WWWMAMEControls = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
