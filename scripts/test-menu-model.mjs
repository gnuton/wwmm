import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const PlatformRegistry = require("../platform-registry.cjs");
const menuModelSource = readFileSync(new URL("../menu-model.js", import.meta.url), "utf8");

function loadMenuModel() {
  const module = { exports: {} };
  const fakeWindow = {};
  const run = new Function("module", "window", menuModelSource);
  run(module, fakeWindow);
  assert.equal(fakeWindow.MenuModel, module.exports, "window.MenuModel and module.exports must match");
  assert.equal(typeof module.exports.buildMenu, "function");

  const browserWindow = {};
  new Function("module", "window", menuModelSource)(undefined, browserWindow);
  assert.equal(typeof browserWindow.MenuModel.buildMenu, "function", "browser global must work without module");
  assert.deepEqual(
    browserWindow.MenuModel.foldInitial("Éxerion"),
    module.exports.foldInitial("Éxerion"),
  );
  return module.exports;
}

const MenuModel = loadMenuModel();
const { buildMenu, foldInitial, initialFor } = MenuModel;

const fixturePlatforms = {
  schemaVersion: 1,
  platforms: [
    {
      id: "mame",
      label: "Arcade / MAME",
      shortLabel: "Arcade",
      order: 20,
      aliases: ["arcade"],
      romExtensions: [".zip"],
      defaultCore: "arcade",
      allowedCores: ["arcade", "fbneo"],
      localDirs: ["roms/mame"],
    },
    {
      id: "nes",
      label: "Nintendo Entertainment System",
      shortLabel: "NES",
      order: 40,
      aliases: ["famicom"],
      romExtensions: [".nes"],
      defaultCore: "fceumm",
      allowedCores: ["fceumm", "nestopia"],
      localDirs: ["roms/nes"],
    },
    {
      id: "gb",
      label: "Game Boy",
      shortLabel: "GB",
      order: 30,
      aliases: ["gameboy"],
      romExtensions: [".gb"],
      defaultCore: "gambatte",
      allowedCores: ["gambatte"],
      localDirs: ["roms/gb"],
    },
    {
      id: "sega",
      label: "Sega Genesis",
      shortLabel: "Genesis",
      order: 10,
      aliases: ["genesis", "megadrive"],
      romExtensions: [".md"],
      defaultCore: "genesis_plus_gx",
      allowedCores: ["genesis_plus_gx"],
      localDirs: ["roms/sega"],
    },
    {
      id: "atari",
      label: "Atari 2600",
      shortLabel: "Atari",
      order: 50,
      aliases: ["2600"],
      romExtensions: [".a26"],
      defaultCore: "stella",
      allowedCores: ["stella"],
      localDirs: ["roms/atari"],
    },
  ],
};

const fixtureEntries = [
  {
    id: "contra",
    gameKey: "mame:contra",
    platform: "mame",
    title: "Contra (Arcade)",
    developer: "Konami",
    manufacturer: "Konami",
    year: 1987,
    tags: ["run-and-gun", "co-op", "action"],
  },
  {
    id: "1942",
    gameKey: "mame:1942",
    platform: "mame",
    title: "1942",
    manufacturer: "Capcom",
    year: 1984,
    tags: ["shooter"],
  },
  {
    id: "88games",
    gameKey: "mame:88games",
    platform: "arcade",
    title: "'88 Games",
    manufacturer: "Konami",
    year: 1988,
    tags: ["sports"],
  },
  {
    id: "akumajo",
    gameKey: "mame:akumajo",
    platform: "mame",
    title: "悪魔城ドラキュラ",
    developer: "Konami",
    year: 1986,
    tags: ["action"],
  },
  {
    id: "exerion",
    gameKey: "mame:exerion",
    platform: "mame",
    title: "Éxerion",
    developer: "Jaleco",
    year: 1984,
    tags: ["shooter"],
  },
  {
    id: "batman",
    gameKey: "mame:batman",
    platform: "mame",
    title: "Batman",
    manufacturer: "Data East",
    year: 1990,
    tags: ["action"],
  },
  {
    id: "contra",
    gameKey: "nes:contra",
    platform: "famicom",
    title: "Contra (NES)",
    developer: "Konami",
    manufacturer: "Nintendo",
    year: 1988,
    tags: ["action", "co-op"],
  },
  {
    id: "megaman2",
    gameKey: "nes:megaman2",
    platform: "nes",
    title: "Mega Man 2",
    developer: "Capcom",
    year: 1988,
    tags: ["platformer"],
  },
  {
    id: "megaman10",
    gameKey: "nes:megaman10",
    platform: "nes",
    title: "Mega Man 10",
    developer: "Capcom",
    year: 2010,
    tags: ["platformer"],
  },
  {
    id: "zelda",
    gameKey: "nes:zelda",
    platform: "nes",
    title: "The Legend of Zelda",
    developer: "Nintendo",
    year: 1986,
    tags: ["adventure"],
  },
  {
    id: "pokemon-red",
    gameKey: "gb:pokemon-red",
    platform: "gb",
    title: "Pokémon Red",
    developer: "Game Freak",
    manufacturer: "Nintendo",
    year: 1996,
    tags: ["rpg", "monsters"],
  },
  {
    id: "tetris",
    gameKey: "gb:tetris",
    platform: "gameboy",
    title: "Tetris",
    manufacturer: "Nintendo",
    year: 1989,
    tags: ["puzzle"],
  },
  {
    id: "run-boy",
    gameKey: "gb:run-boy",
    platform: "gb",
    title: "Run Boy",
    developer: "Alpha Team",
    year: 1990,
    tags: ["platformer"],
  },
  {
    id: "super-run",
    gameKey: "gb:super-run",
    platform: "gb",
    title: "Super Run",
    developer: "Beta Team",
    year: 1991,
    tags: ["platformer"],
  },
  {
    id: "overrun",
    gameKey: "gb:overrun",
    platform: "gb",
    title: "Overrun",
    developer: "Gamma Team",
    year: 1992,
    tags: ["racing"],
  },
  {
    id: "sonic-b",
    gameKey: "sega:sonic-b",
    platform: "sega",
    title: "Sonic the Hedgehog",
    developer: "Sonic Team",
    manufacturer: "Sega",
    year: 1991,
    tags: ["platformer"],
  },
  {
    id: "sonic-a",
    gameKey: "sega:sonic-a",
    platform: "sega",
    title: "Sonic the Hedgehog",
    developer: "Sonic Team",
    manufacturer: "Sega",
    year: 1991,
    tags: ["platformer"],
  },
  {
    id: "columns",
    gameKey: "sega:columns",
    platform: "megadrive",
    title: "Columns",
    tags: ["puzzle"],
  },
];

