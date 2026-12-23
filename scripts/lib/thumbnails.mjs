// Shared helpers for matching catalog entries to libretro-thumbnails artwork names.
// Pure functions only (no I/O) so they can be used by harvesters, builds and tests.

const ROMAN_TO_ARABIC = {
  ii: "2",
  iii: "3",
  iv: "4",
  v: "5",
  vi: "6",
  vii: "7",
  viii: "8",
  ix: "9",
  xi: "11",
  xii: "12",
  xiii: "13",
  xiv: "14",
};

const REGION_ALIASES = {
  us: "usa",
  usa: "usa",
  u: "usa",
  "ntsc-u": "usa",
  jp: "japan",
  japan: "japan",
  j: "japan",
  "ntsc-j": "japan",
  eu: "europe",
  europe: "europe",
  e: "europe",
  uk: "europe",
  world: "world",
  br: "brazil",
  brazil: "brazil",
  kr: "korea",
  korea: "korea",
  cn: "china",
  china: "china",
  au: "australia",
  australia: "australia",
  asia: "asia",
};

const BAD_TAGS = [
  "beta",
  "proto",
  "prototype",
  "demo",
  "sample",
  "unl",
  "unlicensed",
  "pirate",
  "hack",
  "aftermarket",
  "test program",
  "competition cart",
  "adult",
];

function cleanText(value) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

function cleanCell(value) {
  return typeof value === "string" ? value.replace(/[\t\r\n]+/g, " ").trim() : "";
}

export function stripPngExtension(name) {
  const text = cleanText(name);
  return text.toLowerCase().endsWith(".png") ? text.slice(0, -4) : text;
}

