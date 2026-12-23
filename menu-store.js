(() => {
  "use strict";

  const STORAGE_VERSION = 1;
  const STORAGE_KEY = "wwwmame.menu.v1";

  function isObject(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
  }

  function isKey(value) {
    return value === null || typeof value === "string";
  }

  function normalizeRecord(raw) {
    if (!isObject(raw)) return null;
    if (raw.version !== STORAGE_VERSION) return null;
    if (!Array.isArray(raw.stack) || raw.stack.length === 0) return null;
    const stack = [];
    for (const entry of raw.stack) {
      if (!isObject(entry)) return null;
      if (typeof entry.path !== "string" || entry.path.length === 0) return null;
      if (!isKey(entry.key)) return null;
      stack.push({ path: entry.path, key: entry.key });
    }
    if (!isObject(raw.selectedByPath)) return null;
    const selectedByPath = {};
    for (const path of Object.keys(raw.selectedByPath)) {
      if (path.length === 0) return null;
      const key = raw.selectedByPath[path];
      if (!isKey(key)) return null;
      Object.defineProperty(selectedByPath, path, {
        value: key,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return {
      version: STORAGE_VERSION,
      stack,
      selectedByPath,
    };
  }

  function getDefaultStorage() {
    try {
      if (typeof window === "undefined" || !window) return null;
      return window.localStorage || null;
    } catch (error) {
      return null;
    }
  }

  function createStore(storage, options) {
    const opts = options && typeof options === "object" ? options : {};
    const target = storage === undefined ? getDefaultStorage() : storage;
    const key = typeof opts.key === "string" && opts.key.length > 0 ? opts.key : STORAGE_KEY;

    function read() {
      try {
        if (!target || typeof target.getItem !== "function") return null;
        const raw = target.getItem(key);
        if (typeof raw !== "string" || raw === "") return null;
        let parsed;
        try {
          parsed = JSON.parse(raw);
        } catch (error) {
          return null;
        }
        return normalizeRecord(parsed);
      } catch (error) {
        return null;
      }
    }

    function write(state) {
      try {
        const normalized = normalizeRecord(state);
        if (!normalized) return false;
        if (!target || typeof target.setItem !== "function") return false;
        const serialized = JSON.stringify(normalized);
        target.setItem(key, serialized);
        return true;
      } catch (error) {
        return false;
      }
    }

    function clear() {
      try {
        if (!target || typeof target.removeItem !== "function") return false;
        target.removeItem(key);
        return true;
      } catch (error) {
        return false;
      }
    }

    return { read, write, clear };
  }

  const MenuStore = {
    STORAGE_VERSION,
    STORAGE_KEY,
    createStore,
    getDefaultStorage,
  };

  if (typeof window !== "undefined") window.MenuStore = MenuStore;
  if (typeof module !== "undefined" && module.exports) module.exports = MenuStore;
})();