// 1. Initial folding.
assert.equal(foldInitial("Éxerion"), "E");
assert.equal(initialFor("Ångström"), "A");
assert.equal(foldInitial("Über"), "U");
assert.equal(foldInitial("Øresund"), "O");
assert.equal(foldInitial("Łódź"), "L");
assert.equal(foldInitial("ßeta"), "S");
assert.equal(foldInitial("  spaced"), "S");
assert.equal(foldInitial("1942"), "#");
assert.equal(foldInitial("'88 Games"), "#");
assert.equal(foldInitial("悪魔城ドラキュラ"), "#");
assert.equal(foldInitial("@home"), "#");
assert.equal(foldInitial("Ωmega"), "#");
assert.equal(foldInitial(""), "#");
assert.equal(foldInitial(null), "#");

const registry = PlatformRegistry.create(fixturePlatforms);
const entriesSnapshot = JSON.stringify(fixtureEntries);
const platformsSnapshot = JSON.stringify(fixturePlatforms);
const listedBefore = JSON.stringify(registry.list());
const entries = fixtureEntries;
const model = buildMenu({ entries, registry });

// 2. Root wheel: registry order, only non-empty platforms, counts and category shape.
const root = model.getRoot();
assert.equal(model.getWheel("/"), root);
assert.equal(root.path, "/");
assert.equal(root.level, "platform");
assert.ok(typeof root.eyebrow === "string" && root.eyebrow.length > 0);
assert.ok(typeof root.title === "string" && root.title.length > 0);
assert.equal(root.gameCount, 18);
assert.deepEqual(root.items.map((item) => item.key), ["sega", "mame", "gb", "nes"]);
assert.deepEqual(root.items.map((item) => item.label), [
  "Sega Genesis",
  "Arcade / MAME",
  "Game Boy",
  "Nintendo Entertainment System",
]);
assert.deepEqual(root.items.map((item) => item.gameCount), [3, 6, 5, 4]);
assert.deepEqual(root.items.map((item) => item.targetPath), ["/sega", "/mame", "/gb", "/nes"]);
for (const item of root.items) {
  assert.equal(item.kind, "category");
  assert.equal(item.platformId, item.key);
  assert.equal(item.platformLabel, item.label);
  assert.equal(item.meta, `${item.gameCount} ${item.gameCount === 1 ? "game" : "games"}`);
  assert.equal("bucket" in item, false);
  assert.ok(item.gameCount > 0);
}
assert.equal(root.items.some((item) => item.key === "atari"), false, "empty platform must be omitted");
assert.equal(model.getWheel("/atari"), null);

// 3. Platform wheels: only non-empty letter buckets, # then A-Z.
const segaWheel = model.getWheel("/sega");
assert.equal(segaWheel.path, "/sega");
assert.equal(segaWheel.level, "letter");
assert.equal(segaWheel.platformId, "sega");
assert.equal(segaWheel.platformLabel, "Sega Genesis");
assert.equal(segaWheel.gameCount, 3);
assert.ok(typeof segaWheel.eyebrow === "string" && segaWheel.eyebrow.length > 0);
assert.ok(typeof segaWheel.title === "string" && segaWheel.title.length > 0);
assert.deepEqual(segaWheel.items.map((item) => item.key), ["C", "S"]);
assert.deepEqual(segaWheel.items.map((item) => item.label), ["C", "S"]);
assert.deepEqual(segaWheel.items.map((item) => item.gameCount), [1, 2]);
assert.deepEqual(segaWheel.items.map((item) => item.meta), ["1 game", "2 games"]);
assert.deepEqual(segaWheel.items.map((item) => item.targetPath), ["/sega/C", "/sega/S"]);
for (const item of segaWheel.items) {
  assert.equal(item.kind, "category");
  assert.equal(item.platformId, "sega");
  assert.equal(item.platformLabel, "Sega Genesis");
  assert.equal(item.bucket, item.key);
}

