import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const indexSource = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const appSource = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const playerSource = readFileSync(new URL('../player.js', import.meta.url), 'utf8');
const playerArtSource = readFileSync(new URL('../player-art.js', import.meta.url), 'utf8');
const stylesSource = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const swSource = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

function test(name, fn) {
  fn();
  console.log(`ok - ${name}`);
}

test('index.html adds Side art appearance row after CRT texture', () => {
  const scanlinesIdx = indexSource.indexOf('id="setting-scanlines"');
  const sideIdx = indexSource.indexOf('id="setting-side-art"');
  assert.ok(scanlinesIdx > 0, 'CRT texture checkbox missing');
  assert.ok(sideIdx > scanlinesIdx, 'Side art row must come after CRT texture');

  const input = indexSource.slice(sideIdx - 200, sideIdx + 200).match(/<input\b[^>]*id="setting-side-art"[^>]*>/);
  assert.ok(input, 'Side art checkbox input missing');
  assert.match(input[0], /type="checkbox"/);
  assert.match(input[0], /\bchecked\b/);
  assert.match(input[0], /aria-labelledby="setting-side-art-label"/);

  const rowStart = indexSource.lastIndexOf('<div class="setting-row">', sideIdx);
  const rowSnippet = indexSource.slice(rowStart, sideIdx + 450);
  assert.match(rowSnippet, /id="setting-side-art-label"[^>]*>\s*Side art\s*</);
  assert.match(rowSnippet, /setting-help/);
  assert.match(rowSnippet, /platform artwork/i);
  assert.match(rowSnippet, /desktop/i);
  assert.match(rowSnippet, /landscape/i);
  assert.match(rowSnippet, /portrait/i);
});

test('index.html loads player-art core and UI before player.js', () => {
  const coreIdx = indexSource.indexOf('<script src="player-art-core.cjs"></script>');
  const artIdx = indexSource.indexOf('<script src="player-art.js"></script>');
  const playerIdx = indexSource.indexOf('<script src="player.js"></script>');
  assert.ok(coreIdx > 0, 'player-art-core.cjs script tag missing');
  assert.ok(artIdx > 0, 'player-art.js script tag missing');
  assert.ok(playerIdx > 0, 'player.js script tag missing');
  assert.ok(coreIdx < artIdx, 'player-art-core.cjs must load before player-art.js');
  assert.ok(artIdx < playerIdx, 'player-art.js must load before player.js');
});

