import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const menuInputSource = readFileSync(new URL("../menu-input.js", import.meta.url), "utf8");

function loadMenuInput() {
  const module = { exports: {} };
  const fakeWindow = {};
  new Function("module", "window", menuInputSource)(module, fakeWindow);
  assert.equal(fakeWindow.MenuInput, module.exports, "window.MenuInput and module.exports must match");
  assert.equal(typeof module.exports.createMenuInput, "function");
  assert.equal(typeof module.exports.classifyKey, "function");
  assert.equal(typeof module.exports.remoteKeyFromEvent, "function");
  assert.equal(typeof module.exports.isTypingTarget, "function");
  assert.equal(typeof module.exports.isNativeControl, "function");
  assert.equal(typeof module.exports.resolveGamepadState, "function");

  const browserWindow = {};
  new Function("module", "window", menuInputSource)(undefined, browserWindow);
  assert.equal(typeof browserWindow.MenuInput.createMenuInput, "function", "browser global must work without module");

  const bareModule = { exports: {} };
  new Function("module", menuInputSource)(bareModule);
  assert.equal(typeof bareModule.exports.classifyKey, "function", "module.exports must work without window");
  return module.exports;
}

const MenuInput = loadMenuInput();
const { classifyKey, isTypingTarget, isNativeControl, resolveGamepadState } = MenuInput;

// 0. Constants/defaults are exposed.
{
  assert.deepEqual(MenuInput.DEFAULTS, {
    repeatDelay: 320,
    repeatRate: 110,
    hopRepeatDelay: 350,
    hopRepeatRate: 180,
    deadzone: 0.55,
  });
  assert.equal(MenuInput.DEFAULT_REPEAT_DELAY, 320);
  assert.equal(MenuInput.DEFAULT_REPEAT_RATE, 110);
  assert.equal(MenuInput.DEFAULT_HOP_REPEAT_DELAY, 350);
  assert.equal(MenuInput.DEFAULT_HOP_REPEAT_RATE, 180);
  assert.equal(MenuInput.DEFAULT_DEADZONE, 0.55);
  assert.equal(MenuInput.GAMEPAD_BUTTONS.activate, 0);
  assert.equal(MenuInput.GAMEPAD_BUTTONS.back, 1);
  assert.equal(MenuInput.GAMEPAD_BUTTONS.search, 5);
  assert.equal(MenuInput.GAMEPAD_BUTTONS.start, 9);
  assert.equal(MenuInput.KEY_COMMANDS.ArrowUp, "move-prev");
}

// 1. classifyKey covers every mapped key (arrows, WASD key/code, Enter, Space, Escape, Backspace, F1, slash).
{
  const cases = [
    [{ key: "ArrowUp" }, "move-prev"],
    [{ key: "ArrowDown" }, "move-next"],
    [{ key: "ArrowLeft" }, "hop-prev"],
    [{ key: "ArrowRight" }, "hop-next"],
    [{ key: "W" }, "move-prev"],
    [{ key: "w" }, "move-prev"],
    [{ code: "KeyW" }, "move-prev"],
    [{ code: "KeyW", key: "q" }, "move-prev"],
    [{ key: "S" }, "move-next"],
    [{ key: "s" }, "move-next"],
    [{ code: "KeyS" }, "move-next"],
    [{ key: "A" }, "hop-prev"],
    [{ key: "a" }, "hop-prev"],
    [{ code: "KeyA" }, "hop-prev"],
    [{ key: "D" }, "hop-next"],
    [{ key: "d" }, "hop-next"],
    [{ code: "KeyD" }, "hop-next"],
    [{ key: "Enter" }, "activate"],
    [{ code: "Enter" }, "activate"],
    [{ key: " " }, "activate"],
    [{ key: "Spacebar" }, "activate"],
    [{ key: "Space" }, "activate"],
    [{ code: "Space" }, "activate"],
    [{ code: "Space", key: " " }, "activate"],
    [{ key: "Escape" }, "back"],
    [{ key: "Esc" }, "back"],
    [{ key: "Backspace" }, "back"],
    [{ key: "F1" }, "search"],
    [{ code: "F1" }, "search"],
    [{ key: "/" }, "search"],
    [{ key: "/", code: "Slash" }, "search"],
    [{ code: "Slash" }, "search"],
  ];
  for (const [eventLike, expected] of cases) {
    assert.equal(classifyKey(eventLike), expected, `classify ${JSON.stringify(eventLike)}`);
  }

  assert.equal(classifyKey({ type: "keydown", key: "ArrowUp" }), "move-prev");
  assert.equal(classifyKey({ key: "ArrowUp", repeat: true }), "move-prev", "repeat is left to callers");

  for (const modifier of ["ctrlKey", "metaKey", "altKey"]) {
    assert.equal(classifyKey({ key: "ArrowUp", [modifier]: true }), null, `${modifier} ignored`);
    assert.equal(classifyKey({ key: "Enter", [modifier]: true }), null, `${modifier} ignored`);
    assert.equal(classifyKey({ key: "/", [modifier]: true }), null, `${modifier} ignored`);
  }
  assert.equal(classifyKey({ key: "ArrowDown", defaultPrevented: true }), null);
  assert.equal(classifyKey({ type: "keyup", key: "ArrowDown" }), null);
  assert.equal(classifyKey({ type: "keypress", key: "Enter" }), null);
  for (const key of ["q", "z", "Tab", "F2", "?", "Shift"]) {
    assert.equal(classifyKey({ key }), null, `random key ${key}`);
  }
  assert.equal(classifyKey({ code: "Slash", key: "?", shiftKey: true }), null);
  for (const value of [null, undefined, "ArrowUp", 42, true]) {
    assert.equal(classifyKey(value), null);
  }
}

// 2. isTypingTarget recognizes editable elements and ignores plain/non-elements.
{
  assert.equal(isTypingTarget(null), false);
  assert.equal(isTypingTarget(undefined), false);
  assert.equal(isTypingTarget({ tagName: "DIV" }), false);
  assert.equal(isTypingTarget({ tagName: "DIV", isContentEditable: false }), false);
  assert.equal(isTypingTarget({ tagName: "INPUT" }), true);
  assert.equal(isTypingTarget({ tagName: "input" }), true);
  assert.equal(isTypingTarget({ tagName: "TEXTAREA" }), true);
  assert.equal(isTypingTarget({ tagName: "SELECT" }), true);
  assert.equal(isTypingTarget({ tagName: "DIV", isContentEditable: true }), true);
  assert.equal(isTypingTarget({ tagName: "DIV", contentEditable: true }), true);
  assert.equal(isTypingTarget({ tagName: "DIV", contentEditable: "true" }), true);
  assert.equal(isTypingTarget({ tagName: "DIV", contentEditable: "plaintext-only" }), true);
  assert.equal(isTypingTarget({ tagName: "DIV", contentEditable: "false" }), false);
  assert.equal(isTypingTarget({
    tagName: "DIV",
    getAttribute(name) { return name === "contenteditable" ? "" : null; },
  }), true);
}