export function baseTitleOf(name) {
  const text = stripPngExtension(name);
  if (!text) return "";
  const cut = text.split(/\s+[\(\[]/, 1)[0];
  return cleanText(cut);
}

function foldDiacritics(text) {
  return String(text || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
}

export function normalizeThumbKey(text) {
  let s = foldDiacritics(text)
    .replace(/&/g, " and ")
    .replace(/\+/g, " and ")
    .replace(/_/g, " and ")
    .toLowerCase()
    .replace(/['\u2019`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (!s) return "";
  const tokens = s.split(" ").map((token, index) => {
    if (Object.prototype.hasOwnProperty.call(ROMAN_TO_ARABIC, token)) {
      if (index > 0 || token === "ii" || token === "iii" || token === "iv" || token === "vi" || token === "vii" || token === "viii" || token === "ix") {
        return ROMAN_TO_ARABIC[token];
      }
    }
    return token;
  });
  while (tokens.length > 0 && (tokens[0] === "the" || tokens[0] === "a" || tokens[0] === "an")) tokens.shift();
  while (tokens.length > 0 && (tokens[tokens.length - 1] === "the" || tokens[tokens.length - 1] === "a" || tokens[tokens.length - 1] === "an")) tokens.pop();
  return tokens.join(" ");
}

export function thumbKeyForName(name) {
  return normalizeThumbKey(baseTitleOf(name));
}

export function extractParentheticalGroups(name) {
  const text = stripPngExtension(name);
  const groups = [];
  const re = /\(([^)]*)\)/g;
  let match;
  while ((match = re.exec(text)) !== null) groups.push(match[1].trim());
  return groups;
}

export function extractBracketGroups(name) {
  const text = stripPngExtension(name);
  const groups = [];
  const re = /\[([^\]]*)\]/g;
  let match;
  while ((match = re.exec(text)) !== null) groups.push(match[1].trim());
  return groups;
}

export function extractRegions(name) {
  const regions = new Set();
  for (const group of extractParentheticalGroups(name)) {
    const lower = group.toLowerCase().trim();
    if (lower === "ue") {
      regions.add("usa");
      regions.add("europe");
      continue;
    }
    for (const part of lower.split(/[,/&-]/)) {
      const token = part.trim();
      if (!token) continue;
      const mapped = REGION_ALIASES[token];
      if (mapped) regions.add(mapped);
    }
  }
  return regions;
}

function yearFromName(name) {
  for (const group of extractParentheticalGroups(name)) {
    const match = group.match(/^(19|20)\d{2}$/);
    if (match) return group;
  }
  return "";
}

function revTokens(name) {
  const tokens = [];
  for (const group of extractParentheticalGroups(name)) {
    const match = group.match(/^rev(?:ision)?\s*([a-z0-9.]+)$/i);
    if (match) tokens.push(match[1].toLowerCase().replace(/\./g, ""));
  }
  return tokens;
}

function countBadTags(name, entryText) {
  let count = 0;
  const entryLower = entryText.toLowerCase();
  for (const group of extractParentheticalGroups(name)) {
    const lower = group.toLowerCase();
    for (const bad of BAD_TAGS) {
      if (lower === bad || lower.startsWith(bad + " ") || lower.includes("(" + bad + ")")) {
        if (!entryLower.includes(bad)) count += 1;
      }
    }
  }
  return count;
}

export function prepareEntryMeta(entry) {
  const title = cleanText(entry && (entry.title || entry.romFileName || entry.name) || "");
  const romFileName = cleanText(entry && entry.romFileName || "");
  return {
    title,
    romFileName,
    year: cleanText(entry && entry.year || ""),
    publisher: cleanText(entry && (entry.publisher || entry.manufacturer) || ""),
    regions: extractRegions(title || romFileName),
    text: `${title} ${romFileName}`,
    key: normalizeThumbKey(baseTitleOf(title || romFileName)),
  };
}

export function scoreCandidate(meta, candidateName) {
  const cand = stripPngExtension(candidateName);
  const candRegions = extractRegions(cand);
  let score = 0;

  if (meta.romFileName) {
    const base = meta.romFileName.replace(/\.(zip|nes|sfc|smc|md|gen|bin)$/i, "");
    if (base && cand.toLowerCase() === base.toLowerCase()) score += 100;
  }

  if (meta.regions.size > 0 && candRegions.size > 0) {
    const shared = [...meta.regions].filter((r) => candRegions.has(r)).length;
    const sameSize = meta.regions.size === candRegions.size;
    if (sameSize && shared === meta.regions.size) score += 40;
    else if (shared > 0) score += 12 * shared + (candRegions.has("world") || meta.regions.has("world") ? 8 : 0);
    else if (candRegions.has("world") || meta.regions.has("world")) score += 20;
    else score -= 10;
  }

  const candYear = yearFromName(cand);
  if (meta.year && candYear) score += meta.year === candYear ? 15 : -12;
  if (meta.publisher) {
    const pubTok = normalizeThumbKey(meta.publisher);
    if (pubTok && normalizeThumbKey(cand).includes(pubTok)) score += 10;
  }

  const brackets = extractBracketGroups(cand);
  score -= brackets.length * 7;
  score -= countBadTags(cand, meta.text) * 6;

  const candRevs = revTokens(cand);
  const entryRevs = revTokens(meta.text);
  if (candRevs.length > 0 && entryRevs.length === 0) score -= 3;
  if (candRevs.length > 0 && entryRevs.length > 0 && candRevs.some((r) => entryRevs.includes(r))) score += 5;

  const parens = extractParentheticalGroups(cand).length;
  score -= parens * 0.25;
  return score;
}

export function pickBestCandidate(meta, candidates) {
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  let best = null;
  for (const name of candidates) {
    const score = scoreCandidate(meta, name);
    if (
      best === null
      || score > best.score
      || (score === best.score && name.length < best.name.length)
      || (score === best.score && name.length === best.name.length && name < best.name)
    ) {
      best = { name, score };
    }
  }
  return best;
}

function digitSignature(key) {
  const digits = key.match(/\d+/g) || [];
  return [...new Set(digits)].sort().join(",");
}

function stringSimilarity(a, b) {
  if (a === b) return 1;
  const lenA = a.length;
  const lenB = b.length;
  if (lenA === 0 || lenB === 0) return 0;
  let prev = new Array(lenB + 1);
  let curr = new Array(lenB + 1);
  for (let j = 0; j <= lenB; j += 1) prev[j] = j;
  for (let i = 1; i <= lenA; i += 1) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lenB; j += 1) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return 1 - prev[lenB] / Math.max(lenA, lenB);
}

export function createThumbIndex(names) {
  const map = new Map();
  for (const rawName of Array.isArray(names) ? names : []) {
    const name = cleanCell(rawName);
    if (!name) continue;
    const key = thumbKeyForName(name);
    if (!key) continue;
    let list = map.get(key);
    if (!list) {
      list = [];
      map.set(key, list);
    }
    if (!list.includes(name)) list.push(name);
  }
  const entries = [];
  for (const [key, candidates] of map.entries()) {
    entries.push({
      key,
      candidates,
      numbers: digitSignature(key),
      length: key.length,
      first: key[0] || "",
    });
  }
  return { map, entries };
}

function chooseForKey(index, meta, key) {
  const candidates = index.map.get(key);
  if (!candidates) return null;
  const best = pickBestCandidate(meta, candidates);
  if (!best) return null;
  return { name: best.name, key, score: best.score, match: "exact" };
}

function fuzzyMatch(index, meta, key) {
  if (!key) return null;
  const numbers = digitSignature(key);
  const maxLengthDiff = Math.max(3, Math.floor(key.length / 5));
  const first = key[0] || "";
  let best = null;
  let secondScore = 0;
  for (const entry of index.entries) {
    if (entry.numbers !== numbers) continue;
    if (Math.abs(entry.length - key.length) > maxLengthDiff) continue;
    if (entry.first !== first) continue;
    if (meta.year) {
      const yearToken = `(${meta.year})`;
      if (!entry.candidates.some((name) => name.includes(yearToken))) continue;
    }
    const score = stringSimilarity(key, entry.key);
    if (!best || score > best.score) {
      secondScore = best ? best.score : 0;
      best = { key: entry.key, score };
    } else if (score > secondScore) {
      secondScore = score;
    }
  }
  if (!best || best.score < 0.9 || best.score - secondScore < 0.02) return null;
  const chosen = chooseForKey(index, meta, best.key);
  if (!chosen) return null;
  return { ...chosen, score: Number(best.score.toFixed(3)), match: "fuzzy" };
}

export function findBestMatch(metaOrEntry, index) {
  const meta = metaOrEntry && typeof metaOrEntry.key === "string" && metaOrEntry.regions instanceof Set
    ? metaOrEntry
    : prepareEntryMeta(metaOrEntry);
  if (!meta.key) return null;
  const exact = chooseForKey(index, meta, meta.key);
  if (exact) return exact;
  if (meta.key.endsWith(" i")) {
    const withoutI = meta.key.slice(0, -2).trim();
    const alt = chooseForKey(index, meta, withoutI);
    if (alt) return { ...alt, match: "trailing-i" };
  }
  return fuzzyMatch(index, meta, meta.key);
}

export function formatThumbnailTsv(rows) {
  const header = "romFileName\tsnap\ttitle\tboxart";
  const clean = (value) => cleanCell(value);
  const lines = [header];
  const sorted = Array.isArray(rows) ? rows.slice() : [];
  sorted.sort((a, b) => (a.romFileName < b.romFileName ? -1 : a.romFileName > b.romFileName ? 1 : 0));
  for (const row of sorted) {
    lines.push([clean(row.romFileName), clean(row.snap), clean(row.title), clean(row.boxart)].join("\t"));
  }
  return lines.join("\n") + "\n";
}

export function parseThumbnailTsv(text) {
  const rows = [];
  const map = new Map();
  const lines = String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim()) continue;
    if (i === 0 && line.startsWith("romFileName\t")) continue;
    const parts = line.split("\t");
    const romFileName = cleanCell(parts[0]);
    if (!romFileName) continue;
    const row = {
      romFileName,
      snap: cleanCell(parts[1]),
      title: cleanCell(parts[2]),
      boxart: cleanCell(parts[3]),
    };
    rows.push(row);
    map.set(romFileName, row);
  }
  return { rows, map };
}
