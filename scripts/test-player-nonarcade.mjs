import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const GameControlsCore = require('../game-controls-core.cjs');

const playerSource = readFileSync(new URL('../player.js', import.meta.url), 'utf8');
const gameControlsSource = readFileSync(new URL('../game-controls.js', import.meta.url), 'utf8');

const STABLE_CDN = 'https://cdn.emulatorjs.org/stable/data/';
const NIGHTLY_CDN = 'https://cdn.emulatorjs.org/nightly/data/';

const MAME_CONTRA = {
  id: 'contra',
  title: 'Contra (arcade)',
  buttons: 3,
  players: 2,
  primaryControl: 'joystick',
  mappingClass: 'fbneo-generic',
  labels: ['Fire', 'Jump', 'Special'],
  controlTypes: ['joystick'],
  confidence: 'high',
};

function makeClassList() {
  const classes = new Set();
  return {
    add(...names) { for (const name of names) classes.add(name); },
    remove(...names) { for (const name of names) classes.delete(name); },
    contains(name) { return classes.has(name); },
    toggle(name, force) {
      if (force === undefined) {
        if (classes.has(name)) { classes.delete(name); return false; }
        classes.add(name);
        return true;
      }
      if (force) classes.add(name); else classes.delete(name);
      return !!force;
    },
  };
}

function makeElement(tag = 'div') {
  return {
    tagName: String(tag).toUpperCase(),
    hidden: false,
    textContent: '',
    innerHTML: '',
    dataset: {},
    attributes: {},
    style: {},
    classList: makeClassList(),
    children: [],
    isConnected: true,
    offsetParent: {},
    addEventListener() {},
    removeEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getClientRects() { return [{ width: 1, height: 1 }]; },
    focus() {},
    setAttribute(name, value) { this.attributes[name] = String(value); },
    appendChild(child) { this.children.push(child); return child; },
    remove() {},
    contains() { return false; },
    closest() { return null; },
  };
}

function createDocument() {
  const bySelector = new Map();
  const byId = new Map();
  const body = makeElement('body');
  const documentElement = makeElement('html');
  documentElement.requestFullscreen = () => Promise.resolve();

  function selectorNode(selector) {
    if (!bySelector.has(selector)) bySelector.set(selector, makeElement('div'));
    return bySelector.get(selector);
  }
  function idNode(id) {
    if (!byId.has(id)) byId.set(id, makeElement('div'));
    return byId.get(id);
  }

  return {
    body,
    documentElement,
    activeElement: body,
    hidden: false,
    fullscreenEnabled: true,
    webkitFullscreenEnabled: true,
    fullscreenElement: null,
    webkitFullscreenElement: null,
    createElement(tag) { return makeElement(tag); },
    getElementById(id) { return idNode(id); },
    querySelector(selector) {
      if (selector === 'script[data-ejs-loader="1"]') {
        return body.children.find((child) => child.dataset && child.dataset.ejsLoader === '1') || null;
      }
      return selectorNode(selector);
    },
    querySelectorAll() { return []; },
    addEventListener() {},
    removeEventListener() {},
    exitFullscreen() { return Promise.resolve(); },
    webkitExitFullscreen() { return Promise.resolve(); },
  };
}

