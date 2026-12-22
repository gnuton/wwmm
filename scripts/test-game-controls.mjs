import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const core = require('../game-controls-core.cjs');
const controls = require('../controls.cjs');
const committed = JSON.parse(readFileSync(new URL('../data/game-controls.json', import.meta.url), 'utf8'));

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


test('normalizeMameResult maps MAME control metadata', () => {
  const sf = core.normalizeMameResult({
    name:'sf2ce',
    input:{ players:'2' },
    controls:[
      { type:'joy', player:'1', buttons:'6', ways:'8' },
      { type:'joy', player:'2', buttons:'6', ways:'8' },
    ],
  }, 'sf2ce');
  assert.equal(sf.buttons, 6);
  assert.equal(sf.players, 2);
  assert.equal(sf.primaryControl, 'joystick');
  assert.equal(sf.ways, 8);
  assert.deepEqual(sf.controlTypes, [{ type:'joystick', detail:'8-way' }]);
  assert.equal(sf.labelsSource, 'none');
  assert.equal(sf.source, 'mame');

  const pac = core.normalizeMameResult({ input:{ players:'2' }, controls:[{ type:'joy', player:'1', ways:'4' }] }, 'pacman');
  assert.equal(pac.buttons, 0);
  assert.equal(pac.ways, 4);
  assert.equal(pac.primaryControl, 'joystick');

  const only = core.normalizeMameResult({ input:{ players:'4' }, controls:[{ type:'only_buttons', player:'1', buttons:'3' }] }, '88games');
  assert.equal(only.buttons, 3);
  assert.equal(only.primaryControl, 'only_buttons');

  const dial = core.normalizeMameResult({ input:{ players:'2' }, controls:[{ type:'dial', player:'1', buttons:'2' }] }, 'tempest');
  assert.equal(dial.primaryControl, 'dial');
  assert.equal(dial.buttons, 2);

  const gun = core.normalizeMameResult({ input:{ players:'1' }, controls:[{ type:'lightgun', buttons:'2' }] }, 'opwolf');
  assert.equal(gun.primaryControl, 'lightgun');
  assert.equal(gun.buttons, 2);

  const pedal = core.normalizeMameResult({ input:{ players:'1' }, controls:[{ type:'paddle', buttons:'1' }, { type:'pedal' }] }, 'outrun');
  assert.equal(pedal.primaryControl, 'pedal');
  assert.equal(pedal.buttons, 1);

  const twin = core.normalizeMameResult({ input:{ players:'1' }, controls:[{ type:'doublejoy', ways:'8', ways2:'8' }] }, 'robotron');
  assert.equal(twin.primaryControl, 'joystick');
  assert.deepEqual(twin.controlTypes, [{ type:'joystick', detail:'twin-stick' }]);

  const gamble = core.normalizeMameResult({ input:{ players:'1' }, controls:[{ type:'gambling', buttons:'9' }] }, 'dealer');
  assert.equal(gamble.primaryControl, 'gambling');
  assert.equal(gamble.buttons, 9);
});

test('committed MAME metadata covers the catalog', () => {
  const entries = committed.entries || {};
  assert.equal(Object.keys(entries).length, 1646);
  assert.equal(entries.sf2ce.buttons, 6);
  assert.deepEqual(entries.sf2ce.labels.slice(0, 6), ['Light Punch','Middle Punch','Heavy Punch','Light Kick','Middle Kick','Heavy Kick']);
  assert.equal(entries.pacman.buttons, 0);
  assert.equal(entries['88games'].primaryControl, 'only_buttons');
  assert.equal(entries.galaga.buttons, 1);
  assert.equal(entries.sf2.buttons, 6);
  assert.equal(entries.donight.buttons, 1);
  assert.equal(entries.jojobane.buttons, 6);
  assert.equal(entries.robotron.controlTypes[0].detail, 'twin-stick');
  assert.equal(entries.dealer.primaryControl, 'gambling');
  assert.equal(entries.diamond.buttons, 24);
  assert.equal(entries.bikkuric.primaryControl, 'joystick');
});


