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

const manifestFixture = {
  schemaVersion: 3,
  generatedAt: "2026-01-01T00:00:00.000Z",
  legalNotice: "Fixture-only test catalog manifest",
  defaultPlatform: "mame",
  platforms: [
    {
      id: "mame",
      order: 10,
      count: 2,
      file: "catalog.json",
      letters: [{ bucket: "#", count: 0 }, { bucket: "C", count: 1 }],
    },
    {
      id: "nes",
      order: 20,
      count: 2,
      file: "catalogs/nes.json",
      letters: [{ bucket: "C", count: 1 }],
    },
  ],
};

const mameChunk = {
  schemaVersion: 2,
  generatedAt: "2026-01-01T00:00:00.000Z",
  legalNotice: "Fixture-only test license",
  entries: [
    {
      id: "contra",
      gameKey: "mame:contra",
      platform: "mame",
      core: "arcade",
      title: "Contra (Arcade)",
      manufacturer: "Konami",
      year: 1987,
      license: "Fixture-only test license",
      status: "verified",
      tags: ["run-and-gun"],
    },
    {
      id: "pacman",
      platform: "mame",
      core: "arcade",
      title: "Pac-Man",
      manufacturer: "Namco",
      year: 1980,
      license: "Fixture-only test license",
      status: "verified",
      tags: [],
    },
  ],
};

