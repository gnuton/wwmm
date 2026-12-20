import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const PlatformRegistry = require('../platform-registry.cjs');

const rawCommitted = JSON.parse(readFileSync(new URL('../platforms.json', import.meta.url), 'utf8'));
const cloneRaw = () => JSON.parse(JSON.stringify(rawCommitted));

assert.equal(PlatformRegistry.SCHEMA_VERSION, 1);
assert.equal(PlatformRegistry.getCurrent(), null);
assert.throws(() => PlatformRegistry.resolveGame({ id: 'sf2', platform: 'mame' }), /no platform registry loaded/i);

const committed = PlatformRegistry.create(rawCommitted);
assert.ok(committed.has('mame'));
assert.ok(committed.has('arcade'));
assert.ok(committed.has(' MAME '));
assert.equal(committed.has('unknown'), false);
assert.equal(committed.get('mame').id, 'mame');
assert.equal(committed.get('arcade').id, 'mame');
assert.equal(committed.get('unknown'), null);
assert.deepEqual(committed.get('mame'), {
  id: 'mame',
  label: 'Arcade / MAME',
  shortLabel: 'Arcade',
  order: 10,
  aliases: ['arcade'],
  romExtensions: ['.zip', '.7z'],
  defaultCore: 'arcade',
  allowedCores: ['arcade', 'fbneo'],
  localDirs: ['roms', 'roms/mame'],
});

// list() sorting and immutability of the source input.
function makePlatform(id, label, order, extra = {}) {
  return {
    id,
    label,
    shortLabel: extra.shortLabel || label.slice(0, 1),
    order,
    aliases: extra.aliases || [],
    romExtensions: extra.romExtensions !== undefined ? extra.romExtensions : ['zip'],
    defaultCore: extra.defaultCore || 'core-a',
    allowedCores: extra.allowedCores || ['core-a'],
    localDirs: extra.localDirs || ['roms'],
  };
}

const rawForSort = {
  schemaVersion: 1,
  platforms: [
    makePlatform('zeta', 'Zeta', 20, { aliases: ['Last'] }),
    makePlatform('beta', 'Beta', 10, { romExtensions: ['ZIP', '.zip', '7z'], localDirs: ['roms', 'roms', 'roms/beta'] }),
    makePlatform('alpha', 'Alpha', 10),
    makePlatform('gamma', 'Gamma', 5),
  ],
};
const rawSnapshot = JSON.parse(JSON.stringify(rawForSort));
const sortRegistry = PlatformRegistry.create(rawForSort);
assert.deepEqual(rawForSort, rawSnapshot, 'create() must not mutate the raw input');

const listed = sortRegistry.list();
assert.deepEqual(listed.map((platform) => platform.id), ['gamma', 'alpha', 'beta', 'zeta']);
assert.equal(sortRegistry.get('last').id, 'zeta', 'aliases are normalized to lowercase');
assert.deepEqual(sortRegistry.get('beta').romExtensions, ['.zip', '.7z'], 'extensions are normalized and deduped');
assert.deepEqual(sortRegistry.get('beta').localDirs, ['roms', 'roms/beta'], 'local dirs are deduped');

listed[0].aliases.push('mutated');
listed[0].localDirs.push('mutated');
assert.equal(sortRegistry.has('mutated'), false);
assert.deepEqual(sortRegistry.get('gamma').localDirs, ['roms']);
assert.deepEqual(rawForSort, rawSnapshot, 'create() and list() must not mutate the raw input');
assert.deepEqual(sortRegistry.list().map((platform) => platform.id), ['gamma', 'alpha', 'beta', 'zeta']);

