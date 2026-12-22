(() => {
  "use strict";

  // Device/platform detection and controller helpers for wwwmame.
  // Pure logic only: all inputs (UA, screen, media queries, gamepads) can be
  // injected so the module is testable in Node and safe in constrained browsers.

  const TRACKBALL_STORAGE_KEY = "wwwmame.mouseTrackball.v1";
  const TRACKBALL_PREFS = Object.freeze(["auto", "on", "off"]);
  // Arcade control classes where a mouse/trackball peripheral is a better
  // default than keyboard/gamepad when a fine pointer is available.
  const TRACKBALL_CLASSES = Object.freeze(["trackball", "dial", "paddle", "pedal", "mouse"]);

  const REMOTE_KEYCODES = Object.freeze({
    13: "Enter",
    37: "ArrowLeft",
    38: "ArrowUp",
    39: "ArrowRight",
    40: "ArrowDown",
    461: "Escape",   // LG webOS Back
    10009: "Escape", // Samsung Tizen Back
    29443: "Enter",  // legacy Samsung Orsay OK
  });

  const PAD_FAMILY_LABELS = Object.freeze({
    "steam-input": { coin: "View", start: "Menu" },
    xbox: { coin: "View", start: "Menu" },
    ps: { coin: "Share", start: "Options" },
    switch: { coin: "Minus", start: "Plus" },
    "8bitdo": { coin: "Select", start: "Start" },
    generic: { coin: "Select", start: "Start" },
  });

  function padList(pads) {
    if (!pads || (typeof pads !== "object" && typeof pads !== "function")) return [];
    const length = Number(pads.length);
    const out = [];
    if (Number.isFinite(length) && length > 0) {
      for (let i = 0; i < length; i += 1) {
        let pad = null;
        try { pad = pads[i]; } catch (_) { pad = null; }
        if (pad && typeof pad === "object") out.push(pad);
      }
      return out;
    }
    // Iterable fallback (e.g. arrays/iterators in tests).
    if (typeof pads[Symbol.iterator] === "function") {
      for (const pad of pads) if (pad && typeof pad === "object") out.push(pad);
    }
    return out;
  }

  function isVirtualRemoteId(id) {
    const value = String(id || "");
    if (!value) return false;
    return /virtual[^a-z0-9]*(?:tv[^a-z0-9]*)?remote|smart[^a-z0-9]*remote|webos[^a-z0-9]*remote/i.test(value);
  }

  function isVirtualRemote(pad) {
    return !!(pad && typeof pad === "object" && isVirtualRemoteId(pad.id));
  }

  function padFamily(id) {
    const value = String(id || "");
    if (/28de[-:\s]?11ff/i.test(value) || /Vendor:\s*28de\s+Product:\s*11ff/i.test(value)) return "steam-input";
    if (/045e/i.test(value) || /\bxbox\b|\bxinput\b/i.test(value)) return "xbox";
    if (/054c/i.test(value) || /dualshock|dualsense|playstation|wireless controller/i.test(value)) return "ps";
    if (/057e/i.test(value) || /pro controller|joy-?con|nintendo/i.test(value)) return "switch";
    if (/2dc8/i.test(value) || /8bitdo/i.test(value)) return "8bitdo";
    return "generic";
  }

  function padFamilyLabel(pad) {
    const family = padFamily(pad && pad.id);
    const labels = PAD_FAMILY_LABELS[family] || PAD_FAMILY_LABELS.generic;
    return { family, coin: labels.coin, start: labels.start };
  }

  function padIssue(pad) {
    if (!pad || typeof pad !== "object") return "no-pad";
    if (isVirtualRemote(pad)) return "virtual-remote";
    if (pad.mapping !== "standard") return "non-standard";
    return null;
  }

  function padIssueText(issue) {
    switch (issue) {
      case "no-pad":
        return "No gamepad detected. Press any button on the controller to wake it up.";
      case "virtual-remote":
        return "Ignored a TV virtual remote device; pair a gamepad and press a button.";
      case "non-standard":
        return "This controller reports a non-standard button layout. Put it in X-input mode or remap controls in the EmulatorJS menu.";
      default:
        return "";
    }
  }

  /**
   * Return all connected, usable gamepads: ignores disconnected entries and
   * webOS-style virtual TV remotes, tolerates sparse arrays/non-arrays.
   */
  function getConnectedPads(pads) {
    return padList(pads).filter((pad) => pad.connected !== false && !isVirtualRemote(pad));
  }

  function countConnectedPads(pads) {
    return getConnectedPads(pads).length;
  }

  /**
   * Pick the best connected gamepad: skip webOS-style virtual remotes, prefer
   * standard-mapped pads, otherwise fall back to the first connected pad.
   * Sparse arrays (gamepads[i] === undefined) are handled safely.
   */
  function selectPad(pads) {
    const list = getConnectedPads(pads);
    return list.find((pad) => pad.mapping === "standard") || list[0] || null;
  }

  function normalizeRemoteKey(eventLike) {
    if (!eventLike || typeof eventLike !== "object") return null;
    const code = typeof eventLike.code === "string" ? eventLike.code : "";
    const key = typeof eventLike.key === "string" ? eventLike.key : "";
    if (key === "GoBack" || key === "BrowserBack" || key === "XF86Back" || key === "Back") {
      return { key: "Escape", code: "Escape" };
    }
    if (key === "MediaPlayPause") return null;
    const rawKeyCode = Number(eventLike.keyCode);
    const keyCode = Number.isFinite(rawKeyCode) && rawKeyCode > 0 ? rawKeyCode : Number(eventLike.which);
    if (Number.isFinite(keyCode) && REMOTE_KEYCODES[keyCode]) {
      const mapped = REMOTE_KEYCODES[keyCode];
      return { key: mapped, code: mapped };
    }
    // Legacy TV engines may send vendor key strings with no useful code/key.
    if (!code && !key) return null;
    return null;
  }

  function isBackEvent(eventLike) {
    if (!eventLike || typeof eventLike !== "object") return false;
    const key = typeof eventLike.key === "string" ? eventLike.key : "";
    if (key === "Escape" || key === "Esc" || key === "GoBack" || key === "BrowserBack" || key === "XF86Back" || key === "Back") {
      return true;
    }
    const mapped = normalizeRemoteKey(eventLike);
    return !!(mapped && mapped.key === "Escape");
  }

  function mediaMatches(media, query) {
    if (typeof media !== "function") return false;
    try { return !!media(query); } catch (_) { return false; }
  }

  function detect(env) {
    const e = env && typeof env === "object" ? env : {};
    const ua = String(e.userAgent || "");
    const screen = e.screen && typeof e.screen === "object" ? e.screen : {};
    const sw = Number(screen.width) || 0;
    const sh = Number(screen.height) || 0;
    const maxTouchPoints = Number.isFinite(e.maxTouchPoints) ? Number(e.maxTouchPoints) : 0;
    const coarse = e.coarsePointer !== undefined
      ? !!e.coarsePointer
      : mediaMatches(e.media, "(any-pointer: coarse)");
    const fine = e.finePointer !== undefined
      ? !!e.finePointer
      : mediaMatches(e.media, "(pointer: fine)");
    const touch = e.touch !== undefined ? !!e.touch : (maxTouchPoints > 0 || coarse);
    const pads = getConnectedPads(e.pads);
    const primaryPad = selectPad(pads);
    const valvePad = pads.some((pad) => padFamily(pad.id) === "steam-input");
    const linux = /Linux|X11/i.test(ua);

    const isWebos = /Web0S|webOS|LG Browser/i.test(ua);
    const isTizen = /Tizen|SMART-TV/i.test(ua) && !isWebos;
    const isFireTv = /\bAFT[A-Z0-9]+\b/.test(ua) || /Silk\//i.test(ua);
    const isAndroidTv = !isFireTv && /Android TV|Google TV|BRAVIA|SmartTV/i.test(ua);
    const isDeckScreen = (sw === 1280 && sh === 800)
      || (sw === 800 && sh === 1280)
      || (sw === 1024 && sh === 640)
      || (sw === 640 && sh === 1024);
    const isSteamDeck = !isWebos && !isTizen && linux && valvePad && isDeckScreen;

    const coarseOnly = coarse && !fine;
    const mobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    const tablet = mobileUa && /iPad|Tablet/i.test(ua) || Math.min(sw, sh) >= 600;
    const isPhoneOrTablet = !isWebos && !isTizen && !isFireTv && !isAndroidTv
      && !isSteamDeck && (coarseOnly || (mobileUa && touch));

    let platform = "pc";
    if (isWebos) platform = "webos";
    else if (isTizen) platform = "tizen";
    else if (isFireTv) platform = "firetv";
    else if (isAndroidTv) platform = "androidtv";
    else if (isSteamDeck) platform = "steamdeck";
    else if (isPhoneOrTablet) platform = tablet ? "tablet" : "phone";

    const isTV = platform === "webos" || platform === "tizen" || platform === "firetv" || platform === "androidtv";
    const hasFinePointer = fine || (!touch && !coarse && !isTV);
    const hasCoarsePointer = coarse || (touch && maxTouchPoints > 0);

    let inputMode = "keyboard";
    if (isPhoneOrTablet) inputMode = "touch";
    else if (isTV) inputMode = "remote";
    else if (primaryPad && primaryPad.mapping === "standard") inputMode = "gamepad";
    else if (coarseOnly) inputMode = "touch";

    return {
      platform,
      isTV,
      isTouchPrimary: isPhoneOrTablet,
      inputMode,
      hasCoarsePointer,
      hasFinePointer,
      hasTouch: touch,
      maxTouchPoints,
      pads: pads.slice(),
      pad: primaryPad,
      padFamily: primaryPad ? padFamily(primaryPad.id) : null,
      padIssue: primaryPad ? padIssue(primaryPad) : null,
    };
  }

  function detectBrowser() {
    try {
      const nav = typeof navigator !== "undefined" ? navigator : null;
      const scr = typeof screen !== "undefined" ? screen : null;
      let pads = [];
      try { pads = nav && typeof nav.getGamepads === "function" ? nav.getGamepads() : []; } catch (_) { pads = []; }
      const media = typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? (q) => window.matchMedia(q).matches
        : null;
      return detect({
        userAgent: nav ? nav.userAgent : "",
        maxTouchPoints: nav ? nav.maxTouchPoints : 0,
        screen: scr ? { width: scr.width, height: scr.height } : null,
        pads,
        media,
      });
    } catch (_) {
      return detect({});
    }
  }

  function normalizeTrackballPref(value) {
    return TRACKBALL_PREFS.includes(value) ? value : "auto";
  }

  function getTrackballPreference(storage) {
    try {
      if (storage && typeof storage.getItem === "function") {
        return normalizeTrackballPref(storage.getItem(TRACKBALL_STORAGE_KEY));
      }
    } catch (_) { /* storage blocked */ }
    return "auto";
  }

  function setTrackballPreference(storage, value) {
    const pref = normalizeTrackballPref(value);
    try {
      if (storage && typeof storage.setItem === "function") {
        storage.setItem(TRACKBALL_STORAGE_KEY, pref);
        return pref;
      }
    } catch (_) { /* storage blocked */ }
    return pref;
  }

  function shouldEnableMouseTrackball(opts) {
    const o = opts && typeof opts === "object" ? opts : {};
    const pref = normalizeTrackballPref(o.preference);
    if (pref === "on") return true;
    if (pref === "off") return false;
    if (!o.hasFinePointer) return false;
    const control = String(o.primaryControl || "").toLowerCase();
    return TRACKBALL_CLASSES.includes(control);
  }

  function getCoinStartLabels(env) {
    let info = env;
    if (!info || typeof info !== "object" || !("isTouchPrimary" in info || "platform" in info || "padFamily" in info)) {
      if (info && typeof info === "object" && ("userAgent" in info || "pads" in info || "media" in info || "coarsePointer" in info)) {
        info = detect(info);
      } else {
        info = detectBrowser();
      }
    }
    if (info.isTouchPrimary) return { coin: "Coin", start: "Start", family: "touch" };
    if (info.padFamily) {
      const labels = PAD_FAMILY_LABELS[info.padFamily] || PAD_FAMILY_LABELS.generic;
      return { coin: labels.coin, start: labels.start, family: info.padFamily };
    }
    return { coin: "Select", start: "Start", family: "generic" };
  }

  function hints(platformInfo) {
    const info = platformInfo || detectBrowser();
    switch (info.platform) {
      case "steamdeck":
        return [
          "Steam Deck: hold Menu (≡) for ~2 seconds to switch the built-in controls to gamepad mode.",
          "Flatpak browser without gamepad input? Run: flatpak --user override --filesystem=/run/udev:ro com.google.Chrome",
          "Right trackpad acts as the mouse/trackball; left trackpad scrolls the launcher.",
          "For Gaming Mode, add your browser as a non-Steam game and use the \"Gamepad with Mouse Trackpad\" template.",
        ];
      case "webos":
      case "tizen":
        return [
          "TV remote: D-pad navigates, OK selects, Back returns.",
          "Pair a Bluetooth gamepad and press any button to activate it.",
          "A TV browser needs webOS 5+ (Chromium 68+) or Tizen 5.5+ (Chromium 69+) for WebAssembly games.",
        ];
      case "firetv":
        return [
          "Use Firefox for Fire TV for gamepad support; Silk has limited gamepad support.",
          "TV remote: D-pad navigates, OK selects, Back returns.",
        ];
      case "androidtv":
        return [
          "WebView-based TV browsers do not expose gamepads. Install/sideload Chrome for gamepad support.",
          "TV remote: D-pad navigates, OK selects, Back returns.",
        ];
      case "phone":
      case "tablet":
        return [
          "Touch controls are available to Player 1 in Players & inputs (matched per game); choose Touchscreen in setup for on-screen controls.",
          "Pair a gamepad for the classic arcade feel; press any button to activate it.",
        ];
      default:
        return [
          "Press any button on a connected gamepad to activate it (browsers hide idle pads).",
          "Use the Test Pad below to verify buttons, sticks and triggers.",
        ];
    }
  }

  const api = {
    TRACKBALL_STORAGE_KEY,
    TRACKBALL_PREFS,
    TRACKBALL_CLASSES,
    REMOTE_KEYCODES,
    PAD_FAMILY_LABELS,
    padList,
    isVirtualRemoteId,
    isVirtualRemote,
    padFamily,
    padFamilyLabel,
    padIssue,
    padIssueText,
    getConnectedPads,
    countConnectedPads,
    selectPad,
    normalizeRemoteKey,
    isBackEvent,
    detect,
    detectBrowser,
    normalizeTrackballPref,
    getTrackballPreference,
    setTrackballPreference,
    shouldEnableMouseTrackball,
    getCoinStartLabels,
    hints,
  };

  if (typeof window !== "undefined") window.WWWMAMEDevice = api;
  if (typeof globalThis !== "undefined") globalThis.WWWMAMEDevice = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
