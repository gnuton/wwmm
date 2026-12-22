import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const core = require('../input-setup-core.cjs');
const controls = require('../controls.cjs');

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

function mapValues(map) {
  const out = [];
  for (const [idx, cfg] of Object.entries(map)) {
    const v = String((cfg && cfg.value) || '').trim().toLowerCase();
    if (v) out.push({ idx: Number(idx), key: v });
  }
  return out;
}

function hasKey(map, key) {
  return mapValues(map).some((entry) => entry.key === String(key).toLowerCase());
}

function pad(overrides = {}) {
  return { connected: true, id: 'Xbox pad', mapping: 'standard', buttons: [], axes: [], ...overrides };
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

test('createSetup and normalizeSetup defaults are fresh, canonical and unanswered', () => {
  const a = core.createSetup();
  const b = core.createSetup();
  assert.notEqual(a, b);
  assert.notEqual(a.players, b.players);
  assert.deepEqual(a, {
    version: 1,
    playerCount: 1,
    players: [
      { method: null },
      { method: null },
      { method: null },
      { method: null },
    ],
    keyboardLayout: 'keyboard-default',
  });
  a.players[0].method = 'keyboard';
  assert.equal(b.players[0].method, null);

  const aliases = core.normalizeSetup({
    playerCount: 99,
    players: ['controller', 'joypad', 'mouse trackball', 'touchscreen'],
    keyboardLayout: 'keyboard-wasd',
  });
  assert.equal(aliases.playerCount, 4);
  assert.deepEqual(aliases.players.map((p) => p.method), ['gamepad', 'gamepad', 'trackball', 'touch']);
  assert.equal(aliases.keyboardLayout, 'keyboard-wasd');

  const fromArray = core.normalizeSetup(['keyboard', 'gamepad']);
  assert.equal(fromArray.playerCount, 2);
  assert.equal(fromArray.players[0].method, 'keyboard');
  assert.equal(fromArray.players[1].method, 'gamepad');
  assert.equal(fromArray.players[2].method, null);
  assert.equal(fromArray.players[3].method, null);

  const clamped = core.normalizeSetup({ playerCount: 0, players: ['gamepad'], keyboardLayout: 'bogus' });
  assert.equal(clamped.playerCount, 1);
  assert.equal(clamped.keyboardLayout, 'keyboard-default');
  assert.equal(clamped.players[1].method, null);

  const unknown = core.normalizeSetup({ playerCount: 1, players: [{ method: 'banana' }] });
  assert.equal(unknown.players[0].method, null);
  assert.equal(unknown.players[0].invalidMethod, 'banana');

  const friendlierAliases = core.normalizeSetup({ playerCount: 1, players: ['joypad'], keyboardLayout: 'keyboard-arrows-zxc' });
  assert.equal(friendlierAliases.players[0].method, 'gamepad');
  assert.equal(friendlierAliases.keyboardLayout, 'keyboard-arrows');

  const companion = core.normalizeSetup({ keyboardLayout: 'keyboard-companion-wasd' });
  assert.equal(companion.keyboardLayout, 'keyboard-companion-wasd');
});

test('empty, whitespace, null and invalid methods remain unanswered with readable messages', () => {
  const missing = core.normalizeSetup({ playerCount: 1, players: [{}] });
  assert.equal(missing.players[0].method, null);
  assert.equal(Object.prototype.hasOwnProperty.call(missing.players[0], 'invalidMethod'), false);

  const empty = core.normalizeSetup({ playerCount: 1, players: [{ method: '' }] });
  assert.equal(empty.players[0].method, null);
  assert.equal(Object.prototype.hasOwnProperty.call(empty.players[0], 'invalidMethod'), true);
  assert.equal(empty.players[0].invalidMethod, '');

  const whitespace = core.normalizeSetup({ playerCount: 1, players: ['   '] });
  assert.equal(whitespace.players[0].method, null);
  assert.equal(Object.prototype.hasOwnProperty.call(whitespace.players[0], 'invalidMethod'), true);

  const explicitNull = core.normalizeSetup({ playerCount: 1, players: [{ method: null }] });
  assert.equal(explicitNull.players[0].method, null);
  assert.equal(Object.prototype.hasOwnProperty.call(explicitNull.players[0], 'invalidMethod'), true);
  assert.equal(explicitNull.players[0].invalidMethod, null);

  const invalid = core.normalizeSetup({ playerCount: 1, players: [{ method: 'banana' }] });
  assert.equal(invalid.players[0].method, null);
  assert.equal(invalid.players[0].invalidMethod, 'banana');
  const renormalized = core.normalizeSetup(invalid);
  assert.equal(renormalized.players[0].method, null);
  assert.equal(renormalized.players[0].invalidMethod, 'banana');

  const messages = [
    core.validateSetup({ playerCount: 1, players: [{}] }, { gamePads: [] }).errors[0].message,
    core.validateSetup({ playerCount: 1, players: [{ method: '' }] }, { gamePads: [] }).errors[0].message,
    core.validateSetup({ playerCount: 1, players: [{ method: null }] }, { gamePads: [] }).errors[0].message,
    core.validateSetup({ playerCount: 1, players: [{ method: '   ' }] }, { gamePads: [] }).errors[0].message,
    core.validateSetup({ playerCount: 1, players: [{ method: 'banana' }] }, { gamePads: [] }).errors[0].message,
  ];
  assert.match(messages[0], /no input method selected/i);
  assert.match(messages[1], /empty input method/i);
  assert.match(messages[2], /empty input method/i);
  assert.match(messages[3], /empty input method/i);
  assert.match(messages[4], /invalid input method/i);
  assert.match(messages[4], /banana/);
  for (const msg of messages) {
    assert.ok(!/null/i.test(msg), `message must not contain null: ${msg}`);
    assert.ok(!/undefined/i.test(msg), `message must not contain undefined: ${msg}`);
  }
  const nullString = core.validateSetup({ playerCount: 1, players: [{ method: 'null' }] }, { gamePads: [] }).errors[0].message;
  assert.ok(!/null/i.test(nullString));
});

test('storage read/write handles missing, corrupt, blocked and round-trip', () => {
  const empty = memoryStorage();
  const missing = core.readStoredSetup(empty);
  assert.equal(missing.status, 'missing');
  assert.equal(missing.missing, true);
  assert.equal(missing.corrupt, false);
  assert.equal(missing.blocked, false);
  assert.equal(missing.setup.playerCount, 1);
  assert.deepEqual(missing.setup.players.map((p) => p.method), [null, null, null, null]);

  const corruptStorage = memoryStorage({ [core.STORAGE_KEY]: '{not valid json' });
  const corrupt = core.readStoredSetup(corruptStorage);
  assert.equal(corrupt.status, 'corrupt');
  assert.equal(corrupt.corrupt, true);
  assert.equal(corrupt.setup.playerCount, 1);
  assert.deepEqual(corrupt.setup.players.map((p) => p.method), [null, null, null, null]);
  assert.equal(corruptStorage.writes, 0);

  const primitiveStorage = memoryStorage({ [core.STORAGE_KEY]: '42' });
  assert.equal(core.readStoredSetup(primitiveStorage).status, 'corrupt');

  const blockedGet = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); },
  };
  const blocked = core.readStoredSetup(blockedGet);
  assert.equal(blocked.status, 'blocked');
  assert.equal(blocked.blocked, true);
  assert.equal(blocked.setup.playerCount, 1);
  assert.equal(core.readStoredSetup(null).status, 'blocked');
  assert.equal(core.writeStoredSetup(blockedGet, core.createSetup()), false);
  assert.equal(core.writeStoredSetup(null, core.createSetup()), false);

  const setup = {
    playerCount: 3,
    players: [{ method: 'keyboard' }, { method: 'gamepad' }, { method: 'touch' }, { method: 'trackball' }],
    keyboardLayout: 'keyboard-arrows',
  };
  const storage = memoryStorage();
  assert.equal(core.writeStoredSetup(storage, setup), true);
  assert.equal(storage.writes, 1);
  const parsed = JSON.parse(storage.getItem(core.STORAGE_KEY));
  assert.equal(parsed.playerCount, 3);
  assert.equal(parsed.keyboardLayout, 'keyboard-arrows');
  const read = core.readStoredSetup(storage);
  assert.equal(read.status, 'stored');
  assert.equal(read.source, 'storage');
  assert.equal(read.missing, false);
  assert.equal(read.setup.playerCount, 3);
  assert.deepEqual(read.setup.players.map((p) => p.method), ['keyboard', 'gamepad', 'touch', 'trackball']);
});

