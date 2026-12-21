(() => {
  "use strict";

  const DEFAULT_REPEAT_DELAY = 320;
  const DEFAULT_REPEAT_RATE = 110;
  const DEFAULT_HOP_REPEAT_DELAY = 350;
  const DEFAULT_HOP_REPEAT_RATE = 180;
  const DEFAULT_DEADZONE = 0.55;

  const DEFAULTS = Object.freeze({
    repeatDelay: DEFAULT_REPEAT_DELAY,
    repeatRate: DEFAULT_REPEAT_RATE,
    hopRepeatDelay: DEFAULT_HOP_REPEAT_DELAY,
    hopRepeatRate: DEFAULT_HOP_REPEAT_RATE,
    deadzone: DEFAULT_DEADZONE,
  });

  const GAMEPAD_BUTTONS = Object.freeze({
    activate: 0,
    back: 1,
    search: 5,
    start: 9,
    dpadUp: 12,
    dpadDown: 13,
    dpadLeft: 14,
    dpadRight: 15,
  });

  const KEY_COMMANDS = Object.freeze({
    ArrowUp: "move-prev",
    KeyW: "move-prev",
    ArrowDown: "move-next",
    KeyS: "move-next",
    ArrowLeft: "hop-prev",
    KeyA: "hop-prev",
    ArrowRight: "hop-next",
    KeyD: "hop-next",
    Enter: "activate",
    Space: "activate",
    Escape: "back",
    Backspace: "back",
    F1: "search",
    Slash: "search",
  });

  const REMOTE_KEYCODE_MAP = Object.freeze({
    13: "Enter",
    37: "ArrowLeft",
    38: "ArrowUp",
    39: "ArrowRight",
    40: "ArrowDown",
    461: "Escape",   // LG webOS Back
    10009: "Escape", // Samsung Tizen Back
    29443: "Enter",  // legacy Samsung Orsay OK
  });

  const REMOTE_REPEAT_MIN_MS = 90;

  /**
   * Normalize legacy TV-remote key events (webOS/Tizen/Fire TV) into a
   * standard key name. Returns "" when the event has no remote key code.
   */
  function remoteKeyFromEvent(eventLike) {
    if (!eventLike || typeof eventLike !== "object") return "";
    const code = typeof eventLike.code === "string" ? eventLike.code : "";
    const key = typeof eventLike.key === "string" ? eventLike.key : "";
    // Standard desktop keys already carry a usable key/code; don't treat them
    // as remote-only events (keeps native desktop repeat untouched).
    if (code === "ArrowUp" || code === "ArrowDown" || code === "ArrowLeft" || code === "ArrowRight"
        || code === "Enter" || code === "NumpadEnter" || code === "Escape" || code === "Backspace") return "";
    if (key === "ArrowUp" || key === "ArrowDown" || key === "ArrowLeft" || key === "ArrowRight"
        || key === "Enter" || key === "Escape" || key === "Esc" || key === "Backspace") return "";
    if (key === "GoBack" || key === "BrowserBack" || key === "XF86Back" || key === "Back") return "Escape";
    const rawKeyCode = Number(eventLike.keyCode);
    const keyCode = Number.isFinite(rawKeyCode) && rawKeyCode > 0 ? rawKeyCode : Number(eventLike.which);
    if (Number.isFinite(keyCode) && REMOTE_KEYCODE_MAP[keyCode]) {
      return REMOTE_KEYCODE_MAP[keyCode];
    }
    return "";
  }

  /**
   * Translate a keyboard event-like object into a semantic menu command.
   * Repeated keys are still classified; callers decide whether a command
   * should honor auto-repeat. Returns null for ignored or non-key events.
   */
  function classifyKey(eventLike) {
    if (!eventLike || typeof eventLike !== "object") return null;
    if (typeof eventLike.type === "string" && eventLike.type !== "keydown") return null;
    if (eventLike.defaultPrevented) return null;
    if (eventLike.ctrlKey || eventLike.metaKey || eventLike.altKey) return null;

    const code = typeof eventLike.code === "string" ? eventLike.code : "";
    const key = typeof eventLike.key === "string" ? eventLike.key : "";

    if (code === "KeyW") return "move-prev";
    if (code === "KeyS") return "move-next";
    if (code === "KeyA") return "hop-prev";
    if (code === "KeyD") return "hop-next";
    if (code === "Space") return "activate";
    if (code === "ArrowUp") return "move-prev";
    if (code === "ArrowDown") return "move-next";
    if (code === "ArrowLeft") return "hop-prev";
    if (code === "ArrowRight") return "hop-next";
    if (code === "Enter" || code === "NumpadEnter") return "activate";
    if (code === "Escape" || code === "Backspace") return "back";
    if (code === "F1") return "search";
    if (code === "Slash" && (key === "" || key === "/")) return "search";

    const remoteKey = remoteKeyFromEvent(eventLike);
    if (remoteKey === "ArrowUp") return "move-prev";
    if (remoteKey === "ArrowDown") return "move-next";
    if (remoteKey === "ArrowLeft") return "hop-prev";
    if (remoteKey === "ArrowRight") return "hop-next";
    if (remoteKey === "Enter") return "activate";
    if (remoteKey === "Escape") return "back";

    if (key === "") return null;
    if (key === "ArrowUp") return "move-prev";
    if (key === "ArrowDown") return "move-next";
    if (key === "ArrowLeft") return "hop-prev";
    if (key === "ArrowRight") return "hop-next";
    if (key === "Enter") return "activate";
    if (key === " " || key === "Spacebar" || key === "Space") return "activate";
    if (key === "Escape" || key === "Esc" || key === "Backspace") return "back";
    if (key === "F1" || key === "f1") return "search";
    if (key === "/") return "search";

    const lower = key.length === 1 ? key.toLowerCase() : "";
    if (lower === "w") return "move-prev";
    if (lower === "s") return "move-next";
    if (lower === "a") return "hop-prev";
    if (lower === "d") return "hop-next";
    return null;
  }

  function isTypingTarget(target) {
    if (!target || typeof target !== "object") return false;
    const tag = typeof target.tagName === "string"
      ? target.tagName.toUpperCase()
      : (typeof target.nodeName === "string" ? target.nodeName.toUpperCase() : "");
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
    if (target.isContentEditable === true) return true;
    if (target.contentEditable === true) return true;
    if (typeof target.contentEditable === "string") {
      const value = target.contentEditable.toLowerCase();
      if (value === "true" || value === "plaintext-only") return true;
    }
    if (typeof target.getAttribute === "function") {
      try {
        const attr = target.getAttribute("contenteditable");
        if (typeof attr === "string" && attr.trim().toLowerCase() !== "false") return true;
      } catch (error) {
        // Ignore attribute getter failures from exotic DOM shims.
      }
    }
    return false;
  }

  const NATIVE_CONTROL_TAGS = Object.freeze({
    BUTTON: true,
    A: true,
    SUMMARY: true,
    SELECT: true,
    TEXTAREA: true,
    INPUT: true,
    LABEL: true,
  });

  const INTERACTIVE_ROLES = Object.freeze({
    button: true,
    link: true,
    tab: true,
    menuitem: true,
    checkbox: true,
    radio: true,
    switch: true,
  });

  function readElementRole(target) {
    if (typeof target.role === "string" && target.role.trim() !== "") return target.role;
    if (typeof target.getAttribute === "function") {
      try {
        const attr = target.getAttribute("role");
        if (typeof attr === "string") return attr;
      } catch (error) {
        // Ignore attribute getter failures from exotic DOM shims.
      }
    }
    return "";
  }

  function isNativeControl(target) {
    if (!target || typeof target !== "object") return false;
    const tag = typeof target.tagName === "string"
      ? target.tagName.toUpperCase()
      : (typeof target.nodeName === "string" ? target.nodeName.toUpperCase() : "");
    const roles = readElementRole(target).toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (roles.some((role) => INTERACTIVE_ROLES[role])) return true;
    return NATIVE_CONTROL_TAGS[tag] === true;
  }

  function isButtonPressed(buttons, index) {
    if (!buttons || (typeof buttons !== "object" && typeof buttons !== "function")) return false;
    const button = buttons[index];
    if (!button) return false;
    if (typeof button === "number") return button > 0.5;
    if (typeof button === "boolean") return button;
    return !!button.pressed;
  }

  function readAxis(axes, index) {
    if (!axes || (typeof axes !== "object" && typeof axes !== "function")) return 0;
    const value = Number(axes[index]);
    if (!Number.isFinite(value)) return 0;
    return Math.max(-1, Math.min(1, value));
  }

  /**
   * Resolve a standard-mapping gamepad into semantic menu directions/actions.
   * moveDir/hopDir are -1, 0 or 1. A diagonal input picks its dominant axis;
   * equal strength favors the vertical axis.
   */
  function resolveGamepadState(pad, options) {
    const state = { moveDir: 0, hopDir: 0, activate: false, back: false, search: false };
    if (!pad || typeof pad !== "object") return state;

    const opts = options && typeof options === "object" ? options : {};
    let deadzone = typeof opts.deadzone === "number" && Number.isFinite(opts.deadzone)
      ? opts.deadzone
      : DEFAULT_DEADZONE;
    deadzone = Math.max(0, Math.min(1, deadzone));

    const buttons = pad.buttons;
    const axes = pad.axes;

    state.activate = isButtonPressed(buttons, GAMEPAD_BUTTONS.activate)
      || isButtonPressed(buttons, GAMEPAD_BUTTONS.start);
    state.back = isButtonPressed(buttons, GAMEPAD_BUTTONS.back);
    state.search = isButtonPressed(buttons, GAMEPAD_BUTTONS.search);

    const x = readAxis(axes, 0);
    const y = readAxis(axes, 1);
    const stickX = Math.abs(x) > deadzone ? x : 0;
    const stickY = Math.abs(y) > deadzone ? y : 0;

    const up = isButtonPressed(buttons, GAMEPAD_BUTTONS.dpadUp);
    const down = isButtonPressed(buttons, GAMEPAD_BUTTONS.dpadDown);
    const left = isButtonPressed(buttons, GAMEPAD_BUTTONS.dpadLeft);
    const right = isButtonPressed(buttons, GAMEPAD_BUTTONS.dpadRight);

    const dpadVertical = (down ? 1 : 0) - (up ? 1 : 0);
    const dpadHorizontal = (right ? 1 : 0) - (left ? 1 : 0);
    const verticalStrength = Math.max(
      dpadVertical !== 0 ? 1 : 0,
      stickY !== 0 ? Math.abs(stickY) : 0,
    );
    const horizontalStrength = Math.max(
      dpadHorizontal !== 0 ? 1 : 0,
      stickX !== 0 ? Math.abs(stickX) : 0,
    );

    let verticalDir = 0;
    if (dpadVertical !== 0) verticalDir = dpadVertical;
    else if (stickY !== 0) verticalDir = stickY > 0 ? 1 : -1;

    let horizontalDir = 0;
    if (dpadHorizontal !== 0) horizontalDir = dpadHorizontal;
    else if (stickX !== 0) horizontalDir = stickX > 0 ? 1 : -1;

    if (verticalDir !== 0 && horizontalDir !== 0) {
      if (horizontalStrength > verticalStrength) verticalDir = 0;
      else horizontalDir = 0;
    }

    state.moveDir = verticalDir;
    state.hopDir = horizontalDir;
    return state;
  }

  function toDelay(value, fallback) {
    if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
    return Math.max(0, value);
  }

  /**
   * Create the single semantic input router for the launcher menu.
   * Keyboard and gamepad events become controller.move/hop/activate/back calls;
   * pointer/touch events remain owned by stage-view.
   */
  function createMenuInput(options) {
    const opts = options && typeof options === "object" ? options : {};
    const controller = opts.controller;
    if (!controller || (typeof controller !== "object" && typeof controller !== "function")) {
      throw new TypeError("createMenuInput requires a controller");
    }

    const searchInput = opts.searchInput || null;
    const focusTarget = opts.focusTarget !== undefined && opts.focusTarget !== null
      ? opts.focusTarget
      : null;
    const isBlockedCallback = typeof opts.isBlocked === "function" ? opts.isBlocked : null;
    const beforeInput = typeof opts.beforeInput === "function" ? opts.beforeInput : null;
    const repeatDelay = toDelay(opts.repeatDelay, DEFAULTS.repeatDelay);
    const repeatRate = toDelay(opts.repeatRate, DEFAULTS.repeatRate);
    const hopRepeatDelay = toDelay(opts.hopRepeatDelay, DEFAULTS.hopRepeatDelay);
    const hopRepeatRate = toDelay(opts.hopRepeatRate, DEFAULTS.hopRepeatRate);
    const deadzone = typeof opts.deadzone === "number" && Number.isFinite(opts.deadzone)
      ? Math.max(0, Math.min(1, opts.deadzone))
      : DEFAULTS.deadzone;

    const win = typeof window !== "undefined" && window ? window : null;
    const doc = (win && win.document) || (typeof document !== "undefined" && document ? document : null);
    const nav = (win && win.navigator) || (typeof navigator !== "undefined" && navigator ? navigator : null);
    const requestFrame = win && typeof win.requestAnimationFrame === "function"
      ? win.requestAnimationFrame.bind(win)
      : (typeof requestAnimationFrame === "function" ? requestAnimationFrame : null);
    const cancelFrame = win && typeof win.cancelAnimationFrame === "function"
      ? win.cancelAnimationFrame.bind(win)
      : (typeof cancelAnimationFrame === "function" ? cancelAnimationFrame : null);

    let destroyed = false;
    let docListenerAdded = false;
    let searchListenerAdded = false;
    let rafId = null;

    let heldMoveDir = 0;
    let heldHopDir = 0;
    let nextMoveRepeat = 0;
    let nextHopRepeat = 0;
    let lastRemoteNavAt = 0;

    let edgeLatched = false;
    const edgeState = { activate: false, back: false, search: false };

    function isBlockedNow() {
      if (!isBlockedCallback) return false;
      try {
        return !!isBlockedCallback();
      } catch (error) {
        return false;
      }
    }

    function callController(method) {
      if (!controller || typeof controller[method] !== "function") return undefined;
      return controller[method].apply(controller, Array.prototype.slice.call(arguments, 1));
    }

    function notifyBeforeInput() {
      if (!beforeInput) return;
      try {
        beforeInput();
      } catch (error) {
        // Input routing must continue even if an intro/UI interrupt fails.
      }
    }

    function dispatchController(method) {
      notifyBeforeInput();
      return callController.apply(null, arguments);
    }

    function focusSearchWithInput() {
      notifyBeforeInput();
      return focusSearchInput();
    }

    function preventDefault(event) {
      if (!event || event.cancelable === false) return;
      if (typeof event.preventDefault !== "function") return;
      try {
        event.preventDefault();
      } catch (error) {
        // Ignore preventDefault errors from synthetic events.
      }
    }

    function focusElement(el) {
      if (!el || typeof el.focus !== "function") return false;
      try {
        el.focus({ preventScroll: true });
      } catch (error) {
        try {
          el.focus();
        } catch (innerError) {
          return false;
        }
      }
      return true;
    }

    function focusWheel() {
      if (!focusTarget) return;
      if (typeof focusTarget === "function") {
        let result;
        try {
          result = focusTarget();
        } catch (error) {
          return;
        }
        if (result && typeof result.focus === "function") focusElement(result);
        return;
      }
      focusElement(focusTarget);
    }

    function focusSearchInput() {
      if (!searchInput || typeof searchInput.focus !== "function") return false;
      if (!focusElement(searchInput)) return false;
      if (typeof searchInput.select === "function") {
        try {
          searchInput.select();
        } catch (error) {
          // Ignore select failures in constrained environments.
        }
      }
      return true;
    }

    function blurSearchInput() {
      if (!searchInput || typeof searchInput.blur !== "function") return;
      try {
        searchInput.blur();
      } catch (error) {
        // Ignore blur failures in constrained environments.
      }
    }

    function getSnapshot() {
      if (!controller || typeof controller.getSnapshot !== "function") return null;
      try {
        const snapshot = controller.getSnapshot();
        return snapshot && typeof snapshot === "object" ? snapshot : null;
      } catch (error) {
        return null;
      }
    }

    function isSearchActive() {
      const snapshot = getSnapshot();
      if (!snapshot) return false;
      if (snapshot.isSearch === true || snapshot.searching === true) return true;
      if (typeof snapshot.query === "string" && snapshot.query.trim() !== "") return true;
      return false;
    }

    function canActivateSearchResult() {
      const snapshot = getSnapshot();
      let query = "";
      if (snapshot && typeof snapshot.query === "string") {
        query = snapshot.query;
      } else if (searchInput && typeof searchInput.value === "string") {
        query = searchInput.value;
      }
      if (query.trim() === "") return false;
      if (snapshot) {
        if (Array.isArray(snapshot.items)) {
          if (snapshot.items.length === 0) return false;
        } else if (typeof snapshot.count === "number" && !(snapshot.count > 0)) {
          return false;
        }
      }
      return true;
    }

    function onDocumentKeyDown(event) {
      if (destroyed || !event) return;
      if (isBlockedNow()) return;
      if (event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const target = event.target !== undefined && event.target !== null
        ? event.target
        : (doc ? doc.activeElement : null);
      if (target === searchInput || isTypingTarget(target)) return;

      const command = classifyKey(event);
      if (!command) return;

      if (command === "activate" && isNativeControl(target)) return;

      if (command === "activate" || command === "back" || command === "search") {
        if (event.repeat) return;
      }

      // TV remotes auto-repeat very quickly (15-30 events/sec); rate-limit
      // repeated remote navigation without changing desktop keyboard repeat.
      if (event.repeat && remoteKeyFromEvent(event)
          && (command === "move-prev" || command === "move-next" || command === "hop-prev" || command === "hop-next")) {
        const now = clockNow();
        if (now - lastRemoteNavAt < REMOTE_REPEAT_MIN_MS) {
          preventDefault(event);
          return;
        }
        lastRemoteNavAt = now;
      }

      if (command === "move-prev") {
        preventDefault(event);
        dispatchController("move", -1);
        focusWheel();
        return;
      }
      if (command === "move-next") {
        preventDefault(event);
        dispatchController("move", 1);
        focusWheel();
        return;
      }
      if (command === "hop-prev") {
        preventDefault(event);
        dispatchController("hop", -1);
        focusWheel();
        return;
      }
      if (command === "hop-next") {
        preventDefault(event);
        dispatchController("hop", 1);
        focusWheel();
        return;
      }
      if (command === "activate") {
        preventDefault(event);
        dispatchController("activate");
        focusWheel();
        return;
      }
      if (command === "back") {
        const result = dispatchController("back");
        if (result === "root") return;
        preventDefault(event);
        focusWheel();
        return;
      }
      if (command === "search") {
        preventDefault(event);
        focusSearchWithInput();
      }
    }

    function onSearchKeyDown(event) {
      if (destroyed || !event) return;
      if (isBlockedNow()) return;
      if (event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const remote = remoteKeyFromEvent(event);
      const key = remote || (typeof event.key === "string" ? event.key : "");

      if (key === "ArrowUp" || key === "ArrowDown") {
        if (event.shiftKey) return;
        if (remote && event.repeat) {
          const now = clockNow();
          if (now - lastRemoteNavAt < REMOTE_REPEAT_MIN_MS) {
            preventDefault(event);
            return;
          }
          lastRemoteNavAt = now;
        }
        preventDefault(event);
        dispatchController("move", key === "ArrowUp" ? -1 : 1);
        return;
      }

      if (key === "Enter") {
        if (event.repeat || event.shiftKey) return;
        if (!canActivateSearchResult()) return;
        preventDefault(event);
        dispatchController("activate");
        return;
      }

      if (key === "Escape") {
        if (event.repeat) return;
        preventDefault(event);
        const result = dispatchController("back");
        if (result === "search" || result === "pop" || result === "root") {
          blurSearchInput();
          focusWheel();
        }
        return;
      }

      // Every other key (typing, Backspace, ArrowLeft/ArrowRight, ...) belongs
      // to the input and must never be intercepted here.
    }

    function readFirstGamepad() {
      if (!nav || typeof nav.getGamepads !== "function") return null;
      let pads;
      try {
        pads = nav.getGamepads();
      } catch (error) {
        return null;
      }
      if (!pads || (typeof pads !== "object" && typeof pads !== "function")) return null;

      const deviceApi = win && win.WWWMAMEDevice;
      if (deviceApi && typeof deviceApi.selectPad === "function") {
        try {
          const selected = deviceApi.selectPad(pads);
          if (selected && typeof selected === "object") return selected;
        } catch (error) {
          // Fall through to the local selector.
        }
      }

      const length = Number(pads.length);
      if (!Number.isFinite(length) || length <= 0) return null;
      const connected = [];
      for (let index = 0; index < length; index += 1) {
        let pad = null;
        try {
          pad = pads[index];
        } catch (error) {
          pad = null;
        }
        if (!pad || typeof pad !== "object" || pad.connected === false) continue;
        if (/virtual[^a-z0-9]*(?:tv[^a-z0-9]*)?remote|smart[^a-z0-9]*remote|webos[^a-z0-9]*remote/i.test(String(pad.id || ""))) continue;
        connected.push(pad);
      }
      return connected.find((pad) => pad.mapping === "standard") || connected[0] || null;
    }

    function clockNow() {
      const perf = win && win.performance && typeof win.performance.now === "function"
        ? win.performance
        : (typeof performance !== "undefined" && performance && typeof performance.now === "function"
          ? performance
          : null);
      if (perf) {
        try {
          const value = perf.now();
          if (Number.isFinite(value)) return value;
        } catch (error) {
          // Fall through to Date.now.
        }
      }
      return Date.now();
    }

    function resetDirections() {
      heldMoveDir = 0;
      heldHopDir = 0;
      nextMoveRepeat = 0;
      nextHopRepeat = 0;
    }

    function applyRepeat(channel, dir, now) {
      const isMove = channel === "move";
      const held = isMove ? heldMoveDir : heldHopDir;
      const delay = isMove ? repeatDelay : hopRepeatDelay;
      const rate = isMove ? repeatRate : hopRepeatRate;

      if (dir !== held) {
        if (isMove) heldMoveDir = dir;
        else heldHopDir = dir;
        if (dir !== 0) {
          if (isMove) nextMoveRepeat = now + delay;
          else nextHopRepeat = now + delay;
          dispatchController(isMove ? "move" : "hop", dir);
        } else if (isMove) {
          nextMoveRepeat = 0;
        } else {
          nextHopRepeat = 0;
        }
        return;
      }

      if (dir === 0) {
        if (isMove) nextMoveRepeat = 0;
        else nextHopRepeat = 0;
        return;
      }

      const nextAt = isMove ? nextMoveRepeat : nextHopRepeat;
      if (now >= nextAt) {
        if (isMove) nextMoveRepeat = now + rate;
        else nextHopRepeat = now + rate;
        dispatchController(isMove ? "move" : "hop", dir);
      }
    }

    function updateEdges(state) {
      edgeState.activate = state.activate;
      edgeState.back = state.back;
      edgeState.search = state.search;
    }

    function handleGamepadBack() {
      const result = dispatchController("back");
      if (result === "pop" || result === "search") {
        if (!isSearchActive()) focusWheel();
      }
    }

    function pollGamepad() {
      if (destroyed) return;
      const pad = readFirstGamepad();
      const blocked = isBlockedNow();

      if (blocked || !pad) {
        resetDirections();
        if (pad) {
          const state = resolveGamepadState(pad, { deadzone });
          updateEdges(state);
          edgeLatched = !!(state.activate || state.back || state.search);
        } else {
          edgeLatched = true;
        }
        return;
      }

      const state = resolveGamepadState(pad, { deadzone });
      const now = clockNow();
      applyRepeat("move", state.moveDir, now);
      applyRepeat("hop", state.hopDir, now);

      if (edgeLatched) {
        updateEdges(state);
        if (!state.activate && !state.back && !state.search) edgeLatched = false;
        return;
      }

      const prevActivate = edgeState.activate;
      const prevBack = edgeState.back;
      const prevSearch = edgeState.search;
      updateEdges(state);

      if (state.activate && !prevActivate) dispatchController("activate");
      if (state.back && !prevBack) handleGamepadBack();
      if (state.search && !prevSearch) focusSearchWithInput();
    }

    function schedulePoll() {
      if (destroyed || rafId !== null || !requestFrame) return;
      try {
        rafId = requestFrame(pollFrame);
      } catch (error) {
        rafId = null;
      }
    }

    function pollFrame() {
      rafId = null;
      if (destroyed) return;
      try {
        pollGamepad();
      } catch (error) {
        // Keep polling even if a pad/controller getter fails.
      }
      schedulePoll();
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;

      if (docListenerAdded && doc && typeof doc.removeEventListener === "function") {
        try {
          doc.removeEventListener("keydown", onDocumentKeyDown);
        } catch (error) {
          // Ignore listener cleanup errors.
        }
        docListenerAdded = false;
      }
      if (searchListenerAdded && searchInput && typeof searchInput.removeEventListener === "function") {
        try {
          searchInput.removeEventListener("keydown", onSearchKeyDown);
        } catch (error) {
          // Ignore listener cleanup errors.
        }
        searchListenerAdded = false;
      }
      if (rafId !== null) {
        if (cancelFrame) {
          try {
            cancelFrame(rafId);
          } catch (error) {
            // Ignore cancellation errors.
          }
        }
        rafId = null;
      }

      resetDirections();
      edgeState.activate = false;
      edgeState.back = false;
      edgeState.search = false;
      edgeLatched = false;
    }

    function refresh() {
      if (destroyed) return;
      resetDirections();
      edgeLatched = true;
    }

    if (doc && typeof doc.addEventListener === "function") {
      try {
        doc.addEventListener("keydown", onDocumentKeyDown);
        docListenerAdded = true;
      } catch (error) {
        docListenerAdded = false;
      }
    }
    if (searchInput && typeof searchInput.addEventListener === "function") {
      try {
        searchInput.addEventListener("keydown", onSearchKeyDown);
        searchListenerAdded = true;
      } catch (error) {
        searchListenerAdded = false;
      }
    }

    schedulePoll();

    return { destroy, refresh };
  }

  const MenuInput = {
    createMenuInput,
    classifyKey,
    remoteKeyFromEvent,
    isTypingTarget,
    isNativeControl,
    resolveGamepadState,
    DEFAULTS,
    GAMEPAD_BUTTONS,
    KEY_COMMANDS,
    REMOTE_KEYCODE_MAP,
    DEFAULT_REPEAT_DELAY,
    DEFAULT_REPEAT_RATE,
    DEFAULT_HOP_REPEAT_DELAY,
    DEFAULT_HOP_REPEAT_RATE,
    DEFAULT_DEADZONE,
  };

  if (typeof window !== "undefined") window.MenuInput = MenuInput;
  if (typeof module !== "undefined" && module.exports) module.exports = MenuInput;
})();