// 2b. isNativeControl recognizes native interactive elements and ARIA widget roles.
{
  assert.equal(isNativeControl(null), false);
  assert.equal(isNativeControl(undefined), false);
  assert.equal(isNativeControl("button"), false);
  assert.equal(isNativeControl({ tagName: "DIV" }), false);
  assert.equal(isNativeControl({ tagName: "DIV", role: "listbox" }), false);
  assert.equal(isNativeControl({ tagName: "DIV", role: "presentation" }), false);
  assert.equal(isNativeControl({
    tagName: "DIV",
    getAttribute(name) { return name === "role" ? "listbox" : null; },
  }), false);

  const nativeTargets = [
    { tagName: "BUTTON" },
    { tagName: "button" },
    { tagName: "A" },
    { tagName: "A", href: "#play" },
    { tagName: "SUMMARY" },
    { tagName: "SELECT" },
    { tagName: "TEXTAREA" },
    { tagName: "INPUT", type: "search" },
    { tagName: "LABEL", htmlFor: "play-rom-input" },
    { tagName: "DIV", role: "button" },
    { tagName: "DIV", role: "link" },
    { tagName: "DIV", role: "tab" },
    { tagName: "DIV", role: "menuitem" },
    { tagName: "DIV", role: "checkbox" },
    { tagName: "DIV", role: "radio" },
    { tagName: "DIV", role: "switch" },
    { tagName: "DIV", role: "BUTTON" },
    { tagName: "SPAN", getAttribute(name) { return name === "role" ? "button" : null; } },
    { tagName: "DIV", getAttribute(name) { return name === "role" ? "menuitem radio" : null; } },
  ];
  for (const target of nativeTargets) {
    assert.equal(isNativeControl(target), true, `native control ${target.tagName}/${target.role || ""}`);
  }
}

// 3. resolveGamepadState maps D-pad, stick, buttons and diagonal dominance.
function padWith({ buttons = {}, axes = [], connected = true } = {}) {
  const buttonArray = [];
  for (const [key, value] of Object.entries(buttons)) {
    const index = Number(key);
    if (typeof value === "object" && value !== null) buttonArray[index] = value;
    else buttonArray[index] = { pressed: !!value };
  }
  return { connected, id: "Test Pad", buttons: buttonArray, axes };
}

{
  const neutral = { moveDir: 0, hopDir: 0, activate: false, back: false, search: false };
  assert.deepEqual(resolveGamepadState(null), neutral);
  assert.deepEqual(resolveGamepadState(undefined), neutral);
  assert.deepEqual(resolveGamepadState({}), neutral);
  assert.deepEqual(resolveGamepadState({ buttons: null, axes: null }), neutral);
  assert.deepEqual(resolveGamepadState(padWith()), neutral);

  // D-pad directions.
  assert.deepEqual(resolveGamepadState(padWith({ buttons: { 12: true } })), { ...neutral, moveDir: -1 });
  assert.deepEqual(resolveGamepadState(padWith({ buttons: { 13: true } })), { ...neutral, moveDir: 1 });
  assert.deepEqual(resolveGamepadState(padWith({ buttons: { 14: true } })), { ...neutral, hopDir: -1 });
  assert.deepEqual(resolveGamepadState(padWith({ buttons: { 15: true } })), { ...neutral, hopDir: 1 });

  // Buttons: A/Start activate, B back, RB search; A+Start still activates once.
  assert.deepEqual(resolveGamepadState(padWith({ buttons: { 0: true } })), { ...neutral, activate: true });
  assert.deepEqual(resolveGamepadState(padWith({ buttons: { 9: true } })), { ...neutral, activate: true });
  assert.deepEqual(resolveGamepadState(padWith({ buttons: { 0: true, 9: true } })), { ...neutral, activate: true });
  assert.deepEqual(resolveGamepadState(padWith({ buttons: { 1: true } })), { ...neutral, back: true });
  assert.deepEqual(resolveGamepadState(padWith({ buttons: { 5: true } })), { ...neutral, search: true });

  // Stick axes and deadzone thresholds.
  const stickState = (axes, options) => resolveGamepadState(padWith({ axes }), options);
  assert.equal(stickState([0, -0.8]).moveDir, -1);
  assert.equal(stickState([0, 0.8]).moveDir, 1);
  assert.equal(stickState([-0.8, 0]).hopDir, -1);
  assert.equal(stickState([0.8, 0]).hopDir, 1);
  assert.equal(stickState([0, 0.55]).moveDir, 0, "value equal to default deadzone is ignored");
  assert.equal(stickState([0, -0.55]).moveDir, 0);
  assert.equal(stickState([0.54, 0]).hopDir, 0);
  assert.equal(stickState([0.2, 0.2]).moveDir, 0);
  assert.equal(stickState([0.25, 0], { deadzone: 0.2 }).hopDir, 1);
  assert.equal(stickState([0.19, 0], { deadzone: 0.2 }).hopDir, 0);

  // Diagonal dominance; ties favor vertical.
  assert.deepEqual(stickState([0.9, 0.2]), { ...neutral, hopDir: 1 });
  assert.deepEqual(stickState([-0.9, -0.2]), { ...neutral, hopDir: -1 });
  assert.deepEqual(stickState([0.2, 0.9]), { ...neutral, moveDir: 1 });
  assert.deepEqual(stickState([-0.2, -0.9]), { ...neutral, moveDir: -1 });
  assert.deepEqual(stickState([0.8, 0.8]), { ...neutral, moveDir: 1 }, "stick diagonal tie is vertical");
  assert.deepEqual(stickState([-0.8, -0.8]), { ...neutral, moveDir: -1 });
  assert.deepEqual(resolveGamepadState(padWith({ buttons: { 12: true, 15: true } })), { ...neutral, moveDir: -1 });
  assert.deepEqual(resolveGamepadState(padWith({ buttons: { 13: true, 14: true } })), { ...neutral, moveDir: 1 });
  assert.deepEqual(
    resolveGamepadState(padWith({ buttons: { 14: true }, axes: [0, -0.9] })),
    { ...neutral, hopDir: -1 },
    "d-pad strength beats weaker stick axis",
  );
  assert.deepEqual(
    resolveGamepadState(padWith({ buttons: { 12: true }, axes: [1, 0] })),
    { ...neutral, moveDir: -1 },
    "d-pad and full stick tie favors vertical",
  );

  // Missing/sparse buttons and axes are tolerated.
  assert.deepEqual(resolveGamepadState({ buttons: [] }), neutral);
  assert.deepEqual(resolveGamepadState({ axes: [] }), neutral);
  assert.deepEqual(resolveGamepadState({ axes: [0.9] }), { ...neutral, hopDir: 1 });
  assert.deepEqual(resolveGamepadState({ buttons: [{ pressed: true }], axes: undefined }), { ...neutral, activate: true });
  assert.deepEqual(resolveGamepadState({ buttons: [1], axes: [NaN, 0.9] }), { ...neutral, moveDir: 1, activate: true });
  assert.deepEqual(
    resolveGamepadState({ buttons: { 12: { pressed: true } }, axes: [undefined, undefined] }),
    { ...neutral, moveDir: -1 },
  );
}