test('getGameMaxPlayers parses only the player-count portion of metadata', () => {
  assert.equal(core.getGameMaxPlayers({ players: '4' }), 4);
  assert.equal(core.getGameMaxPlayers({ players: '2' }), 2);
  assert.equal(core.getGameMaxPlayers({ players: 3 }), 3);
  assert.equal(core.getGameMaxPlayers({ players: '1-2' }), 2);
  assert.equal(core.getGameMaxPlayers({ players: '1-4' }), 4);
  assert.equal(core.getGameMaxPlayers({ players: '2 players' }), 2);
  assert.equal(core.getGameMaxPlayers({ players: '2-player' }), 2);
  assert.equal(core.getGameMaxPlayers({ players: '2P' }), 2);
  assert.equal(core.getGameMaxPlayers({ players: 'four players' }), 4);
  assert.equal(core.getGameMaxPlayers({ players: 'one to four' }), 4);
  assert.equal(core.getGameMaxPlayers({ players: 'up to 3 players' }), 3);
  assert.equal(core.getGameMaxPlayers({ players: '1 player, 4 buttons' }), 1);
  assert.equal(core.getGameMaxPlayers({ players: '2 players (4 buttons)' }), 2);
  assert.equal(core.getGameMaxPlayers({ players: '8' }), 4);
  assert.equal(core.getGameMaxPlayers({ players: '1–2 players' }), 2);

  // Non-player numbers and malformed values are rejected, then fall back.
  assert.equal(core.parseMaxPlayers('4 buttons'), null);
  assert.equal(core.parseMaxPlayers('4-way joystick'), null);
  assert.equal(core.parseMaxPlayers('4 way joystick'), null);
  assert.equal(core.parseMaxPlayers('-1'), null);
  assert.equal(core.parseMaxPlayers('1.5'), null);
  assert.equal(core.parseMaxPlayers('0'), null);
  assert.equal(core.parseMaxPlayers('0-2'), null);
  assert.equal(core.parseMaxPlayers('4-2'), null);
  assert.equal(core.parseMaxPlayers('unknown'), null);
  assert.equal(core.getGameMaxPlayers({ players: '4 buttons' }, { players: '2' }), 2);
  assert.equal(core.getGameMaxPlayers({ players: '4-way joystick' }, { players: '3' }), 3);
  assert.equal(core.getGameMaxPlayers({ players: '1.5' }, { players: '1' }), 1);
  assert.equal(core.getGameMaxPlayers({ players: '-1' }, { players: '2' }), 2);
  assert.equal(core.getGameMaxPlayers({ players: '0' }, { players: '0' }), 4);
  assert.equal(core.getGameMaxPlayers({ players: '4-way joystick' }), 4);
  assert.equal(core.getGameMaxPlayers({ players: 0 }), 4);
  assert.equal(core.getGameMaxPlayers({ players: 1.5 }), 4);
  assert.equal(core.getGameMaxPlayers({ players: 'unknown' }), 4);
  assert.equal(core.getGameMaxPlayers({}), 4);
  assert.equal(core.getGameMaxPlayers(null, null), 4);
  assert.equal(core.getGameMaxPlayers({}, { players: 2 }), 2);
  assert.equal(core.getGameMaxPlayers({ players: 1 }, { players: 4 }), 1);
});

test('getOptions enforces availability rules and requires explicit fine pointer data', () => {
  const desktopTrackball = {
    game: { id: 'centiped', players: '2' },
    entry: { primaryControl: 'trackball' },
    deviceInfo: { hasFinePointer: true, hasTouch: false },
    gamePads: [pad()],
  };
  const opts = core.getOptions(desktopTrackball);
  assert.equal(opts.maxPlayers, 2);
  assert.equal(opts.pointerGame, true);
  assert.equal(opts.players.length, 4);
  assert.equal(opts.players[0].selectable, true);
  assert.equal(opts.players[1].selectable, true);
  assert.equal(opts.players[2].selectable, false);

  const p1 = opts.players[0].byMethod;
  assert.equal(p1.gamepad.available, true);
  assert.equal(p1.gamepad.disabled, false);
  assert.equal(p1.keyboard.available, true);
  assert.equal(p1.trackball.available, true);
  assert.equal(p1.touch.available, false);
  assert.match(p1.touch.reason, /touch-capable/i);

  const p2 = opts.players[1].byMethod;
  assert.equal(p2.touch.available, false);
  assert.match(p2.touch.reason, /Player 1/i);

  for (const pointer of ['trackball', 'dial', 'paddle', 'pedal', 'mouse']) {
    const opt = core.getOptions({
      entry: { primaryControl: pointer },
      deviceInfo: { hasFinePointer: true },
    });
    assert.equal(opt.players[0].byMethod.trackball.available, true, pointer);
  }
  const joystick = core.getOptions({
    entry: { primaryControl: 'joystick' },
    deviceInfo: { hasFinePointer: true },
  });
  assert.equal(joystick.players[0].byMethod.trackball.available, false);
  assert.match(joystick.players[0].byMethod.trackball.reason, /pointer-control/i);

  const noFine = core.getOptions({
    entry: { primaryControl: 'trackball' },
    deviceInfo: { hasFinePointer: false, hasTouch: true },
    touchPreset: { id: 'four', settings: [{ type: 'dpad' }] },
  });
  assert.equal(noFine.players[0].byMethod.trackball.available, false);
  assert.match(noFine.players[0].byMethod.trackball.reason, /fine pointer/i);
  assert.equal(noFine.players[0].byMethod.touch.available, true);
  assert.equal(noFine.players[1].byMethod.touch.available, false);

  const noTouchPreset = core.getOptions({
    entry: { primaryControl: 'joystick' },
    deviceInfo: { hasFinePointer: false, hasTouch: true, isTouchPrimary: true },
  });
  assert.equal(noTouchPreset.players[0].byMethod.touch.available, false);
  assert.match(noTouchPreset.players[0].byMethod.touch.reason, /usable virtual gamepad preset/i);

  // Unknown pointer capability must safely default to unavailable.
  for (const deviceInfo of [{}, { isTouchPrimary: true }, { hasTouch: true }, { coarsePointer: true }, { isTV: true }]) {
    const unknownFine = core.getOptions({ entry: { primaryControl: 'trackball' }, deviceInfo });
    assert.equal(unknownFine.players[0].byMethod.trackball.available, false, JSON.stringify(deviceInfo));
    assert.equal(unknownFine.hasFinePointer, false);
  }
  const explicitHybrid = core.getOptions({
    entry: { primaryControl: 'trackball' },
    deviceInfo: { hasFinePointer: true, hasTouch: true, isTouchPrimary: true },
  });
  assert.equal(explicitHybrid.players[0].byMethod.trackball.available, true);

  const noPads = core.getOptions({ gamePads: [], entry: { primaryControl: 'joystick' } });
  assert.equal(noPads.players[0].byMethod.gamepad.available, true);
  assert.match(noPads.players[0].byMethod.gamepad.warning, /No connected controller/i);
  assert.equal(noPads.players[0].byMethod.keyboard.available, true);

  const twoKeyboards = core.getOptions(
    { deviceInfo: { hasFinePointer: true, hasTouch: false } },
    { playerCount: 2, players: [{ method: 'keyboard' }, { method: 'keyboard' }, {}, {}] }
  );
  assert.equal(twoKeyboards.players[0].byMethod.keyboard.available, true);
  assert.equal(twoKeyboards.players[1].byMethod.keyboard.available, true);
  assert.equal(twoKeyboards.players[2].byMethod.keyboard.available, false);
  assert.match(twoKeyboards.players[2].byMethod.keyboard.reason, /At most two/i);

  const oneTrackball = core.getOptions(
    { entry: { primaryControl: 'trackball' }, deviceInfo: { hasFinePointer: true } },
    { playerCount: 2, players: [{ method: 'trackball' }, { method: 'gamepad' }, {}, {}] }
  );
  assert.equal(oneTrackball.players[0].byMethod.trackball.available, true);
  assert.equal(oneTrackball.players[1].byMethod.trackball.available, false);
  assert.match(oneTrackball.players[1].byMethod.trackball.reason, /Only one trackball/i);
});

