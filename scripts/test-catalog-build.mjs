import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { foldInitial } from "./lib/rom-sources.mjs";

const require = createRequire(import.meta.url);
const PlatformRegistry = require("../platform-registry.cjs");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUILDER = path.join(ROOT, "scripts", "build-catalog.mjs");

function encodeRFC3986(value) {
  return encodeURIComponent(String(value)).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
}

function expectedLetterBuckets(entries) {
  const counts = new Map();
  for (const entry of entries) {
    const bucket = foldInitial(entry.title);
    counts.set(bucket, (counts.get(bucket) || 0) + 1);
  }
  return ["#", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"]
    .filter((bucket) => (counts.get(bucket) || 0) > 0)
    .map((bucket) => ({ bucket, count: counts.get(bucket) }));
}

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

function runBuilderIn(cwd, extraArgs) {
  return spawnSync(process.execPath, [BUILDER, ...extraArgs], {
    cwd,
    encoding: "utf8",
  });
}

function runBuilderInAsync(cwd, extraArgs) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [BUILDER, ...extraArgs], { cwd });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("close", (status) => resolve({ status, stdout, stderr }));
    child.on("error", (error) => resolve({ status: null, stdout, stderr: `${stderr}${error.message || error}` }));
  });
}

function runBuilder(extraArgs) {
  return runBuilderIn(ROOT, extraArgs);
}

const tmpDir = await mkdtemp(path.join(os.tmpdir(), "wwmm-catalog-build-"));
try {
  const platformsPath = path.join(tmpDir, "platforms.json");
  const allowlistPath = path.join(tmpDir, "allowlist.json");
  const outCatalog = path.join(tmpDir, "catalog.json");
  const outTrace = path.join(tmpDir, "catalog.trace.json");
  const outIndex = path.join(tmpDir, "catalog.index.json");
  const outCatalogsDir = path.join(tmpDir, "catalogs");
  const missingPlatformSources = path.join(tmpDir, "missing-platform-sources.json");
  await writeFile(platformsPath, JSON.stringify(fixturePlatforms, null, 2));
  await writeFile(allowlistPath, JSON.stringify(fixtureAllowlist, null, 2));

  const result = runBuilder([
    "--allowlist", allowlistPath,
    "--platforms", platformsPath,
    "--platform-sources", missingPlatformSources,
    "--out", outCatalog,
    "--trace", outTrace,
    "--catalog-index", outIndex,
    "--catalogs-dir", outCatalogsDir,
  ]);
  assert.equal(result.status, 0, `builder failed (${result.status}): ${result.stderr || result.stdout}`);

  const catalog = JSON.parse(await readFile(outCatalog, "utf8"));
  const trace = JSON.parse(await readFile(outTrace, "utf8"));
  const manifest = JSON.parse(await readFile(outIndex, "utf8"));

  assert.equal(catalog.schemaVersion, 2);
  assert.equal(manifest.schemaVersion, 3);
  assert.equal(manifest.defaultPlatform, "mame");
  assert.equal(manifest.generatedAt, catalog.generatedAt);
  assert.equal(manifest.legalNotice, catalog.legalNotice);
  assert.deepEqual(manifest.platforms.map((p) => p.id), ["mame", "nes", "archive"]);
  assert.deepEqual(manifest.platforms.map((p) => p.order), [10, 20, 30]);
  assert.deepEqual(manifest.platforms.map((p) => p.count), [2, 1, 2]);
  assert.equal(catalog.entries.length, 2);
  assert.deepEqual(catalog.entries.map((e) => e.title).sort(), [
    "Contra (Arcade)",
    "Gridlee",
  ]);
  assert.ok(catalog.entries.every((e) => e.platform === "mame"));

  const allEntries = [];
  for (const summary of manifest.platforms) {
    const chunkPath = path.resolve(ROOT, summary.file);
    const chunk = JSON.parse(await readFile(chunkPath, "utf8"));
    assert.equal(chunk.schemaVersion, 2);
    assert.equal(chunk.generatedAt, catalog.generatedAt);
    assert.equal(chunk.legalNotice, catalog.legalNotice);
    assert.equal(chunk.entries.length, summary.count);
    assert.deepEqual(summary.letters, expectedLetterBuckets(chunk.entries));
    allEntries.push(...chunk.entries);
  }
  assert.deepEqual(allEntries.map((e) => e.title).sort(), [
    "Contra (Arcade)",
    "Contra (NES)",
    "Gridlee",
    "Tar Archive",
    "Zip Archive",
  ]);

  const mameContra = allEntries.find((e) => e.gameKey === "mame:contra");
  const nesContra = allEntries.find((e) => e.gameKey === "nes:contra");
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

  const gridlee = allEntries.find((e) => e.gameKey === "mame:gridlee");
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

  const tarValid = allEntries.find((e) => e.id === "tarvalid");
  assert.ok(tarValid, "multi-dot .tar.gz entry emitted");
  assert.equal(tarValid.platform, "archive");
  assert.equal(tarValid.romFileName, "game.tar.gz");
  const zipValid = allEntries.find((e) => e.id === "zipvalid");
  assert.ok(zipValid, "single-dot .zip entry emitted");
  assert.equal(zipValid.platform, "archive");
  assert.equal(zipValid.romFileName, "game.zip");

  assert.equal(allEntries.some((e) => e.title === "Contra duplicate on NES"), false);
  assert.equal(allEntries.some((e) => e.id === "badcore"), false);
  assert.equal(allEntries.some((e) => e.id === "badplat"), false);
  assert.equal(allEntries.some((e) => e.id === "badext"), false);
  assert.equal(allEntries.some((e) => e.id === "gzinvalid"), false);
  assert.equal(allEntries.some((e) => e.id === "unverified"), false);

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
  const platformSourcesEntry = trace.sources.find((s) => s.type === "platform-sources");
  assert.ok(platformSourcesEntry, "trace sources include platform-sources file");
  assert.equal(path.resolve(ROOT, platformSourcesEntry.path), missingPlatformSources);
  assert.equal(trace.outputs.catalog, path.relative(ROOT, outCatalog).split(path.sep).join("/"));
  assert.equal(trace.outputs.catalogIndex, path.relative(ROOT, outIndex).split(path.sep).join("/"));
  assert.equal(trace.platforms.mame.count, 2);
  assert.equal(trace.platforms.nes.count, 1);
  assert.equal(trace.platforms.archive.count, 2);
  assert.equal(trace.outputs.platformFiles.mame, manifest.platforms.find((p) => p.id === "mame").file);
  assert.equal(trace.outputs.platformFiles.nes, manifest.platforms.find((p) => p.id === "nes").file);

  // Invalid registry must fail startup clearly.
  const badPlatformsPath = path.join(tmpDir, "bad-platforms.json");
  await writeFile(badPlatformsPath, "{ not valid json");
  const badResult = runBuilder([
    "--allowlist", allowlistPath,
    "--platforms", badPlatformsPath,
    "--platform-sources", missingPlatformSources,
    "--out", path.join(tmpDir, "bad-catalog.json"),
    "--trace", path.join(tmpDir, "bad-catalog.trace.json"),
    "--catalog-index", path.join(tmpDir, "bad-catalog.index.json"),
    "--catalogs-dir", path.join(tmpDir, "bad-catalogs"),
  ]);
  assert.notEqual(badResult.status, 0, "invalid registry should fail startup");
  assert.match(`${badResult.stderr}\n${badResult.stdout}`, /platform registry/i);
} finally {
  await rm(tmpDir, { recursive: true, force: true });
}