function createEnv({ resolveGame, hasTouch = false } = {}) {
  const document = createDocument();
  const timers = [];
  let nextTimer = 1;
  const opened = [];
  const getPresetCalls = [];
  const entryCalls = [];
  const modelCalls = [];
  const storage = new Map();

  const device = {
    detectBrowser() {
      return { hasTouch, isTouchPrimary: hasTouch, hasFinePointer: !hasTouch };
    },
    getCoinStartLabels() { return { coin: 'Select', start: 'Start' }; },
    hints() { return ['Keyboard available', 'Touch controls']; },
    getConnectedPads() { return []; },
    isBackEvent() { return false; },
  };

  const sandbox = {
    console,
    document,
    navigator: { getGamepads: () => [] },
    URL,
    Blob,
    fetch: async () => { throw new Error('unexpected fetch in player test'); },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    setTimeout(fn, ms) {
      const entry = { id: nextTimer++, fn, ms, cleared: false };
      timers.push(entry);
      return entry.id;
    },
    clearTimeout(id) {
      const entry = timers.find((candidate) => candidate.id === id);
      if (entry) entry.cleared = true;
    },
    localStorage: {
      getItem(key) { return storage.has(key) ? storage.get(key) : null; },
      setItem(key, value) { storage.set(key, String(value)); },
      removeItem(key) { storage.delete(key); },
    },
    location: {
      href: 'http://localhost/player.html#game=test',
      pathname: '/player.html',
      hash: '#game=test',
      search: '',
      reload() {},
    },
    addEventListener() {},
    removeEventListener() {},
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    WWWMAMEDevice: device,
    WWWMAMETouchControls: {
      getPreset(args) {
        getPresetCalls.push(args);
        return { id: 'stub-touch', label: 'Stub touch', settings: [{ type: 'button', id: 'a' }] };
      },
    },
    WWWMAMEInputSetupUI: {
      isOpen: () => false,
      open(opts) { opened.push(opts); },
      close() {},
    },
    PlatformRegistry: {
      getCurrent() {
        return {
          resolveGame: resolveGame || ((game) => ({ core: 'nes', platform: { id: 'nes' }, gameKey: `nes:${game.id}` })),
        };
      },
    },
    GameControlsCore,
  };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  const win = vm.runInContext('window', context);

  vm.runInContext(gameControlsSource, context, { filename: 'game-controls.js' });
  vm.runInContext(playerSource, context, { filename: 'player.js' });

  win.GameControls.state.entries = { contra: MAME_CONTRA };
  win.GameControls.state.loaded = true;

  const originalGetEntry = win.GameControls.getEntry;
  win.GameControls.getEntry = function getEntry(id) {
    entryCalls.push(id);
    return originalGetEntry(id);
  };
  const originalGetModel = win.GameControls.getModel;
  win.GameControls.getModel = function getModel(game, presetName, options) {
    const call = { game, presetName, options, model: null };
    modelCalls.push(call);
    const model = originalGetModel(game, presetName, options);
    call.model = model;
    return model;
  };

  return {
    win,
    document,
    timers,
    opened,
    getPresetCalls,
    entryCalls,
    modelCalls,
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

async function run() {
  // Non-arcade (NES "contra" colliding with MAME "contra")
  {
    const env = createEnv({
      hasTouch: true,
      resolveGame: () => ({ core: 'nes', platform: { id: 'nes' }, gameKey: 'nes:contra' }),
    });
    const { win, document, timers, opened, getPresetCalls, entryCalls, modelCalls } = env;
    assert.ok(win.Player, 'window.Player must exist');

    await win.Player.launch({ id: 'contra', title: 'Contra' }, 'nes-contra-rom');

    assert.equal(opened.length, 1, 'setup sheet opened for launch');
    const ctx = opened[0].context;
    assert.equal(ctx.game.platform, 'nes');
    assert.equal(ctx.game.core, 'nes');
    assert.equal(ctx.entry, null, 'non-arcade setup context must not resolve a MAME entry');
    assert.equal(ctx.touchPreset, null, 'non-arcade setup context must not resolve a MAME touch preset');
    assert.equal(ctx.mappingClass, 'fbneo-generic');
    assert.equal(entryCalls.length, 0, 'non-arcade launch must not call GameControls.getEntry');
    assert.equal(modelCalls.length, 0, 'non-arcade launch must not call GameControls.getModel for mapping class');
    assert.equal(getPresetCalls.length, 0, 'non-arcade launch must not build a touch preset');

    const hostileConfig = {
      ok: true,
      controls: [{}, {}, {}, {}, {}],
      players: [{ method: 'keyboard', layout: 'keyboard-default' }],
      mappingClass: 'fbneo-generic',
      presetName: 'keyboard-default',
      trackball: {
        enabled: true,
        optionKey: 'controller-port-device-p1',
        deviceId: '773',
        lockMouse: true,
        cdn: 'nightly',
      },
      touch: { enabled: false },
      cdn: 'nightly',
      defaultOptions: {
        'menu-bar-button': 'hidden',
        'controller-port-device-p1': '773',
        'controller-port-device-p2': '773',
        lockMouse: 'enabled',
      },
    };
    opened[0].onStart(hostileConfig);

    assert.equal(win.EJS_core, 'nes', 'EJS_core keeps the platform core');
    assert.ok(!win.EJS_threads, 'non-DOS cores do not enable threads');
    assert.equal(win.EJS_gameUrl, 'nes-contra-rom', 'ROM URL passed through');
    assert.equal(win.EJS_gameName, 'nes:contra', 'EJS_gameName uses launch gameKey');
    assert.equal(win.EJS_pathtodata, STABLE_CDN, 'non-arcade launch must not pick nightly CDN');
    assert.equal(win.EJS_wwwmameTrackball, false, 'trackball is forced off for non-arcade');
    assert.deepEqual(JSON.parse(JSON.stringify(win.EJS_defaultOptions)), { 'menu-bar-button': 'hidden' },
      'non-arcade drops FBNeo trackball/mouse default options but keeps generic ones');

    assert.equal(entryCalls.length, 0, 'non-arcade flow never looks up MAME entries by bare id');
    assert.equal(modelCalls.length, 1, 'non-arcade controls card builds one model');
    const call = modelCalls[0];
    assert.equal(call.game.id, 'nes:contra', 'non-arcade model lookup uses a namespaced id');
    assert.equal(call.game.title, 'Contra', 'namespaced copy keeps the display title');
    assert.equal(call.model.title, 'Contra');
    assert.equal(call.model.state, 'unknown', 'colliding MAME metadata is not applied to NES game');
    assert.equal(call.model.buttons, null, 'colliding MAME button count is not applied to NES game');
    assert.deepEqual(JSON.parse(JSON.stringify(call.model.actionBindings)), []);
    assert.equal(call.options.launchConfig.trackball.enabled, false,
      'non-arcade launch config passed to getModel has trackball disabled');
    const cardHtml = document.querySelector('#game-controls-card').innerHTML;
    assert.match(cardHtml, /Contra/);
    assert.doesNotMatch(cardHtml, /mouse capture on/i,
      'non-arcade controls card must not leak the arcade trackball mouse-capture note');

    const coinHint = document.querySelector('#coin-hint');
    const hintText = document.getElementById('coin-hint-text');
    assert.equal(coinHint.hidden, true);
    assert.equal(coinHint.classList.contains('is-hidden'), true);
    assert.equal(hintText.innerHTML, '', 'non-arcade coin hint text is cleared');

    win.EJS_onGameStart();
    assert.equal(win.Player.getState().started, true);
    assert.equal(win.Player.getState().activeGame.platform, 'nes');
    assert.equal(coinHint.hidden, true, 'coin hint stays hidden after non-arcade start');
    assert.equal(coinHint.classList.contains('is-hidden'), true);
    assert.equal(timers.some((timer) => timer.ms === 25000), false,
      'no coin-hint hide timer is scheduled for non-arcade');
    console.log('ok - non-arcade launch skips MAME metadata, trackball options, nightly CDN, and coin hint');
  }

  // DOS (DOSBox Pure) enables wasm threads and uses the stable CDN.
  {
    const env = createEnv({
      hasTouch: false,
      resolveGame: () => ({ core: 'dosbox_pure', platform: { id: 'dos' }, gameKey: 'dos:doom' }),
    });
    const { win, document, opened } = env;
    win.crossOriginIsolated = true;
    win.SharedArrayBuffer = function SharedArrayBuffer() {};

    await win.Player.launch({ id: 'doom', title: 'DOOM' }, 'dos-doom-zip');
    assert.equal(opened.length, 1, 'setup sheet opened for DOS launch');
    opened[0].onStart({
      ok: true,
      controls: [{}, {}, {}, {}, {}],
      players: [{ method: 'keyboard', layout: 'keyboard-default' }],
      mappingClass: 'fbneo-generic',
      presetName: 'keyboard-default',
      trackball: { enabled: false },
      touch: { enabled: false },
      defaultOptions: { 'menu-bar-button': 'hidden' },
    });

    assert.equal(win.EJS_core, 'dosbox_pure');
    assert.equal(win.EJS_threads, true, 'DOSBox Pure enables EJS_threads');
    assert.equal(win.EJS_gameUrl, 'dos-doom-zip');
    assert.equal(win.EJS_pathtodata, STABLE_CDN);
    assert.equal(win.EJS_wwwmameTrackball, false);

    const coinHint = document.querySelector('#coin-hint');
    win.EJS_onGameStart();
    assert.equal(win.Player.getState().started, true);
    assert.equal(win.Player.getState().activeGame.platform, 'dos');
    assert.equal(coinHint.hidden, true);
    console.log('ok - DOS launch enables threads and keeps non-arcade behavior');
  }

  // ScummVM skips the arcade setup sheet, runs threaded, and loads the
  // self-hosted EmulatorJS data tree with mouse lock enabled.
  {
    const env = createEnv({
      hasTouch: false,
      resolveGame: () => ({ core: 'scummvm', platform: { id: 'scummvm' }, gameKey: 'scummvm:monkey-island' }),
    });
    const { win, document, opened } = env;
    win.crossOriginIsolated = true;
    win.SharedArrayBuffer = function SharedArrayBuffer() {};
    win.WWWMAME_SCUMMVM_DATA_URL = 'https://core.example.test/data';

    const archiveUrl = 'https://archive.org/download/item/item.zip/Working/Monkey%20Island.zip';
    await win.Player.launch({ id: 'monkey-island', title: 'The Secret of Monkey Island' }, archiveUrl);

    assert.equal(opened.length, 0, 'ScummVM launch skips the arcade player setup sheet');
    assert.equal(win.EJS_core, 'scummvm');
    assert.equal(win.EJS_threads, true, 'ScummVM enables EJS_threads');
    assert.equal(win.EJS_gameUrl, archiveUrl);
    assert.equal(win.EJS_pathtodata, 'https://core.example.test/data/', 'custom data URL gets a trailing slash');
    assert.equal(win.EJS_defaultOptions.lockMouse, 'enabled', 'ScummVM enables mouse lock');
    assert.equal(win.EJS_defaultControls, undefined, 'ScummVM must not replace EmulatorJS default controls with empty maps');
    assert.equal(win.Player.getState().activeGame.platform, 'scummvm');

    const cardHtml = document.querySelector('#game-controls-card').innerHTML;
    assert.match(cardHtml, /ScummVM/);
    assert.match(cardHtml, /Loading ScummVM game/);
    assert.doesNotMatch(cardHtml, /Coin first, then Start/, 'ScummVM card has no arcade coin/start row');

    const loader = document.body.children.find((child) => child.dataset && child.dataset.ejsLoader === '1');
    assert.ok(loader, 'EmulatorJS loader script appended');
    assert.equal(loader.src, 'https://core.example.test/data/loader.js');

    const coinHint = document.querySelector('#coin-hint');
    win.EJS_onGameStart();
    assert.equal(win.Player.getState().started, true);
    assert.equal(coinHint.hidden, true);

    win.Player.openGameControlsModal();
    const modalHtml = document.querySelector('#game-controls-card').innerHTML;
    assert.match(modalHtml, /Point-and-click adventure game running in ScummVM/);
    assert.match(modalHtml, /id="gc-close-btn"/);
    console.log('ok - ScummVM bypasses arcade setup, uses threaded self-hosted data, and shows a ScummVM card');
  }

  // ScummVM without cross-origin isolation reloads once instead of starting;
  // a second attempt after the reload flag shows the COI error.
  {
    const env = createEnv({
      hasTouch: false,
      resolveGame: () => ({ core: 'scummvm', platform: { id: 'scummvm' }, gameKey: 'scummvm:lure' }),
    });
    const { win, document, timers } = env;
    let reloads = 0;
    const session = new Map();
    win.isSecureContext = true;
    win.sessionStorage = {
      getItem: (key) => (session.has(key) ? session.get(key) : null),
      setItem: (key, value) => session.set(key, String(value)),
      removeItem: (key) => session.delete(key),
    };
    win.navigator.serviceWorker = { register: async () => {}, ready: Promise.resolve() };
    win.location.reload = () => { reloads += 1; };

    const game = { id: 'lure', title: 'Lure of the Temptress' };
    const url = 'https://archive.org/download/item/item.zip/Working/Lure.zip';
    await win.Player.launch(game, url);
    assert.equal(reloads, 0, 'reload is deferred through the service-worker setup timer');
    assert.equal(win.EJS_core, undefined, 'emulator must not start before isolation reload');
    assert.equal(document.body.children.some((child) => child.dataset && child.dataset.ejsLoader === '1'), false);
    assert.equal(session.get('wwwmame.coiReloadAttempted'), undefined, 'reload flag is set only when committing to reload');
    const reloadTimer = timers.find((timer) => timer.ms === 50);
    assert.ok(reloadTimer, 'COI reload timer scheduled');
    await reloadTimer.fn();
    assert.equal(reloads, 1, 'page reloaded once after service-worker ready');
    assert.equal(session.get('wwwmame.coiReloadAttempted'), '1');

    await win.Player.launch(game, url);
    assert.equal(reloads, 1, 'must not loop reloads when already attempted');
    assert.match(document.querySelector('#error-message').textContent, /ScummVM requires cross-origin isolation/);
    assert.equal(session.get('wwwmame.coiReloadAttempted'), undefined, 'flag resets so a later user attempt can retry');

    await win.Player.launch(game, url);
    const retryTimer = timers.filter((timer) => timer.ms === 50).slice(-1)[0];
    assert.equal(timers.filter((timer) => timer.ms === 50).length, 2, 'a later Play attempt retries the reload path');
    await retryTimer.fn();
    assert.equal(reloads, 2);
    console.log('ok - ScummVM COI reload is one-shot, retryable, and reports an error instead of looping');
  }

  // Arcade (MAME "contra") keeps existing behavior
  {
    const env = createEnv({
      hasTouch: true,
      resolveGame: () => ({ core: 'arcade', platform: { id: 'mame' }, gameKey: 'mame:contra' }),
    });
    const { win, document, timers, opened, getPresetCalls, entryCalls, modelCalls } = env;

    await win.Player.launch({ id: 'contra', title: 'Contra' }, 'contra.zip');

    assert.equal(opened.length, 1);
    const ctx = opened[0].context;
    assert.equal(ctx.game.platform, 'mame');
    assert.ok(ctx.entry && ctx.entry.id === 'contra', 'arcade setup context resolves MAME entry');
    assert.ok(ctx.touchPreset && ctx.touchPreset.id === 'stub-touch', 'arcade setup context builds touch preset');
    assert.ok(ctx.mappingClass, 'arcade mapping class resolved');
    assert.ok(entryCalls.includes('contra'), 'arcade lookup uses the bare MAME id');
    assert.equal(getPresetCalls.length, 1, 'arcade touch preset requested once');
    assert.equal(getPresetCalls[0].buttons, 3);
    assert.equal(getPresetCalls[0].primaryControl, 'joystick');
    assert.deepEqual(getPresetCalls[0].labels, ['Fire', 'Jump', 'Special']);

    const arcadeConfig = {
      ok: true,
      controls: [{}, {}, {}, {}, {}],
      players: [{ method: 'trackball' }],
      mappingClass: 'fbneo-generic',
      presetName: 'gamepad',
      trackball: {
        enabled: true,
        optionKey: 'controller-port-device-p2',
        deviceId: '773',
        lockMouse: true,
        cdn: 'nightly',
      },
      touch: { enabled: false },
      defaultOptions: { 'menu-bar-button': 'hidden' },
    };
    opened[0].onStart(arcadeConfig);

    assert.equal(win.EJS_core, 'arcade');
    assert.equal(win.EJS_gameUrl, 'contra.zip');
    assert.equal(win.EJS_gameName, 'mame:contra');
    assert.equal(win.EJS_pathtodata, NIGHTLY_CDN, 'arcade trackball still uses nightly CDN');
    assert.equal(win.EJS_wwwmameTrackball, true, 'arcade trackball remains enabled');
    assert.equal(win.EJS_defaultOptions['controller-port-device-p2'], '773');
    assert.equal(win.EJS_defaultOptions.lockMouse, 'enabled');
    assert.equal(win.EJS_defaultOptions['menu-bar-button'], 'hidden');

    const cardCall = modelCalls[modelCalls.length - 1];
    assert.equal(cardCall.game.id, 'contra', 'arcade model lookup keeps bare MAME id');
    assert.equal(cardCall.model.state, 'known');
    assert.equal(cardCall.model.buttons, 3);
    assert.ok(cardCall.options && cardCall.options.launchConfig, 'launch config still applied to arcade model');

    const coinHint = document.querySelector('#coin-hint');
    const hintText = document.getElementById('coin-hint-text');
    assert.match(hintText.innerHTML, /Coin/);
    assert.match(hintText.innerHTML, /Start/);

    win.EJS_onGameStart();
    assert.equal(coinHint.hidden, false, 'arcade reveals coin hint on game start');
    assert.equal(coinHint.classList.contains('is-hidden'), false);
    assert.equal(timers.some((timer) => timer.ms === 25000 && !timer.cleared), true,
      'arcade schedules the coin-hint hide timer');
    console.log('ok - arcade launch preserves MAME controls, trackball options, nightly CDN, and coin hint');
  }

  console.log('player non-arcade tests passed');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