test('validateSetup accepts mixed setups and missing pads are warnings only', () => {
  const touchContext = {
    game: { players: '2' },
    entry: { primaryControl: 'joystick' },
    deviceInfo: { hasTouch: true, isTouchPrimary: true, hasFinePointer: false },
    gamePads: [pad()],
    touchPreset: { id: 'two', label: 'D-pad + 2 buttons', settings: [{ type: 'dpad' }] },
  };
  const touchMixed = core.validateSetup(
    { playerCount: 2, players: [{ method: 'touch' }, { method: 'gamepad' }, {}, {}] },
    touchContext
  );
  assert.equal(touchMixed.valid, true);
  assert.deepEqual(touchMixed.errors, []);
  assert.deepEqual(touchMixed.warnings, []);
  assert.equal(touchMixed.controlPlan[0].method, 'touch');
  assert.equal(touchMixed.controlPlan[0].layout, null);
  assert.equal(touchMixed.controlPlan[1].layout, null);

  const keyboardMixed = core.validateSetup(
    { playerCount: 2, players: [{ method: 'keyboard' }, { method: 'gamepad' }, {}, {}] },
    {
      game: { players: '2' },
      entry: { primaryControl: 'joystick' },
      deviceInfo: { hasFinePointer: true, hasTouch: false },
      gamePads: [pad()],
    }
  );
  assert.equal(keyboardMixed.valid, true);
  assert.deepEqual(keyboardMixed.errors, []);

  const fourControllers = core.validateSetup(
    { playerCount: 4, players: Array(4).fill({ method: 'gamepad' }) },
    { gamePads: Array.from({ length: 4 }, (_, i) => pad({ id: `pad ${i}` })) }
  );
  assert.equal(fourControllers.valid, true);
  assert.deepEqual(fourControllers.warnings, []);

  // Also accept usable pad list from deviceInfo.pads and ignore unusable pads.
  const devicePads = [
    pad({ id: 'pad 1' }),
    { connected: false, id: 'offline pad', mapping: 'standard' },
    pad({ id: 'webOS Virtual Smart Remote' }),
    pad({ id: 'pad 2' }),
    pad({ id: 'pad 3' }),
    pad({ id: 'pad 4' }),
  ];
  const fromDeviceInfo = core.validateSetup(
    { playerCount: 4, players: Array(4).fill({ method: 'gamepad' }) },
    { deviceInfo: { pads: devicePads } }
  );
  assert.equal(fromDeviceInfo.valid, true);
  assert.deepEqual(fromDeviceInfo.warnings, []);

  const missingPads = core.validateSetup(
    { playerCount: 4, players: Array(4).fill({ method: 'gamepad' }) },
    { gamePads: Array.from({ length: 2 }, (_, i) => pad({ id: `pad ${i}` })) }
  );
  assert.equal(missingPads.valid, true);
  assert.equal(missingPads.errors.length, 0);
  assert.equal(missingPads.warnings.length, 2);
  assert.deepEqual(missingPads.warnings.map((w) => w.code), ['missing-gamepad', 'missing-gamepad']);

  const keyboardAndTrackball = core.validateSetup(
    { playerCount: 2, players: [{ method: 'keyboard' }, { method: 'trackball' }, {}, {}] },
    {
      game: { id: 'centiped', players: '2' },
      entry: { primaryControl: 'trackball' },
      deviceInfo: { hasFinePointer: true, hasTouch: false },
      gamePads: [],
    }
  );
  assert.equal(keyboardAndTrackball.valid, true);
  assert.deepEqual(keyboardAndTrackball.errors, []);
});

test('validateSetup reports count, method, trackball and touch constraint errors', () => {
  const tooManyPlayers = core.validateSetup(
    { playerCount: 4, players: Array(4).fill({ method: 'gamepad' }) },
    { game: { players: '2' }, gamePads: Array(4).fill(pad()) }
  );
  assert.equal(tooManyPlayers.valid, false);
  assert.ok(tooManyPlayers.errors.some((e) => e.code === 'too-many-players'));

  const tooManyKeyboards = core.validateSetup(
    { playerCount: 3, players: [{ method: 'keyboard' }, { method: 'keyboard' }, { method: 'keyboard' }, {}] },
    { deviceInfo: { hasFinePointer: true }, gamePads: [] }
  );
  assert.equal(tooManyKeyboards.valid, false);
  assert.ok(tooManyKeyboards.errors.some((e) => e.code === 'too-many-keyboards' && e.player === 3));

  const twoTrackballs = core.validateSetup(
    { playerCount: 2, players: [{ method: 'trackball' }, { method: 'trackball' }, {}, {}] },
    {
      entry: { primaryControl: 'trackball' },
      deviceInfo: { hasFinePointer: true, hasTouch: false },
      gamePads: [],
    }
  );
  assert.equal(twoTrackballs.valid, false);
  assert.ok(twoTrackballs.errors.some((e) => e.code === 'too-many-trackballs' && e.player === 2));

  const trackballWrongGame = core.validateSetup(
    { playerCount: 1, players: [{ method: 'trackball' }, {}, {}] },
    { entry: { primaryControl: 'joystick' }, deviceInfo: { hasFinePointer: true }, gamePads: [] }
  );
  assert.equal(trackballWrongGame.valid, false);
  assert.ok(trackballWrongGame.errors.some((e) => e.code === 'trackball-unsupported-game'));

  for (const deviceInfo of [{}, { hasFinePointer: false }, { isTouchPrimary: true }, { hasTouch: true }]) {
    const trackballNoFine = core.validateSetup(
      { playerCount: 1, players: [{ method: 'trackball' }, {}, {}, {}] },
      { entry: { primaryControl: 'trackball' }, deviceInfo, gamePads: [] }
    );
    assert.equal(trackballNoFine.valid, false, JSON.stringify(deviceInfo));
    assert.ok(trackballNoFine.errors.some((e) => e.code === 'trackball-no-fine-pointer'));
  }

  const touchP2 = core.validateSetup(
    { playerCount: 2, players: [{ method: 'gamepad' }, { method: 'touch' }, {}, {}] },
    { deviceInfo: { hasTouch: true }, gamePads: [pad()] }
  );
  assert.equal(touchP2.valid, false);
  assert.ok(touchP2.errors.some((e) => e.code === 'touch-player-one-only' && e.player === 2));

  const touchDesktop = core.validateSetup(
    { playerCount: 1, players: [{ method: 'touch' }, {}, {}, {}] },
    { deviceInfo: { hasTouch: false }, gamePads: [] }
  );
  assert.equal(touchDesktop.valid, false);
  assert.ok(touchDesktop.errors.some((e) => e.code === 'touch-unsupported-device'));

  const invalidMethod = core.validateSetup(
    { playerCount: 1, players: [{ method: 'banana' }, {}, {}, {}] },
    { gamePads: [] }
  );
  assert.equal(invalidMethod.valid, false);
  assert.equal(invalidMethod.needsRechoice, true);
  assert.ok(invalidMethod.errors.some((e) => e.code === 'invalid-method' && e.player === 1));
});

test('touch availability and validation require a usable touch preset with settings', () => {
  const deviceInfo = { hasTouch: true, isTouchPrimary: true, hasFinePointer: false };
  const setup = { playerCount: 1, players: [{ method: 'touch' }, {}, {}, {}], keyboardLayout: 'keyboard-default' };
  const badPresets = [
    null,
    undefined,
    {},
    { id: 'missing-settings' },
    { id: 'empty', settings: [] },
    { id: '', settings: [{ type: 'dpad' }] },
    { id: 'bad-item', settings: [null] },
    { id: 'bad-array', settings: 'dpad' },
  ];
  for (const touchPreset of badPresets) {
    const opts = core.getOptions({ entry: { primaryControl: 'joystick' }, deviceInfo, touchPreset });
    assert.equal(opts.players[0].byMethod.touch.available, false, JSON.stringify(touchPreset));
    assert.match(opts.players[0].byMethod.touch.reason, /usable virtual gamepad preset/i);
    const validation = core.validateSetup(setup, { deviceInfo, touchPreset });
    assert.equal(validation.valid, false);
    assert.ok(validation.errors.some((e) => e.code === 'touch-preset-missing' && e.player === 1));
    const config = core.buildLaunchConfig(setup, { deviceInfo, touchPreset, touchPresetExpected: true });
    assert.equal(config.ok, false);
    assert.equal(config.errors.filter((e) => e.code === 'touch-preset-missing').length, 1, 'no duplicate touch-preset error');
    assert.equal(config.touch.enabled, false);
  }
  const usable = { id: 'dpad-four', label: 'D-pad + 4 buttons', settings: [{ type: 'dpad' }] };
  const opts = core.getOptions({ entry: { primaryControl: 'joystick' }, deviceInfo, touchPreset: usable });
  assert.equal(opts.players[0].byMethod.touch.available, true);
  assert.equal(core.validateSetup(setup, { deviceInfo, touchPreset: usable }).valid, true);
  const config = core.buildLaunchConfig(setup, { deviceInfo, touchPreset: usable });
  assert.equal(config.ok, true);
  assert.equal(config.touch.enabled, true);
  assert.equal(config.touch.presetId, 'dpad-four');
});

