import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const controls = require('../controls.cjs');

function entriesByValue(map) {
  const out = new Map();
  for (const [idx, cfg] of Object.entries(map)) {
    const v = String(cfg?.value || '').toLowerCase();
    if (!v) continue;
    if (!out.has(v)) out.set(v, []);
    out.get(v).push(Number(idx));
  }
  return out;
}

function assertNoDuplicateCriticalKeys(presetName, mappingClass) {
  const c = controls.getControlsForPreset(presetName, mappingClass)[0];
  const byValue = entriesByValue(c);
  // These keys must not be double-mapped because they are core gameplay controls.
  const critical = ['1', '5', 'up arrow', 'down arrow', 'left arrow', 'right arrow', 'w', 'a', 's', 'd', 'enter'];
  for (const key of critical) {
    const idxs = byValue.get(key) || [];
    // It's ok if a key is not used in a preset; but if used, only once.
    assert.ok(idxs.length <= 1, `${presetName}/${mappingClass}: key "${key}" mapped to multiple indices: ${idxs.join(',')}`);
  }
}

function testPreset(name, expected, mappingClass = 'fbneo-generic') {
  const c = controls.getControlsForPreset(name, mappingClass);
  assert.ok(c && c[0], `${name}: missing player 0 map`);
  const p = c[0];
  for (const [idx, value] of Object.entries(expected)) {
    assert.equal(String(p[idx]?.value || '').toLowerCase(), String(value).toLowerCase(), `${name}/${mappingClass}: index ${idx} expected ${value}`);
  }
  // must include value2 for standard gamepad buttons
  assert.equal(p[2].value2, 'SELECT', `${name}: select value2`);
  assert.equal(p[3].value2, 'START', `${name}: start value2`);
  assert.equal(p[4].value2, 'DPAD_UP', `${name}: up value2`);
  assertNoDuplicateCriticalKeys(name, mappingClass);
}

// Corrected mapping (logical button 1 = primary action = J/Pad A = EJS index 0 for FBNeo generic).
// This is an intentional correction over the old swapped A/B, X/Y, L/R naming.
testPreset('keyboard-default', {
  2: '5',  // SELECT/Coin
  3: '1',  // START
  4: 'up arrow',
  5: 'down arrow',
  6: 'left arrow',
  7: 'right arrow',
  0: 'j',  // logical 1 -> FBNeo Btn1 (index 0)
  8: 'k',  // logical 2 -> FBNeo Btn2 (index 8)
  1: 'l',  // logical 3 -> FBNeo Btn3 (index 1)
  9: 'u',  // logical 4 -> FBNeo Btn4 (index 9)
  11:'i',  // logical 5 -> FBNeo Btn5 (index 11)
  10:'o',  // logical 6 -> FBNeo Btn6 (index 10)
});

testPreset('keyboard-arrows', {
  2: '5',
  3: '1',
  4: 'up arrow',
  5: 'down arrow',
  6: 'left arrow',
  7: 'right arrow',
  0: 'z',
  8: 'x',
  1: 'c',
  9: 'a',
  11:'s',
  10:'d',
});

testPreset('keyboard-wasd', {
  2: '5',
  3: '1',
  4: 'w',
  5: 's',
  6: 'a',
  7: 'd',
  0: 'j',
  8: 'k',
  1: 'l',
  9: 'u',
  11:'i',
  10:'o',
});

testPreset('gamepad', {
  2: '5', // keyboard fallback still matches
  3: '1',
  4: 'up arrow',
  0: 'j',
  8: 'k',
});

// Street Fighter mapping class (FBNeo 3xPunch/3xKick layout).
testPreset('keyboard-default', {
  1: 'j',  // logical 1 (LP) -> index 1 (Y)
  9: 'k',  // logical 2 (MP) -> index 9 (X)
  10:'l',  // logical 3 (HP) -> index 10 (L1)
  0: 'u',  // logical 4 (LK) -> index 0 (B)
  8: 'i',  // logical 5 (MK) -> index 8 (A)
  11:'o',  // logical 6 (HK) -> index 11 (R1)
  2: '5',
  3: '1',
}, 'fbneo-street-fighter');

