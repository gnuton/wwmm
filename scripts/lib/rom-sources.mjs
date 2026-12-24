/**
 * Pure helpers for ROM source harvesting and metadata extraction.
 * No filesystem, network, or other side effects.
 */

const MARKS_PATTERN = /\p{M}+/gu;
const LATIN_FOLD_PATTERN = /[ßæœøłđðþıĸŋħŧ]/g;
const LATIN_FOLD_MAP = {
  "ß": "ss",
  "æ": "ae",
  "œ": "oe",
  "ø": "o",
  "ł": "l",
  "đ": "d",
  "ð": "d",
  "þ": "th",
  "ı": "i",
  "ĸ": "k",
  "ŋ": "ng",
  "ħ": "h",
  "ŧ": "th",
};

export const LETTER_BUCKETS = [
  "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M",
  "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z",
];

function foldText(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .normalize("NFKD")
    .replace(MARKS_PATTERN, "")
    .toLowerCase()
    .replace(LATIN_FOLD_PATTERN, (char) => LATIN_FOLD_MAP[char] || char);
}

export function foldInitial(title) {
  const folded = foldText(title).trim();
  if (!folded) return "#";
  for (const char of folded) {
    const upper = char.toUpperCase();
    return /^[A-Z]$/.test(upper) ? upper : "#";
  }
  return "#";
}

export function slugify(value, fallback = "item") {
  const slug = String(value === null || value === undefined ? "" : value)
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || fallback;
}

// TOSEC year tokens: exact (1987), approximate (19xx/20xx/198x/199x/200x),
// and date forms (1989-10, 1988-11-22). Year output is a 4-digit string for
// exact/date tokens (date -> numeric prefix year) and "" for x-approximate.
const TOSEC_YEAR_PATTERN = /\(((?:19|20)\d{2}(?:-\d{1,2}(?:-\d{1,2})?)?|(?:19|20)[0-9xX]{2})\)/;
const TOSEC_FULL_YEAR_PATTERN = /^(?:19|20)\d{2}(?:-\d{1,2}(?:-\d{1,2})?)?$/;
const TOSEC_NON_PUBLISHER_PATTERN = /^(?:en|us|eu|de|fr|es|it|nl|sv|no|da|fi|pl|ru|ja|jp|zh|ko|pt|br|uk|xx|side\s+[a-z0-9]+|disk\s*\d*|part\s*\d*|rev\s*[a-z0-9.]+|v\d.*|\d+)$/i;

export function parseTosecFilename(filename) {
  const raw = typeof filename === "string" ? filename : "";
  const baseWithExt = raw.slice(raw.lastIndexOf("/") + 1);
  const base = baseWithExt.replace(/\.zip$/i, "");

  const yearMatch = TOSEC_YEAR_PATTERN.exec(base);
  if (yearMatch) {
    const title = base.slice(0, yearMatch.index).trim();
    const rawYear = yearMatch[0].slice(1, -1);
    const year = TOSEC_FULL_YEAR_PATTERN.test(rawYear) ? rawYear.slice(0, 4) : "";
    const rest = base.slice(yearMatch.index + yearMatch[0].length);
    const publisherMatch = /^\s*\(([^()]*)\)/.exec(rest);
    let publisher = publisherMatch ? publisherMatch[1].trim() : "";
    if (publisher && TOSEC_NON_PUBLISHER_PATTERN.test(publisher)) publisher = "";
    return { title, year, publisher };
  }

  const parenIndex = base.indexOf(" (");
  const title = (parenIndex >= 0 ? base.slice(0, parenIndex) : base).trim();
  return { title, year: "", publisher: "" };
}

function normalizeTitleKey(title) {
  return title.toLowerCase().trim().replace(/\s+/g, " ");
}

function compareStrings(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function isBetterTosecCandidate(candidate, current) {
  if (candidate.tagCount !== current.tagCount) {
    return candidate.tagCount < current.tagCount;
  }
  if (candidate.filename.length !== current.filename.length) {
    return candidate.filename.length < current.filename.length;
  }
  const lhs = candidate.filename.toLowerCase();
  const rhs = current.filename.toLowerCase();
  if (lhs !== rhs) return lhs < rhs;
  return candidate.zipPath < current.zipPath;
}

export function pickTosecGames(rawPaths) {
  if (!Array.isArray(rawPaths)) return [];
  const bestByTitle = new Map();

  for (const rawPath of rawPaths) {
    if (typeof rawPath !== "string") continue;
    const parts = rawPath.split("/");
    if (parts.length !== 4) continue;
    const [platformRoot, category, subcategory, filename] = parts;
    if (!platformRoot.startsWith("Commodore C64")) continue;
    if (category !== "Games") continue;
    if (!subcategory.includes("[D64]")) continue;
    if (!/\.zip$/i.test(filename)) continue;

    const { title, year, publisher } = parseTosecFilename(filename);
    if (!title || !/[\p{L}\p{N}]/u.test(title)) continue;

    const tagCount = (filename.match(/\[[^\]]*\]/g) || []).length;
    const candidate = {
      zipPath: rawPath,
      title,
      year,
      publisher,
      tagCount,
      filename,
    };

    const key = normalizeTitleKey(title);
    const current = bestByTitle.get(key);
    if (!current || isBetterTosecCandidate(candidate, current)) {
      bestByTitle.set(key, candidate);
    }
  }

  return Array.from(bestByTitle.values())
    .map(({ zipPath, title, year, publisher }) => ({ zipPath, title, year, publisher }))
    .sort((a, b) => compareStrings(a.title.toLowerCase(), b.title.toLowerCase()) || compareStrings(a.zipPath, b.zipPath));
}