test('primary and companion keyboard layouts, aliases and cross-module normalization agree', () => {
  assert.deepEqual(Array.from(controls.KEYBOARD_LAYOUT_IDS), ['keyboard-default', 'keyboard-wasd', 'keyboard-arrows']);
  assert.deepEqual(Array.from(core.KEYBOARD_LAYOUT_IDS), Array.from(controls.KEYBOARD_LAYOUT_IDS));
  assert.deepEqual(Array.from(core.ALL_KEYBOARD_LAYOUT_IDS), Array.from(controls.ALL_KEYBOARD_LAYOUT_IDS));
  assert.ok(controls.ALL_KEYBOARD_LAYOUT_IDS.includes('keyboard-companion-wasd'));
  assert.ok(controls.ALL_KEYBOARD_LAYOUT_IDS.includes(controls.TRACKBALL_FALLBACK_LAYOUT_ID));
  assert.ok(!controls.KEYBOARD_LAYOUT_IDS.includes('keyboard-companion-wasd'));
  assert.equal(controls.normalizeKeyboardLayout('keyboard-arrows-zxc'), 'keyboard-arrows');
  assert.equal(core.normalizeKeyboardLayoutName('keyboard-arrows-zxc'), 'keyboard-arrows');
  assert.equal(controls.normalizeKeyboardLayout('keyboard-companion-wasd'), 'keyboard-companion-wasd');
  assert.equal(controls.normalizeInputMethod('joypad'), 'gamepad');
  assert.equal(core.normalizeMethodName('joypad'), 'gamepad');
  assert.equal(controls.getControlsForAssignments(['joypad'])[0][2].value2, 'SELECT');

  for (const primary of ['keyboard-default', 'keyboard-wasd', 'keyboard-arrows']) {
    const companion = controls.getCompanionKeyboardLayout(primary);
    assert.notEqual(companion, primary);
    const a = new Set(controls.getKeyboardLayoutKeys(primary));
    const b = controls.getKeyboardLayoutKeys(companion);
    for (const key of b) assert.ok(!a.has(key), `${primary} conflicts with companion ${companion} on ${key}`);
    assert.ok(b.length > 0);
  }

  // Trackball fallback keys never overlap any keyboard-player layout.
  const trackballKeys = new Set(controls.getKeyboardLayoutKeys(controls.TRACKBALL_FALLBACK_LAYOUT_ID));
  for (const id of controls.ALL_KEYBOARD_LAYOUT_IDS) {
    if (id === controls.TRACKBALL_FALLBACK_LAYOUT_ID) continue;
    for (const key of controls.getKeyboardLayoutKeys(id)) {
      assert.ok(!trackballKeys.has(key), `trackball fallback conflicts with ${id} on ${key}`);
    }
  }

  const twoKeyboards = core.validateSetup(
    { playerCount: 2, players: [{ method: 'keyboard' }, { method: 'keyboard' }, {}, {}], keyboardLayout: 'keyboard-default' },
    { deviceInfo: { hasFinePointer: true }, gamePads: [] }
  );
  assert.equal(twoKeyboards.valid, true);
  assert.deepEqual(twoKeyboards.errors, []);
  assert.equal(twoKeyboards.controlPlan[0].layout, 'keyboard-default');
  assert.equal(twoKeyboards.controlPlan[1].layout, 'keyboard-companion-wasd');
  assert.equal(twoKeyboards.setup.players[0].layout, undefined);

  const explicitConflict = core.validateSetup(
    {
      playerCount: 2,
      players: [
        { method: 'keyboard', layout: 'keyboard-default' },
        { method: 'keyboard', layout: 'keyboard-default' },
        {},
        {},
      ],
    },
    { deviceInfo: { hasFinePointer: true }, gamePads: [] }
  );
  assert.equal(explicitConflict.valid, false);
  assert.ok(explicitConflict.errors.some((e) => e.code === 'keyboard-layout-conflict' && e.player === 2));

  const companionAsPrimary = core.validateSetup(
    { playerCount: 2, players: [{ method: 'keyboard' }, { method: 'keyboard' }, {}, {}], keyboardLayout: 'keyboard-companion-wasd' },
    { deviceInfo: { hasFinePointer: true }, gamePads: [] }
  );
  assert.equal(companionAsPrimary.valid, true);
  assert.equal(companionAsPrimary.controlPlan[0].layout, 'keyboard-companion-wasd');
  assert.equal(companionAsPrimary.controlPlan[1].layout, 'keyboard-default');

  for (const primary of ['keyboard-default', 'keyboard-wasd', 'keyboard-arrows']) {
    const controlsMap = controls.getControlsForAssignments(
      [{ method: 'keyboard' }, { method: 'keyboard' }],
      { keyboardLayout: primary, mappingClass: 'fbneo-generic' }
    );
    const p1 = mapValues(controlsMap[0]);
    const p2 = mapValues(controlsMap[1]);
    const p1Keys = new Set(p1.map((x) => x.key));
    for (const entry of p2) {
      assert.ok(!p1Keys.has(entry.key), `${primary}: P2 key ${entry.key} collides with P1`);
    }
    assert.equal(controlsMap[0][2].value, '5');
    assert.equal(controlsMap[0][3].value, '1');
    assert.equal(controlsMap[1][2].value, '6');
    assert.equal(controlsMap[1][3].value, '2');
    assert.equal(controlsMap[0][24].value, 'f7');
    assert.equal(controlsMap[0][25].value, 'f8');
    assert.equal(controlsMap[0][26].value, 'f9');
    assert.equal(controlsMap[1][24].value, '');
    assert.equal(controlsMap[1][25].value, '');
    assert.equal(controlsMap[1][26].value, '');
    assert.deepEqual(controlsMap[2], {});
    assert.deepEqual(controlsMap[3], {});
  }
});