// --- Multi-platform expansion, manifest, chunks, extension validation, custom paths ---
const multiPlatforms = {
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
      id: "c64",
      label: "Commodore 64",
      shortLabel: "C64",
      order: 30,
      aliases: ["commodore-64"],
      romExtensions: [".d64", ".t64", ".tap", ".crt", ".prg", ".zip"],
      defaultCore: "c64",
      allowedCores: ["c64"],
      localDirs: ["roms/c64"],
    },
    {
      id: "snes",
      label: "Super Nintendo Entertainment System",
      shortLabel: "SNES",
      order: 40,
      aliases: ["super-nintendo", "sfc"],
      romExtensions: [".sfc", ".smc", ".zip"],
      defaultCore: "snes",
      allowedCores: ["snes", "snes9x", "bsnes"],
      localDirs: ["roms/snes"],
    },
  ],
};

const multiRoot = await mkdtemp(path.join(os.tmpdir(), "wwmm-multi-catalog-"));
try {
  // 1. Multi-platform build: HF + TOSEC expansion, RFC3986 URLs, slug dedupe,
  // per-platform chunks, manifest ordering/letters, trace outputs.
  {
    const ws = path.join(multiRoot, "ws");
    await mkdir(path.join(ws, "sources", "roms"), { recursive: true });
    await writeFile(path.join(ws, "platforms.json"), JSON.stringify(multiPlatforms, null, 2));
    await writeFile(path.join(ws, "sources.allowlist.json"), JSON.stringify([
      { ...legal, id: "arcade-contra", title: "Contra (Arcade)", platform: "mame", core: "arcade", romFileName: "contra.zip", tags: ["arcade"] },
      { ...legal, id: "gridlee", title: "Gridlee", platform: "mame", core: "arcade", romFileName: "gridlee.zip", tags: ["arcade"] },
    ], null, 2));
    await writeFile(
      path.join(ws, "sources", "roms", "nes.txt"),
      "\uFEFF" + [
        "10-Yard Fight (JP) (Rev-1).nes",
        "Some Game & Co.nes",
        "Foo!.nes",
        "10-Yard Fight (JP) (Rev-1).nes",
        "Foo?.nes",
        "1942 (JP).nes",
      ].join("\r\n") + "\r\n",
    );

    const tosecRows = [
      ["Commodore C64 [TOSEC]/Games/Commodore C64 - Games - [D64]/$100,000 Pyramid, The (1988)(Box Office)[cr ATC].zip", "$100,000 Pyramid, The", "1988", "Box Office"],
      ["Commodore C64 [TOSEC]/Games/Commodore C64 - Games - [D64]/10... Knockout! (1985)(Amersoft).zip", "10... Knockout!", "1985", "Amersoft"],
      ["Commodore C64 [TOSEC]/Games/Commodore C64 - Games - [D64]/100 Meter Dash (19xx)(-)[cr TBT].zip", "100 Meter Dash", "", "-"],
      ["Commodore C64 [TOSEC]/Games/Commodore C64 - Games - [D64]/Foo (1985)(Pub A).zip", "Foo", "1985", "Pub A"],
      ["Commodore C64 [TOSEC]/Games/Commodore C64 - Games - [D64]/Foo (1986)(Pub B).zip", "Foo", "1986", "Pub B"],
    ];
    await writeFile(
      path.join(ws, "sources", "roms", "c64.tsv"),
      "\uFEFFzipPath\ttitle\tyear\tpublisher\r\n" + tosecRows.map((row) => row.join("\t")).join("\r\n") + "\r\n",
    );
    await mkdir(path.join(ws, "sources", "thumbnails"), { recursive: true });
    await writeFile(
      path.join(ws, "sources", "thumbnails", "nes.tsv"),
      [
        "romFileName\tsnap\ttitle\tboxart",
        "10-Yard Fight (JP) (Rev-1).nes\t10-Yard Fight (Japan).png\t10-Yard Fight (Japan).png\t",
        "1942 (JP).nes\t1942 (Japan).png\t\t",
        "Some Game & Co.nes\t\t\tSome Game & Co Box.png",
      ].join("\n") + "\n",
    );
    await writeFile(
      path.join(ws, "sources", "thumbnails", "c64.tsv"),
      [
        "romFileName\tsnap\ttitle\tboxart",
        "$100,000 Pyramid, The (1988)(Box Office)[cr ATC].zip\t$100,000 Pyramid, The (1988)(Box Office)[cr ATC].png\t100,000 Pyramid, The (USA, Europe).png\t",
        "10... Knockout! (1985)(Amersoft).zip\t\t10... Knockout!.png\t",
      ].join("\n") + "\n",
    );
    await writeFile(path.join(ws, "sources", "platform-sources.json"), JSON.stringify({
      schemaVersion: 1,
      sources: [
        {
          platform: "nes",
          type: "huggingface",
          dataset: "fixture/roms",
          dir: "nes",
          listFile: "sources/roms/nes.txt",
          extensions: [".nes", ".zip"],
          urlBase: "https://example.test/hf/nes/",
          sourceUrl: "https://example.test/hf/nes",
          license: "Fixture NES license",
          tags: ["nes"],
          thumbnails: {
            repo: "libretro-thumbnails/Fixture_Set",
            snapsDir: "Named_Snaps",
            titlesDir: "Named_Titles",
            boxartsDir: "Named_Boxarts",
            mapFile: "sources/thumbnails/nes.tsv",
          },
        },
        {
          platform: "c64",
          type: "tosec",
          dir: "",
          listFile: "sources/roms/c64.tsv",
          extensions: [".d64", ".zip"],
          urlBase: "https://example.test/archive/Commodore_C64_TOSEC.zip/",
          sourceUrl: "https://example.test/archive/details",
          license: "Fixture C64 license",
          tags: ["c64", "tosec"],
          thumbnails: {
            repo: "libretro-thumbnails/Fixture_Set",
            snapsDir: "Named_Snaps",
            titlesDir: "Named_Titles",
            boxartsDir: "Named_Boxarts",
            mapFile: "sources/thumbnails/c64.tsv",
          },
        },
      ],
    }, null, 2));

    const result = runBuilderIn(ws, []);
    assert.equal(result.status, 0, `multi-platform builder failed (${result.status}): ${result.stderr || result.stdout}`);

    const catalog = JSON.parse(await readFile(path.join(ws, "catalog.json"), "utf8"));
    const manifest = JSON.parse(await readFile(path.join(ws, "catalog.index.json"), "utf8"));
    const trace = JSON.parse(await readFile(path.join(ws, "catalog.trace.json"), "utf8"));

    assert.equal(catalog.schemaVersion, 2);
    assert.equal(catalog.entries.length, 2);
    assert.ok(catalog.entries.every((entry) => entry.platform === "mame"));
    assert.deepEqual(catalog.entries.map((entry) => entry.id).sort(), ["arcade-contra", "gridlee"]);

    assert.equal(manifest.schemaVersion, 3);
    assert.equal(manifest.defaultPlatform, "mame");
    assert.equal(manifest.generatedAt, catalog.generatedAt);
    assert.equal(manifest.legalNotice, catalog.legalNotice);
    assert.deepEqual(manifest.platforms.map((p) => p.id), ["mame", "nes", "c64"]);
    assert.deepEqual(manifest.platforms.map((p) => p.order), [10, 20, 30]);
    assert.deepEqual(manifest.platforms.map((p) => p.count), [2, 5, 5]);
    assert.deepEqual(manifest.platforms.map((p) => p.file), [
      "catalog.json",
      "catalogs/nes.json",
      "catalogs/c64.json",
    ]);
    assert.deepEqual(manifest.platforms.find((p) => p.id === "mame").letters, [
      { bucket: "C", count: 1 },
      { bucket: "G", count: 1 },
    ]);
    assert.deepEqual(manifest.platforms.find((p) => p.id === "nes").letters, [
      { bucket: "#", count: 2 },
      { bucket: "F", count: 2 },
      { bucket: "S", count: 1 },
    ]);
    assert.deepEqual(manifest.platforms.find((p) => p.id === "c64").letters, [
      { bucket: "#", count: 3 },
      { bucket: "F", count: 2 },
    ]);

    const chunksById = new Map();
    for (const summary of manifest.platforms) {
      assert.equal(path.isAbsolute(summary.file), false, `manifest file is relative: ${summary.file}`);
      assert.equal(summary.file.includes("\\"), false, `manifest file uses POSIX separators: ${summary.file}`);
      const chunkPath = path.join(ws, ...summary.file.split("/"));
      const rawText = await readFile(chunkPath, "utf8");
      const chunk = JSON.parse(rawText);
      assert.equal(chunk.schemaVersion, 2);
      assert.equal(chunk.generatedAt, manifest.generatedAt);
      assert.equal(chunk.legalNotice, manifest.legalNotice);
      assert.equal(chunk.entries.length, summary.count);
      assert.deepEqual(summary.letters, expectedLetterBuckets(chunk.entries));
      assert.deepEqual(
        chunk.entries.map((entry) => entry.title),
        chunk.entries.map((entry) => entry.title).slice().sort((a, b) => a.localeCompare(b)),
      );
      if (summary.id !== manifest.defaultPlatform) {
        assert.equal(rawText, JSON.stringify(chunk) + "\n", `${summary.id} chunk should be compact JSON`);
      }
      chunksById.set(summary.id, chunk);
    }

    const nesEntries = chunksById.get("nes").entries;
    assert.equal(nesEntries.length, 5);
    const nesBase = "https://example.test/hf/nes/";
    for (const entry of nesEntries) {
      assert.equal(entry.platform, "nes");
      assert.equal(entry.system, "nes");
      assert.equal(entry.core, "fceumm");
      assert.equal(entry.license, "Fixture NES license");
      assert.equal(entry.status, "verified");
      assert.equal(entry.playable, "remote");
      assert.deepEqual(entry.tags, ["nes"]);
      assert.equal(entry.sourceUrl, "https://example.test/hf/nes");
      assert.equal(entry.romUrl, nesBase + encodeRFC3986(entry.romFileName));
    }
    const tenYard = nesEntries.find((entry) => entry.title === "10-Yard Fight (JP) (Rev-1)");
    assert.ok(tenYard, "HF title strips final extension");
    assert.equal(tenYard.id, "10-yard-fight-jp-rev-1");
    assert.equal(tenYard.romFileName, "10-Yard Fight (JP) (Rev-1).nes");
    assert.equal(tenYard.romUrl, `${nesBase}10-Yard%20Fight%20%28JP%29%20%28Rev-1%29.nes`);
    assert.equal(tenYard.year, null);
    assert.equal(tenYard.manufacturer, null);
    assert.equal(tenYard.genre, null);
    const thumbBase = "https://raw.githubusercontent.com/libretro-thumbnails/Fixture_Set/master/";
    assert.equal(
      tenYard.image,
      `${thumbBase}Named_Snaps/${encodeRFC3986("10-Yard Fight (Japan)")}.png`,
    );
    assert.equal(
      tenYard.imageTitle,
      `${thumbBase}Named_Titles/${encodeRFC3986("10-Yard Fight (Japan)")}.png`,
    );

    const someGame = nesEntries.find((entry) => entry.title === "Some Game & Co");
    assert.ok(someGame, "HF entry with ampersand");
    assert.equal(someGame.id, "some-game-co");
    assert.equal(someGame.romFileName, "Some Game & Co.nes");
    assert.equal(someGame.romUrl, `${nesBase}Some%20Game%20%26%20Co.nes`);
    assert.equal(
      someGame.image,
      `${thumbBase}Named_Boxarts/${encodeRFC3986("Some Game & Co Box")}.png`,
    );
    assert.equal(someGame.imageTitle, someGame.image, "boxart falls back for both image fields");

    const fooBang = nesEntries.find((entry) => entry.title === "Foo!");
    const fooQuestion = nesEntries.find((entry) => entry.title === "Foo?");
    assert.ok(fooBang && fooQuestion, "HF entries with punctuation titles");
    assert.equal(fooBang.id, "foo");
    assert.equal(fooQuestion.id, "foo-2");
    assert.equal(fooBang.romUrl, `${nesBase}Foo%21.nes`);
    assert.equal(fooQuestion.romUrl, `${nesBase}Foo%3F.nes`);
    assert.equal(new Set(nesEntries.map((entry) => entry.id)).size, nesEntries.length);

    const game1942 = nesEntries.find((entry) => entry.title === "1942 (JP)");
    assert.ok(game1942);
    assert.equal(game1942.id, "1942-jp");
    assert.equal(game1942.romFileName, "1942 (JP).nes");
    assert.equal(game1942.romUrl, `${nesBase}1942%20%28JP%29.nes`);
    assert.equal(
      game1942.image,
      `${thumbBase}Named_Snaps/${encodeRFC3986("1942 (Japan)")}.png`,
    );
    assert.equal(game1942.imageTitle, game1942.image, "snap falls back for imageTitle when title/boxart missing");
    assert.equal(fooBang.image, null);
    assert.equal(fooBang.imageTitle, null);

    const c64Entries = chunksById.get("c64").entries;
    assert.equal(c64Entries.length, 5);
    const c64Base = "https://example.test/archive/Commodore_C64_TOSEC.zip/";
    for (const entry of c64Entries) {
      const row = tosecRows.find((candidate) => candidate[0].slice(candidate[0].lastIndexOf("/") + 1) === entry.romFileName);
      assert.ok(row, `TOSEC romFileName maps to fixture row: ${entry.romFileName}`);
      assert.equal(entry.platform, "c64");
      assert.equal(entry.system, "c64");
      assert.equal(entry.core, "c64");
      assert.equal(entry.license, "Fixture C64 license");
      assert.equal(entry.status, "verified");
      assert.equal(entry.playable, "remote");
      assert.deepEqual(entry.tags, ["c64", "tosec"]);
      assert.equal(entry.sourceUrl, "https://example.test/archive/details");
      assert.equal(entry.romUrl, c64Base + encodeRFC3986(row[0]));
      assert.equal(entry.genre, null);
      assert.equal(entry.players, null);
    }
    const pyramid = c64Entries.find((entry) => entry.title === "$100,000 Pyramid, The");
    assert.ok(pyramid);
    assert.equal(pyramid.id, "100-000-pyramid-the");
    assert.equal(pyramid.romFileName, "$100,000 Pyramid, The (1988)(Box Office)[cr ATC].zip");
    assert.equal(pyramid.year, 1988);
    assert.equal(pyramid.manufacturer, "Box Office");
    assert.equal(
      pyramid.romUrl,
      c64Base
        + "Commodore%20C64%20%5BTOSEC%5D%2FGames%2FCommodore%20C64%20-%20Games%20-%20%5BD64%5D%2F%24100%2C000%20Pyramid%2C%20The%20%281988%29%28Box%20Office%29%5Bcr%20ATC%5D.zip",
    );
    assert.ok(pyramid.romUrl.includes("%2F"), "TOSEC romUrl encodes / as %2F");
    assert.equal(
      pyramid.image,
      `${thumbBase}Named_Snaps/${encodeRFC3986("$100,000 Pyramid, The (1988)(Box Office)[cr ATC]")}.png`,
    );
    assert.equal(
      pyramid.imageTitle,
      `${thumbBase}Named_Titles/${encodeRFC3986("100,000 Pyramid, The (USA, Europe)")}.png`,
    );

    const knockout = c64Entries.find((entry) => entry.title === "10... Knockout!");
    assert.ok(knockout);
    assert.equal(knockout.id, "10-knockout");
    assert.equal(knockout.year, 1985);
    assert.equal(knockout.manufacturer, "Amersoft");
    assert.equal(
      knockout.image,
      `${thumbBase}Named_Titles/${encodeRFC3986("10... Knockout!")}.png`,
    );
    assert.equal(knockout.imageTitle, knockout.image);

    const meterDash = c64Entries.find((entry) => entry.title === "100 Meter Dash");
    assert.ok(meterDash);
    assert.equal(meterDash.id, "100-meter-dash");
    assert.equal(meterDash.year, null);
    assert.equal(meterDash.manufacturer, null);
    assert.equal(meterDash.romFileName, "100 Meter Dash (19xx)(-)[cr TBT].zip");

    const fooC64 = c64Entries.filter((entry) => entry.title === "Foo");
    assert.equal(fooC64.length, 2);
    assert.deepEqual(fooC64.map((entry) => entry.id).sort(), ["foo", "foo-2"]);
    const foo1985 = fooC64.find((entry) => entry.year === 1985);
    const foo1986 = fooC64.find((entry) => entry.year === 1986);
    assert.ok(foo1985 && foo1986);
    assert.equal(foo1985.id, "foo");
    assert.equal(foo1985.manufacturer, "Pub A");
    assert.equal(foo1986.id, "foo-2");
    assert.equal(foo1986.manufacturer, "Pub B");

    assert.deepEqual(trace.totals, { input: 12, emitted: 12, skipped: 0, errors: 0, discovered: 0 });
    assert.equal(trace.errors.length, 0);
    assert.equal(trace.skipped.length, 0);
    const tracePlatformSources = trace.sources.find((s) => s.type === "platform-sources");
    assert.ok(tracePlatformSources, "trace sources include platform-sources");
    assert.equal(tracePlatformSources.path, "sources/platform-sources.json");
    assert.equal(trace.outputs.catalog, "catalog.json");
    assert.equal(trace.outputs.catalogIndex, "catalog.index.json");
    assert.equal(trace.outputs.platformFiles.mame, "catalog.json");
    assert.equal(trace.outputs.platformFiles.nes, "catalogs/nes.json");
    assert.equal(trace.outputs.platformFiles.c64, "catalogs/c64.json");
    assert.deepEqual(trace.platforms, {
      mame: { count: 2 },
      nes: { count: 5 },
      c64: { count: 5 },
    });
  }

  // 2. Disallowed extension line is skipped/recorded while build still succeeds;
  // a known-platform source with an unreadable list file and an unknown platform
  // source are skipped with trace errors.
  {
    const ws = path.join(multiRoot, "ext");
    await mkdir(path.join(ws, "sources", "roms"), { recursive: true });
    await writeFile(path.join(ws, "platforms.json"), JSON.stringify(multiPlatforms, null, 2));
    await writeFile(path.join(ws, "sources.allowlist.json"), JSON.stringify([
      { ...legal, id: "arcade-only", title: "Arcade Only", platform: "mame", core: "arcade", romFileName: "arcade.zip" },
    ], null, 2));
    await writeFile(path.join(ws, "sources", "roms", "ext.txt"), "Good Game.nes\nBad Game.exe\n");
    await writeFile(path.join(ws, "sources", "platform-sources.json"), JSON.stringify({
      schemaVersion: 1,
      sources: [
        {
          platform: "nes",
          type: "huggingface",
          dir: "nes",
          listFile: "sources/roms/ext.txt",
          extensions: [".nes"],
          urlBase: "https://example.test/ext/",
          sourceUrl: "https://example.test/ext",
          license: "Ext license",
          tags: ["nes"],
        },
        {
          platform: "snes",
          type: "huggingface",
          dir: "snes",
          listFile: "sources/roms/missing-snes.txt",
          extensions: [".sfc"],
          urlBase: "https://example.test/snes/",
          sourceUrl: "https://example.test/snes",
          license: "Snes license",
          tags: ["snes"],
        },
        {
          platform: "unknownplat",
          type: "huggingface",
          dir: "unknown",
          listFile: "sources/roms/never-read.txt",
          extensions: [".bin"],
          urlBase: "https://example.test/unknown/",
          sourceUrl: "https://example.test/unknown",
          license: "Unknown license",
          tags: ["unknown"],
        },
      ],
    }, null, 2));

    const result = runBuilderIn(ws, []);
    assert.equal(result.status, 0, `builder should complete with skipped entries: ${result.stderr || result.stdout}`);

    const catalog = JSON.parse(await readFile(path.join(ws, "catalog.json"), "utf8"));
    const manifest = JSON.parse(await readFile(path.join(ws, "catalog.index.json"), "utf8"));
    const trace = JSON.parse(await readFile(path.join(ws, "catalog.trace.json"), "utf8"));
    const nesChunk = JSON.parse(await readFile(path.join(ws, "catalogs", "nes.json"), "utf8"));

    assert.equal(catalog.entries.length, 1);
    assert.equal(catalog.entries[0].id, "arcade-only");
    assert.deepEqual(manifest.platforms.map((p) => p.id), ["mame", "nes"]);
    assert.deepEqual(manifest.platforms.map((p) => p.count), [1, 1]);
    assert.deepEqual(nesChunk.entries.map((entry) => entry.title), ["Good Game"]);
    assert.equal(trace.totals.emitted, 2);
    assert.equal(trace.totals.errors, 3);
    assert.equal(trace.totals.skipped, 3);
    assert.equal(trace.totals.input, 3);
    assert.equal(trace.errors.length, 3);
    assert.equal(trace.skipped.length, 3);
    assert.ok(trace.errors.some((msg) => /unknown platform "unknownplat"/i.test(msg)));
    assert.ok(trace.errors.some((msg) => /failed to read listFile.*missing-snes\.txt/i.test(msg)));
    assert.ok(trace.skipped.some((skip) => skip.reason === "unknown_platform"));
    const unreadableSkip = trace.skipped.find((skip) => skip.reason === "list_file_unreadable");
    assert.ok(unreadableSkip, "known platform with missing listFile recorded as list_file_unreadable");
    assert.match(unreadableSkip.errors.join(" | "), /missing-snes\.txt/i);
    const badExtSkip = trace.skipped.find((skip) => skip.reason === "validation_error");
    assert.ok(badExtSkip, "disallowed extension recorded as validation error");
    assert.equal(badExtSkip.id, "bad-game");
    assert.match(badExtSkip.errors.join(" | "), /romFileName extension "\.exe" is not allowed for platform "nes"/i);
  }

  // 3. Custom --catalog-index / --catalogs-dir / --out paths resolve relative to ROOT.
  {
    const ws = path.join(multiRoot, "custom");
    await mkdir(path.join(ws, "sources", "roms"), { recursive: true });
    await writeFile(path.join(ws, "platforms.json"), JSON.stringify(multiPlatforms, null, 2));
    await writeFile(path.join(ws, "sources.allowlist.json"), JSON.stringify([
      { ...legal, id: "arcade-only", title: "Arcade Only", platform: "mame", core: "arcade", romFileName: "arcade.zip" },
    ], null, 2));
    await writeFile(path.join(ws, "sources", "roms", "custom.txt"), "1942 (JP).nes\n");
    await writeFile(path.join(ws, "sources", "platform-sources.json"), JSON.stringify({
      schemaVersion: 1,
      sources: [
        {
          platform: "nes",
          type: "huggingface",
          dir: "nes",
          listFile: "sources/roms/custom.txt",
          extensions: [".nes"],
          urlBase: "https://example.test/custom/",
          sourceUrl: "https://example.test/custom",
          license: "Custom license",
          tags: ["nes"],
        },
      ],
    }, null, 2));

    const result = runBuilderIn(ws, [
      "--out", "dist/default.json",
      "--trace", "dist/trace.json",
      "--catalog-index", "dist/index/catalog.index.json",
      "--catalogs-dir", "dist/chunks",
    ]);
    assert.equal(result.status, 0, `custom paths builder failed: ${result.stderr || result.stdout}`);

    const defaultCatalog = JSON.parse(await readFile(path.join(ws, "dist", "default.json"), "utf8"));
    const manifest = JSON.parse(await readFile(path.join(ws, "dist", "index", "catalog.index.json"), "utf8"));
    const trace = JSON.parse(await readFile(path.join(ws, "dist", "trace.json"), "utf8"));

    assert.equal(manifest.schemaVersion, 3);
    assert.equal(manifest.defaultPlatform, "mame");
    assert.equal(manifest.generatedAt, defaultCatalog.generatedAt);
    assert.deepEqual(manifest.platforms.map((p) => p.id), ["mame", "nes"]);
    assert.deepEqual(manifest.platforms.map((p) => p.file), [
      "dist/default.json",
      "dist/chunks/nes.json",
    ]);
    for (const summary of manifest.platforms) {
      const chunk = JSON.parse(await readFile(path.join(ws, ...summary.file.split("/")), "utf8"));
      assert.equal(chunk.entries.length, summary.count);
    }
    assert.equal(defaultCatalog.entries.length, 1);
    assert.deepEqual(trace.outputs, {
      catalog: "dist/default.json",
      catalogIndex: "dist/index/catalog.index.json",
      platformFiles: {
        mame: "dist/default.json",
        nes: "dist/chunks/nes.json",
      },
    });
    assert.equal(trace.outputPath, "dist/default.json");
  }

  // 4. Slug collision assignment is independent of source/list/row input order.
  {
    const writeWorkspace = async (ws, reversed) => {
      await mkdir(path.join(ws, "sources", "roms"), { recursive: true });
      await writeFile(path.join(ws, "platforms.json"), JSON.stringify(multiPlatforms, null, 2));
      await writeFile(path.join(ws, "sources.allowlist.json"), JSON.stringify([
        { ...legal, id: "arcade-only", title: "Arcade Only", platform: "mame", core: "arcade", romFileName: "arcade.zip" },
      ], null, 2));
      const listA = ["Foo!.nes", "Alpha Game.nes"];
      const listB = ["Foo?.nes", "Beta Game.nes"];
      const tosecRows = [
        ["Commodore C64 [TOSEC]/Games/Commodore C64 - Games - [D64]/Foo (1985)(Pub A).zip", "Foo", "1985", "Pub A"],
        ["Commodore C64 [TOSEC]/Games/Commodore C64 - Games - [D64]/Foo (1986)(Pub B).zip", "Foo", "1986", "Pub B"],
      ];
      const sources = [
        {
          platform: "nes",
          type: "huggingface",
          dir: "nes",
          listFile: "sources/roms/a.txt",
          extensions: [".nes"],
          urlBase: "https://example.test/hf/a/",
          sourceUrl: "https://example.test/hf/a",
          license: "Fixture NES license",
          tags: ["nes"],
        },
        {
          platform: "nes",
          type: "huggingface",
          dir: "nes",
          listFile: "sources/roms/b.txt",
          extensions: [".nes"],
          urlBase: "https://example.test/hf/b/",
          sourceUrl: "https://example.test/hf/b",
          license: "Fixture NES license",
          tags: ["nes"],
        },
        {
          platform: "c64",
          type: "tosec",
          dir: "",
          listFile: "sources/roms/c64.tsv",
          extensions: [".d64", ".zip"],
          urlBase: "https://example.test/archive/Commodore_C64_TOSEC.zip/",
          sourceUrl: "https://example.test/archive/details",
          license: "Fixture C64 license",
          tags: ["c64", "tosec"],
        },
      ];
      const finalA = reversed ? listA.slice().reverse() : listA;
      const finalB = reversed ? listB.slice().reverse() : listB;
      const finalRows = reversed ? tosecRows.slice().reverse() : tosecRows;
      const finalSources = reversed ? sources.slice().reverse() : sources;
      await writeFile(path.join(ws, "sources", "roms", "a.txt"), finalA.join("\n") + "\n");
      await writeFile(path.join(ws, "sources", "roms", "b.txt"), finalB.join("\n") + "\n");
      await writeFile(
        path.join(ws, "sources", "roms", "c64.tsv"),
        "zipPath\ttitle\tyear\tpublisher\n" + finalRows.map((row) => row.join("\t")).join("\n") + "\n",
      );
      await writeFile(
        path.join(ws, "sources", "platform-sources.json"),
        JSON.stringify({ schemaVersion: 1, sources: finalSources }, null, 2),
      );
    };

    const collectMapping = async (ws) => {
      const entries = [];
      entries.push(...JSON.parse(await readFile(path.join(ws, "catalog.json"), "utf8")).entries);
      entries.push(...JSON.parse(await readFile(path.join(ws, "catalogs", "nes.json"), "utf8")).entries);
      entries.push(...JSON.parse(await readFile(path.join(ws, "catalogs", "c64.json"), "utf8")).entries);
      const mapping = {};
      for (const entry of entries) {
        mapping[`${entry.platform}:${entry.romFileName}`] = { id: entry.id, gameKey: entry.gameKey };
      }
      return mapping;
    };

    const wsNormal = path.join(multiRoot, "det-normal");
    const wsReversed = path.join(multiRoot, "det-reversed");
    await writeWorkspace(wsNormal, false);
    await writeWorkspace(wsReversed, true);
    const normalResult = runBuilderIn(wsNormal, []);
    assert.equal(normalResult.status, 0, `deterministic builder failed: ${normalResult.stderr || normalResult.stdout}`);
    const reversedResult = runBuilderIn(wsReversed, []);
    assert.equal(reversedResult.status, 0, `reversed builder failed: ${reversedResult.stderr || reversedResult.stdout}`);

    const normalMap = await collectMapping(wsNormal);
    const reversedMap = await collectMapping(wsReversed);
    assert.deepEqual(reversedMap, normalMap, "filename -> id/gameKey mapping must not depend on input order");
    assert.deepEqual(normalMap["nes:Foo!.nes"], { id: "foo", gameKey: "nes:foo" });
    assert.deepEqual(normalMap["nes:Foo?.nes"], { id: "foo-2", gameKey: "nes:foo-2" });
    assert.deepEqual(normalMap["c64:Foo (1985)(Pub A).zip"], { id: "foo", gameKey: "c64:foo" });
    assert.deepEqual(normalMap["c64:Foo (1986)(Pub B).zip"], { id: "foo-2", gameKey: "c64:foo-2" });
  }

  // 5. BOM + CRLF list/TSV parsing, '#' -> %23 URL encoding, malformed TOSEC rows skipped.
  {
    const ws = path.join(multiRoot, "encoding");
    await mkdir(path.join(ws, "sources", "roms"), { recursive: true });
    await writeFile(path.join(ws, "platforms.json"), JSON.stringify(multiPlatforms, null, 2));
    await writeFile(path.join(ws, "sources.allowlist.json"), JSON.stringify([
      { ...legal, id: "arcade-only", title: "Arcade Only", platform: "mame", core: "arcade", romFileName: "arcade.zip" },
    ], null, 2));
    await writeFile(
      path.join(ws, "sources", "roms", "enc-nes.txt"),
      "\uFEFFHash #1.nes\r\nGood Game.nes\r\n",
    );
    const encRows = [
      ["Commodore C64 [TOSEC]/Games/Commodore C64 - Games - [D64]/Hash # (1990)(Pub C).zip", "Hash #", "1990", "Pub C"],
      ["", "Blank Path Game", "1991", "Nobody"],
      ["Commodore C64 [TOSEC]/Games/Commodore C64 - Games - [D64]/", "Trailing Slash Game", "1992", "Nobody"],
      ["Commodore C64 [TOSEC]/Games/Commodore C64 - Games - [D64]/Second Game (1993)(Pub D).zip", "Second Game", "1993", "Pub D"],
    ];
    await writeFile(
      path.join(ws, "sources", "roms", "enc-c64.tsv"),
      "\uFEFFzipPath\ttitle\tyear\tpublisher\r\n" + encRows.map((row) => row.join("\t")).join("\r\n") + "\r\n",
    );
    await writeFile(path.join(ws, "sources", "platform-sources.json"), JSON.stringify({
      schemaVersion: 1,
      sources: [
        {
          platform: "nes",
          type: "huggingface",
          dir: "nes",
          listFile: "sources/roms/enc-nes.txt",
          extensions: [".nes"],
          urlBase: "https://example.test/enc/nes/",
          sourceUrl: "https://example.test/enc/nes",
          license: "Encoding license",
          tags: ["nes"],
        },
        {
          platform: "c64",
          type: "tosec",
          dir: "",
          listFile: "sources/roms/enc-c64.tsv",
          extensions: [".d64", ".zip"],
          urlBase: "https://example.test/enc/c64/",
          sourceUrl: "https://example.test/enc/c64",
          license: "Encoding license",
          tags: ["c64"],
        },
      ],
    }, null, 2));

    const result = runBuilderIn(ws, []);
    assert.equal(result.status, 0, `encoding/malformed builder failed: ${result.stderr || result.stdout}`);

    const manifest = JSON.parse(await readFile(path.join(ws, "catalog.index.json"), "utf8"));
    const trace = JSON.parse(await readFile(path.join(ws, "catalog.trace.json"), "utf8"));
    const nesChunk = JSON.parse(await readFile(path.join(ws, "catalogs", "nes.json"), "utf8"));
    const c64Chunk = JSON.parse(await readFile(path.join(ws, "catalogs", "c64.json"), "utf8"));

    assert.deepEqual(manifest.platforms.map((p) => p.id), ["mame", "nes", "c64"]);
    assert.deepEqual(manifest.platforms.map((p) => p.count), [1, 2, 2]);
    assert.deepEqual(nesChunk.entries.map((e) => e.title).sort(), ["Good Game", "Hash #1"]);
    assert.ok(!nesChunk.entries.some((e) => e.title.includes("\uFEFF")), "BOM stripped from HF list");
    const hashNes = nesChunk.entries.find((e) => e.title === "Hash #1");
    assert.ok(hashNes);
    assert.equal(hashNes.id, "hash-1");
    assert.equal(hashNes.romUrl, "https://example.test/enc/nes/Hash%20%231.nes");
    assert.ok(hashNes.romUrl.includes("%23") && !hashNes.romUrl.includes("#"));

    assert.deepEqual(c64Chunk.entries.map((e) => e.title).sort(), ["Hash #", "Second Game"]);
    assert.ok(!c64Chunk.entries.some((e) => e.title.includes("\uFEFF")), "BOM stripped from TSV header/rows");
    const hashC64 = c64Chunk.entries.find((e) => e.title === "Hash #");
    assert.ok(hashC64);
    assert.equal(hashC64.id, "hash");
    assert.equal(hashC64.year, 1990);
    const hashZipPath = encRows[0][0];
    assert.equal(hashC64.romUrl, "https://example.test/enc/c64/" + encodeRFC3986(hashZipPath));
    assert.ok(hashC64.romUrl.includes("%23") && !hashC64.romUrl.includes("#"));
    assert.equal(c64Chunk.entries.some((e) => e.title === "Blank Path Game" || e.title === "Trailing Slash Game"), false);

    assert.equal(trace.totals.input, 7);
    assert.equal(trace.totals.emitted, 5);
    assert.equal(trace.totals.skipped, 2);
    assert.equal(trace.totals.errors, 2);
    const malformedSkips = trace.skipped.filter((skip) => skip.reason === "validation_error");
    assert.equal(malformedSkips.length, 2);
    assert.ok(malformedSkips.every((skip) => /zipPath/i.test(skip.errors.join(" | "))));
    assert.equal(trace.errors.filter((msg) => /zipPath/i.test(msg)).length, 2);
  }

  // 6. --check-remote: URL-level HEAD cache dedupe; 404/410 drop, 429/5xx keep.
  {
    const ws = path.join(multiRoot, "remote");
    await mkdir(path.join(ws, "sources", "roms"), { recursive: true });
    const statusByPath = new Map([
      ["/shared", 200],
      ["/missing", 404],
      ["/gone", 410],
      ["/limited", 429],
      ["/error", 503],
    ]);
    const hits = new Map();
    const server = createServer((req, res) => {
      const pathname = new URL(req.url, "http://127.0.0.1").pathname;
      hits.set(pathname, (hits.get(pathname) || 0) + 1);
      const status = statusByPath.get(pathname) || 404;
      res.writeHead(status, { "content-length": "0" });
      res.end();
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const { port } = server.address();
      const baseUrl = `http://127.0.0.1:${port}`;
      await writeFile(path.join(ws, "platforms.json"), JSON.stringify(multiPlatforms, null, 2));
      await writeFile(path.join(ws, "sources.allowlist.json"), JSON.stringify([
        { ...legal, id: "missing404", title: "Missing 404", platform: "mame", core: "arcade", romFileName: "missing404.zip", sourceUrl: `${baseUrl}/missing` },
        { ...legal, id: "gone410", title: "Gone 410", platform: "mame", core: "arcade", romFileName: "gone410.zip", sourceUrl: `${baseUrl}/gone` },
        { ...legal, id: "limited429", title: "Rate Limited", platform: "mame", core: "arcade", romFileName: "limited429.zip", sourceUrl: `${baseUrl}/limited` },
        { ...legal, id: "error503", title: "Server Error", platform: "mame", core: "arcade", romFileName: "error503.zip", sourceUrl: `${baseUrl}/error` },
      ], null, 2));
      await writeFile(path.join(ws, "sources", "roms", "shared.txt"), "Shared A.nes\nShared B.nes\n");
      await writeFile(path.join(ws, "sources", "platform-sources.json"), JSON.stringify({
        schemaVersion: 1,
        sources: [
          {
            platform: "nes",
            type: "huggingface",
            dir: "nes",
            listFile: "sources/roms/shared.txt",
            extensions: [".nes"],
            urlBase: "https://example.test/shared/",
            sourceUrl: `${baseUrl}/shared`,
            license: "Shared license",
            tags: ["nes"],
          },
        ],
      }, null, 2));

      const result = await runBuilderInAsync(ws, ["--check-remote"]);
      assert.equal(result.status, 0, `check-remote builder failed: ${result.stderr || result.stdout}`);

      const catalog = JSON.parse(await readFile(path.join(ws, "catalog.json"), "utf8"));
      const manifest = JSON.parse(await readFile(path.join(ws, "catalog.index.json"), "utf8"));
      const trace = JSON.parse(await readFile(path.join(ws, "catalog.trace.json"), "utf8"));
      const nesChunk = JSON.parse(await readFile(path.join(ws, "catalogs", "nes.json"), "utf8"));

      assert.equal(hits.get("/shared"), 1, "shared sourceUrl must be HEAD-checked only once");
      for (const pathname of ["/shared", "/missing", "/gone", "/limited", "/error"]) {
        assert.equal(hits.get(pathname), 1, `expected one HEAD request for ${pathname}`);
      }
      const totalHits = [...hits.values()].reduce((sum, count) => sum + count, 0);
      assert.equal(totalHits, 5, "duplicate shared URL must not trigger extra HEAD requests");

      assert.deepEqual(manifest.platforms.map((p) => p.id), ["mame", "nes"]);
      assert.deepEqual(manifest.platforms.map((p) => p.count), [2, 2]);
      assert.equal(catalog.entries.length, 2);
      assert.deepEqual(catalog.entries.map((e) => e.id).sort(), ["error503", "limited429"]);
      assert.equal(nesChunk.entries.length, 2);
      assert.equal(catalog.entries.some((e) => e.id === "missing404" || e.id === "gone410"), false);
      assert.equal(nesChunk.entries.some((e) => e.id === "missing404" || e.id === "gone410"), false);

      assert.equal(trace.totals.emitted, 4);
      assert.equal(trace.totals.skipped, 2);
      assert.equal(trace.totals.errors, 0);
      assert.equal(trace.remoteChecks.length, 6);
      const checkFor = (id) => trace.remoteChecks.find((check) => check.id === id);
      assert.equal(checkFor("missing404").status, 404);
      assert.equal(checkFor("missing404").kept, false);
      assert.equal(checkFor("gone410").status, 410);
      assert.equal(checkFor("gone410").kept, false);
      assert.equal(checkFor("limited429").status, 429);
      assert.equal(checkFor("limited429").kept, true);
      assert.equal(checkFor("error503").status, 503);
      assert.equal(checkFor("error503").kept, true);
      const sharedChecks = trace.remoteChecks.filter((check) => check.url === `${baseUrl}/shared`);
      assert.equal(sharedChecks.length, 2);
      assert.ok(sharedChecks.every((check) => check.ok === true && check.status === 200));

      const remoteDrops = trace.skipped.filter((skip) => skip.reason === "remote_source_check_failed");
      assert.deepEqual(remoteDrops.map((skip) => [skip.id, skip.status]).sort(), [["gone410", 410], ["missing404", 404]]);
    } finally {
      await new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections?.();
      });
    }
  }

  // 7. defaultPlatform fallback without MAME entries; missing-license legal gate for
  // both allowlist and expanded platform-source entries.
  {
    const ws = path.join(multiRoot, "fallback");
    await mkdir(path.join(ws, "sources", "roms"), { recursive: true });
    await writeFile(path.join(ws, "platforms.json"), JSON.stringify(multiPlatforms, null, 2));
    await writeFile(path.join(ws, "sources.allowlist.json"), JSON.stringify([
      { ...legal, id: "nes-valid", title: "NES Valid", platform: "nes", core: "fceumm", romFileName: "nesvalid.nes" },
      { id: "no-license", title: "No License", platform: "nes", core: "fceumm", romFileName: "nolicense.nes", status: "verified" },
      { ...legal, id: "c64-valid", title: "C64 Valid", platform: "c64", core: "c64", romFileName: "c64valid.zip" },
    ], null, 2));
    await writeFile(path.join(ws, "sources", "roms", "unlicensed.txt"), "Unlicensed.sfc\n");
    await writeFile(path.join(ws, "sources", "platform-sources.json"), JSON.stringify({
      schemaVersion: 1,
      sources: [
        {
          platform: "snes",
          type: "huggingface",
          dir: "snes",
          listFile: "sources/roms/unlicensed.txt",
          extensions: [".sfc"],
          urlBase: "https://example.test/unlicensed/",
          sourceUrl: "https://example.test/unlicensed",
          tags: ["snes"],
        },
      ],
    }, null, 2));

    const result = runBuilderIn(ws, []);
    assert.equal(result.status, 0, `fallback/legal builder failed: ${result.stderr || result.stdout}`);

    const catalog = JSON.parse(await readFile(path.join(ws, "catalog.json"), "utf8"));
    const manifest = JSON.parse(await readFile(path.join(ws, "catalog.index.json"), "utf8"));
    const trace = JSON.parse(await readFile(path.join(ws, "catalog.trace.json"), "utf8"));
    const c64Chunk = JSON.parse(await readFile(path.join(ws, "catalogs", "c64.json"), "utf8"));

    assert.equal(manifest.defaultPlatform, "nes");
    assert.deepEqual(manifest.platforms.map((p) => p.id), ["nes", "c64"]);
    assert.deepEqual(manifest.platforms.map((p) => p.order), [20, 30]);
    assert.deepEqual(manifest.platforms.map((p) => p.file), ["catalog.json", "catalogs/c64.json"]);
    assert.deepEqual(manifest.platforms.map((p) => p.count), [1, 1]);
    assert.equal(catalog.entries.length, 1);
    assert.equal(catalog.entries[0].id, "nes-valid");
    assert.equal(catalog.entries[0].platform, "nes");
    assert.equal(c64Chunk.entries.length, 1);
    assert.equal(c64Chunk.entries[0].id, "c64-valid");
    assert.equal(trace.outputs.catalog, "catalog.json");
    assert.equal(trace.outputs.platformFiles.nes, "catalog.json");
    assert.equal(trace.outputs.platformFiles.c64, "catalogs/c64.json");

    assert.equal(trace.totals.input, 4);
    assert.equal(trace.totals.emitted, 2);
    assert.equal(trace.totals.skipped, 2);
    assert.equal(trace.totals.errors, 0);
    assert.equal(trace.errors.length, 0);
    const legalSkips = trace.skipped.filter((skip) => skip.reason === "not_verified_legal");
    assert.deepEqual(legalSkips.map((skip) => skip.id).sort(), ["no-license", "unlicensed"]);
    assert.ok(legalSkips.every((skip) => skip.status === "verified"));
  }
  // 8. archive-zip source: RFC3986 member URLs, size gate, validation, thumbnails.
  {
    const ws = path.join(multiRoot, "archive-zip");
    await mkdir(path.join(ws, "sources", "roms"), { recursive: true });
    await mkdir(path.join(ws, "sources", "thumbnails"), { recursive: true });
    await writeFile(path.join(ws, "platforms.json"), JSON.stringify({
      schemaVersion: 1,
      platforms: [
        {
          id: "scummvm",
          label: "ScummVM",
          shortLabel: "ScummVM",
          order: 10,
          aliases: ["scumm"],
          romExtensions: [".zip", ".scm"],
          defaultCore: "scummvm",
          allowedCores: ["scummvm"],
          localDirs: ["roms/scummvm"],
        },
      ],
    }, null, 2));
    await writeFile(path.join(ws, "sources.allowlist.json"), "[]");
    await writeFile(path.join(ws, "sources", "roms", "ia.tsv"), [
      "zipPath\ttitle\tsizeBytes",
      "Collection v2.0/Working/Alpha & Beta (CD DOS).zip\tAlpha & Beta (CD DOS)\t123456",
      "Collection v2.0/Working/Too Big (CD DOS).zip\tToo Big (CD DOS)\t2147483648",
      "Collection v2.0/Working/Bad Size.zip\tBad Size\t",
      "Collection v2.0/Other/Outside Folder.zip\tOutside Folder\t1234",
      "Collection v2.0/Working/Zeta (Floppy).zip\tZeta (Floppy)\t654321",
    ].join("\n") + "\n");
    await writeFile(path.join(ws, "sources", "thumbnails", "scummvm.tsv"), [
      "romFileName\tsnap\ttitle\tboxart",
      "Alpha & Beta (CD DOS).zip\tAlpha.png\tAlpha (Title).png\t",
    ].join("\n") + "\n");
    await writeFile(path.join(ws, "sources", "platform-sources.json"), JSON.stringify({
      schemaVersion: 1,
      sources: [
        {
          platform: "scummvm",
          type: "archive-zip",
          folder: "Working",
          listFile: "sources/roms/ia.tsv",
          urlBase: "https://archive.org/download/Fixture_Item/Fixture.zip/",
          sourceUrl: "https://archive.org/details/Fixture_Item",
          license: "Fixture archive license",
          tags: ["scummvm", "archive-org"],
          thumbnails: {
            repo: "libretro-thumbnails/Fixture_ScummVM",
            snapsDir: "Named_Snaps",
            titlesDir: "Named_Titles",
            boxartsDir: "Named_Boxarts",
            mapFile: "sources/thumbnails/scummvm.tsv",
          },
        },
      ],
    }, null, 2));

    const result = runBuilderIn(ws, []);
    assert.equal(result.status, 0, `archive-zip builder failed: ${result.stderr || result.stdout}`);
    const chunk = JSON.parse(await readFile(path.join(ws, "catalog.json"), "utf8"));
    const manifest = JSON.parse(await readFile(path.join(ws, "catalog.index.json"), "utf8"));
    const trace = JSON.parse(await readFile(path.join(ws, "catalog.trace.json"), "utf8"));

    assert.equal(manifest.defaultPlatform, "scummvm");
    assert.deepEqual(manifest.platforms.map((p) => p.id), ["scummvm"]);
    assert.deepEqual(manifest.platforms.map((p) => p.file), ["catalog.json"]);
    assert.deepEqual(manifest.platforms.map((p) => p.count), [2]);
    assert.deepEqual(chunk.entries.map((entry) => entry.title), ["Alpha & Beta (CD DOS)", "Zeta (Floppy)"]);
    const alpha = chunk.entries[0];
    assert.equal(alpha.id, "alpha-beta-cd-dos");
    assert.equal(alpha.platform, "scummvm");
    assert.equal(alpha.core, "scummvm");
    assert.equal(alpha.romFileName, "Alpha & Beta (CD DOS).zip");
    assert.equal(alpha.license, "Fixture archive license");
    assert.equal(alpha.playable, "remote");
    assert.deepEqual(alpha.tags, ["scummvm", "archive-org"]);
    assert.equal(
      alpha.romUrl,
      "https://archive.org/download/Fixture_Item/Fixture.zip/"
        + encodeRFC3986("Collection v2.0/Working/Alpha & Beta (CD DOS).zip"),
    );
    const thumbBase = "https://raw.githubusercontent.com/libretro-thumbnails/Fixture_ScummVM/master/";
    assert.equal(alpha.image, `${thumbBase}Named_Snaps/Alpha.png`);
    assert.equal(alpha.imageTitle, `${thumbBase}Named_Titles/Alpha%20%28Title%29.png`);
    const zeta = chunk.entries[1];
    assert.equal(zeta.id, "zeta-floppy");
    assert.equal(zeta.image, null);

    assert.equal(trace.totals.input, 5, "skipped and rejected archive-zip rows count toward input");
    assert.equal(trace.totals.emitted, 2);
    assert.equal(trace.totals.skipped, 3);
    assert.equal(trace.totals.errors, 1, "missing sizeBytes is a validation error");
    const oversized = trace.skipped.filter((skip) => skip.reason === "archive_zip_too_large");
    assert.equal(oversized.length, 1);
    assert.match(oversized[0].message, /2 GiB remote zip limit/);
    const outside = trace.skipped.filter((skip) => skip.reason === "archive_zip_outside_folder");
    assert.equal(outside.length, 1);
    assert.match(outside[0].message, /outside configured folder "Working"/);
  }
} finally {
  await rm(multiRoot, { recursive: true, force: true });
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
