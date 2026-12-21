import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const favoritesSource = readFileSync(new URL("../favorites.js", import.meta.url), "utf8");

function loadFavorites() {
  const module = { exports: {} };
  const fakeWindow = {};
  new Function("module", "window", favoritesSource)(module, fakeWindow);
  assert.equal(fakeWindow.Favorites, module.exports, "window.Favorites and module.exports must match");
  assert.equal(typeof module.exports.createStore, "function");
  assert.equal(typeof module.exports.downloadRom, "function");

  const browserWindow = {};
  new Function("module", "window", favoritesSource)(undefined, browserWindow);
  assert.equal(typeof browserWindow.Favorites.createStore, "function", "browser global must work without module");
  assert.equal(browserWindow.Favorites.DB_NAME, module.exports.DB_NAME);
  return module.exports;
}

const Favorites = loadFavorites();
const {
  normalizeMeta,
  formatBytes,
  isQuotaExceededError,
  createStore,
  downloadRom,
  requestPersistentStorage,
} = Favorites;

// 1. Metadata normalization.
assert.equal(normalizeMeta(null), null);
assert.equal(normalizeMeta({}), null);
assert.equal(normalizeMeta({ gameKey: "   " }), null);
assert.deepEqual(
  normalizeMeta({ gameKey: " mame:contra ", title: "  Contra ", size: "12.9", savedAt: "1234" }),
  {
    gameKey: "mame:contra",
    title: "Contra",
    romFileName: "",
    size: 12,
    type: "",
    savedAt: 1234,
  },
);
assert.deepEqual(
  normalizeMeta({ gameKey: "mame:contra" }),
  { gameKey: "mame:contra", title: "mame:contra", romFileName: "", size: 0, type: "", savedAt: 0 },
);

// 2. Byte formatting.
assert.equal(formatBytes(-1), "");
assert.equal(formatBytes("nope"), "");
assert.equal(formatBytes(0), "0 B");
assert.equal(formatBytes(1023), "1023 B");
assert.equal(formatBytes(1024), "1 KB");
assert.equal(formatBytes(1536), "1.5 KB");
assert.equal(formatBytes(10 * 1024 * 1024), "10 MB");
assert.equal(formatBytes(150 * 1024 * 1024), "150 MB");

// 3. Quota error detection.
assert.equal(isQuotaExceededError({ name: "QuotaExceededError" }), true);
assert.equal(isQuotaExceededError({ code: 22 }), true);
assert.equal(isQuotaExceededError({ code: 1014 }), true);
assert.equal(isQuotaExceededError(new Error("other")), false);
assert.equal(isQuotaExceededError(null), false);

// 4. IndexedDB store round-trip using a small in-memory IndexedDB fake.
class FakeDatabase {
  constructor() {
    this.stores = new Map();
    this.objectStoreNames = { contains: (name) => this.stores.has(name) };
  }
  createObjectStore(name, options = {}) {
    const store = { name, keyPath: options.keyPath || null, data: new Map() };
    this.stores.set(name, store);
    return store;
  }
  transaction(names, mode) {
    const list = Array.isArray(names) ? names : [names];
    const tx = { mode, error: null, oncomplete: null, onerror: null, onabort: null };
    let pending = 0;
    let completed = false;
    const maybeComplete = () => {
      if (pending !== 0 || completed) return;
      completed = true;
      queueMicrotask(() => {
        if (typeof tx.oncomplete === "function") tx.oncomplete({ target: tx });
      });
    };
    const request = (fn) => {
      pending += 1;
      const req = {};
      queueMicrotask(() => {
        try {
          req.result = fn();
          if (typeof req.onsuccess === "function") req.onsuccess({ target: req });
        } catch (error) {
          tx.error = error;
          if (typeof tx.onerror === "function") tx.onerror({ target: tx });
        }
        pending -= 1;
        maybeComplete();
      });
      return req;
    };
    tx.objectStore = (name) => {
      const store = this.stores.get(name);
      if (!store) throw new Error(`missing store ${name}`);
      return {
        getAll: () => request(() => Array.from(store.data.values())),
        get: (key) => request(() => store.data.get(key)),
        put: (value, key) => request(() => {
          const storeKey = store.keyPath ? value[store.keyPath] : key;
          store.data.set(storeKey, value);
          return storeKey;
        }),
        delete: (key) => request(() => { store.data.delete(key); }),
        clear: () => request(() => { store.data.clear(); }),
      };
    };
    queueMicrotask(maybeComplete);
    return tx;
  }
}

function createFakeIndexedDB() {
  const dbs = new Map();
  return {
    open(name, version) {
      const req = {};
      queueMicrotask(() => {
        let db = dbs.get(name);
        if (!db) {
          db = new FakeDatabase();
          db.version = version;
          dbs.set(name, db);
          req.result = db;
          if (typeof req.onupgradeneeded === "function") req.onupgradeneeded({ target: req });
        } else {
          req.result = db;
        }
        if (typeof req.onsuccess === "function") req.onsuccess({ target: req });
      });
      return req;
    },
  };
}

