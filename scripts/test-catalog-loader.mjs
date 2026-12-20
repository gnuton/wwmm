import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const PlatformRegistry = require("../platform-registry.cjs");

const registrySource = readFileSync(new URL("../platform-registry.cjs", import.meta.url), "utf8");
const catalogSource = readFileSync(new URL("../catalog.js", import.meta.url), "utf8");

const testPlatforms = {
  schemaVersion: 1,
  platforms: [
    {
      id: "mame",
      label: "Arcade / MAME",
      shortLabel: "Arcade",
      order: 10,
      aliases: ["arcade"],
      romExtensions: [".zip", ".7z"],
      defaultCore: "arcade",
      allowedCores: ["arcade", "fbneo"],
      localDirs: ["roms", "roms/mame"],
    },
    {
      id: "nes",
      label: "Nintendo Entertainment System",
      shortLabel: "NES",
      order: 20,
      aliases: ["famicom"],
      romExtensions: [".nes"],
      defaultCore: "fceumm",
      allowedCores: ["fceumm", "nestopia"],
      localDirs: ["roms/nes"],
    },
  ],
};

function createEnvironment(routes) {
  const fetched = [];
  const warnings = [];
  const sandbox = {
    console: {
      warn: (...args) => warnings.push(args.map(String).join(" ")),
      log: () => {},
      error: () => {},
    },
    fetch: async (url) => {
      const key = String(url);
      fetched.push(key);
      if (!Object.prototype.hasOwnProperty.call(routes, key)) {
        return { ok: false, status: 404, statusText: "Not Found", json: async () => ({}) };
      }
      const route = routes[key];
      if (route instanceof Error) throw route;
      return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(route)) };
    },
  };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  vm.runInContext(registrySource, context, { filename: "platform-registry.cjs" });
  vm.runInContext(catalogSource, context, { filename: "catalog.js" });
  return {
    Catalog: sandbox.Catalog,
    PlatformRegistry: sandbox.PlatformRegistry,
    fetched,
    warnings,
  };
}

