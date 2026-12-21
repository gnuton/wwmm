import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const PlatformRegistry = require("../platform-registry.cjs");

function loadGlobalModule(relativePath, globalName) {
  const source = readFileSync(new URL(relativePath, import.meta.url), "utf8");
  const module = { exports: {} };
  const fakeWindow = {};
  new Function("module", "window", source)(module, fakeWindow);
  assert.equal(fakeWindow[globalName], module.exports, `window.${globalName} and module.exports must match`);
  const browserWindow = {};
  new Function("module", "window", source)(undefined, browserWindow);
  assert.equal(typeof browserWindow[globalName], "object", `browser global ${globalName} must work without module`);
  return module.exports;
}

const MenuModel = loadGlobalModule("../menu-model.js", "MenuModel");
const MenuStore = loadGlobalModule("../menu-store.js", "MenuStore");
const MenuController = loadGlobalModule("../menu-controller.js", "MenuController");

const fixturePlatforms = {
  schemaVersion: 1,
  platforms: [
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

const rawFixtureEntries = [
  {
    id: "contra",
    platform: "mame",
    title: "Contra (Arcade)",
    developer: "Konami",
    manufacturer: "Konami",
    year: 1987,
    tags: ["run-and-gun", "co-op"],
  },
  {
    id: "commando",
    platform: "mame",
    title: "Commando",
    developer: "Capcom",
    year: 1985,
    tags: ["run-and-gun"],
  },
  {
    id: "1942",
    platform: "mame",
    title: "1942",
    manufacturer: "Capcom",
    year: 1984,
    tags: ["shooter"],
  },
  {
    id: "88games",
    platform: "mame",
    title: "'88 Games",
    manufacturer: "Konami",
    year: 1988,
    tags: ["sports"],
  },
  {
    id: "akumajo",
    platform: "mame",
    title: "悪魔城ドラキュラ",
    developer: "Konami",
    year: 1986,
    tags: ["action"],
  },
  {
    id: "batman",
    platform: "mame",
    title: "Batman",
    manufacturer: "Data East",
    year: 1990,
    tags: ["action"],
  },
  {
    id: "exerion",
    platform: "mame",
    title: "Éxerion",
    developer: "Jaleco",
    year: 1984,
    tags: ["shooter"],
  },
  {
    id: "contra",
    platform: "nes",
    title: "Contra (NES)",
    developer: "Konami",
    manufacturer: "Nintendo",
    year: 1988,
    tags: ["action", "co-op"],
  },
  {
    id: "megaman2",
    platform: "nes",
    title: "Mega Man 2",
    developer: "Capcom",
    year: 1988,
    tags: ["platformer"],
  },
  {
    id: "megaman10",
    platform: "nes",
    title: "Mega Man 10",
    developer: "Capcom",
    year: 2010,
    tags: ["platformer"],
  },
  {
    id: "zelda",
    platform: "nes",
    title: "The Legend of Zelda",
    developer: "Nintendo",
    year: 1986,
    tags: ["adventure"],
  },
  {
    id: "pokemon-red",
    platform: "gb",
    title: "Pokémon Red",
    developer: "Game Freak",
    manufacturer: "Nintendo",
    year: 1996,
    tags: ["rpg"],
  },
  {
    id: "tetris",
    platform: "gb",
    title: "Tetris",
    manufacturer: "Nintendo",
    year: 1989,
    tags: ["puzzle"],
  },
  {
    id: "run-boy",
    platform: "gb",
    title: "Run Boy",
    developer: "Alpha Team",
    year: 1990,
    tags: ["platformer"],
  },
  {
    id: "super-run",
    platform: "gb",
    title: "Super Run",
    developer: "Beta Team",
    year: 1991,
    tags: ["platformer"],
  },
  {
    id: "overrun",
    platform: "gb",
    title: "Overrun",
    developer: "Gamma Team",
    year: 1992,
    tags: ["racing"],
  },
  {
    id: "sonic-b",
    platform: "sega",
    title: "Sonic the Hedgehog",
    developer: "Sonic Team",
    manufacturer: "Sega",
    year: 1991,
    tags: ["platformer"],
  },
  {
    id: "sonic-a",
    platform: "sega",
    title: "Sonic the Hedgehog",
    developer: "Sonic Team",
    manufacturer: "Sega",
    year: 1991,
    tags: ["platformer"],
  },
  {
    id: "columns",
    platform: "sega",
    title: "Columns",
    tags: ["puzzle"],
  },
  {
    id: "adventure",
    platform: "atari",
    title: "Adventure",
    developer: "Atari",
    year: 1980,
    tags: ["adventure"],
  },
];

function normalizeFixture(raw, registry) {
  const platform = registry.get(raw.platform);
  assert.ok(platform, `fixture platform ${raw.platform} exists`);
  const id = String(raw.id).trim();
  return {
    id,
    gameKey: `${platform.id}:${id}`,
    platform: platform.id,
    system: platform.id,
    title: String(raw.title).trim(),
    developer: raw.developer ? String(raw.developer) : "",
    manufacturer: raw.manufacturer ? String(raw.manufacturer) : "",
    year: raw.year ?? null,
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
  };
}

const registry = PlatformRegistry.create(fixturePlatforms);
const entries = rawFixtureEntries.map((raw) => normalizeFixture(raw, registry));
const model = MenuModel.buildMenu({ entries, registry });
assert.ok(model.getGameLocation("mame:contra"));
assert.ok(model.getGameLocation("nes:contra"));
assert.notEqual(model.getGameLocation("mame:contra"), model.getGameLocation("nes:contra"));

function createMemoryStorage() {
  const map = new Map();
  const writes = [];
  return {
    writes,
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      const text = String(value);
      map.set(key, text);
      writes.push({ key, value: text });
    },
    removeItem(key) {
      map.delete(key);
    },
    has(key) {
      return map.has(key);
    },
  };
}

function makeController(options = {}) {
  const storage = options.storage || createMemoryStorage();
  const store = options.store === undefined ? MenuStore.createStore(storage) : options.store;
  const changes = [];
  const launches = [];
  const searches = [];
  const controller = MenuController.createMenuController({
    model: options.model || model,
    store,
    hopPage: options.hopPage,
    searchLimit: options.searchLimit,
    startSinglePlatform: options.startSinglePlatform,
    onChange(snapshot) {
      changes.push(snapshot);
      if (options.onChange) options.onChange(snapshot);
    },
    onLaunch(game) {
      launches.push(game);
      if (options.onLaunch) options.onLaunch(game);
    },
    onSearchChange(query) {
      searches.push(query);
      if (options.onSearchChange) options.onSearchChange(query);
    },
  });
  return { storage, store, controller, changes, launches, searches };
}

function seededHarness(record) {
  const storage = createMemoryStorage();
  const serialized = typeof record === "string" ? record : JSON.stringify(record);
  storage.setItem(MenuStore.STORAGE_KEY, serialized);
  storage.writes.length = 0;
  const store = MenuStore.createStore(storage);
  return makeController({ storage, store });
}

function navigateToGame(controller, platformKey, letterKey, gameKey) {
  controller.selectKey(platformKey);
  controller.activate();
  controller.selectKey(letterKey);
  controller.activate();
  if (gameKey) controller.selectKey(gameKey);
}

// 1. Initial root snapshot, no callbacks/writes during construction.
{
  const h = makeController();
  const snap = h.controller.getSnapshot();
  assert.equal(snap.transition, "init");
  assert.equal(snap.wheelPath, "/");
  assert.equal(snap.level, "platform");
  assert.deepEqual(snap.items.map((item) => item.key), ["sega", "mame", "gb", "nes", "atari"]);
  assert.equal(snap.count, 5);
  assert.equal(snap.selectedIndex, 0);
  assert.equal(snap.selectedKey, "sega");
  assert.equal(snap.selectedItem.label, "Sega Genesis");
  assert.equal(snap.isSearch, false);
  assert.equal(snap.searching, false);
  assert.equal(snap.query, "");
  assert.equal(snap.searchTotal, 0);
  assert.equal(snap.searchTruncated, false);
  assert.deepEqual(snap.breadcrumb, [{ path: "/", label: "Platforms" }]);
  assert.equal(snap.canGoBack, false);
  assert.equal(snap.stackDepth, 1);
  assert.equal(h.changes.length, 0);
  assert.equal(h.storage.writes.length, 0);
  assert.equal(h.store.read(), null);
  assert.deepEqual(h.controller.getSnapshot(), snap);
  assert.equal(h.changes.length, 0);
}

// 2. Circular move/wrap, no-op moves, and selectKey.
{
  const h = makeController();
  assert.equal(h.controller.move(-1), true);
  let snap = h.controller.getSnapshot();
  assert.equal(snap.selectedKey, "atari");
  assert.equal(snap.selectedIndex, 4);
  assert.equal(snap.transition, "move");
  assert.equal(h.changes.length, 1);
  assert.deepEqual(h.changes[0], snap);
  assert.equal(h.store.read().stack[0].key, "atari");

  assert.equal(h.controller.move(1), true);
  snap = h.controller.getSnapshot();
  assert.equal(snap.selectedKey, "sega");
  assert.equal(snap.selectedIndex, 0);
  assert.equal(h.changes.length, 2);

  assert.equal(h.controller.moveBy(2), true);
  snap = h.controller.getSnapshot();
  assert.equal(snap.selectedKey, "gb");
  assert.equal(snap.selectedIndex, 2);
  assert.equal(h.changes.length, 3);

  const changesBefore = h.changes.length;
  const writesBefore = h.storage.writes.length;
  assert.equal(h.controller.move(0), false);
  assert.equal(h.controller.move(5), false);
  assert.equal(h.controller.moveBy(0), false);
  assert.equal(h.controller.selectKey("gb"), false);
  assert.equal(h.changes.length, changesBefore);
  assert.equal(h.storage.writes.length, writesBefore);

  assert.equal(h.controller.selectKey("nes"), true);
  snap = h.controller.getSnapshot();
  assert.equal(snap.selectedKey, "nes");
  assert.equal(snap.selectedIndex, 3);
  assert.equal(snap.transition, "move");
  assert.equal(h.changes.length, changesBefore + 1);
  assert.equal(h.store.read().stack[0].key, "nes");
  assert.equal(h.controller.selectKey("missing"), false);
  assert.equal(h.controller.selectKey(null), false);
  assert.equal(h.changes.length, changesBefore + 1);
}

// 3. Push category -> letter -> game; activation callback only on game and persisted before onLaunch.
{
  const baseStorage = createMemoryStorage();
  const baseStore = MenuStore.createStore(baseStorage);
  const order = [];
  const changes = [];
  const launches = [];
  let launchRecord = null;
  let launchSnapshot = null;
  let controller = null;
  const orderedStore = {
    read() {
      return baseStore.read();
    },
    write(state) {
      order.push("write");
      return baseStore.write(state);
    },
    clear() {
      return baseStore.clear();
    },
  };
  controller = MenuController.createMenuController({
    model,
    store: orderedStore,
    onChange(snapshot) {
      changes.push(snapshot);
      order.push("change");
    },
    onLaunch(game) {
      launches.push(game);
      order.push("launch");
      launchRecord = baseStore.read();
      launchSnapshot = controller.getSnapshot();
    },
  });

  assert.equal(controller.selectKey("mame"), true);
  assert.equal(order.at(-1), "change");
  assert.equal(order.at(-2), "write");

  const categoryResult = controller.activate();
  assert.equal(categoryResult.activated, true);
  assert.equal(categoryResult.kind, "category");
  assert.equal(categoryResult.item.key, "mame");
  assert.equal("game" in categoryResult, false);
  assert.equal(launches.length, 0, "category activation must not call onLaunch");
  let snap = controller.getSnapshot();
  assert.equal(snap.transition, "push");
  assert.equal(snap.wheelPath, "/mame");
  assert.equal(snap.level, "letter");
  assert.equal(snap.stackDepth, 2);
  assert.equal(snap.selectedKey, "#");
  assert.deepEqual(snap.breadcrumb, [
    { path: "/", label: "Platforms" },
    { path: "/mame", label: "Arcade / MAME" },
  ]);
  assert.deepEqual(baseStore.read().stack, [
    { path: "/", key: "mame" },
    { path: "/mame", key: "#" },
  ]);

  assert.equal(controller.selectKey("C"), true);
  const letterResult = controller.activate();
  assert.equal(letterResult.activated, true);
  assert.equal(letterResult.kind, "category");
  assert.equal(letterResult.item.key, "C");
  assert.equal(launches.length, 0, "letter activation must not call onLaunch");
  snap = controller.getSnapshot();
  assert.equal(snap.transition, "push");
  assert.equal(snap.wheelPath, "/mame/C");
  assert.equal(snap.level, "game");
  assert.equal(snap.stackDepth, 3);
  assert.equal(snap.selectedKey, model.getWheel("/mame/C").items[0].key);
  assert.deepEqual(snap.breadcrumb, [
    { path: "/", label: "Platforms" },
    { path: "/mame", label: "Arcade / MAME" },
    { path: "/mame/C", label: "C" },
  ]);

  assert.equal(controller.selectKey("mame:contra"), true);
  assert.equal(controller.getSnapshot().selectedKey, "mame:contra");
  order.length = 0;
  const gameResult = controller.activate();
  assert.equal(gameResult.activated, true);
  assert.equal(gameResult.kind, "game");
  assert.equal(gameResult.item.key, "mame:contra");
  assert.equal(gameResult.game, entries.find((entry) => entry.gameKey === "mame:contra"));
  assert.equal(gameResult.item.game, gameResult.game);
  assert.equal(launches.length, 1);
  assert.equal(launches[0], gameResult.game);
  assert.deepEqual(order, ["write", "launch"], "location must be persisted immediately before onLaunch");
  assert.ok(launchRecord);
  assert.deepEqual(launchRecord.stack, [
    { path: "/", key: "mame" },
    { path: "/mame", key: "C" },
    { path: "/mame/C", key: "mame:contra" },
  ]);
  assert.equal(launchRecord.selectedByPath["/mame/C"], "mame:contra");
  assert.equal(launchSnapshot.selectedKey, "mame:contra");
  assert.equal(launchSnapshot.wheelPath, "/mame/C");
}

// 4. Pop restores parent selection; back at root is a silent no-op.
{
  const h = makeController();
  h.controller.selectKey("mame");
  h.controller.activate();
  h.controller.selectKey("C");
  h.controller.activate();
  h.controller.selectKey("mame:contra");

  assert.equal(h.controller.back(), "pop");
  let snap = h.controller.getSnapshot();
  assert.equal(snap.transition, "pop");
  assert.equal(snap.wheelPath, "/mame");
  assert.equal(snap.level, "letter");
  assert.equal(snap.stackDepth, 2);
  assert.equal(snap.selectedKey, "C");
  assert.equal(h.changes.at(-1).transition, "pop");
  assert.equal(h.changes.at(-1).selectedKey, "C");
  assert.deepEqual(h.store.read().stack, [
    { path: "/", key: "mame" },
    { path: "/mame", key: "C" },
  ]);

  assert.equal(h.controller.back(), "pop");
  snap = h.controller.getSnapshot();
  assert.equal(snap.transition, "pop");
  assert.equal(snap.wheelPath, "/");
  assert.equal(snap.level, "platform");
  assert.equal(snap.stackDepth, 1);
  assert.equal(snap.selectedKey, "mame");
  assert.equal(snap.canGoBack, false);
  assert.deepEqual(h.store.read().stack, [{ path: "/", key: "mame" }]);

  const changesBefore = h.changes.length;
  const writesBefore = h.storage.writes.length;
  assert.equal(h.controller.back(), "root");
  assert.equal(h.changes.length, changesBefore);
  assert.equal(h.storage.writes.length, writesBefore);
  assert.equal(h.controller.getSnapshot().selectedKey, "mame");
}

// 5. Hop from game wheel syncs parent letter, wraps, and Back lands on the new letter.
{
  const h = makeController();
  navigateToGame(h.controller, "mame", "C", "mame:contra");
  assert.equal(h.controller.getSnapshot().wheelPath, "/mame/C");

  assert.equal(h.controller.hop(1), true);
  let snap = h.controller.getSnapshot();
  assert.equal(snap.transition, "lateral");
  assert.equal(snap.wheelPath, "/mame/E");
  assert.equal(snap.level, "game");
  assert.equal(snap.stackDepth, 3);
  assert.equal(snap.selectedKey, "mame:exerion");
  assert.deepEqual(snap.breadcrumb, [
    { path: "/", label: "Platforms" },
    { path: "/mame", label: "Arcade / MAME" },
    { path: "/mame/E", label: "E" },
  ]);
  let record = h.store.read();
  assert.deepEqual(record.stack, [
    { path: "/", key: "mame" },
    { path: "/mame", key: "E" },
    { path: "/mame/E", key: "mame:exerion" },
  ]);
  assert.equal(record.selectedByPath["/mame"], "E");

  assert.equal(h.controller.back(), "pop");
  snap = h.controller.getSnapshot();
  assert.equal(snap.wheelPath, "/mame");
  assert.equal(snap.level, "letter");
  assert.equal(snap.selectedKey, "E");
  assert.equal(snap.transition, "pop");

  assert.equal(h.controller.activate().kind, "category");
  assert.equal(h.controller.getSnapshot().wheelPath, "/mame/E");
  assert.equal(h.controller.hop(-1), true);
  snap = h.controller.getSnapshot();
  assert.equal(snap.transition, "lateral");
  assert.equal(snap.wheelPath, "/mame/C");
  assert.equal(snap.selectedKey, model.getWheel("/mame/C").items[0].key);
  assert.equal(h.store.read().stack[1].key, "C");

  assert.equal(h.controller.hop(-1), true);
  snap = h.controller.getSnapshot();
  assert.equal(snap.wheelPath, "/mame/B");
  assert.equal(snap.selectedKey, "mame:batman");
  assert.equal(h.store.read().stack[1].key, "B");

  assert.equal(h.controller.hop(1), true);
  assert.equal(h.controller.getSnapshot().wheelPath, "/mame/C");
  assert.equal(h.store.read().stack[1].key, "C");

  // Wrap backwards from the first bucket (#) to the last bucket (E).
  h.controller.back();
  h.controller.selectKey("#");
  h.controller.activate();
  assert.equal(h.controller.getSnapshot().wheelPath, "/mame/%23");
  assert.equal(h.controller.hop(-1), true);
  snap = h.controller.getSnapshot();
  assert.equal(snap.wheelPath, "/mame/E");
  assert.equal(snap.selectedKey, "mame:exerion");
  assert.equal(h.store.read().stack[1].key, "E");
}

// 5b. Single-bucket platform hop is a no-op.
{
  const h = makeController();
  navigateToGame(h.controller, "atari", "A", "atari:adventure");
  let snap = h.controller.getSnapshot();
  assert.equal(snap.wheelPath, "/atari/A");
  assert.equal(snap.level, "game");
  assert.equal(snap.selectedKey, "atari:adventure");
  const changesBefore = h.changes.length;
  const writesBefore = h.storage.writes.length;
  assert.equal(h.controller.hop(1), false);
  assert.equal(h.controller.hop(-1), false);
  assert.equal(h.controller.hop(0), false);
  assert.equal(h.changes.length, changesBefore);
  assert.equal(h.storage.writes.length, writesBefore);
  assert.deepEqual(h.controller.getSnapshot(), snap);
}

// 6. Page hop on platform/letter wheels with configured hopPage, wrapping and no-op.
{
  const h = makeController({ hopPage: 2 });
  assert.equal(h.controller.hop(1), true);
  assert.equal(h.controller.getSnapshot().selectedKey, "gb");
  assert.equal(h.controller.getSnapshot().transition, "hop");
  assert.equal(h.store.read().stack[0].key, "gb");

  assert.equal(h.controller.hop(1), true);
  assert.equal(h.controller.getSnapshot().selectedKey, "atari");
  assert.equal(h.controller.hop(1), true);
  assert.equal(h.controller.getSnapshot().selectedKey, "mame");
  assert.equal(h.controller.hop(-1), true);
  assert.equal(h.controller.getSnapshot().selectedKey, "atari");
  assert.equal(h.controller.getSnapshot().selectedIndex, 4);

  h.controller.selectKey("sega");
  h.controller.activate();
  assert.equal(h.controller.getSnapshot().wheelPath, "/sega");
  assert.deepEqual(h.controller.getSnapshot().items.map((item) => item.key), ["C", "S"]);
  const changesBefore = h.changes.length;
  const writesBefore = h.storage.writes.length;
  assert.equal(h.controller.hop(1), false, "hopPage equal to wheel length wraps to the same index");
  assert.equal(h.controller.hop(-1), false);
  assert.equal(h.changes.length, changesBefore);
  assert.equal(h.storage.writes.length, writesBefore);
}

// 7. Search across platforms, selection, empty results, back/restore, persistence isolation.
{
  const h = makeController();
  navigateToGame(h.controller, "sega", "S", "sega:sonic-b");
  const before = h.controller.getSnapshot();
  assert.equal(before.wheelPath, "/sega/S");
  assert.equal(before.selectedKey, "sega:sonic-b");
  assert.equal(before.stackDepth, 3);
  const recordBefore = h.store.read();
  const writesBefore = h.storage.writes.length;
  const changesBefore = h.changes.length;

  assert.equal(h.controller.setSearch("contra"), true);
  let snap = h.controller.getSnapshot();
  const expectedKeys = model.search("contra", { limit: 250 }).map((item) => item.key);
  assert.equal(expectedKeys.length, 2);
  assert.ok(expectedKeys.includes("mame:contra"));
  assert.ok(expectedKeys.includes("nes:contra"));
  assert.equal(snap.transition, "search");
  assert.equal(snap.wheelPath, "search");
  assert.equal(snap.level, "search");
  assert.equal(snap.isSearch, true);
  assert.equal(snap.searching, true);
  assert.equal(snap.query, "contra");
  assert.equal(snap.wheel.path, "search");
  assert.equal(snap.wheel.level, "search");
  assert.equal(snap.wheel.eyebrow, "Search");
  assert.ok(typeof snap.wheel.title === "string" && snap.wheel.title.length > 0);
  assert.equal(snap.wheel.query, "contra");
  assert.equal(snap.wheel.gameCount, 2);
  assert.equal(snap.wheel.total, 2);
  assert.equal(snap.wheel.truncated, false);
  assert.equal(snap.searchTotal, 2);
  assert.equal(snap.searchTruncated, false);
  assert.deepEqual(snap.items.map((item) => item.key), expectedKeys);
  assert.equal(snap.count, 2);
  assert.equal(snap.selectedIndex, 0);
  assert.equal(snap.selectedKey, expectedKeys[0]);
  assert.equal(snap.selectedItem.key, expectedKeys[0]);
  assert.deepEqual(snap.breadcrumb, [
    { path: "/", label: "Platforms" },
    { path: "/sega", label: "Sega Genesis" },
    { path: "/sega/S", label: "S" },
    { path: null, label: 'Search: "contra"' },
  ]);
  assert.equal(snap.canGoBack, true);
  assert.equal(snap.stackDepth, 3);
  assert.equal(h.changes.length, changesBefore + 1);
  assert.equal(h.changes.at(-1).transition, "search");
  assert.equal(h.searches.length, 0);
  assert.equal(h.storage.writes.length, writesBefore);
  assert.deepEqual(h.store.read(), recordBefore);

  // Search wheel move/selectKey/hop and raw query preservation.
  assert.equal(h.controller.move(1), true);
  snap = h.controller.getSnapshot();
  assert.equal(snap.selectedKey, expectedKeys[1]);
  assert.equal(snap.selectedIndex, 1);
  assert.equal(snap.transition, "move");
  assert.equal(h.controller.selectKey(expectedKeys[0]), true);
  assert.equal(h.controller.getSnapshot().selectedKey, expectedKeys[0]);
  assert.equal(h.controller.move(0), false);
  assert.equal(h.controller.selectKey("missing"), false);
  assert.equal(h.controller.hop(1), true, "search wheel pages with hopPage wrap");
  assert.equal(h.controller.getSnapshot().transition, "hop");
  assert.equal(h.controller.getSnapshot().selectedKey, expectedKeys[1]);
  assert.equal(h.controller.selectKey(expectedKeys[1]), false);

  assert.equal(h.controller.setSearch("contra "), true);
  snap = h.controller.getSnapshot();
  assert.equal(snap.query, "contra ");
  assert.equal(snap.wheel.query, "contra ");
  assert.equal(snap.selectedKey, expectedKeys[1], "search selection key survives query refinement");
  assert.equal(snap.breadcrumb.at(-1).label, 'Search: "contra"');
  assert.equal(h.storage.writes.length, writesBefore);
  assert.deepEqual(h.store.read(), recordBefore);

  // Empty results behave as an active search with no selection.
  assert.equal(h.controller.setSearch("zzzz"), true);
  snap = h.controller.getSnapshot();
  assert.equal(snap.transition, "search");
  assert.equal(snap.searching, true);
  assert.equal(snap.isSearch, true);
  assert.equal(snap.count, 0);
  assert.equal(snap.selectedIndex, -1);
  assert.equal(snap.selectedKey, null);
  assert.equal(snap.selectedItem, null);
  assert.equal(snap.wheel.path, "search");
  assert.equal(snap.wheel.gameCount, 0);
  assert.equal(snap.wheel.total, 0);
  assert.equal(snap.wheel.truncated, false);
  assert.equal(snap.searchTotal, 0);
  assert.equal(snap.searchTruncated, false);
  assert.equal(snap.breadcrumb.at(-1).label, 'Search: "zzzz"');
  const emptyChangesBefore = h.changes.length;
  assert.equal(h.controller.move(1), false);
  assert.equal(h.controller.selectKey("mame:contra"), false);
  assert.equal(h.controller.hop(1), false);
  assert.deepEqual(h.controller.activate(), { activated: false });
  assert.equal(h.changes.length, emptyChangesBefore);
  assert.equal(h.launches.length, 0);
  assert.equal(h.storage.writes.length, writesBefore);

  // Back clears search, notifies input, and restores the exact underlying stack/selection.
  const searchesBefore = h.searches.length;
  assert.equal(h.controller.back(), "search");
  assert.deepEqual(h.searches.slice(searchesBefore), [""]);
  snap = h.controller.getSnapshot();
  assert.equal(snap.transition, "search-exit");
  assert.equal(snap.isSearch, false);
  assert.equal(snap.searching, false);
  assert.equal(snap.query, "");
  assert.equal(snap.wheelPath, "/sega/S");
  assert.equal(snap.level, "game");
  assert.equal(snap.selectedKey, "sega:sonic-b");
  assert.equal(snap.selectedIndex, before.selectedIndex);
  assert.equal(snap.stackDepth, 3);
  assert.deepEqual(snap.breadcrumb, before.breadcrumb);
  assert.equal(snap.canGoBack, true);
  assert.deepEqual(h.store.read(), recordBefore);
  assert.equal(h.storage.writes.length, writesBefore);

  // Activating from search persists the game's real location and new controller restores it.
  h.controller.setSearch("contra");
  h.controller.selectKey("nes:contra");
  const launchesBefore = h.launches.length;
  const searchesBeforeLaunch = h.searches.length;
  const changesBeforeLaunch = h.changes.length;
  const result = h.controller.activate();
  assert.equal(result.activated, true);
  assert.equal(result.kind, "game");
  assert.equal(result.item.key, "nes:contra");
  assert.equal(result.game, entries.find((entry) => entry.gameKey === "nes:contra"));
  assert.equal(h.launches.length, launchesBefore + 1);
  assert.equal(h.launches.at(-1).id, "contra");
  assert.equal(h.launches.at(-1).platform, "nes");
  assert.deepEqual(h.searches.slice(searchesBeforeLaunch), [""], "launch clears the active search input");
  assert.equal(h.changes.length, changesBeforeLaunch + 1);
  snap = h.controller.getSnapshot();
  assert.equal(snap.transition, "launch");
  assert.equal(snap.isSearch, false);
  assert.equal(snap.searching, false);
  assert.equal(snap.query, "");
  assert.equal(snap.wheelPath, "/nes/C");
  assert.equal(snap.level, "game");
  assert.equal(snap.selectedKey, "nes:contra");
  assert.equal(snap.selectedIndex, 0);
  assert.equal(snap.stackDepth, 3);
  assert.deepEqual(snap.breadcrumb, [
    { path: "/", label: "Platforms" },
    { path: "/nes", label: "Nintendo Entertainment System" },
    { path: "/nes/C", label: "C" },
  ]);
  const launchRecord = h.store.read();
  assert.deepEqual(launchRecord.stack, [
    { path: "/", key: "nes" },
    { path: "/nes", key: "C" },
    { path: "/nes/C", key: "nes:contra" },
  ]);
  assert.equal(launchRecord.selectedByPath["/"], "nes");
  assert.equal(launchRecord.selectedByPath["/nes"], "C");
  assert.equal(launchRecord.selectedByPath["/nes/C"], "nes:contra");
  assert.equal("search" in launchRecord.selectedByPath, false);
  assert.equal(JSON.stringify(launchRecord).includes('"search"'), false);
  assert.ok(h.storage.writes.length > writesBefore);

  const restored = makeController({ storage: h.storage, store: h.store });
  const restoredSnap = restored.controller.getSnapshot();
  assert.equal(restored.changes.length, 0);
  assert.equal(restoredSnap.transition, "init");
  assert.equal(restoredSnap.wheelPath, "/nes/C");
  assert.equal(restoredSnap.level, "game");
  assert.equal(restoredSnap.selectedKey, "nes:contra");
  assert.equal(restoredSnap.stackDepth, 3);
  assert.deepEqual(restoredSnap.breadcrumb, snap.breadcrumb);
}

// 7b. Leaving search via setSearch("") / whitespace restores underlying wheel without onSearchChange.
{
  const h = makeController();
  h.controller.setSearch("contra");
  assert.equal(h.controller.getSnapshot().searching, true);
  assert.equal(h.controller.setSearch(""), true);
  let snap = h.controller.getSnapshot();
  assert.equal(snap.transition, "search-exit");
  assert.equal(snap.searching, false);
  assert.equal(snap.isSearch, false);
  assert.equal(snap.query, "");
  assert.equal(snap.wheelPath, "/");
  assert.equal(snap.selectedKey, "sega");
  assert.equal(h.searches.length, 0, "only Back/goTo trigger onSearchChange");

  h.controller.setSearch("contra");
  assert.equal(h.controller.setSearch("   "), true);
  snap = h.controller.getSnapshot();
  assert.equal(snap.transition, "search-exit");
  assert.equal(snap.searching, false);
  assert.equal(snap.isSearch, false);
  assert.equal(snap.query, "   ");
  assert.equal(snap.wheelPath, "/");
  assert.equal(h.searches.length, 0);
  assert.equal(h.controller.setSearch("   "), false, "identical non-search query is a no-op");
}

// 7c. Launching from search clears the search input via onSearchChange; plain launches do not.
{
  const h = makeController();
  navigateToGame(h.controller, "mame", "C", "mame:contra");
  const searchesBeforePlain = h.searches.length;
  const plain = h.controller.activate();
  assert.equal(plain.activated, true);
  assert.equal(plain.kind, "game");
  assert.equal(h.searches.length, searchesBeforePlain, "activation outside search does not invoke onSearchChange");

  h.controller.setSearch("contra");
  h.controller.selectKey("mame:contra");
  const searchesBeforeSearch = h.searches.length;
  const launchesBefore = h.launches.length;
  const changesBefore = h.changes.length;
  const launched = h.controller.activate();
  assert.equal(launched.activated, true);
  assert.equal(launched.kind, "game");
  assert.deepEqual(h.searches.slice(searchesBeforeSearch), [""], "search activation clears a nonempty query input");
  assert.equal(h.launches.length, launchesBefore + 1);
  assert.equal(h.launches.at(-1).gameKey, "mame:contra");
  assert.equal(h.changes.length, changesBefore + 1);
  const snap = h.controller.getSnapshot();
  assert.equal(snap.transition, "launch");
  assert.equal(snap.isSearch, false);
  assert.equal(snap.query, "");
  assert.equal(snap.wheelPath, "/mame/C");
  assert.equal(snap.selectedKey, "mame:contra");

  h.controller.setSearch("   ");
  assert.equal(h.controller.getSnapshot().isSearch, false);
  const searchesBeforeWhitespace = h.searches.length;
  assert.equal(h.controller.activate().kind, "game");
  assert.deepEqual(h.searches.slice(searchesBeforeWhitespace), [""], "whitespace-only query is also cleared on launch");
}

// 7d. commitSelectedGame commits without launching, clears search, and persists canonical location.
{
  const h = makeController();
  navigateToGame(h.controller, "sega", "S", "sega:sonic-b");
  assert.equal(h.controller.commitSelectedGame().gameKey, "sega:sonic-b");
  assert.equal(h.launches.length, 0, "non-search commit does not launch");

  h.controller.setSearch("contra");
  h.controller.selectKey("nes:contra");
  const searchesBefore = h.searches.length;
  const changesBefore = h.changes.length;
  const writesBefore = h.storage.writes.length;
  const launchesBefore = h.launches.length;
  const committed = h.controller.commitSelectedGame();
  assert.equal(committed, entries.find((entry) => entry.gameKey === "nes:contra"));
  assert.equal(h.launches.length, launchesBefore, "search commit does not call onLaunch");
  assert.deepEqual(h.searches.slice(searchesBefore), [""], "commit clears the active search input");
  assert.equal(h.changes.length, changesBefore + 1, "search commit emits once");
  assert.ok(h.storage.writes.length > writesBefore);
  let snap = h.controller.getSnapshot();
  assert.equal(snap.transition, "launch");
  assert.equal(snap.isSearch, false);
  assert.equal(snap.query, "");
  assert.equal(snap.wheelPath, "/nes/C");
  assert.equal(snap.level, "game");
  assert.equal(snap.selectedKey, "nes:contra");
  assert.equal(snap.stackDepth, 3);
  assert.equal(snap.searchTotal, 0);
  assert.equal(snap.searchTruncated, false);
  const committedRecord = h.store.read();
  assert.deepEqual(committedRecord.stack, [
    { path: "/", key: "nes" },
    { path: "/nes", key: "C" },
    { path: "/nes/C", key: "nes:contra" },
  ]);
  assert.equal(JSON.stringify(committedRecord).includes('"search"'), false);
  const restored = makeController({ storage: h.storage, store: h.store });
  snap = restored.controller.getSnapshot();
  assert.equal(snap.wheelPath, "/nes/C");
  assert.equal(snap.selectedKey, "nes:contra");

  // Non-search commit persists the current selection without emitting when unchanged.
  const plainChangesBefore = h.changes.length;
  const plainWritesBefore = h.storage.writes.length;
  const plainSearchesBefore = h.searches.length;
  const plainLaunchesBefore = h.launches.length;
  assert.equal(h.controller.commitSelectedGame().gameKey, "nes:contra");
  assert.equal(h.changes.length, plainChangesBefore, "unchanged non-search commit emits nothing");
  assert.ok(h.storage.writes.length > plainWritesBefore, "non-search commit still persists");
  assert.equal(h.launches.length, plainLaunchesBefore);
  assert.equal(h.searches.length, plainSearchesBefore);
  assert.equal(h.controller.getSnapshot().selectedKey, "nes:contra");

  // Category and empty-result selections commit nothing.
  const hCategory = makeController();
  const categoryChangesBefore = hCategory.changes.length;
  const categoryWritesBefore = hCategory.storage.writes.length;
  assert.equal(hCategory.controller.commitSelectedGame(), null);
  assert.equal(hCategory.changes.length, categoryChangesBefore);
  assert.equal(hCategory.storage.writes.length, categoryWritesBefore);
  assert.equal(hCategory.launches.length, 0);
  assert.equal(hCategory.searches.length, 0);

  hCategory.controller.setSearch("zzzz");
  const emptyChangesBefore = hCategory.changes.length;
  const emptyWritesBefore = hCategory.storage.writes.length;
  const emptySearchesBefore = hCategory.searches.length;
  assert.equal(hCategory.controller.commitSelectedGame(), null);
  assert.equal(hCategory.changes.length, emptyChangesBefore);
  assert.equal(hCategory.storage.writes.length, emptyWritesBefore);
  assert.equal(hCategory.searches.length, emptySearchesBefore);
}

// 7e. activate() commits once (no double emit/onLaunch) and search totals expose truncation.
{
  const h = makeController();
  h.controller.setSearch("contra");
  const writesBefore = h.storage.writes.length;
  const changesBefore = h.changes.length;
  const searchesBefore = h.searches.length;
  const launchesBefore = h.launches.length;
  const result = h.controller.activate();
  assert.equal(result.activated, true);
  assert.equal(result.kind, "game");
  assert.equal(h.launches.length, launchesBefore + 1);
  assert.equal(h.changes.length, changesBefore + 1, "activation from search emits one transition");
  assert.deepEqual(h.searches.slice(searchesBefore), [""]);
  assert.equal(h.storage.writes.length, writesBefore + 1, "activation commits exactly once");
  assert.equal(h.changes.at(-1).transition, "launch");
  assert.equal(h.changes.at(-1).selectedKey, result.game.gameKey);
}
{
  const h = makeController({ searchLimit: 2 });
  assert.equal(h.controller.setSearch("run"), true);
  let snap = h.controller.getSnapshot();
  assert.equal(snap.count, 2);
  assert.equal(snap.items.length, 2);
  assert.deepEqual(snap.items.map((item) => item.key), ["gb:run-boy", "gb:super-run"]);
  assert.equal(snap.wheel.gameCount, 5);
  assert.equal(snap.wheel.total, 5);
  assert.equal(snap.wheel.truncated, true);
  assert.equal(snap.searchTotal, 5);
  assert.equal(snap.searchTruncated, true);

  assert.equal(h.controller.setSearch("contra"), true);
  snap = h.controller.getSnapshot();
  assert.equal(snap.count, 2);
  assert.equal(snap.searchTotal, 2);
  assert.equal(snap.searchTruncated, false);
  assert.equal(snap.wheel.total, 2);
  assert.equal(snap.wheel.truncated, false);

  assert.equal(h.controller.setSearch("zzzz"), true);
  snap = h.controller.getSnapshot();
  assert.equal(snap.searchTotal, 0);
  assert.equal(snap.searchTruncated, false);
  assert.equal(snap.wheel.truncated, false);
  assert.equal(h.controller.back(), "search");
  snap = h.controller.getSnapshot();
  assert.equal(snap.searchTotal, 0);
  assert.equal(snap.searchTruncated, false);

  const legacyModel = {
    getRoot: model.getRoot,
    getWheel: model.getWheel,
    search: model.search,
    getGameLocation: model.getGameLocation,
  };
  const legacy = makeController({ model: legacyModel, searchLimit: 2 });
  legacy.controller.setSearch("run");
  snap = legacy.controller.getSnapshot();
  assert.equal(snap.items.length, 2);
  assert.equal(snap.searchTotal, 2, "fallback uses items.length when searchWithTotal is absent");
  assert.equal(snap.searchTruncated, false);
  assert.equal(snap.wheel.total, 2);
  assert.equal(snap.wheel.truncated, false);
}

// 8. Restore from saved record, stale keys/paths, repair, corrupted stores, duplicate keys.
{
  const savedRecord = {
    version: 1,
    stack: [
      { path: "/", key: "mame" },
      { path: "/mame", key: "C" },
      { path: "/mame/C", key: "mame:contra" },
    ],
    selectedByPath: {
      "/": "mame",
      "/mame": "C",
      "/mame/C": "mame:contra",
      "/nes/M": "nes:megaman10",
    },
  };
  const h = seededHarness(savedRecord);
  let snap = h.controller.getSnapshot();
  assert.equal(h.changes.length, 0);
  assert.equal(h.storage.writes.length, 0);
  assert.equal(snap.transition, "init");
  assert.equal(snap.wheelPath, "/mame/C");
  assert.equal(snap.level, "game");
  assert.equal(snap.selectedKey, "mame:contra");
  assert.equal(snap.selectedIndex, model.getWheel("/mame/C").items.findIndex((item) => item.key === "mame:contra"));
  assert.equal(snap.stackDepth, 3);
  assert.deepEqual(snap.breadcrumb, [
    { path: "/", label: "Platforms" },
    { path: "/mame", label: "Arcade / MAME" },
    { path: "/mame/C", label: "C" },
  ]);

  // Popping and re-entering reuses saved selectedByPath for the child wheel.
  h.controller.back();
  h.controller.back();
  assert.equal(h.controller.getSnapshot().selectedKey, "mame");
  assert.equal(h.controller.activate().kind, "category");
  assert.equal(h.controller.getSnapshot().selectedKey, "C");
  assert.equal(h.controller.activate().kind, "category");
  assert.equal(h.controller.getSnapshot().selectedKey, "mame:contra");

  // Saved selectedByPath entry for a path not in the stack is used when entering.
  {
    const record = {
      version: 1,
      stack: [{ path: "/", key: "mame" }],
      selectedByPath: { "/": "mame", "/mame/C": "mame:contra" },
    };
    const h2 = seededHarness(record);
    h2.controller.activate(); // /mame letter wheel
    h2.controller.selectKey("C");
    h2.controller.activate(); // /mame/C should use saved key
    snap = h2.controller.getSnapshot();
    assert.equal(snap.wheelPath, "/mame/C");
    assert.equal(snap.selectedKey, "mame:contra");
  }

  // Stale/removed selected game falls back to the first item of the valid wheel.
  {
    const record = {
      version: 1,
      stack: [
        { path: "/", key: "mame" },
        { path: "/mame", key: "C" },
        { path: "/mame/C", key: "mame:removed" },
      ],
      selectedByPath: {
        "/": "mame",
        "/mame": "C",
        "/mame/C": "mame:removed",
      },
    };
    const h2 = seededHarness(record);
    snap = h2.controller.getSnapshot();
    assert.equal(snap.wheelPath, "/mame/C");
    assert.equal(snap.stackDepth, 3);
    assert.equal(snap.selectedKey, model.getWheel("/mame/C").items[0].key);
    assert.equal(snap.selectedIndex, 0);
  }

  // Invalid letter path falls back to the nearest valid ancestor.
  {
    const record = {
      version: 1,
      stack: [
        { path: "/", key: "mame" },
        { path: "/mame", key: "C" },
        { path: "/mame/Z", key: "mame:gone" },
      ],
      selectedByPath: { "/": "mame", "/mame": "C", "/mame/Z": "mame:gone" },
    };
    const h2 = seededHarness(record);
    snap = h2.controller.getSnapshot();
    assert.equal(snap.wheelPath, "/mame");
    assert.equal(snap.level, "letter");
    assert.equal(snap.stackDepth, 2);
    assert.equal(snap.selectedKey, "C");
  }

  // Invalid platform path falls back to root; root selection remains valid.
  {
    const record = {
      version: 1,
      stack: [
        { path: "/", key: "mame" },
        { path: "/atari-gone", key: "A" },
        { path: "/atari-gone/A", key: "gone" },
      ],
      selectedByPath: { "/": "mame", "/atari-gone": "A" },
    };
    const h2 = seededHarness(record);
    snap = h2.controller.getSnapshot();
    assert.equal(snap.wheelPath, "/");
    assert.equal(snap.selectedKey, "mame");
    assert.equal(snap.stackDepth, 1);
  }

  // Unreachable deeper path without its ancestor stops at the nearest valid ancestor.
  {
    const record = {
      version: 1,
      stack: [
        { path: "/", key: "mame" },
        { path: "/mame/C", key: "mame:contra" },
      ],
      selectedByPath: { "/": "mame", "/mame/C": "mame:contra" },
    };
    const h2 = seededHarness(record);
    snap = h2.controller.getSnapshot();
    assert.equal(snap.wheelPath, "/");
    assert.equal(snap.selectedKey, "mame");
    assert.equal(snap.stackDepth, 1);
  }

  // Missing parent keys are repaired when the child path is still valid.
  {
    const record = {
      version: 1,
      stack: [
        { path: "/", key: null },
        { path: "/mame", key: null },
        { path: "/mame/C", key: "mame:contra" },
      ],
      selectedByPath: {},
    };
    const h2 = seededHarness(record);
    snap = h2.controller.getSnapshot();
    assert.equal(snap.wheelPath, "/mame/C");
    assert.equal(snap.stackDepth, 3);
    assert.equal(snap.selectedKey, "mame:contra");
    assert.deepEqual(snap.breadcrumb, [
      { path: "/", label: "Platforms" },
      { path: "/mame", label: "Arcade / MAME" },
      { path: "/mame/C", label: "C" },
    ]);
    h2.controller.back();
    assert.equal(h2.controller.getSnapshot().wheelPath, "/mame");
    assert.equal(h2.controller.getSnapshot().selectedKey, "C");
    h2.controller.back();
    assert.equal(h2.controller.getSnapshot().wheelPath, "/");
    assert.equal(h2.controller.getSnapshot().selectedKey, "mame");
  }

  // Corrupted/wrong-version/bad-shape store values are ignored and open root.
  const corruptValues = [
    "{not json",
    JSON.stringify({ version: 2, stack: [{ path: "/", key: "mame" }], selectedByPath: {} }),
    JSON.stringify({ version: 1, stack: [], selectedByPath: {} }),
    JSON.stringify({ version: 1, stack: [{ path: "/", key: "mame" }], selectedByPath: [] }),
    JSON.stringify({ version: 1, stack: [{ path: "/", key: 42 }], selectedByPath: {} }),
  ];
  for (const raw of corruptValues) {
    const h2 = seededHarness(raw);
    snap = h2.controller.getSnapshot();
    assert.equal(snap.transition, "init");
    assert.equal(snap.wheelPath, "/");
    assert.equal(snap.selectedKey, "sega");
    assert.equal(snap.stackDepth, 1);
  }

  // Duplicate bare ids stay distinct through save/restore.
  {
    const mameRecord = seededHarness({
      version: 1,
      stack: [
        { path: "/", key: "mame" },
        { path: "/mame", key: "C" },
        { path: "/mame/C", key: "mame:contra" },
      ],
      selectedByPath: { "/": "mame", "/mame": "C", "/mame/C": "mame:contra" },
    });
    const nesRecord = seededHarness({
      version: 1,
      stack: [
        { path: "/", key: "nes" },
        { path: "/nes", key: "C" },
        { path: "/nes/C", key: "nes:contra" },
      ],
      selectedByPath: { "/": "nes", "/nes": "C", "/nes/C": "nes:contra" },
    });
    assert.equal(mameRecord.controller.getSnapshot().selectedKey, "mame:contra");
    assert.equal(mameRecord.controller.getSnapshot().selectedItem.gameKey, "mame:contra");
    assert.equal(nesRecord.controller.getSnapshot().selectedKey, "nes:contra");
    assert.equal(nesRecord.controller.getSnapshot().selectedItem.gameKey, "nes:contra");
    assert.equal(nesRecord.controller.getSnapshot().wheelPath, "/nes/C");
  }
}

// 9. goTo truncation and search clearing.
{
  const h = makeController();
  navigateToGame(h.controller, "mame", "C", "mame:contra");
  const changesBefore = h.changes.length;
  const writesBefore = h.storage.writes.length;
  const searchesBefore = h.searches.length;
  assert.equal(h.controller.goTo("/does-not-exist"), false);
  assert.equal(h.controller.goTo("/nes"), false, "paths not in the current stack are rejected");
  assert.equal(h.changes.length, changesBefore);
  assert.equal(h.storage.writes.length, writesBefore);
  assert.equal(h.searches.length, searchesBefore);

  assert.equal(h.controller.goTo("/mame"), true);
  let snap = h.controller.getSnapshot();
  assert.equal(snap.transition, "pop");
  assert.equal(snap.wheelPath, "/mame");
  assert.equal(snap.level, "letter");
  assert.equal(snap.selectedKey, "C");
  assert.equal(snap.stackDepth, 2);
  assert.deepEqual(snap.breadcrumb, [
    { path: "/", label: "Platforms" },
    { path: "/mame", label: "Arcade / MAME" },
  ]);
  assert.equal(h.changes.length, changesBefore + 1);
  assert.ok(h.storage.writes.length > writesBefore);
  assert.deepEqual(h.store.read().stack, [
    { path: "/", key: "mame" },
    { path: "/mame", key: "C" },
  ]);
  assert.equal(h.searches.length, searchesBefore);

  assert.equal(h.controller.goTo("/"), true);
  snap = h.controller.getSnapshot();
  assert.equal(snap.transition, "pop");
  assert.equal(snap.wheelPath, "/");
  assert.equal(snap.selectedKey, "mame");
  assert.equal(snap.stackDepth, 1);
  assert.deepEqual(h.store.read().stack, [{ path: "/", key: "mame" }]);

  h.controller.activate(); // /mame
  h.controller.selectKey("C");
  h.controller.activate(); // /mame/C
  h.controller.setSearch("contra");
  assert.equal(h.controller.getSnapshot().searching, true);
  const searchesBeforeClear = h.searches.length;
  assert.equal(h.controller.goTo("/nes"), false, "invalid breadcrumb target does not clear search");
  assert.equal(h.controller.getSnapshot().searching, true);
  assert.equal(h.controller.goTo("/"), true);
  assert.deepEqual(h.searches.slice(searchesBeforeClear), [""]);
  snap = h.controller.getSnapshot();
  assert.equal(snap.transition, "pop");
  assert.equal(snap.isSearch, false);
  assert.equal(snap.searching, false);
  assert.equal(snap.query, "");
  assert.equal(snap.wheelPath, "/");
  assert.equal(snap.selectedKey, "mame");
  assert.equal(snap.stackDepth, 1);
  assert.deepEqual(h.store.read().stack, [{ path: "/", key: "mame" }]);
}

// 10. Persistence failures never break navigation or launches.
{
  const throwingStore = {
    read() {
      throw new Error("read denied");
    },
    write() {
      throw new Error("QuotaExceededError");
    },
    clear() {
      throw new Error("clear denied");
    },
  };
  const changes = [];
  const launches = [];
  const searches = [];
  const controller = MenuController.createMenuController({
    model,
    store: throwingStore,
    onChange(snapshot) {
      changes.push(snapshot);
    },
    onLaunch(game) {
      launches.push(game);
    },
    onSearchChange(query) {
      searches.push(query);
    },
  });
  assert.equal(controller.getSnapshot().transition, "init");
  assert.equal(controller.selectKey("mame"), true);
  assert.equal(controller.activate().kind, "category");
  assert.equal(controller.back(), "pop");
  assert.equal(controller.getSnapshot().selectedKey, "mame");
  assert.equal(controller.activate().kind, "category");
  controller.selectKey("C");
  assert.equal(controller.activate().kind, "category");
  controller.selectKey("mame:contra");
  const launched = controller.activate();
  assert.equal(launched.activated, true);
  assert.equal(launched.kind, "game");
  assert.equal(launches.length, 1);
  assert.equal(launches[0].gameKey, "mame:contra");
  controller.setSearch("contra");
  assert.equal(controller.getSnapshot().searching, true);
  assert.equal(controller.back(), "search");
  assert.deepEqual(searches, [""]);
  assert.ok(changes.length > 0);
}
{
  const silentFailStore = {
    read: () => null,
    write: () => false,
    clear: () => false,
  };
  const h = makeController({ store: silentFailStore });
  assert.equal(h.controller.selectKey("gb"), true);
  assert.equal(h.controller.activate().kind, "category");
  h.controller.selectKey("O");
  assert.equal(h.controller.activate().kind, "category");
  assert.equal(h.controller.getSnapshot().wheelPath, "/gb/O");
  assert.equal(h.controller.back(), "pop");
}

// 11. Empty catalog controller does not throw and reports an empty wheel.
{
  const emptyModel = MenuModel.buildMenu({ entries: [], registry });
  const h = makeController({ model: emptyModel });
  let snap = h.controller.getSnapshot();
  assert.equal(snap.transition, "init");
  assert.equal(snap.wheelPath, "/");
  assert.equal(snap.level, "platform");
  assert.equal(snap.count, 0);
  assert.deepEqual(snap.items, []);
  assert.equal(snap.selectedIndex, -1);
  assert.equal(snap.selectedKey, null);
  assert.equal(snap.selectedItem, null);
  assert.equal(snap.isSearch, false);
  assert.equal(snap.searching, false);
  assert.deepEqual(snap.breadcrumb, [{ path: "/", label: "Platforms" }]);
  assert.equal(snap.canGoBack, false);
  assert.equal(snap.stackDepth, 1);

  const changesBefore = h.changes.length;
  assert.equal(h.controller.move(1), false);
  assert.equal(h.controller.moveBy(-2), false);
  assert.equal(h.controller.selectKey("sega"), false);
  assert.equal(h.controller.hop(1), false);
  assert.deepEqual(h.controller.activate(), { activated: false });
  assert.equal(h.controller.back(), "root");
  assert.equal(h.changes.length, changesBefore);
  assert.equal(h.launches.length, 0);

  assert.equal(h.controller.setSearch("contra"), true);
  snap = h.controller.getSnapshot();
  assert.equal(snap.searching, true);
  assert.equal(snap.isSearch, true);
  assert.equal(snap.count, 0);
  assert.equal(snap.wheel.path, "search");
  assert.equal(snap.wheel.gameCount, 0);
  assert.equal(snap.selectedIndex, -1);
  assert.equal(snap.selectedKey, null);
  assert.equal(h.controller.back(), "search");
  assert.deepEqual(h.searches, [""]);
  snap = h.controller.getSnapshot();
  assert.equal(snap.searching, false);
  assert.equal(snap.count, 0);

  assert.equal(h.controller.goTo("/"), true);
  assert.deepEqual(h.store.read(), {
    version: 1,
    stack: [{ path: "/", key: null }],
    selectedByPath: { "/": null },
  });
  assert.equal(h.controller.getSnapshot().count, 0);
  assert.equal(h.controller.getSnapshot().selectedKey, null);
}

// 12. Favorites wheel navigation, hop fallback, and launch.
{
  const favoritesModel = MenuModel.buildMenu({
    entries,
    registry,
    favorites: ["mame:contra", "nes:contra"],
  });
  const h = makeController({ model: favoritesModel, hopPage: 5 });
  let snap = h.controller.getSnapshot();
  assert.equal(snap.items[0].key, MenuModel.FAVORITES_KEY);
  assert.equal(h.controller.activate().kind, "category");
  snap = h.controller.getSnapshot();
  assert.equal(snap.wheelPath, MenuModel.FAVORITES_PATH);
  assert.equal(snap.level, "game");
  assert.equal(snap.count, 2);
  assert.deepEqual(snap.items.map((item) => item.gameKey), ["mame:contra", "nes:contra"]);
  assert.equal(snap.selectedKey, "mame:contra");
  assert.equal(snap.breadcrumb[0].path, "/");
  assert.equal(h.controller.hop(1), true, "hop pages within favorites instead of jumping letters");
  assert.equal(h.controller.getSnapshot().selectedKey, "nes:contra");
  const activated = h.controller.activate();
  assert.equal(activated.kind, "game");
  assert.equal(activated.game.gameKey, "nes:contra");
  assert.equal(h.launches.length, 1);
}

// 12b. Dynamic favorite removal repairs stack and selection via refresh().
{
  const favoritesModel = MenuModel.buildMenu({
    entries,
    registry,
    favorites: ["mame:contra", "nes:contra"],
  });
  const h = makeController({ model: favoritesModel });
  assert.equal(h.controller.activate().kind, "category");
  assert.equal(h.controller.getSnapshot().wheelPath, MenuModel.FAVORITES_PATH);
  assert.equal(h.controller.getSnapshot().selectedKey, "mame:contra");

  favoritesModel.setFavoriteKeys(["nes:contra"]);
  assert.equal(h.controller.refresh(), true);
  let snap = h.controller.getSnapshot();
  assert.equal(snap.wheelPath, MenuModel.FAVORITES_PATH);
  assert.equal(snap.selectedKey, "nes:contra");
  assert.equal(snap.transition, "refresh");

  favoritesModel.setFavoriteKeys([]);
  assert.equal(h.controller.refresh(), true);
  snap = h.controller.getSnapshot();
  assert.equal(snap.wheelPath, "/");
  assert.equal(snap.level, "platform");
  assert.equal(snap.selectedKey, "sega");
  assert.equal(snap.count, 5);
  assert.ok(snap.selectedItem);
}

// 12c. Dynamic favorite removal while searching still repairs the hidden stack.
{
  const favoritesModel = MenuModel.buildMenu({
    entries,
    registry,
    favorites: ["mame:contra"],
  });
  const h = makeController({ model: favoritesModel });
  assert.equal(h.controller.activate().kind, "category");
  h.controller.setSearch("contra");
  assert.equal(h.controller.getSnapshot().searching, true);
  favoritesModel.setFavoriteKeys([]);
  assert.equal(h.controller.refresh(), true);
  assert.equal(h.controller.getSnapshot().searching, true);
  h.controller.setSearch("");
  const snap = h.controller.getSnapshot();
  assert.equal(snap.searching, false);
  assert.equal(snap.wheelPath, "/");
  assert.equal(snap.selectedKey, "sega");
  assert.ok(snap.selectedItem);
}

// 13. Direction metadata for navigation, wraps, search and refresh.
{
  const h = makeController();
  assert.equal(h.controller.getSnapshot().direction, 0);
  assert.equal(h.controller.move(1), true);
  assert.equal(h.changes.at(-1).direction, 1);
  assert.equal(h.controller.move(-1), true);
  assert.equal(h.changes.at(-1).direction, -1);
  assert.equal(h.controller.move(-1), true, "wrap from first to last follows action direction");
  assert.equal(h.changes.at(-1).direction, -1);
  assert.equal(h.changes.at(-1).selectedIndex, 4);
  assert.equal(h.controller.move(1), true, "wrap from last to first follows action direction");
  assert.equal(h.changes.at(-1).direction, 1);
  assert.equal(h.changes.at(-1).selectedIndex, 0);
  assert.equal(h.controller.selectKey("gb"), true);
  assert.equal(h.changes.at(-1).direction, 1);
  assert.equal(h.controller.selectKey("sega"), true);
  assert.equal(h.changes.at(-1).direction, -1);
  const hh = makeController({ hopPage: 2 });
  assert.equal(hh.controller.hop(1), true);
  assert.equal(hh.changes.at(-1).direction, 1);
  assert.equal(hh.changes.at(-1).transition, "hop");
  assert.equal(hh.controller.hop(-1), true);
  assert.equal(hh.changes.at(-1).direction, -1);
  assert.equal(h.controller.activate().kind, "category");
  assert.equal(h.changes.at(-1).direction, 1);
  assert.equal(h.changes.at(-1).transition, "push");
  assert.equal(h.controller.back(), "pop");
  assert.equal(h.changes.at(-1).direction, -1);
  assert.equal(h.controller.setSearch("contra"), true);
  assert.equal(h.changes.at(-1).direction, 0);
  assert.equal(h.changes.at(-1).transition, "search");
  assert.equal(h.controller.move(1), true);
  assert.equal(h.changes.at(-1).direction, 1);
  assert.equal(h.changes.at(-1).transition, "move");
  assert.equal(h.controller.move(-1), true);
  assert.equal(h.changes.at(-1).direction, -1);
  assert.equal(h.controller.back(), "search");
  assert.equal(h.changes.at(-1).direction, 0);
  assert.equal(h.changes.at(-1).transition, "search-exit");
}

// 14. Fresh single-platform boot lands on the letter wheel at A and flags the intro.
{
  const singlePlatforms = {
    schemaVersion: 1,
    platforms: [fixturePlatforms.platforms.find((platform) => platform.id === "mame")],
  };
  const singleRegistry = PlatformRegistry.create(singlePlatforms);
  const singleRaw = rawFixtureEntries
    .filter((raw) => raw.platform === "mame")
    .concat([
      { id: "alpha", platform: "mame", title: "Alpha" },
      { id: "beta", platform: "mame", title: "Beta" },
      { id: "delta", platform: "mame", title: "Delta" },
    ]);
  const singleEntries = singleRaw.map((raw) => normalizeFixture(raw, singleRegistry));
  const singleModel = MenuModel.buildMenu({ entries: singleEntries, registry: singleRegistry });
  const h = makeController({ model: singleModel, startSinglePlatform: true });
  let snap = h.controller.getSnapshot();
  assert.equal(snap.level, "letter");
  assert.equal(snap.wheelPath, "/mame");
  assert.equal(snap.selectedKey, "A");
  assert.equal(snap.startEffect, "letter-intro");
  assert.equal(snap.direction, 0);
  assert.equal(snap.stackDepth, 2);
  assert.equal(h.changes.length, 0, "boot landing emits no action change");
  assert.deepEqual(h.store.read().stack.map((entry) => entry.key), ["mame", "A"]);
  assert.ok(h.storage.writes.length >= 1, "boot landing persists restored position");
  assert.equal(h.controller.consumeStartEffect(), "letter-intro");
  assert.equal(h.controller.consumeStartEffect(), null, "start effect is consumed once");
  assert.equal(h.controller.getSnapshot().startEffect, null, "snapshot stops advertising consumed effect");

  assert.equal(h.controller.move(1), true);
  snap = h.controller.getSnapshot();
  assert.equal(snap.selectedKey, "B");
  assert.equal(snap.direction, 1);
  assert.equal(snap.startEffect, null);

  const restored = makeController({ model: singleModel, startSinglePlatform: true, storage: h.storage });
  snap = restored.controller.getSnapshot();
  assert.equal(snap.level, "letter");
  assert.equal(snap.selectedKey, "B");
  assert.equal(snap.startEffect, null);
}

// 14b. Single-platform landing ignores favorites, works without A, and respects saved root state.
{
  const singlePlatforms = {
    schemaVersion: 1,
    platforms: [fixturePlatforms.platforms.find((platform) => platform.id === "mame")],
  };
  const singleRegistry = PlatformRegistry.create(singlePlatforms);
  const raws = [
    { id: "beta", platform: "mame", title: "Beta" },
    { id: "gamma", platform: "mame", title: "Gamma" },
    { id: "delta", platform: "mame", title: "Delta" },
  ];
  const entriesNoA = raws.map((raw) => normalizeFixture(raw, singleRegistry));
  const noAModel = MenuModel.buildMenu({ entries: entriesNoA, registry: singleRegistry });
  const noA = makeController({ model: noAModel, startSinglePlatform: true });
  assert.equal(noA.controller.getSnapshot().wheelPath, "/mame");
  assert.equal(noA.controller.getSnapshot().selectedKey, "B", "missing A falls back to first letter");
  assert.equal(noA.controller.getSnapshot().startEffect, "letter-intro");

  const withFavorites = MenuModel.buildMenu({
    entries: entriesNoA,
    registry: singleRegistry,
    favorites: ["mame:beta"],
  });
  const fav = makeController({ model: withFavorites, startSinglePlatform: true });
  assert.equal(fav.controller.getSnapshot().wheelPath, "/mame", "favorites root category does not block landing");

  const multi = makeController({ model, startSinglePlatform: true });
  assert.equal(multi.controller.getSnapshot().wheelPath, "/");
  assert.equal(multi.controller.getSnapshot().startEffect, null);

  const rootStorage = createMemoryStorage();
  rootStorage.setItem(MenuStore.STORAGE_KEY, JSON.stringify({
    version: 1,
    stack: [{ path: "/", key: "mame" }],
    selectedByPath: { "/": "mame" },
  }));
  rootStorage.writes.length = 0;
  const savedRoot = makeController({
    model: singleModelForRoot(),
    store: MenuStore.createStore(rootStorage),
    storage: rootStorage,
    startSinglePlatform: true,
  });
  assert.equal(savedRoot.controller.getSnapshot().startEffect, null);
  assert.equal(savedRoot.controller.getSnapshot().wheelPath, "/", "saved root is restored instead of auto-landing");
  assert.equal(savedRoot.controller.getSnapshot().selectedKey, "mame");
  assert.equal(rootStorage.writes.length, 0);

  function singleModelForRoot() {
    const singleReg = PlatformRegistry.create(singlePlatforms);
    const singleRaw = rawFixtureEntries
      .filter((raw) => raw.platform === "mame")
      .concat([{ id: "alpha", platform: "mame", title: "Alpha" }]);
    return MenuModel.buildMenu({
      entries: singleRaw.map((raw) => normalizeFixture(raw, singleReg)),
      registry: singleReg,
    });
  }
}

// 15. Two-item wheels honor preferred neighbour-click direction.
{
  const twoRegistry = PlatformRegistry.create({
    schemaVersion: 1,
    platforms: [fixturePlatforms.platforms.find((platform) => platform.id === "gb")],
  });
  const twoEntries = [
    { id: "run-a", platform: "gb", title: "Run A" },
    { id: "run-b", platform: "gb", title: "Run B" },
  ].map((raw) => normalizeFixture(raw, twoRegistry));
  const twoModel = MenuModel.buildMenu({ entries: twoEntries, registry: twoRegistry });
  const h = makeController({ model: twoModel });
  assert.equal(h.controller.activate().kind, "category");
  assert.equal(h.controller.activate().kind, "category");
  assert.equal(h.controller.getSnapshot().selectedKey, "gb:run-a");
  assert.equal(h.controller.selectKey("gb:run-b", -1), true);
  assert.equal(h.changes.at(-1).direction, -1, "prev neighbour in a two-item wheel animates as previous");
  assert.equal(h.controller.selectKey("gb:run-a", 1), true);
  assert.equal(h.changes.at(-1).direction, 1, "next neighbour in a two-item wheel animates as next");
}

console.log("menu-controller tests passed");
