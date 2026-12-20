#!/usr/bin/env node
/**
 * Build/trace catalog for the web launcher.
 *
 * - Reads sources.allowlist.json (small, committed, auditable).
 * - Optionally traces remote sources (HF dataset tree / IA metadata) for discovery.
 * - Emits catalog.json + catalog.trace.json as BUILD OUTPUT (gitignored).
 * - Never downloads or commits ROMs. Never emits unverified/unlicensed entries.
 *
 * Usage:
 *   node scripts/build-catalog.mjs
 *   node scripts/build-catalog.mjs --out dist/catalog.json --trace dist/catalog.trace.json
 *   node scripts/build-catalog.mjs --check-remote   # HEAD-check source pages (best effort; only 404/410 drop entries)
 */
import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";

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
const CHECK_REMOTE = args.get("check-remote") === "true" || args.has("check-remote");
const ALLOWLIST_PATH = path.resolve(ROOT, args.get("allowlist") || "sources.allowlist.json");
const PLATFORMS_PATH = path.resolve(ROOT, args.get("platforms") || "platforms.json");

const SCHEMA_VERSION = 2;

function nowIso() { return new Date().toISOString(); }

function isNonEmptyString(v) { return typeof v === "string" && v.trim().length > 0; }
function isHttpUrl(v) {
  if (!isNonEmptyString(v)) return false;
  try { const u = new URL(v); return u.protocol === "http:" || u.protocol === "https:"; } catch { return false; }
}

function normalizeEntry(raw, idx, registry) {
  const errors = [];
  const id = String(raw.id || "").trim();
  const title = String(raw.title || "").trim();
  if (!id) errors.push(`entry[${idx}]: missing id`);
  if (!title) errors.push(`entry[${idx}]: missing title`);
  if (!isNonEmptyString(raw.license)) errors.push(`${id || idx}: missing license`);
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
    year: Number.isFinite(Number(raw.year)) ? Number(raw.year) : null,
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

  const trace = {
    schemaVersion: SCHEMA_VERSION,
    startedAt,
    finishedAt: null,
    allowlistPath: path.relative(ROOT, ALLOWLIST_PATH),
    outputPath: path.relative(ROOT, OUT),
    totals: { input: allowlistRaw.length, emitted: 0, skipped: 0, errors: 0, discovered: 0 },
    skipped: [],
    errors: [],
    remoteChecks: [],
    sources: [
      { type: "allowlist", path: path.relative(ROOT, ALLOWLIST_PATH) },
      { type: "platforms", path: path.relative(ROOT, PLATFORMS_PATH) },
    ],
    scan: null,
  };

  const seen = new Set();
  const catalog = [];

  for (let i = 0; i < allowlistRaw.length; i++) {
    const raw = allowlistRaw[i];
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
      const check = await checkRemote(entry.sourceUrl);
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

  catalog.sort((a, b) => a.title.localeCompare(b.title));

  const output = {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: nowIso(),
    legalNotice: "This catalog contains metadata for legally allowed entries only. No ROMs are bundled. Respect each entry's license and source terms.",
    entries: catalog,
  };

  await fs.mkdir(path.dirname(OUT), { recursive: true });
  await fs.mkdir(path.dirname(TRACE_OUT), { recursive: true });
  await fs.writeFile(OUT, JSON.stringify(output, null, 2) + "\n", "utf8");
  trace.finishedAt = nowIso();
  await fs.writeFile(TRACE_OUT, JSON.stringify(trace, null, 2) + "\n", "utf8");

  console.log(`Catalog written: ${path.relative(ROOT, OUT)} (${catalog.length} entries)`);
  console.log(`Trace written:   ${path.relative(ROOT, TRACE_OUT)}`);
  if (trace.totals.skipped) console.log(`Skipped: ${trace.totals.skipped}`);
  if (trace.totals.errors) console.log(`Validation errors: ${trace.totals.errors}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
