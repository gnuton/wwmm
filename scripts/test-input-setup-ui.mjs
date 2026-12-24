import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const core = require('../input-setup-core.cjs');
const controls = require('../controls.cjs');
const device = require('../device.cjs');

const uiSource = readFileSync(new URL('../input-setup.js', import.meta.url), 'utf8');
const indexSource = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const stylesSource = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const playerSource = readFileSync(new URL('../player.js', import.meta.url), 'utf8');
const appSource = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const swSource = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

function loadUi() {
  const module = { exports: {} };
  const fakeWindow = {
    WWWMAMEInputSetup: core,
    WWWMAMEControls: controls,
    WWWMAMEDevice: device,
  };
  new Function('module', 'window', uiSource)(module, fakeWindow);
  assert.equal(fakeWindow.WWWMAMEInputSetupUI, module.exports, 'browser global and module.exports must match');
  return module.exports;
}

const ui = loadUi();

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    writes: 0,
    getItem(key) { return data.has(key) ? data.get(key) : null; },
    setItem(key, value) { this.writes += 1; data.set(key, String(value)); },
    removeItem(key) { data.delete(key); },
  };
}

function pad(overrides = {}) {
  return { connected: true, id: 'Xbox pad', mapping: 'standard', buttons: [], axes: [], ...overrides };
}

function pointerContext(overrides = {}) {
  return {
    game: { id: 'centiped', title: 'Centipede', players: '2' },
    entry: { id: 'centiped', primaryControl: 'trackball', mappingClass: 'fbneo-generic', buttons: 2 },
    deviceInfo: { hasFinePointer: true, hasTouch: false },
    gamePads: [],
    mappingClass: 'fbneo-generic',
    touchPreset: { id: 'trackball', label: 'Analog stick + 2 buttons + Coin/Start', settings: [{ type: 'zone' }] },
    ...overrides,
  };
}

function joystickContext(overrides = {}) {
  return {
    game: { id: 'pacman', title: 'Pac-Man', players: '1' },
    entry: { id: 'pacman', primaryControl: 'joystick', mappingClass: 'fbneo-generic', buttons: 0 },
    deviceInfo: { hasFinePointer: true, hasTouch: false },
    gamePads: [],
    mappingClass: 'fbneo-generic',
    ...overrides,
  };
}

function settingsContext(overrides = {}) {
  return {
    game: null,
    entry: null,
    deviceInfo: { hasFinePointer: true, hasTouch: false },
    gamePads: [],
    mappingClass: 'fbneo-generic',
    primaryControl: 'trackball',
    ...overrides,
  };
}

function test(name, fn) {
  try {
    fn();
    console.log(`ok - ${name}`);
  } catch (error) {
    console.error(`FAIL - ${name}`);
    throw error;
  }
}

test('first launch starts at count, caps tiles, seeds layout, and leaves methods blank', () => {
  const storage = memoryStorage({
    [core.LEGACY_PRESET_KEY]: 'keyboard-wasd',
    [core.LEGACY_TRACKBALL_KEY]: 'on',
  });
  const state = ui.createSession({ mode: 'launch', storage, context: pointerContext() });
  assert.equal(storage.writes, 0, 'reading legacy keys must not write storage');
  assert.equal(state.step, 'count');
  assert.equal(state.setup.playerCount, 1);
  assert.equal(state.setup.keyboardLayout, 'keyboard-wasd');
  assert.deepEqual(state.setup.players.map((p) => p.method || null), [null, null, null, null]);
  assert.equal(state.firstRun, true);

  const vm = ui.getViewModel(state);
  assert.equal(vm.maxPlayers, 2);
  assert.equal(vm.count.options.length, 4);
  assert.equal(vm.count.options[0].selected, true);
  assert.equal(vm.count.options[1].disabled, false);
  assert.equal(vm.count.options[2].disabled, true);
  assert.equal(vm.count.options[3].disabled, true);
  assert.match(vm.count.options[2].reason, /Max 2 players for this game/);
  assert.equal(vm.count.options[2].shortReason, 'Max 2');
  assert.match(vm.count.subtitle, /up to 2 players/);

  assert.equal(ui.selectCount(state, 4), state, 'disabled count cannot be selected');
  const two = ui.selectCount(state, 2);
  assert.equal(two.setup.playerCount, 2);
  const methods = ui.countContinue(two);
  assert.equal(methods.step, 'methods');
  assert.equal(methods.activePlayer, 0);

  const mvm = ui.getViewModel(methods);
  assert.equal(mvm.methods.selectedMethod, null, 'no method is preselected on first run');
  assert.equal(mvm.methods.continueDisabled, true);
  assert.equal(mvm.methods.options.length, 4);
  const byId = Object.fromEntries(mvm.methods.options.map((o) => [o.id, o]));
  assert.equal(byId.gamepad.available, true);
  assert.equal(byId.gamepad.disabled, false);
  assert.match(byId.gamepad.warning, /No connected controller for Player 1/);
  assert.equal(byId.gamepad.shortWarning, 'No controller awake');
  assert.equal(byId.keyboard.available, true);
  assert.equal(byId.trackball.available, true);
  assert.equal(byId.touch.available, false);
  assert.equal(byId.touch.disabled, true);
  assert.match(byId.touch.reason, /touch-capable device/);
  assert.equal(byId.touch.shortReason, 'No touchscreen');
  assert.equal(mvm.methods.issue, '');
  assert.equal(mvm.methods.continueDisabled, true);
  assert.equal(mvm.methods.layout.show, false);
  assert.match(mvm.methods.detail.text, /Choose how Player 1 will play/);
  assert.equal(mvm.playerTabs[0].label, 'Choose');
  assert.equal(mvm.playerTabs[1].label, 'Choose');

  assert.equal(ui.chooseMethod(methods, 'touch'), methods, 'unavailable method selection is rejected');
  assert.equal(ui.methodsContinue(methods), methods, 'incomplete setup cannot continue');
  assert.equal(storage.writes, 0);
});