const mameWheel = model.getWheel("/mame");
assert.equal(mameWheel.gameCount, 6);
assert.deepEqual(mameWheel.items.map((item) => item.key), ["#", "B", "C", "E"]);
assert.deepEqual(mameWheel.items.map((item) => item.label), ["#", "B", "C", "E"]);
assert.deepEqual(mameWheel.items.map((item) => item.gameCount), [3, 1, 1, 1]);
assert.deepEqual(mameWheel.items.map((item) => item.meta), ["3 games", "1 game", "1 game", "1 game"]);
assert.equal(mameWheel.items[0].targetPath, "/mame/%23");
assert.equal(mameWheel.items[0].bucket, "#");

const gbWheel = model.getWheel("/gb");
assert.equal(gbWheel.gameCount, 5);
assert.deepEqual(gbWheel.items.map((item) => item.key), ["O", "P", "R", "S", "T"]);

const nesWheel = model.getWheel("/nes");
assert.equal(nesWheel.gameCount, 4);
assert.deepEqual(nesWheel.items.map((item) => item.key), ["C", "M", "T"]);
assert.deepEqual(nesWheel.items.map((item) => item.gameCount), [1, 2, 1]);

// All platform wheels contain only non-empty buckets and consistent counts.
for (const rootItem of root.items) {
  const wheel = model.getWheel(rootItem.targetPath);
  assert.ok(wheel);
  assert.equal(wheel.level, "letter");
  assert.equal(wheel.items.length > 0, true);
  assert.equal(wheel.gameCount, rootItem.gameCount);
  assert.equal(wheel.items.reduce((sum, item) => sum + item.gameCount, 0), wheel.gameCount);
  for (const letterItem of wheel.items) {
    assert.ok(letterItem.gameCount > 0);
    assert.equal(letterItem.meta, `${letterItem.gameCount} ${letterItem.gameCount === 1 ? "game" : "games"}`);
    const letterWheel = model.getWheel(letterItem.targetPath);
    assert.ok(letterWheel);
    assert.equal(letterWheel.level, "game");
    assert.equal(letterWheel.gameCount, letterItem.gameCount);
    assert.equal(letterWheel.items.length, letterItem.gameCount);
  }
}

// 4. Letter wheels: sorting, buckets, articles, distinct platforms, meta, item shape.
const nesM = model.getWheel("/nes/M");
assert.equal(nesM.path, "/nes/M");
assert.equal(nesM.level, "game");
assert.equal(nesM.platformId, "nes");
assert.equal(nesM.platformLabel, "Nintendo Entertainment System");
assert.equal(nesM.bucket, "M");
assert.equal(nesM.gameCount, 2);
assert.ok(typeof nesM.eyebrow === "string" && nesM.eyebrow.length > 0);
assert.ok(typeof nesM.title === "string" && nesM.title.length > 0);
assert.deepEqual(nesM.items.map((item) => item.label), ["Mega Man 2", "Mega Man 10"]);
assert.deepEqual(nesM.items.map((item) => item.gameKey), ["nes:megaman2", "nes:megaman10"]);
assert.deepEqual(nesM.items.map((item) => item.key), ["nes:megaman2", "nes:megaman10"]);

const segaS = model.getWheel("/sega/S");
assert.deepEqual(segaS.items.map((item) => item.gameKey), ["sega:sonic-a", "sega:sonic-b"]);
assert.deepEqual(segaS.items.map((item) => item.label), ["Sonic the Hedgehog", "Sonic the Hedgehog"]);

const zeldaWheel = model.getWheel("/nes/T");
assert.equal(zeldaWheel.items.length, 1);
assert.equal(zeldaWheel.items[0].label, "The Legend of Zelda");
assert.equal(zeldaWheel.items[0].bucket, "T");
assert.equal(model.getWheel("/nes/Z"), null);

const mameHash = model.getWheel("/mame/%23");
assert.equal(mameHash.path, "/mame/%23");
assert.equal(mameHash.level, "game");
assert.equal(mameHash.bucket, "#");
assert.equal(mameHash.gameCount, 3);
assert.deepEqual(new Set(mameHash.items.map((item) => item.label)), new Set(["1942", "'88 Games", "悪魔城ドラキュラ"]));
assert.ok(mameHash.items.every((item) => item.bucket === "#"));

const exerion = model.getWheel("/mame/E").items[0];
assert.equal(exerion.label, "Éxerion");
assert.equal(exerion.bucket, "E");
assert.equal(exerion.meta, "Jaleco • 1984");

const mameContra = model.getWheel("/mame/C").items[0];
const nesContra = model.getWheel("/nes/C").items[0];
assert.notEqual(mameContra, nesContra);
assert.equal(mameContra.gameKey, "mame:contra");
assert.equal(nesContra.gameKey, "nes:contra");
assert.equal(mameContra.label, "Contra (Arcade)");
assert.equal(nesContra.label, "Contra (NES)");
assert.equal(mameContra.platformId, "mame");
assert.equal(mameContra.platformLabel, "Arcade / MAME");
assert.equal(nesContra.platformId, "nes", "alias platform must normalize to canonical id");
assert.equal(nesContra.platformLabel, "Nintendo Entertainment System");
assert.equal(mameContra.meta, "Konami • 1987");
assert.equal(nesContra.meta, "Konami • 1988");
assert.equal(mameContra.kind, "game");
assert.equal(mameContra.game, fixtureEntries[0]);
assert.equal(nesContra.game, fixtureEntries[6]);
assert.equal(mameContra.bucket, "C");