const nesChunk = {
  schemaVersion: 2,
  generatedAt: "2026-01-01T00:00:00.000Z",
  legalNotice: "Fixture-only test license",
  entries: [
    {
      id: "contra",
      gameKey: "nes:contra",
      platform: "nes",
      core: "fceumm",
      title: "Contra (NES)",
      manufacturer: "Nintendo",
      year: 1988,
      license: "Fixture-only test license",
      status: "verified",
      tags: ["nes"],
    },
    {
      id: "aliasgame",
      platform: "famicom",
      title: "Alias Game",
      license: "Fixture-only test license",
      status: "verified",
      tags: [],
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
      const data = typeof route === "function" ? await route(key) : route;
      return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(data)) };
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
  assert.deepEqual(env.fetched, ["./platforms.json", "./catalog.index.json", "./catalog.json", "./sources.allowlist.json"]);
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
  assert.deepEqual(env.fetched, ["./platforms.json", "./catalog.index.json", "./catalog.json"]);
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

// 6. Manifest load: only the manifest and default platform chunk are fetched lazily.
{
  const env = createEnvironment({
    "./platforms.json": testPlatforms,
    "./catalog.index.json": manifestFixture,
    "./catalog.json": mameChunk,
    "./catalogs/nes.json": nesChunk,
  });
  const entries = await env.Catalog.load();
  assert.deepEqual(env.fetched, ["./platforms.json", "./catalog.index.json", "./catalog.json"]);
  assert.equal(env.fetched.includes("./catalogs/nes.json"), false);
  assert.equal(env.Catalog.state.source, "./catalog.index.json");
  const manifest = env.Catalog.getManifest();
  assert.ok(manifest);
  assert.equal(manifest.schemaVersion, 3);
  assert.equal(manifest.defaultPlatform, "mame");
  assert.equal(manifest.platforms.length, 2);
  assert.equal(env.Catalog.isPlatformLoaded("mame"), true);
  assert.equal(env.Catalog.isPlatformLoaded("nes"), false);
  assert.equal(env.Catalog.isPlatformLoaded("nope"), false);
  assert.equal(env.Catalog.needsPlatformLoad("mame"), false);
  assert.equal(env.Catalog.needsPlatformLoad("nes"), true);
  assert.equal(env.Catalog.needsPlatformLoad("nope"), false);
  assert.equal(entries.length, 2);
  assert.equal(env.Catalog.getAll().length, 2);
  assert.ok(env.Catalog.getAll().every((entry) => entry.platform === "mame"));
  assert.equal(env.Catalog.getByKey("mame:contra").title, "Contra (Arcade)");
  assert.equal(env.Catalog.getByKey("nes:contra"), null);
}

// 7. loadPlatform("nes"): lazy fetch, merge, alias/core normalization, no re-fetch.
{
  const env = createEnvironment({
    "./platforms.json": testPlatforms,
    "./catalog.index.json": manifestFixture,
    "./catalog.json": mameChunk,
    "./catalogs/nes.json": nesChunk,
  });
  await env.Catalog.load();
  const nesEntries = await env.Catalog.loadPlatform("nes");
  assert.equal(env.fetched.filter((url) => url === "./catalogs/nes.json").length, 1);
  assert.equal(nesEntries.length, 2);
  assert.ok(nesEntries.every((entry) => entry.platform === "nes"));
  assert.equal(env.Catalog.isPlatformLoaded("nes"), true);
  assert.equal(env.Catalog.needsPlatformLoad("nes"), false);
  assert.equal(env.Catalog.getAll().length, 4);

  const nesContra = env.Catalog.getByKey("nes:contra");
  assert.ok(nesContra);
  assert.equal(nesContra.platform, "nes");
  assert.equal(nesContra.system, "nes");
  assert.equal(nesContra.core, "fceumm");
  assert.equal(nesContra.title, "Contra (NES)");
  const aliasEntry = env.Catalog.getByKey("nes:aliasgame");
  assert.ok(aliasEntry);
  assert.equal(aliasEntry.platform, "nes");
  assert.equal(aliasEntry.system, "nes");
  assert.equal(aliasEntry.core, "fceumm");

  const again = await env.Catalog.loadPlatform("nes");
  assert.equal(env.fetched.filter((url) => url === "./catalogs/nes.json").length, 1);
  assert.equal(again.length, 2);
  assert.equal(env.Catalog.getAll().length, 4);
}

// 8. Concurrent loadPlatform calls share one in-flight request.
{
  const env = createEnvironment({
    "./platforms.json": testPlatforms,
    "./catalog.index.json": manifestFixture,
    "./catalog.json": mameChunk,
    "./catalogs/nes.json": nesChunk,
  });
  await env.Catalog.load();
  const first = env.Catalog.loadPlatform("nes");
  const second = env.Catalog.loadPlatform("nes");
  assert.equal(first, second);
  const [firstEntries, secondEntries] = await Promise.all([first, second]);
  assert.equal(env.fetched.filter((url) => url === "./catalogs/nes.json").length, 1);
  assert.equal(firstEntries.length, 2);
  assert.equal(secondEntries.length, 2);
  assert.equal(env.Catalog.getAll().length, 4);
}

// 9. Merging skips entries whose gameKey is already loaded.
{
  const duplicateChunk = {
    schemaVersion: 2,
    entries: [
      {
        id: "contra",
        gameKey: "mame:contra",
        platform: "mame",
        core: "arcade",
        title: "Duplicate MAME Contra",
        status: "verified",
        tags: [],
      },
      {
        id: "duckhunt",
        platform: "nes",
        core: "fceumm",
        title: "Duck Hunt",
        status: "verified",
        tags: [],
      },
    ],
  };
  const env = createEnvironment({
    "./platforms.json": testPlatforms,
    "./catalog.index.json": manifestFixture,
    "./catalog.json": mameChunk,
    "./catalogs/nes.json": duplicateChunk,
  });
  await env.Catalog.load();
  const loaded = await env.Catalog.loadPlatform("nes");
  assert.equal(env.Catalog.getAll().length, 3);
  assert.equal(env.Catalog.getByKey("mame:contra").title, "Contra (Arcade)");
  assert.equal(env.Catalog.getByKey("nes:duckhunt").title, "Duck Hunt");
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].gameKey, "nes:duckhunt");
  assert.equal(env.Catalog.isPlatformLoaded("nes"), true);
}