test('choosing methods auto-advances, persists on completion, and builds launch config', () => {
  const storage = memoryStorage();
  let state = ui.countContinue(ui.selectCount(
    ui.createSession({ mode: 'launch', storage, context: pointerContext() }),
    2
  ));
  state = ui.chooseMethod(state, 'gamepad');
  assert.equal(state.activePlayer, 1, 'auto-advance to next unanswered player');
  assert.equal(state.setup.players[0].method, 'gamepad');
  assert.equal(state.setup.players[1].method || null, null);
  let vm = ui.getViewModel(state);
  assert.equal(vm.methods.selectedMethod, null);
  assert.ok(vm.methods.warnings.some((w) => /No controller detected for P1/.test(w.text)));
  assert.match(vm.methods.statusText, /1 player still need/);

  state = ui.chooseMethod(state, 'trackball');
  assert.equal(state.activePlayer, 1);
  assert.equal(state.setup.players[1].method, 'trackball');
  vm = ui.getViewModel(state);
  assert.equal(vm.methods.allValid, true);
  assert.equal(vm.methods.continueDisabled, false);
  assert.match(vm.methods.statusText, /All players ready/);

  const ready = ui.methodsContinue(state);
  assert.equal(ready.step, 'ready');
  assert.equal(ready.completed, true);
  assert.equal(storage.writes, 1);
  const stored = JSON.parse(storage.getItem(core.STORAGE_KEY));
  assert.equal(stored.playerCount, 2);
  assert.deepEqual(stored.players.slice(0, 2).map((p) => p.method), ['gamepad', 'trackball']);
  assert.equal(stored.keyboardLayout, 'keyboard-default');
  assert.equal(storage.getItem(core.LEGACY_PRESET_KEY), null);

  const rvm = ui.getViewModel(ready);
  assert.equal(rvm.step, 'ready');
  assert.equal(rvm.ready.canStart, true);
  assert.equal(rvm.ready.cards.length, 2);
  assert.equal(rvm.ready.cards[0].methodLabel, 'Controller');
  assert.match(rvm.ready.cards[0].detail, /D-pad/);
  assert.equal(rvm.ready.cards[1].methodLabel, 'Mouse / trackball');
  assert.match(rvm.ready.cards[1].layoutText, /F1–F6/);
  assert.ok(rvm.ready.warnings.some((w) => w.code === 'missing-gamepad'));
  assert.match(rvm.ready.warnings[0].text, /Not blocking start/);

  const config = ui.buildConfigForState(ready);
  assert.equal(config.ok, true);
  assert.equal(config.playerCount, 2);
  assert.equal(config.trackball.enabled, true);
  assert.equal(config.trackball.port, 2);
  assert.equal(config.trackball.optionKey, 'controller-port-device-p2');
  assert.equal(config.trackball.deviceId, '773');
  assert.equal(config.trackball.lockMouse, true);
  assert.equal(config.trackball.cdn, 'nightly');
  assert.equal(config.cdn, 'nightly');
  assert.equal(config.defaultOptions['controller-port-device-p2'], '773');
  assert.equal(config.defaultOptions.lockMouse, 'enabled');
  assert.ok(config.controls[0] && config.controls[1]);
});

test('keyboard layout chooser, companion resolution, and third-keyboard rule', () => {
  const storage = memoryStorage();
  let state = ui.countContinue(ui.selectCount(
    ui.createSession({
      mode: 'launch',
      storage,
      context: pointerContext({
        game: { id: 'sf2ce', title: 'Street Fighter II', players: '3' },
        entry: { id: 'sf2ce', primaryControl: 'joystick', mappingClass: 'fbneo-street-fighter', buttons: 6 },
        gamePads: [pad()],
      }),
    }),
    3
  ));
  state = ui.chooseMethod(state, 'keyboard');
  assert.equal(state.activePlayer, 1);
  state = ui.selectPlayer(state, 0);
  let vm = ui.getViewModel(state);
  assert.equal(vm.methods.layout.show, true);
  assert.equal(vm.methods.layout.options.length, 3);
  assert.equal(vm.methods.layout.value, 'keyboard-default');
  assert.equal(vm.methods.layout.options[0].selected, true);

  state = ui.chooseKeyboardLayout(state, 'keyboard-wasd');
  assert.equal(state.setup.keyboardLayout, 'keyboard-wasd');
  vm = ui.getViewModel(state);
  assert.equal(vm.methods.layout.options.find((o) => o.id === 'keyboard-wasd').selected, true);
  assert.equal(vm.methods.layout.label, 'WASD + JKL');

  // Player 2 keyboard gets the companion layout automatically.
  state = ui.chooseMethod(state, 'keyboard', 1);
  assert.equal(state.setup.players[1].method, 'keyboard');
  state = ui.selectPlayer(state, 2);
  vm = ui.getViewModel(state);
  const keyboardOption = vm.methods.options.find((o) => o.id === 'keyboard');
  assert.equal(keyboardOption.disabled, true);
  assert.match(keyboardOption.reason, /At most two keyboard/);
  assert.equal(keyboardOption.shortReason, 'Max 2 keyboards');
  assert.equal(ui.chooseMethod(state, 'keyboard').setup.players[2].method || null, null);

  state = ui.chooseMethod(state, 'gamepad', 2);
  state = ui.methodsContinue(state);
  assert.equal(state.step, 'ready');
  const readyVm = ui.getViewModel(state);
  assert.equal(readyVm.ready.cards[0].layoutText, 'WASD + JKL');
  assert.match(readyVm.ready.cards[0].detail, /W A S D/);
  assert.equal(readyVm.ready.cards[1].layoutText, 'Arrows + QERVBN');
  assert.match(readyVm.ready.cards[1].detail, /↑ ← ↓ →/);
  assert.match(readyVm.ready.cards[1].detail, /Q E R V B N/);
  const plan = controls.resolveControlsPlan(
    state.setup.players.slice(0, 3).map((p) => ({ method: p.method })),
    { keyboardLayout: state.setup.keyboardLayout, playerCount: 3 }
  );
  assert.deepEqual(plan.plan.map((p) => p.layout), ['keyboard-wasd', 'keyboard-companion-arrows', null]);
  assert.equal(storage.writes, 1);
});

