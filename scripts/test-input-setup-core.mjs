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

function test(name, fn) {
  try {
    fn();
    console.log(`ok - ${name}`);
  } catch (error) {
    console.error(`FAIL - ${name}`);
    throw error;
  }
}

test('createSetup and normalizeSetup defaults are fresh and canonical', () => {
  const a = core.createSetup();
  const b = core.createSetup();
  assert.notEqual(a, b);
  assert.notEqual(a.players, b.players);
  assert.deepEqual(a, {
    version: 1,
    playerCount: 1,
    players: [
      { method: 'gamepad' },
      { method: 'gamepad' },
      { method: 'gamepad' },
      { method: 'gamepad' },
    ],
    keyboardLayout: 'keyboard-default',
  });
  a.players[0].method = 'keyboard';
  assert.equal(b.players[0].method, 'gamepad');

  const aliases = core.normalizeSetup({
    playerCount: 99,
    players: ['controller', 'mouse trackball', 'touchscreen', 'keys'],
    keyboardLayout: 'keyboard-wasd',
  });
  assert.equal(aliases.playerCount, 4);
  assert.deepEqual(aliases.players.map((p) => p.method), ['gamepad', 'trackball', 'touch', 'keyboard']);
  assert.equal(aliases.keyboardLayout, 'keyboard-wasd');

  const fromArray = core.normalizeSetup(['keyboard', 'gamepad']);
  assert.equal(fromArray.playerCount, 2);
  assert.equal(fromArray.players[0].method, 'keyboard');
  assert.equal(fromArray.players[1].method, 'gamepad');
  assert.equal(fromArray.players[2].method, 'gamepad');

  const clamped = core.normalizeSetup({ playerCount: 0, players: ['gamepad'], keyboardLayout: 'bogus' });
  assert.equal(clamped.playerCount, 1);
  assert.equal(clamped.keyboardLayout, 'keyboard-default');

  const unknown = core.normalizeSetup({ playerCount: 1, players: [{ method: 'banana' }] });
  assert.equal(unknown.players[0].method, null);
  assert.equal(unknown.players[0].invalidMethod, 'banana');
});

