(() => {
  "use strict";

  const DB_NAME = "wwwmame.favorites.v1";
  const DB_VERSION = 1;
  const META_STORE = "favorites";
  const ROM_STORE = "roms";
  const DEFAULT_ROM_TYPE = "application/octet-stream";

  function isObject(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
  }

  function cleanText(value) {
    if (value === null || value === undefined) return "";
    return String(value).trim();
  }

  function normalizeMeta(raw) {
    if (!isObject(raw)) return null;
    const gameKey = cleanText(raw.gameKey);
    if (!gameKey) return null;
    const rawSize = Number(raw.size);
    const rawSavedAt = Number(raw.savedAt);
    return {
      gameKey,
      title: cleanText(raw.title) || gameKey,
      romFileName: cleanText(raw.romFileName),
      size: Number.isFinite(rawSize) ? Math.max(0, Math.trunc(rawSize)) : 0,
      type: cleanText(raw.type),
      savedAt: Number.isFinite(rawSavedAt) ? rawSavedAt : 0,
    };
  }

  function formatBytes(bytes) {
    const value = Number(bytes);
    if (!Number.isFinite(value) || value < 0) return "";
    if (value < 1024) return `${Math.round(value)} B`;
    const units = ["KB", "MB", "GB", "TB"];
    let scaled = value;
    let unitIndex = -1;
    do {
      scaled /= 1024;
      unitIndex += 1;
    } while (scaled >= 1024 && unitIndex < units.length - 1);
    const rounded = scaled >= 100 ? Math.round(scaled) : Math.round(scaled * 10) / 10;
    return `${rounded} ${units[unitIndex]}`;
  }

  function isQuotaExceededError(error) {
    if (!error) return false;
    if (error.name === "QuotaExceededError") return true;
    return error.code === 22 || error.code === 1014;
  }

  function getDefaultIndexedDB() {
    try {
      if (typeof window === "undefined" || !window) return null;
      return window.indexedDB || null;
    } catch (_) {
      return null;
    }
  }

  function openDatabase(indexedDB, dbName, version) {
    return new Promise((resolve, reject) => {
      let request;
      try {
        request = indexedDB.open(dbName, version);
      } catch (error) {
        reject(error);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(META_STORE)) {
          db.createObjectStore(META_STORE, { keyPath: "gameKey" });
        }
        if (!db.objectStoreNames.contains(ROM_STORE)) {
          db.createObjectStore(ROM_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("IndexedDB open failed"));
      request.onblocked = () => reject(new Error("IndexedDB open blocked"));
    });
  }

  function createStore(options) {
    const opts = isObject(options) ? options : {};
    const idb = opts.indexedDB !== undefined ? opts.indexedDB : getDefaultIndexedDB();
    const dbName = typeof opts.dbName === "string" && opts.dbName ? opts.dbName : DB_NAME;
    const version = Number.isInteger(opts.version) && opts.version > 0 ? opts.version : DB_VERSION;
    let dbPromise = null;

    function isSupported() {
      return !!idb && typeof idb.open === "function";
    }

    function open() {
      if (!isSupported()) return Promise.reject(new Error("IndexedDB is unavailable"));
      if (!dbPromise) {
        dbPromise = openDatabase(idb, dbName, version).catch((error) => {
          dbPromise = null;
          throw error;
        });
      }
      return dbPromise;
    }

    function runTransaction(storeNames, mode, work) {
      return open().then((db) => new Promise((resolve, reject) => {
        let tx;
        try {
          tx = db.transaction(storeNames, mode);
        } catch (error) {
          reject(error);
          return;
        }
        let result;
        let settled = false;
        const fail = (error) => {
          if (settled) return;
          settled = true;
          reject(error || new Error("IndexedDB transaction failed"));
        };
        tx.oncomplete = () => {
          if (settled) return;
          settled = true;
          resolve(result);
        };
        tx.onerror = () => fail(tx.error || new Error("IndexedDB transaction failed"));
        tx.onabort = () => fail(tx.error || new Error("IndexedDB transaction aborted"));
        try {
          work(tx, (value) => { result = value; });
        } catch (error) {
          try { tx.abort(); } catch (_) { /* ignore */ }
          fail(error);
        }
      }));
    }

    function normalizeKey(gameKey) {
      const key = cleanText(gameKey);
      if (!key) throw new Error("Favorite gameKey is required");
      return key;
    }

    async function list() {
      const records = await runTransaction([META_STORE], "readonly", (tx, setResult) => {
        const request = tx.objectStore(META_STORE).getAll();
        request.onsuccess = () => setResult(request.result || []);
      });
      return (Array.isArray(records) ? records : [])
        .map(normalizeMeta)
        .filter(Boolean)
        .sort((a, b) => (b.savedAt - a.savedAt) || a.title.localeCompare(b.title));
    }

    async function getMeta(gameKey) {
      const key = normalizeKey(gameKey);
      const record = await runTransaction([META_STORE], "readonly", (tx, setResult) => {
        const request = tx.objectStore(META_STORE).get(key);
        request.onsuccess = () => setResult(request.result || null);
      });
      return normalizeMeta(record);
    }

    async function getRom(gameKey) {
      const key = normalizeKey(gameKey);
      const record = await runTransaction([ROM_STORE], "readonly", (tx, setResult) => {
        const request = tx.objectStore(ROM_STORE).get(key);
        request.onsuccess = () => setResult(request.result || null);
      });
      return record || null;
    }

    async function get(gameKey) {
      const key = normalizeKey(gameKey);
      const record = await runTransaction([META_STORE, ROM_STORE], "readonly", (tx, setResult) => {
        const pair = { meta: null, blob: null };
        const metaRequest = tx.objectStore(META_STORE).get(key);
        metaRequest.onsuccess = () => { pair.meta = normalizeMeta(metaRequest.result); };
        const romRequest = tx.objectStore(ROM_STORE).get(key);
        romRequest.onsuccess = () => { pair.blob = romRequest.result || null; };
        setResult(pair);
      });
      return record;
    }

    async function put(gameKey, blob, meta) {
      const key = normalizeKey(gameKey);
      if (!blob || typeof blob !== "object" || typeof blob.size !== "number") {
        throw new Error("A ROM Blob is required to save a favorite");
      }
      const normalized = normalizeMeta({
        ...(isObject(meta) ? meta : {}),
        gameKey: key,
        size: blob.size,
        type: (isObject(meta) && cleanText(meta.type)) || cleanText(blob.type),
        savedAt: (isObject(meta) && Number.isFinite(Number(meta.savedAt)) && Number(meta.savedAt) > 0)
          ? Number(meta.savedAt)
          : Date.now(),
      });
      if (!normalized) throw new Error("Could not create favorite metadata");
      await runTransaction([META_STORE, ROM_STORE], "readwrite", (tx) => {
        tx.objectStore(META_STORE).put(normalized);
        tx.objectStore(ROM_STORE).put(blob, key);
      });
      return normalized;
    }

    async function remove(gameKey) {
      const key = normalizeKey(gameKey);
      await runTransaction([META_STORE, ROM_STORE], "readwrite", (tx) => {
        tx.objectStore(META_STORE).delete(key);
        tx.objectStore(ROM_STORE).delete(key);
      });
      return true;
    }

    async function clear() {
      await runTransaction([META_STORE, ROM_STORE], "readwrite", (tx) => {
        tx.objectStore(META_STORE).clear();
        tx.objectStore(ROM_STORE).clear();
      });
      return true;
    }

    return {
      isSupported,
      open,
      list,
      getMeta,
      getRom,
      get,
      put,
      remove,
      clear,
    };
  }

  async function downloadRom(url, options) {
    const opts = isObject(options) ? options : {};
    const fetchImpl = typeof opts.fetchImpl === "function"
      ? opts.fetchImpl
      : (typeof fetch === "function" ? fetch : null);
    if (!fetchImpl) throw new Error("fetch() is unavailable");
    const onProgress = typeof opts.onProgress === "function" ? opts.onProgress : null;
    const target = cleanText(url);
    if (!target) throw new Error("ROM URL is required");

    const requestOptions = { method: "GET", cache: "no-store" };
    if (opts.signal) requestOptions.signal = opts.signal;
    const response = await fetchImpl(target, requestOptions);
    if (!response || response.ok === false) {
      const status = response && response.status !== undefined ? response.status : "unknown";
      throw new Error(`HTTP ${status}`);
    }

    const headerLength = response.headers && typeof response.headers.get === "function"
      ? response.headers.get("content-length")
      : null;
    const parsedLength = headerLength === null || headerLength === "" ? NaN : Number(headerLength);
    const total = Number.isFinite(parsedLength) && parsedLength >= 0 ? parsedLength : 0;
    const report = (loaded) => {
      if (!onProgress) return;
      try {
        onProgress({
          loaded,
          total,
          ratio: total > 0 ? Math.min(1, loaded / total) : null,
        });
      } catch (_) { /* ignore progress callback errors */ }
    };
    const contentType = response.headers && typeof response.headers.get === "function"
      ? cleanText(response.headers.get("content-type"))
      : "";

    const body = response.body;
    if (body && typeof body.getReader === "function") {
      const reader = body.getReader();
      const chunks = [];
      let loaded = 0;
      report(0);
      while (true) {
        const step = await reader.read();
        if (step.done) break;
        const value = step.value;
        if (value && typeof value.byteLength === "number") {
          chunks.push(value);
          loaded += value.byteLength;
          report(loaded);
        }
      }
      const blob = new Blob(chunks, { type: contentType || DEFAULT_ROM_TYPE });
      if (blob.size !== loaded && total > 0) report(blob.size);
      return blob;
    }

    let blob;
    if (typeof response.blob === "function") {
      blob = await response.blob();
    } else if (typeof response.arrayBuffer === "function") {
      blob = new Blob([await response.arrayBuffer()], { type: contentType || DEFAULT_ROM_TYPE });
    } else {
      throw new Error("ROM response could not be read");
    }
    if (contentType && !blob.type) {
      blob = new Blob([blob], { type: contentType });
    }
    report(blob.size);
    return blob;
  }

  async function requestPersistentStorage(storageManager) {
    const manager = storageManager !== undefined
      ? storageManager
      : (typeof navigator !== "undefined" && navigator.storage ? navigator.storage : null);
    if (!manager || typeof manager.persist !== "function") return false;
    try {
      return !!(await manager.persist());
    } catch (_) {
      return false;
    }
  }

  const Favorites = {
    DB_NAME,
    DB_VERSION,
    META_STORE,
    ROM_STORE,
    normalizeMeta,
    formatBytes,
    isQuotaExceededError,
    createStore,
    downloadRom,
    requestPersistentStorage,
  };

  if (typeof window !== "undefined") window.Favorites = Favorites;
  if (typeof module !== "undefined" && module.exports) module.exports = Favorites;
})();