const game1942 = mameHash.items.find((item) => item.gameKey === "mame:1942");
assert.ok(game1942);
assert.equal(game1942.meta, "Capcom • 1984", "manufacturer used when developer is absent");
const columns = model.getWheel("/sega/C").items[0];
assert.equal(columns.label, "Columns");
assert.equal(columns.meta, "Genesis", "fallback to platform shortLabel");

for (const item of [...mameHash.items, exerion, mameContra, nesContra, ...nesM.items, ...segaS.items, columns]) {
  assert.equal(item.kind, "game");
  assert.equal(item.key, item.gameKey);
  assert.equal(item.platformLabel.length > 0, true);
  assert.ok(item.bucket.length === 1);
  assert.ok(item.meta.length > 0);
}

// Every game in every wheel exposes consistent fields and count.
const allWheelKeys = [];
for (const rootItem of root.items) {
  for (const letterItem of model.getWheel(rootItem.targetPath).items) {
    const letterWheel = model.getWheel(letterItem.targetPath);
    for (const gameItem of letterWheel.items) {
      assert.equal(gameItem.kind, "game");
      assert.equal(gameItem.key, gameItem.gameKey);
      assert.equal(gameItem.platformId, letterItem.platformId);
      assert.equal(gameItem.platformLabel, letterItem.platformLabel);
      assert.equal(gameItem.bucket, letterItem.key);
      assert.ok(gameItem.game && typeof gameItem.game === "object");
      allWheelKeys.push(gameItem.gameKey);
    }
  }
}
assert.equal(allWheelKeys.length, 18);
assert.equal(new Set(allWheelKeys).size, 18);

// 5. getWheel resolution and unknown paths.
assert.equal(model.getWheel("/mame/#"), null, "only generated encoded paths resolve");
assert.equal(model.getWheel("/mame/b"), null, "letter buckets are uppercase");
assert.equal(model.getWheel("/mame/Z"), null);
assert.equal(model.getWheel("/mame/C/extra"), null);
assert.equal(model.getWheel(""), null);
assert.equal(model.getWheel(null), null);
assert.equal(model.getWheel(undefined), null);
assert.equal(model.getWheel(42), null);
assert.equal(model.getWheel("/sega/C").items[0].label, "Columns");

// 6. getGameLocation round trip.
function assertLocationRoundTrip(targetModel, gameKey) {
  const location = targetModel.getGameLocation(gameKey);
  assert.ok(location, `missing location for ${gameKey}`);
  assert.equal(location.item.gameKey, gameKey);
  assert.equal(location.wheelPath, `/${location.platformId}/${encodeURIComponent(location.bucket)}`);
  assert.equal(location.platformWheelPath, `/${location.platformId}`);
  const wheel = targetModel.getWheel(location.wheelPath);
  assert.ok(wheel);
  assert.equal(wheel.level, "game");
  assert.equal(wheel.platformId, location.platformId);
  assert.equal(wheel.platformLabel, location.platformLabel);
  assert.equal(wheel.bucket, location.bucket);
  assert.equal(wheel.items[location.index], location.item);
  assert.equal(location.item.platformId, location.platformId);
  assert.equal(location.item.platformLabel, location.platformLabel);
  assert.equal(location.item.bucket, location.bucket);
  const platformWheel = targetModel.getWheel(location.platformWheelPath);
  assert.ok(platformWheel);
  assert.equal(platformWheel.level, "letter");
  const letterCategory = platformWheel.items.find((item) => item.bucket === location.bucket);
  assert.ok(letterCategory);
  assert.equal(letterCategory.targetPath, location.wheelPath);
  const rootCategory = targetModel.getRoot().items.find((item) => item.key === location.rootSelectedKey);
  assert.ok(rootCategory);
  assert.equal(rootCategory.platformId, location.platformId);
  assert.equal(rootCategory.targetPath, location.platformWheelPath);
  return location;
}

const mameContraLoc = assertLocationRoundTrip(model, "mame:contra");
assert.equal(mameContraLoc.wheelPath, "/mame/C");
assert.equal(mameContraLoc.index, 0);
assert.equal(mameContraLoc.platformId, "mame");
assert.equal(mameContraLoc.platformLabel, "Arcade / MAME");
assert.equal(mameContraLoc.bucket, "C");
assert.equal(mameContraLoc.platformWheelPath, "/mame");
assert.equal(mameContraLoc.rootSelectedKey, "mame");

const nesContraLoc = assertLocationRoundTrip(model, "nes:contra");
assert.equal(nesContraLoc.wheelPath, "/nes/C");
assert.equal(nesContraLoc.platformId, "nes");
assert.equal(nesContraLoc.rootSelectedKey, "nes");
assert.notEqual(mameContraLoc.item, nesContraLoc.item);
assert.notEqual(mameContraLoc.wheelPath, nesContraLoc.wheelPath);

const sonicBLoc = assertLocationRoundTrip(model, "sega:sonic-b");
assert.equal(sonicBLoc.wheelPath, "/sega/S");
assert.equal(sonicBLoc.index, 1);
assert.equal(sonicBLoc.platformWheelPath, "/sega");
assert.equal(sonicBLoc.rootSelectedKey, "sega");