// 1. v2 load: duplicate bare IDs across platforms, alias resolution, metadata,
// invalid entries dropped with warnings, getByKey / legacy getById, filter haystack.
{
  const env = createEnvironment({
    "./platforms.json": testPlatforms,
    "./catalog.json": {
      schemaVersion: 2,
      entries: [
        {
          id: "contra",
          gameKey: "mame:contra",
          platform: "mame",
          system: "mame",
          core: "arcade",
          title: "Contra (Arcade)",
          manufacturer: "Konami",
          developer: "Konami",
          buttons: 2,
          control: "8-way joystick, 2 buttons",
          year: 1987,
          license: "Fixture-only test license",
          status: "verified",
          tags: ["run-and-gun"],
        },
        {
          id: "contra",
          gameKey: "nes:contra",
          platform: "nes",
          system: "nes",
          core: "fceumm",
          title: "Contra (NES)",
          manufacturer: "Nintendo",
          developer: "Konami",
          buttons: 2,
          control: "D-pad, 2 buttons",
          year: 1988,
          license: "Fixture-only test license",
          status: "verified",
          tags: ["nes"],
        },
        {
          id: "aliasgame",
          platform: "famicom", // alias resolves to canonical nes
          core: "",
          title: "Alias Game",
          license: "Fixture-only test license",
          status: "verified",
          tags: [],
        },
        {
          id: "wrongkey",
          gameKey: "nes:wrongkey", // inconsistent key -> regenerate canonical mame:wrongkey
          platform: "mame",
          core: "fbneo",
          title: "Wrong Key",
          license: "Fixture-only test license",
          status: "verified",
          tags: [],
        },
        { id: "badplat", platform: "snes", core: "snes9x", title: "Bad Platform", status: "verified" },
        { id: "badcore", platform: "mame", core: "fceumm", title: "Bad Core", status: "verified" },
        { id: "notitle", platform: "mame", core: "arcade", title: "   ", status: "verified" },
        { id: "", platform: "mame", core: "arcade", title: "Missing Id", status: "verified" },
      ],
    },
  });

  const entries = await env.Catalog.load();
  assert.equal(env.Catalog.state.source, "./catalog.json");
  assert.ok(env.fetched.includes("./platforms.json"), "registry loaded via fetch when none is current");
  assert.equal(entries.length, 4);
  assert.equal(env.warnings.length, 4);
  assert.match(env.warnings.join("\n"), /unknown platform.*snes/i);
  assert.match(env.warnings.join("\n"), /not allowed/i);
  assert.match(env.warnings.join("\n"), /missing title/i);
  assert.match(env.warnings.join("\n"), /missing id/i);

  const mameContra = env.Catalog.getByKey("mame:contra");
  const nesContra = env.Catalog.getByKey("nes:contra");
  assert.ok(mameContra);
  assert.ok(nesContra);
  assert.notEqual(mameContra, nesContra);
  assert.equal(mameContra.id, "contra");
  assert.equal(mameContra.platform, "mame");
  assert.equal(mameContra.system, "mame");
  assert.equal(mameContra.core, "arcade");
  assert.equal(mameContra.gameKey, "mame:contra");
  assert.equal(mameContra.developer, "Konami");
  assert.equal(mameContra.buttons, 2);
  assert.equal(mameContra.control, "8-way joystick, 2 buttons");
  assert.equal(nesContra.id, "contra");
  assert.equal(nesContra.platform, "nes");
  assert.equal(nesContra.system, "nes");
  assert.equal(nesContra.core, "fceumm");
  assert.equal(nesContra.gameKey, "nes:contra");
  assert.equal(nesContra.control, "D-pad, 2 buttons");

  // Legacy getById returns the first match.
  assert.equal(env.Catalog.getById("contra"), mameContra);

  const aliasEntry = env.Catalog.getByKey("nes:aliasgame");
  assert.ok(aliasEntry);
  assert.equal(aliasEntry.platform, "nes");
  assert.equal(aliasEntry.system, "nes");
  assert.equal(aliasEntry.core, "fceumm");
  assert.equal(aliasEntry.gameKey, "nes:aliasgame");

  assert.equal(env.Catalog.getByKey("mame:wrongkey").gameKey, "mame:wrongkey");
  assert.equal(env.Catalog.getByKey("badcore"), null);
  assert.equal(env.Catalog.getByKey("snes:badplat"), null);

  assert.equal(env.Catalog.getPlatform("famicom").id, "nes");

  // Platform labels and canonical IDs are searchable.
  const nesLabelMatches = env.Catalog.filter("Entertainment System", "all");
  assert.equal(nesLabelMatches.length, 2);
  assert.ok(nesLabelMatches.every((e) => e.platform === "nes"));
  const mameLabelMatches = env.Catalog.filter("Arcade / MAME", "all");
  assert.equal(mameLabelMatches.length, 2);
  assert.ok(mameLabelMatches.every((e) => e.platform === "mame"));
  const idMatches = env.Catalog.filter("nes:contra", "all");
  assert.equal(idMatches.length, 1);
  assert.equal(idMatches[0].gameKey, "nes:contra");
}

// 2. v1 catalog compatibility (system aliases, omitted core/gameKey/platform).
{
  const env = createEnvironment({
    "./platforms.json": testPlatforms,
    "./catalog.json": {
      schemaVersion: 1,
      entries: [
        { id: "lag", title: "Legacy Arcade", system: "arcade", core: "fbneo", license: "Test", status: "verified", tags: [] },
        { id: "legacy-default", title: "Legacy Default", system: "mame", license: "Test", status: "verified", tags: [] },
        { id: "v1-alias", title: "Legacy Alias", system: "famicom", core: "nestopia", license: "Test", status: "verified", tags: [] },
      ],
    },
  });
  const entries = await env.Catalog.load();
  assert.equal(entries.length, 3);
  assert.equal(env.warnings.length, 0);
  const lag = env.Catalog.getById("lag");
  assert.equal(lag.platform, "mame");
  assert.equal(lag.system, "mame");
  assert.equal(lag.core, "fbneo");
  assert.equal(lag.gameKey, "mame:lag");
  const legacyDefault = env.Catalog.getById("legacy-default");
  assert.equal(legacyDefault.platform, "mame");
  assert.equal(legacyDefault.core, "arcade");
  assert.equal(legacyDefault.gameKey, "mame:legacy-default");
  const v1Alias = env.Catalog.getById("v1-alias");
  assert.equal(v1Alias.platform, "nes");
  assert.equal(v1Alias.system, "nes");
  assert.equal(v1Alias.core, "nestopia");
  assert.equal(v1Alias.gameKey, "nes:v1-alias");
}