test('single resolver keeps validation, summaries, launch config and controls in agreement', () => {
  const trackballContext = {
    game: { id: 'centiped', players: '2' },
    entry: { primaryControl: 'trackball', mappingClass: 'fbneo-generic' },
    deviceInfo: { hasFinePointer: true, hasTouch: false },
    gamePads: [],
  };

  const p1Trackball = {
    playerCount: 2,
    players: [{ method: 'trackball' }, { method: 'keyboard' }, {}, {}],
    keyboardLayout: 'keyboard-default',
  };
  const validationA = core.validateSetup(p1Trackball, trackballContext);
  assert.equal(validationA.valid, true);
  assert.deepEqual(validationA.controlPlan.map((p) => p.layout), ['keyboard-trackball', 'keyboard-default']);
  const summaryA = core.summarizeSetup(p1Trackball, trackballContext);
  assert.deepEqual(summaryA.players.map((p) => p.layout), ['keyboard-trackball', 'keyboard-default']);
  const configA = core.buildLaunchConfig(p1Trackball, trackballContext);
  assert.equal(configA.ok, true);
  assert.deepEqual(configA.players.map((p) => p.layout), ['keyboard-trackball', 'keyboard-default']);
  assert.deepEqual(configA.controlPlan.map((p) => p.layout), ['keyboard-trackball', 'keyboard-default']);
  assert.equal(configA.trackball.enabled, true);
  assert.equal(configA.trackball.port, 1);
  assert.equal(configA.trackball.portIndex, 0);

  // P1 trackball uses reserved fallback keys; P2 keyboard still owns the primary layout.
  assert.equal(configA.controls[0][0].value, 'f1');
  assert.equal(configA.controls[1][4].value, 'up arrow');
  assert.equal(configA.controls[1][0].value, 'j');
  assert.ok(!hasKey(configA.controls[0], 'up arrow'));
  assert.ok(!hasKey(configA.controls[0], 'w'));
  assert.equal(configA.controls[0][2].value, '5');
  assert.equal(configA.controls[0][3].value, '1');
  assert.equal(configA.controls[1][2].value, '6');
  assert.equal(configA.controls[1][3].value, '2');
  const keysA0 = new Set(mapValues(configA.controls[0]).map((x) => x.key));
  for (const entry of mapValues(configA.controls[1])) {
    assert.ok(!keysA0.has(entry.key), `P1 trackball / P2 keyboard key collision: ${entry.key}`);
  }

  const p1Keyboard = {
    playerCount: 2,
    players: [{ method: 'keyboard' }, { method: 'trackball' }, {}, {}],
    keyboardLayout: 'keyboard-default',
  };
  const validationB = core.validateSetup(p1Keyboard, trackballContext);
  assert.equal(validationB.valid, true);
  assert.deepEqual(validationB.controlPlan.map((p) => p.layout), ['keyboard-default', 'keyboard-trackball']);
  const summaryB = core.summarizeSetup(p1Keyboard, trackballContext);
  assert.deepEqual(summaryB.players.map((p) => p.layout), ['keyboard-default', 'keyboard-trackball']);
  const configB = core.buildLaunchConfig(p1Keyboard, trackballContext);
  assert.equal(configB.ok, true);
  assert.deepEqual(configB.players.map((p) => p.layout), ['keyboard-default', 'keyboard-trackball']);
  assert.equal(configB.trackball.enabled, true);
  assert.equal(configB.trackball.port, 2);
  assert.equal(configB.trackball.portIndex, 1);
  assert.equal(configB.controls[0][0].value, 'j');
  assert.equal(configB.controls[0][4].value, 'up arrow');
  assert.equal(configB.controls[1][0].value, 'f1');
  assert.equal(configB.controls[1][4].value, '');
  assert.equal(configB.controls[1][2].value, '6');
  assert.equal(configB.controls[1][3].value, '2');
  assert.equal(configB.controls[1][24].value, '');
  const keysB0 = new Set(mapValues(configB.controls[0]).map((x) => x.key));
  for (const entry of mapValues(configB.controls[1])) {
    assert.ok(!keysB0.has(entry.key), `P1 keyboard / P2 trackball key collision: ${entry.key}`);
  }

  // Touch does not consume a keyboard-player layout, so P2 keyboard keeps primary.
  const touchContext = {
    game: { players: '2' },
    entry: { primaryControl: 'joystick', mappingClass: 'fbneo-generic' },
    deviceInfo: { hasTouch: true, isTouchPrimary: true, hasFinePointer: false },
    gamePads: [],
    touchPreset: { id: 'four', label: '4-button layout', settings: [{ type: 'dpad' }] },
  };
  const touchSetup = {
    playerCount: 2,
    players: [{ method: 'touch' }, { method: 'keyboard' }, {}, {}],
    keyboardLayout: 'keyboard-default',
  };
  const touchValidation = core.validateSetup(touchSetup, touchContext);
  assert.equal(touchValidation.valid, true);
  assert.deepEqual(touchValidation.controlPlan.map((p) => p.layout), [null, 'keyboard-default']);
  const touchSummary = core.summarizeSetup(touchSetup, touchContext);
  assert.deepEqual(touchSummary.players.map((p) => p.layout), [null, 'keyboard-default']);
  const touchConfig = core.buildLaunchConfig(touchSetup, touchContext);
  assert.equal(touchConfig.ok, true);
  assert.deepEqual(touchConfig.players.map((p) => p.layout), [null, 'keyboard-default']);
  assert.equal(touchConfig.controls[0][0].value, '');
  assert.equal(touchConfig.controls[0][2].value, '5');
  assert.equal(touchConfig.controls[0][3].value, '1');
  assert.equal(touchConfig.controls[1][0].value, 'j');
  assert.equal(touchConfig.controls[1][2].value, '6');
  assert.equal(touchConfig.controls[1][3].value, '2');
});

test('context keyboardLayout only seeds when setup has no explicit layout; setup args are consistent', () => {
  const gameContext = {
    game: { players: '2' },
    entry: { primaryControl: 'joystick' },
    deviceInfo: { hasFinePointer: true, hasTouch: false },
    gamePads: [pad()],
  };

  const explicitDefault = {
    playerCount: 1,
    players: [{ method: 'keyboard' }, {}, {}, {}],
    keyboardLayout: 'keyboard-default',
  };
  const explicitSummary = core.summarizeSetup(explicitDefault, { ...gameContext, keyboardLayout: 'keyboard-wasd' });
  assert.equal(explicitSummary.keyboardLayout, 'keyboard-default');
  assert.equal(explicitSummary.players[0].layout, 'keyboard-default');
  const explicitConfig = core.buildLaunchConfig(explicitDefault, { ...gameContext, keyboardLayout: 'keyboard-wasd' });
  assert.equal(explicitConfig.keyboardLayout, 'keyboard-default');
  assert.equal(explicitConfig.players[0].layout, 'keyboard-default');
  assert.equal(explicitConfig.controls[0][4].value, 'up arrow');
  assert.ok(!hasKey(explicitConfig.controls[0], 'w'));

  const noLayout = { playerCount: 1, players: [{ method: 'keyboard' }, {}, {}, {}] };
  const seededValidation = core.validateSetup(noLayout, { ...gameContext, keyboardLayout: 'keyboard-wasd' });
  assert.equal(seededValidation.setup.keyboardLayout, 'keyboard-wasd');
  assert.equal(seededValidation.controlPlan[0].layout, 'keyboard-wasd');
  const seededSummary = core.summarizeSetup(noLayout, { ...gameContext, keyboardLayout: 'keyboard-wasd' });
  assert.equal(seededSummary.keyboardLayout, 'keyboard-wasd');
  assert.equal(seededSummary.players[0].layout, 'keyboard-wasd');
  const seededConfig = core.buildLaunchConfig(noLayout, { ...gameContext, keyboardLayout: 'keyboard-wasd' });
  assert.equal(seededConfig.keyboardLayout, 'keyboard-wasd');
  assert.equal(seededConfig.controls[0][4].value, 'w');
  assert.ok(hasKey(seededConfig.controls[0], 'w'));
  const seededOptions = core.getOptions({ ...gameContext, keyboardLayout: 'keyboard-wasd' }, noLayout);
  assert.equal(seededOptions.keyboardLayout, 'keyboard-wasd');

  // context.setup fallback works consistently in all entry points.
  const contextSetup = {
    playerCount: 2,
    players: [{ method: 'keyboard' }, { method: 'keyboard' }, {}, {}],
    keyboardLayout: 'keyboard-default',
  };
  const contextWithSetup = { ...gameContext, setup: contextSetup };
  const validatedFromContext = core.validateSetup(undefined, contextWithSetup);
  assert.equal(validatedFromContext.valid, true);
  assert.equal(validatedFromContext.setup.playerCount, 2);
  const summaryFromContext = core.summarizeSetup(undefined, contextWithSetup);
  assert.equal(summaryFromContext.playerCount, 2);
  assert.equal(summaryFromContext.shortLabel, 'P1 Keyboard · P2 Keyboard');
  const reconcileFromContext = core.reconcileSetup(undefined, contextWithSetup);
  assert.equal(reconcileFromContext.playerCount, 2);
  assert.equal(reconcileFromContext.valid, true);
  const configFromContext = core.buildLaunchConfig(undefined, contextWithSetup);
  assert.equal(configFromContext.ok, true);
  assert.equal(configFromContext.playerCount, 2);
  assert.ok(configFromContext.controls[1][0].value);
  const optionsFromContext = core.getOptions(contextWithSetup);
  assert.equal(optionsFromContext.players[2].byMethod.keyboard.available, false);

  // Explicit setup argument wins over context.setup.
  const oneKeyboard = { playerCount: 1, players: [{ method: 'keyboard' }, {}, {}, {}], keyboardLayout: 'keyboard-default' };
  assert.equal(core.validateSetup(oneKeyboard, contextWithSetup).setup.playerCount, 1);
  assert.equal(core.summarizeSetup(oneKeyboard, contextWithSetup).playerCount, 1);
  assert.equal(core.reconcileSetup(oneKeyboard, contextWithSetup).playerCount, 1);
  const oneConfig = core.buildLaunchConfig(oneKeyboard, contextWithSetup);
  assert.equal(oneConfig.playerCount, 1);
  assert.deepEqual(oneConfig.controls[1], {});
  assert.equal(core.getOptions(contextWithSetup, oneKeyboard).players[2].byMethod.keyboard.available, true);
});