const mega10Loc = assertLocationRoundTrip(model, "nes:megaman10");
assert.equal(mega10Loc.wheelPath, "/nes/M");
assert.equal(mega10Loc.index, 1);

const pokemonLoc = assertLocationRoundTrip(model, "gb:pokemon-red");
assert.equal(pokemonLoc.wheelPath, "/gb/P");
assert.equal(pokemonLoc.index, 0);

const hashLoc = assertLocationRoundTrip(model, "mame:1942");
assert.equal(hashLoc.wheelPath, "/mame/%23");
assert.equal(hashLoc.bucket, "#");

for (const gameKey of allWheelKeys) assertLocationRoundTrip(model, gameKey);
assert.equal(model.getGameLocation("mame:missing"), null);
assert.equal(model.getGameLocation("contra"), null);
assert.equal(model.getGameLocation("atari:contra"), null);
assert.equal(model.getGameLocation(""), null);
assert.equal(model.getGameLocation(null), null);
assert.equal(model.getGameLocation(undefined), null);

// 7. Search: empty, diacritics/case, AND tokens, platform fields, ranking, limit, dedupe.
assert.deepEqual(model.search(""), []);
assert.deepEqual(model.search("   "), []);
assert.deepEqual(model.search(null), []);
assert.deepEqual(model.search(undefined), []);
for (const query of ["", "   ", null, undefined]) {
  const result = model.searchWithTotal(query);
  assert.deepEqual(result.items, []);
  assert.equal(result.total, 0);
  assert.equal(result.truncated, false);
  assert.equal(result.limit, 250);
}

const contraResults = model.search("contra");
assert.deepEqual(contraResults.map((item) => item.gameKey), ["mame:contra", "nes:contra"]);
assert.equal(new Set(contraResults.map((item) => item.gameKey)).size, 2);
assert.equal(contraResults[0], mameContra, "search may reuse the same game item");
assert.equal(contraResults[1], nesContra);
assert.ok(contraResults.every((item) => item.kind === "game" && item.game && item.platformLabel && item.bucket));
const contraTotal = model.searchWithTotal("contra");
assert.deepEqual(contraTotal.items, contraResults);
assert.equal(contraTotal.items[0], mameContra);
assert.equal(contraTotal.total, 2);
assert.equal(contraTotal.limit, 250);
assert.equal(contraTotal.truncated, false);

for (const query of ["pokemon", "Pokémon", "POKÉMON", "  PoKéMoN  "]) {
  const results = model.search(query);
  assert.equal(results.length, 1, `query ${query}`);
  assert.equal(results[0].gameKey, "gb:pokemon-red");
  assert.equal(results[0].label, "Pokémon Red");
}
assert.deepEqual(model.search("exerion").map((item) => item.gameKey), ["mame:exerion"]);
assert.deepEqual(model.search("ÉXÉRION").map((item) => item.gameKey), ["mame:exerion"]);
assert.deepEqual(model.search("TETRIS").map((item) => item.gameKey), ["gb:tetris"]);

assert.deepEqual(model.search("contra nes").map((item) => item.gameKey), ["nes:contra"]);
assert.deepEqual(model.search("ARCADE contra").map((item) => item.gameKey), ["mame:contra"]);
assert.deepEqual(
  model.search("genesis").map((item) => item.gameKey),
  ["sega:columns", "sega:sonic-a", "sega:sonic-b"],
);
const nesPlatformResults = model.search("Nintendo Entertainment System");
assert.equal(nesPlatformResults.length, 4);
assert.ok(nesPlatformResults.every((item) => item.platformId === "nes"));
assert.deepEqual(model.search("mame:1942").map((item) => item.gameKey), ["mame:1942"]);
assert.deepEqual(model.search("pokemon-red").map((item) => item.gameKey), ["gb:pokemon-red"]);
assert.deepEqual(
  model.search("shooter").map((item) => item.gameKey),
  ["mame:1942", "mame:exerion"],
);
assert.deepEqual(
  model.search("1984").map((item) => item.gameKey),
  ["mame:1942", "mame:exerion"],
);

assert.deepEqual(
  model.search("run").map((item) => item.gameKey),
  ["gb:run-boy", "gb:super-run", "gb:overrun", "mame:contra"],
);
assert.deepEqual(
  model.search("man").map((item) => item.gameKey),
  ["nes:megaman2", "nes:megaman10", "mame:batman"],
);
assert.deepEqual(
  model.search("sonic").map((item) => item.gameKey),
  ["sega:sonic-a", "sega:sonic-b"],
);

assert.deepEqual(
  model.search("run", { limit: 2 }).map((item) => item.gameKey),
  ["gb:run-boy", "gb:super-run"],
);
assert.equal(model.search("run", { limit: 1 }).length, 1);
assert.deepEqual(model.search("run", { limit: 0 }), []);
assert.deepEqual(model.search("run", { limit: -3 }), []);
assert.equal(model.search("run", {}).length, 4);