// 3. Dev fallback to sources.allowlist.json (raw array) still works.
{
  const env = createEnvironment({
    "./platforms.json": testPlatforms,
    "./catalog.json": new Error("simulated catalog fetch failure"),
    "./sources.allowlist.json": [
      { id: "devgame", title: "Dev Game", system: "arcade", core: "arcade", license: "Test", status: "verified", tags: [] },
      { id: "devnes", title: "Dev NES", platform: "nes", core: "fceumm", license: "Test", status: "verified", tags: [] },
    ],
  });
  const entries = await env.Catalog.load();
  assert.equal(entries.length, 2);
  assert.equal(env.Catalog.state.source, "./sources.allowlist.json");
  assert.deepEqual(env.fetched, ["./platforms.json", "./catalog.json", "./sources.allowlist.json"]);
  assert.equal(env.Catalog.getByKey("mame:devgame").core, "arcade");
  assert.equal(env.Catalog.getByKey("nes:devnes").platform, "nes");
}

// 4. A registry loaded before Catalog.load() is reused (no second platforms fetch).
{
  const env = createEnvironment({
    "./platforms.json": testPlatforms,
    "./catalog.json": {
      schemaVersion: 1,
      entries: [{ id: "reuse", title: "Reuse", system: "mame", core: "arcade", license: "Test", status: "verified", tags: [] }],
    },
  });
  await env.PlatformRegistry.load();
  assert.deepEqual(env.fetched, ["./platforms.json"]);
  await env.Catalog.load();
  assert.deepEqual(env.fetched, ["./platforms.json", "./catalog.json"]);
  assert.equal(env.Catalog.getByKey("mame:reuse").title, "Reuse");
}

// 5. Registry failure (unavailable, fetch failure, invalid schema) fails clearly.
{
  const env = createEnvironment({
    "./catalog.json": { schemaVersion: 1, entries: [] },
  });
  await assert.rejects(() => env.Catalog.load(), /Platform registry failed to load/i);
  assert.equal(env.Catalog.state.source, null);
  assert.equal(env.Catalog.getAll().length, 0);
}
{
  const env = createEnvironment({
    "./platforms.json": { schemaVersion: 99, platforms: [] },
    "./catalog.json": { schemaVersion: 1, entries: [] },
  });
  await assert.rejects(() => env.Catalog.load(), /Platform registry failed to load.*schemaVersion/i);
}
{
  const sandbox = {
    console: { warn() {}, log() {}, error() {} },
    fetch: async () => ({ ok: false, status: 404, json: async () => ({}) }),
  };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  vm.runInContext(catalogSource, context, { filename: "catalog.js" });
  await assert.rejects(() => sandbox.Catalog.load(), /PlatformRegistry is unavailable/i);
}

// Committed catalog/trace checks are non-fragile (no hardcoded counts).
const committedCatalog = JSON.parse(readFileSync(new URL("../catalog.json", import.meta.url), "utf8"));
const committedPlatforms = JSON.parse(readFileSync(new URL("../platforms.json", import.meta.url), "utf8"));
const registry = PlatformRegistry.create(committedPlatforms);
assert.equal(committedCatalog.schemaVersion, 2);
assert.ok(committedCatalog.entries.length > 0);
const keys = new Set();
for (const entry of committedCatalog.entries) {
  const platform = registry.get(entry.platform);
  assert.ok(platform, `entry ${entry.id} has known platform`);
  assert.equal(entry.system, entry.platform);
  assert.equal(entry.gameKey, `${entry.platform}:${entry.id}`);
  assert.equal(registry.resolveCore(entry.platform, entry.core), entry.core);
  assert.equal(keys.has(entry.gameKey), false, `duplicate gameKey ${entry.gameKey}`);
  keys.add(entry.gameKey);
}

console.log("ok - catalog loader tests passed");