// 10. loadAll loads every remaining manifest platform with a file and returns all entries.
{
  const manifest = {
    ...manifestFixture,
    platforms: [
      ...manifestFixture.platforms,
      { id: "snes", order: 30, count: 1, letters: [] },
    ],
  };
  const env = createEnvironment({
    "./platforms.json": testPlatforms,
    "./catalog.index.json": manifest,
    "./catalog.json": mameChunk,
    "./catalogs/nes.json": nesChunk,
  });
  await env.Catalog.load();
  assert.equal(env.Catalog.isPlatformLoaded("nes"), false);
  const all = await env.Catalog.loadAll();
  assert.equal(all, env.Catalog.state.entries);
  assert.equal(all.length, 4);
  assert.equal(env.Catalog.getAll().length, 4);
  assert.equal(env.Catalog.isPlatformLoaded("mame"), true);
  assert.equal(env.Catalog.isPlatformLoaded("nes"), true);
  assert.equal(env.Catalog.isPlatformLoaded("snes"), false);
  assert.equal(env.Catalog.needsPlatformLoad("snes"), false);
  assert.equal(env.fetched.filter((url) => url === "./catalogs/nes.json").length, 1);
  await env.Catalog.loadAll();
  assert.equal(env.fetched.filter((url) => url === "./catalogs/nes.json").length, 1);
}

// 11. Platform chunk failure rejects without marking loaded; retry succeeds once route is fixed.
{
  const routes = {
    "./platforms.json": testPlatforms,
    "./catalog.index.json": manifestFixture,
    "./catalog.json": mameChunk,
  };
  const env = createEnvironment(routes);
  await env.Catalog.load();
  await assert.rejects(() => env.Catalog.loadPlatform("nes"), /HTTP 404/);
  assert.equal(env.Catalog.isPlatformLoaded("nes"), false);
  assert.equal(env.Catalog.needsPlatformLoad("nes"), true);
  assert.equal(env.Catalog.getAll().length, 2);
  assert.equal(env.Catalog.getByKey("nes:contra"), null);
  routes["./catalogs/nes.json"] = nesChunk;
  const retried = await env.Catalog.loadPlatform("nes");
  assert.equal(retried.length, 2);
  assert.equal(env.Catalog.isPlatformLoaded("nes"), true);
  assert.equal(env.Catalog.getAll().length, 4);
  assert.equal(env.Catalog.getByKey("nes:contra").title, "Contra (NES)");
}

// 12. Manifest 404/invalid falls back to legacy catalog loading behavior.
{
  const env = createEnvironment({
    "./platforms.json": testPlatforms,
    "./catalog.json": {
      schemaVersion: 2,
      entries: [
        {
          id: "legacy",
          platform: "mame",
          core: "arcade",
          title: "Legacy Entry",
          status: "verified",
          tags: [],
        },
      ],
    },
  });
  const entries = await env.Catalog.load();
  assert.deepEqual(env.fetched, ["./platforms.json", "./catalog.index.json", "./catalog.json"]);
  assert.equal(env.Catalog.state.source, "./catalog.json");
  assert.equal(env.Catalog.getManifest(), null);
  assert.equal(entries.length, 1);
  assert.equal(env.Catalog.isPlatformLoaded("mame"), true);
  assert.equal(env.Catalog.isPlatformLoaded("nes"), true);
  assert.equal(env.Catalog.isPlatformLoaded("nope"), true);
  assert.equal(env.Catalog.needsPlatformLoad("nes"), false);
  const legacyEntries = await env.Catalog.loadPlatform("nes");
  assert.equal(legacyEntries, env.Catalog.state.entries);
  assert.equal(env.Catalog.getAll().length, 1);
  const all = await env.Catalog.loadAll();
  assert.equal(all, env.Catalog.state.entries);
  assert.equal(env.fetched.filter((url) => url === "./catalog.json").length, 1);
}
{
  const env = createEnvironment({
    "./platforms.json": testPlatforms,
    "./catalog.index.json": { schemaVersion: 3, defaultPlatform: "mame", platforms: [] },
    "./catalog.json": mameChunk,
  });
  await env.Catalog.load();
  assert.equal(env.Catalog.state.source, "./catalog.json");
  assert.equal(env.Catalog.getManifest(), null);
  assert.equal(env.Catalog.getAll().length, 2);
  assert.ok(env.fetched.includes("./catalog.index.json"));
}
{
  const env = createEnvironment({
    "./platforms.json": testPlatforms,
    "./catalog.index.json": {
      schemaVersion: 3,
      defaultPlatform: "mame",
      platforms: [{ id: "mame", order: 10, count: 1, letters: [] }],
    },
  });
  await assert.rejects(() => env.Catalog.load(), /HTTP 404/);
  assert.equal(env.Catalog.state.manifest, null);
  assert.equal(env.Catalog.getAll().length, 0);
}
{
  const env = createEnvironment({
    "./platforms.json": testPlatforms,
    "./catalog.index.json": {
      schemaVersion: 2,
      defaultPlatform: "mame",
      platforms: manifestFixture.platforms,
    },
    "./catalog.json": mameChunk,
  });
  await env.Catalog.load();
  assert.deepEqual(env.fetched, ["./platforms.json", "./catalog.index.json", "./catalog.json"]);
  assert.equal(env.Catalog.state.source, "./catalog.json");
  assert.equal(env.Catalog.getManifest(), null);
  assert.equal(env.Catalog.getAll().length, 2);
}
{
  const env = createEnvironment({
    "./platforms.json": testPlatforms,
    "./catalog.index.json": {
      defaultPlatform: "mame",
      platforms: manifestFixture.platforms,
    },
    "./catalog.json": new Error("simulated legacy catalog failure"),
    "./sources.allowlist.json": [
      {
        id: "allowlist-entry",
        platform: "mame",
        core: "arcade",
        title: "Allowlist Entry",
        status: "verified",
        tags: [],
      },
    ],
  });
  await env.Catalog.load();
  assert.deepEqual(env.fetched, [
    "./platforms.json",
    "./catalog.index.json",
    "./catalog.json",
    "./sources.allowlist.json",
  ]);
  assert.equal(env.Catalog.state.source, "./sources.allowlist.json");
  assert.equal(env.Catalog.getManifest(), null);
  assert.equal(env.Catalog.getByKey("mame:allowlist-entry").title, "Allowlist Entry");
}