const TSV_HEADER = "zipPath\ttitle\tyear\tpublisher";

function sanitizeTsvField(value) {
  if (value === null || value === undefined) return "";
  return String(value).replace(/[\t\r\n]+/g, " ");
}

export function formatTosecTsv(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const lines = [TSV_HEADER];
  for (const row of list) {
    const data = row || {};
    lines.push([
      sanitizeTsvField(data.zipPath),
      sanitizeTsvField(data.title),
      sanitizeTsvField(data.year),
      sanitizeTsvField(data.publisher),
    ].join("\t"));
  }
  return `${lines.join("\n")}\n`;
}

export function parseTosecTsv(text) {
  const source = typeof text === "string" ? text : "";
  const rows = [];
  let sawHeader = false;
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.replace(/^\uFEFF/, "");
    if (line.trim() === "") continue;
    if (!sawHeader) {
      sawHeader = true;
      if (line === TSV_HEADER) continue;
    }
    const cols = line.split("\t");
    rows.push({
      zipPath: cols[0] ?? "",
      title: cols[1] ?? "",
      year: cols[2] ?? "",
      publisher: cols[3] ?? "",
    });
  }
  return rows;
}

// --- Internet Archive zip-view sources -------------------------------------
//
// Archive.org serves individual members of a large uploaded zip through URLs of
// the form /download/<item>/<archive>.zip/<encoded member path>. The item's
// zip-view listing (?limit=10 returns the complete table) carries each member's
// path and uncompressed byte size, which is all the catalog needs.

export const ARCHIVE_ZIP_TSV_HEADER = "zipPath\ttitle\tsizeBytes";
// EmulatorJS buffers a downloaded ROM/archive into one ArrayBuffer; V8 caps a
// typed array at 2 GiB, so larger zips cannot be loaded remotely in the browser.
export const MAX_ARCHIVE_ZIP_BYTES = 2 * 1024 * 1024 * 1024;

function decodeHtmlEntities(value) {
  return String(value)
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'");
}