test('saved setup later opens Ready directly and edits persist on completion', () => {
  const storage = memoryStorage();
  const saved = {
    version: 1,
    playerCount: 2,
    players: [{ method: 'keyboard' }, { method: 'gamepad' }, {}, {}],
    keyboardLayout: 'keyboard-arrows',
  };
  core.writeStoredSetup(storage, saved);
  const writes = storage.writes;
  let state = ui.createSession({
    mode: 'launch',
    storage,
    context: pointerContext({ game: { id: 'centiped', title: 'Centipede', players: '4' } }),
  });
  assert.equal(state.step, 'ready');
  assert.equal(storage.writes, writes, 'opening ready must not rewrite storage');
  let vm = ui.getViewModel(state);
  assert.equal(vm.ready.cards[0].layoutText, 'Arrows + ZXC');
  assert.equal(vm.ready.cards[1].methodLabel, 'Controller');

  state = ui.editSetup(state);
  assert.equal(state.step, 'methods');
  assert.equal(state.activePlayer, 0);
  assert.equal(state.setup.players[0].method, 'keyboard');
  vm = ui.getViewModel(state);
  assert.equal(vm.methods.continueDisabled, false);
  assert.equal(vm.methods.layout.value, 'keyboard-arrows');

  state = ui.methodsBack(state);
  assert.equal(state.step, 'count');
  assert.equal(state.setup.playerCount, 2);

  // Increase to 3 players and answer the new player before saving.
  state = ui.countContinue(ui.selectCount(state, 3));
  assert.equal(state.activePlayer, 2, 'count continue lands on the unanswered player');
  state = ui.chooseMethod(state, 'gamepad');
  vm = ui.getViewModel(state);
  assert.equal(vm.methods.allValid, true);
  state = ui.methodsContinue(state);
  assert.equal(state.step, 'ready');
  assert.equal(storage.writes, writes + 1);
  const stored = JSON.parse(storage.getItem(core.STORAGE_KEY));
  assert.equal(stored.playerCount, 3);
  assert.equal(stored.keyboardLayout, 'keyboard-arrows');
  assert.deepEqual(stored.players.slice(0, 3).map((p) => p.method), ['keyboard', 'gamepad', 'gamepad']);
});

test('reconciliation caps player count for launch without overwriting saved setup', () => {
  const storage = memoryStorage();
  const saved = {
    version: 1,
    playerCount: 4,
    players: [{ method: 'keyboard' }, { method: 'keyboard' }, { method: 'gamepad' }, { method: 'gamepad' }],
    keyboardLayout: 'keyboard-default',
  };
  core.writeStoredSetup(storage, saved);
  const before = storage.getItem(core.STORAGE_KEY);
  const writes = storage.writes;
  let state = ui.createSession({
    mode: 'launch',
    storage,
    context: pointerContext({
      game: { id: 'centiped', title: 'Centipede', players: '2' },
      gamePads: [pad(), pad()],
    }),
  });
  assert.equal(state.step, 'ready');
  assert.equal(state.setup.playerCount, 2);
  assert.equal(state.cappedInfo.capped, true);
  assert.equal(state.cappedInfo.originalPlayerCount, 4);
  assert.equal(storage.writes, writes, 'reconciliation must not write storage');
  assert.equal(storage.getItem(core.STORAGE_KEY), before);
  let vm = ui.getViewModel(state);
  assert.equal(vm.ready.cards.length, 2);
  assert.match(vm.ready.cappedNote, /Using 2 of 4 saved players/);
  assert.match(vm.ready.cappedNote, /unchanged/);
  const config = ui.buildConfigForState(state);
  assert.equal(config.playerCount, 2);
  assert.equal(config.ok, true);

  // Active edit can save the capped setup without touching storage until Continue.
  state = ui.editSetup(state);
  assert.equal(state.step, 'methods');
  assert.equal(storage.writes, writes);
  state = ui.methodsBack(state);
  assert.equal(ui.getViewModel(state).count.options[2].disabled, true);
  state = ui.countContinue(ui.selectCount(state, 1));
  state = ui.methodsContinue(state);
  assert.equal(state.step, 'ready');
  assert.equal(storage.writes, writes + 1);
  const stored = JSON.parse(storage.getItem(core.STORAGE_KEY));
  assert.equal(stored.playerCount, 1);
});

test('reconciliation marks unavailable saved methods for re-choice without silent substitution', () => {
  const storage = memoryStorage();
  const saved = {
    version: 1,
    playerCount: 2,
    players: [{ method: 'trackball' }, { method: 'keyboard' }, {}, {}],
    keyboardLayout: 'keyboard-default',
  };
  core.writeStoredSetup(storage, saved);
  const before = storage.getItem(core.STORAGE_KEY);
  const writes = storage.writes;
  let state = ui.createSession({ mode: 'launch', storage, context: joystickContext({ game: { id: 'joystick', title: 'Joystick', players: '2' } }) });
  assert.equal(state.step, 'methods');
  assert.equal(state.activePlayer, 0);
  assert.equal(state.setup.players[0].method || null, null, 'unavailable method is not silently kept');
  assert.equal(state.setup.players[1].method, 'keyboard', 'valid players are preserved');
  assert.equal(storage.writes, writes);
  assert.equal(storage.getItem(core.STORAGE_KEY), before);
  let vm = ui.getViewModel(state);
  assert.match(vm.methods.issue, /pointer-control/);
  assert.equal(vm.methods.options.find((o) => o.id === 'trackball').disabled, true);
  assert.equal(vm.methods.continueDisabled, true);
  assert.equal(vm.playerTabs[0].status, 'invalid');
  assert.equal(vm.playerTabs[0].label, 'Fix');

  state = ui.chooseMethod(state, 'gamepad');
  assert.equal(state.setup.players[0].method, 'gamepad');
  assert.equal(state.activePlayer, 0);
  vm = ui.getViewModel(state);
  assert.equal(vm.methods.issue, '');
  assert.equal(vm.methods.allValid, true);
  state = ui.methodsContinue(state);
  assert.equal(state.step, 'ready');
  assert.equal(storage.writes, writes + 1);
  const stored = JSON.parse(storage.getItem(core.STORAGE_KEY));
  assert.deepEqual(stored.players.slice(0, 2).map((p) => p.method), ['gamepad', 'keyboard']);

  // Invalid stored method names are preserved as re-choice issues too.
  const invalidStorage = memoryStorage({
    [core.STORAGE_KEY]: JSON.stringify({
      version: 1,
      playerCount: 1,
      players: [{ method: 'banana' }, {}, {}, {}],
      keyboardLayout: 'keyboard-default',
    }),
  });
  const invalidState = ui.createSession({ mode: 'launch', storage: invalidStorage, context: joystickContext() });
  assert.equal(invalidState.step, 'methods');
  assert.match(ui.getViewModel(invalidState).methods.issue, /invalid input method/i);
  assert.equal(invalidState.setup.players[0].method || null, null);
});