// 13. Unknown/no-file platforms resolve [] and omitted defaultPlatform uses first platform.
{
  const manifest = {
    ...manifestFixture,
    platforms: [
      ...manifestFixture.platforms,
      { id: "snes", order: 30, count: 1, letters: [] },
    ],
  };
  const env = createEnvironment({
    "./platforms.json": testPlatforms,
    "./catalog.index.json": manifest,
    "./catalog.json": mameChunk,
    "./catalogs/nes.json": nesChunk,
  });
  await env.Catalog.load();
  const unknownEntries = await env.Catalog.loadPlatform("nope");
  const noFileEntries = await env.Catalog.loadPlatform("snes");
  assert.equal(unknownEntries.length, 0);
  assert.equal(noFileEntries.length, 0);
  assert.equal(env.Catalog.isPlatformLoaded("snes"), false);
  assert.equal(env.Catalog.needsPlatformLoad("snes"), false);
  assert.equal(env.fetched.includes("./catalogs/nes.json"), false);
  assert.equal(env.Catalog.getAll().length, 2);
}
{
  const manifest = {
    schemaVersion: 3,
    generatedAt: "2026-01-01T00:00:00.000Z",
    legalNotice: "Fixture-only test catalog manifest",
    platforms: manifestFixture.platforms,
  };
  const env = createEnvironment({
    "./platforms.json": testPlatforms,
    "./catalog.index.json": manifest,
    "./catalog.json": mameChunk,
    "./catalogs/nes.json": nesChunk,
  });
  await env.Catalog.load();
  assert.equal(env.Catalog.state.source, "./catalog.index.json");
  assert.equal(env.Catalog.isPlatformLoaded("mame"), true);
  assert.equal(env.Catalog.isPlatformLoaded("nes"), false);
  assert.equal(env.Catalog.getAll().length, 2);
}

