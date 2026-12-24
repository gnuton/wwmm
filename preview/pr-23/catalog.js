(() => {
  "use strict";

  const state = {
    entries: [],
    loaded: false,
    source: null,
    error: null,
    registry: null,
    manifest: null,
    loadedPlatforms: new Set(),
    entriesByKey: new Map(),
  };

  let platformLabels = new Map();
  const inflightPlatformLoads = new Map();
  let loadGeneration = 0;

  function getRegistryApi() {
    const api = typeof window !== "undefined" ? window.PlatformRegistry : null;
    if (!api || typeof api.get !== "function" || typeof api.resolveCore !== "function" || typeof api.load !== "function") {
      throw new Error("PlatformRegistry is unavailable; load platform-registry.cjs before catalog.js");
    }
    return api;
  }

  async function ensureRegistry() {
    const api = getRegistryApi();
    const current = typeof api.getCurrent === "function" ? api.getCurrent() : null;
    if (current) return current;
    const loaded = await api.load();
    if (!loaded) throw new Error("PlatformRegistry.load() did not return a platform registry");
    return loaded;
  }

  function resolveGameKey(raw, platformId, id) {
    const canonical = `${platformId}:${id}`;
    const candidate = typeof raw.gameKey === "string" ? raw.gameKey.trim() : "";
    return candidate === canonical ? candidate : canonical;
  }

  function normalize(raw, registry) {
    if (!raw || typeof raw !== "object") {
      console.warn("[catalog] dropping entry: expected an object");
      return null;
    }
    const id = String(raw.id || "").trim();
    const title = String(raw.title || "").trim();
    if (!id || !title) {
      console.warn(`[catalog] dropping entry "${id || "(missing id)"}": missing ${!id ? "id" : "title"}`);
      return null;
    }
    const platformRef = raw.platform ?? raw.system ?? "mame";
    const platform = registry.get(platformRef);
    if (!platform) {
      console.warn(`[catalog] dropping entry "${id}": unknown platform "${String(platformRef)}"`);
      return null;
    }
    let core;
    try {
      core = registry.resolveCore(platform.id, raw.core);
    } catch (e) {
      console.warn(`[catalog] dropping entry "${id}": ${e && e.message ? e.message : String(e)}`);
      return null;
    }
    const gameKey = resolveGameKey(raw, platform.id, id);
    const out = {
      id,
      gameKey,
      platform: platform.id,
      title,
      system: platform.id,
      core,
      year: raw.year ?? null,
      manufacturer: raw.manufacturer ? String(raw.manufacturer) : "",
      description: raw.description ? String(raw.description) : "",
      license: raw.license ? String(raw.license) : "",
      sourceUrl: raw.sourceUrl ? String(raw.sourceUrl) : "",
      romUrl: raw.romUrl ? String(raw.romUrl) : "",
      romFileName: raw.romFileName ? String(raw.romFileName) : "",
      playable: String(raw.playable || (raw.romUrl ? "remote" : "local")).toLowerCase(),
      status: String(raw.status || "unverified").toLowerCase(),
      tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
      image: raw.image ? String(raw.image) : "",
      imageTitle: raw.imageTitle ? String(raw.imageTitle) : "",
      genre: raw.genre ? String(raw.genre) : "",
      players: raw.players ? String(raw.players) : "",
    };
    if (raw.developer) out.developer = String(raw.developer);
    if (raw.buttons !== null && raw.buttons !== undefined && raw.buttons !== "") out.buttons = raw.buttons;
    const control = raw.control ? String(raw.control) : (raw.controls ? String(raw.controls) : "");
    if (control) out.control = control;
    return out;
  }

  async function fetchJson(url) {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return res.json();
  }

  function findManifestPlatform(manifest, id) {
    if (!manifest || !Array.isArray(manifest.platforms) || typeof id !== "string" || id === "") return null;
    for (const summary of manifest.platforms) {
      if (summary && typeof summary === "object" && summary.id === id) return summary;
    }
    return null;
  }

  function hasManifestFile(summary) {
    return !!summary && typeof summary.file === "string" && summary.file.trim() !== "";
  }

  function extractChunkEntries(raw) {
    if (Array.isArray(raw)) return raw;
    if (raw && typeof raw === "object" && Array.isArray(raw.entries)) return raw.entries;
    return null;
  }

  function entriesForPlatform(id) {
    const registry = state.registry;
    const platform = registry && typeof registry.get === "function" ? registry.get(id) : null;
    const canonicalId = platform ? platform.id : id;
    return state.entries.filter((entry) => entry.platform === canonicalId);
  }

  function resetManifestState() {
    loadGeneration += 1;
    state.manifest = null;
    state.loadedPlatforms.clear();
    state.entriesByKey.clear();
    inflightPlatformLoads.clear();
  }

  function assertGeneration(generation, platformId) {
    if (generation !== loadGeneration) {
      throw new Error(`Catalog reloaded while loading platform "${platformId}"; discarding stale result`);
    }
  }

  async function loadManifestCatalog(registry) {
    const manifest = await fetchJson("./catalog.index.json");
    if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)
      || manifest.schemaVersion !== 3
      || !Array.isArray(manifest.platforms) || manifest.platforms.length === 0) {
      throw new Error("Invalid catalog manifest: expected schemaVersion 3 and a non-empty platforms array");
    }
    const firstSummary = manifest.platforms.find((summary) => summary && typeof summary === "object");
    const defaultId = typeof manifest.defaultPlatform === "string" && manifest.defaultPlatform.trim() !== ""
      ? manifest.defaultPlatform.trim()
      : (firstSummary && typeof firstSummary.id === "string" ? firstSummary.id : "");
    const defaultSummary = findManifestPlatform(manifest, defaultId);
    if (!defaultSummary || !hasManifestFile(defaultSummary)) {
      throw new Error(`Catalog manifest has no loadable default platform${defaultId ? ` "${defaultId}"` : ""}`);
    }
    const raw = await fetchJson(`./${defaultSummary.file}`);
    const rawEntries = extractChunkEntries(raw);
    if (!rawEntries) {
      throw new Error(`Invalid catalog chunk for platform "${defaultSummary.id}"`);
    }
    const entries = rawEntries.map((entry) => normalize(entry, registry)).filter(Boolean);
    state.manifest = manifest;
    state.source = "./catalog.index.json";
    state.entries = entries;
    state.entriesByKey.clear();
    for (const entry of entries) state.entriesByKey.set(entry.gameKey, entry);
    state.loadedPlatforms.clear();
    state.loadedPlatforms.add(defaultSummary.id);
    state.loaded = true;
    return entries;
  }

  async function load() {
    state.error = null;
    state.source = null;
    resetManifestState();
    let registry;
    try {
      registry = await ensureRegistry();
    } catch (e) {
      const message = `Platform registry failed to load: ${e && e.message ? e.message : String(e)}`;
      state.loaded = true;
      state.entries = [];
      state.source = null;
      state.registry = null;
      state.error = message;
      throw new Error(message);
    }
    state.registry = registry;
    platformLabels = new Map(registry.list().map((p) => [p.id, { label: p.label, shortLabel: p.shortLabel }]));
    let lastErr = null;
    try {
      return await loadManifestCatalog(registry);
    } catch (e) {
      lastErr = e;
      resetManifestState();
    }
    // Prefer generated catalog.json (build output). Fallback to sources.allowlist.json for dev.
    const candidates = ["./catalog.json", "./sources.allowlist.json"];
    for (const url of candidates) {
      try {
        const data = await fetchJson(url);
        const entries = Array.isArray(data) ? data : Array.isArray(data.entries) ? data.entries : [];
        const normalized = entries.map((raw) => normalize(raw, registry)).filter(Boolean);
        state.entries = normalized;
        state.entriesByKey.clear();
        for (const entry of normalized) state.entriesByKey.set(entry.gameKey, entry);
        state.loaded = true;
        state.source = url;
        return state.entries;
      } catch (e) {
        lastErr = e;
      }
    }
    state.loaded = true;
    state.entries = [];
    resetManifestState();
    state.error = lastErr ? String(lastErr.message || lastErr) : "Catalog not found";
    throw lastErr || new Error(state.error);
  }

  // Before load(), no catalog is loaded yet: resolve [] without touching state.
  // In legacy mode (no manifest) loadPlatform() resolves the already-loaded entries.
  function loadPlatform(id) {
    if (!state.loaded) return Promise.resolve([]);
    if (!state.manifest) return Promise.resolve(state.entries);
    const platformId = typeof id === "string" ? id.trim() : "";
    const summary = findManifestPlatform(state.manifest, platformId);
    if (!summary || !hasManifestFile(summary)) return Promise.resolve([]);
    if (state.loadedPlatforms.has(summary.id)) return Promise.resolve(entriesForPlatform(summary.id));
    if (inflightPlatformLoads.has(summary.id)) return inflightPlatformLoads.get(summary.id);
    const generation = loadGeneration;
    let promise;
    promise = (async () => {
      try {
        const raw = await fetchJson(`./${summary.file}`);
        assertGeneration(generation, summary.id);
        const rawEntries = extractChunkEntries(raw);
        if (!rawEntries) {
          throw new Error(`Invalid catalog chunk for platform "${summary.id}"`);
        }
        const registry = state.registry || (await ensureRegistry());
        assertGeneration(generation, summary.id);
        if (!state.registry) state.registry = registry;
        const normalized = rawEntries.map((entry) => normalize(entry, registry)).filter(Boolean);
        for (const entry of normalized) {
          if (state.entriesByKey.has(entry.gameKey)) continue;
          state.entriesByKey.set(entry.gameKey, entry);
          state.entries.push(entry);
        }
        state.loadedPlatforms.add(summary.id);
        return entriesForPlatform(summary.id);
      } finally {
        if (inflightPlatformLoads.get(summary.id) === promise) {
          inflightPlatformLoads.delete(summary.id);
        }
      }
    })();
    inflightPlatformLoads.set(summary.id, promise);
    return promise;
  }

  async function loadAll() {
    if (!state.loaded) return [];
    if (!state.manifest) return state.entries;
    const platforms = Array.isArray(state.manifest.platforms) ? state.manifest.platforms : [];
    for (const summary of platforms) {
      if (!summary || typeof summary !== "object" || !hasManifestFile(summary)) continue;
      if (state.loadedPlatforms.has(summary.id)) continue;
      await loadPlatform(summary.id);
    }
    return state.entries;
  }

  // Defensive deep copy so callers cannot mutate internal manifest state.
  function getManifest() {
    return state.manifest ? JSON.parse(JSON.stringify(state.manifest)) : null;
  }

  // Before load(), nothing is loaded yet -> false. In legacy mode (manifest null)
  // after load(), every platform is considered loaded.
  function isPlatformLoaded(id) {
    if (!state.loaded) return false;
    if (!state.manifest) return true;
    const platformId = typeof id === "string" ? id.trim() : "";
    return platformId !== "" && state.loadedPlatforms.has(platformId);
  }

  function needsPlatformLoad(id) {
    if (!state.loaded || !state.manifest) return false;
    const platformId = typeof id === "string" ? id.trim() : "";
    const summary = findManifestPlatform(state.manifest, platformId);
    return !!summary && hasManifestFile(summary) && !state.loadedPlatforms.has(summary.id);
  }

  function getAll() { return state.entries.slice(); }
  function getById(id) { return state.entries.find((e) => e.id === id) || null; }
  function getByKey(gameKey) { return state.entries.find((e) => e.gameKey === gameKey) || null; }

  function getPlatform(ref) {
    const registry = state.registry || (typeof window !== "undefined" && window.PlatformRegistry && typeof window.PlatformRegistry.getCurrent === "function"
      ? window.PlatformRegistry.getCurrent()
      : null);
    return registry ? registry.get(ref) : null;
  }

  function filter(query, collection) {
    const q = String(query || "").trim().toLowerCase();
    const col = String(collection || "all").toLowerCase();
    return state.entries.filter((e) => {
      const inCol = col === "all" || e.manufacturer.toLowerCase() === col || e.tags.map(t => t.toLowerCase()).includes(col);
      if (!inCol) return false;
      if (!q) return true;
      const meta = platformLabels.get(e.platform);
      const platformHay = [e.platform, e.system, meta ? meta.label : "", meta ? meta.shortLabel : ""].join(" ");
      const hay = [e.title, e.manufacturer, String(e.year || ""), e.id, e.gameKey, platformHay, ...(e.tags || [])].join(" ").toLowerCase();
      return hay.includes(q);
    });
  }

  function collections() {
    const set = new Set();
    for (const e of state.entries) if (e.manufacturer) set.add(e.manufacturer);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }

  window.Catalog = {
    load,
    loadPlatform,
    loadAll,
    getManifest,
    isPlatformLoaded,
    needsPlatformLoad,
    getAll,
    getById,
    getByKey,
    getPlatform,
    filter,
    collections,
    state,
  };
})();
