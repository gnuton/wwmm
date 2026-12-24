#!/usr/bin/env node
/**
 * Harvest a filename list from a Hugging Face dataset directory using the
 * public tree API (metadata only; does not download ROM contents).
 *
 * Usage:
 *   node scripts/harvest-hf.mjs --dataset org/name --dir nes \
 *     --extensions .nes --out sources/roms/hf-nes.txt
 *   node scripts/harvest-hf.mjs --dataset org/name --dir . \
 *     --extensions .gb --out sources/roms/hf-gb.txt
 */
import fs from "node:fs/promises";
import path from "node:path";
import { parseHfTreeFiles } from "./lib/rom-sources.mjs";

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

function parseNextLink(header) {
  if (!header) return null;
  const linkPattern = /<([^>]+)>([^,]*)/g;
  let match;
  while ((match = linkPattern.exec(header)) !== null) {
    const url = match[1];
    const params = match[2] || "";
    if (/rel\s*=\s*["']?next["']?/i.test(params)) return url;
  }
  return null;
}

async function main() {
  const args = parseArgs(process.argv);
  const dataset = args.get("dataset");
  const rawDir = args.get("dir");
  const dir = rawDir === "." ? "" : rawDir;
  const extensionsArg = args.get("extensions");
  const outArg = args.get("out");
  if (!dataset || dir === undefined || !extensionsArg || !outArg) {
    console.error("Usage: node scripts/harvest-hf.mjs --dataset org/name --dir <dir|.> --extensions .ext1,.ext2 --out <path>");
    process.exit(1);
  }
  const extensions = extensionsArg
    .split(",")
    .map((ext) => ext.trim())
    .filter(Boolean);
  if (extensions.length === 0) {
    console.error("--extensions must contain at least one extension");
    process.exit(1);
  }

  let url = dir
    ? `https://huggingface.co/api/datasets/${dataset}/tree/main/${encodeURIComponent(dir)}`
    : `https://huggingface.co/api/datasets/${dataset}/tree/main`;
  const seenUrls = new Set();
  const items = [];
  let pages = 0;
  while (url) {
    if (seenUrls.has(url)) throw new Error(`Pagination loop detected at ${url}`);
    seenUrls.add(url);
    const response = await fetch(url, {
      headers: { "user-agent": "wwmm-multi-platform-harvest-hf" },
    });
    if (!response.ok) {
      throw new Error(`Hugging Face tree request failed (${response.status}) for ${url}`);
    }
    const page = await response.json();
    if (!Array.isArray(page)) {
      throw new Error(`Unexpected Hugging Face tree response (expected array) from ${url}`);
    }
    items.push(...page);
    pages++;
    const nextLink = parseNextLink(response.headers.get("link"));
    url = nextLink ? new URL(nextLink, url).toString() : null;
  }

  const files = parseHfTreeFiles(items, dir, extensions);
  const outPath = path.resolve(process.cwd(), outArg);
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, files.length ? `${files.join("\n")}\n` : "", "utf8");
  console.log(`wrote ${files.length} filenames to ${outArg}`);
}

main().catch((error) => {
  console.error(error && error.message ? error.message : String(error));
  process.exit(1);
});
