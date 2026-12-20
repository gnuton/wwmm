(() => {
  "use strict";

  const state = {
    entries: [],
    loaded: false,
    source: null,
    error: null,
    registry: null,
  };

  let platformLabels = new Map();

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

  async function load() {
    state.error = null;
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
    // Prefer generated catalog.json (build output). Fallback to sources.allowlist.json for dev.
    const candidates = ["./catalog.json", "./sources.allowlist.json"];
    let lastErr = null;
    for (const url of candidates) {
      try {
        const data = await fetchJson(url);
        const entries = Array.isArray(data) ? data : Array.isArray(data.entries) ? data.entries : [];
        state.entries = entries.map((raw) => normalize(raw, registry)).filter(Boolean);
        state.loaded = true;
        state.source = url;
        return state.entries;
      } catch (e) {
        lastErr = e;
      }
    }
    state.loaded = true;
    state.entries = [];
    state.error = lastErr ? String(lastErr.message || lastErr) : "Catalog not found";
    throw lastErr || new Error(state.error);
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

  window.Catalog = { load, getAll, getById, getByKey, getPlatform, filter, collections, state };
})();
