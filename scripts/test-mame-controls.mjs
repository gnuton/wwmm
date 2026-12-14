import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createRequire } from 'node:module';
import { readMameXml, resolveMachine } from './mame-controls.mjs';

const require = createRequire(import.meta.url);
const core = require('../game-controls-core.cjs');

const xml = `<?xml version="1.0"?>
<mame build="0.285 (test)">
  <machine name="sf2" sourcefile="cps1.cpp">
    <input players="2" coins="2">
      <control type="joy" player="1" buttons="6" ways="8"/>
      <control type="joy" player="2" buttons="6" ways="8"/>
    </input>
  </machine>
  <machine name="sf2ce" cloneof="sf2" sourcefile="cps1.cpp">
    <input players="2" coins="2"/>
  </machine>
  <machine name="88games">
    <input players="4" coins="2">
      <control type="only_buttons" player="1" buttons="3"/>
    </input>
  </machine>
</mame>`;

const { build, machines } = await readMameXml(Readable.from([xml]));
assert.equal(build, '0.285 (test)');
assert.equal(machines.size, 3);
assert.equal(machines.get('sf2').controls.length, 2);

const sf2ce = resolveMachine(machines, 'sf2ce');
assert.equal(sf2ce.controls.length, 2, 'clone inherits parent controls');
const model = core.normalizeMameResult(sf2ce, 'sf2ce');
assert.equal(model.buttons, 6);
assert.equal(model.players, 2);
assert.equal(model.primaryControl, 'joystick');
assert.equal(model.ways, 8);
assert.deepEqual(model.controlTypes, [{ type: 'joystick', detail: '8-way' }]);
assert.equal(model.labelsSource, 'none');
assert.equal(model.source, 'mame');

const onlyButtons = core.normalizeMameResult(resolveMachine(machines, '88games'), '88games');
assert.equal(onlyButtons.buttons, 3);
assert.equal(onlyButtons.primaryControl, 'only_buttons');

console.log('ok - mame controls parser tests passed');