// matchRomExtension() helper: case-insensitive longest suffix match on the basename.
assert.equal(typeof PlatformRegistry.matchRomExtension, 'function');
assert.equal(PlatformRegistry.matchRomExtension('game.tar.gz', ['.tar.gz', '.zip']), '.tar.gz');
assert.equal(PlatformRegistry.matchRomExtension('GAME.TAR.GZ', ['tar.gz', '.ZIP']), '.tar.gz');
assert.equal(PlatformRegistry.matchRomExtension('game.zip', ['tar.gz', '.zip']), '.zip');
assert.equal(PlatformRegistry.matchRomExtension('game.7z', ['tar.gz', '.zip']), '');
assert.equal(PlatformRegistry.matchRomExtension('mygame.gz', ['.tar.gz']), '');
assert.equal(PlatformRegistry.matchRomExtension('.tar.gz', ['.tar.gz']), '');
assert.equal(PlatformRegistry.matchRomExtension('.tar.gz', ['.tar.gz', '.zip']), '');
assert.equal(PlatformRegistry.matchRomExtension('game.tar.gz', ['.gz', '.tar.gz']), '.tar.gz');
assert.equal(PlatformRegistry.matchRomExtension('game.tar.gz', ['.tar.gz', '.gz']), '.tar.gz');
assert.equal(PlatformRegistry.matchRomExtension('game.gz', ['.gz', '.tar.gz']), '.gz');
assert.equal(PlatformRegistry.matchRomExtension('dir/sub/game.tar.gz', ['.tar.gz']), '.tar.gz');
assert.equal(PlatformRegistry.matchRomExtension('dir\\sub\\game.tar.gz', ['.tar.gz']), '.tar.gz');
assert.equal(PlatformRegistry.matchRomExtension('dir.zip/game', ['.zip']), '');
assert.equal(PlatformRegistry.matchRomExtension('game', ['.zip']), '');
assert.equal(PlatformRegistry.matchRomExtension('game.', ['.zip']), '');
assert.equal(PlatformRegistry.matchRomExtension('game.ZIP', ['.zip']), '.zip');
assert.equal(PlatformRegistry.matchRomExtension('game.zip.7z', ['.zip.7z']), '.zip.7z');
assert.equal(PlatformRegistry.matchRomExtension('.zip.7z', ['.zip.7z']), '');
assert.equal(PlatformRegistry.matchRomExtension('game.7z', ['zip.7z']), '');
assert.equal(PlatformRegistry.matchRomExtension('game.zip', []), '');
assert.equal(PlatformRegistry.matchRomExtension('', ['.zip']), '');
assert.equal(PlatformRegistry.matchRomExtension(null, ['.zip']), '');
assert.equal(PlatformRegistry.matchRomExtension('game.zip', null), '');

// resolveCore()
assert.equal(committed.resolveCore('mame'), 'arcade');
assert.equal(committed.resolveCore('arcade', ''), 'arcade');
assert.equal(committed.resolveCore('mame', '   '), 'arcade');
assert.equal(committed.resolveCore('mame', 'FBNeo'), 'fbneo');
assert.equal(committed.resolveCore('mame', 'arcade'), 'arcade');
assert.throws(() => committed.resolveCore('mame', 'mame'), /not allowed/i);
assert.throws(() => committed.resolveCore('mame', 'nope'), /not allowed/i);
assert.throws(() => committed.resolveCore('unknown', 'arcade'), /unknown platform/i);

// localRomUrls() ordering and URL encoding.
assert.deepEqual(committed.localRomUrls('mame', 'Pac-Man #1.zip'), [
  './roms/Pac-Man%20%231.zip',
  './roms/mame/Pac-Man%20%231.zip',
]);
assert.deepEqual(committed.localRomUrls('arcade', 'Pac-Man #1.zip'), [
  './roms/Pac-Man%20%231.zip',
  './roms/mame/Pac-Man%20%231.zip',
]);
assert.deepEqual(sortRegistry.localRomUrls('beta', 'Game & Watch.zip'), [
  './roms/Game%20%26%20Watch.zip',
  './roms/beta/Game%20%26%20Watch.zip',
]);

const encodedRegistry = PlatformRegistry.create({
  schemaVersion: 1,
  platforms: [
    makePlatform('spaced', 'Spaced', 1, { localDirs: ['roms/Pac Man', 'roms/A&B'] }),
  ],
});
assert.deepEqual(encodedRegistry.localRomUrls('spaced', 'Ms. Pac-Man.zip'), [
  './roms/Pac%20Man/Ms.%20Pac-Man.zip',
  './roms/A%26B/Ms.%20Pac-Man.zip',
]);

// resolveGame() on a fixture registry with MAME and NES platforms.
const gameRegistry = PlatformRegistry.create({
  schemaVersion: 1,
  platforms: [
    JSON.parse(JSON.stringify(rawCommitted.platforms[0])),
    makePlatform('nes', 'Nintendo Entertainment System', 20, {
      shortLabel: 'NES',
      aliases: ['famicom', 'fc'],
      romExtensions: ['.nes'],
      defaultCore: 'fceumm',
      allowedCores: ['fceumm', 'nestopia'],
      localDirs: ['roms/nes', 'roms'],
    }),
    makePlatform('mixed', 'Mixed Extensions', 30, {
      romExtensions: ['.rom', '.zip'],
      localDirs: ['roms/mixed'],
    }),
    makePlatform('multidot', 'Multi-dot Extensions', 40, {
      romExtensions: ['tar.gz', '.zip'],
      localDirs: ['roms/multidot'],
    }),
    makePlatform('multisuffix', 'Multi-suffix Preference', 50, {
      romExtensions: ['.gz', '.tar.gz'],
      localDirs: ['roms/multisuffix'],
    }),
  ],
});