test('settings mode runs count -> methods -> save/close without a ready step', () => {
  const storage = memoryStorage();
  let state = ui.createSession({ mode: 'settings', storage, context: settingsContext() });
  assert.equal(state.step, 'count');
  assert.equal(state.setup.playerCount, 1);
  assert.deepEqual(state.setup.players.map((p) => p.method || null), [null, null, null, null]);
  let vm = ui.getViewModel(state);
  assert.equal(vm.mode, 'settings');
  assert.equal(vm.title, 'Players & inputs');
  assert.equal(vm.count.options.every((o) => !o.disabled), true);
  assert.equal(vm.methods.continueLabel, 'Save setup');

  state = ui.countContinue(ui.selectCount(state, 2));
  state = ui.chooseMethod(state, 'keyboard');
  state = ui.chooseMethod(state, 'gamepad');
  assert.equal(state.activePlayer, 1);
  const done = ui.methodsContinue(state);
  assert.equal(done.step, 'done');
  assert.equal(done.completed, true);
  assert.equal(ui.getViewModel(done).ready, null, 'settings mode does not show Ready/Start');
  assert.equal(storage.writes, 1);
  const desc = ui.describeSavedSetup(storage, settingsContext());
  assert.equal(desc.hasSaved, true);
  assert.equal(desc.status, 'stored');
  assert.match(desc.title, /2 players saved/);
  assert.match(desc.title, /Keyboard/);
  assert.match(desc.detail, /P1: Keyboard \(Arrows \+ JKL\)/);
  assert.match(desc.detail, /P2: Gamepad/);

  // Reopening settings prefills stored count/methods and saves edits.
  let reopened = ui.createSession({ mode: 'settings', storage, context: settingsContext() });
  assert.equal(reopened.step, 'count');
  assert.equal(reopened.setup.playerCount, 2);
  assert.deepEqual(reopened.setup.players.slice(0, 2).map((p) => p.method), ['keyboard', 'gamepad']);
  reopened = ui.countContinue(reopened);
  assert.equal(reopened.activePlayer, 0);
  reopened = ui.chooseKeyboardLayout(reopened, 'keyboard-wasd');
  reopened = ui.methodsContinue(reopened);
  assert.equal(reopened.step, 'done');
  const stored = JSON.parse(storage.getItem(core.STORAGE_KEY));
  assert.equal(stored.keyboardLayout, 'keyboard-wasd');
  assert.equal(storage.writes, 2);
});

test('legacy/missing/corrupt storage descriptions and legacy seeding', () => {
  const missing = ui.describeSavedSetup(memoryStorage(), settingsContext());
  assert.equal(missing.hasSaved, false);
  assert.equal(missing.status, 'missing');
  assert.match(missing.title, /No saved player setup/);
  assert.equal(missing.keyboardLayout, 'keyboard-default');

  const legacy = ui.describeSavedSetup(memoryStorage({ [core.LEGACY_PRESET_KEY]: 'keyboard-arrows' }), settingsContext());
  assert.equal(legacy.hasSaved, false);
  assert.equal(legacy.legacy, true);
  assert.equal(legacy.status, 'legacy');
  assert.equal(legacy.keyboardLayout, 'keyboard-arrows');
  assert.match(legacy.detail, /Legacy keys only seed the keyboard layout/);

  const legacySettings = ui.createSession({
    mode: 'settings',
    storage: memoryStorage({ [core.LEGACY_PRESET_KEY]: 'keyboard-arrows' }),
    context: settingsContext(),
  });
  assert.equal(legacySettings.setup.playerCount, 1);
  assert.equal(legacySettings.setup.keyboardLayout, 'keyboard-arrows');
  assert.deepEqual(legacySettings.setup.players.map((p) => p.method || null), [null, null, null, null]);

  const corrupt = ui.describeSavedSetup(memoryStorage({ [core.STORAGE_KEY]: '{broken' }), settingsContext());
  assert.equal(corrupt.hasSaved, false);
  assert.equal(corrupt.status, 'corrupt');
  const blocked = ui.describeSavedSetup(null, settingsContext());
  assert.equal(blocked.hasSaved, false);
  assert.equal(blocked.status, 'blocked');
});

test('edit setup no-op on capped launch preserves saved profile; real edits persist', () => {
  const storage = memoryStorage();
  const saved = {
    version: 1,
    playerCount: 4,
    players: [{ method: 'keyboard' }, { method: 'keyboard' }, { method: 'gamepad' }, { method: 'gamepad' }],
    keyboardLayout: 'keyboard-default',
  };
  core.writeStoredSetup(storage, saved);
  const before = storage.getItem(core.STORAGE_KEY);
  const writes = storage.writes;
  let state = ui.createSession({ mode: 'launch', storage, context: pointerContext({ gamePads: [pad(), pad()] }) });
  assert.equal(state.step, 'ready');
  assert.equal(state.setup.playerCount, 2);
  assert.equal(state.savedProfile.playerCount, 4);

  // Open edit and continue with zero changes: storage must not be touched.
  state = ui.editSetup(state);
  assert.equal(state.step, 'methods');
  assert.equal(state.setup.playerCount, 2);
  let next = ui.methodsContinue(state);
  assert.equal(next.step, 'ready');
  assert.equal(next.setup.playerCount, 2);
  assert.equal(next.cappedInfo.capped, true);
  assert.equal(next.cappedInfo.originalPlayerCount, 4);
  assert.equal(storage.writes, writes, 'no-op capped edit must not write');
  assert.equal(storage.getItem(core.STORAGE_KEY), before);
  assert.match(ui.getViewModel(next).ready.cappedNote, /Using 2 of 4 saved players/);

  // Real method edit while capped merges into the original 4-player profile,
  // preserving slots 3 and 4 and the capped Ready note.
  state = ui.editSetup(next);
  state = ui.chooseMethod(state, 'gamepad', 0);
  next = ui.methodsContinue(state);
  assert.equal(next.step, 'ready');
  assert.equal(storage.writes, writes + 1);
  const merged = JSON.parse(storage.getItem(core.STORAGE_KEY));
  assert.equal(merged.playerCount, 4);
  assert.deepEqual(merged.players.slice(0, 4).map((p) => p.method), ['gamepad', 'keyboard', 'gamepad', 'gamepad']);
  assert.equal(next.setup.playerCount, 2);
  assert.equal(next.cappedInfo.originalPlayerCount, 4);
  assert.match(ui.getViewModel(next).ready.cappedNote, /Using 2 of 4 saved players/);

  // Real count edit (explicitly reducing to 1 in the count step) does persist.
  state = ui.editSetup(next);
  state = ui.methodsBack(state);
  state = ui.selectCount(state, 1);
  state = ui.countContinue(state);
  next = ui.methodsContinue(state);
  assert.equal(next.step, 'ready');
  assert.equal(storage.writes, writes + 2);
  const reduced = JSON.parse(storage.getItem(core.STORAGE_KEY));
  assert.equal(reduced.playerCount, 1);
  assert.equal(reduced.players[0].method, 'gamepad');
  assert.equal(next.cappedInfo, null);
});

