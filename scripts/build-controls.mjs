#!/usr/bin/env node
/**
 * Build game-controls.json.
 *
 * Default (safe/legal): merges hand-authored overrides only. No network.
 * Optional: --fetch-adb fetches ArcadeItalia ADB metadata for IDs (local use only).
 *            Do NOT commit ADB bulk data without redistribution permission.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { readMameXml, resolveMachine } from "./mame-controls.mjs";

const require = createRequire(import.meta.url);
const core = require("../game-controls-core.cjs");

const ROOT = process.cwd();
const args = new Map();
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith("--")) {
    const [k, v] = a.slice(2).split("=");
    if (v !== undefined) args.set(k, v);
    else if (process.argv[i + 1] && !process.argv[i + 1].startsWith("--")) { args.set(k, process.argv[++i]); }
    else args.set(k, "true");
  }
}

const OUT = path.resolve(ROOT, args.get("out") || "data/game-controls.json");
const OVERRIDES_PATH = path.resolve(ROOT, args.get("overrides") || "data/game-controls-overrides.json");
const FETCH_ADB = args.has("fetch-adb");
const MAME_XML = args.get("mame-xml") || null;
const LIMIT = Number(args.get("limit") || 0) || 0;

async function readJson(file) {
  return JSON.parse(await fs.readFile(file, "utf8"));
}

async function fetchAdb(id) {
  const url = `https://adb.arcadeitalia.net/service_scraper.php?ajax=query_mame&game_name=${encodeURIComponent(id)}&lang=en`;
  const res = await fetch(url, { headers: { "accept": "application/json" } });
  if (!res.ok) throw new Error(`ADB HTTP ${res.status} for ${id}`);
  const data = await res.json();
  const r = Array.isArray(data.result) ? data.result[0] : data.result;
  if (!r) return null;
  return core.normalizeAdbResult(r, id);
}

async function main() {
  const overridesData = await readJson(OVERRIDES_PATH).catch(() => ({ entries: {} }));
  const overrides = (overridesData.entries && typeof overridesData.entries === "object") ? overridesData.entries : {};

  let ids = Object.keys(overrides);
  let catalogIds = null;
  let adbEntries = {};
  let mameEntries = {};
  let mameBuild = null;

  if (FETCH_ADB || MAME_XML) {
    try {
      const catalog = await readJson(path.resolve(ROOT, "catalog.json"));
      const catIds = (catalog.entries || []).map((e) => e.id).filter(Boolean);
      if (catIds.length) {
        catalogIds = catIds;
        ids = catIds;
      }
    } catch (_) {}
    if (!catalogIds || !catalogIds.length) {
      console.error("catalog.json is missing or empty. Refusing to regenerate controls from a metadata source, which would drop catalog coverage.");
      process.exit(1);
    }
  }

  if (MAME_XML) {
    console.log(`Reading MAME listxml (${MAME_XML === "-" ? "stdin" : MAME_XML})...`);
    const { build, machines } = await readMameXml(MAME_XML === "-" ? process.stdin : MAME_XML);
    mameBuild = build;
    const idsToRead = catalogIds || Object.keys(overrides);
    for (const id of idsToRead) {
      const machine = resolveMachine(machines, id);
      if (!machine) continue;
      const entry = core.normalizeMameResult(machine, id);
      if (entry.buttons !== null || entry.controlTypes.length) mameEntries[id] = entry;
    }
    console.log(`MAME ${build || "listxml"}: ${Object.keys(mameEntries).length}/${idsToRead.length} catalog ids covered`);
  }

  if (FETCH_ADB) {
    // Optional local-only enrichment. Caller is responsible for licensing.
    // Default to IDs from catalog.json if present; else overrides keys.
    if (LIMIT > 0) ids = ids.slice(0, LIMIT);
    console.log(`Fetching ADB controls for ${ids.length} ids (local use only)...`);
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      try {
        const entry = await fetchAdb(id);
        if (entry) adbEntries[id] = entry;
        if ((i + 1) % 50 === 0) console.log(`  ${i + 1}/${ids.length}`);
      } catch (e) {
        console.warn(`  warn ${id}: ${e.message || e}`);
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  // Merge precedence: existing local metadata (only when no new source) <
  // MAME base < ADB enrichment < hand-authored overrides.
  const existingData = await readJson(OUT).catch(() => null);
  const existingMeta = existingData || {};
  const existingEntries = (!MAME_XML && !FETCH_ADB && existingData && existingData.entries) ? existingData.entries : {};
  const usingExisting = existingEntries && Object.keys(existingEntries).length > 0;
  const merged = Object.assign({}, existingEntries, mameEntries, adbEntries);
  for (const [id, ov] of Object.entries(overrides)) {
    merged[id] = core.mergeControls(merged[id] || { id }, ov);
  }

  const sources = [];
  if (mameBuild) sources.push(`MAME ${mameBuild} -listxml`);
  if (FETCH_ADB) sources.push("ArcadeItalia ADB (local fetch)");
  if (!sources.length) {
    if (usingExisting) {
      mameBuild = mameBuild || existingMeta.mameBuild || null;
      sources.push(existingMeta.source || "existing local data");
    } else {
      sources.push("hand-authored overrides only");
    }
  } else {
    sources.push("hand-authored overrides");
  }

  let notice;
  if (FETCH_ADB) {
    notice = "Generated locally with Arcade Database enrichment. Do not commit ADB bulk data without redistribution permission.";
  } else if (usingExisting && existingMeta.notice) {
    notice = existingMeta.notice;
  } else if (mameBuild) {
    notice = "Control metadata generated from MAME -listxml factual data and hand-authored overrides. No ROMs are included.";
  } else {
    notice = "Contains hand-authored overrides only. No ROMs are included.";
  }

  const out = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    source: sources.join(" + "),
    adbFetched: FETCH_ADB || (!MAME_XML && !!existingMeta.adbFetched),
    mameBuild: mameBuild || (usingExisting ? existingMeta.mameBuild || null : null),
    notice,
    entries: merged,
  };

  await fs.mkdir(path.dirname(OUT), { recursive: true });
  await fs.writeFile(OUT, JSON.stringify(out, null, 2) + "\n", "utf8");
  console.log(`Wrote ${Object.keys(merged).length} entries to ${path.relative(ROOT, OUT)}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
