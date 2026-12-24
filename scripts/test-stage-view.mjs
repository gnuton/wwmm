import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const stageViewSource = readFileSync(new URL("../stage-view.js", import.meta.url), "utf8");
const stylesSource = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const indexSource = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function loadStageView() {
  const module = { exports: {} };
  const fakeWindow = {};
  new Function("module", "window", stageViewSource)(module, fakeWindow);
  assert.equal(fakeWindow.StageView, module.exports, "window.StageView and module.exports must match");

  const browserWindow = {};
  new Function("module", "window", stageViewSource)(undefined, browserWindow);
  assert.equal(typeof browserWindow.StageView.createStageView, "function", "browser global must work without module");

  const bareModule = { exports: {} };
  new Function("module", stageViewSource)(bareModule);
  assert.equal(typeof bareModule.exports.createStageView, "function", "module.exports must work without window");

  for (const name of [
    "createStageView",
    "letterIntroSequence",
    "resolveSwipeRelease",
    "platformDisplayLabel",
    "platformLogoUrl",
    "hueForKey",
    "platformHue",
    "gameMeta",
    "neighborItems",
    "wheelNeighborEntries",
    "gameBackgroundUrl",
    "gameShotUrl",
    "initialsFor",
  ]) {
    assert.equal(typeof module.exports[name], "function", `${name} is exported`);
  }
  assert.equal(typeof module.exports.MOTION, "object");
  return module.exports;
}

const StageView = loadStageView();
const {
  letterIntroSequence,
  resolveSwipeRelease,
  MOTION,
  platformDisplayLabel,
  platformLogoUrl,
  hueForKey,
  platformHue,
  gameMeta,
  neighborItems,
  wheelNeighborEntries,
  gameBackgroundUrl,
  gameShotUrl,
  initialsFor,
} = StageView;

// 1. Platform labels: ids, "Console / Name" segments, abbreviations, fallback.
assert.deepEqual(
  ["mame", "arcade", "Arcade / MAME", "nes", "snes", "gba", "  ", ""].map(platformDisplayLabel),
  ["MAME", "MAME", "MAME", "NES", "SNES", "GBA", "Platform", "Platform"],
);
assert.equal(platformDisplayLabel({ key: "mame", label: "Arcade / MAME" }), "MAME");
assert.equal(platformDisplayLabel({ platformId: "nes", label: "Nintendo Entertainment System" }), "NES");
assert.equal(platformDisplayLabel({ shortLabel: "Game Boy" }), "Game Boy");
assert.equal(platformDisplayLabel(null), "Platform");