test('reducing player count clears hidden player methods and issues', () => {
  const storage = memoryStorage();
  let state = ui.createSession({
    mode: 'launch',
    storage,
    context: pointerContext({ game: { id: 'centiped', title: 'Centipede', players: '4' } }),
  });
  state = ui.countContinue(ui.selectCount(state, 3));
  state = ui.chooseMethod(state, 'keyboard'); // P1
  state = ui.chooseMethod(state, 'gamepad');  // P2
  state = ui.chooseMethod(state, 'keyboard'); // P3 -> now all answered, active stays P3? auto-advance none
  assert.equal(state.setup.players[2].method, 'keyboard');
  state = ui.methodsBack(state);
  const reduced = ui.selectCount(state, 2);
  assert.equal(reduced.setup.playerCount, 2);
  assert.equal(reduced.setup.players[2].method || null, null, 'P3 method cleared when lowering count');
  assert.equal(reduced.setup.players[3].method || null, null);
  const raised = ui.selectCount(reduced, 3);
  assert.equal(raised.setup.players[2].method || null, null, 'P3 stays unanswered after raising count again');
  const methods = ui.countContinue(raised);
  assert.equal(methods.activePlayer, 2, 'count continue lands on the cleared player');
  assert.equal(ui.getViewModel(methods).methods.continueDisabled, true);
});

test('save failure is surfaced in launch and settings mode', () => {
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  let state = ui.countContinue(ui.createSession({ mode: 'launch', storage: blocked, context: pointerContext({ gamePads: [pad()] }) }));
  state = ui.chooseMethod(state, 'gamepad');
  const ready = ui.methodsContinue(state);
  assert.equal(ready.step, 'ready');
  assert.equal(ready.saveAttempted, true);
  assert.equal(ready.saveOk, false);
  const rvm = ui.getViewModel(ready);
  assert.ok(rvm.ready.warnings.some((w) => w.code === 'save-failed'));
  assert.match(rvm.ready.warnings.find((w) => w.code === 'save-failed').text, /using it for this launch only/i);

  // Null storage must behave the same as a blocked storage write.
  let noStorage = ui.countContinue(ui.createSession({ mode: 'launch', storage: null, context: pointerContext({ gamePads: [pad()] }) }));
  noStorage = ui.chooseMethod(noStorage, 'gamepad');
  const noStorageReady = ui.methodsContinue(noStorage);
  assert.equal(noStorageReady.saveAttempted, true);
  assert.equal(noStorageReady.saveOk, false);
  assert.ok(ui.getViewModel(noStorageReady).ready.warnings.some((w) => w.code === 'save-failed'));

  // Settings save failure stays on methods with a session-only error and no close.
  let settings = ui.countContinue(ui.createSession({ mode: 'settings', storage: blocked, context: settingsContext() }));
  settings = ui.chooseMethod(settings, 'keyboard');
  const failed = ui.methodsContinue(settings);
  assert.equal(failed.step, 'methods');
  assert.equal(failed.completed, false);
  assert.equal(failed.saveAttempted, true);
  assert.equal(failed.saveOk, false);
  assert.match(failed.saveError, /session-only/i);
  const svm = ui.getViewModel(failed);
  assert.match(svm.methods.saveError, /Could not save setup/);
  assert.match(svm.methods.statusText, /Could not save setup/);
  assert.equal(svm.methods.continueDisabled, false);
  let nullSettings = ui.countContinue(ui.createSession({ mode: 'settings', storage: null, context: settingsContext() }));
  nullSettings = ui.chooseMethod(nullSettings, 'keyboard');
  const nullFailed = ui.methodsContinue(nullSettings);
  assert.equal(nullFailed.step, 'methods');
  assert.equal(nullFailed.saveOk, false);
  assert.match(nullFailed.saveError, /session-only/i);
});

