#!/usr/bin/env node
/**
 * Harvest Commodore 64 TOSEC D64 game metadata from an Internet Archive
 * directory listing. Writes a TSV (zipPath, title, year, publisher) and never
 * downloads ROM contents.
 *
 * Usage:
 *   node scripts/harvest-tosec.mjs --html /tmp/tosec2012.html \
 *     --out sources/roms/tosec-c64.tsv
 */
import fs from "node:fs/promises";
import path from "node:path";
import { pickTosecGames, formatTosecTsv } from "./lib/rom-sources.mjs";

// NOTE: The ?limit=10 query parameter is required: without it the archive.org
// zip view returns only 323 rows instead of the full listing (verified).
const DEFAULT_URL = "https://archive.org/download/Commodore_C64_TOSEC_2012_04_23/Commodore_C64_TOSEC_2012_04_23.zip/?limit=10";
const ARCHIVE_ZIP_NAME = "Commodore_C64_TOSEC_2012_04_23.zip";
const DOWNLOAD_SUFFIX = `/download/Commodore_C64_TOSEC_2012_04_23/${ARCHIVE_ZIP_NAME}/`;
const ARCHIVE_DOWNLOAD_PATTERN = /^(?:https?:)?\/\/archive\.org\/download\/commodore_c64_tosec_2012_04_23\/commodore_c64_tosec_2012_04_23\.zip\//i;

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

function isDownloadHref(href) {
  if (ARCHIVE_DOWNLOAD_PATTERN.test(href)) return true;
  const lower = href.toLowerCase();
  const suffix = DOWNLOAD_SUFFIX.toLowerCase();
  return lower.startsWith(suffix) || lower.startsWith(suffix.slice(1));
}

function extractZipPaths(html) {
  const hrefPattern = /href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  const zipPaths = [];
  for (const match of html.matchAll(hrefPattern)) {
    const rawHref = match[1] !== undefined ? match[1] : match[2];
    if (!rawHref) continue;
    const href = rawHref.replace(/&amp;/gi, "&");
    if (!isDownloadHref(href)) continue;
    const withoutQuery = href.split(/[?#]/)[0];
    let decoded;
    try {
      decoded = decodeURIComponent(withoutQuery);
    } catch {
      continue;
    }
    const marker = ".zip/";
    const markerIndex = decoded.indexOf(marker);
    if (markerIndex === -1) continue;
    const zipPath = decoded.slice(markerIndex + marker.length);
    if (zipPath) zipPaths.push(zipPath);
  }
  return zipPaths;
}

async function main() {
  const args = parseArgs(process.argv);
  const htmlArg = args.get("html");
  const outArg = args.get("out");
  if (!outArg) {
    console.error("Usage: node scripts/harvest-tosec.mjs [--html <listing.html>] --out <path>");
    process.exit(1);
  }

  let html;
  if (htmlArg) {
    html = await fs.readFile(path.resolve(process.cwd(), htmlArg), "utf8");
  } else {
    const response = await fetch(DEFAULT_URL, {
      headers: { "user-agent": "wwmm-multi-platform-harvest-tosec" },
    });
    if (!response.ok) {
      throw new Error(`Internet Archive listing request failed (${response.status}) for ${DEFAULT_URL}`);
    }
    html = await response.text();
  }

  const rawPaths = Array.from(new Set(extractZipPaths(html)));
  const games = pickTosecGames(rawPaths);
  const tsv = formatTosecTsv(games);
  const outPath = path.resolve(process.cwd(), outArg);
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, tsv, "utf8");
  console.log(`wrote ${games.length} titles to ${outArg}`);
}

main().catch((error) => {
  console.error(error && error.message ? error.message : String(error));
  process.exit(1);
});
