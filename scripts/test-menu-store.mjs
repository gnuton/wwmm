import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const menuStoreSource = readFileSync(new URL("../menu-store.js", import.meta.url), "utf8");

function loadMenuStore() {
  const module = { exports: {} };
  const fakeWindow = {};
  new Function("module", "window", menuStoreSource)(module, fakeWindow);
  assert.equal(fakeWindow.MenuStore, module.exports, "window.MenuStore and module.exports must match");
  assert.equal(typeof module.exports.createStore, "function");
  assert.equal(typeof module.exports.getDefaultStorage, "function");

  const browserWindow = {};
  new Function("module", "window", menuStoreSource)(undefined, browserWindow);
  assert.equal(typeof browserWindow.MenuStore.createStore, "function", "browser global must work without module");
  assert.equal(browserWindow.MenuStore.STORAGE_VERSION, module.exports.STORAGE_VERSION);
  assert.equal(browserWindow.MenuStore.STORAGE_KEY, module.exports.STORAGE_KEY);
  return module.exports;
}

const MenuStore = loadMenuStore();
const { STORAGE_VERSION, STORAGE_KEY, createStore, getDefaultStorage } = MenuStore;

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
    has(key) {
      return map.has(key);
    },
  };
}

const validState = {
  version: 1,
  stack: [
    { path: "/", key: "mame" },
    { path: "/mame", key: "C" },
    { path: "/mame/C", key: "mame:contra" },
  ],
  selectedByPath: {
    "/": "mame",
    "/mame": "C",
    "/mame/C": "mame:contra",
  },
};

// 1. Constants and UMD globals.
assert.equal(STORAGE_VERSION, 1);
assert.equal(STORAGE_KEY, "wwwmame.menu.v1");
assert.equal(getDefaultStorage(), null, "Node has no window.localStorage");
assert.equal(createStore(null).read(), null);
assert.equal(createStore(null).write(validState), false);
assert.equal(createStore(null).clear(), false);

// 2. getDefaultStorage returns window.localStorage and never throws.
{
  const local = createMemoryStorage();
  const fakeWindow = { localStorage: local };
  const module = { exports: {} };
  new Function("module", "window", menuStoreSource)(module, fakeWindow);
  assert.equal(module.exports.getDefaultStorage(), local);
  assert.equal(fakeWindow.MenuStore.getDefaultStorage(), local);

  const viaDefault = module.exports.createStore();
  assert.equal(viaDefault.write(validState), true);
  assert.ok(local.has(STORAGE_KEY));
  assert.deepEqual(viaDefault.read(), validState);
  assert.equal(viaDefault.clear(), true);
  assert.equal(local.has(STORAGE_KEY), false);
}
{
  const fakeWindow = {};
  Object.defineProperty(fakeWindow, "localStorage", {
    get() {
      throw new Error("SecurityError: storage disabled");
    },
  });
  const module = { exports: {} };
  new Function("module", "window", menuStoreSource)(module, fakeWindow);
  assert.equal(module.exports.getDefaultStorage(), null);
  const store = module.exports.createStore();
  assert.equal(store.read(), null);
  assert.equal(store.write(validState), false);
  assert.equal(store.clear(), false);
}
{
  const fakeWindow = {};
  const module = { exports: {} };
  new Function("module", "window", menuStoreSource)(module, fakeWindow);
  assert.equal(module.exports.getDefaultStorage(), null);
}

// 3. Default key read/write/clear round trip, plus custom key isolation.
{
  const storage = createMemoryStorage();
  const store = createStore(storage);
  assert.equal(store.read(), null, "missing record reads as null");
  assert.equal(store.write(validState), true);
  assert.ok(storage.has(STORAGE_KEY));
  assert.equal(storage.getItem(STORAGE_KEY), JSON.stringify(validState));
  assert.deepEqual(store.read(), validState);
  assert.equal(store.clear(), true);
  assert.equal(storage.has(STORAGE_KEY), false);
  assert.equal(store.read(), null);
  assert.equal(store.clear(), true, "clearing a missing key is safe");
}
{
  const storage = createMemoryStorage();
  const store = createStore(storage, { key: "wwwmame.menu.custom" });
  assert.equal(store.write(validState), true);
  assert.equal(storage.has(STORAGE_KEY), false);
  assert.ok(storage.has("wwwmame.menu.custom"));
  assert.deepEqual(store.read(), validState);
  const defaultStore = createStore(storage);
  assert.equal(defaultStore.read(), null);
}

// 4. read() returns a normalized deep copy and strips extra fields.
{
  const storage = createMemoryStorage();
  const store = createStore(storage);
  const raw = {
    version: 1,
    extra: "drop me",
    stack: [
      { path: "/", key: null, extra: true },
      { path: "/mame/C", key: "mame:contra", extra: 1 },
    ],
    selectedByPath: {
      "/": null,
      "/mame/C": "mame:contra",
    },
  };
  storage.setItem(STORAGE_KEY, JSON.stringify(raw));
  const read = store.read();
  assert.deepEqual(read, {
    version: 1,
    stack: [
      { path: "/", key: null },
      { path: "/mame/C", key: "mame:contra" },
    ],
    selectedByPath: {
      "/": null,
      "/mame/C": "mame:contra",
    },
  });
  assert.notEqual(read, raw);
  read.stack[0].key = "mutated";
  read.selectedByPath["/mame/C"] = "mutated";
  assert.deepEqual(store.read(), {
    version: 1,
    stack: [
      { path: "/", key: null },
      { path: "/mame/C", key: "mame:contra" },
    ],
    selectedByPath: {
      "/": null,
      "/mame/C": "mame:contra",
    },
  });
}