// 1b. Platform logo mapping (ids/aliases/labels) and local SVG assets.
assert.equal(platformLogoUrl("mame"), "assets/logos/mame.svg");
assert.equal(platformLogoUrl("arcade"), "assets/logos/mame.svg");
assert.equal(platformLogoUrl("Arcade / MAME"), "assets/logos/mame.svg");
assert.equal(platformLogoUrl({ platformId: "mame", label: "Arcade / MAME" }), "assets/logos/mame.svg");
assert.equal(platformLogoUrl("nes"), "assets/logos/nes.svg");
assert.equal(platformLogoUrl("famicom"), "assets/logos/nes.svg");
assert.equal(platformLogoUrl({ platformId: "nes", label: "Nintendo Entertainment System" }), "assets/logos/nes.svg");
assert.equal(platformLogoUrl("snes"), "assets/logos/snes.svg");
assert.equal(platformLogoUrl("sfc"), "assets/logos/snes.svg");
assert.equal(platformLogoUrl({ key: "snes" }), "assets/logos/snes.svg");
assert.equal(platformLogoUrl("sega-md"), "assets/logos/sega-md.svg");
assert.equal(platformLogoUrl("genesis"), "assets/logos/sega-md.svg");
assert.equal(platformLogoUrl("megadrive"), "assets/logos/sega-md.svg");
assert.equal(platformLogoUrl({ platformId: "genesis", label: "Genesis" }), "assets/logos/sega-md.svg");
assert.equal(platformLogoUrl("Sega Mega Drive / Genesis"), "assets/logos/sega-md.svg");
assert.equal(platformLogoUrl("c64"), "assets/logos/c64.svg");
assert.equal(platformLogoUrl("commodore-64"), "assets/logos/c64.svg");
assert.equal(platformLogoUrl({ label: "Commodore 64" }), "assets/logos/c64.svg");
assert.equal(platformLogoUrl("dos"), "assets/logos/dos.svg");
assert.equal(platformLogoUrl({ platformId: "dos", label: "DOS" }), "assets/logos/dos.svg");
assert.equal(platformLogoUrl("gb"), "assets/logos/gb.svg");
assert.equal(platformLogoUrl({ platformId: "gb", label: "Game Boy" }), "assets/logos/gb.svg");
assert.equal(platformLogoUrl("gbc"), "assets/logos/gbc.svg");
assert.equal(platformLogoUrl({ platformId: "gbc", label: "Game Boy Color" }), "assets/logos/gbc.svg");
assert.equal(platformLogoUrl("gba"), "assets/logos/gba.svg");
assert.equal(platformLogoUrl({ platformId: "gba", label: "Game Boy Advance" }), "assets/logos/gba.svg");
assert.equal(platformLogoUrl("sms"), "assets/logos/sms.svg");
assert.equal(platformLogoUrl({ platformId: "sms", label: "Sega Master System" }), "assets/logos/sms.svg");
assert.equal(platformLogoUrl("gg"), "assets/logos/gg.svg");
assert.equal(platformLogoUrl({ platformId: "gg", label: "Sega Game Gear" }), "assets/logos/gg.svg");
assert.equal(platformLogoUrl("pce"), "assets/logos/pce.svg");
assert.equal(platformLogoUrl({ platformId: "pce", label: "PC Engine / TurboGrafx-16" }), "assets/logos/pce.svg");
assert.equal(platformLogoUrl("ngp"), "assets/logos/ngp.svg");
assert.equal(platformLogoUrl({ platformId: "ngp", label: "Neo Geo Pocket" }), "assets/logos/ngp.svg");
assert.equal(platformLogoUrl("ws"), "assets/logos/ws.svg");
assert.equal(platformLogoUrl({ platformId: "ws", label: "WonderSwan" }), "assets/logos/ws.svg");
assert.equal(platformLogoUrl("atari-2600"), "assets/logos/atari-2600.svg");
assert.equal(platformLogoUrl({ platformId: "atari-2600", label: "Atari 2600" }), "assets/logos/atari-2600.svg");
assert.equal(platformLogoUrl("atari-5200"), "assets/logos/atari-5200.svg");
assert.equal(platformLogoUrl({ platformId: "atari-5200", label: "Atari 5200" }), "assets/logos/atari-5200.svg");
assert.equal(platformLogoUrl("atari-7800"), "assets/logos/atari-7800.svg");
assert.equal(platformLogoUrl({ platformId: "atari-7800", label: "Atari 7800" }), "assets/logos/atari-7800.svg");
assert.equal(platformLogoUrl("atari-lynx"), "assets/logos/atari-lynx.svg");
assert.equal(platformLogoUrl({ platformId: "atari-lynx", label: "Atari Lynx" }), "assets/logos/atari-lynx.svg");
assert.equal(platformLogoUrl("virtual-boy"), "assets/logos/virtual-boy.svg");
assert.equal(platformLogoUrl({ platformId: "virtual-boy", label: "Virtual Boy" }), "assets/logos/virtual-boy.svg");
assert.equal(platformLogoUrl("coleco"), "assets/logos/coleco.svg");
assert.equal(platformLogoUrl({ platformId: "coleco", label: "ColecoVision" }), "assets/logos/coleco.svg");
assert.equal(platformLogoUrl("scummvm"), "assets/logos/scummvm.svg");
assert.equal(platformLogoUrl("scumm"), "assets/logos/scummvm.svg");
assert.equal(platformLogoUrl({ platformId: "scummvm", label: "ScummVM" }), "assets/logos/scummvm.svg");
assert.equal(platformLogoUrl({ platformId: "favorites", key: "__favorites__", label: "Favorites" }), null);
assert.equal(platformLogoUrl({ key: "unknown", label: "Unknown System" }), null);
assert.equal(platformLogoUrl(""), null);
assert.equal(platformLogoUrl(null), null);
for (const file of [
  "mame.svg", "nes.svg", "snes.svg", "sega-md.svg", "c64.svg",
  "dos.svg", "gb.svg", "gbc.svg", "gba.svg", "sms.svg", "gg.svg", "pce.svg",
  "ngp.svg", "ws.svg", "atari-2600.svg", "atari-5200.svg", "atari-7800.svg",
  "atari-lynx.svg", "virtual-boy.svg", "coleco.svg", "scummvm.svg",
]) {
  const source = readFileSync(new URL(`../assets/logos/${file}`, import.meta.url), "utf8");
  assert.ok(source.length > 500, `${file} logo is non-empty`);
  assert.match(source, /<svg\b/i, `${file} is an SVG image`);
  assert.doesNotMatch(source, /<script\b|<foreignObject\b|javascript:/i, `${file} has no scripts`);
  assert.doesNotMatch(source, /(?:xlink:)?href\s*=\s*["']https?:|url\(\s*["']?https?:/i, `${file} has no external dependencies`);
}

// 2. Deterministic game hue in 0..359.
assert.equal(hueForKey("mame:batman"), hueForKey("mame:batman"));
assert.ok(Number.isInteger(hueForKey("mame:batman")));
for (const key of ["mame:batman", "mame:pacman", "", "nes:contra", "snes:zelda"]) {
  const hue = hueForKey(key);
  assert.ok(hue >= 0 && hue <= 359 && Number.isInteger(hue), `hue in range for ${JSON.stringify(key)}`);
}
assert.notEqual(hueForKey("mame:batman"), hueForKey("mame:pacman"));

// 3. Platform hues and default.
assert.deepEqual(
  ["mame", "arcade", "nes", "snes", "gb", "gba", "genesis", "megadrive", "unknown"].map(platformHue),
  [38, 38, 8, 275, 95, 95, 215, 215, 210],
);
assert.equal(platformHue(undefined), 210);
assert.equal(platformHue("MAME"), 38);

// 4. Game metadata: creator, year, genre, players, buttons/control, no dangling separators.
assert.equal(
  gameMeta({
    developer: "Atari Games",
    manufacturer: "Atari",
    year: 1991,
    genre: "Platform / Fighter Scrolling",
    players: "1",
    buttons: 2,
    control: "8-way joystick, 2 buttons",
  }),
  "Atari Games · 1991 · Platform / Fighter Scrolling · 1 player · 2 buttons",
);
assert.equal(
  gameMeta({ manufacturer: "Konami", year: 1988, players: 2, control: "Joystick" }),
  "Konami · 1988 · 2 players · Joystick",
);
assert.equal(gameMeta({ title: "Bare", buttons: 1 }), "1 button");
assert.equal(gameMeta({}), "");
assert.equal(gameMeta(null), "");

// 5. Circular neighbors.
assert.deepEqual(neighborItems(["a", "b", "c"], 0), { prev: "c", next: "b" });
assert.deepEqual(neighborItems(["a", "b", "c"], 2), { prev: "b", next: "a" });
assert.deepEqual(neighborItems(["a", "b"], 0), { prev: "b", next: "b" });
assert.deepEqual(neighborItems(["a"], 0), { prev: null, next: null });
assert.deepEqual(neighborItems([], 0), { prev: null, next: null });

// 5b. Multi-neighbour wheel entries: up to 10 above/below, farthest first above, nearest first below.
{
  const letters = Array.from({ length: 27 }, (_, i) => String.fromCharCode(65 + i));
  const wide = wheelNeighborEntries(letters, 10, 10);
  assert.equal(wide.prev.length, 10, "ten previous entries above");
  assert.equal(wide.next.length, 10, "ten next entries below");
  assert.equal(wide.prev[0].item, "A", "farthest previous is first in DOM order");
  assert.equal(wide.prev[9].item, "J", "nearest previous is last in DOM order");
  assert.equal(wide.next[0].item, "L", "nearest next is first in DOM order");
  assert.equal(wide.next[9].item, "U", "farthest next is last in DOM order");
  const five = wheelNeighborEntries(["a", "b", "c", "d", "e"], 0, 10);
  assert.deepEqual(five.prev.map((e) => e.item), ["d", "e"]);
  assert.deepEqual(five.next.map((e) => e.item), ["b", "c"]);
  const four = wheelNeighborEntries(["a", "b", "c", "d"], 0, 10);
  assert.deepEqual(four.prev.map((e) => e.item), ["d"]);
  assert.deepEqual(four.next.map((e) => e.item), ["b", "c"]);
  const two = wheelNeighborEntries(["a", "b"], 0, 10);
  assert.deepEqual(two.prev, []);
  assert.deepEqual(two.next.map((e) => e.item), ["b"]);
  const narrow = wheelNeighborEntries(letters, 10, 1);
  assert.equal(narrow.prev.length, 1);
  assert.equal(narrow.next.length, 1);
  assert.deepEqual(wheelNeighborEntries(["a"], 0, 10), { prev: [], next: [] });
}

// 6. Background and monitor image URL selection.
assert.equal(gameBackgroundUrl({ imageTitle: "title.webp", image: "shot.webp" }), "title.webp");
assert.equal(gameBackgroundUrl({ image: "shot.webp" }), "shot.webp");
assert.equal(gameBackgroundUrl({}), null);
assert.equal(gameShotUrl({ imageTitle: "title.webp", image: "shot.webp" }), "shot.webp");
assert.equal(gameShotUrl({ imageTitle: "title.webp" }), "title.webp");
assert.equal(gameShotUrl(null), null);

// 7. Initials fallback.
assert.deepEqual(
  ["Street Fighter II' Champion Edition", "Pac-Man", "Batman", "super mario bros.", "", null].map(initialsFor),
  ["SFIC", "PM", "B", "SMB", "ARC", "ARC"],
);

// 8. Letter intro sequences: available following letters in reverse, no "#" wrap.
assert.deepEqual(
  letterIntroSequence([{ key: "#" }, { key: "A" }, { key: "B" }, { key: "C" }], "A"),
  ["C", "B", "A"],
);
assert.deepEqual(letterIntroSequence([{ key: "A" }, { key: "B" }], "A"), ["B", "A"]);
assert.deepEqual(letterIntroSequence([{ key: "A" }], "A"), ["A"]);
assert.deepEqual(letterIntroSequence([{ key: "Z" }, { key: "A" }], "A"), ["A"], "never wraps through #/Z");
assert.deepEqual(letterIntroSequence([{ key: "A" }, { key: "B" }, { key: "D" }], "A"), ["B", "A"]);
assert.deepEqual(letterIntroSequence([{ key: "A" }, { key: "C" }, { key: "D" }], "A"), ["C", "A"]);
assert.deepEqual(letterIntroSequence([{ key: "#" }], "#"), ["#"]);
assert.ok(MOTION.introMaxMs < 800);
{
  let total = MOTION.introHoldMs;
  for (let i = 1; i < 3; i += 1) total += MOTION.introStepMs + MOTION.introHoldMs;
  total = total - MOTION.introHoldMs + MOTION.introSettleMs;
  assert.ok(total < 800 && total <= MOTION.introMaxMs, `intro duration ${total}ms stays under 800ms`);
}

// 9. Swipe release decisions: slop, distance/flick thresholds, axis lock, direction mapping.
{
  const width = 360;
  assert.equal(resolveSwipeRelease({ dx: 5, dy: 1, width }).axis, "none");
  assert.equal(resolveSwipeRelease({ dx: 20, dy: 1, width }).commit, false, "slow short drag snaps back");
  assert.equal(resolveSwipeRelease({ dx: -90, dy: 0, width }).commit, true, "25% threshold commits");
  assert.equal(resolveSwipeRelease({ dx: -90, dy: 0, width }).direction, 1, "left swipe = next");
  assert.equal(resolveSwipeRelease({ dx: 90, dy: 0, width }).direction, -1, "right swipe = previous");
  assert.equal(resolveSwipeRelease({ dx: -40, dy: 5, width, velocityX: -0.5 }).commit, true, "fast flick commits below distance threshold");
  assert.equal(resolveSwipeRelease({ dx: -40, dy: 5, width, velocityX: 0.5 }).commit, false, "opposite velocity does not commit");
  assert.equal(resolveSwipeRelease({ dx: 10, dy: -80, width }).axis, "vertical");
  assert.equal(resolveSwipeRelease({ dx: 10, dy: -80, width }).direction, 1);
  assert.equal(resolveSwipeRelease({ dx: 10, dy: -10, width }).axis, "vertical", "diagonal favors vertical on tie");
  const clamped = resolveSwipeRelease({ dx: -9999, dy: 0, width });
  assert.equal(clamped.progress, 1);
  const height = 400;
  assert.equal(resolveSwipeRelease({ dx: 0, dy: -60, width, height }).commit, false, "short vertical drag below 25% height snaps back");
  assert.equal(resolveSwipeRelease({ dx: 0, dy: -60, width, height }).progress, 0.15, "vertical progress follows finger over viewport height");
  assert.equal(resolveSwipeRelease({ dx: 0, dy: -120, width, height }).commit, true, "25% vertical drag commits");
  assert.equal(resolveSwipeRelease({ dx: 0, dy: -120, width, height }).progress, 1, "committed vertical swipe targets next slot");
  assert.equal(resolveSwipeRelease({ dx: 0, dy: 120, width, height }).direction, -1, "downward swipe selects previous");
  assert.equal(resolveSwipeRelease({ dx: 0, dy: -30, width, height, velocityY: -0.5 }).commit, true, "fast vertical flick commits");
}

// 10. CSS/HTML guardrails: ghost token suppression, overlay animation off, eager monitor images.
{
  const introRuleMatch = stylesSource.match(/\.sentence-letter-reel\.is-intro-active\s*>\s*\.sentence-token:not\(\.letter-intro-overlay\)\s*\{([^}]*)\}/);
  assert.ok(introRuleMatch, "intro real-token suppression rule exists");
  assert.match(introRuleMatch[1], /animation:\s*none\s*!important/);
  assert.match(introRuleMatch[1], /transition:\s*none\s*!important/);
  assert.match(introRuleMatch[1], /opacity:\s*0\s*!important/);
  const baseLetterRule = stylesSource.match(/\.sentence-letter-reel\s*>\s*\.sentence-token\.is-letter\s*\{([^}]*)\}/);
  assert.ok(baseLetterRule, "letter reel token base rule exists");
  assert.match(baseLetterRule[1], /animation:\s*none/);
  assert.match(baseLetterRule[1], /transition:\s*none/);
  const overlayRuleMatch = stylesSource.match(/\.letter-intro-overlay\s*\{([^}]*)\}/);
  assert.ok(overlayRuleMatch, "letter overlay rule exists");
  assert.match(overlayRuleMatch[1], /animation:\s*none\s*!important/);
  assert.match(overlayRuleMatch[1], /transition:\s*none\s*!important/);
  const shots = indexSource.match(/<img[^>]+class="monitor-shot"[^>]*>/g) || [];
  assert.equal(shots.length, 2, "two monitor image layers exist");
  for (const tag of shots) assert.match(tag, /loading="eager"/, "monitor layers are eager-loaded");
  assert.match(stylesSource, /\.monitor-shot\.is-pending\s*\{\s*visibility:\s*hidden;\s*\}/);
  assert.match(stylesSource, /\.sentence-wheel\s*\{[^}]*flex-direction:\s*column/, "sentence wheel stacks neighbours and sentence vertically");
  assert.match(stylesSource, /\.wheel-neighbor\s*\{[^}]*line-height:\s*1\.05/, "neighbour rows have compact line height");
  assert.match(stylesSource, /\.sentence-wheel\s*\{[^}]*--wheel-neighbor-scale:/, "neighbour scale is a wheel variable");
  assert.match(stylesSource, /\.wheel-ghost\s*\{[^}]*position:\s*fixed\s*!important/, "active-value ghost is detached for FLIP motion");
  assert.match(stylesSource, /\.wheel-morph-ghost\s*\{[^}]*position:\s*fixed\s*!important/, "single-line morph ghost is detached for FLIP motion");
  assert.match(stylesSource, /#stage\[data-level="platform"\] \.sentence\s*\{[^}]*flex-wrap:\s*nowrap/, "platform sentence keeps lead and logo on one line");
  assert.match(stylesSource, /\.sentence-token\.is-platform\.has-platform-logo\s*\{[^}]*min-height:\s*\.68em/, "active platform logo row keeps a stable height");
  assert.match(stageViewSource, /level === "platform" \? "short"/, "platform level uses a stable title-length bucket");
  assert.doesNotMatch(stylesSource, /\.stage-rail|\.title-viewport|\.title-slot/, "old rail and title reel styles removed");
  assert.doesNotMatch(stageViewSource, /function buildRail|function transitionTitle/, "old rail and title reel logic removed");
  assert.match(stageViewSource, /function transitionWheel\(/, "wheel transition helper exists");
  assert.match(indexSource, /id="sentence-wheel"/, "wheel wrapper exists in markup");
  assert.match(indexSource, /id="wheel-prev-list"/, "previous neighbour list exists in markup");
  assert.match(indexSource, /id="wheel-next-list"/, "next neighbour list exists in markup");
  assert.doesNotMatch(indexSource, /id="stage-rail"/, "old rail markup removed");
  assert.match(stylesSource, /\.wheel-side-item|\.wheel-neighbor\.is-distance-10/, "distance styling exists up to ten neighbours");
  assert.match(stylesSource, /\.wheel-side\s*\{[^}]*overflow:\s*hidden/, "side lists clip scrolling tracks");
  assert.match(indexSource, /class="stage-aside"/, "desktop aside wrapper exists");
  assert.match(indexSource, /class="stage-details"/, "game info/actions are grouped under the visual");
  assert.match(stylesSource, /\.stage-details\s*\{[^}]*flex-direction:\s*column/, "details stack under the visual on desktop");
  assert.match(stylesSource, /\.stage-details \.stage-meta\s*\{[^}]*margin-top:\s*0/, "meta sits under the picture");
  assert.match(stylesSource, /\.sentence-token\.is-active\s*\{[^}]*animation:\s*none/, "active token CSS animation does not fight wheel motion");
  assert.match(stylesSource, /\.sentence-token\.is-done \.platform-logo\s*\{/, "platform breadcrumb logo is styled");
  assert.doesNotMatch(stylesSource, /\.wheel-neighbor\s*\{[^}]*transition:[^}]*opacity/, "neighbour opacity is not transitioned during scrub");
  assert.match(stylesSource, /\.sentence-wheel\s*\{[^}]*--wheel-indent:\s*0px/, "wheel indent CSS variable exists");
  assert.match(stylesSource, /\.wheel-side\s*\{[^}]*padding-left:\s*var\(--wheel-indent/, "side wheel lists shift by the active indent");
  assert.match(stylesSource, /\.wheel-neighbor-label\s*\{[^}]*text-overflow:\s*ellipsis/, "neighbour labels wrap in an ellipsis container");
  assert.match(stylesSource, /\.sentence-token\.is-platform \.platform-logo\s*\{/, "active platform logo sizing exists");
  assert.match(stylesSource, /\.wheel-neighbor \.platform-logo\s*\{/, "neighbour platform logo sizing exists");
  assert.match(stylesSource, /\.sentence-token\.is-platform\.has-platform-logo\.is-active[\s\S]*?background:\s*none/, "active logo opts out of text gradient clipping");
  assert.match(stageViewSource, /platformLogoUrl/, "stage view maps platform ids to local logos");
  assert.match(stageViewSource, /--wheel-indent/, "stage view sets the dynamic wheel indent variable");
  assert.match(stageViewSource, /addEventListener\("resize", handleViewportResize/, "wheel indent updates on window resize");
}

console.log("stage-view tests passed");
