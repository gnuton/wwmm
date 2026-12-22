(() => {
  "use strict";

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
    "keyboard-companion-wasd":   ["q","e","r","v","b","n","","","",""],
    "keyboard-companion-arrows": ["q","e","r","v","b","n","","","",""],
    "keyboard-companion-ijkl":   ["q","e","r","u","o","p","","","",""],
    "keyboard-trackball":        ["f1","f2","f3","f4","f5","f6","","","",""],
  };

  const MOVEMENT_BY_PRESET = {
    "gamepad":          { label: "D-Pad / Left Stick", keys: ["↑","↓","←","→"], directions: { up: "↑", down: "↓", left: "←", right: "→" }, input: "pad" },
    "keyboard-default": { label: "Arrow keys", keys: ["↑","↓","←","→"], directions: { up: "↑", down: "↓", left: "←", right: "→" }, input: "key" },
    "keyboard-wasd":    { label: "WASD", keys: ["W","A","S","D"], directions: { up: "W", left: "A", down: "S", right: "D" }, input: "key" },
    "keyboard-arrows":  { label: "Arrow keys", keys: ["↑","↓","←","→"], directions: { up: "↑", down: "↓", left: "←", right: "→" }, input: "key" },
    "keyboard-companion-wasd":   { label: "WASD (companion)", keys: ["W","A","S","D"], directions: { up: "W", left: "A", down: "S", right: "D" }, input: "key" },
    "keyboard-companion-arrows": { label: "Arrow keys (companion)", keys: ["↑","↓","←","→"], directions: { up: "↑", down: "↓", left: "←", right: "→" }, input: "key" },
    "keyboard-companion-ijkl":   { label: "IJKL (companion)", keys: ["I","J","K","L"], directions: { up: "I", left: "J", down: "K", right: "L" }, input: "key" },
    "keyboard-trackball":        { label: "Mouse / trackball", keys: [], directions: {}, input: "pointer" },
  };

  const ARROW_KEY_VALUES = { "↑": "up arrow", "↓": "down arrow", "←": "left arrow", "→": "right arrow" };
  const PAD_LABEL_BY_RAW = {
    0: "A", 1: "B", 2: "X", 3: "Y", 4: "L1", 5: "R1",
    6: "L2", 7: "R2", 8: "Select", 9: "Start", 10: "L3", 11: "R3",
  };

  function normalizeKeyEvent(event, opts) {
    const e = event || {};
    const release = !!(opts && opts.release);
    if (!release && (e.isComposing || e.ctrlKey || e.metaKey || e.altKey)) return null;
    const code = String(e.code || "");
    if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
    if (/^Digit[0-9]$/.test(code)) return code.slice(5);
    if (code === "ArrowUp") return "up arrow";
    if (code === "ArrowDown") return "down arrow";
    if (code === "ArrowLeft") return "left arrow";
    if (code === "ArrowRight") return "right arrow";
    if (code === "Space") return "space";
    const key = String(e.key || "").toLowerCase();
    const aliases = {
      arrowup: "up arrow", arrowdown: "down arrow", arrowleft: "left arrow", arrowright: "right arrow",
      " ": "space", esc: "escape",
    };
    return aliases[key] || key;
  }

  function directionEventKey(value) {
    const v = String(value || "");
    if (ARROW_KEY_VALUES[v]) return ARROW_KEY_VALUES[v];
    if (v === "ArrowUp") return "up arrow";
    if (v === "ArrowDown") return "down arrow";
    if (v === "ArrowLeft") return "left arrow";
    if (v === "ArrowRight") return "right arrow";
    return v.toLowerCase();
  }

  function getInputTargets(model) {
    const actions = new Map();
    const actionBindings = (model && model.actionBindings) || [];
    for (const b of actionBindings) {
      if (!b || !b.key) continue;
      actions.set(String(b.key).toLowerCase(), b);
    }
    const directions = new Map();
    const movement = (model && model.movement) || {};
    const allowKeyboardDirections = movement.input !== "pad" && movement.input !== "touch" && movement.input !== "pointer";
    const dirs = allowKeyboardDirections ? (movement.directions || {}) : {};
    for (const name of ["up", "down", "left", "right"]) {
      if (dirs[name]) directions.set(directionEventKey(dirs[name]), name);
    }
    return { actions, directions };
  }

  function resolveKeyInput(model, event, opts) {
    const key = normalizeKeyEvent(event, opts);
    if (!key) return null;
    const targets = getInputTargets(model);
    const direction = targets.directions.get(key) || null;
    const button = targets.actions.get(key) || null;
    if (!direction && !button) return null;
    return {
      key,
      direction,
      button,
      preventDefault: direction === "up" || direction === "down" || direction === "left" || direction === "right"
        ? key.endsWith(" arrow")
        : false,
    };
  }

  function selectGamepad(pads) {
    const list = Array.from(pads || []).filter((p) => p
      && p.connected !== false
      && !/virtual[^a-z0-9]*(?:tv[^a-z0-9]*)?remote|smart[^a-z0-9]*remote|webos[^a-z0-9]*remote/i.test(String(p.id || "")));
    return list.find((p) => p.mapping === "standard") || list[0] || null;
  }

  function getGamepadState(pad) {
    const buttons = new Set();
    const directions = new Set();
    if (!pad) return { buttons, directions };
    for (const [idx, label] of Object.entries(PAD_LABEL_BY_RAW)) {
      const b = pad.buttons && pad.buttons[Number(idx)];
      if (!b) continue;
      if (b.pressed || Number(b.value) > 0.5) buttons.add(label);
    }
    const b = pad.buttons || [];
    if (b[12] && b[12].pressed) directions.add("up");
    if (b[13] && b[13].pressed) directions.add("down");
    if (b[14] && b[14].pressed) directions.add("left");
    if (b[15] && b[15].pressed) directions.add("right");
    const axes = pad.axes || [];
    const x = Number(axes[0] || 0);
    const y = Number(axes[1] || 0);
    if (x < -0.5) directions.add("left");
    if (x > 0.5) directions.add("right");
    if (y < -0.5) directions.add("up");
    if (y > 0.5) directions.add("down");
    return { buttons, directions };
  }

  const PRIMARY_CONTROL_OVERRIDES = {
    centiped: "trackball",
    gtmr: "dial",       // wheel/pedal shown as special; primary dial/wheel
    outrun: "pedal",    // pedal/paddle; rendered as pedal
    opwolf: "lightgun",
    ikari: "joystick",
    qbert: "joystick",
    "88games": "only_buttons",
    mole: "only_buttons",
  };

  function normalizePresetName(name) {
    const n = String(name || "gamepad");
    return Object.prototype.hasOwnProperty.call(KEYS_BY_PRESET, n) ? n : "gamepad";
  }

  function normalizeMappingClass(name) {
    const n = String(name || "fbneo-generic");
    return Object.prototype.hasOwnProperty.call(MAPPING_CLASSES, n) ? n : "fbneo-generic";
  }

  function getMappingTable(mappingClass) {
    return MAPPING_CLASSES[normalizeMappingClass(mappingClass)].slice();
  }

  function parseButtons(value) {
    if (value === null || value === undefined || value === "") return null;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) return null;
    return Math.floor(n);
  }

  function parsePlayers(value) {
    if (value === null || value === undefined || value === "") return null;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 1) return null;
    return Math.floor(n);
  }

  function parseControlTypes(inputControls) {
    const raw = String(inputControls || "");
    if (!raw.trim()) return [];
    // e.g. "joystick (8-way)" / "dial" / "joystick (8-way),joystick (8-way)"
    const parts = raw.split(",").map((s) => s.trim()).filter(Boolean);
    const types = [];
    for (const p of parts) {
      const m = p.match(/^([a-z_ -]+)\s*(?:\(([^)]*)\))?$/i);
      const type = (m ? m[1] : p).trim().toLowerCase().replace(/\s+/g, "_");
      const detail = m && m[2] ? m[2].trim().toLowerCase() : "";
      if (!type) continue;
      types.push({ type, detail, raw: p });
    }
    // dedupe by type+detail preserving order
    const seen = new Set();
    const out = [];
    for (const t of types) {
      const k = t.type + "|" + t.detail;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(t);
    }
    return out;
  }

  function pickPrimaryControl(controlTypes, gameId) {
    const id = String(gameId || "").toLowerCase();
    if (Object.prototype.hasOwnProperty.call(PRIMARY_CONTROL_OVERRIDES, id)) {
      return PRIMARY_CONTROL_OVERRIDES[id];
    }
    const types = (controlTypes || []).map((t) => t.type);
    if (!types.length) return "unknown";
    if (types.includes("only_buttons")) return "only_buttons";
    // Prefer an actual directional/aiming control over pedal.
    const priority = ["joystick", "dial", "paddle", "trackball", "lightgun", "positional", "mouse", "pedal", "stick", "only_buttons"];
    for (const p of priority) {
      if (types.includes(p)) return p;
    }
    return types[0];
  }

  function parseLabels(buttonsColors) {
    const raw = String(buttonsColors || "").trim();
    if (!raw) return [];
    // Format: "P1_BUTTON1:Red:Fire;P1_BUTTON2:Blue:Bomb;..."
    const parts = raw.split(";").map((s) => s.trim()).filter(Boolean);
    const labels = [];
    for (const part of parts) {
      const m = part.match(/^P1_BUTTON(\d+):(.*)$/i);
      if (!m) continue;
      const n = Number(m[1]);
      const rest = m[2] || "";
      // rest is "Color:Label" or "Color:" or "Color:Label:Extra" (rare)
      // color is first segment, label is remaining joined by ':'
      const segs = rest.split(":");
      const color = (segs.shift() || "").trim();
      const label = segs.join(":").trim();
      labels[n - 1] = { color, label };
    }
    // compact holes
    const out = [];
    for (let i = 0; i < labels.length; i++) {
      out.push(labels[i] || { color: "", label: "" });
    }
    return out;
  }

  function deriveMappingClass({ labels, controlTypes, override, gameId }) {
    if (override && MAPPING_CLASSES[override]) {
      return { mappingClass: override, source: "override", confidence: "high" };
    }
    const list = Array.isArray(labels) ? labels.map((x) => String((x && x.label) || "").toLowerCase()) : [];
    const punch = list.filter((l) => /\bpunch\b/.test(l)).length;
    const kick = list.filter((l) => /\bkick\b/.test(l)).length;
    if (punch === 3 && kick === 3) {
      return { mappingClass: "fbneo-street-fighter", source: "derived", confidence: "high" };
    }
    // Known special/neogeo layouts: keep generic but low confidence.
    const id = String(gameId || "").toLowerCase();
    const neogeoLike = /^(mslug|kof|samsho|aof|fatfury|lastblad|garou|whp|shocktro|breakers|gowcaizr|bangbead|wakuwak7|ninjamas|pulstar|blazstar|rbff|kizuna|neodrift|goalx3|marukodq|minasan|quizdais)/.test(id);
    if (neogeoLike) {
      return { mappingClass: "fbneo-generic", source: "default", confidence: "medium" };
    }
    return { mappingClass: "fbneo-generic", source: "default", confidence: "low" };
  }

  function normalizeAdbResult(raw, gameId) {
    // raw is the result object for one game (or the whole response result[0])
    const r = raw || {};
    const id = String(gameId || r.game_name || "").toLowerCase();
    const buttons = parseButtons(r.input_buttons);
    const controlTypes = parseControlTypes(r.input_controls);
    const labelObjs = parseLabels(r.buttons_colors);
    const labels = labelObjs.map((o) => o.label);
    const colors = labelObjs.map((o) => o.color);
    const players = parsePlayers(r.input_players) ?? parsePlayers(r.players);
    const ways = (() => {
      for (const ct of controlTypes) {
        const m = (ct.detail || "").match(/(\d+)\s*-?\s*way/);
        if (m) return Number(m[1]);
        if (/diagonal/i.test(ct.detail)) return 4;
      }
      return null;
    })();
    const primaryControl = pickPrimaryControl(controlTypes, id);
    const mapping = deriveMappingClass({ labels: labelObjs, controlTypes, gameId: id });
    const hasLabels = labels.some((l) => String(l || "").trim().length > 0);
    return {
      id,
      buttons, // number or null
      players,
      controlTypes: controlTypes.map((t) => ({ type: t.type, detail: t.detail })),
      primaryControl,
      ways,
      labels: labels.slice(0, buttons == null ? labels.length : Math.max(buttons, labels.length)),
      colors: colors.slice(0, buttons == null ? colors.length : Math.max(buttons, colors.length)),
      mappingClass: mapping.mappingClass,
      mappingClassSource: mapping.source,
      labelsSource: hasLabels ? "adb" : "none",
      confidence: mapping.confidence,
    };
  }

  const MAME_CONTROL_TYPES = {
    joy: "joystick",
    stick: "joystick",
    doublejoy: "joystick",
    paddle: "paddle",
    dial: "dial",
    trackball: "trackball",
    lightgun: "lightgun",
    positional: "positional",
    mouse: "mouse",
    pedal: "pedal",
    keypad: "keypad",
    keyboard: "keyboard",
    button: "only_buttons",
    only_buttons: "only_buttons",
    gambling: "gambling",
  };

  function normalizeMameResult(machine, gameId) {
    const m = machine || {};
    const id = String(gameId || m.name || "").toLowerCase();
    const input = m.input || {};
    const rawControls = Array.isArray(m.controls) ? m.controls : [];
    const p1Controls = rawControls.filter((c) => String(c.player || "1") === "1");
    const sourceControls = p1Controls.length ? p1Controls : rawControls;

    const buttonValues = sourceControls
      .map((c) => parseButtons(c.buttons))
      .filter((n) => n !== null);
    let buttons = buttonValues.length ? Math.max(...buttonValues) : null;
    if (buttons === null && (rawControls.length || input.players)) buttons = 0;

    const players = parsePlayers(input.players);
    const controlTypes = [];
    const seen = new Set();
    for (const c of rawControls) {
      const raw = String(c.type || "").trim().toLowerCase();
      const type = MAME_CONTROL_TYPES[raw] || raw.replace(/\s+/g, "_");
      if (!type) continue;
      const ways = parseButtons(c.ways) || parseButtons(c.ways2);
      const detail = type === "joystick"
        ? (raw === "doublejoy" ? "twin-stick" : (ways ? `${ways}-way` : ""))
        : "";
      const key = `${type}|${detail}`;
      if (seen.has(key)) continue;
      seen.add(key);
      controlTypes.push({ type, detail });
    }

    const ways = sourceControls.reduce((best, c) => {
      const w = parseButtons(c.ways) || parseButtons(c.ways2) || 0;
      return w > best ? w : best;
    }, 0) || null;

    const primaryControl = pickPrimaryControl(controlTypes, id);
    const mapping = deriveMappingClass({ labels: [], controlTypes, gameId: id });

    return {
      id,
      buttons,
      players,
      controlTypes,
      primaryControl,
      ways,
      labels: [],
      colors: [],
      mappingClass: mapping.mappingClass,
      mappingClassSource: mapping.source,
      labelsSource: "none",
      confidence: controlTypes.length ? "high" : "low",
      source: "mame",
    };
  }

  function mergeControls(base, override) {
    if (!override) return base;
    const out = Object.assign({}, base || {});
    for (const k of Object.keys(override)) {
      if (override[k] !== undefined) out[k] = override[k];
    }
    if (Array.isArray(override.labels)) out.labels = override.labels.slice();
    if (Array.isArray(override.colors)) out.colors = override.colors.slice();
    if (Array.isArray(override.controlTypes)) out.controlTypes = override.controlTypes.slice();
    out.id = String(override.id || out.id || "").toLowerCase();
    return out;
  }

  function getButtonLabels(entry, count) {
    const n = typeof count === "number" && count >= 0 ? count : 0;
    const labels = Array.isArray(entry && entry.labels) ? entry.labels : [];
    const out = [];
    for (let i = 0; i < n; i++) {
      const raw = labels[i];
      const label = typeof raw === "string" ? raw.trim() : (raw && typeof raw.label === "string" ? raw.label.trim() : "");
      out.push(label);
    }
    return out;
  }

  function buildActionBindings({ mappingClass, presetName, labels, buttons }) {
    const cls = normalizeMappingClass(mappingClass);
    const preset = normalizePresetName(presetName);
    const table = getMappingTable(cls);
    const keys = KEYS_BY_PRESET[preset];
    const count = typeof buttons === "number" && buttons >= 0 ? Math.min(buttons, 10) : 0;
    const out = [];
    for (let i = 1; i <= count; i++) {
      const pad = PAD_BY_LOGICAL[i] || { id: "", label: "?" };
      const ejsIndex = table[i - 1];
      const label = (labels && labels[i - 1]) ? String(labels[i - 1]) : "";
      const labelText = label || `Button ${i}`;
      const generic = !(label && String(label).trim()) || /^button\s+\d+$/i.test(labelText);
      out.push({
        buttonNum: i,
        ejsIndex,
        key: keys[i - 1] || "",
        padId: pad.id,
        padLabel: pad.label,
        label: labelText,
        shortLabel: generic ? `B${i}` : shortActionLabel(labelText, i),
        labelIsGeneric: generic,
      });
    }
    return out;
  }

  function getMovementModel(entry, presetName) {
    const preset = normalizePresetName(presetName);
    const move = MOVEMENT_BY_PRESET[preset];
    const primary = (entry && entry.primaryControl) || "unknown";
    const types = Array.isArray(entry && entry.controlTypes) ? entry.controlTypes : [];
    const joystick = types.find((t) => t.type === "joystick");
    const twinStick = types.some((t) => /twin-stick/i.test(String(t.detail || "")));
    const ways = (entry && entry.ways) || (joystick && (() => { const m = String(joystick.detail||"").match(/(\d+)\s*-?\s*way/); return m?Number(m[1]):null; })()) || null;
    const diagonal = types.some((t) => /diagonal/.test(String(t.detail||"")));
    let kind = primary;
    let label = "Movement";
    let note = "";
    let icon = "joystick";
    if (primary === "joystick") {
      label = twinStick ? "Twin-stick joystick" : (ways === 4 ? "4-way joystick" : (ways === 8 ? "8-way joystick" : (diagonal ? "Diagonal joystick" : "Joystick")));
      note = move.label;
      icon = "joystick";
    } else if (primary === "dial") {
      label = "Dial / spinner";
      note = move.label + " (analog recommended)";
      icon = "dial";
    } else if (primary === "paddle" || primary === "pedal") {
      label = primary === "pedal" ? "Pedal / paddle" : "Paddle";
      note = move.label + " (analog recommended)";
      icon = "paddle";
    } else if (primary === "trackball") {
      label = "Trackball";
      note = "Mouse/analog control; keyboard fallback limited";
      icon = "trackball";
    } else if (primary === "lightgun") {
      label = "Lightgun / aim";
      note = "Mouse or lightgun recommended";
      icon = "lightgun";
    } else if (primary === "only_buttons") {
      label = "Buttons only";
      note = "No directional joystick";
      icon = "buttons";
    } else if (primary === "gambling") {
      label = "Gambling controls";
      note = "Buttons / keypad";
      icon = "buttons";
    } else if (primary === "unknown") {
      label = "Controls not verified";
      note = move.label + " (default; unverified)";
      icon = "unknown";
    } else {
      label = primary.replace(/_/g, " ");
      note = move.label;
      icon = "joystick";
    }
    return { kind, label, note, icon, keys: move.keys, directions: move.directions, input: move.input, moveLabel: move.label, ways, diagonal };
  }

  function buildDisplayModel({ game, controlsEntry, presetName }) {
    const preset = normalizePresetName(presetName);
    const gameId = String((game && game.id) || (controlsEntry && controlsEntry.id) || "").toLowerCase();
    const title = (game && game.title) || gameId || "Game";
    const entry = controlsEntry || null;
    const buttons = entry && typeof entry.buttons === "number" && entry.buttons >= 0 ? entry.buttons : null;
    const labels = getButtonLabels(entry, buttons == null ? 0 : buttons);
    const hasAnyRealLabel = labels.some((l) => l && l.trim() && !/^button\s+\d+$/i.test(l));
    const mappingClass = normalizeMappingClass(entry && entry.mappingClass || deriveMappingClass({ labels: (entry&&entry.labels)||[], controlTypes: (entry&&entry.controlTypes)||[], gameId }).mappingClass);
    const mappingConfidence = (entry && entry.confidence) || (entry ? "low" : "unknown");
    const movement = getMovementModel(entry, preset);
    const actionBindings = buttons == null ? [] : buildActionBindings({ mappingClass, presetName: preset, labels, buttons });
    const maxSockets = 6;
    const sockets = [];
    for (let i = 1; i <= maxSockets; i++) {
      const b = actionBindings.find((x) => x.buttonNum === i) || null;
      sockets.push({
        index: i,
        active: !!b,
        label: b ? b.label : "",
        key: b ? b.key : "",
        padLabel: b ? b.padLabel : "",
        shortLabel: b ? shortActionLabel(b.label, i) : "",
      });
    }
    const extraBindings = actionBindings.filter((b) => b.buttonNum > maxSockets);
    const state = !entry ? "unknown"
      : (buttons == null ? "unknown"
      : (buttons === 0 ? "zero"
      : (!hasAnyRealLabel && (entry.labelsSource === "none" || !entry.labels || entry.labels.length === 0) ? "generic-labels" : "known")));
    return {
      gameId,
      title,
      preset,
      state,
      buttons,
      players: entry && entry.players ? entry.players : null,
      mappingClass,
      mappingConfidence,
      primaryControl: (entry && entry.primaryControl) || "unknown",
      movement,
      sockets,
      extraBindings,
      extraCount: extraBindings.length,
      actionBindings,
      coinStart: { coinKey: "5", startKey: "1" },
      badges: buildBadges({ state, buttons, entry, movement, mappingConfidence, mappingClass }),
      notes: buildNotes({ state, entry, movement, mappingConfidence }),
    };
  }

  function launchLayoutLabel(layout) {
    const map = {
      "keyboard-default": "Arrows + JKL",
      "keyboard-wasd": "WASD + JKL",
      "keyboard-arrows": "Arrows + ZXC",
      "keyboard-companion-wasd": "WASD + QERVBN",
      "keyboard-companion-arrows": "Arrows + QERVBN",
      "keyboard-companion-ijkl": "IJKL + QERUOP",
      "keyboard-trackball": "Trackball buttons (F1–F6)",
    };
    const id = String(layout || "").trim().toLowerCase();
    return map[id] || map["keyboard-default"];
  }

  function launchMethodLabel(method) {
    switch (method) {
      case "gamepad": return "Controller";
      case "keyboard": return "Keyboard";
      case "trackball": return "Mouse / trackball";
      case "touch": return "Touchscreen";
      default: return "Unknown";
    }
  }

  function padLabelForId(value2) {
    const id = String(value2 || "").trim();
    if (!id) return "";
    if (id === "SELECT") return "Select";
    if (id === "START") return "Start";
    for (const pad of PAD_BY_LOGICAL) {
      if (pad && pad.id === id) return pad.label;
    }
    return id;
  }

  function directionGlyph(value) {
    const raw = String(value || "").trim().toLowerCase();
    if (raw === "up arrow") return "↑";
    if (raw === "down arrow") return "↓";
    if (raw === "left arrow") return "←";
    if (raw === "right arrow") return "→";
    return String(value || "").trim().toUpperCase();
  }

  function movementNoteSuffix(note) {
    const match = String(note || "").match(/\s*(\((?:analog recommended|default; unverified)\))\s*$/i);
    return match ? ` ${match[1]}` : "";
  }

  function launchMovementLabel(method, layout) {
    if (method === "gamepad") return "D-Pad / Left Stick";
    if (method === "touch") return "On-screen controls";
    if (method === "trackball") return "Mouse / trackball";
    if (method === "keyboard") {
      const id = String(layout || "keyboard-default").trim().toLowerCase();
      if (id === "keyboard-wasd") return "WASD";
      if (id === "keyboard-companion-wasd") return "WASD (companion)";
      if (id === "keyboard-companion-arrows") return "Arrow keys (companion)";
      if (id === "keyboard-companion-ijkl") return "IJKL (companion)";
      if (id === "keyboard-trackball") return "Mouse / trackball";
      return "Arrow keys";
    }
    return "";
  }

  /**
   * Overlay a built launch config's actual P1 EJS_defaultControls onto a base
   * display model so the How-to-play card and key tester show the exact
   * keyboard/pad bindings that EmulatorJS will receive.
   */
  function applyLaunchConfigToModel(baseModel, launchConfig) {
    const model = Object.assign({}, baseModel || {});
    if (!launchConfig || !launchConfig.controls) return model;
    const controls = launchConfig.controls[0] || {};
    const launchPlayers = Array.isArray(launchConfig.players) ? launchConfig.players : [];
    const p1 = launchPlayers[0] || null;
    const method = (p1 && p1.method)
      || (Array.isArray(launchConfig.assignments) && launchConfig.assignments[0] && launchConfig.assignments[0].method)
      || null;
    const mappingClass = normalizeMappingClass(launchConfig.mappingClass || model.mappingClass);
    const table = getMappingTable(mappingClass);
    const count = typeof model.buttons === "number" && model.buttons >= 0 ? Math.min(model.buttons, 10) : 0;
    const baseBindings = Array.isArray(model.actionBindings) ? model.actionBindings : [];
    const actionBindings = [];
    for (let logical = 1; logical <= count; logical += 1) {
      const base = baseBindings.find((b) => b && b.buttonNum === logical) || { buttonNum: logical, label: `Button ${logical}`, shortLabel: `B${logical}` };
      const ejsIndex = table[logical - 1];
      const cell = controls[ejsIndex] || {};
      const key = cell.value ? String(cell.value).trim() : "";
      const padId = cell.value2 ? String(cell.value2).trim() : "";
      const padLabel = padId ? padLabelForId(padId) : "";
      actionBindings.push(Object.assign({}, base, {
        ejsIndex,
        key,
        padId,
        padLabel,
      }));
    }
    const sockets = [];
    for (let i = 1; i <= 6; i += 1) {
      const b = actionBindings.find((entry) => entry.buttonNum === i) || null;
      sockets.push({
        index: i,
        active: !!b,
        label: b ? b.label : "",
        key: b ? b.key : "",
        padLabel: b ? b.padLabel : "",
        shortLabel: b ? b.shortLabel : "",
      });
    }
    const baseMove = Object.assign({}, model.movement || {});
    const p1Layout = (p1 && p1.layout) || launchConfig.keyboardLayout || "keyboard-default";
    const actualMoveLabel = launchMovementLabel(method, p1Layout);
    const rawMove = [4, 5, 6, 7].map((idx) => (controls[idx] && controls[idx].value ? String(controls[idx].value).trim() : ""));
    const [upVal, downVal, leftVal, rightVal] = rawMove;
    let movement;
    let showPad;
    let inputBadge;
    if (method === "gamepad" || method === "touch") {
      const touch = method === "touch";
      showPad = true;
      inputBadge = touch ? "touch" : "pad";
      movement = Object.assign({}, baseMove, {
        input: inputBadge,
        keys: [],
        directions: { up: "↑", down: "↓", left: "←", right: "→" },
        emptyKeys: touch ? "On-screen pad" : "D-Pad / stick",
        moveLabel: actualMoveLabel || (touch ? "On-screen controls" : "D-Pad / Left Stick"),
      });
    } else if (method === "trackball") {
      showPad = false;
      inputBadge = "pointer";
      movement = Object.assign({}, baseMove, {
        input: inputBadge,
        keys: [],
        directions: {},
        emptyKeys: "Mouse / trackball",
        moveLabel: actualMoveLabel || "Mouse / trackball",
      });
    } else {
      showPad = false;
      inputBadge = "key";
      const up = directionGlyph(upVal);
      const down = directionGlyph(downVal);
      const left = directionGlyph(leftVal);
      const right = directionGlyph(rightVal);
      const singleLetters = [upVal, leftVal, downVal, rightVal].every((v) => /^[a-z]$/i.test(v));
      const keys = singleLetters
        ? [up, left, down, right].filter(Boolean)
        : [up, down, left, right].filter(Boolean);
      movement = Object.assign({}, baseMove, {
        input: inputBadge,
        keys,
        directions: { up, down, left, right },
        emptyKeys: "Keyboard",
        moveLabel: actualMoveLabel || "Keyboard",
      });
    }
    if (actualMoveLabel) {
      const suffix = movementNoteSuffix(baseMove.note);
      movement.label = baseMove.label || actualMoveLabel;
      movement.gameLabel = baseMove.label || "";
      movement.inputLabel = actualMoveLabel;
      movement.moveLabel = actualMoveLabel;
      movement.note = actualMoveLabel + suffix;
    }
    const movementKeys = Array.isArray(movement.keys) ? movement.keys : [];
    const notes = Array.isArray(model.notes) ? model.notes.slice() : [];
    if (launchPlayers.length > 0) {
      const bits = launchPlayers.map((p) => {
        const num = p.player || (typeof p.index === "number" ? p.index + 1 : 1);
        const pMethod = p.method || "unknown";
        let text = `P${num}: ${launchMethodLabel(pMethod)}`;
        if (pMethod === "keyboard") {
          const layout = p.layout || launchConfig.keyboardLayout || "keyboard-default";
          text += ` (${launchLayoutLabel(layout)})`;
        }
        return text;
      });
      const extra = (launchConfig.trackball && launchConfig.trackball.enabled ? " · mouse capture on" : "")
        + (launchConfig.touch && launchConfig.touch.enabled ? " · on-screen touch pad" : "");
      if (bits.length > 1 || extra) notes.push(`Launch setup — ${bits.join(" · ")}${extra}.`);
    }
    const coinCell = controls[2] || {};
    const startCell = controls[3] || {};
    return Object.assign(model, {
      preset: method || model.preset,
      launchMethod: method,
      showPad,
      actionBindings,
      sockets,
      extraBindings: actionBindings.filter((b) => b.buttonNum > 6),
      extraCount: actionBindings.filter((b) => b.buttonNum > 6).length,
      movement: Object.assign({}, movement, { keys: movementKeys }),
      coinStart: {
        coinKey: coinCell.value ? String(coinCell.value).trim() : "",
        startKey: startCell.value ? String(startCell.value).trim() : "",
      },
      badges: Array.isArray(model.badges) ? model.badges.slice() : [],
      notes,
    });
  }

  function shortActionLabel(label, n) {
    const s = String(label || "").trim();
    if (!s) return `B${n}`;
    // Keep it short for the socket.
    const cleaned = s.replace(/\bbutton\b/ig, "").replace(/\s+/g, " ").trim();
    const words = cleaned.split(" ").filter(Boolean);
    if (!words.length) return `B${n}`;
    // Prefer initials for long multi-word labels.
    if (cleaned.length > 8 && words.length > 1) {
      const initials = words.slice(0, 3).map((w) => w[0]).join("").toUpperCase();
      if (initials.length >= 2) return initials;
    }
    return cleaned.length > 8 ? cleaned.slice(0, 8) : cleaned;
  }

  function buildBadges({ state, buttons, entry, movement, mappingConfidence, mappingClass }) {
    const out = [];
    if (state === "unknown") out.push({ text: "Controls not verified", tone: "warn" });
    else if (state === "zero") out.push({ text: "No action buttons", tone: "muted" });
    else if (typeof buttons === "number") out.push({ text: `${buttons} button${buttons === 1 ? "" : "s"}`, tone: "ok" });
    if (movement && movement.kind === "joystick" && movement.ways) out.push({ text: `${movement.ways}-way joystick`, tone: "muted" });
    else if (movement && movement.kind && movement.kind !== "unknown" && movement.kind !== "joystick") out.push({ text: movement.label, tone: "muted" });
    if (entry && entry.players) out.push({ text: `P${entry.players}`, tone: "muted" });
    if (mappingClass === "fbneo-street-fighter") out.push({ text: "SF layout", tone: "muted" });
    if (state !== "unknown" && mappingConfidence === "low") out.push({ text: "Default mapping; may differ", tone: "warn" });
    if (state === "generic-labels") out.push({ text: "Generic labels", tone: "warn" });
    return out;
  }

  function buildNotes({ state, entry, movement, mappingConfidence }) {
    const out = [];
    if (state === "unknown") out.push("Button count and labels unavailable. Showing default movement/coin/start only.");
    if (state === "generic-labels") out.push("Button count is known, but action labels are generic.");
    if (mappingConfidence === "low" && state !== "unknown") out.push("Mapping uses FBNeo default layout; some games may differ.");
    if (movement && (movement.kind === "dial" || movement.kind === "paddle" || movement.kind === "pedal" || movement.kind === "trackball" || movement.kind === "lightgun")) {
      out.push("Analog/mouse controls are recommended for this game.");
    }
    if (entry && entry.source === "adb") out.push("Control metadata: Arcade Database (build-time).");
    return out;
  }

  const api = {
    MAPPING_CLASSES,
    PAD_BY_LOGICAL,
    KEYS_BY_PRESET,
    MOVEMENT_BY_PRESET,
    PRIMARY_CONTROL_OVERRIDES,
    normalizePresetName,
    normalizeMappingClass,
    getMappingTable,
    parseButtons,
    parsePlayers,
    parseControlTypes,
    parseLabels,
    pickPrimaryControl,
    deriveMappingClass,
    normalizeAdbResult,
    normalizeMameResult,
    normalizeKeyEvent,
    directionEventKey,
    getInputTargets,
    resolveKeyInput,
    selectGamepad,
    getGamepadState,
    mergeControls,
    getButtonLabels,
    buildActionBindings,
    getMovementModel,
    buildDisplayModel,
    applyLaunchConfigToModel,
    launchMovementLabel,
    movementNoteSuffix,
    launchLayoutLabel,
    launchMethodLabel,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.GameControlsCore = api;
})();