test('settings invalid saved methods show actual attention errors and disabled reasons', () => {
  const invalidStorage = memoryStorage({
    [core.STORAGE_KEY]: JSON.stringify({
      version: 1,
      playerCount: 1,
      players: [{ method: 'banana' }, {}, {}, {}],
      keyboardLayout: 'keyboard-default',
    }),
  });
  let state = ui.createSession({ mode: 'settings', storage: invalidStorage, context: settingsContext() });
  state = ui.countContinue(state);
  let vm = ui.getViewModel(state);
  assert.match(vm.methods.issue, /invalid input method/i);
  assert.match(vm.methods.issue, /banana/);
  assert.equal(vm.methods.headHint, "Fix this player's input setup to save.");
  assert.equal(vm.playerTabs[0].status, 'invalid');
  assert.equal(vm.playerTabs[0].label, 'Fix');
  assert.equal(vm.methods.statusText, vm.methods.issue);

  // Trackball saved on a device without a fine pointer reports the actual
  // disabled/preset reason instead of a generic missing-method message.
  const noPointerStorage = memoryStorage({
    [core.STORAGE_KEY]: JSON.stringify({
      version: 1,
      playerCount: 1,
      players: [{ method: 'trackball' }, {}, {}, {}],
      keyboardLayout: 'keyboard-default',
    }),
  });
  state = ui.countContinue(ui.createSession({
    mode: 'settings',
    storage: noPointerStorage,
    context: settingsContext({ deviceInfo: { hasFinePointer: false, hasTouch: false } }),
  }));
  vm = ui.getViewModel(state);
  assert.match(vm.methods.issue, /fine pointer|mouse or trackpad/i);
  assert.equal(vm.methods.options.find((o) => o.id === 'trackball').disabled, true);
  assert.equal(vm.playerTabs[0].status, 'invalid');
  assert.equal(vm.playerTabs[0].label, 'Trackball');

  // Keyboard layout conflict surfaces the core error and needs-attention state.
  const conflictStorage = memoryStorage({
    [core.STORAGE_KEY]: JSON.stringify({
      version: 1,
      playerCount: 2,
      players: [
        { method: 'keyboard', layout: 'keyboard-default' },
        { method: 'keyboard', layout: 'keyboard-default' },
        {},
        {},
      ],
      keyboardLayout: 'keyboard-default',
    }),
  });
  state = ui.countContinue(ui.createSession({ mode: 'settings', storage: conflictStorage, context: settingsContext() }));
  state = ui.selectPlayer(state, 1);
  vm = ui.getViewModel(state);
  assert.match(vm.methods.issue, /conflicts with Player 1/i);
  assert.equal(vm.playerTabs[1].status, 'invalid');
  assert.equal(vm.playerTabs[1].label, 'Keyboard');
  assert.equal(vm.methods.continueDisabled, true);
});

test('keyboard layout notes are tailored to primary vs companion seats', () => {
  const storage = memoryStorage();
  let state = ui.countContinue(ui.selectCount(
    ui.createSession({ mode: 'launch', storage, context: pointerContext({ game: { id: 'centiped', title: 'Centipede', players: '2' }, gamePads: [pad()] }) }),
    2
  ));
  state = ui.selectPlayer(state, 0);
  state = ui.chooseMethod(state, 'keyboard'); // P1
  state = ui.chooseMethod(state, 'keyboard', 1); // P2
  state = ui.chooseKeyboardLayout(state, 'keyboard-wasd');
  state = ui.selectPlayer(state, 0);
  let vm = ui.getViewModel(state);
  assert.equal(vm.methods.activePlayer, 0);
  assert.equal(vm.methods.layout.resolvedLabel, 'WASD + JKL');
  assert.match(vm.methods.layout.note, /P1 primary/);
  assert.match(vm.methods.layout.note, /companion/i);

  state = ui.selectPlayer(state, 1);
  vm = ui.getViewModel(state);
  assert.equal(vm.methods.layout.isCompanion, true);
  assert.equal(vm.methods.layout.resolvedLayout, 'keyboard-companion-arrows');
  assert.equal(vm.methods.layout.resolvedLabel, 'Arrows + QERVBN');
  assert.match(vm.methods.layout.note, /P2 companion: Arrows \+ QERVBN/);
  assert.match(vm.methods.layout.note, /P1 primary/);
  assert.equal(vm.methods.detail.title, 'Primary layout (P1)');
});

test('touch option requires a usable preset with settings in setup UI', () => {
  const base = pointerContext({ deviceInfo: { hasFinePointer: false, hasTouch: true, isTouchPrimary: true } });
  for (const bad of [null, {}, { id: 'x', settings: [] }, { id: 'x', settings: [null] }]) {
    const state = ui.countContinue(ui.createSession({ mode: 'launch', storage: memoryStorage(), context: { ...base, touchPreset: bad } }));
    const vm = ui.getViewModel(state);
    const touch = vm.methods.options.find((o) => o.id === 'touch');
    assert.equal(touch.disabled, true, JSON.stringify(bad));
    assert.match(touch.reason, /usable virtual gamepad preset/i);
    assert.equal(touch.shortReason, 'No touch preset');
  }
  const usable = ui.countContinue(ui.createSession({
    mode: 'launch',
    storage: memoryStorage(),
    context: { ...base, touchPreset: { id: 'six', label: '6-button layout', settings: [{ type: 'dpad' }] } },
  }));
  assert.equal(ui.getViewModel(usable).methods.options.find((o) => o.id === 'touch').disabled, false);
});

test('pad focus routing helper covers rail, methods, layout, footer and count groups', () => {
  assert.equal(ui.resolvePadDirection('count', 'counts', 'down'), 'focus-footer');
  assert.equal(ui.resolvePadDirection('count', 'body', 'down'), 'focus-footer');
  assert.equal(ui.resolvePadDirection('count', 'footer', 'up'), 'focus-body');
  assert.equal(ui.resolvePadDirection('count', 'counts', 'left'), 'context');
  assert.equal(ui.resolvePadDirection('methods', 'rail', 'down'), 'focus-methods');
  assert.equal(ui.resolvePadDirection('methods', 'rail', 'up'), 'context');
  assert.equal(ui.resolvePadDirection('methods', 'rail', 'left'), 'context');
  assert.equal(ui.resolvePadDirection('methods', 'methods', 'up'), 'focus-rail');
  assert.equal(ui.resolvePadDirection('methods', 'methods', 'down', { hasLayout: true }), 'focus-layout');
  assert.equal(ui.resolvePadDirection('methods', 'methods', 'down', { hasLayout: false }), 'focus-footer');
  assert.equal(ui.resolvePadDirection('methods', 'layout', 'up'), 'focus-methods');
  assert.equal(ui.resolvePadDirection('methods', 'layout', 'down'), 'focus-footer');
  assert.equal(ui.resolvePadDirection('methods', 'footer', 'up', { hasLayout: true }), 'focus-layout');
  assert.equal(ui.resolvePadDirection('methods', 'footer', 'up', { hasLayout: false }), 'focus-methods');
  assert.equal(ui.resolvePadDirection('methods', 'footer', 'left'), 'context');
  assert.equal(ui.resolvePadDirection('ready', 'footer', 'up'), 'context');
  assert.equal(ui.resolvePadDirection('ready', 'footer', 'left'), 'context');
});