export function extractArchiveZipViewRows(html) {
  if (typeof html !== "string" || html === "") return [];
  const rows = [];
  const seen = new Set();
  const rowPattern = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  for (const match of html.matchAll(rowPattern)) {
    const row = match[1];
    const anchor = /<a\b[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a>/i.exec(row);
    if (!anchor) continue;
    const href = decodeHtmlEntities(anchor[1] !== undefined ? anchor[1] : anchor[2]).trim();
    const label = decodeHtmlEntities(anchor[3].replace(/<[^>]*>/g, "")).trim();
    // archive.org omits the closing </td> on size cells, so do not require it.
    const sizeMatch = /<td\b[^>]*id\s*=\s*["']size["'][^>]*>\s*(\d+)/i.exec(row);
    if (!sizeMatch) continue;
    const sizeBytes = Number(sizeMatch[1]);
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) continue;

    // The decoded href path after the archive's ".zip/" is the member path
    // inside the archive, including any nested folders. Fall back to the link
    // label when a listing uses a different href shape.
    let zipPath = "";
    const hrefNoQuery = href.split(/[?#]/)[0];
    const markerIndex = hrefNoQuery.toLowerCase().lastIndexOf(".zip/");
    if (markerIndex !== -1) {
      try {
        zipPath = decodeURIComponent(hrefNoQuery.slice(markerIndex + ".zip/".length));
      } catch {
        zipPath = "";
      }
    }
    if (!zipPath) zipPath = label;
    zipPath = zipPath.replace(/^\/+/, "");
    if (!/\.zip$/i.test(zipPath)) continue;
    if (seen.has(zipPath)) continue;
    seen.add(zipPath);
    rows.push({ zipPath, sizeBytes });
  }
  return rows;
}

function normalizeArchiveFolder(folder) {
  return String(folder === null || folder === undefined ? "" : folder)
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\/+|\/+$/g, "");
}

// Match the requested folder at the archive root or under the archive's own
// top-level wrapper folder (listings include that wrapper folder name). Nested
// folders below the requested folder are allowed; a same-named folder deeper
// inside an unrelated directory is not.
export function archivePathMatchesFolder(zipPath, folder) {
  const normalized = normalizeArchiveFolder(folder);
  if (!normalized) return true;
  const clean = typeof zipPath === "string" ? zipPath.replace(/^\/+/, "") : "";
  const parts = clean.split("/").filter(Boolean);
  if (parts.length < 2) return false;
  const dir = parts.slice(0, -1);
  const wanted = normalized.split("/").filter(Boolean);
  if (dir.length < wanted.length) return false;
  const atRoot = wanted.every((segment, index) => dir[index] === segment);
  const underWrapper = dir.length >= wanted.length + 1
    && wanted.every((segment, index) => dir[index + 1] === segment);
  return atRoot || underWrapper;
}

export function pickArchiveZipGames(rawRows, options = {}) {
  if (!Array.isArray(rawRows)) return [];
  const folder = normalizeArchiveFolder(options && options.folder);
  const byPath = new Map();

  for (const raw of rawRows) {
    if (!raw || typeof raw !== "object") continue;
    const zipPath = typeof raw.zipPath === "string" ? raw.zipPath.replace(/^\/+/, "") : "";
    const rawSize = Number(raw.sizeBytes);
    if (!zipPath || !Number.isFinite(rawSize) || rawSize <= 0) continue;
    // Match the requested folder either from the archive root or below the
    // archive's own top-level folder (listings include the wrapper folder name).
    if (!archivePathMatchesFolder(zipPath, folder)) continue;
    if (!/\.zip$/i.test(zipPath)) continue;
    const basename = zipPath.slice(zipPath.lastIndexOf("/") + 1);
    const title = basename.replace(/\.zip$/i, "").replace(/\s+/g, " ").trim();
    if (!title || !/[\p{L}\p{N}]/u.test(title)) continue;
    if (!byPath.has(zipPath)) byPath.set(zipPath, { zipPath, title, sizeBytes: rawSize });
  }

  return Array.from(byPath.values()).sort((a, b) => (
    compareStrings(a.title.toLowerCase(), b.title.toLowerCase())
    || compareStrings(a.zipPath, b.zipPath)
  ));
}

export function formatArchiveZipTsv(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const lines = [ARCHIVE_ZIP_TSV_HEADER];
  for (const row of list) {
    const data = row || {};
    const size = Number(data.sizeBytes);
    lines.push([
      sanitizeTsvField(data.zipPath),
      sanitizeTsvField(data.title),
      Number.isFinite(size) && size > 0 ? String(Math.trunc(size)) : "",
    ].join("\t"));
  }
  return `${lines.join("\n")}\n`;
}

export function parseArchiveZipTsv(text) {
  const source = typeof text === "string" ? text : "";
  const rows = [];
  let sawHeader = false;
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.replace(/^\uFEFF/, "");
    if (line.trim() === "") continue;
    if (!sawHeader) {
      sawHeader = true;
      if (line === ARCHIVE_ZIP_TSV_HEADER) continue;
    }
    const cols = line.split("\t");
    const sizeText = (cols[2] ?? "").trim();
    const sizeBytes = /^\d+$/.test(sizeText) ? Number(sizeText) : 0;
    rows.push({
      zipPath: cols[0] ?? "",
      title: cols[1] ?? "",
      sizeBytes,
    });
  }
  return rows;
}

export function parseHfTreeFiles(items, dir, extensions) {
  if (!Array.isArray(items)) return [];
  const rawDir = String(dir === null || dir === undefined ? "" : dir).trim();
  const cleanDir = rawDir === "." ? "" : rawDir.replace(/^\/+|\/+$/g, "");
  const prefix = cleanDir === "" ? "" : `${cleanDir}/`;
  const normalizedExtensions = (Array.isArray(extensions) ? extensions : [])
    .filter((ext) => typeof ext === "string")
    .map((ext) => {
      const trimmed = ext.trim().toLowerCase();
      if (!trimmed) return "";
      return trimmed.startsWith(".") ? trimmed : `.${trimmed}`;
    })
    .filter(Boolean);

  const files = new Set();
  for (const item of items) {
    if (!item || item.type !== "file") continue;
    const rawPath = typeof item.path === "string" ? item.path : "";
    if (!rawPath) continue;
    // Remote paths must live under the requested directory; never fall back to
    // treating an unexpected path as relative. An empty dir targets the dataset root.
    if (prefix) {
      if (!rawPath.startsWith(prefix)) continue;
    } else if (rawPath.startsWith("/")) {
      continue;
    }
    const relative = prefix ? rawPath.slice(prefix.length) : rawPath;
    if (!relative || relative.includes("\\")) continue;
    if (relative.startsWith("/") || relative.endsWith("/")) continue;
    const segments = relative.split("/");
    if (segments.some((segment) => (
      segment === ""
      || segment === "."
      || segment === ".."
      || segment.startsWith(".")
    ))) continue;
    const lowerRelative = relative.toLowerCase();
    if (!normalizedExtensions.some((ext) => lowerRelative.endsWith(ext))) continue;
    files.add(relative);
  }
  return Array.from(files).sort();
}
