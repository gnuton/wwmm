import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const PlatformRegistry = require("../platform-registry.cjs");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUILDER = path.join(ROOT, "scripts", "build-catalog.mjs");

const fixturePlatforms = {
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
    {
      id: "archive",
      label: "Archive Fixture",
      shortLabel: "Archive",
      order: 30,
      aliases: [],
      romExtensions: ["tar.gz", ".zip"],
      defaultCore: "archive-core",
      allowedCores: ["archive-core"],
      localDirs: ["roms/archive"],
    },
  ],
};

const legal = { license: "Fixture-only test license", status: "verified" };

const fixtureAllowlist = [
  {
    ...legal,
    id: "contra",
    title: "Contra (Arcade)",
    platform: "mame",
    core: "fbneo",
    romFileName: "contra.zip",
    tags: ["run-and-gun"],
  },
  {
    ...legal,
    id: "contra",
    title: "Contra (NES)",
    platform: "famicom", // alias -> canonical "nes"
    core: "nestopia",
    romFileName: "Contra.NES", // extension check is case-insensitive
    tags: ["nes"],
  },
  {
    ...legal,
    id: "contra",
    title: "Contra duplicate on NES",
    platform: "nes",
    core: "fceumm",
    romFileName: "contra.nes",
  },
  {
    ...legal,
    id: "badcore",
    title: "Bad Core",
    platform: "nes",
    core: "arcade",
    romFileName: "badcore.nes",
  },
  {
    ...legal,
    id: "badplat",
    title: "Bad Platform",
    platform: "snes",
    core: "snes9x",
    romFileName: "badplat.sfc",
  },
  {
    ...legal,
    id: "badext",
    title: "Bad Extension",
    platform: "nes",
    core: "fceumm",
    romFileName: "badext.zip",
  },
  {
    ...legal,
    id: "gridlee",
    title: "Gridlee",
    year: 1983,
    manufacturer: "Videa",
    developer: "Videa",
    buttons: 2,
    control: "8-way joystick, 2 buttons",
    tags: ["classic"],
    romFileName: "gridlee.zip",
  },
  {
    ...legal,
    id: "tarvalid",
    title: "Tar Archive",
    platform: "archive",
    core: "archive-core",
    romFileName: "game.tar.gz",
  },
  {
    ...legal,
    id: "zipvalid",
    title: "Zip Archive",
    platform: "archive",
    core: "archive-core",
    romFileName: "game.zip",
  },
  {
    ...legal,
    id: "gzinvalid",
    title: "Bad Gzip Archive",
    platform: "archive",
    core: "archive-core",
    romFileName: "game.gz",
  },
  {
    id: "unverified",
    title: "Unverified Entry",
    platform: "mame",
    core: "arcade",
    license: "Fixture-only test license",
    status: "unverified",
    romFileName: "unverified.zip",
  },
];

function runBuilder(extraArgs) {
  return spawnSync(process.execPath, [BUILDER, ...extraArgs], {
    cwd: ROOT,
    encoding: "utf8",
  });
}

