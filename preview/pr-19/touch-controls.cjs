(() => {
  "use strict";

  // Per-game touch (virtual gamepad) presets for EmulatorJS.
  // EmulatorJS reads window.EJS_VirtualGamepadSettings before loader.js runs;
  // a non-empty valid array fully replaces its built-in layout.

  const POINTER_CLASSES = Object.freeze(["trackball", "dial", "paddle", "pedal", "mouse"]);

  const BUTTON_POSITIONS = Object.freeze({
    1: [[40, 40]],
    2: [[12, 40], [68, 40]],
    3: [[8, 40], [44, 40], [80, 40]],
    4: [[12, 12], [68, 12], [12, 68], [68, 68]],
    6: [[8, 12], [44, 12], [80, 12], [8, 68], [44, 68], [80, 68]],
  });

  const FALLBACK_TABLE = [0, 8, 1, 9, 11, 10, 13, 12, 15, 14];

  function getCore() {
    if (typeof window !== "undefined" && window.GameControlsCore) return window.GameControlsCore;
    if (typeof globalThis !== "undefined" && globalThis.GameControlsCore) return globalThis.GameControlsCore;
    if (typeof require === "function") {
      try { return require("./game-controls-core.cjs"); } catch (_) { /* ignore */ }
    }
    return null;
  }

  function getMappingTable(mappingClass) {
    const core = getCore();
    if (core && typeof core.getMappingTable === "function") {
      try { return core.getMappingTable(mappingClass); } catch (_) { /* fall through */ }
    }
    return FALLBACK_TABLE.slice();
  }

  function shortLabel(label, n) {
    const s = String(label || "").trim();
    if (!s) return `B${n}`;
    const cleaned = s.replace(/\bbutton\b/ig, "").replace(/\s+/g, " ").trim();
    const words = cleaned.split(" ").filter(Boolean);
    if (!words.length) return `B${n}`;
    if (cleaned.length > 8 && words.length > 1) {
      const initials = words.slice(0, 3).map((w) => w[0]).join("").toUpperCase();
      if (initials.length >= 2) return initials;
    }
    return cleaned.length > 8 ? cleaned.slice(0, 8) : cleaned;
  }

  function isPointerControl(primaryControl) {
    return POINTER_CLASSES.includes(String(primaryControl || "").toLowerCase());
  }

  /**
   * Build a touch virtual-gamepad preset from a game's control metadata.
   * Returns { id, label, kind, buttons, primaryControl, mappingClass, settings }.
   */
  function getPreset(opts) {
    const o = opts && typeof opts === "object" ? opts : {};
    const mappingClass = String(o.mappingClass || "fbneo-generic");
    const primaryControl = String(o.primaryControl || "unknown").toLowerCase();
    const table = getMappingTable(mappingClass);
    const pointer = isPointerControl(primaryControl);
    const hasButtons = typeof o.buttons === "number" && Number.isFinite(o.buttons) && o.buttons >= 0;
    const totalButtons = hasButtons ? Math.floor(o.buttons) : 4;
    const labels = Array.isArray(o.labels) ? o.labels : [];

    let id;
    let kind;
    let shown;
    if (pointer) {
      id = "trackball";
      kind = "zone";
      shown = Math.min(totalButtons, 4);
    } else if (totalButtons >= 6 || mappingClass === "fbneo-street-fighter") {
      id = "six";
      kind = "dpad";
      shown = 6;
    } else {
      shown = Math.min(totalButtons, 4);
      id = `stick-${shown}`;
      kind = "dpad";
    }

    const settings = [];
    if (kind === "zone") {
      settings.push({
        type: "zone",
        id: "stick",
        location: "left",
        left: "50%",
        top: "50%",
        joystickInput: true,
        color: "red",
        inputValues: [16, 17, 18, 19],
      });
    } else {
      settings.push({
        type: "dpad",
        id: "dpad",
        location: "left",
        left: "50%",
        top: "50%",
        joystickInput: false,
        inputValues: [4, 5, 6, 7],
      });
    }

    const positions = BUTTON_POSITIONS[shown] || [];
    for (let logical = 1; logical <= shown; logical += 1) {
      const pos = positions[logical - 1] || [40, 40];
      const inputValue = table[logical - 1] !== undefined ? table[logical - 1] : logical - 1;
      const text = shortLabel(labels[logical - 1], logical);
      settings.push({
        type: "button",
        text,
        id: `b${logical}`,
        location: "right",
        left: pos[0],
        top: pos[1],
        bold: true,
        fontSize: 16,
        input_value: inputValue,
      });
    }

    // Coin/Start are always available on-screen for arcade games.
    settings.push({
      type: "button",
      text: "Coin",
      id: "coin",
      location: "center",
      left: -5,
      fontSize: 15,
      block: true,
      input_value: 2,
    });
    settings.push({
      type: "button",
      text: "Start",
      id: "start",
      location: "center",
      left: 60,
      fontSize: 15,
      block: true,
      input_value: 3,
    });

    let label;
    if (id === "trackball") label = `Analog stick + ${shown} button${shown === 1 ? "" : "s"} + Coin/Start`;
    else if (id === "six") label = "6-button arcade layout + Coin/Start";
    else if (shown === 0) label = "D-pad + Coin/Start";
    else label = `D-pad + ${shown} button${shown === 1 ? "" : "s"} + Coin/Start`;

    return {
      id,
      label,
      kind,
      buttons: shown,
      primaryControl,
      mappingClass,
      settings,
    };
  }

  const api = {
    POINTER_CLASSES,
    BUTTON_POSITIONS,
    isPointerControl,
    shortLabel,
    getMappingTable,
    getPreset,
  };

  if (typeof window !== "undefined") window.WWWMAMETouchControls = api;
  if (typeof globalThis !== "undefined") globalThis.WWWMAMETouchControls = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