// ---- Fake DOM/gamepad wiring tests -----------------------------------------

function createFakeEventTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(handler);
    },
    removeEventListener(type, handler) {
      const set = listeners.get(type);
      if (set) set.delete(handler);
    },
    dispatch(type, event) {
      const set = listeners.get(type);
      if (!set) return;
      for (const handler of Array.from(set)) handler(event);
    },
    listenerCount(type) {
      const set = listeners.get(type);
      return set ? set.size : 0;
    },
  };
}

function createFakeDocument() {
  const base = createFakeEventTarget();
  return {
    activeElement: null,
    addEventListener: base.addEventListener,
    removeEventListener: base.removeEventListener,
    dispatch: base.dispatch,
    listenerCount: base.listenerCount,
  };
}

function createFakeSearchInput() {
  const base = createFakeEventTarget();
  const input = {
    tagName: "INPUT",
    type: "search",
    value: "",
    focusCalls: 0,
    blurCalls: 0,
    selectCalls: 0,
    focus() { input.focusCalls += 1; },
    blur() { input.blurCalls += 1; },
    select() { input.selectCalls += 1; },
    addEventListener: base.addEventListener,
    removeEventListener: base.removeEventListener,
    dispatch: base.dispatch,
    listenerCount: base.listenerCount,
  };
  return input;
}

function createRafDriver() {
  let nextId = 0;
  let now = 0;
  const queue = new Map();
  const win = {};
  win.performance = { now() { return now; } };
  win.requestAnimationFrame = (callback) => {
    nextId += 1;
    queue.set(nextId, callback);
    return nextId;
  };
  win.cancelAnimationFrame = (id) => {
    queue.delete(id);
  };
  return {
    win,
    frame(time) {
      if (typeof time === "number") now = time;
      const callbacks = Array.from(queue.values());
      queue.clear();
      for (const callback of callbacks) callback(now);
    },
    pending() { return queue.size; },
  };
}

function createMockController() {
  const controller = {
    calls: [],
    snapshot: { isSearch: false, query: "", items: [], count: 0 },
    backResult: "pop",
    onBack: null,
    move(dir) { controller.calls.push(["move", dir]); },
    hop(dir) { controller.calls.push(["hop", dir]); },
    activate() { controller.calls.push(["activate"]); return { activated: true }; },
    back() {
      controller.calls.push(["back"]);
      if (typeof controller.onBack === "function") return controller.onBack();
      return controller.backResult;
    },
    getSnapshot() { return controller.snapshot; },
  };
  return controller;
}

function makeKeyEvent(key, overrides = {}) {
  const event = {
    type: "keydown",
    key,
    code: "",
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    defaultPrevented: false,
    cancelable: true,
    target: { tagName: "BODY" },
    prevented: 0,
    preventDefault() {
      event.defaultPrevented = true;
      event.prevented += 1;
    },
  };
  for (const [name, value] of Object.entries(overrides)) {
    if (name !== "code") event[name] = value;
  }
  if (typeof overrides.code === "string") event.code = overrides.code;
  return event;
}

function createHarness(options = {}) {
  const driver = createRafDriver();
  const doc = createFakeDocument();
  const searchInput = createFakeSearchInput();
  const controller = options.controller || createMockController();
  const focus = { calls: 0 };
  const focusTarget = options.focusTarget || (() => { focus.calls += 1; });
  let blocked = false;
  let pads = [];
  let gamepadsThrows = false;
  const nav = {
    getGamepads() {
      if (gamepadsThrows) throw new Error("gamepad failure");
      return pads;
    },
  };
  const win = driver.win;
  win.document = doc;
  win.navigator = nav;

  const module = { exports: {} };
  new Function("module", "window", menuInputSource)(module, win);
  const input = module.exports.createMenuInput({
    controller,
    searchInput,
    focusTarget,
    isBlocked: () => blocked,
    ...(options.inputOptions || {}),
  });

  return {
    input,
    doc,
    searchInput,
    controller,
    driver,
    win,
    nav,
    focus,
    setBlocked(value) { blocked = !!value; },
    setPads(value) { pads = value; },
    setGamepadsThrows(value) { gamepadsThrows = !!value; },
  };
}

