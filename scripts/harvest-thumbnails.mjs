#!/usr/bin/env node
/**
 * Match committed ROM source lists against libretro-thumbnails name lists and
 * write per-platform thumbnail maps (sources/thumbnails/<platform>.tsv).
 *
 * The maps are committed so catalog builds stay offline/deterministic. Thumbnail
 * image files themselves are never downloaded or bundled; catalog entries point
 * at raw.githubusercontent.com URLs for libretro-thumbnails assets.
 *
 * Usage:
 *   node scripts/harvest-thumbnails.mjs
 *   node scripts/harvest-thumbnails.mjs --platform nes
 */
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { parseTosecTsv, parseArchiveZipTsv } from "./lib/rom-sources.mjs";
import {
  createThumbIndex,
  findBestMatch,
  formatThumbnailTsv,
  prepareEntryMeta,
} from "./lib/thumbnails.mjs";

const ROOT = process.cwd();
const SOURCES_CONFIG = path.resolve(ROOT, "sources/platform-sources.json");

function parseArgs(argv) {
  const args = new Map();
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const eq = a.indexOf("=");
    if (eq !== -1) {
      args.set(a.slice(2, eq), a.slice(eq + 1));
      continue;
    }
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      args.set(key, next);
      i += 1;
    } else {
      args.set(key, "true");
    }
  }
  return args;
}

function titleFromListFilename(filename) {
  return String(filename || "").replace(/\.[^.]+$/, "");
}

async function readSourceEntries(source) {
  const listPath = path.resolve(ROOT, source.listFile);
  const text = await fsp.readFile(listPath, "utf8");
  if (source.type === "huggingface") {
    return text
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((filename) => ({
        romFileName: filename,
        title: titleFromListFilename(filename),
        year: "",
        publisher: "",
      }));
  }
  if (source.type === "tosec") {
    return parseTosecTsv(text).map((row) => ({
      romFileName: row.zipPath.split("/").pop(),
      title: row.title,
      year: row.year,
      publisher: row.publisher,
    }));
  }
  if (source.type === "archive-zip") {
    return parseArchiveZipTsv(text).map((row) => ({
      romFileName: row.zipPath.split("/").pop(),
      title: row.title || titleFromListFilename(row.zipPath.split("/").pop()),
      year: "",
      publisher: "",
    }));
  }
  throw new Error(`Unsupported source type for thumbnails: ${source.type}`);
}

async function fetchTreeViaApi(repo) {
  const headers = {
    "User-Agent": "wwwmame-thumbnail-harvester/1.0",
    Accept: "application/vnd.github+json",
  };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`https://api.github.com/repos/${repo}/git/trees/master?recursive=1`, { headers });
  if (!res.ok) throw new Error(`GitHub tree HTTP ${res.status}`);
  const data = await res.json();
  if (!data || data.truncated || !Array.isArray(data.tree)) {
    throw new Error("GitHub tree truncated or malformed");
  }
  return data.tree.map((item) => item.path).filter((p) => typeof p === "string");
}

function listFolderFilesFromTree(paths, folders) {
  const out = {};
  for (const folder of folders) {
    const prefix = `${folder}/`;
    out[folder] = paths
      .filter((p) => p.startsWith(prefix) && p.toLowerCase().endsWith(".png"))
      .map((p) => p.slice(prefix.length))
      .sort();
  }
  return out;
}

function sparseCloneList(repo, folders) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wwmm-thumb-"));
  try {
    execFileSync(
      "git",
      ["clone", "--filter=blob:none", "--no-checkout", "--depth", "1", `https://github.com/${repo}.git`, tmp],
      { stdio: "pipe" }
    );
    const out = {};
    for (const folder of folders) {
      const text = execFileSync("git", ["-C", tmp, "ls-tree", "-r", "--name-only", "HEAD", folder], {
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
      });
      const prefix = `${folder}/`;
      out[folder] = text
        .split(/\r?\n/)
        .filter((p) => p.startsWith(prefix) && p.toLowerCase().endsWith(".png"))
        .map((p) => p.slice(prefix.length))
        .sort();
    }
    return out;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function fetchFolderFiles(repo, folders) {
  try {
    const paths = await fetchTreeViaApi(repo);
    return listFolderFilesFromTree(paths, folders);
  } catch (error) {
    console.error(`  GitHub API listing failed for ${repo} (${error.message}); using sparse git clone...`);
    return sparseCloneList(repo, folders);
  }
}

async function processPlatform(source) {
  const thumbs = source.thumbnails;
  if (!thumbs || !thumbs.repo) {
    console.log(`skip ${source.platform}: no thumbnails config`);
    return;
  }
  const folders = [thumbs.snapsDir, thumbs.titlesDir, thumbs.boxartsDir].filter(Boolean);
  console.log(`\n${source.platform}: fetching ${thumbs.repo} (${folders.join(", ")})`);
  const entries = await readSourceEntries(source);
  const folderFiles = await fetchFolderFiles(thumbs.repo, folders);
  const indexes = {};
  for (const folder of folders) {
    indexes[folder] = createThumbIndex(folderFiles[folder]);
    console.log(`  ${folder}: ${folderFiles[folder].length} images, ${indexes[folder].map.size} title keys`);
  }

  const rows = [];
  const counts = { snaps: 0, titles: 0, boxarts: 0, any: 0 };
  for (const entry of entries) {
    const meta = prepareEntryMeta(entry);
    const snapMatch = thumbs.snapsDir ? findBestMatch(meta, indexes[thumbs.snapsDir]) : null;
    const titleMatch = thumbs.titlesDir ? findBestMatch(meta, indexes[thumbs.titlesDir]) : null;
    const boxartMatch = thumbs.boxartsDir ? findBestMatch(meta, indexes[thumbs.boxartsDir]) : null;
    const snap = snapMatch ? snapMatch.name : "";
    const title = titleMatch ? titleMatch.name : "";
    const boxart = boxartMatch ? boxartMatch.name : "";
    if (snap) counts.snaps += 1;
    if (title) counts.titles += 1;
    if (boxart) counts.boxarts += 1;
    if (snap || title || boxart) counts.any += 1;
    rows.push({ romFileName: entry.romFileName, snap, title, boxart });
  }

  const outPath = path.resolve(ROOT, thumbs.mapFile);
  await fsp.mkdir(path.dirname(outPath), { recursive: true });
  await fsp.writeFile(outPath, formatThumbnailTsv(rows), "utf8");
  const total = entries.length;
  const pct = (n) => `${n}/${total} (${total ? ((n / total) * 100).toFixed(1) : "0.0"}%)`;
  console.log(`  matched snaps: ${pct(counts.snaps)}`);
  console.log(`  matched titles: ${pct(counts.titles)}`);
  console.log(`  matched boxarts: ${pct(counts.boxarts)}`);
  console.log(`  matched any: ${pct(counts.any)}`);
  console.log(`  wrote ${path.relative(ROOT, outPath)} (${rows.length} rows)`);
}

async function main() {
  const args = parseArgs(process.argv);
  const onlyPlatform = args.get("platform") || "";
  const config = JSON.parse(await fsp.readFile(SOURCES_CONFIG, "utf8"));
  const sources = Array.isArray(config.sources) ? config.sources : [];
  for (const source of sources) {
    if (onlyPlatform && source.platform !== onlyPlatform) continue;
    await processPlatform(source);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