// 5. write() does not mutate the input state and returns deep-copied data on read.
{
  const storage = createMemoryStorage();
  const store = createStore(storage);
  const state = {
    version: 1,
    stack: [{ path: "/", key: null }],
    selectedByPath: { "/": null },
  };
  const before = JSON.stringify(state);
  const stackRef = state.stack;
  const entryRef = state.stack[0];
  const selectedRef = state.selectedByPath;
  assert.equal(store.write(state), true);
  assert.equal(JSON.stringify(state), before);
  assert.equal(state.stack, stackRef);
  assert.equal(state.stack[0], entryRef);
  assert.equal(state.selectedByPath, selectedRef);
  const read = store.read();
  assert.deepEqual(read, state);
  assert.notEqual(read, state);
  assert.notEqual(read.stack, state.stack);
  assert.notEqual(read.stack[0], state.stack[0]);
  assert.notEqual(read.selectedByPath, state.selectedByPath);
  assert.equal(store.write({ ...state, extra: true }), true);
  assert.equal("extra" in store.read(), false, "write normalizes extra fields away");
}

// 6. write() rejects invalid records without throwing or touching storage.
{
  const storage = createMemoryStorage();
  const store = createStore(storage);
  assert.equal(store.write(validState), true);
  const saved = storage.getItem(STORAGE_KEY);
  const invalidStates = [
    null,
    undefined,
    [],
    "state",
    { version: 2, stack: [{ path: "/", key: null }], selectedByPath: {} },
    { stack: [{ path: "/", key: null }], selectedByPath: {} },
    { version: 1, selectedByPath: {} },
    { version: 1, stack: [], selectedByPath: {} },
    { version: 1, stack: "nope", selectedByPath: {} },
    { version: 1, stack: [null], selectedByPath: {} },
    { version: 1, stack: [{ path: "", key: "mame" }], selectedByPath: {} },
    { version: 1, stack: [{ path: "/", key: 1 }], selectedByPath: {} },
    { version: 1, stack: [{ path: "/", key: "mame" }], selectedByPath: null },
    { version: 1, stack: [{ path: "/", key: "mame" }], selectedByPath: [] },
    { version: 1, stack: [{ path: "/", key: "mame" }], selectedByPath: { "/": 42 } },
    { version: 1, stack: [{ path: "/", key: "mame" }], selectedByPath: { "": "mame" } },
  ];
  for (const state of invalidStates) {
    assert.equal(store.write(state), false);
    assert.equal(storage.getItem(STORAGE_KEY), saved);
  }
  assert.deepEqual(store.read(), validState);
  assert.equal(store.write({ version: 1, stack: [{ path: "/", key: null }], selectedByPath: { "/": null } }), true);
  assert.deepEqual(store.read().stack[0], { path: "/", key: null });
}

// 7. read() ignores missing, corrupt, wrong-version and bad-shape data.
{
  const storage = createMemoryStorage();
  const store = createStore(storage);
  const badValues = [
    "",
    "{not json",
    "null",
    "[]",
    "42",
    JSON.stringify({ version: 2, stack: [{ path: "/", key: "mame" }], selectedByPath: {} }),
    JSON.stringify({ version: 1, stack: [], selectedByPath: {} }),
    JSON.stringify({ version: 1, stack: [{ path: "/", key: 5 }], selectedByPath: {} }),
    JSON.stringify({ version: 1, stack: [{ path: "/", key: "mame" }], selectedByPath: [] }),
    JSON.stringify({ version: 1, stack: [{ path: "/", key: "mame" }], selectedByPath: { "/": false } }),
    JSON.stringify("string"),
  ];
  for (const value of badValues) {
    storage.setItem(STORAGE_KEY, value);
    assert.equal(store.read(), null, `expected null for ${value}`);
  }
  storage.removeItem(STORAGE_KEY);
  assert.equal(store.read(), null);
}

// 8. Storage exceptions (quota/security/read) are swallowed.
{
  const quotaStorage = {
    getItem() {
      throw new Error("SecurityError");
    },
    setItem() {
      const error = new Error("QuotaExceededError");
      error.name = "QuotaExceededError";
      throw error;
    },
    removeItem() {
      throw new Error("blocked");
    },
  };
  const store = createStore(quotaStorage);
  assert.equal(store.read(), null);
  assert.equal(store.write(validState), false);
  assert.equal(store.clear(), false);
}
{
  const calls = [];
  const store = createStore({
    getItem(key) {
      calls.push(["get", key]);
      return JSON.stringify(validState);
    },
    setItem(key, value) {
      calls.push(["set", key, value]);
    },
    removeItem(key) {
      calls.push(["remove", key]);
    },
  });
  assert.deepEqual(store.read(), validState);
  assert.equal(store.write(validState), true);
  assert.equal(store.clear(), true);
  assert.equal(calls[0][0], "get");
  assert.equal(calls[1][0], "set");
  assert.equal(calls[2][0], "remove");
  assert.equal(calls[0][1], STORAGE_KEY);
  assert.equal(calls[1][1], STORAGE_KEY);
  assert.equal(calls[2][1], STORAGE_KEY);
}

// 9. Partial storage objects do not throw.
{
  assert.equal(createStore({}).read(), null);
  assert.equal(createStore({}).write(validState), false);
  assert.equal(createStore({}).clear(), false);
  const getOnly = createStore({ getItem: () => null });
  assert.equal(getOnly.read(), null);
  assert.equal(getOnly.write(validState), false);
  assert.equal(getOnly.clear(), false);
}

console.log("menu-store tests passed");
