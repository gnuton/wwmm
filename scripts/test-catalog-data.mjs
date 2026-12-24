#!/usr/bin/env node
/**
 * Data-integrity regression test for the committed multi-platform catalogs:
 * catalog.index.json (manifest), default catalog.json, and catalogs/*.json.
 *
 * Expected platforms, allowed URL hosts, and local-only exceptions are derived
 * from platforms.json, sources/platform-sources.json, and sources.allowlist.json
 * so adding a platform or source config does not require editing this test.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { foldInitial, parseTosecTsv, parseArchiveZipTsv } from "./lib/rom-sources.mjs";

const require = createRequire(import.meta.url);
const PlatformRegistry = require("../platform-registry.cjs");

const ROOT = path.resolve(fileURLToPath(new URL("../", import.meta.url)));

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relPath), "utf8"));
}

function encodeRFC3986(value) {
  return encodeURIComponent(String(value)).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
}

function addHttpsHost(map, platformId, rawUrl) {
  if (typeof rawUrl !== "string" || rawUrl.trim() === "") return;
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return;
  }
  if (parsed.protocol !== "https:") return;
  if (!map.has(platformId)) map.set(platformId, new Set());
  map.get(platformId).add(parsed.hostname);
}

function platformSourceHasEntries(source) {
  if (!source || typeof source !== "object" || Array.isArray(source)) return false;
  if (typeof source.listFile !== "string" || source.listFile.trim() === "") return false;
  let text;
  try {
    text = fs.readFileSync(path.resolve(ROOT, source.listFile), "utf8");
  } catch {
    return false;
  }
  const type = typeof source.type === "string" ? source.type.trim().toLowerCase() : "";
  if (type === "tosec") {
    return parseTosecTsv(text).some((row) => row && String(row.zipPath || "").trim() !== "");
  }
  if (type === "archive-zip") {
    return parseArchiveZipTsv(text).some((row) => row && String(row.zipPath || "").trim() !== "");
  }
  if (type === "huggingface") {
    return text.replace(/^\uFEFF/, "").split(/\r?\n/).some((line) => line.trim() !== "");
  }
  return false;
}

const LETTER_ORDER = ["#", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

// EmulatorJS stable CDN entries verified for the catalog: core names whose
// `-wasm.data` bundles exist (plus the existing MAME `arcade` system key).
const VERIFIED_EJS_CORES = new Set([
  "arcade",
  "fbneo",
  "fceumm",
  "nestopia",
  "snes9x",
  "genesis_plus_gx",
  "vice_x64sc",
  "vice_x64",
  "dosbox_pure",
  "gambatte",
  "mgba",
  "smsplus",
  "mednafen_pce",
  "mednafen_ngp",
  "mednafen_wswan",
  "stella2014",
  "a5200",
  "prosystem",
  "handy",
  "beetle_vb",
  "gearcoleco",
  // Not on EmulatorJS's CDN; the self-hosted ScummVM data tree serves it.
  "scummvm",
]);

const registry = PlatformRegistry.create(readJson("platforms.json"));
for (const platform of registry.list()) {
  assert.ok(
    VERIFIED_EJS_CORES.has(platform.defaultCore),
    `platform "${platform.id}" defaultCore "${platform.defaultCore}" must be a verified EmulatorJS core`,
  );
  for (const core of platform.allowedCores) {
    assert.ok(
      VERIFIED_EJS_CORES.has(core),
      `platform "${platform.id}" allowedCore "${core}" must be a verified EmulatorJS core`,
    );
  }
}
const manifest = readJson("catalog.index.json");
const platformSourcesRaw = readJson("sources/platform-sources.json");
const platformSourceList = Array.isArray(platformSourcesRaw && platformSourcesRaw.sources)
  ? platformSourcesRaw.sources
  : [];
const allowlistRaw = readJson("sources.allowlist.json");
assert.ok(Array.isArray(allowlistRaw), "sources.allowlist.json must be an array");

const platformSourcesByPlatform = new Map();
const allowedRomHostsByPlatform = new Map();
const allowedSourceHostsByPlatform = new Map();
const thumbConfigsByPlatform = new Map();
const expectedPlatformIds = new Set();

for (const source of platformSourceList) {
  if (!source || typeof source !== "object" || Array.isArray(source)) continue;
  const platform = registry.get(source.platform);
  if (!platform) continue;
  if (!platformSourcesByPlatform.has(platform.id)) platformSourcesByPlatform.set(platform.id, []);
  platformSourcesByPlatform.get(platform.id).push(source);
  addHttpsHost(allowedRomHostsByPlatform, platform.id, source.urlBase);
  addHttpsHost(allowedSourceHostsByPlatform, platform.id, source.sourceUrl);
  if (source.thumbnails && typeof source.thumbnails === "object" && typeof source.thumbnails.repo === "string" && source.thumbnails.repo.trim() !== "") {
    if (!thumbConfigsByPlatform.has(platform.id)) thumbConfigsByPlatform.set(platform.id, []);
    thumbConfigsByPlatform.get(platform.id).push(source.thumbnails);
  }
  if (platformSourceHasEntries(source)) expectedPlatformIds.add(platform.id);
}

const allowlistLocalKeys = new Set();
for (const raw of allowlistRaw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
  const rawPlatformRef = raw.platform ?? raw.system ?? "mame";
  const platform = registry.get(rawPlatformRef);
  if (!platform) continue;
  const id = String(raw.id || "").trim();
  if (id) expectedPlatformIds.add(platform.id);
  const rawRomUrl = typeof raw.romUrl === "string" ? raw.romUrl.trim() : "";
  const rawSourceUrl = typeof raw.sourceUrl === "string" ? raw.sourceUrl.trim() : "";
  addHttpsHost(allowedRomHostsByPlatform, platform.id, rawRomUrl);
  addHttpsHost(allowedSourceHostsByPlatform, platform.id, rawSourceUrl);
  const rawPlayable = String(raw.playable || (rawRomUrl ? "remote" : "local")).toLowerCase();
  if (id && (!rawRomUrl || rawPlayable === "local")) {
    allowlistLocalKeys.add(`${platform.id}:${id}`);
  }
}

assert.equal(manifest.schemaVersion, 3, "manifest schemaVersion must be 3");
assert.ok(typeof manifest.legalNotice === "string" && manifest.legalNotice.trim() !== "", "manifest legalNotice must be non-empty");
assert.equal(manifest.defaultPlatform, "mame", "manifest defaultPlatform must be mame");
assert.ok(Array.isArray(manifest.platforms) && manifest.platforms.length > 0, "manifest platforms must be a non-empty array");

const manifestIds = manifest.platforms.map((summary) => summary && summary.id);
for (const id of manifestIds) {
  assert.ok(registry.has(id), `manifest platform "${id}" must exist in platform registry`);
}
assert.equal(new Set(manifestIds).size, manifestIds.length, "manifest platform ids must be unique");
const manifestIdSet = new Set(manifestIds);
const expectedManifestOrder = registry.list()
  .map((platform) => platform.id)
  .filter((id) => manifestIdSet.has(id));
assert.deepEqual(manifestIds, expectedManifestOrder, "manifest platforms must be ordered by registry/platform order");
for (const id of manifestIds) {
  assert.ok(expectedPlatformIds.has(id), `manifest platform "${id}" must have configured sources or allowlist entries`);
}
for (const id of expectedPlatformIds) {
  assert.ok(manifestIdSet.has(id), `manifest must include configured platform "${id}"`);
}

const seenGameKeys = new Set();
const entriesByPlatform = new Map();
let totalEntries = 0;

for (const summary of manifest.platforms) {
  assert.ok(summary && typeof summary === "object", "platform summary must be an object");
  const platform = registry.get(summary.id);
  assert.ok(platform, `manifest platform "${summary.id}" must exist in platform registry`);
  assert.equal(summary.order, platform.order, `manifest platform "${summary.id}" order must match registry`);
  assert.ok(
    typeof summary.count === "number" && Number.isFinite(summary.count) && summary.count > 0 && Number.isInteger(summary.count),
    `manifest platform "${summary.id}" count must be a positive integer`,
  );
  assert.ok(typeof summary.file === "string" && summary.file.trim() !== "", `manifest platform "${summary.id}" file must be non-empty`);
  assert.equal(summary.file.startsWith("/"), false, `manifest platform "${summary.id}" file must be relative`);
  assert.equal(path.isAbsolute(summary.file), false, `manifest platform "${summary.id}" file must be relative`);
  assert.equal(summary.file.includes("\\"), false, `manifest platform "${summary.id}" file must use POSIX separators`);
  const fileSegments = summary.file.split("/");
  assert.equal(fileSegments.includes(".."), false, `manifest platform "${summary.id}" file must not contain ".."`);
  assert.equal(fileSegments.includes(""), false, `manifest platform "${summary.id}" file must not contain empty path segments`);

  const absFile = path.resolve(ROOT, summary.file);
  assert.ok(absFile.startsWith(ROOT + path.sep), `manifest platform "${summary.id}" file must stay inside the repo`);
  assert.ok(fs.existsSync(absFile) && fs.statSync(absFile).isFile(), `catalog file "${summary.file}" must exist`);

  const chunk = JSON.parse(fs.readFileSync(absFile, "utf8"));
  assert.equal(chunk.schemaVersion, 2, `catalog file "${summary.file}" schemaVersion must be 2`);
  assert.ok(Array.isArray(chunk.entries), `catalog file "${summary.file}" entries must be an array`);
  assert.equal(chunk.entries.length, summary.count, `catalog file "${summary.file}" entry count must match manifest`);

  const sourceConfigs = platformSourcesByPlatform.get(platform.id) || [];
  const tosecSources = sourceConfigs.filter((source) => String(source.type || "").trim().toLowerCase() === "tosec");
  const thumbConfigs = thumbConfigsByPlatform.get(platform.id) || [];
  const allowedImagePrefixes = thumbConfigs
    .filter((thumb) => typeof thumb.repo === "string" && thumb.repo.trim() !== "")
    .map((thumb) => {
      const base = `https://raw.githubusercontent.com/${thumb.repo.trim()}/master/`;
      const dirs = [thumb.snapsDir || "Named_Snaps", thumb.titlesDir || "Named_Titles", thumb.boxartsDir || "Named_Boxarts"];
      return { base, dirs };
    });
  const allowedRomHosts = allowedRomHostsByPlatform.get(platform.id) || new Set();
  const allowedSourceHosts = allowedSourceHostsByPlatform.get(platform.id) || new Set();
  const seenIds = new Set();
  const bucketCounts = new Map();
  let imageCoverage = 0;

  for (const entry of chunk.entries) {
    const label = `${summary.id}:${entry && entry.id ? entry.id : "(missing id)"}`;
    assert.ok(entry && typeof entry === "object" && !Array.isArray(entry), `entry ${label} must be an object`);
    assert.equal(entry.platform, summary.id, `entry ${label} platform must match manifest id`);

    assert.ok(typeof entry.id === "string" && entry.id.trim() !== "", `entry ${label} id must be non-empty`);
    assert.equal(seenIds.has(entry.id), false, `duplicate id "${entry.id}" on platform "${summary.id}"`);
    seenIds.add(entry.id);

    assert.equal(entry.gameKey, `${summary.id}:${entry.id}`, `entry ${label} gameKey must be "${summary.id}:${entry.id}"`);
    assert.equal(seenGameKeys.has(entry.gameKey), false, `duplicate gameKey "${entry.gameKey}" across platforms`);
    seenGameKeys.add(entry.gameKey);

    assert.ok(typeof entry.title === "string" && entry.title.trim() !== "", `entry ${label} title must be non-empty`);
    assert.equal(registry.resolveCore(summary.id, entry.core), entry.core, `entry ${label} core must resolve for platform`);
    assert.equal(entry.status, "verified", `entry ${label} status must be "verified"`);
    assert.ok(typeof entry.license === "string" && entry.license.trim() !== "", `entry ${label} license must be non-empty`);
    assert.ok(typeof entry.romFileName === "string" && entry.romFileName.trim() !== "", `entry ${label} romFileName must be non-empty`);
    assert.ok(
      PlatformRegistry.matchRomExtension(entry.romFileName, platform.romExtensions),
      `entry ${label} romFileName extension must be allowed for platform "${platform.id}"`,
    );

    if (entry.playable === "remote") {
      assert.match(entry.romUrl, /^https:\/\//, `entry ${label} romUrl must be https`);
      assert.equal(/[#\s]/.test(entry.romUrl), false, `entry ${label} romUrl must not contain raw "#" or whitespace`);
      const romUrl = new URL(entry.romUrl);
      assert.equal(romUrl.protocol, "https:", `entry ${label} romUrl protocol must be https`);
      assert.ok(allowedRomHosts.size > 0, `no configured romUrl host for platform "${platform.id}"`);
      assert.ok(
        allowedRomHosts.has(romUrl.hostname),
        `entry ${label} romUrl host "${romUrl.hostname}" must be one of ${Array.from(allowedRomHosts).join(", ")}`,
      );
      assert.equal(romUrl.pathname.includes("//"), false, `entry ${label} romUrl path must not contain "//"`);
      const afterScheme = entry.romUrl.slice("https://".length);
      const firstPathSlash = afterScheme.indexOf("/");
      const afterHost = firstPathSlash === -1 ? "" : afterScheme.slice(firstPathSlash);
      assert.equal(afterHost.includes("//"), false, `entry ${label} romUrl must not contain "//" after host`);
      assert.ok(
        entry.romUrl.endsWith(encodeRFC3986(entry.romFileName)),
        `entry ${label} romUrl must end with RFC3986-encoded romFileName`,
      );

      if (tosecSources.length > 0) {
        const matchingSource = tosecSources.find((source) => (
          typeof source.urlBase === "string"
          && source.urlBase.trim() !== ""
          && entry.romUrl.startsWith(source.urlBase)
        ));
        assert.ok(matchingSource, `entry ${label} TOSEC romUrl must start with a configured urlBase`);
        const encodedPath = entry.romUrl.slice(matchingSource.urlBase.length);
        assert.ok(encodedPath.includes("%2F"), `entry ${label} TOSEC romUrl must contain encoded nested path %2F`);
        assert.equal(encodedPath.includes("/"), false, `entry ${label} TOSEC romUrl path separators must be encoded`);
        const decodedPath = decodeURIComponent(encodedPath);
        assert.ok(decodedPath.includes("/"), `entry ${label} TOSEC decoded path must contain directories`);
        assert.equal(
          encodeRFC3986(decodedPath),
          encodedPath,
          `entry ${label} TOSEC romUrl path must re-encode consistently`,
        );
        assert.ok(
          decodedPath.endsWith(entry.romFileName),
          `entry ${label} TOSEC decoded path must end with romFileName`,
        );
      }

      assert.match(entry.sourceUrl, /^https:\/\//, `entry ${label} sourceUrl must be https`);
      const sourceHost = new URL(entry.sourceUrl).hostname;
      assert.ok(allowedSourceHosts.size > 0, `no configured sourceUrl host for platform "${platform.id}"`);
      assert.ok(
        allowedSourceHosts.has(sourceHost),
        `entry ${label} sourceUrl host "${sourceHost}" must be one of ${Array.from(allowedSourceHosts).join(", ")}`,
      );
    } else {
      assert.ok(allowlistLocalKeys.has(entry.gameKey), `entry ${label} local-only entry must be declared in sources.allowlist.json`);
      assert.equal(entry.playable, "local", `entry ${label} allowlist local entry must be playable "local"`);
      assert.equal(entry.romUrl, null, `entry ${label} local entry must not have a romUrl`);
      assert.ok(
        entry.sourceUrl === null || /^https:\/\//.test(entry.sourceUrl),
        `entry ${label} sourceUrl must be null or https`,
      );
    }

    if (entry.image || entry.imageTitle) imageCoverage += 1;
    for (const field of ["image", "imageTitle"]) {
      const value = entry[field];
      if (value === null || value === undefined) continue;
      assert.equal(typeof value, "string", `entry ${label} ${field} must be a string`);
      assert.match(value, /^https:\/\//, `entry ${label} ${field} must be https`);
      assert.equal(/[#\s]/.test(value), false, `entry ${label} ${field} must not contain raw "#" or whitespace`);
      if (allowedImagePrefixes.length > 0) {
        assert.ok(value.toLowerCase().endsWith(".png"), `entry ${label} ${field} must point to a .png image`);
        const prefix = allowedImagePrefixes.find((candidate) => value.startsWith(candidate.base));
        assert.ok(prefix, `entry ${label} ${field} must point into a configured libretro-thumbnails repo`);
        const rest = value.slice(prefix.base.length);
        const slash = rest.indexOf("/");
        assert.ok(slash > 0, `entry ${label} ${field} must include a thumbnail folder`);
        const folder = rest.slice(0, slash);
        const encodedName = rest.slice(slash + 1);
        assert.ok(prefix.dirs.includes(folder), `entry ${label} ${field} thumbnail folder "${folder}" must be configured`);
        const decodedName = decodeURIComponent(encodedName);
        assert.ok(decodedName.includes(".png"), `entry ${label} ${field} decoded filename must end in .png`);
        assert.equal(
          encodeRFC3986(decodedName),
          encodedName,
          `entry ${label} ${field} thumbnail filename must re-encode consistently`,
        );
      }
    }

    const bucket = foldInitial(entry.title);
    bucketCounts.set(bucket, (bucketCounts.get(bucket) || 0) + 1);
  }

  assert.ok(Array.isArray(summary.letters), `manifest platform "${summary.id}" letters must be an array`);
  const expectedLetters = LETTER_ORDER
    .filter((bucket) => (bucketCounts.get(bucket) || 0) > 0)
    .map((bucket) => ({ bucket, count: bucketCounts.get(bucket) }));
  assert.deepEqual(summary.letters, expectedLetters, `manifest platform "${summary.id}" letters must match recomputed buckets`);
  const letterSum = summary.letters.reduce((sum, item) => sum + item.count, 0);
  assert.equal(letterSum, summary.count, `manifest platform "${summary.id}" letter counts must sum to count`);

  if (thumbConfigs.length > 0) {
    // Large mixed-vintage lists (e.g. DOS/DOS2) have lower exact-name match rates
    // against libretro-thumbnails, but every thumbnail-configured platform should
    // still resolve artwork for a meaningful share of its entries.
    assert.ok(
      imageCoverage > 0 && imageCoverage / summary.count >= 0.3,
      `platform "${summary.id}" must have thumbnail artwork for a meaningful share of entries (${imageCoverage}/${summary.count})`,
    );
  }

  entriesByPlatform.set(platform.id, chunk.entries);
  totalEntries += summary.count;
}

assert.equal(seenGameKeys.size, totalEntries, "global gameKeys must be unique across all entries");

const defaultSummary = manifest.platforms.find((summary) => summary.id === manifest.defaultPlatform);
assert.ok(defaultSummary, "manifest must include the default platform");
assert.equal(defaultSummary.file, "catalog.json", "default platform must be stored in catalog.json");
assert.ok(entriesByPlatform.has(manifest.defaultPlatform), "default platform entries must have been loaded");
assert.equal(
  entriesByPlatform.get(manifest.defaultPlatform).length,
  defaultSummary.count,
  `catalog.json entry count must match manifest count for "${manifest.defaultPlatform}"`,
);

console.log(`catalog data tests passed (${manifest.platforms.length} platforms, ${totalEntries} entries)`);