test('input helpers normalize keys and resolve model targets', () => {
  assert.equal(core.normalizeKeyEvent({ key:'J', code:'KeyJ' }), 'j');
  assert.equal(core.normalizeKeyEvent({ key:'ArrowUp', code:'ArrowUp' }), 'up arrow');
  assert.equal(core.normalizeKeyEvent({ key:'w', code:'KeyW', ctrlKey:true }), null);
  assert.equal(core.normalizeKeyEvent({ key:'j', code:'KeyJ', repeat:true }), 'j');
  assert.equal(core.normalizeKeyEvent({ key:'j', code:'KeyJ', ctrlKey:true }, { release:true }), 'j');

  const entry = { id:'sf2ce', buttons:6, players:2, controlTypes:[{type:'joystick',detail:'8-way'}], primaryControl:'joystick', ways:8,
    labels:['Light Punch','Middle Punch','Heavy Punch','Light Kick','Middle Kick','Heavy Kick'], mappingClass:'fbneo-street-fighter', confidence:'high', labelsSource:'curated' };
  const sf = core.buildDisplayModel({ game:{id:'sf2ce',title:'SF2CE'}, controlsEntry: entry, presetName:'keyboard-default' });
  const targets = core.getInputTargets(sf);
  assert.equal(targets.directions.get('up arrow'), 'up');
  assert.equal(targets.actions.get('j').buttonNum, 1);
  const arrow = core.resolveKeyInput(sf, { key:'ArrowUp', code:'ArrowUp' });
  assert.equal(arrow.direction, 'up');
  assert.equal(arrow.preventDefault, true);
  const action = core.resolveKeyInput(sf, { key:'j', code:'KeyJ' });
  assert.equal(action.button.buttonNum, 1);
  assert.equal(action.preventDefault, false);

  const wasd = core.buildDisplayModel({ game:{id:'sf2ce',title:'SF2CE'}, controlsEntry: entry, presetName:'keyboard-wasd' });
  assert.equal(core.resolveKeyInput(wasd, { key:'w', code:'KeyW' }).direction, 'up');
});

test('gamepad helpers use standard raw indices', () => {
  const pad = {
    connected: true, mapping: 'standard',
    buttons: Array.from({ length: 16 }, () => ({ pressed:false, value:0 })),
    axes: [0, 0],
  };
  pad.buttons[0] = { pressed:true, value:1 };
  pad.buttons[6] = { pressed:false, value:0.8 };
  pad.buttons[12] = { pressed:true, value:1 };
  pad.axes = [0.6, -0.6];
  const state = core.getGamepadState(pad);
  assert.ok(state.buttons.has('A'));
  assert.ok(state.buttons.has('L2'));
  assert.ok(!state.buttons.has('R2'));
  assert.ok(state.directions.has('up'));
  assert.ok(state.directions.has('right'));
  assert.equal(core.selectGamepad([{ connected:true, mapping:'', id:'x' }, pad]), pad);
  // Virtual TV remotes are skipped; sparse arrays are tolerated.
  const virtualRemote = { connected: true, mapping: '', id: 'webOS Virtual Smart Remote', buttons: [], axes: [] };
  assert.equal(core.selectGamepad([virtualRemote, pad]), pad);
  assert.equal(core.selectGamepad([virtualRemote]), null);
  const sparse = [];
  sparse[1] = pad;
  assert.equal(core.selectGamepad(sparse), pad);
});