// 4. Keyboard routing.
{
  const h = createHarness();
  assert.equal(h.doc.listenerCount("keydown"), 1);
  assert.equal(h.searchInput.listenerCount("keydown"), 1);
  assert.equal(h.driver.pending(), 1);

  let event = makeKeyEvent("ArrowDown");
  h.doc.dispatch("keydown", event);
  assert.equal(event.prevented, 1);
  assert.deepEqual(h.controller.calls, [["move", 1]]);
  assert.equal(h.focus.calls, 1);

  event = makeKeyEvent("ArrowDown", { repeat: true });
  h.doc.dispatch("keydown", event);
  assert.equal(event.prevented, 1);
  assert.deepEqual(h.controller.calls, [["move", 1], ["move", 1]]);

  for (const [key, expected] of [
    ["ArrowUp", ["move", -1]],
    ["ArrowLeft", ["hop", -1]],
    ["ArrowRight", ["hop", 1]],
    ["w", ["move", -1]],
    ["s", ["move", 1]],
    ["a", ["hop", -1]],
    ["d", ["hop", 1]],
  ]) {
    h.controller.calls.length = 0;
    event = makeKeyEvent(key);
    h.doc.dispatch("keydown", event);
    assert.equal(event.prevented, 1, `prevent ${key}`);
    assert.deepEqual(h.controller.calls, [expected], `route ${key}`);
  }

  h.controller.calls.length = 0;
  event = makeKeyEvent("Enter");
  h.doc.dispatch("keydown", event);
  assert.equal(event.prevented, 1);
  assert.deepEqual(h.controller.calls, [["activate"]]);
  event = makeKeyEvent("Enter", { repeat: true });
  h.doc.dispatch("keydown", event);
  assert.equal(event.prevented, 0, "repeated activate ignored");
  assert.deepEqual(h.controller.calls, [["activate"]]);
  event = makeKeyEvent(" ", { code: "Space" });
  h.doc.dispatch("keydown", event);
  assert.equal(event.prevented, 1);
  assert.deepEqual(h.controller.calls, [["activate"], ["activate"]]);

  h.controller.calls.length = 0;
  h.controller.backResult = "pop";
  let focusBefore = h.focus.calls;
  event = makeKeyEvent("Escape");
  h.doc.dispatch("keydown", event);
  assert.equal(event.prevented, 1);
  assert.deepEqual(h.controller.calls, [["back"]]);
  assert.equal(h.focus.calls, focusBefore + 1);
  h.controller.backResult = "root";
  focusBefore = h.focus.calls;
  event = makeKeyEvent("Backspace");
  h.doc.dispatch("keydown", event);
  assert.equal(event.prevented, 0, "root back does nothing");
  assert.deepEqual(h.controller.calls, [["back"], ["back"]]);
  assert.equal(h.focus.calls, focusBefore);

  // Blocked input fires no commands and does not prevent default.
  h.setBlocked(true);
  h.controller.calls.length = 0;
  focusBefore = h.focus.calls;
  for (const key of ["ArrowDown", "Enter", "Escape", "F1"]) {
    event = makeKeyEvent(key);
    h.doc.dispatch("keydown", event);
    assert.equal(event.prevented, 0, `blocked ${key}`);
  }
  assert.deepEqual(h.controller.calls, []);
  assert.equal(h.focus.calls, focusBefore);
  h.setBlocked(false);

  // Modifiers, defaultPrevented and typing targets are ignored.
  h.controller.calls.length = 0;
  for (const overrides of [
    { ctrlKey: true },
    { metaKey: true },
    { altKey: true },
    { defaultPrevented: true },
    { target: { tagName: "TEXTAREA" } },
    { target: { tagName: "INPUT" } },
    { target: { tagName: "SELECT" } },
    { target: { tagName: "DIV", isContentEditable: true } },
    { target: h.searchInput },
  ]) {
    event = makeKeyEvent("ArrowDown", overrides);
    h.doc.dispatch("keydown", event);
    assert.equal(event.prevented, 0, `ignored ${JSON.stringify(overrides)}`);
  }
  assert.deepEqual(h.controller.calls, []);

  // Native controls keep their own Enter/Space activation; menu activate is not called.
  h.controller.calls.length = 0;
  focusBefore = h.focus.calls;
  const nativeTargets = [
    { tagName: "BUTTON" },
    { tagName: "A", href: "#play" },
    { tagName: "SUMMARY" },
    { tagName: "LABEL", htmlFor: "play-rom-input" },
    { tagName: "DIV", role: "button" },
    { tagName: "DIV", role: "link" },
    { tagName: "DIV", role: "tab" },
    { tagName: "DIV", getAttribute(name) { return name === "role" ? "menuitem" : null; } },
    h.searchInput,
  ];
  for (const target of nativeTargets) {
    for (const key of ["Enter", " "]) {
      event = makeKeyEvent(key, { target });
      h.doc.dispatch("keydown", event);
      assert.equal(event.prevented, 0, `native control ${target.tagName} ${key} not hijacked`);
    }
  }
  assert.deepEqual(h.controller.calls, []);
  assert.equal(h.focus.calls, focusBefore);

  // The wheel stage (role=listbox) is deliberately not a native control.
  h.controller.calls.length = 0;
  event = makeKeyEvent("Enter", { target: { tagName: "DIV", role: "listbox" } });
  h.doc.dispatch("keydown", event);
  assert.equal(event.prevented, 1);
  assert.deepEqual(h.controller.calls, [["activate"]]);

  // Other navigation commands still work when focus is on a native control.
  h.controller.calls.length = 0;
  event = makeKeyEvent("ArrowDown", { target: { tagName: "BUTTON" } });
  h.doc.dispatch("keydown", event);
  assert.equal(event.prevented, 1);
  assert.deepEqual(h.controller.calls, [["move", 1]]);
  event = makeKeyEvent("ArrowRight", { target: { tagName: "A", href: "/x" } });
  h.doc.dispatch("keydown", event);
  assert.equal(event.prevented, 1);
  assert.deepEqual(h.controller.calls, [["move", 1], ["hop", 1]]);
  h.controller.backResult = "pop";
  event = makeKeyEvent("Escape", { target: { tagName: "DIV", role: "button" } });
  h.doc.dispatch("keydown", event);
  assert.equal(event.prevented, 1);
  assert.deepEqual(h.controller.calls, [["move", 1], ["hop", 1], ["back"]]);
  event = makeKeyEvent("F1", { target: { tagName: "BUTTON" } });
  const nativeSearchFocusBefore = h.searchInput.focusCalls;
  h.doc.dispatch("keydown", event);
  assert.equal(event.prevented, 1);
  assert.equal(h.searchInput.focusCalls, nativeSearchFocusBefore + 1);

  // Search focus action.
  h.controller.calls.length = 0;
  focusBefore = h.focus.calls;
  const searchFocusBefore = h.searchInput.focusCalls;
  const selectBefore = h.searchInput.selectCalls;
  event = makeKeyEvent("F1");
  h.doc.dispatch("keydown", event);
  assert.equal(event.prevented, 1);
  assert.equal(h.searchInput.focusCalls, searchFocusBefore + 1);
  assert.equal(h.searchInput.selectCalls, selectBefore + 1);
  assert.equal(h.focus.calls, focusBefore);
  assert.deepEqual(h.controller.calls, []);

  event = makeKeyEvent("/", { code: "Slash" });
  h.doc.dispatch("keydown", event);
  assert.equal(event.prevented, 1);
  assert.equal(h.searchInput.focusCalls, searchFocusBefore + 2);
  assert.equal(h.searchInput.selectCalls, selectBefore + 2);

  event = makeKeyEvent("F1", { repeat: true });
  h.doc.dispatch("keydown", event);
  assert.equal(event.prevented, 0);
  assert.equal(h.searchInput.focusCalls, searchFocusBefore + 2);

  event = makeKeyEvent("F1", { target: { tagName: "INPUT" } });
  h.doc.dispatch("keydown", event);
  assert.equal(event.prevented, 0);
  assert.equal(h.searchInput.focusCalls, searchFocusBefore + 2);

  h.setBlocked(true);
  event = makeKeyEvent("F1");
  h.doc.dispatch("keydown", event);
  assert.equal(event.prevented, 0);
  assert.equal(h.searchInput.focusCalls, searchFocusBefore + 2);
  h.setBlocked(false);

  h.input.destroy();
}

