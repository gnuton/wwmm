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
  let adbEntries = {};

  if (FETCH_ADB) {
    // Optional local-only enrichment. Caller is responsible for licensing.
    // Default to IDs from catalog.json if present; else overrides keys.
    try {
      const catalog = await readJson(path.resolve(ROOT, "catalog.json"));
      const catIds = (catalog.entries || []).map((e) => e.id).filter(Boolean);
      if (catIds.length) ids = catIds;
    } catch (_) {}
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

  // Merge: ADB base < overrides (hand-authored wins)
  const merged = Object.assign({}, adbEntries);
  for (const [id, ov] of Object.entries(overrides)) {
    merged[id] = core.mergeControls(merged[id] || { id }, ov);
  }

  const out = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    source: FETCH_ADB ? "ArcadeItalia ADB (local fetch) + hand-authored overrides" : "hand-authored overrides only",
    adbFetched: FETCH_ADB,
    notice: FETCH_ADB
      ? "Generated locally. Do not commit without Arcade Database redistribution permission."
      : "Contains only hand-authored overrides.",
    entries: merged,
  };

  await fs.mkdir(path.dirname(OUT), { recursive: true });
  await fs.writeFile(OUT, JSON.stringify(out, null, 2) + "\n", "utf8");
  console.log(`Wrote ${Object.keys(merged).length} entries to ${path.relative(ROOT, OUT)}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