// 14. getManifest() returns a defensive deep copy.
{
  const env = createEnvironment({
    "./platforms.json": testPlatforms,
    "./catalog.index.json": manifestFixture,
    "./catalog.json": mameChunk,
    "./catalogs/nes.json": nesChunk,
  });
  await env.Catalog.load();
  const first = env.Catalog.getManifest();
  first.defaultPlatform = "nes";
  first.platforms[0].file = "catalogs/evil.json";
  first.platforms[1].file = "catalogs/evil-nes.json";
  first.platforms[1].id = "hacked";
  first.platforms.push({ id: "extra", file: "catalogs/evil-extra.json" });
  assert.equal(env.Catalog.isPlatformLoaded("nes"), false);
  assert.equal(env.Catalog.needsPlatformLoad("nes"), true);
  const second = env.Catalog.getManifest();
  assert.equal(second.defaultPlatform, "mame");
  assert.equal(second.platforms.length, 2);
  assert.equal(second.platforms[0].file, "catalog.json");
  assert.equal(second.platforms[1].id, "nes");
  assert.equal(second.platforms[1].file, "catalogs/nes.json");
  const nesEntries = await env.Catalog.loadPlatform("nes");
  assert.equal(nesEntries.length, 2);
  assert.equal(env.fetched.includes("./catalogs/evil-nes.json"), false);
  assert.equal(env.fetched.filter((url) => url === "./catalogs/nes.json").length, 1);
}

// 15. Reloading while a platform fetch is in flight discards stale results.
{
  let releaseNes;
  const gate = new Promise((resolve) => { releaseNes = resolve; });
  let nesAttempts = 0;
  const routes = {
    "./platforms.json": testPlatforms,
    "./catalog.index.json": manifestFixture,
    "./catalog.json": mameChunk,
    "./catalogs/nes.json": async () => {
      nesAttempts += 1;
      if (nesAttempts === 1) await gate;
      return nesChunk;
    },
  };
  const env = createEnvironment(routes);
  await env.Catalog.load();
  const staleLoad = env.Catalog.loadPlatform("nes");
  assert.equal(env.fetched.filter((url) => url === "./catalogs/nes.json").length, 1);
  await env.Catalog.load();
  assert.equal(env.Catalog.getByKey("nes:contra"), null);
  assert.equal(env.Catalog.isPlatformLoaded("nes"), false);
  const staleCheck = assert.rejects(() => staleLoad, /reloaded/i);
  releaseNes();
  await staleCheck;
  assert.equal(env.Catalog.isPlatformLoaded("nes"), false);
  assert.equal(env.Catalog.needsPlatformLoad("nes"), true);
  assert.equal(env.Catalog.getByKey("nes:contra"), null);
  assert.equal(env.Catalog.getAll().length, 2);
  const fresh = await env.Catalog.loadPlatform("nes");
  assert.equal(fresh.length, 2);
  assert.equal(env.Catalog.isPlatformLoaded("nes"), true);
  assert.equal(env.Catalog.getAll().length, 4);
  assert.equal(env.fetched.filter((url) => url === "./catalogs/nes.json").length, 2);
}

// 16. Calls before load() are safe: no fetch, no loaded platforms, [] results.
{
  const env = createEnvironment({
    "./platforms.json": testPlatforms,
    "./catalog.index.json": manifestFixture,
    "./catalog.json": mameChunk,
    "./catalogs/nes.json": nesChunk,
  });
  assert.equal(env.Catalog.getManifest(), null);
  assert.equal(env.Catalog.isPlatformLoaded("mame"), false);
  assert.equal(env.Catalog.needsPlatformLoad("mame"), false);
  const beforeLoadPlatform = await env.Catalog.loadPlatform("mame");
  const beforeLoadAll = await env.Catalog.loadAll();
  assert.equal(beforeLoadPlatform.length, 0);
  assert.equal(beforeLoadAll.length, 0);
  assert.equal(env.fetched.length, 0);
  assert.equal(env.Catalog.getAll().length, 0);
}

