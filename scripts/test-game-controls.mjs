import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const core = require('../game-controls-core.cjs');

function test(name, fn) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (e) { console.error(`FAIL - ${name}`); throw e; }
}

test('parseControlTypes parses joystick ways and multi-control', () => {
  const t = core.parseControlTypes('joystick (8-way),joystick (8-way)');
  assert.equal(t.length, 1);
  assert.equal(t[0].type, 'joystick');
  assert.equal(t[0].detail, '8-way');
  const t2 = core.parseControlTypes('paddle,pedal');
  assert.deepEqual(t2.map(x => x.type), ['paddle','pedal']);
});

test('parseLabels parses P1 button labels with colons', () => {
  const labels = core.parseLabels('P1_BUTTON1:Red:Fire;P1_BUTTON2:Blue:Bomb;P1_BUTTON3:Green:Use:Extra');
  assert.equal(labels[0].label, 'Fire');
  assert.equal(labels[1].label, 'Bomb');
  assert.equal(labels[2].label, 'Use:Extra');
});

test('normalizeAdbResult builds sf2ce street fighter mapping class', () => {
  const r = core.normalizeAdbResult({
    game_name: 'sf2ce',
    input_players: '2',
    input_buttons: '6',
    input_controls: 'joystick (8-way)',
    buttons_colors: 'P1_BUTTON1:Red:Light Punch;P1_BUTTON2:White:Middle Punch;P1_BUTTON3:Blue:Heavy Punch;P1_BUTTON4:Red:Light Kick;P1_BUTTON5:White:Middle Kick;P1_BUTTON6:Blue:Heavy Kick',
  });
  assert.equal(r.id, 'sf2ce');
  assert.equal(r.buttons, 6);
  assert.equal(r.primaryControl, 'joystick');
  assert.equal(r.mappingClass, 'fbneo-street-fighter');
  assert.equal(r.ways, 8);
  assert.deepEqual(r.labels.slice(0,6), ['Light Punch','Middle Punch','Heavy Punch','Light Kick','Middle Kick','Heavy Kick']);
});

test('normalizeAdbResult handles only_buttons 9 (mole)', () => {
  const r = core.normalizeAdbResult({
    game_name: 'mole', input_buttons: '9', input_controls: 'only_buttons', buttons_colors: ''
  });
  assert.equal(r.buttons, 9);
  assert.equal(r.primaryControl, 'only_buttons');
  assert.equal(r.mappingClass, 'fbneo-generic');
});

test('normalizeAdbResult handles missing controls as null/unknown', () => {
  const r = core.normalizeAdbResult({ game_name: 'foo' });
  assert.equal(r.buttons, null);
  assert.equal(r.primaryControl, 'unknown');
});

test('primary control overrides', () => {
  assert.equal(core.pickPrimaryControl([{type:'trackball',detail:''},{type:'joystick',detail:'8-way'}], 'centiped'), 'trackball');
  assert.equal(core.pickPrimaryControl([{type:'paddle',detail:''},{type:'pedal',detail:''}], 'outrun'), 'pedal');
  assert.equal(core.pickPrimaryControl([{type:'lightgun',detail:''}], 'opwolf'), 'lightgun');
  assert.equal(core.pickPrimaryControl([{type:'joystick',detail:'8-way'},{type:'dial',detail:''}], 'ikari'), 'joystick');
});

test('buildDisplayModel unknown state has no count/empty labels', () => {
  const model = core.buildDisplayModel({ game: { id: 'unknown', title: 'Unknown' }, controlsEntry: null, presetName: 'gamepad' });
  assert.equal(model.state, 'unknown');
  assert.equal(model.buttons, null);
  assert.deepEqual(model.actionBindings, []);
  assert.ok(model.badges.some(b => /not verified/i.test(b.text)));
  assert.ok(model.notes.some(n => /unavailable/i.test(n)));
});

test('buildDisplayModel zero buttons is distinct', () => {
  const entry = { id:'pacman', buttons:0, players:2, controlTypes:[{type:'joystick',detail:'4-way'}], primaryControl:'joystick', ways:4, labels:[], mappingClass:'fbneo-generic', confidence:'high', labelsSource:'curated' };
  const model = core.buildDisplayModel({ game:{id:'pacman',title:'Pac-Man'}, controlsEntry: entry, presetName:'keyboard-default' });
  assert.equal(model.state, 'zero');
  assert.equal(model.buttons, 0);
  assert.ok(model.badges.some(b => /No action buttons/i.test(b.text)));
});

