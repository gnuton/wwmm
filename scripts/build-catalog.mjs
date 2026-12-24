#!/usr/bin/env node
/**
 * Build/trace catalog for the web launcher.
 *
 * - Reads sources.allowlist.json (small, committed, auditable).
 * - Expands sources/platform-sources.json into per-platform raw entries.
 * - Optionally traces remote sources (HF dataset tree / IA metadata) for discovery.
 * - Emits catalog.json (default platform), catalog.index.json (manifest),
 *   per-platform catalog chunks, and catalog.trace.json as BUILD OUTPUT (gitignored).
 * - Never downloads or commits ROMs. Never emits unverified/unlicensed entries.
 *
 * Usage:
 *   node scripts/build-catalog.mjs
 *   node scripts/build-catalog.mjs --out dist/catalog.json --trace dist/catalog.trace.json
 *   node scripts/build-catalog.mjs --check-remote   # HEAD-check source pages (best effort; only 404/410 drop entries)
 *   node scripts/build-catalog.mjs --platform-sources sources/platform-sources.json
 *   node scripts/build-catalog.mjs --catalog-index catalog.index.json --catalogs-dir catalogs
 */
import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import {
  foldInitial,
  slugify,
  parseTosecTsv,
  parseArchiveZipTsv,
  archivePathMatchesFolder,
  MAX_ARCHIVE_ZIP_BYTES,
} from "./lib/rom-sources.mjs";
import { parseThumbnailTsv } from "./lib/thumbnails.mjs";

const require = createRequire(import.meta.url);
const PlatformRegistry = require("../platform-registry.cjs");

const ROOT = process.cwd();
const args = new Map();
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (!a.startsWith("--")) continue;
  const eq = a.indexOf("=");
  if (eq !== -1) {
    args.set(a.slice(2, eq), a.slice(eq + 1));
    continue;
  }
  const key = a.slice(2);
  const next = process.argv[i + 1];
  if (next !== undefined && !next.startsWith("--")) {
    args.set(key, next);
    i++;
  } else {
    args.set(key, "true");
  }
}
const OUT = path.resolve(ROOT, args.get("out") || "catalog.json");
const TRACE_OUT = path.resolve(ROOT, args.get("trace") || "catalog.trace.json");
const CATALOG_INDEX_PATH = path.resolve(ROOT, args.get("catalog-index") || "catalog.index.json");
const CATALOGS_DIR = path.resolve(ROOT, args.get("catalogs-dir") || "catalogs");
const CHECK_REMOTE = args.get("check-remote") === "true" || args.has("check-remote");
const ALLOWLIST_PATH = path.resolve(ROOT, args.get("allowlist") || "sources.allowlist.json");
const PLATFORM_SOURCES_PATH = path.resolve(ROOT, args.get("platform-sources") || "sources/platform-sources.json");
const PLATFORMS_PATH = path.resolve(ROOT, args.get("platforms") || "platforms.json");