const unsupported = createStore({ indexedDB: null });
assert.equal(unsupported.isSupported(), false);
await assert.rejects(() => unsupported.list(), /IndexedDB is unavailable/);

const fakeIndexedDB = createFakeIndexedDB();
const store = createStore({ indexedDB: fakeIndexedDB });
assert.equal(store.isSupported(), true);
assert.deepEqual(await store.list(), []);

const romA = new Blob(["abc"], { type: "application/zip" });
const romB = new Blob(["hello world"], { type: "application/x-7z-compressed" });
const metaA = await store.put("mame:contra", romA, {
  title: "Contra",
  romFileName: "contra.zip",
  savedAt: 1000,
});
const metaB = await store.put("nes:contra", romB, {
  title: "Contra NES",
  romFileName: "contra.nes",
  savedAt: 2000,
});
assert.equal(metaA.size, 3);
assert.equal(metaA.type, "application/zip");
assert.equal(metaA.savedAt, 1000);
assert.equal(metaB.size, 11);
assert.equal(metaB.romFileName, "contra.nes");

const listed = await store.list();
assert.deepEqual(listed.map((item) => item.gameKey), ["nes:contra", "mame:contra"]);
assert.equal((await store.getMeta("mame:contra")).title, "Contra");
assert.equal((await store.getRom("mame:contra")).size, 3);
const full = await store.get("nes:contra");
assert.equal(full.meta.title, "Contra NES");
assert.equal(full.blob.size, 11);
assert.equal(await store.getRom("missing:game"), null);
assert.equal(await store.getMeta("missing:game"), null);

await store.remove("mame:contra");
assert.equal(await store.getRom("mame:contra"), null);
assert.equal(await store.getMeta("mame:contra"), null);
assert.equal((await store.list()).length, 1);
await store.clear();
assert.deepEqual(await store.list(), []);
assert.equal(await store.getRom("nes:contra"), null);
await assert.rejects(() => store.put("", romA, { title: "bad" }), /gameKey is required/);
await assert.rejects(() => store.put("mame:x", null, { title: "bad" }), /Blob is required/);

// 5. Download with progress, content type, and HTTP error handling.
{
  const progress = [];
  const calls = [];
  const bytes = new Uint8Array([1, 2, 3, 4, 5, 6]);
  const fakeFetch = async (url, options) => {
    calls.push({ url, options });
    return new Response(bytes, {
      status: 200,
      headers: { "content-length": "6", "content-type": "application/zip" },
    });
  };
  const blob = await downloadRom("https://example.test/rom.zip", {
    fetchImpl: fakeFetch,
    onProgress: (p) => progress.push(p),
  });
  assert.equal(blob.size, 6);
  assert.equal(blob.type, "application/zip");
  assert.equal(calls[0].url, "https://example.test/rom.zip");
  assert.equal(calls[0].options.method, "GET");
  assert.equal(calls[0].options.cache, "no-store");
  assert.ok(progress.length >= 2);
  assert.equal(progress[0].loaded, 0);
  assert.equal(progress[0].total, 6);
  assert.equal(progress[0].ratio, 0);
  assert.equal(progress[progress.length - 1].loaded, 6);
  assert.equal(progress[progress.length - 1].ratio, 1);

  await assert.rejects(
    () => downloadRom("https://example.test/missing.zip", {
      fetchImpl: async () => new Response("nope", { status: 404 }),
    }),
    /HTTP 404/,
  );
  await assert.rejects(() => downloadRom("", { fetchImpl: fakeFetch }), /ROM URL is required/);

  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    () => downloadRom("https://example.test/aborted.zip", {
      signal: controller.signal,
      fetchImpl: async (_url, options) => {
        assert.equal(options.signal, controller.signal);
        const error = new Error("Aborted");
        error.name = "AbortError";
        throw error;
      },
    }),
    (error) => error && error.name === "AbortError",
  );
}

// 6. Fallback when response has no streaming body.
{
  const progress = [];
  const blob = await downloadRom("https://example.test/blob.zip", {
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      headers: { get: () => null },
      blob: async () => new Blob(["data"], { type: "application/octet-stream" }),
    }),
    onProgress: (p) => progress.push(p),
  });
  assert.equal(blob.size, 4);
  assert.equal(progress.length, 1);
  assert.equal(progress[0].loaded, 4);
  assert.equal(progress[0].total, 0);
  assert.equal(progress[0].ratio, null);
}

// 7. Persistent storage helper never throws.
assert.equal(await requestPersistentStorage(null), false);
assert.equal(await requestPersistentStorage({ persist: async () => true }), true);
assert.equal(await requestPersistentStorage({ persist: async () => false }), false);
assert.equal(await requestPersistentStorage({ persist: async () => { throw new Error("denied"); } }), false);

console.log("favorites tests passed");