test('buildDisplayModel generic labels state', () => {
  const entry = { id:'mole', buttons:3, players:1, controlTypes:[{type:'only_buttons',detail:''}], primaryControl:'only_buttons', ways:null, labels:[], mappingClass:'fbneo-generic', confidence:'medium', labelsSource:'none' };
  const model = core.buildDisplayModel({ game:{id:'mole',title:'Mole'}, controlsEntry: entry, presetName:'keyboard-default' });
  assert.equal(model.state, 'generic-labels');
  assert.equal(model.actionBindings.length, 3);
  assert.equal(model.actionBindings[0].label, 'Button 1');
  assert.equal(model.actionBindings[0].shortLabel, 'B1');
});

test('buildDisplayModel sf2ce exact bindings', () => {
  const entry = { id:'sf2ce', buttons:6, players:2, controlTypes:[{type:'joystick',detail:'8-way'}], primaryControl:'joystick', ways:8,
    labels:['Light Punch','Middle Punch','Heavy Punch','Light Kick','Middle Kick','Heavy Kick'], mappingClass:'fbneo-street-fighter', confidence:'high', labelsSource:'curated' };
  const model = core.buildDisplayModel({ game:{id:'sf2ce',title:'SF2CE'}, controlsEntry: entry, presetName:'keyboard-default' });
  assert.equal(model.state, 'known');
  assert.equal(model.mappingClass, 'fbneo-street-fighter');
  assert.deepEqual(model.actionBindings.map(b=>b.key), ['j','k','l','u','i','o']);
  assert.deepEqual(model.actionBindings.map(b=>b.padLabel), ['A','B','X','Y','L1','R1']);
  assert.deepEqual(model.actionBindings.map(b=>b.ejsIndex), [1,9,10,0,8,11]);
  assert.deepEqual(model.movement.directions, { up:'↑', down:'↓', left:'←', right:'→' });
  assert.equal(model.movement.input, 'key');
  assert.deepEqual(model.actionBindings.map(b => b.shortLabel), ['LP','MP','HP','LK','MK','HK']);
});

test('buildDisplayModel 1944 generic', () => {
  const entry = { id:'1944', buttons:2, players:2, controlTypes:[{type:'joystick',detail:'8-way'}], primaryControl:'joystick', ways:8,
    labels:['Fire','Bomb'], mappingClass:'fbneo-generic', confidence:'high', labelsSource:'curated' };
  const model = core.buildDisplayModel({ game:{id:'1944',title:'1944'}, controlsEntry: entry, presetName:'keyboard-default' });
  assert.deepEqual(model.actionBindings.map(b=>b.key), ['j','k']);
  assert.deepEqual(model.actionBindings.map(b=>b.padLabel), ['A','B']);
  assert.deepEqual(model.actionBindings.map(b=>b.ejsIndex), [0,8]);
  assert.equal(model.movement.directions.up, '↑');
  const wasd = core.buildDisplayModel({ game:{id:'1944',title:'1944'}, controlsEntry: entry, presetName:'keyboard-wasd' });
  assert.deepEqual(wasd.movement.directions, { up:'W', left:'A', down:'S', right:'D' });
  assert.equal(wasd.movement.input, 'key');
  const pad = core.buildDisplayModel({ game:{id:'1944',title:'1944'}, controlsEntry: entry, presetName:'gamepad' });
  assert.equal(pad.movement.input, 'pad');
});

test('buildDisplayModel shows extra bindings for 9 buttons', () => {
  const entry = { id:'mole', buttons:9, players:1, controlTypes:[{type:'only_buttons',detail:''}], primaryControl:'only_buttons', ways:null,
    labels:['B1','B2','B3','B4','B5','B6','B7','B8','B9'], mappingClass:'fbneo-generic', confidence:'medium', labelsSource:'curated' };
  const model = core.buildDisplayModel({ game:{id:'mole',title:'Mole'}, controlsEntry: entry, presetName:'keyboard-default' });
  assert.equal(model.actionBindings.length, 9);
  assert.equal(model.extraBindings.length, 3);
  assert.equal(model.sockets.length, 6);
});

console.log('ok - game-controls-core tests passed');