const limitedRun = model.searchWithTotal("run", { limit: 2 });
assert.deepEqual(limitedRun.items.map((item) => item.gameKey), ["gb:run-boy", "gb:super-run"]);
assert.equal(limitedRun.total, 4);
assert.equal(limitedRun.limit, 2);
assert.equal(limitedRun.truncated, true);
const zeroLimitRun = model.searchWithTotal("run", { limit: 0 });
assert.deepEqual(zeroLimitRun.items, []);
assert.equal(zeroLimitRun.total, 4);
assert.equal(zeroLimitRun.limit, 0);
assert.equal(zeroLimitRun.truncated, true);
const negativeLimitRun = model.searchWithTotal("run", { limit: -3 });
assert.deepEqual(negativeLimitRun.items, []);
assert.equal(negativeLimitRun.total, 4);
assert.equal(negativeLimitRun.limit, 0);
assert.equal(negativeLimitRun.truncated, true);
const fullRun = model.searchWithTotal("run", { limit: 10 });
assert.equal(fullRun.items.length, 4);
assert.equal(fullRun.total, 4);
assert.equal(fullRun.truncated, false);

// 8. Inputs are not mutated.
assert.equal(JSON.stringify(fixtureEntries), entriesSnapshot);
assert.equal(JSON.stringify(entries), entriesSnapshot);
assert.equal(JSON.stringify(fixturePlatforms), platformsSnapshot);
assert.equal(JSON.stringify(registry.list()), listedBefore);

// 9. Fallback game keys, distinct bare ids, unknown platforms skipped, deterministic order.
const fallbackModel = buildMenu({
  registry,
  entries: [
    { id: "contra", platform: "mame", title: "Contra Arcade" },
    { id: "contra", platform: "nes", title: "Contra NES" },
    { id: "skip", platform: "unknown", title: "Skipped Platform" },
    { id: "skip2", platform: "snes", title: "Rejected Platform" },
    { id: "skip3", title: "Missing Platform" },
  ],
});
assert.deepEqual(fallbackModel.getRoot().items.map((item) => item.key), ["mame", "nes"]);
assert.equal(fallbackModel.getRoot().gameCount, 2);
assert.deepEqual(fallbackModel.getWheel("/mame/C").items.map((item) => item.gameKey), ["mame:contra"]);
assert.deepEqual(fallbackModel.getWheel("/nes/C").items.map((item) => item.gameKey), ["nes:contra"]);
assert.deepEqual(fallbackModel.search("contra").map((item) => item.gameKey), ["mame:contra", "nes:contra"]);
assert.equal(fallbackModel.getGameLocation("mame:contra").platformId, "mame");
assert.equal(fallbackModel.getGameLocation("nes:contra").platformId, "nes");

const flippedModel = buildMenu({ entries: entries.slice().reverse(), registry });
assert.deepEqual(flippedModel.getRoot().items.map((item) => item.key), ["sega", "mame", "gb", "nes"]);
assert.deepEqual(flippedModel.getWheel("/nes/M").items.map((item) => item.gameKey), ["nes:megaman2", "nes:megaman10"]);
assert.deepEqual(flippedModel.getWheel("/sega/S").items.map((item) => item.gameKey), ["sega:sonic-a", "sega:sonic-b"]);
assert.deepEqual(flippedModel.getWheel("/mame/C").items.map((item) => item.gameKey), ["mame:contra"]);

// 10. sortTitle controls letter-wheel ordering without changing the bucket.
const sortTitleModel = buildMenu({
  registry,
  entries: [
    { id: "z", gameKey: "sega:z", platform: "sega", title: "Sonic Z", sortTitle: "Alpha Z" },
    { id: "a", gameKey: "sega:a", platform: "sega", title: "Sonic A", sortTitle: "Zulu A" },
  ],
});
assert.deepEqual(sortTitleModel.getWheel("/sega/S").items.map((item) => item.gameKey), ["sega:z", "sega:a"]);

// 11. Duplicate gameKeys are deduped in wheels, locations, and search.
const duplicateModel = buildMenu({
  registry,
  entries: [
    { id: "same", gameKey: "sega:same", platform: "sega", title: "Duplicate First" },
    { id: "same", gameKey: "sega:same", platform: "sega", title: "Duplicate Second" },
  ],
});
assert.equal(duplicateModel.getRoot().gameCount, 1);
assert.equal(duplicateModel.getWheel("/sega/D").gameCount, 1);
assert.equal(duplicateModel.getWheel("/sega/D").items[0].label, "Duplicate First");
assert.equal(duplicateModel.search("duplicate").length, 1);
const duplicateTotal = duplicateModel.searchWithTotal("duplicate");
assert.equal(duplicateTotal.items.length, 1);
assert.equal(duplicateTotal.total, 1);
assert.equal(duplicateTotal.truncated, false);
assert.equal(duplicateModel.getGameLocation("sega:same").index, 0);

// 12. Default limit is 250, and searchWithTotal reports the uncapped total.
const manyEntries = Array.from({ length: 300 }, (_, index) => ({
  id: `game-${index + 1}`,
  gameKey: `mame:game-${index + 1}`,
  platform: "mame",
  title: `Game ${index + 1}`,
  developer: "Bulk",
}));
const manyModel = buildMenu({ entries: manyEntries, registry });
const defaultResults = manyModel.search("game");
assert.equal(defaultResults.length, 250);
assert.equal(defaultResults[0].label, "Game 1");
assert.equal(defaultResults[249].label, "Game 250");
const manyTotal = manyModel.searchWithTotal("game");
assert.equal(manyTotal.items.length, 250);
assert.equal(manyTotal.total, 300);
assert.equal(manyTotal.limit, 250);
assert.equal(manyTotal.truncated, true);
const allMany = manyModel.search("game", { limit: 300 });
assert.equal(allMany.length, 300);
assert.equal(allMany[299].label, "Game 300");
assert.equal(manyModel.search("game", { limit: 1 }).length, 1);
const allManyTotal = manyModel.searchWithTotal("game", { limit: 400 });
assert.equal(allManyTotal.items.length, 300);
assert.equal(allManyTotal.total, 300);
assert.equal(allManyTotal.limit, 400);
assert.equal(allManyTotal.truncated, false);