test('getControlsForAssignments handles controllers, mixed seats, aliases and empty ports', () => {
  const fourControllers = controls.getControlsForAssignments(
    ['gamepad', 'gamepad', 'gamepad', 'gamepad'],
    { mappingClass: 'fbneo-generic', playerCount: 4 }
  );
  assert.deepEqual(Object.keys(fourControllers).sort(), ['0', '1', '2', '3']);
  for (let i = 0; i < 4; i++) {
    const map = fourControllers[i];
    assert.equal(map[2].value2, 'SELECT');
    assert.equal(map[3].value2, 'START');
    assert.equal(map[4].value2, 'DPAD_UP');
    assert.equal(map[0].value2, 'BUTTON_1');
    assert.equal(map[8].value2, 'BUTTON_2');
    for (const entry of mapValues(map)) {
      if (i === 0 && (entry.idx === 2 || entry.idx === 3)) continue;
      if (entry.idx < 24) assert.fail(`gamepad map has keyboard gameplay value ${entry.key} at ${entry.idx}`);
    }
    assert.equal(map[24].value, i === 0 ? 'f7' : '');
    assert.equal(map[25].value, i === 0 ? 'f8' : '');
    assert.equal(map[26].value, i === 0 ? 'f9' : '');
  }
  // Gamepad P1 preserves the launcher's 5/1 coin/start keyboard fallback.
  assert.equal(fourControllers[0][2].value, '5');
  assert.equal(fourControllers[0][3].value, '1');
  assert.equal(fourControllers[1][2].value, '');
  assert.equal(fourControllers[1][3].value, '');
  assert.equal(fourControllers[2][2].value, '');
  assert.equal(fourControllers[3][3].value, '');

  const keyboardThenPad = controls.getControlsForAssignments(
    [{ method: 'keyboard' }, { method: 'gamepad' }],
    { keyboardLayout: 'keyboard-wasd', mappingClass: 'fbneo-generic', playerCount: 2 }
  );
  assert.ok(hasKey(keyboardThenPad[0], 'w'));
  assert.ok(hasKey(keyboardThenPad[0], 'j'));
  assert.equal(keyboardThenPad[0][2].value, '5');
  assert.equal(keyboardThenPad[0][3].value, '1');
  assert.ok(keyboardThenPad[1][0].value2);
  assert.equal(keyboardThenPad[1][2].value, '');
  assert.equal(keyboardThenPad[1][8].value, '');
  assert.equal(keyboardThenPad[1][3].value, '');
  assert.deepEqual(keyboardThenPad[2], {});
  assert.deepEqual(keyboardThenPad[3], {});

  const padThenKeyboard = controls.getControlsForAssignments(
    [{ method: 'gamepad' }, { method: 'keyboard' }],
    { keyboardLayout: 'keyboard-wasd', mappingClass: 'fbneo-generic', playerCount: 2 }
  );
  assert.equal(padThenKeyboard[0][2].value, '5');
  assert.equal(padThenKeyboard[0][3].value, '1');
  assert.ok(hasKey(padThenKeyboard[1], 'w'));
  assert.ok(hasKey(padThenKeyboard[1], 'j'));
  assert.equal(padThenKeyboard[1][2].value, '6');
  assert.equal(padThenKeyboard[1][3].value, '2');
  assert.equal(padThenKeyboard[1][24].value, '');

  const mappingSf = controls.getControlsForAssignments(
    [{ method: 'keyboard' }],
    { keyboardLayout: 'keyboard-default', mappingClass: 'fbneo-street-fighter', playerCount: 1 }
  );
  assert.equal(mappingSf[0][1].value, 'j');
  assert.equal(mappingSf[0][9].value, 'k');
  assert.equal(mappingSf[0][10].value, 'l');
  assert.equal(mappingSf[0][0].value, 'u');
  assert.equal(mappingSf[0][8].value, 'i');
  assert.equal(mappingSf[0][11].value, 'o');
  assert.deepEqual(mappingSf[1], {});
  assert.deepEqual(mappingSf[2], {});
  assert.deepEqual(mappingSf[3], {});

  // Only active ports are populated even if methods are supplied for all four slots.
  const oneActive = controls.getControlsForAssignments(
    ['gamepad', 'gamepad', 'gamepad', 'gamepad'],
    { playerCount: 1 }
  );
  assert.ok(oneActive[0][0].value2);
  assert.deepEqual(oneActive[1], {});
  assert.deepEqual(oneActive[2], {});
  assert.deepEqual(oneActive[3], {});

  // Plan resolution distinguishes primary vs companion and reserved trackball fallback.
  const plan = controls.resolveControlsPlan([{ method: 'keyboard' }, { method: 'keyboard' }, { method: 'trackball' }], {
    keyboardLayout: 'keyboard-wasd',
  });
  assert.deepEqual(plan.plan.map((p) => p.layout), [
    'keyboard-wasd',
    'keyboard-companion-arrows',
    'keyboard-trackball',
  ]);
});

test('reconcileSetup caps count and reports invalid saved methods without writing storage', () => {
  const storage = memoryStorage();
  const saved = {
    playerCount: 4,
    players: [
      { method: 'keyboard' },
      { method: 'keyboard' },
      { method: 'gamepad' },
      { method: 'gamepad' },
    ],
    keyboardLayout: 'keyboard-default',
  };
  assert.equal(core.writeStoredSetup(storage, saved), true);
  const afterWrite = storage.getItem(core.STORAGE_KEY);
  const writesBefore = storage.writes;
  const read = core.readStoredSetup(storage);
  const reconciled = core.reconcileSetup(read.setup, {
    game: { players: '2' },
    deviceInfo: { hasFinePointer: true, hasTouch: false },
    gamePads: Array(4).fill(pad()),
  });
  assert.equal(reconciled.originalPlayerCount, 4);
  assert.equal(reconciled.playerCount, 2);
  assert.equal(reconciled.maxPlayers, 2);
  assert.equal(reconciled.capped, true);
  assert.equal(reconciled.changed, true);
  assert.equal(reconciled.removed.length, 2);
  assert.deepEqual(reconciled.removed.map((p) => p.player), [3, 4]);
  assert.equal(reconciled.valid, true);
  assert.equal(reconciled.needsRechoice, false);
  assert.equal(reconciled.setup.playerCount, 2);
  assert.equal(storage.writes, writesBefore);
  assert.equal(storage.getItem(core.STORAGE_KEY), afterWrite);

  const invalidStorage = memoryStorage({
    [core.STORAGE_KEY]: JSON.stringify({
      playerCount: 3,
      players: [{ method: 'banana' }, { method: 'keyboard' }, { method: 'gamepad' }, {}],
      keyboardLayout: 'keyboard-default',
    }),
  });
  const invalidRead = core.readStoredSetup(invalidStorage);
  assert.equal(invalidRead.status, 'stored');
  const invalidReconciled = core.reconcileSetup(invalidRead.setup, { game: { players: '2' }, gamePads: [] });
  assert.equal(invalidReconciled.playerCount, 2);
  assert.equal(invalidReconciled.capped, true);
  assert.equal(invalidReconciled.valid, false);
  assert.equal(invalidReconciled.needsRechoice, true);
  assert.equal(invalidReconciled.invalidPlayers.length, 1);
  assert.equal(invalidReconciled.invalidPlayers[0].player, 1);
  assert.equal(invalidReconciled.invalidPlayers[0].method, null);
  assert.equal(invalidReconciled.invalidPlayers[0].invalidMethod, 'banana');
  assert.ok(invalidReconciled.invalidPlayers[0].codes.includes('invalid-method'));
  assert.equal(invalidReconciled.setup.players[0].method, null);
  assert.equal(invalidReconciled.setup.players[0].invalidMethod, 'banana');
  assert.equal(invalidStorage.writes, 0);

  const unavailable = core.reconcileSetup(
    { playerCount: 1, players: [{ method: 'trackball' }, {}, {}, {}], keyboardLayout: 'keyboard-default' },
    { entry: { primaryControl: 'joystick' }, deviceInfo: { hasFinePointer: true }, gamePads: [] }
  );
  assert.equal(unavailable.valid, false);
  assert.equal(unavailable.needsRechoice, true);
  assert.equal(unavailable.invalidPlayers[0].method, 'trackball');
  assert.ok(unavailable.invalidPlayers[0].codes.includes('trackball-unsupported-game'));
});