test('buildDisplayModel accepts companion and trackball layout ids', () => {
  const entry = { id:'sf2ce', buttons:3, players:2, controlTypes:[{type:'joystick',detail:'8-way'}], primaryControl:'joystick', ways:8,
    labels:['LP','MP','HP'], mappingClass:'fbneo-street-fighter', confidence:'high', labelsSource:'curated' };
  const comp = core.buildDisplayModel({ game:{id:'sf2ce',title:'SF2CE'}, controlsEntry: entry, presetName:'keyboard-companion-wasd' });
  assert.deepEqual(comp.actionBindings.map((b) => b.key), ['q','e','r']);
  assert.equal(comp.movement.input, 'key');
  assert.deepEqual(comp.movement.directions, { up:'W', left:'A', down:'S', right:'D' });
  const ijkl = core.buildDisplayModel({ game:{id:'sf2ce',title:'SF2CE'}, controlsEntry: entry, presetName:'keyboard-companion-ijkl' });
  assert.deepEqual(ijkl.actionBindings.map((b) => b.key), ['q','e','r']);
  assert.deepEqual(ijkl.movement.directions, { up:'I', left:'J', down:'K', right:'L' });
  const tb = core.buildDisplayModel({ game:{id:'sf2ce',title:'SF2CE'}, controlsEntry: entry, presetName:'keyboard-trackball' });
  assert.deepEqual(tb.actionBindings.map((b) => b.key), ['f1','f2','f3']);
  assert.equal(tb.movement.input, 'pointer');
});

test('applyLaunchConfigToModel matches actual per-player EJS controls', () => {
  const entry = { id:'sf2ce', buttons:2, players:2, controlTypes:[{type:'joystick',detail:'8-way'}], primaryControl:'joystick', ways:8,
    labels:['Fire','Bomb'], mappingClass:'fbneo-generic', confidence:'high', labelsSource:'curated' };
  const base = core.buildDisplayModel({ game:{id:'sf2ce',title:'SF2CE'}, controlsEntry: entry, presetName:'keyboard-default' });
  const mkConfig = (method, controlsMap, extra = {}) => ({
    controls: controlsMap,
    mappingClass: 'fbneo-generic',
    playerCount: 1,
    players: [{ player:1, index:0, method }],
    assignments: [{ method }],
    keyboardLayout: 'keyboard-default',
    setup: { playerCount: 1, players: [{ method }], keyboardLayout: 'keyboard-default' },
    trackball: { enabled: false },
    touch: { enabled: false },
    ...extra,
  });

  // Gamepad/touch: gameplay keyboard keys are cleared; pad bindings only.
  const gamepadControls = controls.getControlsForAssignments([{ method:'gamepad' }], { mappingClass:'fbneo-generic', playerCount:1 });
  const pad = core.applyLaunchConfigToModel(base, mkConfig('gamepad', gamepadControls));
  assert.deepEqual(pad.actionBindings.map((b) => b.key), ['', '']);
  assert.deepEqual(pad.actionBindings.map((b) => b.padLabel), ['A', 'B']);
  assert.equal(pad.movement.input, 'pad');
  assert.equal(pad.showPad, true);
  assert.equal(pad.movement.note, 'D-Pad / Left Stick');
  assert.equal(pad.movement.inputLabel, 'D-Pad / Left Stick');
  assert.equal(pad.movement.label, '8-way joystick');
  assert.equal(pad.coinStart.coinKey, '5');
  assert.equal(core.resolveKeyInput(pad, { key:'j', code:'KeyJ' }), null, 'no keyboard gameplay key for gamepad P1');
  assert.equal(core.resolveKeyInput(pad, { key:'ArrowUp', code:'ArrowUp' }), null, 'no keyboard direction key for gamepad P1');

  const touchControls = controls.getControlsForAssignments([{ method:'touch' }], { mappingClass:'fbneo-generic', playerCount:1 });
  const touch = core.applyLaunchConfigToModel(base, mkConfig('touch', touchControls, { touch: { enabled: true, label: 'D-pad + 2 buttons' } }));
  assert.deepEqual(touch.actionBindings.map((b) => b.key), ['', '']);
  assert.deepEqual(touch.actionBindings.map((b) => b.padLabel), ['A', 'B']);
  assert.equal(touch.movement.input, 'touch');
  assert.equal(touch.movement.note, 'On-screen controls');
  assert.equal(touch.showPad, true);
  assert.match(touch.notes.join(' '), /on-screen touch pad/);
  assert.equal(core.resolveKeyInput(touch, { key:'j', code:'KeyJ' }), null);

  // Keyboard WASD uses actual keys and no pad bindings.
  const kbControls = controls.getControlsForAssignments([{ method:'keyboard' }], { mappingClass:'fbneo-generic', keyboardLayout:'keyboard-wasd', playerCount:1 });
  const kb = core.applyLaunchConfigToModel(base, mkConfig('keyboard', kbControls, { keyboardLayout:'keyboard-wasd' }));
  assert.deepEqual(kb.actionBindings.map((b) => b.key), ['j', 'k']);
  assert.deepEqual(kb.actionBindings.map((b) => b.padLabel), ['A', 'B']);
  assert.equal(kb.movement.input, 'key');
  assert.equal(kb.movement.note, 'WASD');
  assert.equal(kb.movement.inputLabel, 'WASD');
  assert.deepEqual(kb.movement.directions, { up:'W', down:'S', left:'A', right:'D' });
  assert.equal(kb.showPad, false);
  assert.equal(core.resolveKeyInput(kb, { key:'w', code:'KeyW' }).direction, 'up');
  assert.equal(core.resolveKeyInput(kb, { key:'j', code:'KeyJ' }).button.buttonNum, 1);

  // Trackball uses F1-F6 fallback keys and pointer movement, never JKL.
  const tbControls = controls.getControlsForAssignments([{ method:'trackball' }], { mappingClass:'fbneo-generic', playerCount:1 });
  const tb = core.applyLaunchConfigToModel(base, mkConfig('trackball', tbControls, { trackball: { enabled: true } }));
  assert.deepEqual(tb.actionBindings.map((b) => b.key), ['f1', 'f2']);
  assert.deepEqual(tb.actionBindings.map((b) => b.padLabel), ['A', 'B']);
  assert.equal(tb.movement.input, 'pointer');
  assert.equal(tb.movement.note, 'Mouse / trackball');
  assert.deepEqual(tb.movement.keys, []);
  assert.equal(tb.showPad, false);
  assert.equal(core.resolveKeyInput(tb, { key:'j', code:'KeyJ' }), null);
  assert.equal(core.resolveKeyInput(tb, { key:'F1', code:'F1' }).button.buttonNum, 1);
  assert.match(tb.notes.join(' '), /Launch setup — P1: Mouse \/ trackball/);

  // Mixed setup notes include every player while bindings stay P1-accurate.
  const mixed = core.applyLaunchConfigToModel(base, Object.assign(mkConfig('keyboard', kbControls, { keyboardLayout:'keyboard-wasd' }), {
    playerCount: 2,
    players: [
      { player:1, index:0, method:'keyboard', layout:'keyboard-wasd' },
      { player:2, index:1, method:'gamepad' },
    ],
    assignments: [{ method:'keyboard' }, { method:'gamepad' }],
  }));
  assert.match(mixed.notes.join(' '), /P1: Keyboard \(WASD \+ JKL\) · P2: Controller/);
  assert.equal(mixed.actionBindings[0].key, 'j');
});