const tmpDir = await mkdtemp(path.join(os.tmpdir(), "wwmm-catalog-build-"));
try {
  const platformsPath = path.join(tmpDir, "platforms.json");
  const allowlistPath = path.join(tmpDir, "allowlist.json");
  const outCatalog = path.join(tmpDir, "catalog.json");
  const outTrace = path.join(tmpDir, "catalog.trace.json");
  await writeFile(platformsPath, JSON.stringify(fixturePlatforms, null, 2));
  await writeFile(allowlistPath, JSON.stringify(fixtureAllowlist, null, 2));

  const result = runBuilder([
    "--allowlist", allowlistPath,
    "--platforms", platformsPath,
    "--out", outCatalog,
    "--trace", outTrace,
  ]);
  assert.equal(result.status, 0, `builder failed (${result.status}): ${result.stderr || result.stdout}`);

  const catalog = JSON.parse(await readFile(outCatalog, "utf8"));
  const trace = JSON.parse(await readFile(outTrace, "utf8"));

  assert.equal(catalog.schemaVersion, 2);
  assert.equal(catalog.entries.length, 5);
  assert.deepEqual(catalog.entries.map((e) => e.title).sort(), [
    "Contra (Arcade)",
    "Contra (NES)",
    "Gridlee",
    "Tar Archive",
    "Zip Archive",
  ]);

  const mameContra = catalog.entries.find((e) => e.gameKey === "mame:contra");
  const nesContra = catalog.entries.find((e) => e.gameKey === "nes:contra");
  assert.ok(mameContra, "mame:contra emitted");
  assert.ok(nesContra, "nes:contra emitted");
  assert.notEqual(mameContra.gameKey, nesContra.gameKey);
  assert.equal(mameContra.id, "contra");
  assert.equal(mameContra.platform, "mame");
  assert.equal(mameContra.system, "mame");
  assert.equal(mameContra.core, "fbneo");
  assert.equal(mameContra.romFileName, "contra.zip");
  assert.deepEqual(mameContra.tags, ["run-and-gun"]);
  assert.equal(nesContra.id, "contra");
  assert.equal(nesContra.platform, "nes");
  assert.equal(nesContra.system, "nes");
  assert.equal(nesContra.core, "nestopia");
  assert.equal(nesContra.romFileName, "Contra.NES");
  assert.deepEqual(nesContra.tags, ["nes"]);

  const gridlee = catalog.entries.find((e) => e.gameKey === "mame:gridlee");
  assert.ok(gridlee, "legacy entry resolves to mame gameKey");
  assert.equal(gridlee.id, "gridlee");
  assert.equal(gridlee.platform, "mame");
  assert.equal(gridlee.system, "mame");
  assert.equal(gridlee.core, "arcade");
  assert.equal(gridlee.developer, "Videa");
  assert.equal(gridlee.buttons, 2);
  assert.equal(gridlee.control, "8-way joystick, 2 buttons");
  assert.equal(gridlee.year, 1983);
  assert.equal(gridlee.manufacturer, "Videa");
  assert.deepEqual(gridlee.tags, ["classic"]);

  const tarValid = catalog.entries.find((e) => e.id === "tarvalid");
  assert.ok(tarValid, "multi-dot .tar.gz entry emitted");
  assert.equal(tarValid.platform, "archive");
  assert.equal(tarValid.romFileName, "game.tar.gz");
  const zipValid = catalog.entries.find((e) => e.id === "zipvalid");
  assert.ok(zipValid, "single-dot .zip entry emitted");
  assert.equal(zipValid.platform, "archive");
  assert.equal(zipValid.romFileName, "game.zip");

  assert.equal(catalog.entries.some((e) => e.title === "Contra duplicate on NES"), false);
  assert.equal(catalog.entries.some((e) => e.id === "badcore"), false);
  assert.equal(catalog.entries.some((e) => e.id === "badplat"), false);
  assert.equal(catalog.entries.some((e) => e.id === "badext"), false);
  assert.equal(catalog.entries.some((e) => e.id === "gzinvalid"), false);
  assert.equal(catalog.entries.some((e) => e.id === "unverified"), false);

  assert.equal(trace.schemaVersion, 2);
  assert.deepEqual(trace.totals, { input: 11, emitted: 5, skipped: 6, errors: 4, discovered: 0 });
  assert.equal(trace.errors.length, 4);
  assert.equal(trace.skipped.length, 6);

  const duplicateSkip = trace.skipped.find((s) => s.reason === "duplicate_gameKey");
  assert.ok(duplicateSkip, "duplicate_gameKey skip recorded");
  assert.equal(duplicateSkip.id, "contra");
  assert.equal(duplicateSkip.gameKey, "nes:contra");

  const validationSkips = trace.skipped.filter((s) => s.reason === "validation_error");
  assert.equal(validationSkips.length, 4);
  const skipFor = (id) => validationSkips.find((s) => s.id === id);

  assert.match(skipFor("badcore").errors.join(" | "), /not allowed/i);
  assert.match(skipFor("badplat").errors.join(" | "), /unknown platform.*snes/i);
  assert.match(skipFor("badext").errors.join(" | "), /romFileName extension.*\.zip.*not allowed/i);
  assert.match(skipFor("gzinvalid").errors.join(" | "), /romFileName extension "\.gz" is not allowed for platform "archive"/i);

  const legalSkip = trace.skipped.find((s) => s.reason === "not_verified_legal");
  assert.ok(legalSkip, "legal gate skip recorded");
  assert.equal(legalSkip.id, "unverified");

  const platformSource = trace.sources.find((s) => s.type === "platforms");
  assert.ok(platformSource, "trace sources include platforms file");
  assert.equal(path.resolve(ROOT, platformSource.path), platformsPath);
  assert.ok(trace.sources.some((s) => s.type === "allowlist"));

  // Invalid registry must fail startup clearly.
  const badPlatformsPath = path.join(tmpDir, "bad-platforms.json");
  await writeFile(badPlatformsPath, "{ not valid json");
  const badResult = runBuilder([
    "--allowlist", allowlistPath,
    "--platforms", badPlatformsPath,
    "--out", path.join(tmpDir, "bad-catalog.json"),
    "--trace", path.join(tmpDir, "bad-catalog.trace.json"),
  ]);
  assert.notEqual(badResult.status, 0, "invalid registry should fail startup");
  assert.match(`${badResult.stderr}\n${badResult.stdout}`, /platform registry/i);
} finally {
  await rm(tmpDir, { recursive: true, force: true });
}

// Committed catalog sanity check (kept non-fragile: no hardcoded entry count).
const committedCatalog = JSON.parse(await readFile(path.join(ROOT, "catalog.json"), "utf8"));
const committedPlatforms = JSON.parse(await readFile(path.join(ROOT, "platforms.json"), "utf8"));
const committedRegistry = PlatformRegistry.create(committedPlatforms);
assert.equal(committedCatalog.schemaVersion, 2);
assert.ok(committedCatalog.entries.length > 0);
const seenKeys = new Set();
for (const entry of committedCatalog.entries) {
  const platform = committedRegistry.get(entry.platform);
  assert.ok(platform, `entry ${entry.id} has known platform`);
  assert.equal(entry.system, entry.platform);
  assert.equal(entry.gameKey, `${entry.platform}:${entry.id}`);
  assert.equal(committedRegistry.resolveCore(entry.platform, entry.core), entry.core);
  assert.equal(seenKeys.has(entry.gameKey), false, `duplicate committed gameKey ${entry.gameKey}`);
  seenKeys.add(entry.gameKey);
}

console.log("ok - catalog build tests passed");