// 17. Registry aliases do not resolve as manifest platform ids.
{
  const env = createEnvironment({
    "./platforms.json": testPlatforms,
    "./catalog.index.json": manifestFixture,
    "./catalog.json": mameChunk,
    "./catalogs/nes.json": nesChunk,
  });
  await env.Catalog.load();
  const aliasEntries = await env.Catalog.loadPlatform("famicom");
  assert.equal(aliasEntries.length, 0);
  assert.equal(env.Catalog.isPlatformLoaded("famicom"), false);
  assert.equal(env.Catalog.needsPlatformLoad("famicom"), false);
  assert.equal(env.fetched.includes("./catalogs/nes.json"), false);
  assert.equal(env.Catalog.getAll().length, 2);
  assert.equal(env.Catalog.getPlatform("famicom").id, "nes");
}

// 18. Invalid entries in default and chunk files are dropped with warnings.
{
  const env = createEnvironment({
    "./platforms.json": testPlatforms,
    "./catalog.index.json": manifestFixture,
    "./catalog.json": {
      schemaVersion: 2,
      entries: [
        { id: "goodmame", platform: "mame", core: "arcade", title: "Good MAME", status: "verified", tags: [] },
        { id: "badcore", platform: "mame", core: "fceumm", title: "Bad Core", status: "verified", tags: [] },
        { id: "missingtitle", platform: "mame", core: "arcade", title: "   ", status: "verified", tags: [] },
      ],
    },
    "./catalogs/nes.json": {
      schemaVersion: 2,
      entries: [
        { id: "goodnes", platform: "nes", core: "fceumm", title: "Good NES", status: "verified", tags: [] },
        { id: "badplatform", platform: "snes", core: "snes9x", title: "Bad Platform", status: "verified", tags: [] },
      ],
    },
  });
  const loaded = await env.Catalog.load();
  assert.equal(loaded.length, 1);
  assert.equal(env.Catalog.getByKey("mame:goodmame").title, "Good MAME");
  assert.equal(env.warnings.length, 2);
  assert.match(env.warnings.join("\n"), /not allowed/i);
  assert.match(env.warnings.join("\n"), /missing title/i);
  const nesEntries = await env.Catalog.loadPlatform("nes");
  assert.equal(nesEntries.length, 1);
  assert.equal(env.Catalog.getByKey("nes:goodnes").title, "Good NES");
  assert.equal(env.Catalog.getByKey("snes:badplatform"), null);
  assert.equal(env.warnings.length, 3);
  assert.match(env.warnings[env.warnings.length - 1], /unknown platform.*snes/i);
  assert.equal(env.Catalog.getAll().length, 2);
}

// 19. loadAll() failure keeps loaded platforms; retry loads only remaining platforms.
{
  const routes = {
    "./platforms.json": testPlatforms,
    "./catalog.index.json": manifestFixture,
    "./catalog.json": mameChunk,
  };
  const env = createEnvironment(routes);
  await env.Catalog.load();
  assert.equal(env.Catalog.isPlatformLoaded("mame"), true);
  assert.equal(env.Catalog.isPlatformLoaded("nes"), false);
  await assert.rejects(() => env.Catalog.loadAll(), /HTTP 404/);
  assert.equal(env.Catalog.isPlatformLoaded("mame"), true);
  assert.equal(env.Catalog.isPlatformLoaded("nes"), false);
  assert.equal(env.Catalog.getAll().length, 2);
  assert.equal(env.Catalog.getByKey("nes:contra"), null);
  assert.equal(env.fetched.filter((url) => url === "./catalogs/nes.json").length, 1);
  const catalogFetches = env.fetched.filter((url) => url === "./catalog.json").length;
  const indexFetches = env.fetched.filter((url) => url === "./catalog.index.json").length;
  routes["./catalogs/nes.json"] = nesChunk;
  const all = await env.Catalog.loadAll();
  assert.equal(all.length, 4);
  assert.equal(env.Catalog.getAll().length, 4);
  assert.equal(env.Catalog.isPlatformLoaded("mame"), true);
  assert.equal(env.Catalog.isPlatformLoaded("nes"), true);
  assert.equal(env.fetched.filter((url) => url === "./catalogs/nes.json").length, 2);
  assert.equal(env.fetched.filter((url) => url === "./catalog.json").length, catalogFetches);
  assert.equal(env.fetched.filter((url) => url === "./catalog.index.json").length, indexFetches);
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
