import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const touch = require('../touch-controls.cjs');

// Mirror EmulatorJS's own validation rules for VirtualGamepadSettings.
function validateEjsSettings(settings) {
  assert.ok(Array.isArray(settings) && settings.length > 0, 'settings must be a non-empty array');
  const ids = new Set();
  for (const item of settings) {
    assert.ok(item && typeof item === 'object');
    assert.ok(item.type, 'entry needs a type');
    assert.ok(item.location, 'entry needs a location');
    if (item.type === 'zone' || item.type === 'dpad') {
      assert.ok(Array.isArray(item.inputValues) && item.inputValues.length === 4, `${item.type} needs 4 inputValues`);
      assert.ok(item.inputValues.every((v) => Number.isInteger(v) && v >= 0));
    } else if (item.type === 'button') {
      assert.ok(item.id !== undefined && String(item.id).length > 0, 'button needs id');
      assert.ok(item.input_value !== undefined && String(item.input_value).length > 0, 'button needs input_value');
      assert.ok(typeof item.text === 'string' && item.text.length > 0, 'button needs text');
      assert.ok(item.left !== undefined || item.top !== undefined || item.location === 'center');
    }
    if (item.id) {
      assert.ok(!ids.has(item.id), `duplicate id ${item.id}`);
      ids.add(item.id);
    }
  }
}

function find(settings, pred) { return settings.filter(pred); }

// 1. Pac-Man: 0 buttons, 4-way joystick -> dpad + Coin/Start only.
{
  const p = touch.getPreset({ mappingClass: 'fbneo-generic', buttons: 0, primaryControl: 'joystick' });
  assert.equal(p.id, 'stick-0');
  assert.equal(p.buttons, 0);
  validateEjsSettings(p.settings);
  const dpad = find(p.settings, (s) => s.type === 'dpad');
  assert.equal(dpad.length, 1);
  assert.deepEqual(dpad[0].inputValues, [4, 5, 6, 7]);
  assert.equal(find(p.settings, (s) => s.type === 'button').length, 2);
  assert.ok(p.settings.find((s) => s.id === 'coin' && s.input_value === 2));
  assert.ok(p.settings.find((s) => s.id === 'start' && s.input_value === 3));
  console.log('ok - pacman touch preset (dpad + coin/start)');
}

// 2. 1944: 2 buttons -> stick-2 with mapping class input values.
{
  const p = touch.getPreset({ mappingClass: 'fbneo-generic', buttons: 2, primaryControl: 'joystick', labels: ['Fire', 'Bomb'] });
  assert.equal(p.id, 'stick-2');
  validateEjsSettings(p.settings);
  const buttons = find(p.settings, (s) => s.type === 'button' && s.id.startsWith('b'));
  assert.equal(buttons.length, 2);
  assert.deepEqual(buttons.map((b) => b.input_value), [0, 8]);
  assert.deepEqual(buttons.map((b) => b.text), ['Fire', 'Bomb']);
  console.log('ok - 1944 touch preset (dpad + 2 buttons)');
}

// 3. 3-button shmup -> stick-3.
{
  const p = touch.getPreset({ mappingClass: 'fbneo-generic', buttons: 3, primaryControl: 'joystick' });
  assert.equal(p.id, 'stick-3');
  validateEjsSettings(p.settings);
  const buttons = find(p.settings, (s) => s.type === 'button' && s.id.startsWith('b'));
  assert.deepEqual(buttons.map((b) => b.input_value), [0, 8, 1]);
  console.log('ok - 3-button touch preset');
}

// 4. Street Fighter: 6 buttons, street-fighter mapping class -> six layout with labels.
{
  const p = touch.getPreset({
    mappingClass: 'fbneo-street-fighter',
    buttons: 6,
    primaryControl: 'joystick',
    labels: ['Light Punch', 'Middle Punch', 'Heavy Punch', 'Light Kick', 'Middle Kick', 'Heavy Kick'],
  });
  assert.equal(p.id, 'six');
  assert.equal(p.buttons, 6);
  validateEjsSettings(p.settings);
  const buttons = find(p.settings, (s) => s.type === 'button' && s.id.startsWith('b'));
  assert.equal(buttons.length, 6);
  assert.deepEqual(buttons.map((b) => b.input_value), [1, 9, 10, 0, 8, 11]);
  assert.deepEqual(buttons.map((b) => b.text), ['LP', 'MP', 'HP', 'LK', 'MK', 'HK']);
  assert.equal(find(p.settings, (s) => s.type === 'dpad').length, 1);
  console.log('ok - street fighter six-button touch preset');
}

// 5. Trackball game -> analog zone + buttons + coin/start.
{
  const p = touch.getPreset({ mappingClass: 'fbneo-generic', buttons: 1, primaryControl: 'trackball', labels: ['Fire'] });
  assert.equal(p.id, 'trackball');
  assert.equal(p.kind, 'zone');
  validateEjsSettings(p.settings);
  const zone = find(p.settings, (s) => s.type === 'zone');
  assert.equal(zone.length, 1);
  assert.equal(zone[0].joystickInput, true);
  assert.deepEqual(zone[0].inputValues, [16, 17, 18, 19]);
  assert.equal(find(p.settings, (s) => s.type === 'dpad').length, 0);
  const buttons = find(p.settings, (s) => s.type === 'button' && s.id.startsWith('b'));
  assert.equal(buttons.length, 1);
  assert.equal(buttons[0].input_value, 0);
  console.log('ok - trackball touch preset (analog zone)');
}

// 6. Dial/paddle also use the analog zone layout.
for (const control of ['dial', 'paddle', 'pedal', 'mouse']) {
  const p = touch.getPreset({ mappingClass: 'fbneo-generic', buttons: 1, primaryControl: control });
  assert.equal(p.id, 'trackball', `${control} should use trackball preset`);
  validateEjsSettings(p.settings);
}
console.log('ok - dial/paddle/pedal/mouse use analog touch layout');

// 7. Unknown metadata falls back to 4 buttons, still valid.
{
  const p = touch.getPreset({ mappingClass: 'fbneo-generic', buttons: null, primaryControl: 'unknown' });
  assert.equal(p.id, 'stick-4');
  validateEjsSettings(p.settings);
  const buttons = find(p.settings, (s) => s.type === 'button' && s.id.startsWith('b'));
  assert.equal(buttons.length, 4);
  assert.deepEqual(buttons.map((b) => b.input_value), [0, 8, 1, 9]);
  console.log('ok - unknown metadata falls back to 4-button touch preset');
}

// 8. 9-button game caps the touch layout at 6 buttons (six layout).
{
  const p = touch.getPreset({ mappingClass: 'fbneo-generic', buttons: 9, primaryControl: 'only_buttons' });
  assert.equal(p.id, 'six');
  assert.equal(p.buttons, 6);
  validateEjsSettings(p.settings);
  console.log('ok - 9-button game caps at 6 touch buttons');
}

// 9. No button positions use left/top 0 (EmulatorJS skips falsy offsets).
{
  for (const buttons of [0, 1, 2, 3, 4, 6]) {
    const p = touch.getPreset({ mappingClass: 'fbneo-generic', buttons, primaryControl: 'joystick' });
    for (const b of find(p.settings, (s) => s.type === 'button' && s.id.startsWith('b'))) {
      assert.ok(b.left !== 0 && b.top !== 0, `button ${b.id} uses falsy offset`);
    }
  }
  console.log('ok - button offsets avoid falsy 0');
}

console.log('ok - touch controls tests passed');
