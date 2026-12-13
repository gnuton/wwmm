#!/usr/bin/env node
/**
 * Enrich sources.allowlist.json titles using ArcadeItalia metadata.
 * - Keeps id/romFileName/sourceUrl/romUrl as-is.
 * - Sets title to short_title (or title) from ArcadeItalia when available.
 * - Fills missing year/genre/players when ArcadeItalia provides them.
 * - Caches lookups to .cache/arcadeitalia-titles.json for reruns.
 */
import fs from "node:fs/promises";
import path from "node:path";

const ROOT = process.cwd();
const ALLOWLIST = path.resolve(ROOT, "sources.allowlist.json");
const CACHE = path.resolve(ROOT, ".cache/arcadeitalia-titles.json");
const CONCURRENCY = Number(process.env.CONCURRENCY || 8);
const LIMIT = Number(process.env.LIMIT || 0) || Infinity;

function sleep(ms){ return new Promise(r=>setTimeout(r,ms)); }

async function loadJson(p, fallback){
  try { return JSON.parse(await fs.readFile(p, "utf8")); } catch { return fallback; }
}
async function saveJson(p, data){
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, JSON.stringify(data, null, 2) + "\n", "utf8");
}

async function fetchMeta(id, attempt=1){
  const url = `https://adb.arcadeitalia.net/service_scraper.php?ajax=query_mame&lang=en&use_parent=1&game_name=${encodeURIComponent(id)}`;
  const res = await fetch(url, { headers: { "accept": "application/json", "accept-encoding": "identity", "user-agent": "wwwmame-catalog-enricher/1.0" } });
  if (!res.ok) {
    if ((res.status >= 500 || res.status === 429) && attempt < 4) {
      await sleep(400 * attempt);
      return fetchMeta(id, attempt+1);
    }
    throw new Error(`HTTP ${res.status} for ${id}`);
  }
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new Error(`Bad JSON for ${id}: ${text.slice(0,80)}`); }
  const r = data && Array.isArray(data.result) && data.result[0];
  if (!r) return null;
  return {
    title: String(r.short_title || r.title || "").trim(),
    fullTitle: String(r.title || "").trim(),
    year: r.year ? String(r.year) : null,
    manufacturer: r.manufacturer ? String(r.manufacturer) : null,
    genre: r.genre ? String(r.genre) : null,
    players: r.players != null ? String(r.players) : null,
    status: r.status ? String(r.status) : null,
  };
}

async function main(){
  const list = await loadJson(ALLOWLIST, null);
  if (!Array.isArray(list)) throw new Error("sources.allowlist.json must be an array");
  const cache = await loadJson(CACHE, {});
  let done = 0, updated = 0, missed = 0, errors = 0;
  const targets = list.filter(e => e && e.id).slice(0, LIMIT);

  async function worker(queue){
    while(queue.length){
      const entry = queue.shift();
      const id = entry.id;
      try {
        let meta = cache[id];
        if (meta === undefined) {
          meta = await fetchMeta(id);
          cache[id] = meta; // may be null
          // small politeness pause
          await sleep(30);
        }
        if (meta && meta.title) {
          const old = entry.title;
          entry.title = meta.title;
          if ((!entry.year || entry.year === null || entry.year === 0) && meta.year) {
            const y = Number(meta.year);
            if (Number.isFinite(y) && y > 1970 && y < 2100) entry.year = y;
          }
          if (!entry.genre && meta.genre) entry.genre = meta.genre;
          if (!entry.players && meta.players) entry.players = meta.players;
          if (!entry.manufacturer && meta.manufacturer) entry.manufacturer = meta.manufacturer;
          if (old !== entry.title) updated++;
        } else {
          missed++;
          // fallback: humanize id a bit if title is just ID-like
          if (!entry.title || entry.title === id.toUpperCase()) {
            // keep as-is; better than wrong name
          }
        }
      } catch (e) {
        errors++;
        console.error(`ERR ${id}: ${e.message}`);
      }
      done++;
      if (done % 100 === 0) {
        console.log(`progress ${done}/${targets.length} updated=${updated} missed=${missed} errors=${errors}`);
        await saveJson(CACHE, cache);
      }
    }
  }

  const queue = targets.slice();
  const workers = Array.from({length: Math.min(CONCURRENCY, queue.length)}, () => worker(queue));
  await Promise.all(workers);
  await saveJson(CACHE, cache);
  await saveJson(ALLOWLIST, list);
  console.log(`DONE total=${targets.length} updated=${updated} missed=${missed} errors=${errors}`);
  console.log(`Wrote ${ALLOWLIST}`);
}

main().catch(e=>{ console.error(e); process.exit(1); });