const mameResolved = gameRegistry.resolveGame({
  id: 'sf2',
  platform: 'arcade',
  core: 'fbneo',
  romUrl: 'https://example.test/sf2.zip',
});
assert.equal(mameResolved.gameKey, 'mame:sf2');
assert.equal(mameResolved.id, 'sf2');
assert.equal(mameResolved.platform.id, 'mame');
assert.deepEqual(mameResolved.platform, gameRegistry.get('mame'));
assert.equal(mameResolved.core, 'fbneo');
assert.equal(mameResolved.romFileName, 'sf2.zip');
assert.deepEqual(mameResolved.localUrls, ['./roms/sf2.zip', './roms/mame/sf2.zip']);
assert.equal(mameResolved.accept, '.zip,.7z');
assert.equal(mameResolved.remoteUrl, 'https://example.test/sf2.zip');

// Returned platform is a clone, not the registry's internal frozen object.
mameResolved.platform.aliases.push('mutated');
assert.equal(gameRegistry.resolveGame({ id: 'sf2', platform: 'mame' }).platform.aliases.includes('mutated'), false);

const mameDefault = gameRegistry.resolveGame({ id: 'digdug', platform: ' MAME ' });
assert.equal(mameDefault.gameKey, 'mame:digdug');
assert.equal(mameDefault.platform.id, 'mame');
assert.equal(mameDefault.core, 'arcade');
assert.equal(mameDefault.romFileName, 'digdug.zip');
assert.deepEqual(mameDefault.localUrls, ['./roms/digdug.zip', './roms/mame/digdug.zip']);
assert.equal(mameDefault.accept, '.zip,.7z');
assert.equal(mameDefault.remoteUrl, '');

const explicitRom = gameRegistry.resolveGame({
  id: 'pacman',
  system: 'arcade',
  core: '',
  romFileName: 'Pac-Man #1.7z',
});
assert.equal(explicitRom.gameKey, 'mame:pacman');
assert.equal(explicitRom.core, 'arcade');
assert.equal(explicitRom.romFileName, 'Pac-Man #1.7z');
assert.deepEqual(explicitRom.localUrls, [
  './roms/Pac-Man%20%231.7z',
  './roms/mame/Pac-Man%20%231.7z',
]);
assert.equal(gameRegistry.resolveGame({ id: 'pacman', platform: 'mame', romFileName: 'Pac-Man.ZIP' }).romFileName, 'Pac-Man.ZIP');

const nesResolved = gameRegistry.resolveGame({
  id: 'contra',
  platform: 'famicom',
  core: 'nestopia',
  romUrl: 'https://example.test/contra.nes',
});
assert.equal(nesResolved.gameKey, 'nes:contra');
assert.equal(nesResolved.platform.id, 'nes');
assert.equal(nesResolved.core, 'nestopia');
assert.equal(nesResolved.romFileName, 'contra.nes');
assert.deepEqual(nesResolved.localUrls, ['./roms/nes/contra.nes', './roms/contra.nes']);
assert.equal(nesResolved.accept, '.nes');
assert.equal(nesResolved.remoteUrl, 'https://example.test/contra.nes');

const nesDefault = gameRegistry.resolveGame({ id: 'mario', system: 'nes' });
assert.equal(nesDefault.gameKey, 'nes:mario');
assert.equal(nesDefault.core, 'fceumm');
assert.equal(nesDefault.romFileName, 'mario.nes');
assert.deepEqual(nesDefault.localUrls, ['./roms/nes/mario.nes', './roms/mario.nes']);

// Inferred extension prefers .zip when allowed, otherwise the first allowed extension.
assert.equal(gameRegistry.resolveGame({ id: 'weird', platform: 'mixed' }).romFileName, 'weird.zip');
assert.equal(gameRegistry.resolveGame({ id: 'mario', platform: 'fc' }).romFileName, 'mario.nes');