test('app.js persists and applies the sideArt appearance preference', () => {
  const defaults = appSource.match(/function defaultAppearance\(\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(defaults, 'defaultAppearance missing');
  assert.match(defaults[0], /version:\s*1/);
  assert.match(defaults[0], /sideArt:\s*true/);

  const normalize = appSource.match(/function normalizeAppearancePrefs\(raw, defaults\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(normalize, 'normalizeAppearancePrefs missing');
  assert.match(normalize[0], /raw\.version\s*!==\s*1/);
  assert.match(normalize[0], /sideArt:\s*typeof raw\.sideArt === ["']boolean["']\s*\?\s*raw\.sideArt\s*:\s*base\.sideArt/);

  const write = appSource.match(/function writeStoredAppearance\(prefs\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(write, 'writeStoredAppearance missing');
  assert.match(write[0], /sideArt:\s*!!prefs\.sideArt/);

  const apply = appSource.match(/function applyAppearance\(prefs\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(apply, 'applyAppearance missing');
  assert.match(apply[0], /root\.dataset\.sideArt\s*=\s*prefs\.sideArt\s*\?\s*["']on["']\s*:\s*["']off["']/);
  assert.match(apply[0], /setAttribute\(["']data-side-art["'],\s*prefs\.sideArt\s*\?\s*["']on["']\s*:\s*["']off["']\)/);

  assert.match(appSource, /const\s+sideArtCheckbox\s*=\s*\$\("#setting-side-art"\)/);
  assert.match(appSource, /if\s*\(sideArtCheckbox\)\s*sideArtCheckbox\.checked\s*=\s*!!appearance\.sideArt/);
  assert.match(appSource, /sideArtCheckbox\.addEventListener\("change",\s*\(\)\s*=>\s*\{[\s\S]{0,180}?appearance\.sideArt\s*=\s*!!sideArtCheckbox\.checked;[\s\S]{0,80}?updateAppearance\(\);/);
});

test('player.js mounts side art only after launch validation and unmounts on host clear', () => {
  const startBody = playerSource.slice(
    playerSource.indexOf('function startPendingLaunch(config)'),
    playerSource.indexOf('function openGameControlsModal()'),
  );
  assert.ok(startBody.length > 0, 'startPendingLaunch missing');
  const mountIdx = startBody.indexOf('window.PlayerArt.mount');
  const loaderIdx = startBody.indexOf('loader.js');
  assert.ok(mountIdx > 0, 'PlayerArt.mount call missing');
  assert.match(playerSource, /window\.PlayerArt\.mount\(el\.game,\s*game\)/);
  assert.match(startBody, /if\s*\(!config[\s\S]*?return;/);
  assert.match(startBody, /if\s*\(!gameUrl\)\s*\{[\s\S]*?return;\s*\}/);
  assert.ok(mountIdx > startBody.indexOf('No ROM source provided'), 'must not mount before ROM URL validation');
  assert.ok(mountIdx > startBody.indexOf('isDosGame(game) && !hasCrossOriginIsolation'), 'must not mount before DOS isolation validation');
  assert.ok(loaderIdx > mountIdx, 'must mount before appending the EmulatorJS loader');
  assert.match(startBody, /if\s*\(window\.PlayerArt && typeof window\.PlayerArt\.mount === "function"\)/);

  const clearHost = playerSource.match(/function clearGameHost\(\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(clearHost, 'clearGameHost missing');
  const unmountIdx = clearHost[0].indexOf('window.PlayerArt.unmount()');
  const innerIdx = clearHost[0].indexOf('el.game.innerHTML = ""');
  assert.ok(unmountIdx > 0, 'clearGameHost must call PlayerArt.unmount()');
  assert.ok(innerIdx > unmountIdx, 'unmount must happen before clearing the host');
  assert.match(clearHost[0], /window\.PlayerArt && typeof window\.PlayerArt\.unmount === "function"/);
});

test('styles.css defines responsive player art layer, wings, canvas inset and transparency', () => {
  assert.match(stylesSource, /#player-view\s*\{\s*--player-art-wing:\s*0px;/);
  assert.match(stylesSource, /#player-view\s*\{[^}]*--player-art-wing-left:\s*0px;[^}]*--player-art-wing-right:\s*0px;/s);
  assert.match(stylesSource, /#player-view\.has-player-art\s*\{[^}]*--player-art-wing:\s*clamp\(120px,\s*14vw,\s*300px\);[^}]*--player-art-wing-left:\s*calc\(var\(--player-art-wing\)\s*\+\s*env\(safe-area-inset-left,\s*0px\)\);[^}]*--player-art-wing-right:\s*calc\(var\(--player-art-wing\)\s*\+\s*env\(safe-area-inset-right,\s*0px\)\);/s);
  assert.match(stylesSource, /\.game-host\s*\{\s*position:\s*relative;/);

  const layer = stylesSource.match(/\.player-art\s*\{[\s\S]*?\n\}/);
  assert.ok(layer, '.player-art rule missing');
  assert.match(layer[0], /position:\s*absolute/);
  assert.match(layer[0], /inset:\s*0/);
  assert.match(layer[0], /z-index:\s*0/);
  assert.match(layer[0], /pointer-events:\s*none/);
  assert.match(layer[0], /display:\s*none/);
  assert.match(layer[0], /hsl\(var\(--player-art-h/);
  assert.match(layer[0], /--player-art-h2/);
  assert.match(stylesSource, /html\[data-side-art="on"\]\s+#player-view\.has-player-art\s+\.player-art\s*\{\s*display:\s*block;/);

  const sides = stylesSource.match(/\.player-art-side\s*\{[\s\S]*?\n\}/);
  assert.ok(sides, '.player-art-side rule missing');
  assert.match(sides[0], /position:\s*absolute/);
  assert.match(sides[0], /height:\s*100%/);
  assert.match(sides[0], /width:\s*var\(--player-art-wing\)/);
  assert.match(stylesSource, /\.player-art-left\s*\{\s*left:\s*0;\s*width:\s*var\(--player-art-wing-left\);/);
  assert.match(stylesSource, /\.player-art-right\s*\{\s*right:\s*0;\s*width:\s*var\(--player-art-wing-right\);/);
  assert.doesNotMatch(stylesSource, /\.player-art-right\s*\{[^}]*scaleX\(-1\)/);

  const sideImg = stylesSource.match(/\.player-art-side\s+img\s*\{[\s\S]*?\n\}/);
  assert.ok(sideImg, '.player-art-side img rule missing');
  assert.match(sideImg[0], /display:\s*block/);
  assert.match(sideImg[0], /width:\s*100%/);
  assert.match(sideImg[0], /height:\s*100%/);
  assert.match(sideImg[0], /object-fit:\s*cover/);
  assert.match(sideImg[0], /user-select:\s*none/);
  assert.match(stylesSource, /\.player-art-side\.is-broken\s*\{\s*display:\s*none;/);

  assert.match(stylesSource, /@media\s*\(min-aspect-ratio:\s*5\/4\)\s+and\s+\(max-height:\s*640px\)[\s\S]{0,180}?clamp\(56px,\s*13vw,\s*130px\)/);
  assert.match(stylesSource, /@media\s*\(max-aspect-ratio:\s*5\/4\)\s*\{\s*#player-view\.has-player-art\s*\{\s*--player-art-wing:\s*clamp\(24px,\s*6\.5vw,\s*44px\);/);
  const landscapeIdx = stylesSource.indexOf('clamp(56px, 13vw, 130px)');
  const portraitIdx = stylesSource.indexOf('clamp(24px, 6.5vw, 44px)');
  assert.ok(landscapeIdx > 0 && portraitIdx > landscapeIdx, 'portrait wing rule must come after landscape rule');

  assert.match(stylesSource, /html\[data-side-art="on"\]\s+#player-view\.has-player-art\s+\.ejs_canvas\s*\{[\s\S]*?left:\s*var\(--player-art-wing-left\);[\s\S]*?width:\s*calc\(100%\s*-\s*var\(--player-art-wing-left\)\s*-\s*var\(--player-art-wing-right\)\);/);
  const canvasRule = stylesSource.match(/html\[data-side-art="on"\]\s+#player-view\.has-player-art\s+\.ejs_canvas\s*\{[\s\S]*?\}/);
  assert.ok(canvasRule, 'inset canvas rule missing');
  assert.match(canvasRule[0], /height:\s*100%/);
  assert.match(canvasRule[0], /object-fit:\s*contain/);
  assert.match(stylesSource, /html\[data-side-art="on"\]\s+#player-view\.has-player-art\s+\.ejs_game,\s*html\[data-side-art="on"\]\s+#player-view\.has-player-art\s+\.ejs_canvas_parent\s*\{\s*background-color:\s*transparent\s*!important;/);
});

test('sw.js cache version bumped', () => {
  assert.match(swSource, /CACHE_NAME\s*=\s*['"]arcade-launcher-v25['"]/);
  assert.doesNotMatch(swSource, /CACHE_NAME\s*=\s*['"]arcade-launcher-v24['"]/);
  assert.match(swSource, /previous:\s*arcade-launcher-v24/);
});

test('player-art.js exposes mount/unmount/getCurrent and builds a resilient layer', () => {
  assert.match(playerArtSource, /^\s*\(\(\)\s*=>\s*\{/);
  assert.match(playerArtSource, /\}\)\(\);\s*$/);
  assert.match(playerArtSource, /window\.PlayerArt\s*=\s*\{\s*mount,\s*unmount,\s*getCurrent\s*\}/);
  assert.match(playerArtSource, /PlayerArtCore\.getArt/);
  assert.match(playerArtSource, /createElement\("div"\)/);
  assert.match(playerArtSource, /"aria-hidden",\s*"true"/);
  assert.match(playerArtSource, /player-art-side/);
  assert.match(playerArtSource, /createElement\("picture"\)/);
  assert.match(playerArtSource, /createElement\("source"\)/);
  assert.match(playerArtSource, /"media"/);
  assert.match(playerArtSource, /"srcset"/);
  assert.match(playerArtSource, /createElement\("img"\)/);
  assert.match(playerArtSource, /"draggable",\s*"false"/);
  assert.match(playerArtSource, /"decoding",\s*"async"/);
  assert.match(playerArtSource, /--player-art-h/);
  assert.match(playerArtSource, /--player-art-h2/);
  assert.match(playerArtSource, /data-player-art-platform/);
  assert.match(playerArtSource, /has-player-art/);
  assert.match(playerArtSource, /MutationObserver/);
  assert.match(playerArtSource, /childList:\s*true/);
  assert.match(playerArtSource, /observer\.disconnect\(\)/);
  assert.match(playerArtSource, /"error"/);
  assert.match(playerArtSource, /is-broken/);
  assert.match(playerArtSource, /addEventListener\("contextmenu",\s*contextMenuHandler\)/);
  assert.match(playerArtSource, /removeEventListener\("contextmenu",\s*contextMenuHandler\)/);
  assert.match(playerArtSource, /event\.clientX - hostRect\.left/);
  assert.match(playerArtSource, /event\.clientY - hostRect\.top/);
  assert.match(playerArtSource, /return currentId/);
});

test('player-art.js mount/observer/unmount behave correctly with a minimal DOM', () => {
  class FakeClassList {
    constructor() { this.set = new Set(); }
    add(...names) { for (const name of names) this.set.add(name); }
    remove(...names) { for (const name of names) this.set.delete(name); }
    contains(name) { return this.set.has(name); }
  }
  class FakeElement {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.children = [];
      this.parentNode = null;
      this.attributes = {};
      this.dataset = {};
      this.classList = new FakeClassList();
      this.style = { props: {}, setProperty(name, value) { this.props[name] = value; } };
      this.listeners = {};
      this._className = '';
      this._id = '';
    }
    get className() { return this._className; }
    set className(value) {
      this._className = String(value);
      this.classList = new FakeClassList();
      for (const name of this._className.split(/\s+/).filter(Boolean)) this.classList.add(name);
    }
    get id() { return this._id; }
    set id(value) { this._id = String(value); }
    get firstChild() { return this.children[0] || null; }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null; }
    removeAttribute(name) { delete this.attributes[name]; }
    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child);
      this.children.push(child);
      child.parentNode = this;
      return child;
    }
    insertBefore(child, ref) {
      if (child.parentNode) child.parentNode.removeChild(child);
      const idx = ref ? this.children.indexOf(ref) : -1;
      if (idx < 0) this.children.push(child);
      else this.children.splice(idx, 0, child);
      child.parentNode = this;
      return child;
    }
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx >= 0) this.children.splice(idx, 1);
      child.parentNode = null;
      return child;
    }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  }

  const view = new FakeElement('section');
  view.id = 'player-view';
  const host = new FakeElement('div');
  host.id = 'game';
  host.closest = (selector) => (selector === '#player-view' ? view : null);
  const document = {
    createElement(tag) { return new FakeElement(tag); },
    getElementById(id) { return id === 'player-view' ? view : null; },
  };

  const observers = [];
  class FakeMutationObserver {
    constructor(callback) {
      this.callback = callback;
      this.target = null;
      this.disconnected = false;
      observers.push(this);
    }
    observe(target, options) { this.target = target; this.options = options; }
    disconnect() { this.disconnected = true; }
    takeRecords() { return []; }
  }

  const art = {
    id: 'nes',
    name: 'Nintendo Entertainment System',
    shortLabel: 'NES',
    logo: '',
    hue: 214,
    hue2: 288,
    motif: 'test',
    assets: {
      desktop: 'assets/player-art/nes/desktop.svg',
      landscape: 'assets/player-art/nes/landscape.svg',
      portrait: 'assets/player-art/nes/portrait.svg',
    },
    sources: [
      { media: '(max-aspect-ratio: 4/5)', src: 'assets/player-art/nes/portrait.svg' },
      { media: '(min-aspect-ratio: 4/5) and (max-height: 640px)', src: 'assets/player-art/nes/landscape.svg' },
      { src: 'assets/player-art/nes/desktop.svg' },
    ],
  };
  let nextArt = art;
  const sandbox = {
    document,
    MutationObserver: FakeMutationObserver,
    PlayerArtCore: { getArt: () => nextArt },
  };
  sandbox.window = sandbox;
  vm.runInNewContext(playerArtSource, sandbox, { filename: 'player-art.js' });

  const api = sandbox.PlayerArt;
  assert.ok(api && typeof api.mount === 'function' && typeof api.unmount === 'function' && typeof api.getCurrent === 'function');
  assert.equal(api.getCurrent(), null);

  let returned = api.mount(host, { platform: 'nes' });
  assert.equal(returned, art);
  assert.equal(api.getCurrent(), 'nes');
  assert.equal(host.firstChild, host.children[0]);
  const layer = host.children[0];
  assert.equal(layer.id, 'player-art');
  assert.equal(layer.getAttribute('aria-hidden'), 'true');
  assert.equal(layer.style.props['--player-art-h'], '214');
  assert.equal(layer.style.props['--player-art-h2'], '288');
  assert.equal(host.getAttribute('data-player-art-platform'), 'nes');
  assert.equal(view.classList.contains('has-player-art'), true);
  assert.equal(layer.children.length, 2);
  const left = layer.children[0];
  const right = layer.children[1];
  assert.equal(left.classList.contains('player-art-side'), true);
  assert.equal(left.classList.contains('player-art-left'), true);
  assert.equal(right.classList.contains('player-art-right'), true);
  assert.equal(left.children.length, 3);
  assert.equal(left.children[0].tagName, 'SOURCE');
  assert.equal(left.children[0].getAttribute('media'), '(max-aspect-ratio: 4/5)');
  assert.equal(left.children[0].getAttribute('srcset'), 'assets/player-art/nes/portrait.svg');
  assert.equal(left.children[1].getAttribute('media'), '(min-aspect-ratio: 4/5) and (max-height: 640px)');
  const img = left.children[2];
  assert.equal(img.tagName, 'IMG');
  assert.equal(img.src, 'assets/player-art/nes/desktop.svg');
  assert.equal(img.alt, '');
  assert.equal(img.getAttribute('decoding'), 'async');

  const observer = observers[observers.length - 1];
  assert.equal(observer.target, host);
  assert.equal(observer.options.childList, true);

  // EmulatorJS clearing host.innerHTML triggers observer reattachment.
  host.removeChild(layer);
  assert.equal(host.children.length, 0);
  observer.callback();
  assert.equal(host.children[0], layer);
  assert.equal(layer.parentNode, host);

  // Broken wing cleanly unmounts the layer so the canvas can return to full width.
  img.listeners.error.forEach((fn) => fn());
  assert.equal(left.classList.contains('is-broken'), true);
  assert.equal(api.getCurrent(), null);
  assert.equal(host.children.length, 0);
  assert.equal(view.classList.contains('has-player-art'), false);
  assert.equal(observer.disconnected, true);

  // Idempotent re-mount replaces observer/layer rather than stacking them.
  api.mount(host, { platform: 'nes' });
  const remountedLayer = host.children[0];
  assert.equal(host.children.length, 1);
  assert.equal(remountedLayer.id, 'player-art');
  api.mount(host, { platform: 'nes' });
  assert.equal(remountedLayer.parentNode, null);
  assert.equal(host.children.length, 1);
  assert.equal(host.children[0].id, 'player-art');

  // Unknown platform clears state and removes everything.
  nextArt = null;
  assert.equal(api.mount(host, { platform: 'unknown' }), null);
  assert.equal(api.getCurrent(), null);
  assert.equal(host.children.length, 0);
  assert.equal(host.getAttribute('data-player-art-platform'), null);
  assert.equal(view.classList.contains('has-player-art'), false);
  assert.equal(observers[observers.length - 1].disconnected, true);

  // unmount is safe when nothing is mounted.
  api.unmount();
  assert.equal(api.getCurrent(), null);
});

console.log('player art UI tests passed');