test('storage read/write handles missing, corrupt, blocked and round-trip', () => {
  const empty = memoryStorage();
  const missing = core.readStoredSetup(empty);
  assert.equal(missing.status, 'missing');
  assert.equal(missing.missing, true);
  assert.equal(missing.corrupt, false);
  assert.equal(missing.blocked, false);
  assert.equal(missing.setup.playerCount, 1);
  assert.equal(missing.playerCount, 1);

  const corruptStorage = memoryStorage({ [core.STORAGE_KEY]: '{not valid json' });
  const corrupt = core.readStoredSetup(corruptStorage);
  assert.equal(corrupt.status, 'corrupt');
  assert.equal(corrupt.corrupt, true);
  assert.deepEqual(corrupt.setup.players.map((p) => p.method), ['gamepad', 'gamepad', 'gamepad', 'gamepad']);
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

test('getGameMaxPlayers parses catalog metadata safely', () => {
  assert.equal(core.getGameMaxPlayers({ players: '4' }), 4);
  assert.equal(core.getGameMaxPlayers({ players: '2' }), 2);
  assert.equal(core.getGameMaxPlayers({ players: 3 }), 3);
  assert.equal(core.getGameMaxPlayers({ players: '1-2' }), 2);
  assert.equal(core.getGameMaxPlayers({ players: '1-4' }), 4);
  assert.equal(core.getGameMaxPlayers({ players: '2 players' }), 2);
  assert.equal(core.getGameMaxPlayers({ players: 'four players' }), 4);
  assert.equal(core.getGameMaxPlayers({ players: '8' }), 4);
  assert.equal(core.getGameMaxPlayers({ players: 0 }), 4);
  assert.equal(core.getGameMaxPlayers({ players: 'unknown' }), 4);
  assert.equal(core.getGameMaxPlayers({}), 4);
  assert.equal(core.getGameMaxPlayers(null, null), 4);
  assert.equal(core.getGameMaxPlayers({}, { players: 2 }), 2);
  assert.equal(core.getGameMaxPlayers({ players: 1 }, { players: 4 }), 1);
});

test('getOptions enforces availability rules per player', () => {
  const desktopTrackball = {
    game: { id: 'centiped', players: '2' },
    entry: { primaryControl: 'trackball' },
    deviceInfo: { hasFinePointer: true, hasTouch: false },
    gamePads: [{ connected: true, id: 'Xbox pad', mapping: 'standard' }],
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
  });
  assert.equal(noFine.players[0].byMethod.trackball.available, false);
  assert.match(noFine.players[0].byMethod.trackball.reason, /fine pointer/i);
  assert.equal(noFine.players[0].byMethod.touch.available, true);
  assert.equal(noFine.players[1].byMethod.touch.available, false);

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
    gamePads: [{ connected: true, id: 'pad', mapping: 'standard' }],
  };
  const touchMixed = core.validateSetup(
    { playerCount: 2, players: [{ method: 'touch' }, { method: 'gamepad' }, {}, {}] },
    touchContext
  );
  assert.equal(touchMixed.valid, true);
  assert.deepEqual(touchMixed.errors, []);
  assert.deepEqual(touchMixed.warnings, []);

  const keyboardMixed = core.validateSetup(
    { playerCount: 2, players: [{ method: 'keyboard' }, { method: 'gamepad' }, {}, {}] },
    {
      game: { players: '2' },
      entry: { primaryControl: 'joint' },
      deviceInfo: { hasFinePointer: true, hasTouch: false },
      gamePads: [{ connected: true, id: 'pad', mapping: 'standard' }],
    }
  );
  assert.equal(keyboardMixed.valid, true);
  assert.deepEqual(keyboardMixed.errors, []);

  const fourControllers = core.validateSetup(
    { playerCount: 4, players: Array(4).fill({ method: 'gamepad' }) },
    { gamePads: Array.from({ length: 4 }, (_, i) => ({ connected: true, id: `pad ${i}`, mapping: 'standard' })) }
  );
  assert.equal(fourControllers.valid, true);
  assert.deepEqual(fourControllers.warnings, []);

  const missingPads = core.validateSetup(
    { playerCount: 4, players: Array(4).fill({ method: 'gamepad' }) },
    { gamePads: Array.from({ length: 2 }, (_, i) => ({ connected: true, id: `pad ${i}`, mapping: 'standard' })) }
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
    { game: { players: '2' }, gamePads: Array(4).fill({ connected: true, id: 'pad', mapping: 'standard' }) }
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
    { playerCount: 1, players: [{ method: 'trackball' }, {}, {}, {}] },
    { entry: { primaryControl: 'joystick' }, deviceInfo: { hasFinePointer: true }, gamePads: [] }
  );
  assert.equal(trackballWrongGame.valid, false);
  assert.ok(trackballWrongGame.errors.some((e) => e.code === 'trackball-unsupported-game'));

  const trackballNoFine = core.validateSetup(
    { playerCount: 1, players: [{ method: 'trackball' }, {}, {}, {}] },
    { entry: { primaryControl: 'trackball' }, deviceInfo: { hasFinePointer: false }, gamePads: [] }
  );
  assert.equal(trackballNoFine.valid, false);
  assert.ok(trackballNoFine.errors.some((e) => e.code === 'trackball-no-fine-pointer'));

  const touchP2 = core.validateSetup(
    { playerCount: 2, players: [{ method: 'gamepad' }, { method: 'touch' }, {}, {}] },
    { deviceInfo: { hasTouch: true }, gamePads: [{ connected: true }] }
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

test('keyboard layouts are distinct and validation catches explicit conflicts', () => {
  for (const primary of ['keyboard-default', 'keyboard-wasd', 'keyboard-arrows']) {
    const companion = controls.getCompanionKeyboardLayout(primary);
    assert.notEqual(companion, primary);
    const a = new Set(controls.getKeyboardLayoutKeys(primary));
    const b = controls.getKeyboardLayoutKeys(companion);
    for (const key of b) assert.ok(!a.has(key), `${primary} conflicts with companion ${companion} on ${key}`);
    assert.ok(b.length > 0);
    assert.ok(controls.KEYBOARD_LAYOUTS.includes(primary));
    assert.ok(controls.KEYBOARD_LAYOUTS.includes(companion));
  }

  const twoKeyboards = core.validateSetup(
    { playerCount: 2, players: [{ method: 'keyboard' }, { method: 'keyboard' }, {}, {}], keyboardLayout: 'keyboard-default' },
    { deviceInfo: { hasFinePointer: true }, gamePads: [] }
  );
  assert.equal(twoKeyboards.valid, true);
  assert.deepEqual(twoKeyboards.errors, []);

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

test('getControlsForAssignments handles controllers, mixed seats and empty ports', () => {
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
      if (entry.idx < 24) assert.fail(`gamepad map has keyboard gameplay value ${entry.key} at ${entry.idx}`);
    }
    assert.equal(map[24].value, i === 0 ? 'f7' : '');
    assert.equal(map[25].value, i === 0 ? 'f8' : '');
    assert.equal(map[26].value, i === 0 ? 'f9' : '');
  }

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
  assert.deepEqual(keyboardThenPad[2], {});
  assert.deepEqual(keyboardThenPad[3], {});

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
    gamePads: Array(4).fill({ connected: true, id: 'pad', mapping: 'standard' }),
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
  assert.ok(invalidReconciled.invalidPlayers[0].codes.includes('invalid-method'));
  assert.equal(invalidReconciled.setup.players[0].method, null);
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
  assert.equal(legacyKeyboard.writes, 0);
  assert.equal(legacyKeyboard.getItem(core.STORAGE_KEY), null);

  const legacyGamepad = memoryStorage({ [core.LEGACY_PRESET_KEY]: 'gamepad' });
  const gamepadRead = core.readStoredSetup(legacyGamepad);
  assert.equal(gamepadRead.status, 'legacy');
  assert.equal(gamepadRead.setup.players[0].method, 'gamepad');
  assert.equal(gamepadRead.setup.keyboardLayout, 'keyboard-default');
  assert.equal(gamepadRead.setup.players[0].layout, undefined);

  const legacyTrackball = memoryStorage({ [core.LEGACY_TRACKBALL_KEY]: 'on' });
  const prefs = core.readLegacyPreferences(legacyTrackball);
  assert.equal(prefs.trackballPreference, 'on');
  assert.equal(prefs.hasControlPreset, false);
  const trackballRead = core.readStoredSetup(legacyTrackball);
  assert.equal(trackballRead.status, 'legacy');
  assert.equal(trackballRead.seeded, false);
  assert.equal(trackballRead.legacyPreferences.trackballPreference, 'on');
  assert.equal(trackballRead.setup.players[0].method, 'gamepad');

  const invalidLegacy = memoryStorage({ [core.LEGACY_PRESET_KEY]: 'bogus', [core.LEGACY_TRACKBALL_KEY]: 'nope' });
  const invalidRead = core.readStoredSetup(invalidLegacy);
  assert.equal(invalidRead.status, 'missing');
  assert.equal(invalidRead.legacy, false);
  assert.equal(invalidRead.setup.keyboardLayout, 'keyboard-default');

  const newWins = memoryStorage({
    [core.LEGACY_PRESET_KEY]: 'keyboard-wasd',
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
});

test('summarizeSetup provides UI labels and layout details', () => {
  const summary = core.summarizeSetup({
    playerCount: 2,
    players: [{ method: 'keyboard' }, { method: 'gamepad' }, {}, {}],
    keyboardLayout: 'keyboard-default',
  }, {
    entry: { primaryControl: 'joystick' },
    deviceInfo: { hasFinePointer: true, hasTouch: false },
    gamePads: [{ connected: true, id: 'pad', mapping: 'standard' }],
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

test('buildLaunchConfig builds controls, trackball and touch launch data', () => {
  const touchSetup = {
    playerCount: 2,
    players: [{ method: 'touch' }, { method: 'gamepad' }, {}, {}],
    keyboardLayout: 'keyboard-default',
  };
  const touchContext = {
    game: { id: 'sf2ce', players: '2' },
    entry: { primaryControl: 'trackball', mappingClass: 'fbneo-street-fighter' },
    deviceInfo: { hasTouch: true, isTouchPrimary: true, hasFinePointer: false },
    gamePads: [{ connected: true, id: 'pad', mapping: 'standard' }],
    touchPreset: { id: 'six' },
  };
  const touchConfig = core.buildLaunchConfig(touchSetup, touchContext);
  assert.equal(touchConfig.ok, true);
  assert.equal(touchConfig.valid, true);
  assert.equal(touchConfig.playerCount, 2);
  assert.equal(touchConfig.touch.enabled, true);
  assert.equal(touchConfig.touch.player, 1);
  assert.equal(touchConfig.touch.presetId, 'six');
  assert.equal(touchConfig.trackball.enabled, false);
  assert.equal(touchConfig.trackball.port, null);
  assert.equal(touchConfig.trackball.portIndex, -1);
  assert.equal(touchConfig.mappingClass, 'fbneo-street-fighter');
  assert.equal(touchConfig.defaultOptions['virtual-gamepad'], 'enabled');
  assert.equal(touchConfig.defaultOptions['menu-bar-button'], 'hidden');
  assert.ok(hasKey(touchConfig.controls[0], 'j'));
  assert.equal(touchConfig.controls[0][1].value, 'j');
  assert.equal(touchConfig.controls[1][0].value2, 'BUTTON_4');
  assert.equal(touchConfig.controls[1][0].value, '');
  assert.deepEqual(touchConfig.controls[2], {});
  assert.deepEqual(touchConfig.controls[3], {});

  const trackballSetup = {
    playerCount: 2,
    players: [{ method: 'gamepad' }, { method: 'trackball' }, {}, {}],
    keyboardLayout: 'keyboard-wasd',
  };
  const trackballConfig = core.buildLaunchConfig(trackballSetup, {
    game: { id: 'centiped', players: '2' },
    entry: { primaryControl: 'trackball', mappingClass: 'fbneo-generic' },
    deviceInfo: { hasFinePointer: true, hasTouch: false },
    gamePads: [{ connected: true, id: 'pad', mapping: 'standard' }],
  });
  assert.equal(trackballConfig.ok, true);
  assert.equal(trackballConfig.trackball.enabled, true);
  assert.equal(trackballConfig.trackball.port, 2);
  assert.equal(trackballConfig.trackball.portIndex, 1);
  assert.equal(trackballConfig.trackball.optionKey, 'controller-port-device-p2');
  assert.equal(trackballConfig.trackball.deviceId, '773');
  assert.equal(trackballConfig.trackball.lockMouse, true);
  assert.equal(trackballConfig.requiresNightly, true);
  assert.equal(trackballConfig.defaultOptions['controller-port-device-p2'], '773');
  assert.equal(trackballConfig.defaultOptions.lockMouse, 'enabled');
  assert.equal(trackballConfig.touch.enabled, false);
  assert.ok(hasKey(trackballConfig.controls[1], 'j'));
  assert.equal(trackballConfig.controls[1][2].value, '6');
  assert.equal(trackballConfig.controls[1][3].value, '2');
  assert.equal(trackballConfig.controls[0][0].value2, 'BUTTON_1');
  assert.equal(trackballConfig.controls[0][0].value, '');

  const fourControllers = {
    playerCount: 4,
    players: Array(4).fill({ method: 'gamepad' }),
    keyboardLayout: 'keyboard-default',
  };
  const fourConfig = core.buildLaunchConfig(fourControllers, {
    game: { players: '4' },
    deviceInfo: { hasFinePointer: true, hasTouch: false },
    gamePads: Array.from({ length: 4 }, (_, i) => ({ connected: true, id: `pad ${i}`, mapping: 'standard' })),
  });
  assert.equal(fourConfig.ok, true);
  assert.equal(fourConfig.playerCount, 4);
  assert.deepEqual(fourConfig.warnings, []);
  for (let i = 0; i < 4; i++) {
    assert.ok(fourConfig.controls[i][0].value2);
    assert.equal(fourConfig.controls[i][2].value2, 'SELECT');
  }
  assert.equal(fourConfig.controls[0][24].value, 'f7');
  assert.equal(fourConfig.controls[3][24].value, '');

  const cappedConfig = core.buildLaunchConfig(fourControllers, {
    game: { players: '1' },
    gamePads: Array.from({ length: 4 }, (_, i) => ({ connected: true, id: `pad ${i}`, mapping: 'standard' })),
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
});

console.log('ok - input setup core tests passed');