// Multi-dot extensions are normalized, matched case-insensitively, and require a non-empty basename.
assert.deepEqual(gameRegistry.get('multidot').romExtensions, ['.tar.gz', '.zip']);
const tarGame = gameRegistry.resolveGame({
  id: 'archive',
  platform: 'multidot',
  romFileName: 'game.tar.gz',
});
assert.equal(tarGame.romFileName, 'game.tar.gz');
assert.deepEqual(tarGame.localUrls, ['./roms/multidot/game.tar.gz']);
assert.equal(tarGame.accept, '.tar.gz,.zip');
assert.equal(gameRegistry.resolveGame({
  id: 'archive',
  platform: 'multidot',
  romFileName: 'GAME.TAR.GZ',
}).romFileName, 'GAME.TAR.GZ');
assert.equal(gameRegistry.resolveGame({
  id: 'zipgame',
  platform: 'multidot',
  romFileName: 'game.zip',
}).romFileName, 'game.zip');
assert.equal(gameRegistry.resolveGame({
  id: 'zipgame',
  platform: 'multidot',
  romFileName: 'game.ZIP',
}).romFileName, 'game.ZIP');
assert.throws(() => gameRegistry.resolveGame({
  id: 'archive',
  platform: 'multidot',
  romFileName: 'game.gz',
}), /romFileName extension "\.gz" is not allowed/i);
assert.throws(() => gameRegistry.resolveGame({
  id: 'archive',
  platform: 'multidot',
  romFileName: '.tar.gz',
}), /not allowed/i);
assert.throws(() => gameRegistry.resolveGame({
  id: 'archive',
  platform: 'multidot',
  romFileName: 'game.7z',
}), /romFileName extension "\.7z" is not allowed/i);
assert.throws(() => gameRegistry.resolveGame({
  id: 'archive',
  platform: 'multidot',
  romFileName: 'game',
}), /romFileName extension "\(none\)" is not allowed/i);

// Longest allowed suffix wins when both .gz and .tar.gz are permitted.
assert.deepEqual(gameRegistry.get('multisuffix').romExtensions, ['.gz', '.tar.gz']);
assert.equal(PlatformRegistry.matchRomExtension(
  'game.tar.gz',
  gameRegistry.get('multisuffix').romExtensions,
), '.tar.gz');
const longestSuffix = gameRegistry.resolveGame({
  id: 'longest',
  platform: 'multisuffix',
  romFileName: 'game.tar.gz',
});
assert.equal(longestSuffix.romFileName, 'game.tar.gz');
assert.equal(longestSuffix.accept, '.gz,.tar.gz');
assert.equal(gameRegistry.resolveGame({
  id: 'gzgame',
  platform: 'multisuffix',
  romFileName: 'game.gz',
}).romFileName, 'game.gz');

// Duplicate bare ids across platforms stay distinct by gameKey/core/URLs/accept.
const mameContra = gameRegistry.resolveGame({ id: 'contra', platform: 'mame' });
const nesContra = gameRegistry.resolveGame({ id: 'contra', platform: 'nes' });
assert.equal(mameContra.gameKey, 'mame:contra');
assert.equal(nesContra.gameKey, 'nes:contra');
assert.equal(mameContra.core, 'arcade');
assert.equal(nesContra.core, 'fceumm');
assert.deepEqual(mameContra.localUrls, ['./roms/contra.zip', './roms/mame/contra.zip']);
assert.deepEqual(nesContra.localUrls, ['./roms/nes/contra.nes', './roms/contra.nes']);
assert.equal(mameContra.accept, '.zip,.7z');
assert.equal(nesContra.accept, '.nes');

// Canonical gameKey is kept only when it matches the canonical form.
assert.equal(gameRegistry.resolveGame({ id: 'contra', platform: 'nes', gameKey: 'nes:contra' }).gameKey, 'nes:contra');
assert.equal(gameRegistry.resolveGame({ id: 'contra', platform: 'nes', gameKey: 'mame:contra' }).gameKey, 'nes:contra');
assert.equal(gameRegistry.resolveGame({ id: 'contra', platform: 'nes', gameKey: 'bogus' }).gameKey, 'nes:contra');

// Input game object is not mutated.
const rawGame = { id: 'contra', platform: 'famicom', core: 'nestopia' };
const rawGameSnapshot = JSON.parse(JSON.stringify(rawGame));
gameRegistry.resolveGame(rawGame);
assert.deepEqual(rawGame, rawGameSnapshot);

