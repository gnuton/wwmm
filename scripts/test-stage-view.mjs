import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const stageViewSource = readFileSync(new URL("../stage-view.js", import.meta.url), "utf8");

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
    "platformDisplayLabel",
    "hueForKey",
    "platformHue",
    "gameMeta",
    "neighborItems",
    "gameBackgroundUrl",
    "gameShotUrl",
    "initialsFor",
  ]) {
    assert.equal(typeof module.exports[name], "function", `${name} is exported`);
  }
  return module.exports;
}

const StageView = loadStageView();
const {
  platformDisplayLabel,
  hueForKey,
  platformHue,
  gameMeta,
  neighborItems,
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

console.log("stage-view tests passed");