test('settings trackball copy mentions non-pointer games ask again', () => {
  let state = ui.countContinue(ui.createSession({ mode: 'settings', storage: memoryStorage(), context: settingsContext() }));
  state = ui.chooseMethod(state, 'trackball');
  const vm = ui.getViewModel(state);
  assert.equal(vm.methods.selectedMethod, 'trackball');
  assert.match(vm.methods.detail.text, /pointer-control games/i);
  assert.match(vm.methods.detail.text, /other games.*choose again/i);
  assert.ok(!/each launch uses this method/i.test(vm.methods.detail.text));
});

test('saved companion layout descriptions and preview ids are not downgraded', () => {
  const storage = memoryStorage();
  core.writeStoredSetup(storage, {
    version: 1,
    playerCount: 1,
    players: [{ method: 'keyboard' }, {}, {}, {}],
    keyboardLayout: 'keyboard-companion-wasd',
  });
  const desc = ui.describeSavedSetup(storage, settingsContext());
  assert.equal(desc.hasSaved, true);
  assert.equal(desc.keyboardLayout, 'keyboard-companion-wasd');
  assert.match(desc.detail, /WASD \+ QERVBN/);
  const state = ui.createSession({ mode: 'launch', storage, context: pointerContext({ gamePads: [pad()] }) });
  const config = ui.buildConfigForState(state);
  assert.equal(config.keyboardLayout, 'keyboard-companion-wasd');
  assert.equal(config.players[0].layout, 'keyboard-companion-wasd');
});

test('ready summary shows capped, missing-gamepad and save-failed notes together', () => {
  const savedRaw = JSON.stringify({
    version: 1,
    playerCount: 4,
    players: [{ method: 'keyboard' }, { method: 'gamepad' }, { method: 'gamepad' }, { method: 'gamepad' }],
    keyboardLayout: 'keyboard-default',
  });
  let writeAttempts = 0;
  const blockedExisting = {
    getItem(key) { return key === core.STORAGE_KEY ? savedRaw : null; },
    setItem() { writeAttempts += 1; throw new Error('quota'); },
  };
  let state = ui.createSession({
    mode: 'launch',
    storage: blockedExisting,
    context: pointerContext({
      game: { id: 'twoplayer', title: 'Two Player Game', players: '2' },
      gamePads: [],
    }),
  });
  assert.equal(state.step, 'ready');
  assert.equal(state.cappedInfo.capped, true);
  state = ui.editSetup(state);
  state = ui.chooseMethod(state, 'gamepad', 0);
  const ready = ui.methodsContinue(state);
  assert.equal(ready.step, 'ready');
  assert.equal(ready.saveAttempted, true);
  assert.equal(ready.saveOk, false);
  assert.equal(writeAttempts, 1);
  const vm = ui.getViewModel(ready);
  assert.match(vm.ready.cappedNote, /Using 2 of 4 saved players/);
  assert.ok(vm.ready.warnings.some((w) => w.code === 'missing-gamepad'));
  assert.ok(vm.ready.warnings.some((w) => w.code === 'save-failed'));
  assert.equal(vm.ready.warnings.length, 2);
  const parts = ui.renderSheetHtml(ready, vm);
  const noteMatches = parts.body.match(/class="is-ready-note(?:\s|")/g) || [];
  assert.equal(noteMatches.length, 3, 'three visible ready notes');
  assert.match(parts.body, /Using 2 of 4 saved players/);
  assert.match(parts.body, /No controller detected/);
  assert.match(parts.body, /Could not save setup in this browser/);
  assert.match(parts.body, /class="is-ready-note[^"]*" title="Could not save setup in this browser/);
});

test('rendering escapes titles, exposes radio/disabled reasons, and emits SVG icons', () => {
  const storage = memoryStorage();
  const evil = ui.createSession({
    mode: 'launch',
    storage,
    context: pointerContext({
      game: { id: 'evil', title: '<img src=x onerror=alert(1)>', players: '2' },
      deviceInfo: { hasFinePointer: true, hasTouch: false },
    }),
  });
  let parts = ui.renderSheetHtml(evil, ui.getViewModel(evil));
  assert.ok(!parts.head.includes('<img'), 'game title must be escaped');
  assert.ok(parts.head.includes('&lt;img'));
  assert.match(parts.head, /aria-label="Cancel setup and return to library"/);
  assert.match(parts.body, /role="radiogroup" aria-label="Number of players"/);
  assert.match(parts.body, /role="radio" aria-checked="true"/);
  assert.match(parts.body, /data-count="3"[^>]*disabled/);
  assert.match(parts.body, /id="is-count-reason-3">Max 2</);
  assert.match(parts.foot, /data-is-action="count-continue"/);

  let state = ui.countContinue(ui.selectCount(evil, 2));
  parts = ui.renderSheetHtml(state, ui.getViewModel(state));
  assert.match(parts.body, /role="tablist"/);
  assert.match(parts.body, /role="tabpanel"/);
  assert.match(parts.body, /data-is-action="method" data-method="gamepad"/);
  assert.match(parts.body, /data-is-action="method" data-method="touch"[^>]*disabled/);
  assert.match(parts.body, /No touchscreen/);
  assert.match(parts.body, /is-method-icon/);
  assert.match(parts.body, /<svg/);
  assert.doesNotMatch(parts.body, /\p{Extended_Pictographic}/u, 'no emoji icons');
  assert.match(parts.foot, /data-is-action="back"/);
  assert.match(parts.foot, /data-is-action="methods-continue"[^>]*disabled/);

  state = ui.chooseMethod(state, 'keyboard');
  parts = ui.renderSheetHtml(state, ui.getViewModel(state));
  // Auto-advanced to Player 2, so P1 tab is not active and layout chooser is hidden.
  assert.match(parts.body, /aria-selected="false"[^>]*data-player="0"/);
  assert.doesNotMatch(parts.body, /data-is-action="layout"/);
  state = ui.selectPlayer(state, 0);
  parts = ui.renderSheetHtml(state, ui.getViewModel(state));
  assert.match(parts.body, /data-is-action="layout" data-layout="keyboard-wasd"/);
  assert.match(parts.body, /role="radiogroup" aria-label="Primary keyboard layout"/);
  assert.match(parts.body, /role="radiogroup" aria-label="Primary keyboard layout"/);
  assert.match(parts.body, /data-layout="keyboard-default"/);

  state = ui.chooseKeyboardLayout(state, 'keyboard-wasd');
  state = ui.chooseMethod(state, 'gamepad', 1);
  state = ui.methodsContinue(state);
  parts = ui.renderSheetHtml(state, ui.getViewModel(state));
  assert.match(parts.body, /is-step-ready/);
  assert.equal((parts.body.match(/class="is-ready-card"/g) || []).length, 2);
  assert.match(parts.foot, /data-is-action="edit"/);
  assert.match(parts.foot, /data-is-action="start"/);
});

