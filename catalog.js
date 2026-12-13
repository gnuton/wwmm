(() => {
  "use strict";

  const state = {
    entries: [],
    loaded: false,
    source: null,
    error: null,
  };

  function normalize(raw) {
    const out = {
      id: String(raw.id || "").trim(),
      title: String(raw.title || "Untitled").trim(),
      system: String(raw.system || "mame").toLowerCase(),
      core: String(raw.core || "arcade").toLowerCase(),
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
    // Prefer generated catalog.json (build output). Fallback to sources.allowlist.json for dev.
    const candidates = ["./catalog.json", "./sources.allowlist.json"];
    let lastErr = null;
    for (const url of candidates) {
      try {
        const data = await fetchJson(url);
        const entries = Array.isArray(data) ? data : Array.isArray(data.entries) ? data.entries : [];
        state.entries = entries.map(normalize).filter((e) => e.id && e.title);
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

  function filter(query, collection) {
    const q = String(query || "").trim().toLowerCase();
    const col = String(collection || "all").toLowerCase();
    return state.entries.filter((e) => {
      const inCol = col === "all" || e.manufacturer.toLowerCase() === col || e.tags.map(t => t.toLowerCase()).includes(col);
      if (!inCol) return false;
      if (!q) return true;
      const hay = [e.title, e.manufacturer, String(e.year || ""), e.id, e.system, ...(e.tags || [])].join(" ").toLowerCase();
      return hay.includes(q);
    });
  }

  function collections() {
    const set = new Set();
    for (const e of state.entries) if (e.manufacturer) set.add(e.manufacturer);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }

  window.Catalog = { load, getAll, getById, filter, collections, state };
})();