// 13. Favorites pseudo-platform and dynamic favorite updates.
{
  const favModel = buildMenu({
    entries,
    registry,
    favorites: ["mame:contra", "nes:contra", "atari:missing"],
  });
  const root = favModel.getRoot();
  assert.equal(root.items[0].key, MenuModel.FAVORITES_KEY);
  assert.equal(root.items[0].label, "Favorites");
  assert.equal(root.items[0].meta, "2 games saved locally");
  assert.equal(root.items[0].targetPath, MenuModel.FAVORITES_PATH);
  assert.deepEqual(root.items.slice(1).map((item) => item.key), ["sega", "mame", "gb", "nes"]);
  const favoritesWheel = favModel.getWheel(MenuModel.FAVORITES_PATH);
  assert.equal(favoritesWheel.level, "game");
  assert.equal(favoritesWheel.platformId, "favorites");
  assert.equal(favoritesWheel.platformLabel, "Favorites");
  assert.equal(favoritesWheel.favorites, true);
  assert.deepEqual(favoritesWheel.items.map((item) => item.gameKey), ["mame:contra", "nes:contra"]);
  assert.ok(favoritesWheel.items.every((item) => item.bucket === ""));
  assert.equal(favModel.isFavorite("mame:contra"), true);
  assert.equal(favModel.isFavorite("sega:sonic-a"), false);
  assert.equal(favModel.getGameLocation("mame:contra").wheelPath, "/mame/C");

  favModel.setFavoriteKeys(new Set(["sega:sonic-a", "unknown:game"]));
  assert.deepEqual(favModel.getFavoriteKeys(), ["sega:sonic-a"]);
  assert.equal(favModel.getRoot().items[0].meta, "1 game saved locally");
  assert.deepEqual(favModel.getWheel(MenuModel.FAVORITES_PATH).items.map((item) => item.gameKey), ["sega:sonic-a"]);

  favModel.setFavoriteKeys([]);
  assert.equal(favModel.getWheel(MenuModel.FAVORITES_PATH), null);
  assert.deepEqual(favModel.getRoot().items.map((item) => item.key), ["sega", "mame", "gb", "nes"]);
  assert.deepEqual(favModel.getFavoriteKeys(), []);
}

// 14. Catalog index placeholders for lazy-loaded platforms.
const mameOnlyEntries = entries.filter((entry) => entry.platform === "mame" || entry.platform === "arcade");
const catalogManifest = {
  schemaVersion: 3,
  platforms: [
    { id: "mame", order: 20, count: 2, file: "catalog/mame.json" },
    { id: "nes", order: 40, count: 5, file: "catalog/nes.json" },
  ],
};
const placeholderModel = buildMenu({
  entries: mameOnlyEntries,
  registry,
  catalogIndex: catalogManifest,
});
const placeholderRoot = placeholderModel.getRoot();
assert.deepEqual(placeholderRoot.items.map((item) => item.key), ["mame", "nes"]);
assert.equal(placeholderRoot.gameCount, 6, "root gameCount counts loaded records only");
assert.equal(placeholderRoot.items[0].gameCount, 6, "loaded platform ignores manifest count");
assert.equal(placeholderRoot.items[0].meta, "6 games");
assert.equal(placeholderRoot.items[0].targetPath, "/mame");
assert.deepEqual(placeholderRoot.items[0], root.items.find((item) => item.key === "mame"));
assert.deepEqual(placeholderRoot.items[1], {
  kind: "category",
  key: "nes",
  label: "Nintendo Entertainment System",
  meta: "5 games",
  gameCount: 5,
  targetPath: "/nes",
  platformId: "nes",
  platformLabel: "Nintendo Entertainment System",
});
const placeholderNesWheel = placeholderModel.getWheel("/nes");
assert.deepEqual(placeholderNesWheel, {
  path: "/nes",
  level: "letter",
  eyebrow: "Nintendo Entertainment System",
  title: "Choose a letter",
  items: [],
  platformId: "nes",
  platformLabel: "Nintendo Entertainment System",
  gameCount: 5,
});
assert.equal(placeholderModel.getWheel("/nes/C"), null);
assert.equal(placeholderModel.getGameLocation("nes:contra"), null);
assert.equal(placeholderModel.getGameLocation("nes:zelda"), null);
assert.equal(placeholderModel.getGameLocation("mame:contra").wheelPath, "/mame/C");
assert.equal(placeholderModel.getWheel("/mame").gameCount, 6);
assert.deepEqual(placeholderModel.getWheel("/mame").items.map((item) => item.key), ["#", "B", "C", "E"]);
assert.deepEqual(placeholderModel.getWheel("/mame/C").items.map((item) => item.gameKey), ["mame:contra"]);
const placeholderContra = placeholderModel.searchWithTotal("contra");
assert.equal(placeholderContra.total, 1);
assert.deepEqual(placeholderContra.items.map((item) => item.gameKey), ["mame:contra"]);
assert.deepEqual(placeholderModel.search("zelda"), []);
assert.deepEqual(placeholderModel.search("Nintendo Entertainment System"), []);

