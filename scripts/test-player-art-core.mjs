import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const core = require('../player-art-core.cjs');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const platforms = JSON.parse(fs.readFileSync(path.join(ROOT, 'platforms.json'), 'utf8')).platforms;
const EXPECTED_MEDIA = {
  portrait: '(max-aspect-ratio: 5/4)',
  landscape: '(min-aspect-ratio: 5/4) and (max-height: 640px), (min-aspect-ratio: 5/4) and (max-width: 899px)',
};
const EXPECTED_VIEWBOX = {
  desktop: '0 0 200 1080',
  landscape: '0 0 150 480',
  portrait: '0 0 44 844',
};

function readSvg(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function logoExists(art) {
  const candidates = [path.join(ROOT, art.logo), path.join(ROOT, 'assets', 'logos', art.logo)];
  return candidates.some((candidate) => fs.existsSync(candidate));
}

// Lightweight XML tag-balance check for generated SVG and embedded logos.
function assertBalancedXml(svg, label) {
  const stack = [];
  let index = 0;
  while (index < svg.length) {
    const lt = svg.indexOf('<', index);
    if (lt < 0) break;
    if (svg.startsWith('<!--', lt)) {
      const end = svg.indexOf('-->', lt + 4);
      assert.ok(end >= 0, `${label}: unterminated comment`);
      index = end + 3;
      continue;
    }
    if (svg.startsWith('<![CDATA[', lt)) {
      const end = svg.indexOf(']]>', lt + 9);
      assert.ok(end >= 0, `${label}: unterminated CDATA`);
      index = end + 3;
      continue;
    }
    if (svg.startsWith('<?', lt)) {
      const end = svg.indexOf('?>', lt + 2);
      assert.ok(end >= 0, `${label}: unterminated processing instruction`);
      index = end + 2;
      continue;
    }
    if (svg.startsWith('<!', lt)) {
      const end = svg.indexOf('>', lt + 2);
      assert.ok(end >= 0, `${label}: unterminated declaration`);
      index = end + 1;
      continue;
    }
    let cursor = lt + 1;
    let quote = '';
    while (cursor < svg.length) {
      const ch = svg[cursor];
      if (quote) {
        if (ch === quote) quote = '';
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        break;
      }
      cursor += 1;
    }
    assert.ok(cursor < svg.length, `${label}: unterminated tag at ${lt}`);
    const raw = svg.slice(lt + 1, cursor).trim();
    index = cursor + 1;
    if (!raw) continue;
    if (raw.startsWith('/')) {
      const name = raw.slice(1).trim();
      const open = stack.pop();
      assert.equal(open, name, `${label}: mismatched closing tag </${name}> (open: ${open || 'none'})`);
    } else {
      const selfClosing = raw.endsWith('/');
      const body = selfClosing ? raw.slice(0, -1).trim() : raw;
      const name = body.split(/[\s/]/)[0];
      if (name && !selfClosing) stack.push(name);
    }
  }
  assert.deepEqual(stack, [], `${label}: unclosed tags: ${stack.join(', ')}`);
}

// ---- constants ----
assert.deepEqual(core.VARIANTS, ['desktop', 'landscape', 'portrait']);
assert.ok(Object.isFrozen(core.VARIANTS), 'VARIANTS is frozen');
assert.equal(core.MEDIA.portrait, EXPECTED_MEDIA.portrait);
assert.equal(core.MEDIA.landscape, EXPECTED_MEDIA.landscape);
assert.deepEqual(core.MEDIA, EXPECTED_MEDIA);
assert.ok(Object.isFrozen(core.MEDIA), 'MEDIA is frozen');
console.log('ok - VARIANTS and MEDIA constants match responsive spec');

// ---- platform table / ordering ----
const expectedIds = platforms.map((platform) => platform.id);
assert.equal(expectedIds.length, 21);
assert.deepEqual(core.platformIds(), expectedIds);
assert.deepEqual(core.platformIds(), [
  'mame', 'nes', 'snes', 'sega-md', 'c64', 'dos', 'gb', 'gbc', 'gba', 'sms',
  'gg', 'pce', 'ngp', 'ws', 'atari-2600', 'atari-5200', 'atari-7800', 'atari-lynx',
  'virtual-boy', 'coleco', 'scummvm',
]);
// platformIds returns a fresh array each call.
const idsA = core.platformIds();
idsA.push('mutated');
assert.equal(core.platformIds().length, 21);
console.log('ok - platformIds returns 21 canonical ids in platforms.json order');

// ---- normalizeId / aliases ----
assert.equal(core.normalizeId('  MaMe  '), 'mame');
assert.equal(core.normalizeId('Arcade'), 'mame');
assert.equal(core.normalizeId('fbneo'), 'mame');
assert.equal(core.normalizeId('Famicom'), 'nes');
assert.equal(core.normalizeId('super-famicom'), 'snes');
assert.equal(core.normalizeId('SFC'), 'snes');
assert.equal(core.normalizeId('genesis'), 'sega-md');
assert.equal(core.normalizeId('MegaDrive'), 'sega-md');
assert.equal(core.normalizeId('ms-dos'), 'dos');
assert.equal(core.normalizeId('gameboy'), 'gb');
assert.equal(core.normalizeId('wonderswan-color'), 'ws');
assert.equal(core.normalizeId('atari2600'), 'atari-2600');
assert.equal(core.normalizeId('virtualboy'), 'virtual-boy');
assert.equal(core.normalizeId('colecovision'), 'coleco');
assert.equal(core.normalizeId('scumm'), 'scummvm');
for (const platform of platforms) {
  for (const alias of platform.aliases) {
    assert.equal(core.normalizeId(alias), platform.id, `platforms.json alias ${alias} -> ${platform.id}`);
    assert.equal(core.normalizeId(` ${alias.toUpperCase()} `), platform.id, `normalizeId(${alias})`);
  }
}
for (const platform of core.PLATFORMS) {
  assert.equal(core.normalizeId(platform.id), platform.id);
  assert.ok(Array.isArray(platform.aliases) && platform.aliases.length > 0, `${platform.id} has aliases`);
  for (const alias of platform.aliases) {
    assert.equal(core.normalizeId(alias), platform.id, `core alias ${alias} -> ${platform.id}`);
    assert.equal(alias, alias.trim().toLowerCase(), `alias lowercase: ${alias}`);
  }
}
assert.equal(core.normalizeId(''), '');
assert.equal(core.normalizeId('   '), '');
assert.equal(core.normalizeId(null), '');
assert.equal(core.normalizeId(undefined), '');
assert.equal(core.normalizeId(123), '');
assert.equal(core.normalizeId({ id: 'nes' }), '');
assert.equal(core.normalizeId('nintendo-64'), '');
assert.equal(core.normalizeId('n64'), '');
console.log('ok - normalizeId resolves ids, platforms.json aliases, and common aliases');

// ---- getArt / assets / self-contained SVG integrity ----
for (const platform of platforms) {
  const art = core.getArt(platform.id);
  assert.ok(art, `getArt(${platform.id}) returns art`);
  assert.equal(art.id, platform.id);
  assert.equal(art.name, platform.label);
  assert.equal(art.shortLabel, platform.shortLabel);
  assert.equal(typeof art.logo, 'string');
  assert.ok(art.logo.endsWith('.svg'), `${platform.id} logo filename`);
  assert.ok(logoExists(art), `${platform.id} logo exists in assets/logos`);
  assert.ok(Number.isFinite(art.hue) && art.hue >= 0 && art.hue < 360, `${platform.id} hue`);
  assert.ok(Number.isFinite(art.hue2) && art.hue2 >= 0 && art.hue2 < 360, `${platform.id} hue2`);
  assert.equal(typeof art.motif, 'string');
  assert.ok(art.motif.length > 0, `${platform.id} motif key`);
  assert.equal(
    art.motif,
    core.PLATFORMS.find((entry) => entry.id === platform.id).motif,
    `${platform.id} motif matches registry`,
  );
  assert.deepEqual(Object.keys(art.assets).sort(), ['desktop', 'landscape', 'portrait']);

  const logoPayloads = new Set();
  for (const variant of core.VARIANTS) {
    const expected = `assets/player-art/${platform.id}/${variant}.svg`;
    assert.equal(art.assets[variant], expected);
    const file = path.join(ROOT, expected);
    assert.ok(fs.existsSync(file), `${expected} exists`);
    const svg = fs.readFileSync(file, 'utf8');
    assertBalancedXml(svg, expected);
    assert.ok(svg.length > 2500, `${expected} is non-trivial (${svg.length} bytes)`);
    assert.ok(svg.length < 200000, `${expected} stays reasonably small (${svg.length} bytes)`);
    assert.ok(svg.includes('<svg') && svg.includes('</svg>'), `${expected} is SVG markup`);
    assert.ok(
      svg.includes(`viewBox="${EXPECTED_VIEWBOX[variant]}"`),
      `${expected} has ${variant} wing viewBox ${EXPECTED_VIEWBOX[variant]}`,
    );
    assert.ok(
      svg.includes(`<title>${art.name} - ${variant} side art</title>`),
      `${expected} has accessible title`,
    );
    assert.ok(
      svg.includes(`aria-label="${art.name} side art (${variant})"`),
      `${expected} has aria-label`,
    );
    assert.ok(
      svg.includes(`>${art.shortLabel.toUpperCase()}</text>`),
      `${expected} includes platform label text`,
    );
    assert.ok(svg.includes('data:image/svg+xml;base64,'), `${expected} embeds logo as data URI`);
    assert.ok(!/<script\b/i.test(svg), `${expected} has no script`);
    assert.ok(!/@import\b/i.test(svg), `${expected} has no CSS import`);
    assert.ok(!/url\(\s*["']?https?:/i.test(svg), `${expected} has no remote CSS url()`);
    assert.ok(!/\b(?:xlink:)?href\s*=\s*["']https?:/i.test(svg), `${expected} has no external href`);
    assert.ok(!/\bsrc\s*=\s*["']https?:/i.test(svg), `${expected} has no external src`);
    // Besides the SVG namespace declarations, no remote URLs should appear.
    const withoutNamespaces = svg.replace(/xmlns(?::[a-z0-9]+)?="[^"]*"/gi, '');
    assert.ok(!/https?:\/\//i.test(withoutNamespaces), `${expected} references no remote URLs`);

    // The embedded logo payload itself must decode to an <svg> with no remote hrefs.
    const encodedLogo = svg.match(/data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)/)[1];
    logoPayloads.add(encodedLogo);
    const decoded = decodeURIComponent(escape(Buffer.from(encodedLogo, 'base64').toString('binary')));
    assertBalancedXml(decoded, `${expected} embedded logo`);
    assert.ok(decoded.includes('<svg'), `${expected} embedded logo is SVG`);
    assert.ok(!/\b(?:xlink:)?href\s*=\s*["']https?:/i.test(decoded), `${expected} embedded logo has no remote href`);
  }
  assert.equal(logoPayloads.size, 1, `${platform.id} embeds the same logo across variants`);

  assert.deepEqual(art.sources, [
    { media: core.MEDIA.portrait, src: art.assets.portrait },
    { media: core.MEDIA.landscape, src: art.assets.landscape },
    { src: art.assets.desktop },
  ]);
  assert.equal(art.sources.length, 3);
  assert.ok(!('media' in art.sources[2]), 'desktop fallback source has no media');
  console.log(`ok - ${platform.id} (${art.motif}) resolves metadata, logo, and 3 self-contained SVG wings`);
}

// ---- getArt input forms / unknown handling ----
assert.equal(core.getArt('arcade').id, 'mame');
assert.equal(core.getArt('  GENESIS  ').id, 'sega-md');
assert.equal(core.getArt({ platform: 'snes' }).id, 'snes');
assert.equal(core.getArt({ system: 'famicom' }).id, 'nes');
assert.equal(core.getArt({ platform: 'unknown-platform', system: 'gameboy' }).id, 'gb');
assert.equal(core.getArt({ platform: { id: 'gba' } }).id, 'gba');
assert.equal(core.getArt('nintendo-64'), null);
assert.equal(core.getArt('unknown'), null);
assert.equal(core.getArt(''), null);
assert.equal(core.getArt(null), null);
assert.equal(core.getArt(undefined), null);
assert.equal(core.getArt({}), null);
assert.equal(core.getArt({ platform: 'unknown' }), null);
assert.equal(core.getArt({ system: 'n64' }), null);
console.log('ok - getArt accepts ids/aliases and {platform|system} game objects, returns null for unknown');

// ---- assetPath ----
assert.equal(core.assetPath('mame', 'desktop'), 'assets/player-art/mame/desktop.svg');
assert.equal(core.assetPath('Arcade', 'portrait'), 'assets/player-art/mame/portrait.svg');
assert.equal(core.assetPath('genesis', 'landscape'), 'assets/player-art/sega-md/landscape.svg');
for (const platform of platforms) {
  for (const variant of core.VARIANTS) {
    assert.equal(core.assetPath(platform.id, variant), `assets/player-art/${platform.id}/${variant}.svg`);
  }
}
assert.equal(core.assetPath('mame', 'square'), null);
assert.equal(core.assetPath('mame', 'Desktop'), null);
assert.equal(core.assetPath('mame', ''), null);
assert.equal(core.assetPath('n64', 'desktop'), null);
assert.equal(core.assetPath('', 'desktop'), null);
assert.equal(core.assetPath(null, 'desktop'), null);
console.log('ok - assetPath resolves known platform+variant paths and rejects invalid inputs');

// ---- sourcesFor ----
for (const id of ['mame', 'snes', 'coleco']) {
  const sources = core.sourcesFor(id);
  assert.deepEqual(sources, core.getArt(id).sources);
  assert.equal(sources[0].media, EXPECTED_MEDIA.portrait);
  assert.equal(sources[0].media, core.MEDIA.portrait);
  assert.equal(sources[1].media, EXPECTED_MEDIA.landscape);
  assert.equal(sources[1].media, core.MEDIA.landscape);
  assert.equal(sources[2].media, undefined);
  assert.ok(sources[0].src.endsWith('/portrait.svg'));
  assert.ok(sources[1].src.endsWith('/landscape.svg'));
  assert.ok(sources[2].src.endsWith('/desktop.svg'));
  assert.ok(!sources[0].src.includes('undefined'));
}
assert.equal(core.sourcesFor('unknown'), null);
assert.equal(core.sourcesFor('n64'), null);
console.log('ok - sourcesFor orders portrait, landscape, then desktop fallback with matching media');

// ---- variantForViewport ----
const viewportCases = [
  [{ width: 390, height: 844 }, 'portrait'],
  [{ width: 844, height: 390 }, 'landscape'],
  [{ width: 1280, height: 800 }, 'desktop'],
  [{ width: 1024, height: 600 }, 'landscape'],
  [{ width: 800, height: 600 }, 'landscape'], // height <= 640
  [{ width: 900, height: 700 }, 'desktop'],
  [{ width: 800, height: 1000 }, 'portrait'],
  [{ width: 1280, height: 1024 }, 'portrait'], // exact 5/4 aspect boundary
  [{ width: 1000, height: 1000 }, 'portrait'],
  [{ width: 900, height: 720 }, 'portrait'], // exact 5/4 aspect boundary
  [{ width: 901, height: 720 }, 'desktop'], // just wider than 5/4
  [{ width: 1024, height: 768 }, 'desktop'],
  [{ width: 899, height: 719 }, 'landscape'], // width boundary
  [{ width: 1000, height: 640 }, 'landscape'], // exact height boundary
  [{ width: 900, height: 641 }, 'desktop'], // just outside compact boundaries
  [{ width: 1280, height: 720 }, 'desktop'],
  [{ width: 3840, height: 2160 }, 'desktop'],
  [{ width: 768, height: 1024 }, 'portrait'],
  [{ width: 360, height: 640 }, 'portrait'],
  [{ width: 640, height: 360 }, 'landscape'],
];
for (const [viewport, expected] of viewportCases) {
  assert.equal(
    core.variantForViewport(viewport),
    expected,
    `variantForViewport(${viewport.width}x${viewport.height})`,
  );
}
// Invalid input falls back to desktop safely.
assert.equal(core.variantForViewport(null), 'desktop');
assert.equal(core.variantForViewport({}), 'desktop');
assert.equal(core.variantForViewport({ width: 0, height: 0 }), 'desktop');
assert.equal(core.variantForViewport({ width: 'x', height: 800 }), 'desktop');
console.log('ok - variantForViewport matches portrait/landscape/desktop media boundaries');

// ---- overall asset count + deterministic regeneration ----
const artRoot = path.join(ROOT, 'assets', 'player-art');
const svgFiles = [];
for (const id of core.platformIds()) {
  for (const variant of core.VARIANTS) {
    const file = path.join(artRoot, id, `${variant}.svg`);
    if (fs.existsSync(file)) svgFiles.push(file);
  }
}
assert.equal(svgFiles.length, 63);
const beforeBuild = new Map(svgFiles.map((file) => [file, fs.readFileSync(file, 'utf8')]));
execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build-player-art.mjs')], {
  cwd: ROOT,
  stdio: 'pipe',
});
for (const file of svgFiles) {
  assert.equal(fs.readFileSync(file, 'utf8'), beforeBuild.get(file), `deterministic rebuild: ${path.relative(ROOT, file)}`);
}
console.log('ok - 63 generated platform wing SVGs present (21 platforms x 3 variants) and deterministic');
console.log('pass - player art core tests passed');