// resolveGame() failures.
assert.throws(() => gameRegistry.resolveGame({ id: 'sf2', platform: 'mame', core: 'fceumm' }), /not allowed/i);
assert.throws(() => gameRegistry.resolveGame({ id: 'sf2', platform: 'snes' }), /unknown platform/i);
assert.throws(() => gameRegistry.resolveGame({ id: 'sf2', platform: 'snes', core: 'arcade' }), /unknown platform/i);
assert.throws(() => gameRegistry.resolveGame({ id: 'sf2', system: 'does-not-exist' }), /unknown platform/i);
assert.throws(() => gameRegistry.resolveGame({ id: 'sf2' }), /unknown platform/i);
assert.throws(() => gameRegistry.resolveGame({ id: 'contra', platform: 'nes', romFileName: 'contra.zip' }), /not allowed/i);
assert.throws(() => gameRegistry.resolveGame({ id: 'sf2', platform: 'mame', romFileName: 'sf2.nes' }), /not allowed/i);
assert.throws(() => gameRegistry.resolveGame({ id: 'sf2', platform: 'mame', romFileName: 'sf2' }), /not allowed/i);
assert.throws(() => gameRegistry.resolveGame({ platform: 'mame' }), /id/i);
assert.throws(() => gameRegistry.resolveGame({ id: '   ', platform: 'mame' }), /id/i);
assert.throws(() => gameRegistry.resolveGame(null), /object/i);

// Validation failures.
function expectInvalid(mutate, pattern, label) {
  const raw = cloneRaw();
  mutate(raw);
  assert.throws(() => PlatformRegistry.create(raw), pattern, label);
}

expectInvalid((raw) => {
  raw.platforms.push(JSON.parse(JSON.stringify(raw.platforms[0])));
}, /duplicate platform id/i, 'duplicate ids rejected');

expectInvalid((raw) => {
  const extra = JSON.parse(JSON.stringify(raw.platforms[0]));
  extra.id = 'arcade';
  extra.aliases = [];
  raw.platforms.push(extra);
}, /alias .* collides/i, 'alias colliding with another id rejected');

expectInvalid((raw) => {
  raw.platforms[0].aliases.push('mame');
}, /alias .* collides/i, 'alias colliding with own id rejected');

expectInvalid((raw) => {
  delete raw.platforms[0].defaultCore;
}, /defaultCore/i, 'missing default core rejected');

expectInvalid((raw) => {
  raw.platforms[0].defaultCore = 'not-allowed';
}, /defaultCore .* allowedCores/i, 'default core outside allowedCores rejected');

expectInvalid((raw) => {
  raw.platforms[0].romExtensions = ['zip/bad'];
}, /rom extension/i, 'bad extension rejected');

expectInvalid((raw) => {
  raw.platforms[0].romExtensions = [42];
}, /romExtensions/i, 'non-string extension rejected');

expectInvalid((raw) => {
  raw.platforms[0].romExtensions = [];
}, /romExtensions .*non-empty/i, 'empty extension list rejected');

expectInvalid((raw) => {
  delete raw.platforms[0].romExtensions;
}, /romExtensions .*non-empty/i, 'missing extension list rejected');

expectInvalid((raw) => {
  raw.platforms[0].localDirs = ['/roms'];
}, /relative directory|absolute/i, 'absolute local dir rejected');

expectInvalid((raw) => {
  raw.platforms[0].localDirs = ['../roms'];
}, /safe relative directory/i, 'parent segment local dir rejected');

expectInvalid((raw) => {
  raw.platforms[0].localDirs = ['roms/../../escape'];
}, /safe relative directory/i, 'nested parent segment local dir rejected');

expectInvalid((raw) => {
  raw.platforms[0].localDirs = ['roms\\mame'];
}, /backslash/i, 'backslash local dir rejected');

expectInvalid((raw) => {
  raw.schemaVersion = 2;
}, /schemaVersion/i, 'unsupported schema version rejected');

// load() / getCurrent() with a stubbed browser fetch.
const originalFetch = globalThis.fetch;
let requestedUrl = null;
globalThis.fetch = async (url) => {
  requestedUrl = url;
  return {
    ok: true,
    json: async () => JSON.parse(JSON.stringify(rawCommitted)),
  };
};
try {
  const loaded = await PlatformRegistry.load();
  assert.equal(requestedUrl, './platforms.json');
  assert.equal(PlatformRegistry.getCurrent(), loaded);
  assert.equal(PlatformRegistry.list()[0].id, 'mame');
  assert.equal(PlatformRegistry.resolveCore('arcade', 'fbneo'), 'fbneo');
  const loadedGame = PlatformRegistry.resolveGame({ id: 'sf2', platform: 'arcade', core: 'fbneo' });
  assert.equal(loadedGame.gameKey, 'mame:sf2');
  assert.equal(loadedGame.core, 'fbneo');
  assert.deepEqual(loadedGame.localUrls, ['./roms/sf2.zip', './roms/mame/sf2.zip']);
  assert.equal(loadedGame.accept, '.zip,.7z');
} finally {
  globalThis.fetch = originalFetch;
}

console.log('ok - platform registry tests passed');
