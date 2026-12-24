#!/usr/bin/env node
/**
 * Harvest game-zip metadata from an Internet Archive zip-view listing.
 * Writes a metadata-only TSV (zipPath, title, sizeBytes) and never downloads
 * game contents.
 *
 * Usage:
 *   node scripts/harvest-ia-zip.mjs \
 *     --out sources/roms/ia-scummvm.tsv
 *   node scripts/harvest-ia-zip.mjs --html /tmp/listing.html \
 *     --folder Working --out sources/roms/ia-scummvm.tsv
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  extractArchiveZipViewRows,
  formatArchiveZipTsv,
  pickArchiveZipGames,
  MAX_ARCHIVE_ZIP_BYTES,
} from "./lib/rom-sources.mjs";

// NOTE: The ?limit=10 query parameter is required: without it archive.org's
// zip view returns a truncated table instead of the full listing (same finding
// as the TOSEC C64 harvest).
const DEFAULT_URL = "https://archive.org/download/The_Complete_ScummVM_Collection_v2/The_Complete_ScummVM%20Collection%20v2.0.zip/?limit=10";
// The ScummVM collection has game zips under Working/; other folders hold
// alternate languages, fanmade AGI games, docs, and SVN metadata.
const DEFAULT_FOLDER = "Working";

function parseArgs(argv) {
  const args = new Map();
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const eq = arg.indexOf("=");
    if (eq !== -1) {
      args.set(arg.slice(2, eq), arg.slice(eq + 1));
      continue;
    }
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      args.set(key, next);
      i++;
    } else {
      args.set(key, "true");
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv);
  const htmlArg = args.get("html");
  const urlArg = args.get("url") || DEFAULT_URL;
  const folderArg = args.has("folder") ? args.get("folder") : DEFAULT_FOLDER;
  const outArg = args.get("out");
  if (!outArg) {
    console.error("Usage: node scripts/harvest-ia-zip.mjs [--html <listing.html> | --url <url>] [--folder <name>] --out <path>");
    process.exit(1);
  }

  let html;
  if (htmlArg) {
    html = await fs.readFile(path.resolve(process.cwd(), htmlArg), "utf8");
  } else {
    const response = await fetch(urlArg, {
      headers: { "user-agent": "wwmm-archive-zip-harvest" },
    });
    if (!response.ok) {
      throw new Error(`Internet Archive listing request failed (${response.status}) for ${urlArg}`);
    }
    html = await response.text();
  }

  const rows = extractArchiveZipViewRows(html);
  const games = pickArchiveZipGames(rows, { folder: folderArg || "" });
  if (games.length === 0) {
    throw new Error(`No zip entries found in the archive listing (rows parsed: ${rows.length})`);
  }
  const oversized = games.filter((game) => game.sizeBytes >= MAX_ARCHIVE_ZIP_BYTES);
  const tsv = formatArchiveZipTsv(games);
  const outPath = path.resolve(process.cwd(), outArg);
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, tsv, "utf8");
  console.log(`wrote ${games.length} titles to ${outArg} (${oversized.length} at/over 2 GiB)`);
}

main().catch((error) => {
  console.error(error && error.message ? error.message : String(error));
  process.exit(1);
});
