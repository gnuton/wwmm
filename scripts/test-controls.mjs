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

function assertNoDuplicateCriticalKeys(presetName) {
  const c = controls.getControlsForPreset(presetName)[0];
  const byValue = entriesByValue(c);
  // These keys must not be double-mapped because they are core gameplay controls.
  const critical = ['1', '5', 'up arrow', 'down arrow', 'left arrow', 'right arrow', 'w', 'a', 's', 'd', 'enter'];
  for (const key of critical) {
    const idxs = byValue.get(key) || [];
    // It's ok if a key is not used in a preset; but if used, only once.
    assert.ok(idxs.length <= 1, `${presetName}: key "${key}" mapped to multiple indices: ${idxs.join(',')}`);
  }
}

function testPreset(name, expected) {
  const c = controls.getControlsForPreset(name);
  assert.ok(c && c[0], `${name}: missing player 0 map`);
  const p = c[0];
  for (const [idx, value] of Object.entries(expected)) {
    assert.equal(String(p[idx]?.value || '').toLowerCase(), String(value).toLowerCase(), `${name}: index ${idx} expected ${value}`);
  }
  // must include value2 for standard gamepad buttons
  assert.equal(p[2].value2, 'SELECT', `${name}: select value2`);
  assert.equal(p[3].value2, 'START', `${name}: start value2`);
  assert.equal(p[4].value2, 'DPAD_UP', `${name}: up value2`);
  assertNoDuplicateCriticalKeys(name);
}

// The reported bug: UI showed coin=5/start=1 but emulator used v/enter (EJS defaults).
// Verify presets now actually set coin/start to 5/1.
testPreset('keyboard-default', {
  2: '5',  // SELECT/Coin
  3: '1',  // START
  4: 'up arrow',
  5: 'down arrow',
  6: 'left arrow',
  7: 'right arrow',
  8: 'j',
  0: 'k',
  9: 'l',
  1: 'u',
  10: 'i',
  11: 'o',
});

testPreset('keyboard-arrows', {
  2: '5',
  3: '1',
  4: 'up arrow',
  5: 'down arrow',
  6: 'left arrow',
  7: 'right arrow',
  8: 'z',
  0: 'x',
  9: 'c',
  1: 'a',
  10: 's',
  11: 'd',
});

testPreset('keyboard-wasd', {
  2: '5',
  3: '1',
  4: 'w',
  5: 's',
  6: 'a',
  7: 'd',
  8: 'j',
  0: 'k',
  9: 'l',
  1: 'u',
  10: 'i',
  11: 'o',
});

testPreset('gamepad', {
  2: '5', // keyboard fallback still matches
  3: '1',
  4: 'up arrow',
});

// Ensure quick-state defaults were moved off 1/2/3 so they don't conflict with start/coin.
for (const name of controls.PRESETS) {
  const p = controls.getControlsForPreset(name)[0];
  assert.notEqual(String(p[24].value).toLowerCase(), '1', `${name}: quick save must not be '1'`);
  assert.notEqual(String(p[25].value).toLowerCase(), '2', `${name}: quick load must not be '2'`);
  assert.notEqual(String(p[26].value).toLowerCase(), '3', `${name}: change state slot must not be '3'`);
}

// Coin/start are the reported mismatch; be explicit.
for (const name of ['keyboard-default', 'keyboard-arrows', 'keyboard-wasd', 'gamepad']) {
  const p = controls.getControlsForPreset(name)[0];
  assert.equal(p[2].value, '5', `${name}: coin/select should be key 5`);
  assert.equal(p[3].value, '1', `${name}: start should be key 1`);
}

console.log('ok - controls presets tests passed');