test('launch config movement copy follows actual method and layout (failed-save mismatches too)', () => {
  const joystickEntry = { id:'1944', buttons:2, players:2, controlTypes:[{type:'joystick',detail:'8-way'}], primaryControl:'joystick', ways:8,
    labels:['Fire','Bomb'], mappingClass:'fbneo-generic', confidence:'high', labelsSource:'curated' };
  const baseGamepad = core.buildDisplayModel({ game:{id:'1944',title:'1944'}, controlsEntry: joystickEntry, presetName:'gamepad' });
  assert.equal(baseGamepad.movement.note, 'D-Pad / Left Stick');
  const mkConfig = (method, controlsMap, extra = {}) => Object.assign({
    controls: controlsMap,
    mappingClass: 'fbneo-generic',
    playerCount: 1,
    players: [{ player:1, index:0, method }],
    assignments: [{ method }],
    keyboardLayout: 'keyboard-default',
    setup: { playerCount: 1, players: [{ method }], keyboardLayout: 'keyboard-default' },
    trackball: { enabled: false },
    touch: { enabled: false },
  }, extra);

  // Blocked-save keyboard WASD on a card base built from stale gamepad preset.
  const wasdControls = controls.getControlsForAssignments([{ method:'keyboard' }], { mappingClass:'fbneo-generic', keyboardLayout:'keyboard-wasd', playerCount:1 });
  const wasd = core.applyLaunchConfigToModel(baseGamepad, mkConfig('keyboard', wasdControls, { keyboardLayout:'keyboard-wasd' }));
  assert.equal(wasd.movement.note, 'WASD');
  assert.equal(wasd.movement.inputLabel, 'WASD');
  assert.match(wasd.movement.label, /joystick/i);
  assert.ok(!/D-Pad|Left Stick|Arrow keys/.test(wasd.movement.note));

  // Keyboard arrows and companion labels.
  const arrowsControls = controls.getControlsForAssignments([{ method:'keyboard' }], { mappingClass:'fbneo-generic', keyboardLayout:'keyboard-default', playerCount:1 });
  const arrows = core.applyLaunchConfigToModel(baseGamepad, mkConfig('keyboard', arrowsControls, { keyboardLayout:'keyboard-default' }));
  assert.equal(arrows.movement.note, 'Arrow keys');
  assert.equal(core.launchMovementLabel('keyboard', 'keyboard-companion-wasd'), 'WASD (companion)');
  assert.equal(core.launchMovementLabel('keyboard', 'keyboard-companion-arrows'), 'Arrow keys (companion)');
  assert.equal(core.launchMovementLabel('keyboard', 'keyboard-companion-ijkl'), 'IJKL (companion)');

  // Blocked-save gamepad on a card base built from stale keyboard preset.
  const baseKeyboard = core.buildDisplayModel({ game:{id:'1944',title:'1944'}, controlsEntry: joystickEntry, presetName:'keyboard-wasd' });
  assert.equal(baseKeyboard.movement.note, 'WASD');
  const padControls = controls.getControlsForAssignments([{ method:'gamepad' }], { mappingClass:'fbneo-generic', playerCount:1 });
  const stalePad = core.applyLaunchConfigToModel(baseKeyboard, mkConfig('gamepad', padControls));
  assert.equal(stalePad.movement.note, 'D-Pad / Left Stick');
  assert.ok(!/WASD|Arrow keys/.test(stalePad.movement.note));

  // Trackball on a dial/paddle/pedal-style base must show pointer movement copy.
  const dialEntry = { id:'dialgame', buttons:2, players:2, controlTypes:[{type:'dial',detail:''}], primaryControl:'dial', ways:null,
    labels:['Fire','Bomb'], mappingClass:'fbneo-generic', confidence:'high', labelsSource:'curated' };
  const baseDial = core.buildDisplayModel({ game:{id:'dialgame',title:'Dial Game'}, controlsEntry: dialEntry, presetName:'gamepad' });
  assert.equal(baseDial.movement.label, 'Dial / spinner');
  assert.equal(baseDial.movement.note, 'D-Pad / Left Stick (analog recommended)');
  const tbControls = controls.getControlsForAssignments([{ method:'trackball' }], { mappingClass:'fbneo-generic', playerCount:1 });
  const dialTb = core.applyLaunchConfigToModel(baseDial, mkConfig('trackball', tbControls, { trackball: { enabled: true } }));
  assert.equal(dialTb.movement.note, 'Mouse / trackball (analog recommended)');
  assert.equal(dialTb.movement.inputLabel, 'Mouse / trackball');
  assert.ok(!/D-Pad|Left Stick/i.test(dialTb.movement.note));
  const touchControls = controls.getControlsForAssignments([{ method:'touch' }], { mappingClass:'fbneo-generic', playerCount:1 });
  const dialTouch = core.applyLaunchConfigToModel(baseDial, mkConfig('touch', touchControls, { touch: { enabled: true } }));
  assert.equal(dialTouch.movement.note, 'On-screen controls (analog recommended)');
  assert.ok(!/D-Pad|Left Stick/i.test(dialTouch.movement.note));
});

console.log('ok - game-controls-core tests passed');