test('legacy localStorage keys seed first-time setup without becoming authoritative', () => {
  const legacyKeyboard = memoryStorage({ [core.LEGACY_PRESET_KEY]: 'keyboard-wasd' });
  const legacyRead = core.readStoredSetup(legacyKeyboard);
  assert.equal(legacyRead.status, 'legacy');
  assert.equal(legacyRead.legacy, true);
  assert.equal(legacyRead.seeded, true);
  assert.equal(legacyRead.setup.keyboardLayout, 'keyboard-wasd');
  assert.equal(legacyRead.setup.players[0].method, 'keyboard');
  assert.equal(legacyRead.setup.players[0].layout, 'keyboard-wasd');
  assert.equal(legacyRead.setup.players[1].method, null);
  assert.equal(legacyKeyboard.writes, 0);
  assert.equal(legacyKeyboard.getItem(core.STORAGE_KEY), null);

  const legacyGamepad = memoryStorage({ [core.LEGACY_PRESET_KEY]: 'gamepad' });
  const gamepadRead = core.readStoredSetup(legacyGamepad);
  assert.equal(gamepadRead.status, 'legacy');
  assert.equal(gamepadRead.setup.players[0].method, 'gamepad');
  assert.equal(gamepadRead.setup.keyboardLayout, 'keyboard-default');
  assert.equal(gamepadRead.setup.players[0].layout, undefined);
  assert.equal(gamepadRead.setup.players[1].method, null);

  const legacyTrackball = memoryStorage({ [core.LEGACY_TRACKBALL_KEY]: 'on' });
  const prefs = core.readLegacyPreferences(legacyTrackball);
  assert.equal(prefs.trackballPreference, 'on');
  assert.equal(prefs.trackballRecommendation, 'on');
  assert.equal(prefs.hasControlPreset, false);
  assert.equal(prefs.available, true);
  const trackballRead = core.readStoredSetup(legacyTrackball);
  assert.equal(trackballRead.status, 'legacy');
  assert.equal(trackballRead.seeded, false);
  assert.equal(trackballRead.legacyPreferences.trackballPreference, 'on');
  assert.equal(trackballRead.setup.players[0].method, null);

  // The default "auto" preference alone is not actionable legacy state.
  const autoTrackball = memoryStorage({ [core.LEGACY_TRACKBALL_KEY]: 'auto' });
  const autoPrefs = core.readLegacyPreferences(autoTrackball);
  assert.equal(autoPrefs.available, false);
  assert.equal(autoPrefs.hasTrackballPreference, false);
  assert.equal(autoPrefs.trackballPreference, 'auto');
  const autoRead = core.readStoredSetup(autoTrackball);
  assert.equal(autoRead.status, 'missing');
  assert.equal(autoRead.legacy, false);

  const invalidLegacy = memoryStorage({ [core.LEGACY_PRESET_KEY]: 'bogus', [core.LEGACY_TRACKBALL_KEY]: 'nope' });
  const invalidRead = core.readStoredSetup(invalidLegacy);
  assert.equal(invalidRead.status, 'missing');
  assert.equal(invalidRead.legacy, false);
  assert.equal(invalidRead.setup.keyboardLayout, 'keyboard-default');

  const newWins = memoryStorage({
    [core.LEGACY_PRESET_KEY]: 'keyboard-wasd',
    [core.LEGACY_TRACKBALL_KEY]: 'on',
    [core.STORAGE_KEY]: JSON.stringify({
      version: 1,
      playerCount: 1,
      players: [{ method: 'keyboard' }, {}, {}, {}],
      keyboardLayout: 'keyboard-arrows',
    }),
  });
  const newRead = core.readStoredSetup(newWins);
  assert.equal(newRead.status, 'stored');
  assert.equal(newRead.legacy, false);
  assert.equal(newRead.setup.keyboardLayout, 'keyboard-arrows');
  assert.equal(newRead.setup.players[0].method, 'keyboard');

  // Legacy trackball preference never blocks/overrides the explicit setup.
  const pointerContext = {
    game: { id: 'centiped', players: '2' },
    entry: { primaryControl: 'trackball' },
    deviceInfo: { hasFinePointer: true, hasTouch: false },
    gamePads: [],
    legacyPreferences: { trackballPreference: 'on', trackballRecommendation: 'on' },
    trackballPreference: 'on',
  };
  const gamepadConfig = core.buildLaunchConfig(
    { playerCount: 1, players: [{ method: 'gamepad' }, {}, {}, {}], keyboardLayout: 'keyboard-default' },
    pointerContext
  );
  assert.equal(gamepadConfig.ok, true);
  assert.equal(gamepadConfig.trackball.enabled, false);
  const trackballConfig = core.buildLaunchConfig(
    { playerCount: 1, players: [{ method: 'trackball' }, {}, {}, {}], keyboardLayout: 'keyboard-default' },
    { ...pointerContext, trackballPreference: 'off', legacyPreferences: { trackballPreference: 'off' } }
  );
  assert.equal(trackballConfig.ok, true);
  assert.equal(trackballConfig.trackball.enabled, true);
});

test('summarizeSetup provides UI labels and shared resolved layouts', () => {
  const summary = core.summarizeSetup({
    playerCount: 2,
    players: [{ method: 'keyboard' }, { method: 'gamepad' }, {}, {}],
    keyboardLayout: 'keyboard-default',
  }, {
    entry: { primaryControl: 'joystick' },
    deviceInfo: { hasFinePointer: true, hasTouch: false },
    gamePads: [pad()],
  });
  assert.equal(summary.playerCount, 2);
  assert.equal(summary.countLabel, '2 players');
  assert.equal(summary.shortLabel, 'P1 Keyboard · P2 Gamepad');
  assert.equal(summary.players[0].player, 1);
  assert.equal(summary.players[0].method, 'keyboard');
  assert.equal(summary.players[0].layout, 'keyboard-default');
  assert.equal(summary.players[0].layoutLabel, 'Arrows + JKL');
  assert.match(summary.label, /P1: Keyboard \(Arrows \+ JKL\)/);
  assert.match(summary.label, /P2: Gamepad/);
  assert.equal(summary.valid, true);

  const unknown = core.summarizeSetup({ playerCount: 1, players: [{ method: 'banana' }, {}, {}, {}] });
  assert.equal(unknown.players[0].method, null);
  assert.equal(unknown.players[0].detail, 'Needs input');
  assert.equal(unknown.valid, false);
});

