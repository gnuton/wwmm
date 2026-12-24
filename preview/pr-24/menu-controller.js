(() => {
  "use strict";

  const ROOT_PATH = "/";
  const SEARCH_PATH = "search";
  const DEFAULT_HOP_PAGE = 5;
  const DEFAULT_SEARCH_LIMIT = 250;

  function isObject(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
  }

  function toRawQuery(value) {
    if (value === null || value === undefined) return "";
    return String(value);
  }

  function toInteger(value, fallback) {
    if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
    return Math.trunc(value);
  }

  function wrapIndex(index, delta, length) {
    if (length <= 0) return -1;
    return ((index + delta) % length + length) % length;
  }

  function createMenuController(options) {
    const opts = options && typeof options === "object" ? options : {};
    const model = opts.model;
    if (!model || typeof model.getWheel !== "function" || typeof model.search !== "function") {
      throw new TypeError("createMenuController requires a menu model with getWheel() and search()");
    }

    const store = opts.store || null;
    const onChange = typeof opts.onChange === "function" ? opts.onChange : null;
    const onLaunch = typeof opts.onLaunch === "function" ? opts.onLaunch : null;
    const onSearchChange = typeof opts.onSearchChange === "function" ? opts.onSearchChange : null;
    const hopPage = Math.max(0, toInteger(opts.hopPage, DEFAULT_HOP_PAGE));
    const searchLimit = Math.max(0, toInteger(opts.searchLimit, DEFAULT_SEARCH_LIMIT));

    let stack = [];
    let selectedByPath = {};
    let query = "";
    let searchResults = [];
    let searchSelectedKey = null;
    let searchTotal = 0;
    let searchTruncated = false;
    let transition = "init";
    let direction = 0;
    let startEffect = null;

    function getWheel(path) {
      if (typeof path !== "string" || path === "") return null;
      const wheel = model.getWheel(path);
      if (wheel) return wheel;
      if (path === ROOT_PATH && typeof model.getRoot === "function") {
        return model.getRoot() || null;
      }
      return null;
    }

    function wheelItems(wheel) {
      return wheel && Array.isArray(wheel.items) ? wheel.items : [];
    }

    function indexOfKey(wheel, key) {
      const items = wheelItems(wheel);
      if (typeof key !== "string") return -1;
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item && item.key === key) return i;
      }
      return -1;
    }

    function isValidKey(wheel, key) {
      if (!wheel) return false;
      const items = wheelItems(wheel);
      if (key === null) return items.length === 0;
      if (typeof key !== "string") return false;
      return indexOfKey(wheel, key) >= 0;
    }

    function firstKey(wheel) {
      const items = wheelItems(wheel);
      if (items.length === 0) return null;
      const first = items[0];
      return first && typeof first.key === "string" ? first.key : null;
    }

    function validCandidate(wheel, candidates) {
      if (!wheel) return { found: false, key: null };
      for (const candidate of candidates) {
        if (isValidKey(wheel, candidate)) return { found: true, key: candidate };
      }
      return { found: false, key: null };
    }

    function selectForWheel(wheel, candidates) {
      const valid = validCandidate(wheel, candidates);
      if (valid.found) return valid.key;
      return firstKey(wheel);
    }

    function setSelected(path, key) {
      selectedByPath[path] = key === null || typeof key === "string" ? key : null;
    }

    function findItem(wheel, key) {
      const index = indexOfKey(wheel, key);
      if (index < 0) return null;
      return wheelItems(wheel)[index] || null;
    }

    function currentEntry() {
      return stack[stack.length - 1];
    }

    function isSearching() {
      return query.trim() !== "";
    }

    function visibleWheel() {
      if (isSearching()) {
        return {
          path: SEARCH_PATH,
          level: "search",
          eyebrow: "Search",
          title: "Search results",
          items: searchResults,
          query,
          gameCount: searchTotal,
          total: searchTotal,
          truncated: searchTruncated,
        };
      }
      const entry = currentEntry();
      return entry ? getWheel(entry.path) : null;
    }

    function visibleSelectedKey() {
      if (isSearching()) return searchSelectedKey;
      const entry = currentEntry();
      return entry ? entry.key : null;
    }

    function hiddenSelectedByPath(raw) {
      const out = {};
      if (!isObject(raw)) return out;
      for (const path of Object.keys(raw)) {
        if (typeof path !== "string" || path === "") continue;
        const wheel = getWheel(path);
        if (!wheel) continue;
        const key = raw[path];
        if (isValidKey(wheel, key)) setSelectionOn(out, path, key);
      }
      return out;
    }

    function setSelectionOn(target, path, key) {
      Object.defineProperty(target, path, {
        value: key,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }

    function initialize() {
      let saved = null;
      if (store && typeof store.read === "function") {
        try {
          saved = store.read();
        } catch (error) {
          saved = null;
        }
      }
      if (!isObject(saved) || saved.version !== 1 || !Array.isArray(saved.stack)) saved = null;

      const rootWheel = getWheel(ROOT_PATH);
      const savedSelected = saved ? hiddenSelectedByPath(saved.selectedByPath) : {};
      selectedByPath = {};
      for (const path of Object.keys(savedSelected)) {
        setSelected(path, savedSelected[path]);
      }

      const savedStack = saved && Array.isArray(saved.stack) ? saved.stack : [];
      const savedRootEntry = savedStack.length > 0 && isObject(savedStack[0]) && savedStack[0].path === ROOT_PATH
        ? savedStack[0]
        : null;
      const rootCandidates = [];
      if (savedRootEntry) rootCandidates.push(savedRootEntry.key);
      rootCandidates.push(selectedByPath[ROOT_PATH]);
      const rootValid = validCandidate(rootWheel, rootCandidates);
      const rootKey = rootValid.found ? rootValid.key : firstKey(rootWheel);
      stack = [{ path: ROOT_PATH, key: rootKey, explicit: rootValid.found }];
      setSelected(ROOT_PATH, rootKey);

      let canWalk = !!savedRootEntry;
      for (let i = 1; canWalk && i < savedStack.length; i += 1) {
        const rawEntry = savedStack[i];
        if (!isObject(rawEntry) || typeof rawEntry.path !== "string" || rawEntry.path === "") break;
        const childPath = rawEntry.path;
        const childWheel = getWheel(childPath);
        if (!childWheel) break;

        const parent = stack[stack.length - 1];
        const parentWheel = getWheel(parent.path);
        if (!parentWheel) break;
        const parentItems = wheelItems(parentWheel);
        let reachItem = null;
        for (const item of parentItems) {
          if (item && item.targetPath === childPath) {
            reachItem = item;
            break;
          }
        }
        if (!reachItem) break;

        if (parent.key !== reachItem.key) {
          if (parent.explicit) break;
          parent.key = reachItem.key;
          setSelected(parent.path, parent.key);
          parent.explicit = true;
        }

        const childCandidates = [rawEntry.key];
        if (Object.prototype.hasOwnProperty.call(selectedByPath, childPath)) {
          childCandidates.push(selectedByPath[childPath]);
        }
        const childValid = validCandidate(childWheel, childCandidates);
        const childKey = childValid.found ? childValid.key : firstKey(childWheel);
        stack.push({ path: childPath, key: childKey, explicit: childValid.found });
        setSelected(childPath, childKey);
      }

      for (const entry of stack) delete entry.explicit;

      if (!savedRootEntry && opts.startSinglePlatform === true && stack.length === 1) {
        const platformItems = wheelItems(rootWheel).filter((item) => {
          if (!item || item.kind !== "category" || typeof item.targetPath !== "string") return false;
          const targetWheel = getWheel(item.targetPath);
          return !!(targetWheel && targetWheel.level === "letter");
        });
        if (platformItems.length === 1) {
          const platformItem = platformItems[0];
          const targetWheel = getWheel(platformItem.targetPath);
          const landingKey = targetWheel
            ? (isValidKey(targetWheel, "A") ? "A" : firstKey(targetWheel))
            : null;
          if (landingKey !== null) {
            stack[0].key = platformItem.key;
            setSelected(ROOT_PATH, platformItem.key);
            stack.push({ path: platformItem.targetPath, key: landingKey });
            setSelected(platformItem.targetPath, landingKey);
            persist();
            startEffect = "letter-intro";
          }
        }
      }
    }

    function buildRecord() {
      const recordSelected = {};
      for (const path of Object.keys(selectedByPath)) {
        const key = selectedByPath[path];
        if (key === null || typeof key === "string") setSelectionOn(recordSelected, path, key);
      }
      return {
        version: 1,
        stack: stack.map((entry) => ({ path: entry.path, key: entry.key })),
        selectedByPath: recordSelected,
      };
    }

    function persist() {
      if (!store || typeof store.write !== "function") return false;
      try {
        return store.write(buildRecord()) !== false;
      } catch (error) {
        return false;
      }
    }

    function buildCrumbs() {
      const crumbs = [{ path: ROOT_PATH, label: "Platforms" }];
      for (let i = 1; i < stack.length; i += 1) {
        const parentEntry = stack[i - 1];
        const parentWheel = getWheel(parentEntry.path);
        const parentItem = findItem(parentWheel, parentEntry.key);
        let label = parentItem && typeof parentItem.label === "string" ? parentItem.label : "";
        if (!label && parentWheel && typeof parentWheel.eyebrow === "string") {
          label = parentWheel.eyebrow;
        }
        if (!label) label = stack[i].path;
        crumbs.push({ path: stack[i].path, label });
      }
      if (isSearching()) {
        crumbs.push({ path: null, label: `Search: "${query.trim()}"` });
      }
      return crumbs;
    }

    function getSnapshot() {
      const wheel = visibleWheel();
      const items = wheelItems(wheel);
      const selectedKey = visibleSelectedKey();
      let selectedIndex = -1;
      if (wheel && typeof selectedKey === "string") {
        selectedIndex = indexOfKey(wheel, selectedKey);
      }
      const selectedItem = selectedIndex >= 0 ? items[selectedIndex] || null : null;
      const searchMode = isSearching();
      const visiblePath = wheel && typeof wheel.path === "string" ? wheel.path : ROOT_PATH;
      const visibleLevel = wheel && typeof wheel.level === "string" ? wheel.level : "platform";
      return {
        transition,
        direction,
        startEffect,
        wheel,
        wheelPath: visiblePath,
        level: visibleLevel,
        items,
        count: items.length,
        selectedIndex,
        selectedKey: selectedItem ? selectedItem.key : null,
        selectedItem,
        isSearch: searchMode,
        searching: searchMode,
        query,
        searchTotal: searchMode ? searchTotal : 0,
        searchTruncated: searchMode ? searchTruncated : false,
        breadcrumb: buildCrumbs(),
        canGoBack: searchMode || stack.length > 1,
        stackDepth: stack.length,
      };
    }

    function emit(nextTransition, nextDirection) {
      transition = nextTransition;
      direction = nextDirection === 1 ? 1 : (nextDirection === -1 ? -1 : 0);
      startEffect = null;
      if (onChange) onChange(getSnapshot());
    }

    function normalizeCurrentEntry() {
      const entry = currentEntry();
      if (!entry) return;
      const wheel = getWheel(entry.path);
      if (!wheel) return;
      if (!isValidKey(wheel, entry.key)) {
        entry.key = firstKey(wheel);
        setSelected(entry.path, entry.key);
      }
    }

    function moveVisible(steps, pageStep) {
      const wheel = visibleWheel();
      const items = wheelItems(wheel);
      if (items.length === 0) return false;
      const delta = toInteger(steps, 0);
      if (delta === 0) return false;
      const currentKey = visibleSelectedKey();
      let currentIndex = indexOfKey(wheel, currentKey);
      if (currentIndex < 0) currentIndex = 0;
      const nextIndex = wrapIndex(currentIndex, delta, items.length);
      if (nextIndex === currentIndex) return false;
      const nextItem = items[nextIndex];
      if (!nextItem || typeof nextItem.key !== "string") return false;
      return applySelection(nextItem.key, pageStep ? "hop" : "move", delta > 0 ? 1 : -1);
    }

    function applySelection(key, nextTransition, nextDirection) {
      if (isSearching()) {
        if (searchSelectedKey === key) return false;
        searchSelectedKey = key;
        emit(nextTransition, nextDirection);
        return true;
      }
      const entry = currentEntry();
      if (!entry) return false;
      if (entry.key === key) return false;
      entry.key = key;
      setSelected(entry.path, key);
      persist();
      emit(nextTransition, nextDirection);
      return true;
    }

    function move(delta) {
      return moveVisible(delta, false);
    }

    function moveBy(steps) {
      return moveVisible(steps, false);
    }

    function selectKey(key, preferredDirection) {
      const wheel = visibleWheel();
      if (!wheel || typeof key !== "string") return false;
      const items = wheelItems(wheel);
      const targetIndex = indexOfKey(wheel, key);
      if (targetIndex < 0) return false;
      const currentIndex = Math.max(0, indexOfKey(wheel, visibleSelectedKey()));
      const length = items.length;
      const preferred = preferredDirection === 1 || preferredDirection === -1 ? preferredDirection : 0;
      let keyDirection = 0;
      if (preferred !== 0 && length > 1 && targetIndex !== currentIndex) {
        const expected = items[wrapIndex(currentIndex, preferred, length)];
        if (expected && expected.key === key) keyDirection = preferred;
      }
      if (keyDirection === 0) {
        const forward = (targetIndex - currentIndex + length) % length;
        const backward = (currentIndex - targetIndex + length) % length;
        keyDirection = forward <= backward ? 1 : -1;
      }
      return applySelection(key, "move", keyDirection);
    }

    function hop(direction) {
      const dir = toInteger(direction, 0);
      if (dir === 0) return false;
      const sign = dir < 0 ? -1 : 1;
      const wheel = visibleWheel();
      if (!wheel) return false;
      const items = wheelItems(wheel);
      if (items.length === 0) return false;

      if (!isSearching() && wheel.level === "game" && stack.length >= 2) {
        const gameEntry = currentEntry();
        const letterEntry = stack[stack.length - 2];
        const letterWheel = getWheel(letterEntry.path);
        if (!letterWheel || letterWheel.level !== "letter") {
          return moveVisible(sign * hopPage, true);
        }
        const letterItems = wheelItems(letterWheel);
        if (letterItems.length <= 1) return false;
        let letterIndex = -1;
        for (let i = 0; i < letterItems.length; i += 1) {
          const item = letterItems[i];
          if (item && item.targetPath === gameEntry.path) {
            letterIndex = i;
            break;
          }
        }
        if (letterIndex < 0) {
          letterIndex = indexOfKey(letterWheel, letterEntry.key);
        }
        if (letterIndex < 0) return false;
        const targetIndex = wrapIndex(letterIndex, sign, letterItems.length);
        if (targetIndex === letterIndex) return false;
        const targetLetter = letterItems[targetIndex];
        if (!targetLetter || typeof targetLetter.targetPath !== "string") return false;
        const targetWheel = getWheel(targetLetter.targetPath);
        if (!targetWheel || wheelItems(targetWheel).length === 0) return false;
        const targetKey = firstKey(targetWheel);
        if (targetLetter.key === letterEntry.key && targetWheel.path === gameEntry.path && targetKey === gameEntry.key) {
          return false;
        }
        letterEntry.key = targetLetter.key;
        setSelected(letterEntry.path, letterEntry.key);
        stack[stack.length - 1] = { path: targetWheel.path, key: targetKey };
        setSelected(targetWheel.path, targetKey);
        persist();
        emit("lateral", sign);
        return true;
      }

      return moveVisible(sign * hopPage, true);
    }

    function clearSearchState(nextQuery) {
      query = nextQuery;
      searchResults = [];
      searchSelectedKey = null;
      searchTotal = 0;
      searchTruncated = false;
    }

    function setSearch(nextQuery) {
      const raw = toRawQuery(nextQuery);
      const trimmed = raw.trim();
      const wasSearching = isSearching();
      const oldQuery = query;
      const oldResults = searchResults;
      const oldSelectedKey = searchSelectedKey;
      const oldTotal = searchTotal;
      const oldTruncated = searchTruncated;

      if (trimmed === "") {
        const same = !wasSearching
          && oldQuery === raw
          && oldResults.length === 0
          && oldSelectedKey === null
          && oldTotal === 0
          && !oldTruncated;
        if (same) return false;
        clearSearchState(raw);
        emit("search-exit", 0);
        return true;
      }

      let results;
      let nextTotal = 0;
      let nextTruncated = false;
      let hasSearchTotals = false;
      if (typeof model.searchWithTotal === "function") {
        hasSearchTotals = true;
        try {
          const result = model.searchWithTotal(raw, { limit: searchLimit });
          if (result && Array.isArray(result.items)) {
            results = result.items;
            nextTotal = typeof result.total === "number" && Number.isFinite(result.total)
              ? Math.max(0, Math.trunc(result.total))
              : results.length;
            nextTruncated = typeof result.truncated === "boolean"
              ? result.truncated
              : nextTotal > results.length;
          } else {
            results = [];
          }
        } catch (error) {
          results = [];
        }
      } else {
        try {
          results = model.search(raw, { limit: searchLimit });
        } catch (error) {
          results = [];
        }
        if (!Array.isArray(results)) results = [];
      }
      if (!Array.isArray(results)) results = [];
      const nextResults = results.filter((item) => item && typeof item.key === "string");
      if (!hasSearchTotals) {
        nextTotal = nextResults.length;
        nextTruncated = false;
      }
      let nextSelectedKey = null;
      if (nextResults.length > 0) {
        const keep = wasSearching && typeof oldSelectedKey === "string" && oldSelectedKey !== ""
          ? nextResults.some((item) => item.key === oldSelectedKey)
          : false;
        nextSelectedKey = keep ? oldSelectedKey : nextResults[0].key;
      }

      const oldKeys = oldResults
        .filter((item) => item && typeof item.key === "string")
        .map((item) => item.key);
      const nextKeys = nextResults.map((item) => item.key);
      const sameResults = oldKeys.length === nextKeys.length
        && oldKeys.every((key, index) => key === nextKeys[index]);
      const same = wasSearching
        && oldQuery === raw
        && oldSelectedKey === nextSelectedKey
        && sameResults
        && oldTotal === nextTotal
        && oldTruncated === nextTruncated;
      if (same) return false;

      query = raw;
      searchResults = nextResults;
      searchSelectedKey = nextSelectedKey;
      searchTotal = nextTotal;
      searchTruncated = nextTruncated;
      emit("search", 0);
      return true;
    }

    function commitGame(item) {
      const game = item.game;
      const gameKey = typeof item.gameKey === "string" && item.gameKey !== "" ? item.gameKey : item.key;
      const wasSearching = isSearching();
      const oldQuery = query;
      const oldResults = searchResults;
      const oldSelectedKey = searchSelectedKey;
      const oldTotal = searchTotal;
      const oldTruncated = searchTruncated;
      const oldStack = stack.map((entry) => ({ path: entry.path, key: entry.key }));

      if (wasSearching) {
        let location = null;
        if (typeof model.getGameLocation === "function") {
          try {
            location = model.getGameLocation(gameKey);
          } catch (error) {
            location = null;
          }
        }

        let nextStack = null;
        if (location && typeof location.wheelPath === "string") {
          const rootWheel = getWheel(ROOT_PATH);
          const platformPath = typeof location.platformWheelPath === "string"
            ? location.platformWheelPath
            : (item.platformId ? `/${item.platformId}` : null);
          const platformWheel = platformPath ? getWheel(platformPath) : null;
          const gameWheel = getWheel(location.wheelPath);
          if (rootWheel && platformWheel && gameWheel) {
            const rootKey = selectForWheel(rootWheel, [
              location.rootSelectedKey,
              item.platformId,
              location.platformId,
            ]);
            const platformKey = selectForWheel(platformWheel, [
              location.bucket,
              item.bucket,
            ]);
            const locatedItem = findItem(gameWheel, gameKey);
            const gameKeyFinal = locatedItem ? gameKey : selectForWheel(gameWheel, [
              location.item && location.item.key,
              item.key,
            ]);
            nextStack = [
              { path: ROOT_PATH, key: rootKey },
              { path: platformPath, key: platformKey },
              { path: location.wheelPath, key: gameKeyFinal },
            ];
          }
        }
        if (!nextStack) {
          nextStack = oldStack.map((entry) => ({ path: entry.path, key: entry.key }));
        }

        stack = nextStack;
        for (const entry of stack) setSelected(entry.path, entry.key);
        clearSearchState("");
        if (oldQuery !== "" && onSearchChange) onSearchChange("");
        persist();
        emit("launch", 0);
        return game;
      }

      const entry = currentEntry();
      if (entry && entry.key !== item.key) {
        entry.key = item.key;
        setSelected(entry.path, item.key);
      } else if (entry) {
        setSelected(entry.path, entry.key);
      }
      clearSearchState("");
      if (oldQuery !== "" && onSearchChange) onSearchChange("");

      const stackChanged = oldStack.length !== stack.length
        || oldStack.some((oldEntry, index) => (
          !stack[index]
          || stack[index].path !== oldEntry.path
          || stack[index].key !== oldEntry.key
        ));
      const stateChanged = oldQuery !== query
        || oldResults.length > 0
        || oldSelectedKey !== null
        || oldTotal !== searchTotal
        || oldTruncated !== searchTruncated
        || stackChanged;

      persist();
      if (stateChanged) emit("launch", 0);
      return game;
    }

    function commitSelectedGame() {
      const wheel = visibleWheel();
      const selectedKey = visibleSelectedKey();
      const item = wheel ? findItem(wheel, selectedKey) : null;
      if (!item || item.kind !== "game") return null;
      return commitGame(item);
    }

    function activate() {
      const wheel = visibleWheel();
      const selectedKey = visibleSelectedKey();
      const item = wheel ? findItem(wheel, selectedKey) : null;
      if (!item) return { activated: false };

      if (item.kind === "category" && typeof item.targetPath === "string") {
        const targetWheel = getWheel(item.targetPath);
        if (!targetWheel) return { activated: false };
        const entry = currentEntry();
        entry.key = item.key;
        setSelected(entry.path, entry.key);
        const prior = Object.prototype.hasOwnProperty.call(selectedByPath, item.targetPath)
          ? selectedByPath[item.targetPath]
          : undefined;
        const childKey = selectForWheel(targetWheel, [prior]);
        stack.push({ path: item.targetPath, key: childKey });
        setSelected(item.targetPath, childKey);
        persist();
        emit("push", 1);
        return { activated: true, kind: "category", item };
      }

      if (item.kind === "game") {
        const game = commitGame(item);
        if (onLaunch) onLaunch(game);
        return { activated: true, kind: "game", item, game };
      }

      return { activated: false };
    }

    function back() {
      if (isSearching() || query !== "") {
        clearSearchState("");
        if (onSearchChange) onSearchChange("");
        emit("search-exit", 0);
        return "search";
      }
      if (stack.length > 1) {
        stack.pop();
        normalizeCurrentEntry();
        const entry = currentEntry();
        if (entry) setSelected(entry.path, entry.key);
        persist();
        emit("pop", -1);
        return "pop";
      }
      return "root";
    }

    function goTo(path) {
      if (typeof path !== "string" || path === "") return false;
      let index = -1;
      if (path === ROOT_PATH) {
        index = 0;
      } else {
        for (let i = 0; i < stack.length; i += 1) {
          if (stack[i].path === path) {
            index = i;
            break;
          }
        }
      }
      if (index < 0) return false;

      const hadSearch = isSearching() || query !== "";
      const hadSearchResults = searchResults.length > 0 || searchSelectedKey !== null;
      const truncated = index < stack.length - 1;
      if (hadSearch) {
        clearSearchState("");
        if (onSearchChange) onSearchChange("");
      }
      if (truncated) {
        stack = stack.slice(0, index + 1);
      }
      normalizeCurrentEntry();
      persist();
      if (hadSearch || hadSearchResults || truncated) emit("pop", -1);
      return true;
    }

    function consumeStartEffect() {
      const effect = startEffect;
      startEffect = null;
      return effect;
    }

    function getModel() {
      return model;
    }

    function refresh() {
      let changed = false;
      while (stack.length > 1 && !getWheel(currentEntry().path)) {
        stack.pop();
        changed = true;
      }
      const entry = currentEntry();
      if (entry) {
        const wheel = getWheel(entry.path);
        if (wheel && !isValidKey(wheel, entry.key)) {
          entry.key = firstKey(wheel);
          setSelected(entry.path, entry.key);
          changed = true;
        }
      }
      if (changed) {
        persist();
        emit("refresh", 0);
      }
      return changed;
    }

    initialize();

    return {
      move,
      moveBy,
      selectKey,
      hop,
      activate,
      commitSelectedGame,
      back,
      setSearch,
      goTo,
      getSnapshot,
      consumeStartEffect,
      getModel,
      persist,
      refresh,
    };
  }

  const MenuController = {
    ROOT_PATH,
    SEARCH_PATH,
    DEFAULT_HOP_PAGE,
    DEFAULT_SEARCH_LIMIT,
    createMenuController,
  };

  if (typeof window !== "undefined") window.MenuController = MenuController;
  if (typeof module !== "undefined" && module.exports) module.exports = MenuController;
})();