test('static integration: markup, script order, no-scroll CSS, legacy path removal', () => {
  assert.match(indexSource, /id="input-setup-overlay"[\s\S]*id="input-setup-sheet"[\s\S]*id="is-head"[\s\S]*id="is-body"[\s\S]*id="is-foot"[\s\S]*id="is-live"/);
  const coreScript = indexSource.indexOf('<script src="input-setup-core.cjs"><\/script>');
  const uiScript = indexSource.indexOf('<script src="input-setup.js"><\/script>');
  const playerScript = indexSource.indexOf('<script src="player.js"><\/script>');
  const appScript = indexSource.indexOf('<script src="app.js"><\/script>');
  assert.ok(coreScript > 0 && uiScript > coreScript && playerScript > uiScript && appScript > playerScript, 'script order: core -> UI -> player -> app');
  assert.match(indexSource, /rel="preload" href="assets\/fonts\/instrument-sans-latin-var\.woff2"/);
  assert.match(indexSource, /id="players-inputs-panel"[\s\S]*id="input-setup-summary"[\s\S]*id="input-setup-edit-btn"/);
  assert.ok(!indexSource.includes('id="control-config-tabs"'));
  assert.ok(!indexSource.includes('id="preset-apply-btn"'));
  assert.ok(!indexSource.includes('id="trackball-pref-select"'));
  assert.match(stylesSource, /font-family: "Instrument Sans";/);
  assert.match(stylesSource, /assets\/fonts\/instrument-sans-latin-var\.woff2/);

  const setupCssStart = stylesSource.indexOf('Players & inputs panel (Settings) + pre-game setup sheet');
  assert.ok(setupCssStart > 0);
  const setupCss = stylesSource.slice(setupCssStart);
  assert.doesNotMatch(setupCss, /overflow(?:-[xy])?\s*:\s*(?:auto|scroll)/i, 'setup sheet CSS must not scroll internally');
  assert.doesNotMatch(setupCss, /overflow\s*:\s*(?:overlay)/i);
  const keyframes = setupCss.match(/@keyframes[^}]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g) || [];
  assert.ok(keyframes.length >= 4);
  for (const block of keyframes) {
    assert.doesNotMatch(block, /\b(?:height|max-height|min-height|top|left|right|bottom|margin|padding)\b/, 'keyframes must only animate transforms/opacity');
  }
  assert.match(setupCss, /html\[data-motion="reduce"\]/);
  assert.match(setupCss, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(setupCss, /@media \(max-height: 520px\)/);
  assert.match(setupCss, /@media \(max-height: 430px\) and \(min-aspect-ratio: 1\/1\)/);
  assert.match(setupCss, /@media \(max-height: 340px\) and \(min-aspect-ratio: 1\/1\)/);
  assert.match(setupCss, /@media \(max-width: 400px\)/);
  assert.match(setupCss, /\.is-foot\s*\{[^}]*display:\s*flex/);
  assert.doesNotMatch(setupCss, /\.is-foot\s*\{[^}]*minmax\(0,\s*auto\)/);
  assert.match(setupCss, /grid-template-rows:\s*minmax\(0,\s*1fr\)/);
  assert.match(setupCss, /\.is-ready-grid\s*\{[^}]*flex:\s*0 0 auto/);
  assert.match(setupCss, /\.is-ready-card-head\s*\{[^}]*flex:\s*0 0 auto/);
  assert.match(setupCss, /\.is-ready-detail\s*\{[^}]*flex:\s*0 0 auto/);
  assert.match(setupCss, /height:\s*clamp\(196px,\s*34vh,\s*214px\)/);
  assert.match(setupCss, /\.is-ready-notes\s*\{\s*max-height:\s*50px/);
  assert.match(setupCss, /\.is-ready-note span\s*\{[^}]*white-space:\s*nowrap[^}]*text-overflow:\s*ellipsis/);

  assert.ok(!/readStoredPreset|writeStoredPreset|controlPreset|mouseTrackball|getTrackballPreference|setTrackballPreference|showControlsCard\(["']preflight["']\)/.test(playerSource));
  assert.match(playerSource, /captureLauncherReturnFocus/);
  assert.match(playerSource, /pendingLaunch = \{ game: launchGame, romSource, returnFocus \}/);
  assert.match(playerSource, /getModel\(game, presetName, activeLaunchConfig/);
  assert.match(playerSource, /config\.controls/);
  assert.match(playerSource, /config\.trackball/);
  assert.match(playerSource, /config\.touch/);
  assert.match(playerSource, /config\.defaultOptions/);
  assert.match(playerSource, /WWWMAMEInputSetupUI/);
  assert.ok(!/layoutToReferencePreset/.test(playerSource));
  assert.ok(!/readStoredPreset|writeStoredPreset|controlPreset|mouseTrackball|getTrackballPreference|setTrackballPreference/.test(appSource));
  assert.match(appSource, /input-setup-edit-btn|setupEditBtn/);
  assert.match(appSource, /describeSavedSetup/);
  assert.match(appSource, /getControlsForAssignments/);
  assert.ok(!/layoutToPreset/.test(appSource));
  assert.match(appSource, /requestAnimationFrame\(renderPad\)/);
  assert.doesNotMatch(indexSource, /gc-dock-start-btn/);
  assert.doesNotMatch(indexSource, /gc-start-btn/);
  assert.match(swSource, /arcade-launcher-v23/);
  assert.match(swSource, /previous: arcade-launcher-v22/);
  assert.match(swSource, /Cross-Origin-Opener-Policy/);
  assert.match(swSource, /Cross-Origin-Embedder-Policy/);
});

console.log('input-setup-ui tests passed');