test('buildLaunchConfig builds complete controls, trackball and touch launch data', () => {
  const touchSetup = {
    playerCount: 2,
    players: [{ method: 'touch' }, { method: 'gamepad' }, {}, {}],
    keyboardLayout: 'keyboard-default',
  };
  const touchContext = {
    game: { id: 'sf2ce', players: '2' },
    entry: { primaryControl: 'joystick', mappingClass: 'fbneo-street-fighter' },
    deviceInfo: { hasTouch: true, isTouchPrimary: true, hasFinePointer: false },
    gamePads: [pad()],
    touchPreset: { id: 'six', label: '6-button layout', settings: [{ type: 'dpad' }] },
  };
  const touchConfig = core.buildLaunchConfig(touchSetup, touchContext);
  assert.equal(touchConfig.ok, true);
  assert.equal(touchConfig.valid, true);
  assert.equal(touchConfig.playerCount, 2);
  assert.equal(touchConfig.touch.enabled, true);
  assert.equal(touchConfig.touch.requested, true);
  assert.equal(touchConfig.touch.player, 1);
  assert.equal(touchConfig.touch.portIndex, 0);
  assert.equal(touchConfig.touch.presetId, 'six');
  assert.equal(touchConfig.touch.label, '6-button layout');
  assert.deepEqual(touchConfig.touch.settings, [{ type: 'dpad' }]);
  assert.equal(touchConfig.trackball.enabled, false);
  assert.equal(touchConfig.trackball.port, null);
  assert.equal(touchConfig.trackball.portIndex, -1);
  assert.equal(touchConfig.mappingClass, 'fbneo-street-fighter');
  assert.equal(touchConfig.defaultOptions['virtual-gamepad'], 'enabled');
  assert.equal(touchConfig.defaultOptions['menu-bar-button'], 'hidden');
  assert.equal(touchConfig.controls[0][2].value, '5');
  assert.equal(touchConfig.controls[0][3].value, '1');
  assert.equal(touchConfig.controls[0][1].value, '');
  assert.equal(touchConfig.controls[0][1].value2, 'BUTTON_1');
  assert.equal(touchConfig.controls[1][0].value2, 'BUTTON_4');
  assert.equal(touchConfig.controls[1][0].value, '');
  assert.equal(touchConfig.controls[1][2].value, '');
  assert.equal(touchConfig.controls[1][3].value, '');
  assert.deepEqual(touchConfig.controls[2], {});
  assert.deepEqual(touchConfig.controls[3], {});

  // Touch selected without a virtual gamepad preset is an explicit launch error.
  const touchMissing = core.buildLaunchConfig(touchSetup, { ...touchContext, touchPreset: null });
  assert.equal(touchMissing.ok, false);
  assert.equal(touchMissing.valid, false);
  assert.equal(touchMissing.needsRechoice, true);
  assert.ok(touchMissing.errors.some((e) => e.code === 'touch-preset-missing' && e.player === 1));
  assert.equal(touchMissing.touch.enabled, false);
  assert.equal(touchMissing.touch.requested, true);
  assert.equal(touchMissing.defaultOptions['virtual-gamepad'], undefined);
  assert.match(touchMissing.touch.reason, /touch controls require a virtual gamepad preset/i);

  const trackballSetup = {
    playerCount: 2,
    players: [{ method: 'gamepad' }, { method: 'trackball' }, {}, {}],
    keyboardLayout: 'keyboard-wasd',
  };
  const trackballContext = {
    game: { id: 'centiped', players: '2' },
    entry: { primaryControl: 'trackball', mappingClass: 'fbneo-generic' },
    deviceInfo: { hasFinePointer: true, hasTouch: false },
    gamePads: [pad()],
  };
  const trackballConfig = core.buildLaunchConfig(trackballSetup, trackballContext);
  assert.equal(trackballConfig.ok, true);
  assert.equal(trackballConfig.players[1].layout, 'keyboard-trackball');
  assert.equal(trackballConfig.trackball.enabled, true);
  assert.equal(trackballConfig.trackball.requested, true);
  assert.equal(trackballConfig.trackball.port, 2);
  assert.equal(trackballConfig.trackball.portIndex, 1);
  assert.equal(trackballConfig.trackball.optionKey, 'controller-port-device-p2');
  assert.equal(trackballConfig.trackball.deviceId, '773');
  assert.equal(trackballConfig.trackball.lockMouse, true);
  assert.equal(trackballConfig.trackball.reason, null);
  assert.equal(trackballConfig.requiresNightly, true);
  assert.equal(trackballConfig.cdn, 'nightly');
  assert.equal(trackballConfig.defaultOptions['controller-port-device-p2'], '773');
  assert.equal(trackballConfig.defaultOptions.lockMouse, 'enabled');
  assert.equal(trackballConfig.touch.enabled, false);
  assert.equal(trackballConfig.controls[1][0].value, 'f1');
  assert.equal(trackballConfig.controls[1][2].value, '6');
  assert.equal(trackballConfig.controls[1][3].value, '2');
  assert.equal(trackballConfig.controls[1][24].value, '');
  assert.equal(trackballConfig.controls[0][0].value2, 'BUTTON_1');
  assert.equal(trackballConfig.controls[0][0].value, '');
  assert.equal(trackballConfig.controls[0][2].value, '5');
  assert.equal(trackballConfig.controls[0][3].value, '1');

  // Invalid trackball setup does not silently enable trackball options. No fine
  // pointer metadata now defaults to unavailable.
  const invalidTrackball = core.buildLaunchConfig(
    { playerCount: 1, players: [{ method: 'trackball' }, {}, {}, {}], keyboardLayout: 'keyboard-default' },
    {
      game: { id: 'centiped', players: '1' },
      entry: { primaryControl: 'trackball' },
      deviceInfo: {},
      gamePads: [],
    }
  );
  assert.equal(invalidTrackball.ok, false);
  assert.equal(invalidTrackball.trackball.enabled, false);
  assert.equal(invalidTrackball.trackball.requested, true);
  assert.equal(invalidTrackball.defaultOptions['controller-port-device-p1'], undefined);
  assert.ok(invalidTrackball.errors.some((e) => e.code === 'trackball-no-fine-pointer'));
  assert.ok(invalidTrackball.trackball.reason);

  const fourControllers = {
    playerCount: 4,
    players: Array(4).fill({ method: 'gamepad' }),
    keyboardLayout: 'keyboard-default',
  };
  const fourConfig = core.buildLaunchConfig(fourControllers, {
    game: { players: '4' },
    deviceInfo: { hasFinePointer: true, hasTouch: false, pads: Array(4).fill(pad()) },
  });
  assert.equal(fourConfig.ok, true);
  assert.equal(fourConfig.playerCount, 4);
  assert.deepEqual(fourConfig.warnings, []);
  for (let i = 0; i < 4; i++) {
    assert.ok(fourConfig.controls[i][0].value2);
    assert.equal(fourConfig.controls[i][2].value2, 'SELECT');
  }
  assert.equal(fourConfig.controls[0][2].value, '5');
  assert.equal(fourConfig.controls[0][3].value, '1');
  assert.equal(fourConfig.controls[0][24].value, 'f7');
  assert.equal(fourConfig.controls[1][2].value, '');
  assert.equal(fourConfig.controls[3][24].value, '');

  const cappedConfig = core.buildLaunchConfig(fourControllers, {
    game: { players: '1' },
    gamePads: Array(4).fill(pad()),
  });
  assert.equal(cappedConfig.playerCount, 1);
  assert.equal(cappedConfig.capped, true);
  assert.deepEqual(cappedConfig.controls[1], {});
  assert.deepEqual(cappedConfig.controls[2], {});
  assert.deepEqual(cappedConfig.controls[3], {});

  const invalidConfig = core.buildLaunchConfig(
    { playerCount: 1, players: [{ method: 'banana' }, {}, {}, {}], keyboardLayout: 'keyboard-default' },
    { gamePads: [] }
  );
  assert.equal(invalidConfig.ok, false);
  assert.equal(invalidConfig.valid, false);
  assert.equal(invalidConfig.needsRechoice, true);
  assert.ok(invalidConfig.errors.some((e) => e.code === 'invalid-method'));
  for (const err of invalidConfig.errors) assert.ok(!/null/i.test(err.message));
});

test('buildLaunchConfig requires a usable controls API and reports it explicitly', () => {
  const setup = {
    playerCount: 2,
    players: [{ method: 'keyboard' }, { method: 'gamepad' }, {}, {}],
    keyboardLayout: 'keyboard-default',
  };
  const context = {
    game: { players: '2' },
    deviceInfo: { hasFinePointer: true, hasTouch: false },
    gamePads: [pad()],
  };

  const noApi = core.buildLaunchConfig(setup, { ...context, controlsApi: null });
  assert.equal(noApi.ok, false);
  assert.equal(noApi.valid, false);
  assert.ok(noApi.errors.some((e) => e.code === 'controls-unavailable'));
  assert.deepEqual(noApi.controls[0], {});
  assert.equal(noApi.errors.filter((e) => e.code === 'controls-unavailable').length, 1);

  const brokenApi = core.buildLaunchConfig(setup, { ...context, controlsApi: {} });
  assert.equal(brokenApi.ok, false);
  assert.equal(brokenApi.valid, false);
  assert.ok(brokenApi.errors.some((e) => e.code === 'controls-unavailable'));

  const throwingApi = core.buildLaunchConfig(setup, {
    ...context,
    controlsApi: {
      resolveControlsPlan: controls.resolveControlsPlan,
      getControlsForAssignments() { throw new Error('boom'); },
    },
  });
  assert.equal(throwingApi.ok, false);
  assert.ok(throwingApi.errors.some((e) => e.code === 'controls-unavailable'));
});

console.log('ok - input setup core tests passed');