testPreset('keyboard-arrows', {
  1: 'z',
  9: 'x',
  10:'c',
  0: 'a',
  8: 's',
  11:'d',
}, 'fbneo-street-fighter');

// Ensure quick-state defaults were moved off 1/2/3 so they don't conflict with start/coin.
for (const name of controls.PRESETS) {
  for (const cls of ['fbneo-generic', 'fbneo-street-fighter']) {
    const p = controls.getControlsForPreset(name, cls)[0];
    assert.notEqual(String(p[24].value).toLowerCase(), '1', `${name}/${cls}: quick save must not be '1'`);
    assert.notEqual(String(p[25].value).toLowerCase(), '2', `${name}/${cls}: quick load must not be '2'`);
    assert.notEqual(String(p[26].value).toLowerCase(), '3', `${name}/${cls}: change state slot must not be '3'`);
  }
}

// Coin/start are the reported mismatch; be explicit.
for (const name of ['keyboard-default', 'keyboard-arrows', 'keyboard-wasd', 'gamepad']) {
  for (const cls of ['fbneo-generic', 'fbneo-street-fighter', 'mame-classic']) {
    const p = controls.getControlsForPreset(name, cls)[0];
    assert.equal(p[2].value, '5', `${name}/${cls}: coin/select should be key 5`);
    assert.equal(p[3].value, '1', `${name}/${cls}: start should be key 1`);
  }
}

// Mapping class tables / buildActionBindings
const sfBindings = controls.buildActionBindings({
  mappingClass: 'fbneo-street-fighter',
  presetName: 'keyboard-default',
  labels: ['Light Punch','Middle Punch','Heavy Punch','Light Kick','Middle Kick','Heavy Kick'],
  buttons: 6,
});
assert.deepEqual(sfBindings.map(b => b.ejsIndex), [1,9,10,0,8,11]);
assert.deepEqual(sfBindings.map(b => b.key), ['j','k','l','u','i','o']);
assert.deepEqual(sfBindings.map(b => b.padLabel), ['A','B','X','Y','L1','R1']);
assert.deepEqual(sfBindings.map(b => b.label), ['Light Punch','Middle Punch','Heavy Punch','Light Kick','Middle Kick','Heavy Kick']);

const g1944 = controls.buildActionBindings({ mappingClass: 'fbneo-generic', presetName: 'keyboard-default', labels: ['Fire','Bomb'], buttons: 2 });
assert.deepEqual(g1944.map(b => b.ejsIndex), [0,8]);
assert.deepEqual(g1944.map(b => b.key), ['j','k']);
assert.deepEqual(g1944.map(b => b.padLabel), ['A','B']);

const mame6 = controls.buildActionBindings({ mappingClass: 'mame-classic', presetName: 'keyboard-default', labels: ['B1','B2','B3','B4','B5','B6'], buttons: 6 });
assert.deepEqual(mame6.map(b => b.ejsIndex), [0,8,1,9,10,11]);

// Every non-empty keyboard binding must be unique per preset/class, not just the
// short critical-key list above. This catches action/stick collisions.
for (const name of controls.PRESETS) {
  for (const cls of controls.MAPPING_CLASSES) {
    const p = controls.getControlsForPreset(name, cls)[0];
    const byValue = entriesByValue(p);
    for (const [key, idxs] of byValue) {
      assert.ok(idxs.length === 1, `${name}/${cls}: key "${key}" is mapped to multiple controls: ${idxs.join(',')}`);
    }
  }
}