const SCHEMA_VERSION = 2;
const MANIFEST_SCHEMA_VERSION = 3;
const LEGAL_NOTICE = "This catalog contains metadata for legally allowed entries only. No ROMs are bundled. Respect each entry's license and source terms.";
const LETTER_BUCKET_ORDER = ["#", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

function nowIso() { return new Date().toISOString(); }

function toPosixRelative(absPath) {
  return path.relative(ROOT, absPath).split(path.sep).join("/");
}

function isNonEmptyString(v) { return typeof v === "string" && v.trim().length > 0; }
function isHttpUrl(v) {
  if (!isNonEmptyString(v)) return false;
  try { const u = new URL(v); return u.protocol === "http:" || u.protocol === "https:"; } catch { return false; }
}

function encodeRFC3986(value) {
  return encodeURIComponent(String(value)).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
}

function titleFromFilename(filename) {
  const raw = String(filename === null || filename === undefined ? "" : filename);
  const base = raw.slice(Math.max(raw.lastIndexOf("/"), raw.lastIndexOf("\\")) + 1);
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(0, dot) : base;
}

function toYear(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function buildLetterBuckets(entries) {
  const counts = new Map();
  for (const entry of entries) {
    const bucket = foldInitial(entry.title);
    counts.set(bucket, (counts.get(bucket) || 0) + 1);
  }
  return LETTER_BUCKET_ORDER
    .filter((bucket) => (counts.get(bucket) || 0) > 0)
    .map((bucket) => ({ bucket, count: counts.get(bucket) }));
}

function normalizeEntry(raw, idx, registry) {
  const errors = [];
  const id = String(raw.id || "").trim();
  const title = String(raw.title || "").trim();
  if (!id) errors.push(`entry[${idx}]: missing id`);
  if (!title) errors.push(`entry[${idx}]: missing title`);
  if (raw.sourceUrl && !isHttpUrl(raw.sourceUrl)) errors.push(`${id || idx}: invalid sourceUrl`);
  if (raw.romUrl && !isHttpUrl(raw.romUrl)) errors.push(`${id || idx}: invalid romUrl`);

  const platformRef = raw.platform ?? raw.system ?? "mame";
  const platform = registry.get(platformRef);
  if (!platform) {
    errors.push(`${id || idx}: unknown platform "${String(platformRef)}"`);
  }

  let core = null;
  if (platform) {
    try {
      core = registry.resolveCore(platform.id, raw.core);
    } catch (e) {
      errors.push(`${id || idx}: ${e.message || String(e)}`);
    }
  }

  const romFileName = raw.romFileName ? String(raw.romFileName) : null;
  if (platform && romFileName) {
    const ext = PlatformRegistry.matchRomExtension(romFileName, platform.romExtensions);
    if (!ext) {
      const actualExt = path.extname(romFileName).toLowerCase();
      errors.push(`${id || idx}: romFileName extension "${actualExt || "(none)"}" is not allowed for platform "${platform.id}"`);
    }
  }

  const status = String(raw.status || "unverified").toLowerCase();
  const playable = String(raw.playable || (raw.romUrl ? "remote" : "local")).toLowerCase();
  const legal = status === "verified" && isNonEmptyString(raw.license);

  const platformId = platform ? platform.id : null;
  const gameKey = platformId && id ? `${platformId}:${id}` : null;
  const entry = {
    id,
    gameKey,
    platform: platformId,
    title,
    system: platformId,
    core,
    year: toYear(raw.year),
    manufacturer: raw.manufacturer ? String(raw.manufacturer) : null,
    description: raw.description ? String(raw.description) : "",
    license: String(raw.license || ""),
    sourceUrl: raw.sourceUrl ? String(raw.sourceUrl) : null,
    romUrl: raw.romUrl ? String(raw.romUrl) : null, // only when explicitly allowed/legal+CORS
    romFileName,
    playable, // "remote" | "local" | "manual"
    status,
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
    image: raw.image ? String(raw.image) : null,
    imageTitle: raw.imageTitle ? String(raw.imageTitle) : null,
    genre: raw.genre ? String(raw.genre) : null,
    players: raw.players ? String(raw.players) : null,
  };
  if (raw.developer) entry.developer = String(raw.developer);
  if (raw.buttons !== null && raw.buttons !== undefined && raw.buttons !== "") {
    entry.buttons = Number.isFinite(Number(raw.buttons)) ? Number(raw.buttons) : String(raw.buttons);
  }
  const control = raw.control ? String(raw.control) : (raw.controls ? String(raw.controls) : "");
  if (control) entry.control = control;

  return { entry, errors, legal };
}

async function expandPlatformSources(sources, registry, allowlistRaw, trace) {
  const candidates = [];
  const candidatesByPlatform = new Map();
  const usedIdsByPlatform = new Map();
  let rejected = 0;

  // Seed id sets with allowlist ids so expanded entries never collide with curated ids.
  for (const raw of allowlistRaw) {
    if (!raw || typeof raw !== "object") continue;
    const platform = registry.get(raw.platform ?? raw.system ?? "mame");
    if (!platform) continue;
    const id = String(raw.id || "").trim();
    if (!id) continue;
    if (!usedIdsByPlatform.has(platform.id)) usedIdsByPlatform.set(platform.id, new Set());
    usedIdsByPlatform.get(platform.id).add(id);
  }

  function allocateId(used, baseSlug) {
    let candidate = baseSlug;
    if (used.has(candidate)) {
      let n = 2;
      while (used.has(`${baseSlug}-${n}`)) n++;
      candidate = `${baseSlug}-${n}`;
    }
    used.add(candidate);
    return candidate;
  }

  function compareText(a, b) {
    if (a === b) return 0;
    return a < b ? -1 : 1;
  }

  function compareCandidates(a, b) {
    return compareText(a.baseSlug, b.baseSlug)
      || compareText(a.contentKey, b.contentKey)
      || compareText(a.urlBase, b.urlBase)
      || compareText(a.sourceUrl, b.sourceUrl)
      || compareText(a.license, b.license)
      || compareText(a.tagsKey, b.tagsKey)
      || compareText(a.title, b.title)
      || compareText(a.raw.romUrl || "", b.raw.romUrl || "");
  }

  function failSource(si, reason, message) {
    trace.errors.push(message);
    trace.totals.errors++;
    trace.totals.skipped++;
    trace.skipped.push({ id: `platform-source:${si}`, reason, errors: [message] });
  }

  function rejectEntry(id, message, extra = {}) {
    trace.errors.push(message);
    trace.totals.errors++;
    trace.totals.skipped++;
    trace.skipped.push({ id, reason: "validation_error", errors: [message], ...extra });
    rejected++;
  }

  function skipRow(id, reason, message, extra = {}) {
    trace.totals.skipped++;
    trace.skipped.push({ id, reason, message, ...extra });
    rejected++;
  }

  function addCandidate(platformId, candidate) {
    candidates.push(candidate);
    if (!candidatesByPlatform.has(platformId)) candidatesByPlatform.set(platformId, []);
    candidatesByPlatform.get(platformId).push(candidate);
  }

  const list = Array.isArray(sources) ? sources : [];
  for (let si = 0; si < list.length; si++) {
    const source = list[si];
    if (!source || typeof source !== "object" || Array.isArray(source)) {
      failSource(si, "invalid_source", `platformSource[${si}]: source must be an object`);
      continue;
    }
    const platform = registry.get(source.platform);
    if (!platform) {
      failSource(si, "unknown_platform", `platformSource[${si}]: unknown platform "${String(source.platform)}"`);
      continue;
    }
    const type = isNonEmptyString(source.type) ? source.type.trim().toLowerCase() : "";
    if (type !== "huggingface" && type !== "tosec" && type !== "archive-zip") {
      failSource(si, "invalid_source", `platformSource[${si}]: unsupported source type "${String(source.type)}"`);
      continue;
    }
    if (!isNonEmptyString(source.listFile)) {
      failSource(si, "invalid_source", `platformSource[${si}]: missing listFile`);
      continue;
    }

    const listPath = path.resolve(ROOT, source.listFile);
    let listText;
    try {
      listText = await fs.readFile(listPath, "utf8");
    } catch (e) {
      failSource(si, "list_file_unreadable", `platformSource[${si}]: failed to read listFile "${toPosixRelative(listPath)}": ${e.message || String(e)}`);
      continue;
    }

    const urlBase = typeof source.urlBase === "string" ? source.urlBase : "";
    const tags = Array.isArray(source.tags) ? source.tags.slice() : [];
    const common = {
      platform: platform.id,
      license: source.license,
      sourceUrl: source.sourceUrl,
      tags: tags.slice(),
      playable: "remote",
      status: "verified",
    };
    const sourceMeta = {
      urlBase,
      sourceUrl: typeof source.sourceUrl === "string" ? source.sourceUrl : "",
      license: typeof source.license === "string" ? source.license : "",
      tagsKey: tags.map(String).join("\u0000"),
    };

    let thumbnails = null;
    const thumbCfg = source.thumbnails;
    if (thumbCfg && typeof thumbCfg === "object" && !Array.isArray(thumbCfg)) {
      const repo = isNonEmptyString(thumbCfg.repo) ? thumbCfg.repo.trim() : "";
      const mapFile = isNonEmptyString(thumbCfg.mapFile) ? thumbCfg.mapFile.trim() : "";
      if (repo && mapFile && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
        const mapPath = path.resolve(ROOT, mapFile);
        try {
          const mapText = await fs.readFile(mapPath, "utf8");
          const parsed = parseThumbnailTsv(mapText);
          thumbnails = {
            repo,
            snapsDir: isNonEmptyString(thumbCfg.snapsDir) ? thumbCfg.snapsDir.trim() : "Named_Snaps",
            titlesDir: isNonEmptyString(thumbCfg.titlesDir) ? thumbCfg.titlesDir.trim() : "Named_Titles",
            boxartsDir: isNonEmptyString(thumbCfg.boxartsDir) ? thumbCfg.boxartsDir.trim() : "Named_Boxarts",
            baseUrl: `https://raw.githubusercontent.com/${repo}/master/`,
            rows: parsed.map,
          };
        } catch (e) {
          trace.errors.push(`platformSource[${si}]: failed to read thumbnail map "${toPosixRelative(mapPath)}": ${e.message || String(e)}`);
          trace.totals.errors++;
        }
      }
    }

    function applyThumbnails(raw) {
      if (!thumbnails) return raw;
      const row = thumbnails.rows.get(raw.romFileName);
      if (!row) return raw;
      const thumbUrl = (dir, file) => (file ? thumbnails.baseUrl + dir + "/" + encodeRFC3986(file) : null);
      const snap = thumbUrl(thumbnails.snapsDir, row.snap);
      const title = thumbUrl(thumbnails.titlesDir, row.title);
      const boxart = thumbUrl(thumbnails.boxartsDir, row.boxart);
      const image = snap || title || boxart;
      const imageTitle = title || boxart || snap;
      if (image) raw.image = image;
      if (imageTitle) raw.imageTitle = imageTitle;
      return raw;
    }

    if (type === "huggingface") {
      const seenLines = new Set();
      const lines = listText.replace(/^\uFEFF/, "").split(/\r?\n/);
      for (let li = 0; li < lines.length; li++) {
        const filename = lines[li].trim();
        if (!filename || seenLines.has(filename)) continue;
        seenLines.add(filename);
        const baseName = filename.slice(Math.max(filename.lastIndexOf("/"), filename.lastIndexOf("\\")) + 1);
        if (!baseName.trim()) {
          rejectEntry(
            `platform-source:${si}:line:${li + 1}`,
            `platformSource[${si}]: invalid empty filename "${filename}"`,
            { platform: platform.id },
          );
          continue;
        }
        const stem = titleFromFilename(filename);
        const title = stem || filename;
        const baseSlug = slugify(title, slugify(filename, "item"));
        const raw = applyThumbnails({
          ...common,
          tags: tags.slice(),
          id: "",
          title,
          romFileName: filename,
          romUrl: urlBase + encodeRFC3986(filename),
          year: null,
          manufacturer: null,
          genre: null,
        });
        addCandidate(platform.id, {
          baseSlug,
          contentKey: filename,
          ...sourceMeta,
          title,
          raw,
        });
      }
    } else if (type === "archive-zip") {
      const rows = parseArchiveZipTsv(listText);
      for (let ri = 0; ri < rows.length; ri++) {
        const row = rows[ri];
        if (!row) continue;
        const zipPath = String(row.zipPath || "");
        const slash = Math.max(zipPath.lastIndexOf("/"), zipPath.lastIndexOf("\\"));
        const romFileName = zipPath.slice(slash + 1);
        if (!zipPath.trim() || !romFileName.trim()) {
          rejectEntry(
            `platform-source:${si}:row:${ri + 1}`,
            `platformSource[${si}]: archive-zip row[${ri + 1}] has missing zipPath or empty file name`,
            { platform: platform.id },
          );
          continue;
        }
        if (!Number.isFinite(row.sizeBytes) || row.sizeBytes <= 0) {
          rejectEntry(
            `platform-source:${si}:row:${ri + 1}`,
            `platformSource[${si}]: archive-zip row[${ri + 1}] for "${romFileName}" is missing a valid sizeBytes`,
            { platform: platform.id },
          );
          continue;
        }
        if (!archivePathMatchesFolder(zipPath, source.folder)) {
          skipRow(
            `platform-source:${si}:row:${ri + 1}`,
            "archive_zip_outside_folder",
            `platformSource[${si}]: archive-zip "${zipPath}" is outside configured folder "${source.folder}"`,
            { platform: platform.id, zipPath },
          );
          continue;
        }
        if (row.sizeBytes >= MAX_ARCHIVE_ZIP_BYTES) {
          skipRow(
            `platform-source:${si}:row:${ri + 1}`,
            "archive_zip_too_large",
            `platformSource[${si}]: archive-zip "${romFileName}" is ${row.sizeBytes} bytes, over the 2 GiB remote zip limit`,
            { platform: platform.id, zipPath },
          );
          continue;
        }
        const title = String(row.title || "").trim() || titleFromFilename(romFileName);
        const baseSlug = slugify(title, slugify(romFileName, "item"));
        const raw = applyThumbnails({
          ...common,
          tags: tags.slice(),
          id: "",
          title,
          romFileName,
          romUrl: urlBase + encodeRFC3986(zipPath),
          year: null,
          manufacturer: null,
          genre: null,
          players: null,
        });
        addCandidate(platform.id, {
          baseSlug,
          contentKey: zipPath,
          ...sourceMeta,
          title,
          raw,
        });
      }
    } else {
      const rows = parseTosecTsv(listText);
      for (let ri = 0; ri < rows.length; ri++) {
        const row = rows[ri];
        if (!row) continue;
        const zipPath = String(row.zipPath || "");
        const slash = Math.max(zipPath.lastIndexOf("/"), zipPath.lastIndexOf("\\"));
        const romFileName = zipPath.slice(slash + 1);
        if (!zipPath.trim() || !romFileName.trim()) {
          rejectEntry(
            `platform-source:${si}:row:${ri + 1}`,
            `platformSource[${si}]: tosec row[${ri + 1}] has missing zipPath or empty file name`,
            { platform: platform.id },
          );
          continue;
        }
        const title = String(row.title || "").trim();
        const yearText = String(row.year ?? "").trim();
        const publisherText = String(row.publisher ?? "").trim();
        const baseSlug = slugify(title, slugify(romFileName, "item"));
        const raw = applyThumbnails({
          ...common,
          tags: tags.slice(),
          id: "",
          title,
          romFileName,
          romUrl: urlBase + encodeRFC3986(zipPath),
          year: /^(19|20)\d{2}$/.test(yearText) ? Number(yearText) : null,
          manufacturer: publisherText && publisherText !== "-" ? publisherText : null,
          genre: null,
          players: null,
        });
        addCandidate(platform.id, {
          baseSlug,
          contentKey: zipPath,
          ...sourceMeta,
          title,
          raw,
        });
      }
    }
  }

  // Allocate ids after collecting all candidates per platform so slug collisions
  // resolve in stable content order rather than source/list input order.
  for (const [platformId, platformCandidates] of candidatesByPlatform) {
    let used = usedIdsByPlatform.get(platformId);
    if (!used) {
      used = new Set();
      usedIdsByPlatform.set(platformId, used);
    }
    const ordered = platformCandidates.slice().sort(compareCandidates);
    for (const candidate of ordered) {
      candidate.raw.id = allocateId(used, candidate.baseSlug);
    }
  }

  return { entries: candidates.map((candidate) => candidate.raw), rejected };
}

async function checkRemote(url) {
  try {
    const res = await fetch(url, { method: "HEAD", redirect: "follow" });
    return { ok: res.ok, status: res.status };
  } catch (e) {
    return { ok: false, status: 0, error: String(e.message || e) };
  }
}

async function scanHFDataset() {
  // Metadata-only trace scan. Does NOT auto-publish entries (legal gate remains allowlist).
  const base = "https://huggingface.co/api/datasets/luistiagos/arcade/tree/main";
  const dirsRes = await fetch(base + "?limit=100");
  if (!dirsRes.ok) throw new Error(`HF tree root HTTP ${dirsRes.status}`);
  const root = await dirsRes.json();
  const dirs = (Array.isArray(root) ? root : []).filter((x) => x.type === "directory").map((x) => x.path);
  const discovered = [];
  for (const dir of dirs) {
    const res = await fetch(`${base}/${encodeURIComponent(dir)}?limit=100`);
    if (!res.ok) { discovered.push({ dir, error: `HTTP ${res.status}` }); continue; }
    const items = await res.json();
    const zips = (Array.isArray(items) ? items : []).filter((x) => x.type === "file" && String(x.path).toLowerCase().endsWith(".zip"));
    for (const z of zips.slice(0, 200)) {
      discovered.push({
        source: "huggingface",
        dataset: "luistiagos/arcade",
        id: path.basename(z.path, ".zip"),
        path: z.path,
        size: z.size ?? null,
        // Not emitted to catalog: license/redistribution not verified.
        status: "discovered_unverified",
      });
    }
  }
  return { dirs, count: discovered.length, items: discovered };
}

async function main() {
  const startedAt = nowIso();
  const SCAN_HF = args.get("scan-hf") === "true" || args.has("scan-hf");
  let registry;
  try {
    const rawRegistry = JSON.parse(await fs.readFile(PLATFORMS_PATH, "utf8"));
    registry = PlatformRegistry.create(rawRegistry);
  } catch (e) {
    const rel = path.relative(ROOT, PLATFORMS_PATH) || PLATFORMS_PATH;
    throw new Error(`Failed to load platform registry from ${rel}: ${e.message || String(e)}`);
  }
  const allowlistRaw = JSON.parse(await fs.readFile(ALLOWLIST_PATH, "utf8"));
  if (!Array.isArray(allowlistRaw)) throw new Error("sources.allowlist.json must be an array");

  let platformSourcesRaw = { sources: [] };
  try {
    platformSourcesRaw = JSON.parse(await fs.readFile(PLATFORM_SOURCES_PATH, "utf8"));
  } catch (e) {
    if (!e || e.code !== "ENOENT") {
      const rel = path.relative(ROOT, PLATFORM_SOURCES_PATH) || PLATFORM_SOURCES_PATH;
      throw new Error(`Failed to load platform sources from ${rel}: ${e.message || String(e)}`);
    }
  }
  if (platformSourcesRaw && platformSourcesRaw.sources !== undefined && !Array.isArray(platformSourcesRaw.sources)) {
    throw new Error("platform-sources.json must contain a sources array");
  }
  const platformSourceList = platformSourcesRaw && Array.isArray(platformSourcesRaw.sources)
    ? platformSourcesRaw.sources
    : [];

  const trace = {
    schemaVersion: SCHEMA_VERSION,
    startedAt,
    finishedAt: null,
    allowlistPath: path.relative(ROOT, ALLOWLIST_PATH),
    outputPath: path.relative(ROOT, OUT),
    totals: { input: 0, emitted: 0, skipped: 0, errors: 0, discovered: 0 },
    skipped: [],
    errors: [],
    remoteChecks: [],
    sources: [
      { type: "allowlist", path: path.relative(ROOT, ALLOWLIST_PATH) },
      { type: "platform-sources", path: path.relative(ROOT, PLATFORM_SOURCES_PATH) },
      { type: "platforms", path: path.relative(ROOT, PLATFORMS_PATH) },
    ],
    scan: null,
    platforms: {},
    outputs: { catalog: null, catalogIndex: null, platformFiles: {} },
  };

  const expansion = await expandPlatformSources(platformSourceList, registry, allowlistRaw, trace);
  const platformRaw = expansion.entries;
  const allRaw = [...allowlistRaw, ...platformRaw];
  trace.totals.input = allRaw.length + expansion.rejected;

  const seen = new Set();
  const catalog = [];
  const remoteCheckCache = new Map();

  for (let i = 0; i < allRaw.length; i++) {
    const raw = allRaw[i];
    const { entry, errors, legal } = normalizeEntry(raw, i, registry);
    if (errors.length) {
      trace.errors.push(...errors);
      trace.totals.errors += errors.length;
      trace.totals.skipped++;
      trace.skipped.push({
        id: entry.id || `index:${i}`,
        ...(entry.gameKey ? { gameKey: entry.gameKey } : {}),
        reason: "validation_error",
        errors,
      });
      continue;
    }
    if (seen.has(entry.gameKey)) {
      trace.totals.skipped++;
      trace.skipped.push({ id: entry.id, gameKey: entry.gameKey, reason: "duplicate_gameKey" });
      continue;
    }
    if (!legal) {
      trace.totals.skipped++;
      trace.skipped.push({ id: entry.id, reason: "not_verified_legal", status: entry.status });
      continue;
    }
    // Legal guard: do not emit remote ROM URLs unless explicitly marked remote+verified.
    if (entry.romUrl && entry.playable !== "remote") {
      trace.skipped.push({ id: entry.id, reason: "romUrl_present_but_not_remote_playable" });
      // keep entry but remove direct romUrl to be safe
      entry.romUrl = null;
      entry.playable = "local";
    }
    if (CHECK_REMOTE && entry.sourceUrl) {
      let check = remoteCheckCache.get(entry.sourceUrl);
      if (!check) {
        check = await checkRemote(entry.sourceUrl);
        remoteCheckCache.set(entry.sourceUrl, check);
      }
      // Rate limits (429) and transient 5xx/network errors are not proof that a
      // source is gone. Only drop entries the server definitively says are missing.
      const missing = check.status === 404 || check.status === 410;
      trace.remoteChecks.push({ id: entry.id, url: entry.sourceUrl, ...check, ...(check.ok ? {} : { kept: !missing }) });
      if (!check.ok && missing) {
        trace.totals.skipped++;
        trace.skipped.push({ id: entry.id, reason: "remote_source_check_failed", status: check.status });
        continue;
      }
    }
    seen.add(entry.gameKey);
    catalog.push(entry);
    trace.totals.emitted++;
  }

  if (SCAN_HF) {
    console.log("Scanning Hugging Face dataset metadata (trace only; not auto-published)...");
    try {
      const scan = await scanHFDataset();
      trace.scan = { type: "huggingface", dataset: "luistiagos/arcade", dirs: scan.dirs, discoveredCount: scan.count, note: "Discovered entries are metadata-only and NOT emitted to catalog without legal verification." };
      trace.totals.discovered = scan.count;
      // Keep trace file manageable: store counts + dirs, not full item dump.
      trace.scan.sample = scan.items.slice(0, 20);
    } catch (e) {
      trace.scan = { type: "huggingface", error: String(e.message || e) };
      console.error("HF scan failed:", e.message || e);
    }
  }

  const entriesByPlatform = new Map();
  for (const entry of catalog) {
    if (!entriesByPlatform.has(entry.platform)) entriesByPlatform.set(entry.platform, []);
    entriesByPlatform.get(entry.platform).push(entry);
  }
  for (const entries of entriesByPlatform.values()) {
    entries.sort((a, b) => a.title.localeCompare(b.title));
  }

  const orderedPlatforms = registry.list()
    .slice()
    .sort((a, b) => (a.order - b.order) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  let defaultPlatform = "mame";
  if (!entriesByPlatform.has("mame")) {
    const firstWithEntries = orderedPlatforms.find((platform) => (entriesByPlatform.get(platform.id) || []).length > 0);
    defaultPlatform = firstWithEntries ? firstWithEntries.id : "mame";
  }

  const generatedAt = nowIso();
  const platformSummaries = [];
  const platformStats = {};
  const platformFiles = {};
  const platformPlans = [];

  for (const platform of orderedPlatforms) {
    const entries = entriesByPlatform.get(platform.id) || [];
    if (entries.length === 0) continue;
    const isDefault = platform.id === defaultPlatform;
    const absFile = isDefault ? OUT : path.resolve(CATALOGS_DIR, `${platform.id}.json`);
    const relFile = toPosixRelative(absFile);
    const chunk = {
      schemaVersion: SCHEMA_VERSION,
      generatedAt,
      legalNotice: LEGAL_NOTICE,
      entries,
    };
    platformPlans.push({ platform, entries, isDefault, absFile, relFile, chunk });
    platformSummaries.push({
      id: platform.id,
      order: platform.order,
      count: entries.length,
      file: relFile,
      letters: buildLetterBuckets(entries),
    });
    platformStats[platform.id] = { count: entries.length };
    platformFiles[platform.id] = relFile;
  }

  if (!platformPlans.some((plan) => plan.isDefault)) {
    platformPlans.push({
      platform: null,
      entries: [],
      isDefault: true,
      absFile: OUT,
      relFile: toPosixRelative(OUT),
      chunk: {
        schemaVersion: SCHEMA_VERSION,
        generatedAt,
        legalNotice: LEGAL_NOTICE,
        entries: [],
      },
    });
  }

  await fs.mkdir(path.dirname(OUT), { recursive: true });
  await fs.mkdir(path.dirname(TRACE_OUT), { recursive: true });
  await fs.mkdir(path.dirname(CATALOG_INDEX_PATH), { recursive: true });

  for (const plan of platformPlans) {
    await fs.mkdir(path.dirname(plan.absFile), { recursive: true });
    if (plan.isDefault) {
      await fs.writeFile(plan.absFile, JSON.stringify(plan.chunk, null, 2) + "\n", "utf8");
    } else {
      await fs.writeFile(plan.absFile, JSON.stringify(plan.chunk) + "\n", "utf8");
    }
  }

  const manifest = {
    schemaVersion: MANIFEST_SCHEMA_VERSION,
    generatedAt,
    legalNotice: LEGAL_NOTICE,
    defaultPlatform,
    platforms: platformSummaries,
  };
  await fs.writeFile(CATALOG_INDEX_PATH, JSON.stringify(manifest, null, 2) + "\n", "utf8");

  const defaultPlan = platformPlans.find((plan) => plan.isDefault);
  const defaultCount = defaultPlan ? defaultPlan.entries.length : 0;

  trace.platforms = platformStats;
  trace.outputs = {
    catalog: toPosixRelative(OUT),
    catalogIndex: toPosixRelative(CATALOG_INDEX_PATH),
    platformFiles,
  };
  trace.finishedAt = nowIso();
  await fs.writeFile(TRACE_OUT, JSON.stringify(trace, null, 2) + "\n", "utf8");

  console.log(`Catalog written: ${toPosixRelative(OUT)} (${defaultCount} entries)`);
  for (const plan of platformPlans) {
    if (plan.isDefault) continue;
    console.log(`Platform catalog written: ${plan.relFile} (${plan.entries.length} entries)`);
  }
  console.log(`Catalog index written: ${toPosixRelative(CATALOG_INDEX_PATH)} (${platformSummaries.length} platforms)`);
  console.log(`Trace written:   ${toPosixRelative(TRACE_OUT)}`);
  if (trace.totals.skipped) console.log(`Skipped: ${trace.totals.skipped}`);
  if (trace.totals.errors) console.log(`Validation errors: ${trace.totals.errors}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