// 15. Catalog index accepts a bare platforms array and preserves registry order.
const arrayManifestModel = buildMenu({
  entries: mameOnlyEntries,
  registry,
  catalogIndex: [
    null,
    { count: 9 },
    { id: "nes", count: 5, file: "catalog/nes.json" },
    { id: "mame", count: 2, file: "catalog/mame.json" },
  ],
});
assert.deepEqual(arrayManifestModel.getRoot().items.map((item) => item.key), ["mame", "nes"]);
assert.equal(arrayManifestModel.getRoot().items[0].gameCount, 6);
assert.deepEqual(arrayManifestModel.getRoot().items[1], placeholderRoot.items[1]);
assert.deepEqual(arrayManifestModel.getWheel("/nes"), placeholderNesWheel);

// 16. Unknown platforms and non-positive manifest counts are skipped.
const filteredManifestModel = buildMenu({
  entries: mameOnlyEntries,
  registry,
  catalogIndex: {
    schemaVersion: 3,
    platforms: [
      { id: "unknown", order: 1, count: 9, file: "catalog/unknown.json" },
      { id: "gb", order: 30, count: 0, file: "catalog/gb.json" },
      { id: "sega", order: 10, count: -4, file: "catalog/sega.json" },
      { id: "nes", order: 40, count: 5, file: "catalog/nes.json" },
      { id: "atari", order: 50, count: 3, file: "catalog/atari.json" },
      { id: "mame", order: 20, count: 2, file: "catalog/mame.json" },
    ],
  },
});
assert.deepEqual(filteredManifestModel.getRoot().items.map((item) => item.key), ["mame", "nes", "atari"]);
assert.equal(filteredManifestModel.getRoot().gameCount, 6);
assert.equal(filteredManifestModel.getWheel("/unknown"), null);
assert.equal(filteredManifestModel.getWheel("/gb"), null);
assert.equal(filteredManifestModel.getWheel("/sega"), null);
assert.equal(filteredManifestModel.getRoot().items[0].gameCount, 6);
assert.equal(filteredManifestModel.getRoot().items[1].gameCount, 5);
assert.equal(filteredManifestModel.getWheel("/atari").gameCount, 3);
assert.deepEqual(filteredManifestModel.getWheel("/atari").items, []);

// 17. Loaded entries replace placeholders without duplication or manifest counts.
const mameAndNesEntries = entries.filter((entry) => (
  entry.platform === "mame"
  || entry.platform === "arcade"
  || entry.platform === "nes"
  || entry.platform === "famicom"
));
const loadedManifestModel = buildMenu({
  entries: mameAndNesEntries,
  registry,
  catalogIndex: {
    schemaVersion: 3,
    platforms: [
      { id: "mame", order: 20, count: 2, file: "catalog/mame.json" },
      { id: "nes", order: 40, count: 5, file: "catalog/nes.json" },
      { id: "atari", order: 50, count: 3, file: "catalog/atari.json" },
    ],
  },
});
assert.deepEqual(loadedManifestModel.getRoot().items.map((item) => item.key), ["mame", "nes", "atari"]);
assert.equal(loadedManifestModel.getRoot().items.filter((item) => item.key === "nes").length, 1);
assert.equal(loadedManifestModel.getRoot().gameCount, 10);
assert.equal(loadedManifestModel.getRoot().items[0].gameCount, 6);
assert.equal(loadedManifestModel.getRoot().items[1].gameCount, 4);
assert.equal(loadedManifestModel.getRoot().items[1].meta, "4 games");
const loadedNesWheel = loadedManifestModel.getWheel("/nes");
assert.equal(loadedNesWheel.gameCount, 4);
assert.deepEqual(loadedNesWheel.items.map((item) => item.key), ["C", "M", "T"]);
assert.deepEqual(loadedNesWheel.items.map((item) => item.gameCount), [1, 2, 1]);
assert.deepEqual(loadedManifestModel.getWheel("/nes/C").items.map((item) => item.gameKey), ["nes:contra"]);
assert.equal(loadedManifestModel.getGameLocation("nes:contra").wheelPath, "/nes/C");
assert.equal(loadedManifestModel.getGameLocation("nes:zelda").wheelPath, "/nes/T");
assert.equal(loadedManifestModel.getWheel("/atari").gameCount, 3);
assert.deepEqual(loadedManifestModel.getWheel("/atari").items, []);

// 18. Absent or empty catalogIndex keeps previous behavior without placeholders.
const noManifestModel = buildMenu({ entries: mameOnlyEntries, registry });
assert.deepEqual(noManifestModel.getRoot().items.map((item) => item.key), ["mame"]);
assert.equal(noManifestModel.getRoot().gameCount, 6);
assert.equal(noManifestModel.getWheel("/nes"), null);
const emptyManifestModel = buildMenu({ entries: mameOnlyEntries, registry, catalogIndex: {} });
assert.deepEqual(emptyManifestModel.getRoot(), noManifestModel.getRoot());
assert.equal(emptyManifestModel.getWheel("/nes"), null);

console.log("menu-model tests passed");