// Fast-forward/rewind/slow-motion controls are intentionally left to EmulatorJS.
for (const name of controls.PRESETS) {
  const p = controls.getControlsForPreset(name, 'fbneo-generic')[0];
  for (const idx of [27, 28, 29]) {
    assert.ok(!p[idx] || !p[idx].value, `${name}: index ${idx} should be empty`);
  }
  assert.equal(String(p[24].value).toLowerCase(), 'f7', `${name}: quick save should be f7`);
  assert.equal(String(p[25].value).toLowerCase(), 'f8', `${name}: quick load should be f8`);
  assert.equal(String(p[26].value).toLowerCase(), 'f9', `${name}: state slot should be f9`);
  for (const idx of [20, 21, 22, 23]) {
    assert.equal(String(p[idx].value || ''), '', `${name}: right-stick index ${idx} should have no keyboard key`);
  }
}

// UI metadata stays aligned with the mapping.
assert.equal(controls.getPresetMeta('keyboard-default').label, 'Arrows + JKL');
assert.deepEqual(controls.getActionKeys('keyboard-arrows'), ['z','x','c','a','s','d']);
assert.deepEqual(controls.getActionKeys('keyboard-wasd'), ['j','k','l','u','i','o']);
const wasdVisual = controls.getKeyboardVisualMap('keyboard-wasd');
assert.equal(wasdVisual.KeyW, 'Up');
assert.equal(wasdVisual.KeyJ, 'B1');
assert.equal(wasdVisual.Digit5, 'Coin');
assert.deepEqual(controls.getKeyboardVisualMap('gamepad'), {});
assert.deepEqual(controls.getActionKeys('keyboard-companion-wasd'), ['q','e','r','v','b','n']);
assert.equal(controls.getActionKeys('keyboard-companion-arrows')[1], 'e');
assert.deepEqual(controls.getActionKeys('keyboard-companion-ijkl'), ['q','e','r','u','o','p']);
assert.deepEqual(controls.getMovementKeys('keyboard-companion-wasd').map((k) => k.key), ['w','a','s','d']);
assert.deepEqual(controls.getMovementKeys('keyboard-companion-arrows').map((k) => k.key), ['up arrow', 'left arrow', 'down arrow', 'right arrow']);
assert.deepEqual(controls.getMovementKeys('keyboard-companion-ijkl').map((k) => k.key), ['i', 'j', 'k', 'l']);
assert.equal(controls.getKeyboardVisualMap('keyboard-companion-wasd').KeyQ, 'B1');
assert.equal(controls.getKeyboardVisualMap('keyboard-companion-arrows').ArrowUp, 'Up');
assert.equal(controls.getKeyboardVisualMap('keyboard-companion-ijkl').KeyI, 'Up');
assert.deepEqual(controls.getActionKeys('keyboard-trackball'), ['f1','f2','f3','f4','f5','f6']);
assert.deepEqual(controls.getMovementKeys('keyboard-trackball'), []);
assert.equal(controls.normalizeEventKey('ArrowUp'), 'up arrow');
assert.equal(controls.normalizeEventKey(' '), 'space');
assert.equal(controls.codeToKey('Digit5'), '5');
assert.equal(controls.codeToKey('KeyW'), 'w');

// Storage must never throw, even in private/quota/disabled contexts.
assert.equal(controls.readStoredPreset(null), 'gamepad');
assert.equal(controls.readStoredPreset({ getItem() { throw new Error('blocked'); } }), 'gamepad');
assert.equal(controls.writeStoredPreset({ setItem() { throw new Error('quota'); } }, 'keyboard-wasd'), false);
const fakeStorage = {
  value: null,
  getItem() { return this.value; },
  setItem(k, v) { this.value = v; },
};
assert.equal(controls.writeStoredPreset(fakeStorage, 'keyboard-arrows'), true);
assert.equal(fakeStorage.value, 'keyboard-arrows');
assert.equal(controls.readStoredPreset(fakeStorage), 'keyboard-arrows');

// If persistence fails, the in-memory choice must not be overwritten by the
// stale value that is still in localStorage.
const stuckStorage = {
  getItem() { return 'gamepad'; },
  setItem() { throw new Error('quota'); },
};
assert.equal(controls.writeStoredPreset(stuckStorage, 'keyboard-wasd'), false);
assert.equal(controls.readStoredPreset(stuckStorage), 'keyboard-wasd');

console.log('ok - controls presets tests passed');