// 5. Search input keydown routing.
{
  const h = createHarness();
  const onSearch = (key, overrides = {}) => {
    const event = makeKeyEvent(key, { target: h.searchInput, ...overrides });
    h.searchInput.dispatch("keydown", event);
    return event;
  };

  let event = onSearch("ArrowDown");
  assert.equal(event.prevented, 1);
  assert.deepEqual(h.controller.calls, [["move", 1]]);
  assert.equal(h.focus.calls, 0);

  // The document handler ignores the same search-input target.
  const docEvent = makeKeyEvent("ArrowDown", { target: h.searchInput });
  h.doc.dispatch("keydown", docEvent);
  assert.equal(docEvent.prevented, 0);
  assert.deepEqual(h.controller.calls, [["move", 1]]);

  event = onSearch("ArrowUp");
  assert.equal(event.prevented, 1);
  assert.deepEqual(h.controller.calls, [["move", 1], ["move", -1]]);

  h.controller.calls.length = 0;
  for (const key of ["a", "Backspace", "ArrowLeft", "ArrowRight", "Delete", "Tab"]) {
    event = onSearch(key);
    assert.equal(event.prevented, 0, `typing ${key} untouched`);
  }
  assert.deepEqual(h.controller.calls, []);

  // Enter activates only for a nonempty query with results, and not on repeat.
  h.controller.calls.length = 0;
  h.controller.snapshot = { isSearch: true, query: "mario", items: [{ key: "m1" }], count: 1 };
  h.searchInput.value = "mario";
  event = onSearch("Enter");
  assert.equal(event.prevented, 1);
  assert.deepEqual(h.controller.calls, [["activate"]]);
  event = onSearch("Enter", { repeat: true });
  assert.equal(event.prevented, 0);
  assert.deepEqual(h.controller.calls, [["activate"]]);
  for (const overrides of [{ shiftKey: true }, { ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
    event = onSearch("Enter", overrides);
    assert.equal(event.prevented, 0);
  }
  assert.deepEqual(h.controller.calls, [["activate"]]);

  h.controller.snapshot = { isSearch: false, query: "", items: [], count: 0 };
  h.searchInput.value = "";
  event = onSearch("Enter");
  assert.equal(event.prevented, 0);
  assert.deepEqual(h.controller.calls, [["activate"]]);

  h.controller.snapshot = { isSearch: true, query: "zzz", items: [], count: 0 };
  h.searchInput.value = "zzz";
  event = onSearch("Enter");
  assert.equal(event.prevented, 0);
  assert.deepEqual(h.controller.calls, [["activate"]]);

  // Escape always clears/backs out and returns focus to the wheel.
  h.controller.calls.length = 0;
  h.controller.backResult = "search";
  event = onSearch("Escape");
  assert.equal(event.prevented, 1);
  assert.deepEqual(h.controller.calls, [["back"]]);
  assert.equal(h.searchInput.blurCalls, 1, "cleared search blurs the search input");
  assert.equal(h.focus.calls, 1, "cleared search returns focus to the wheel");

  h.controller.calls.length = 0;
  h.controller.backResult = "pop";
  event = onSearch("Escape");
  assert.equal(event.prevented, 1);
  assert.deepEqual(h.controller.calls, [["back"]]);
  assert.equal(h.searchInput.blurCalls, 2);
  assert.equal(h.focus.calls, 2);

  h.controller.calls.length = 0;
  h.controller.backResult = "root";
  event = onSearch("Escape");
  assert.equal(event.prevented, 1);
  assert.deepEqual(h.controller.calls, [["back"]]);
  assert.equal(h.searchInput.blurCalls, 3);
  assert.equal(h.focus.calls, 3);

  h.controller.calls.length = 0;
  event = onSearch("Escape", { repeat: true });
  assert.equal(event.prevented, 0);
  assert.deepEqual(h.controller.calls, []);

  h.setBlocked(true);
  h.controller.calls.length = 0;
  event = onSearch("ArrowDown");
  assert.equal(event.prevented, 0);
  assert.deepEqual(h.controller.calls, []);
  h.setBlocked(false);

  h.input.destroy();
}

// 5b. Esc clears search, focus lands on wheel: next Enter activates restored wheel, second Esc pops.
{
  const state = { searching: true, query: "mario", stackDepth: 2, activated: 0, pops: 0 };
  const controller = {
    calls: [],
    move(dir) { controller.calls.push(["move", dir]); },
    hop(dir) { controller.calls.push(["hop", dir]); },
    activate() {
      controller.calls.push(["activate"]);
      state.activated += 1;
      return { activated: true, kind: "category", item: { key: "mame" } };
    },
    back() {
      controller.calls.push(["back"]);
      if (state.searching) {
        state.searching = false;
        state.query = "";
        return "search";
      }
      if (state.stackDepth > 1) {
        state.stackDepth -= 1;
        state.pops += 1;
        return "pop";
      }
      return "root";
    },
    getSnapshot() {
      return {
        isSearch: state.searching,
        searching: state.searching,
        query: state.query,
        items: state.searching ? [{ key: "m1" }] : [{ key: "mame", kind: "category" }],
        count: state.searching ? 1 : 1,
      };
    },
  };
  const h = createHarness({ controller });
  h.searchInput.value = "mario";

  let event = makeKeyEvent("Escape", { target: h.searchInput });
  h.searchInput.dispatch("keydown", event);
  assert.equal(event.prevented, 1);
  assert.deepEqual(controller.calls, [["back"]]);
  assert.equal(h.searchInput.blurCalls, 1);
  assert.equal(h.focus.calls, 1, "focus restored to wheel after clearing search");
  assert.equal(state.searching, false);
  assert.equal(h.searchInput.value, "mario", "controller owns clearing the input value");

  // Next Enter is handled by the document/wheel path and activates the restored wheel item.
  event = makeKeyEvent("Enter");
  h.doc.dispatch("keydown", event);
  assert.equal(event.prevented, 1);
  assert.deepEqual(controller.calls, [["back"], ["activate"]]);
  assert.equal(state.activated, 1);
  assert.equal(state.pops, 0);
  assert.equal(h.focus.calls, 2, "wheel activation keeps focus on wheel");

  // Second Esc backs out of the restored wheel.
  event = makeKeyEvent("Escape");
  h.doc.dispatch("keydown", event);
  assert.equal(event.prevented, 1);
  assert.deepEqual(controller.calls, [["back"], ["activate"], ["back"]]);
  assert.equal(state.pops, 1);
  assert.equal(state.stackDepth, 1);
  assert.equal(h.focus.calls, 3, "popping wheel keeps focus on wheel");

  h.input.destroy();
}

// 6. Gamepad direction repeat and edge triggers.
{
  const h = createHarness();
  h.setPads([padWith({})]);
  h.driver.frame(1000);
  assert.deepEqual(h.controller.calls, []);

  // Move repeat: initial press, then 320ms delay, then 110ms rate.
  h.setPads([padWith({ buttons: { 13: true } })]);
  h.driver.frame(1000);
  assert.deepEqual(h.controller.calls, [["move", 1]]);
  h.driver.frame(1319);
  assert.equal(h.controller.calls.length, 1);
  h.driver.frame(1320);
  assert.equal(h.controller.calls.length, 2);
  h.driver.frame(1429);
  assert.equal(h.controller.calls.length, 2);
  h.driver.frame(1430);
  assert.equal(h.controller.calls.length, 3);

  // Direction change fires immediately and restarts the delay.
  h.setPads([padWith({ buttons: { 12: true } })]);
  h.driver.frame(1540);
  assert.deepEqual(h.controller.calls.slice(3), [["move", -1]]);
  h.driver.frame(1859);
  assert.equal(h.controller.calls.length, 4);
  h.driver.frame(1860);
  assert.equal(h.controller.calls.length, 5);

  // Hop repeat uses its own delay/rate.
  h.controller.calls.length = 0;
  h.setPads([padWith({})]);
  h.driver.frame(1900);
  h.setPads([padWith({ buttons: { 15: true } })]);
  h.driver.frame(2000);
  assert.deepEqual(h.controller.calls, [["hop", 1]]);
  h.driver.frame(2349);
  assert.equal(h.controller.calls.length, 1);
  h.driver.frame(2350);
  assert.equal(h.controller.calls.length, 2);
  h.driver.frame(2529);
  assert.equal(h.controller.calls.length, 2);
  h.driver.frame(2530);
  assert.equal(h.controller.calls.length, 3);

  // A activates once; A+Start in the same frame still activates once; Start alone activates.
  h.controller.calls.length = 0;
  h.setPads([padWith({})]);
  h.driver.frame(3000);
  h.setPads([padWith({ buttons: { 0: true } })]);
  h.driver.frame(3100);
  assert.deepEqual(h.controller.calls, [["activate"]]);
  h.driver.frame(3200);
  assert.deepEqual(h.controller.calls, [["activate"]]);
  h.setPads([padWith({})]);
  h.driver.frame(3300);
  h.setPads([padWith({ buttons: { 0: true, 9: true } })]);
  h.driver.frame(3400);
  assert.deepEqual(h.controller.calls, [["activate"], ["activate"]]);
  h.driver.frame(3500);
  assert.deepEqual(h.controller.calls, [["activate"], ["activate"]]);
  h.setPads([padWith({})]);
  h.driver.frame(3600);
  h.setPads([padWith({ buttons: { 9: true } })]);
  h.driver.frame(3700);
  assert.deepEqual(h.controller.calls, [["activate"], ["activate"], ["activate"]]);

  // RB focuses search once per press (no repeat).
  h.setPads([padWith({})]);
  h.driver.frame(3800);
  const wheelFocusBefore = h.focus.calls;
  const searchFocusBefore = h.searchInput.focusCalls;
  const selectBefore = h.searchInput.selectCalls;
  h.setPads([padWith({ buttons: { 5: true } })]);
  h.driver.frame(3900);
  assert.equal(h.searchInput.focusCalls, searchFocusBefore + 1);
  assert.equal(h.searchInput.selectCalls, selectBefore + 1);
  assert.equal(h.focus.calls, wheelFocusBefore);
  h.driver.frame(4000);
  assert.equal(h.searchInput.focusCalls, searchFocusBefore + 1);

  // B backs out once per press and refocuses the wheel unless search remains active.
  h.setPads([padWith({})]);
  h.driver.frame(4100);
  h.controller.calls.length = 0;
  h.controller.backResult = "pop";
  h.controller.snapshot = { isSearch: false, query: "", items: [], count: 0 };
  let focusBefore = h.focus.calls;
  h.setPads([padWith({ buttons: { 1: true } })]);
  h.driver.frame(4200);
  assert.deepEqual(h.controller.calls, [["back"]]);
  assert.equal(h.focus.calls, focusBefore + 1);
  h.driver.frame(4300);
  assert.deepEqual(h.controller.calls, [["back"]]);

  h.setPads([padWith({})]);
  h.driver.frame(4400);
  h.controller.calls.length = 0;
  h.controller.backResult = "search";
  h.controller.snapshot = { isSearch: false, query: "", items: [], count: 0 };
  focusBefore = h.focus.calls;
  h.setPads([padWith({ buttons: { 1: true } })]);
  h.driver.frame(4500);
  assert.deepEqual(h.controller.calls, [["back"]]);
  assert.equal(h.focus.calls, focusBefore + 1, "cleared search returns focus to wheel");

  h.setPads([padWith({})]);
  h.driver.frame(4600);
  h.controller.calls.length = 0;
  h.controller.backResult = "pop";
  h.controller.snapshot = { isSearch: true, query: "mario", items: [{}], count: 1 };
  focusBefore = h.focus.calls;
  h.setPads([padWith({ buttons: { 1: true } })]);
  h.driver.frame(4700);
  assert.deepEqual(h.controller.calls, [["back"]]);
  assert.equal(h.focus.calls, focusBefore, "search still active keeps focus");

  h.input.destroy();

  // Search input focus does not block gamepad input; custom delays/deadzone apply.
  const hCustom = createHarness({
    inputOptions: { repeatDelay: 100, hopRepeatDelay: 150, hopRepeatRate: 70, deadzone: 0.3 },
  });
  hCustom.doc.activeElement = hCustom.searchInput;
  hCustom.setPads([padWith({ axes: [0.4, 0] })]);
  hCustom.driver.frame(100);
  assert.deepEqual(hCustom.controller.calls, [["hop", 1]]);
  hCustom.driver.frame(249);
  assert.equal(hCustom.controller.calls.length, 1);
  hCustom.driver.frame(250);
  assert.equal(hCustom.controller.calls.length, 2);
  hCustom.driver.frame(319);
  assert.equal(hCustom.controller.calls.length, 2);
  hCustom.driver.frame(320);
  assert.equal(hCustom.controller.calls.length, 3);
  hCustom.setPads([padWith({ axes: [0.4, 0], buttons: { 0: true } })]);
  hCustom.driver.frame(380);
  assert.deepEqual(hCustom.controller.calls.slice(3), [["activate"]]);
  hCustom.input.destroy();
}

// 7. Gamepad latch semantics (held button across modal close cannot fire; release clears).
{
  const h = createHarness();
  h.setBlocked(true);
  h.setPads([padWith({ buttons: { 0: true } })]);
  h.driver.frame(100);
  h.driver.frame(200);
  assert.deepEqual(h.controller.calls, []);

  h.setBlocked(false);
  h.driver.frame(300);
  h.driver.frame(400);
  assert.deepEqual(h.controller.calls, [], "held A across close must not activate");

  h.setPads([padWith({})]);
  h.driver.frame(500);
  assert.deepEqual(h.controller.calls, []);
  h.setPads([padWith({ buttons: { 0: true } })]);
  h.driver.frame(600);
  assert.deepEqual(h.controller.calls, [["activate"]], "fresh press after release activates");
  h.input.destroy();

  // Released while blocked: latch clears and a fresh press after close works.
  const hReleased = createHarness();
  hReleased.setBlocked(true);
  hReleased.setPads([padWith({ buttons: { 0: true } })]);
  hReleased.driver.frame(100);
  assert.deepEqual(hReleased.controller.calls, []);
  hReleased.setPads([padWith({})]);
  hReleased.driver.frame(150);
  hReleased.setBlocked(false);
  hReleased.setPads([padWith({ buttons: { 0: true } })]);
  hReleased.driver.frame(200);
  assert.deepEqual(hReleased.controller.calls, [["activate"]]);
  hReleased.input.destroy();

  // No pad sets the latch until a connected pad reports all edge buttons released.
  const hNoPad = createHarness();
  hNoPad.setPads([]);
  hNoPad.driver.frame(100);
  hNoPad.setPads([padWith({ buttons: { 9: true } })]);
  hNoPad.driver.frame(200);
  assert.deepEqual(hNoPad.controller.calls, [], "button held across no-pad connection is latched");
  hNoPad.setPads([padWith({})]);
  hNoPad.driver.frame(300);
  hNoPad.setPads([padWith({ buttons: { 9: true } })]);
  hNoPad.driver.frame(400);
  assert.deepEqual(hNoPad.controller.calls, [["activate"]]);
  hNoPad.input.destroy();

  // Blocked frames reset directions and do not dispatch moves.
  const hDir = createHarness();
  hDir.setBlocked(true);
  hDir.setPads([padWith({ buttons: { 13: true } })]);
  hDir.driver.frame(100);
  assert.deepEqual(hDir.controller.calls, []);
  hDir.setBlocked(false);
  hDir.driver.frame(200);
  assert.deepEqual(hDir.controller.calls, [["move", 1]], "unblocked held direction starts fresh");
  hDir.input.destroy();
}

// 8. Errors, missing APIs, destroy cleanup and focusTarget elements.
{
  // Throwing getGamepads never escapes the loop and does not kill keyboard input.
  const hThrows = createHarness();
  hThrows.setGamepadsThrows(true);
  assert.doesNotThrow(() => {
    hThrows.driver.frame(100);
    hThrows.driver.frame(200);
  });
  assert.equal(hThrows.driver.pending(), 1);
  const keyEvent = makeKeyEvent("ArrowDown");
  hThrows.doc.dispatch("keydown", keyEvent);
  assert.deepEqual(hThrows.controller.calls, [["move", 1]]);
  hThrows.input.destroy();

  // Missing navigator.getGamepads.
  const hNoApi = createHarness();
  hNoApi.nav.getGamepads = undefined;
  assert.doesNotThrow(() => {
    hNoApi.driver.frame(100);
  });
  assert.equal(hNoApi.driver.pending(), 1);
  hNoApi.input.destroy();

  // Missing requestAnimationFrame/navigator does not throw; destroy is safe.
  const doc = createFakeDocument();
  const controller = createMockController();
  const module = { exports: {} };
  const win = { document: doc, performance: { now: () => 0 } };
  new Function("module", "window", menuInputSource)(module, win);
  const noRafInput = module.exports.createMenuInput({ controller });
  assert.equal(typeof noRafInput.destroy, "function");
  assert.equal(typeof noRafInput.refresh, "function");
  const noRafKey = makeKeyEvent("ArrowDown");
  doc.dispatch("keydown", noRafKey);
  assert.deepEqual(controller.calls, [["move", 1]]);
  noRafInput.destroy();
  assert.equal(doc.listenerCount("keydown"), 0);

  // destroy removes exactly its listeners and cancels rAF, and is idempotent.
  const hDestroy = createHarness();
  assert.equal(hDestroy.doc.listenerCount("keydown"), 1);
  assert.equal(hDestroy.searchInput.listenerCount("keydown"), 1);
  assert.equal(hDestroy.driver.pending(), 1);
  hDestroy.input.destroy();
  assert.equal(hDestroy.doc.listenerCount("keydown"), 0);
  assert.equal(hDestroy.searchInput.listenerCount("keydown"), 0);
  assert.equal(hDestroy.driver.pending(), 0);
  hDestroy.input.destroy();
  const afterDestroy = makeKeyEvent("ArrowDown");
  hDestroy.doc.dispatch("keydown", afterDestroy);
  hDestroy.setPads([padWith({ buttons: { 0: true } })]);
  hDestroy.driver.frame(100);
  assert.deepEqual(hDestroy.controller.calls, []);

  // focusTarget may be an element with its own focus().
  const stage = {
    focusCalls: 0,
    focus() { stage.focusCalls += 1; },
  };
  const hElement = createHarness({ focusTarget: stage });
  const moveKey = makeKeyEvent("ArrowDown");
  hElement.doc.dispatch("keydown", moveKey);
  assert.deepEqual(hElement.controller.calls, [["move", 1]]);
  assert.equal(stage.focusCalls, 1);
  hElement.input.destroy();
}

// 8. TV remote keycodes, remote repeat throttling, and pad selection.
{
  const { remoteKeyFromEvent } = MenuInput;
  assert.equal(remoteKeyFromEvent({ keyCode: 38 }), "ArrowUp");
  assert.equal(remoteKeyFromEvent({ keyCode: 40 }), "ArrowDown");
  assert.equal(remoteKeyFromEvent({ keyCode: 13 }), "Enter");
  assert.equal(remoteKeyFromEvent({ keyCode: 461 }), "Escape");
  assert.equal(remoteKeyFromEvent({ keyCode: 10009 }), "Escape");
  assert.equal(remoteKeyFromEvent({ keyCode: 29443 }), "Enter");
  assert.equal(remoteKeyFromEvent({ key: "GoBack" }), "Escape");
  assert.equal(remoteKeyFromEvent({ key: "a", code: "KeyA" }), "");

  assert.equal(classifyKey({ key: "Unidentified", keyCode: 38 }), "move-prev");
  assert.equal(classifyKey({ key: "Unidentified", keyCode: 40 }), "move-next");
  assert.equal(classifyKey({ key: "Unidentified", keyCode: 39 }), "hop-next");
  assert.equal(classifyKey({ key: "Unidentified", keyCode: 37 }), "hop-prev");
  assert.equal(classifyKey({ key: "Unidentified", keyCode: 13 }), "activate");
  assert.equal(classifyKey({ key: "Unidentified", keyCode: 461 }), "back");
  assert.equal(classifyKey({ key: "Unidentified", keyCode: 10009 }), "back");
  assert.equal(classifyKey({ key: "Unidentified", keyCode: 29443 }), "activate");
  assert.equal(classifyKey({ key: "GoBack" }), "back");

  // Standard desktop events are NOT remote-only, so desktop repeat is untouched.
  assert.equal(remoteKeyFromEvent({ key: "ArrowDown", code: "ArrowDown", keyCode: 40 }), "");
  const hDesk = createHarness();
  hDesk.setPads([]);
  hDesk.doc.dispatch("keydown", makeKeyEvent("ArrowDown", { keyCode: 40 }));
  hDesk.doc.dispatch("keydown", makeKeyEvent("ArrowDown", { keyCode: 40, repeat: true }));
  assert.deepEqual(hDesk.controller.calls, [["move", 1], ["move", 1]], "desktop repeat with keyCode is not throttled");
  hDesk.input.destroy();

  // Remote repeat: a rapid remote repeat is swallowed (prevented) instead of moving twice.
  const h = createHarness();
  h.setPads([]);
  const first = makeKeyEvent("Unidentified", { keyCode: 40 });
  h.doc.dispatch("keydown", first);
  assert.deepEqual(h.controller.calls, [["move", 1]]);
  const rapid = makeKeyEvent("Unidentified", { keyCode: 40, repeat: true });
  h.doc.dispatch("keydown", rapid);
  assert.equal(rapid.prevented, 1, "rapid remote repeat prevented");
  assert.deepEqual(h.controller.calls, [["move", 1]], "rapid remote repeat swallowed");
  // A non-remote repeat still routes as before.
  const desktopRepeat = makeKeyEvent("ArrowDown", { repeat: true });
  h.doc.dispatch("keydown", desktopRepeat);
  assert.deepEqual(h.controller.calls, [["move", 1], ["move", 1]]);
  h.input.destroy();

  // Pad selection prefers standard mapping and skips TV virtual remotes.
  const hPad = createHarness();
  const nonStandard = padWith({ buttons: { 0: true } });
  const standard = padWith({ buttons: { 9: true } });
  standard.mapping = "standard";
  const virtualRemote = padWith({ buttons: { 0: true } });
  virtualRemote.id = "webOS Virtual Smart Remote";
  virtualRemote.mapping = "";
  hPad.setPads([virtualRemote, nonStandard, standard]);
  hPad.driver.frame(100);
  assert.deepEqual(hPad.controller.calls, [["activate"]], "standard-mapped pad chosen over non-standard and virtual remote");
  hPad.input.destroy();

  // TV remote keycodes work inside the search input too.
  const hSearch = createHarness();
  hSearch.controller.snapshot = { isSearch: true, query: "x", items: [{ key: "1" }], count: 1 };
  hSearch.searchInput.value = "x";
  const dispatchSearch = (overrides) => {
    const event = makeKeyEvent("Unidentified", { target: hSearch.searchInput, ...overrides });
    hSearch.searchInput.dispatch("keydown", event);
    return event;
  };
  let sev = dispatchSearch({ keyCode: 40 });
  assert.equal(sev.prevented, 1);
  assert.deepEqual(hSearch.controller.calls, [["move", 1]]);
  // Rapid remote repeat in search is throttled too.
  const searchRepeat = dispatchSearch({ keyCode: 40, repeat: true });
  assert.equal(searchRepeat.prevented, 1);
  assert.deepEqual(hSearch.controller.calls, [["move", 1]]);
  sev = dispatchSearch({ keyCode: 13 });
  assert.equal(sev.prevented, 1);
  assert.deepEqual(hSearch.controller.calls, [["move", 1], ["activate"]]);
  hSearch.controller.backResult = "search";
  sev = dispatchSearch({ keyCode: 461 });
  assert.equal(sev.prevented, 1);
  assert.deepEqual(hSearch.controller.calls, [["move", 1], ["activate"], ["back"]]);
  hSearch.input.destroy();
}

// 9. beforeInput interrupts intro only when an action is actually routed.
{
  const order = [];
  const controller = createMockController();
  const wrap = (name) => {
    const original = controller[name];
    controller[name] = function () {
      order.push(`controller:${name}`);
      return original.apply(controller, arguments);
    };
  };
  for (const name of ["move", "hop", "activate", "back"]) wrap(name);
  const h = createHarness({
    controller,
    inputOptions: { beforeInput: () => order.push("before") },
  });
  h.setPads([]);

  const arrow = makeKeyEvent("ArrowDown");
  h.doc.dispatch("keydown", arrow);
  assert.deepEqual(order, ["before", "controller:move"]);
  assert.equal(arrow.prevented, 1);

  order.length = 0;
  const slash = makeKeyEvent("/");
  h.doc.dispatch("keydown", slash);
  assert.deepEqual(order, ["before"]);
  assert.equal(h.focus.calls, 1);

  order.length = 0;
  const activate = makeKeyEvent("Enter");
  h.doc.dispatch("keydown", activate);
  assert.deepEqual(order, ["before", "controller:activate"]);

  order.length = 0;
  const ignored = makeKeyEvent("q");
  h.doc.dispatch("keydown", ignored);
  assert.deepEqual(order, [], "unmapped key does not interrupt");

  order.length = 0;
  h.controller.snapshot = { isSearch: true, query: "x", items: [{ key: "1" }], count: 1 };
  h.searchInput.value = "x";
  const typing = makeKeyEvent("a", { target: h.searchInput });
  h.searchInput.dispatch("keydown", typing);
  assert.deepEqual(order, [], "typing does not interrupt");

  order.length = 0;
  const searchMove = makeKeyEvent("ArrowDown", { target: h.searchInput });
  h.searchInput.dispatch("keydown", searchMove);
  assert.deepEqual(order, ["before", "controller:move"]);

  order.length = 0;
  h.setBlocked(true);
  h.doc.dispatch("keydown", makeKeyEvent("ArrowDown"));
  assert.deepEqual(order, [], "blocked input does not interrupt");
  h.setBlocked(false);

  order.length = 0;
  h.setPads([padWith({ buttons: { 0: true } })]);
  h.driver.frame(50);
  assert.deepEqual(order, ["before", "controller:activate"]);
  h.setPads([]);
  h.driver.frame(60);
  order.length = 0;
  h.input.destroy();
  h.doc.dispatch("keydown", makeKeyEvent("ArrowDown"));
  assert.deepEqual(order, [], "destroyed input does not interrupt");
  assert.equal(h.doc.listenerCount("keydown"), 0);
}

console.log("menu-input tests passed");
