(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);

  function getStorage() {
    try { return window.localStorage; } catch (_) { return null; }
  }

  const wheelLiveEl = $("#wheel-live");
  const searchInput = $("#search-input");
  const countEl = $("#result-count");
  const statusEl = $("#catalog-status");
  const previewNoteEl = $("#preview-note");
  const playBtn = $("#play-btn");
  const playInput = $("#play-rom-input");
  const pickLabel = $("#pick-rom-label");
  const favoriteBtn = $("#favorite-btn");
  const favoriteBtnIcon = $("#favorite-btn-icon");
  const favoriteBtnLabel = $("#favorite-btn-label");
  const defaultPickTitle = pickLabel && typeof pickLabel.getAttribute === "function"
    ? (pickLabel.getAttribute("title") || "Pick a local ROM file manually")
    : "Pick a local ROM file manually";

  const APPEARANCE_STORAGE_KEY = "wwwmame.appearance.v1";
  const FAVORITES_PATH = (window.MenuModel && window.MenuModel.FAVORITES_PATH) || "/favorites";

  let currentSnapshot = null;
  let controller = null;
  let model = null;
  let stageView = null;
  let menuInput = null;
  let registry = null;
  let pendingPickerGame = null;
  let pendingFavoriteGame = null;
  let launchAttemptToken = 0;
  let favoritesStore = null;
  let favoritesSupported = false;
  let favoriteKeys = new Set();
  let favoriteMetas = new Map();
  let favoriteBusyKey = null;
  let favoriteProgress = null;
  let favoriteAbort = null;
  const recentPickedFiles = new Map();

  function setStatus(text) {
    if (statusEl) statusEl.textContent = text;
  }

  function getFavoritesApi() {
    try { return window.Favorites || null; } catch (_) { return null; }
  }

  function formatFavoriteBytes(bytes) {
    const api = getFavoritesApi();
    if (api && typeof api.formatBytes === "function") return api.formatBytes(bytes);
    return "";
  }

  function favoriteStatusForGame(game) {
    const key = selectedGameKey();
    return {
      key,
      favorited: !!(key && favoriteKeys.has(key)),
      busy: !!(key && favoriteBusyKey === key),
    };
  }

  function updateFavoriteUi() {
    if (!favoriteBtn) return;
    const game = getSelectedGame();
    const title = game ? (game.title || game.id || "game") : "";
    const status = favoriteStatusForGame(game);
    const anyBusy = !!favoriteBusyKey;
    const canCancel = status.busy && !!favoriteAbort;
    const disabled = !game || !favoritesSupported || (anyBusy && !canCancel);
    favoriteBtn.disabled = disabled;
    favoriteBtn.classList.toggle("is-active", status.favorited && !status.busy);
    favoriteBtn.classList.toggle("is-busy", status.busy);
    favoriteBtn.setAttribute("aria-pressed", status.favorited ? "true" : "false");

    let label = "Favorite";
    let icon = status.favorited ? "★" : "☆";
    let titleText = "Save this ROM locally on this device";
    if (!favoritesSupported) {
      label = "Favorite";
      titleText = "Favorites storage is unavailable in this browser";
    } else if (status.busy) {
      icon = "…";
      const progress = favoriteProgress;
      if (progress && progress.total > 0) {
        const percent = Math.max(0, Math.min(100, Math.round((progress.loaded / progress.total) * 100)));
        label = `Saving ${percent}%`;
      } else if (progress && progress.loaded > 0) {
        label = `Saving ${formatFavoriteBytes(progress.loaded)}`;
      } else {
        label = "Saving…";
      }
      titleText = canCancel ? "Cancel saving this ROM locally" : "Saving ROM locally…";
    } else if (status.favorited) {
      label = "Saved locally";
      titleText = "Remove this saved ROM from this device";
    }

    if (favoriteBtnLabel) favoriteBtnLabel.textContent = label;
    if (favoriteBtnIcon) favoriteBtnIcon.textContent = icon;
    favoriteBtn.title = titleText;
    if (game) {
      const accessibleLabel = status.busy && canCancel
        ? `${label} — cancel saving ${title} locally`
        : status.favorited
          ? `${label} — remove ${title} from favorites`
          : `${label} — save ${title} locally`;
      favoriteBtn.setAttribute("aria-label", accessibleLabel);
    } else {
      favoriteBtn.setAttribute("aria-label", "Favorite selected game");
    }
  }

  function updatePreviewNote() {
    if (!previewNoteEl) return;
    const item = currentSnapshot && currentSnapshot.selectedItem;
    const isGame = !!(item && item.kind === "game");
    if (!isGame) {
      previewNoteEl.textContent = "No ROMs bundled. Use files you own.";
      return;
    }
    const g = item.game || {};
    const status = favoriteStatusForGame(g);
    if (status.busy) {
      const name = g.romFileName || g.title || "ROM";
      const progress = favoriteProgress;
      if (progress && progress.total > 0) {
        previewNoteEl.textContent = `Saving ${name} locally… ${formatFavoriteBytes(progress.loaded)} of ${formatFavoriteBytes(progress.total)}`;
      } else if (progress && progress.loaded > 0) {
        previewNoteEl.textContent = `Saving ${name} locally… ${formatFavoriteBytes(progress.loaded)}`;
      } else {
        previewNoteEl.textContent = `Saving ${name} locally…`;
      }
      return;
    }
    if (status.favorited) {
      const meta = favoriteMetas.get(status.key);
      const size = meta && meta.size > 0 ? ` (${formatFavoriteBytes(meta.size)})` : "";
      previewNoteEl.textContent = `★ Saved locally${size} — Play uses this copy; no ROM download needed.`;
      return;
    }
    previewNoteEl.textContent = g.romUrl
      ? "No ROMs bundled — Play uses the configured web source, or pick your own ROM file."
      : "No ROMs bundled — Play checks the local ROM folder, or pick your own ROM file.";
  }

  function refreshFavoriteUi() {
    updateFavoriteUi();
    updatePreviewNote();
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;" }[c]));
  }

  function initials(title) {
    return String(title || "").split(/[^A-Za-z0-9]+/).filter(Boolean).slice(0, 3).map(w => w[0]).join("").toUpperCase().slice(0, 4) || "ARC";
  }

  function getSelectedGame() {
    const item = currentSnapshot && currentSnapshot.selectedItem;
    return item && item.kind === "game" ? (item.game || null) : null;
  }

  function isGameRecord(g) {
    return !!(g && typeof g === "object" && !Array.isArray(g) && g.kind !== "category"
      && (typeof g.title === "string" || typeof g.id === "string" || typeof g.gameKey === "string"));
  }

  function gameKeyFor(game) {
    if (!game || typeof game !== "object") return "";
    if (typeof game.gameKey === "string" && game.gameKey) return game.gameKey;
    const platformId = typeof game.platform === "string" && game.platform
      ? game.platform
      : (typeof game.system === "string" ? game.system : "");
    if (platformId && game.id !== undefined && game.id !== null && String(game.id) !== "") {
      return `${platformId}:${game.id}`;
    }
    return "";
  }

  function selectedGameKey() {
    const item = currentSnapshot && currentSnapshot.selectedItem;
    if (!item || item.kind !== "game") return "";
    if (typeof item.gameKey === "string" && item.gameKey) return item.gameKey;
    if (typeof item.key === "string" && item.key) return item.key;
    return gameKeyFor(item.game);
  }

  function preparedGameKey(prepared) {
    if (!prepared) return "";
    if (prepared.info && typeof prepared.info.gameKey === "string" && prepared.info.gameKey) {
      return prepared.info.gameKey;
    }
    return gameKeyFor(prepared.game);
  }

  function selectionMatchesPrepared(prepared) {
    const expected = preparedGameKey(prepared);
    return expected !== "" && selectedGameKey() === expected;
  }

  function launchAttemptIsCurrent(attempt, prepared) {
    if (attempt !== launchAttemptToken) return false;
    if (!selectionMatchesPrepared(prepared)) {
      setStatus("Selection changed. Launch cancelled.");
      return false;
    }
    return true;
  }

  function getCurrentPlatformRegistry() {
    const api = typeof window !== "undefined" ? window.PlatformRegistry : null;
    if (api && typeof api.getCurrent === "function") {
      return api.getCurrent();
    }
    return null;
  }

  function prepareGameLaunch(game) {
    const reg = getCurrentPlatformRegistry();
    if (!reg) throw new Error("Platform registry is unavailable");
    if (typeof reg.resolveGame !== "function") {
      throw new Error("Platform registry does not support resolveGame()");
    }
    const info = reg.resolveGame(game);
    return {
      info,
      game: {
        ...game,
        core: info.core,
        platform: info.platform.id,
        system: info.platform.id,
        gameKey: info.gameKey,
      },
    };
  }

  function launchErrorMessage(error) {
    return error && error.message ? error.message : String(error);
  }

  function setGameActionsEnabled(enabled) {
    const on = !!enabled;
    if (playBtn) playBtn.disabled = !on;
    if (playInput) playInput.disabled = !on;
    if (pickLabel) {
      pickLabel.classList.toggle("is-disabled", !on);
      if (on) {
        pickLabel.removeAttribute("aria-disabled");
        pickLabel.title = defaultPickTitle;
      } else {
        pickLabel.setAttribute("aria-disabled", "true");
        pickLabel.title = "Select a game to pick a ROM file";
      }
    }
  }

  function pluralize(count, singular, plural) {
    const n = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
    return `${n} ${n === 1 ? singular : (plural || `${singular}s`)}`;
  }

  function formatResultCount(level, count, total, truncated) {
    const n = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
    if (level === "search") {
      const t = Number.isFinite(total) ? Math.max(0, Math.floor(total)) : n;
      if (truncated && t > n) return `${n} of ${t} results`;
      return `${n} ${n === 1 ? "result" : "results"}`;
    }
    const word = level === "platform"
      ? (n === 1 ? "platform" : "platforms")
      : level === "letter"
        ? (n === 1 ? "letter" : "letters")
        : level === "game"
          ? (n === 1 ? "game" : "games")
          : (n === 1 ? "item" : "items");
    return `${n} ${word}`;
  }

  function canonicalPlatformId(item, g) {
    if (item && typeof item.platformId === "string" && item.platformId) return item.platformId;
    const ref = g && (g.platform || g.system);
    if (!ref) return "mame";
    const reg = getCurrentPlatformRegistry();
    if (reg && typeof reg.get === "function") {
      const platform = reg.get(ref);
      if (platform && platform.id) return platform.id;
    }
    return typeof ref === "string" ? ref.toLowerCase() : "mame";
  }

  function setPickerAcceptForGame(item, g) {
    if (!playInput) return;
    let accept = ".zip,.7z";
    const platformId = canonicalPlatformId(item, g);
    const reg = getCurrentPlatformRegistry();
    if (reg && typeof reg.get === "function" && platformId) {
      const platform = reg.get(platformId);
      if (platform && Array.isArray(platform.romExtensions) && platform.romExtensions.length > 0) {
        accept = platform.romExtensions.join(",");
      }
    }
    playInput.accept = accept;
  }

  function displayDeveloper(g) {
    if (!g) return "—";
    return g.developer || g.manufacturer || "—";
  }

  function isSearchSnapshot(snapshot) {
    if (!snapshot) return false;
    const wheel = snapshot.wheel || {};
    return !!(snapshot.level === "search" || snapshot.isSearch || snapshot.searching || wheel.level === "search");
  }

  function resolvePlatformLabel(snapshot, item) {
    const wheel = snapshot && snapshot.wheel ? snapshot.wheel : {};
    const raw = (item && ((typeof item.platformLabel === "string" && item.platformLabel)
      || (typeof item.label === "string" && item.label)))
      || (typeof wheel.platformLabel === "string" && wheel.platformLabel)
      || (typeof wheel.eyebrow === "string" && wheel.eyebrow)
      || "";
    let label = String(raw).trim();
    if (window.StageView && typeof window.StageView.platformDisplayLabel === "function") {
      try {
        const display = window.StageView.platformDisplayLabel(label);
        if (typeof display === "string" && display.trim() !== "") return display.trim();
      } catch (_) { /* fall through */ }
    }
    if (!label) return "Arcade";
    const last = label.split(" / ").pop().trim() || label;
    return last.toLowerCase() === "mame" ? "MAME" : last;
  }

  function updateLiveAnnouncement(snapshot) {
    if (!wheelLiveEl) return;
    const transition = snapshot && typeof snapshot.transition === "string" ? snapshot.transition : "";
    if (transition === "init") return;
    const items = snapshot && Array.isArray(snapshot.items) ? snapshot.items : [];
    const count = items.length;
    const selectedItem = snapshot && snapshot.selectedItem ? snapshot.selectedItem : null;
    const selectedIndex = snapshot && Number.isInteger(snapshot.selectedIndex) && snapshot.selectedIndex >= 0
      ? snapshot.selectedIndex
      : 0;
    const searchMode = isSearchSnapshot(snapshot);
    let text = "";
    if (count === 0) {
      if (searchMode) {
        const query = snapshot && typeof snapshot.query === "string" ? snapshot.query.trim() : "";
        text = `No games match "${query}".`;
      } else {
        text = "No items.";
      }
    } else if (searchMode) {
      const query = snapshot && typeof snapshot.query === "string" ? snapshot.query.trim() : "";
      const totalCount = snapshot && Number.isFinite(snapshot.searchTotal)
        ? Math.max(0, Math.floor(snapshot.searchTotal))
        : count;
      const truncated = !!(snapshot && snapshot.searchTruncated === true) || totalCount > count;
      const title = selectedItem
        ? String(selectedItem.label !== undefined && selectedItem.label !== null
          ? selectedItem.label
          : (selectedItem.title || selectedItem.key || ""))
        : "";
      const suffix = truncated ? ` of ${totalCount}` : "";
      text = `Search "${query}". ${title}. ${selectedIndex + 1} of ${count} results${suffix}.`;
    } else {
      const wheel = snapshot && snapshot.wheel ? snapshot.wheel : {};
      const level = snapshot && typeof snapshot.level === "string" && snapshot.level
        ? snapshot.level
        : (typeof wheel.level === "string" ? wheel.level : "");
      const platform = resolvePlatformLabel(snapshot, selectedItem);
      const label = selectedItem
        ? String(selectedItem.label !== undefined && selectedItem.label !== null
          ? selectedItem.label
          : (selectedItem.title || selectedItem.key || ""))
        : "";
      if (level === "platform") {
        const meta = selectedItem && selectedItem.meta ? String(selectedItem.meta) : "";
        const action = selectedItem && selectedItem.platformId === "favorites"
          ? "Press Enter to open saved games."
          : "Press Enter to choose a letter.";
        text = `Let's play ${platform}.${meta ? " " + meta + "." : ""} ${action}`;
      } else if (level === "letter") {
        const gameCount = selectedItem && Number.isFinite(selectedItem.gameCount)
          ? selectedItem.gameCount
          : 0;
        text = `Let's play ${platform}, ${label}. ${pluralize(gameCount, "game", "games")}. Press Enter to choose a game.`;
      } else {
        const letter = (selectedItem && typeof selectedItem.bucket === "string" && selectedItem.bucket)
          || (typeof wheel.bucket === "string" && wheel.bucket)
          || "";
        const parts = [`Let's play ${platform}`];
        if (letter) parts.push(letter);
        parts.push(label);
        text = `${parts.join(", ")}. ${selectedIndex + 1} of ${pluralize(count, "game", "games")}. Press Enter to play.`;
      }
    }
    if (!text) return;
    if (wheelLiveEl.textContent !== text) wheelLiveEl.textContent = text;
  }

  function applyModelFavorites() {
    if (model && typeof model.setFavoriteKeys === "function") {
      model.setFavoriteKeys(Array.from(favoriteKeys));
    }
    if (!controller) return;
    const changed = typeof controller.refresh === "function" ? controller.refresh() : false;
    if (!changed) {
      currentSnapshot = controller.getSnapshot();
      renderMenu(currentSnapshot);
    }
  }

  async function loadFavorites() {
    favoritesStore = null;
    favoritesSupported = false;
    favoriteKeys = new Set();
    favoriteMetas = new Map();
    const api = getFavoritesApi();
    if (!api || typeof api.createStore !== "function") return;
    try {
      favoritesStore = api.createStore();
      favoritesSupported = !!favoritesStore.isSupported();
    } catch (error) {
      console.warn("Could not initialize favorite storage", error);
      favoritesStore = null;
      favoritesSupported = false;
      return;
    }
    if (!favoritesSupported) return;
    try {
      const metas = await favoritesStore.list();
      for (const meta of metas) {
        if (!meta || typeof meta.gameKey !== "string" || !meta.gameKey) continue;
        favoriteKeys.add(meta.gameKey);
        favoriteMetas.set(meta.gameKey, meta);
      }
    } catch (error) {
      console.warn("Could not read favorite ROMs", error);
      favoritesSupported = false;
    }
  }

  async function probeLocalRomUrl(info, signal) {
    for (const localUrl of info.localUrls || []) {
      if (signal && signal.aborted) {
        const aborted = new Error("Aborted");
        aborted.name = "AbortError";
        throw aborted;
      }
      try {
        const requestOptions = { method: "HEAD", cache: "no-store" };
        if (signal) requestOptions.signal = signal;
        const res = await fetch(localUrl, requestOptions);
        if (res.ok) return localUrl;
        if (res.status === 405 || res.status === 501) {
          const rangeOptions = { method: "GET", cache: "no-store", headers: { Range: "bytes=0-0" } };
          if (signal) rangeOptions.signal = signal;
          const res2 = await fetch(localUrl, rangeOptions);
          if (res2.ok || res2.status === 206) return localUrl;
        }
      } catch (error) {
        if (error && error.name === "AbortError") throw error;
      }
    }
    return "";
  }

  async function storeFavorite(prepared, blob) {
    const api = getFavoritesApi();
    const key = preparedGameKey(prepared);
    const info = prepared.info || {};
    const game = prepared.game || {};
    const title = game.title || game.id || "game";
    const meta = await favoritesStore.put(key, blob, {
      title,
      romFileName: info.romFileName || game.romFileName || "",
      type: blob.type || "",
      savedAt: Date.now(),
    });
    favoriteKeys.add(key);
    favoriteMetas.set(key, meta);
    if (api && typeof api.requestPersistentStorage === "function") {
      try { await api.requestPersistentStorage(); } catch (_) { /* best effort */ }
    }
    return meta;
  }

  function openFavoritePicker(prepared) {
    if (!playInput || playInput.disabled) return;
    pendingPickerGame = null;
    pendingFavoriteGame = prepared.game;
    if (prepared.info && prepared.info.accept) playInput.accept = prepared.info.accept;
    setStatus(`Choose a local ROM file to save ${prepared.game.title || prepared.game.id || "game"} as a favorite.`);
    playInput.click();
  }

  async function savePickedFavorite(game, file) {
    const api = getFavoritesApi();
    if (!favoritesStore || !favoritesSupported) {
      setStatus("Favorites storage is unavailable in this browser.");
      return;
    }
    if (favoriteBusyKey) {
      setStatus("Another favorite is still saving. Try again in a moment.");
      return;
    }
    let prepared;
    try {
      prepared = prepareGameLaunch(game);
    } catch (error) {
      setStatus(`Cannot favorite ${game && game.title ? game.title : "game"}: ${launchErrorMessage(error)}`);
      return;
    }
    const key = preparedGameKey(prepared);
    const title = prepared.game.title || prepared.game.id || "game";
    favoriteBusyKey = key;
    favoriteProgress = { loaded: Number(file.size) || 0, total: Number(file.size) || 0 };
    favoriteAbort = null;
    refreshFavoriteUi();
    setStatus(`Saving ${title} locally…`);
    try {
      const meta = await storeFavorite(prepared, file);
      favoriteBusyKey = null;
      favoriteProgress = null;
      applyModelFavorites();
      refreshFavoriteUi();
      setStatus(`Saved ${title} locally (${api && api.formatBytes ? api.formatBytes(meta.size) : meta.size + " bytes"}). Play will use the saved copy.`);
    } catch (error) {
      if (api && typeof api.isQuotaExceededError === "function" && api.isQuotaExceededError(error)) {
        setStatus(`Could not save ${title}: browser storage is full. Remove a favorite or free disk space.`);
      } else {
        setStatus(`Could not save favorite ${title}: ${launchErrorMessage(error)}`);
      }
    } finally {
      if (favoriteBusyKey === key) {
        favoriteBusyKey = null;
        favoriteProgress = null;
        favoriteAbort = null;
        refreshFavoriteUi();
      }
    }
  }

  async function toggleFavorite() {
    const api = getFavoritesApi();
    if (!favoritesStore || !favoritesSupported) {
      setStatus("Favorites storage is unavailable in this browser.");
      return;
    }
    if (favoriteBusyKey) {
      if (favoriteAbort && favoriteBusyKey === selectedGameKey()) {
        favoriteAbort.abort();
        setStatus("Cancelling favorite save…");
      }
      return;
    }
    const g = getSelectedGame();
    if (!g) return;
    const title = g.title || g.id || "game";
    let prepared;
    try {
      prepared = prepareGameLaunch(g);
    } catch (error) {
      setStatus(`Cannot favorite ${title}: ${launchErrorMessage(error)}`);
      return;
    }
    const key = preparedGameKey(prepared);
    if (!key) return;

    if (favoriteKeys.has(key)) {
      favoriteBusyKey = key;
      favoriteProgress = null;
      favoriteAbort = null;
      refreshFavoriteUi();
      setStatus(`Removing ${title} from favorites…`);
      try {
        await favoritesStore.remove(key);
        favoriteKeys.delete(key);
        favoriteMetas.delete(key);
        favoriteBusyKey = null;
        applyModelFavorites();
        refreshFavoriteUi();
        setStatus(`Removed ${title} from favorites and deleted the saved ROM.`);
      } catch (error) {
        setStatus(`Could not remove favorite ${title}: ${launchErrorMessage(error)}`);
      } finally {
        if (favoriteBusyKey === key) {
          favoriteBusyKey = null;
          favoriteProgress = null;
          favoriteAbort = null;
          refreshFavoriteUi();
        }
      }
      return;
    }

    favoriteBusyKey = key;
    favoriteProgress = { loaded: 0, total: 0 };
    favoriteAbort = typeof AbortController === "function" ? new AbortController() : null;
    refreshFavoriteUi();
    setStatus(`Saving ${title} locally…`);
    const signal = favoriteAbort ? favoriteAbort.signal : null;
    let succeeded = false;
    try {
      let blob = recentPickedFiles.get(key) || null;
      if (!blob) {
        let sourceUrl = g.romUrl || "";
        if (!sourceUrl) sourceUrl = await probeLocalRomUrl(prepared.info || {}, signal);
        if (signal && signal.aborted) {
          const aborted = new Error("Aborted");
          aborted.name = "AbortError";
          throw aborted;
        }
        if (!sourceUrl) {
          favoriteBusyKey = null;
          favoriteProgress = null;
          favoriteAbort = null;
          refreshFavoriteUi();
          if (selectionMatchesPrepared(prepared)) {
            openFavoritePicker(prepared);
          } else {
            setStatus(`No local ROM source found for ${title}. Select it again and choose Favorite to save a file.`);
          }
          return;
        }
        try {
          blob = await api.downloadRom(sourceUrl, {
            signal,
            onProgress: (progress) => {
              if (favoriteBusyKey !== key) return;
              favoriteProgress = progress;
              refreshFavoriteUi();
            },
          });
        } catch (error) {
          if (error && error.name === "AbortError") throw error;
          if (signal && signal.aborted) throw error;
          favoriteBusyKey = null;
          favoriteProgress = null;
          favoriteAbort = null;
          refreshFavoriteUi();
          if (selectionMatchesPrepared(prepared)) {
            setStatus(`Could not download ${title}: ${launchErrorMessage(error)}. Choose a local ROM file to save as favorite.`);
            openFavoritePicker(prepared);
          } else {
            setStatus(`Could not download ${title}: ${launchErrorMessage(error)}.`);
          }
          return;
        }
      }
      if (signal && signal.aborted) {
        const aborted = new Error("Aborted");
        aborted.name = "AbortError";
        throw aborted;
      }
      favoriteAbort = null;
      favoriteProgress = null;
      refreshFavoriteUi();
      const meta = await storeFavorite(prepared, blob);
      succeeded = true;
      favoriteBusyKey = null;
      favoriteProgress = null;
      favoriteAbort = null;
      applyModelFavorites();
      refreshFavoriteUi();
      setStatus(`Saved ${title} locally (${api && api.formatBytes ? api.formatBytes(meta.size) : meta.size + " bytes"}). Play will use the saved copy.`);
    } catch (error) {
      if (error && error.name === "AbortError") {
        setStatus("Favorite save cancelled.");
      } else if (api && typeof api.isQuotaExceededError === "function" && api.isQuotaExceededError(error)) {
        setStatus(`Could not save ${title}: browser storage is full. Remove a favorite or free disk space.`);
      } else {
        setStatus(`Could not save favorite ${title}: ${launchErrorMessage(error)}`);
      }
    } finally {
      if (!succeeded && favoriteBusyKey === key) {
        favoriteBusyKey = null;
        favoriteProgress = null;
        favoriteAbort = null;
        refreshFavoriteUi();
      }
    }
  }

  function renderMenu(snapshot) {
    if (!snapshot) return;
    if (stageView && typeof stageView.render === "function") stageView.render(snapshot);

    const items = Array.isArray(snapshot.items) ? snapshot.items : [];
    if (countEl) {
      if (isSearchSnapshot(snapshot)) {
        const total = Number.isFinite(snapshot.searchTotal) ? snapshot.searchTotal : items.length;
        const truncated = snapshot.searchTruncated === true || (Number.isFinite(total) && total > items.length);
        countEl.textContent = formatResultCount("search", items.length, total, truncated);
      } else {
        countEl.textContent = formatResultCount(snapshot.level, items.length);
      }
    }

    updateLiveAnnouncement(snapshot);

    const item = snapshot.selectedItem || null;
    const isGame = !!(item && item.kind === "game");
    setGameActionsEnabled(isGame);
    if (isGame) setPickerAcceptForGame(item, item.game);
    else setPickerAcceptForGame(null, null);
    updateFavoriteUi();
    updatePreviewNote();
  }

  function launchPreparedGame(preparedGame, file) {
    if (!preparedGame || !file) return;
    const title = preparedGame.title || preparedGame.id || "game";
    try {
      Player.launch(preparedGame, file);
    } catch (error) {
      setStatus(`Cannot launch ${title}: ${launchErrorMessage(error)}`);
      console.error(error);
    }
  }

  async function tryAutoPlay(gameArg) {
    const attempt = ++launchAttemptToken;
    pendingPickerGame = null;
    let g = gameArg;
    if (!g) {
      if (!controller || typeof controller.commitSelectedGame !== "function") return;
      g = controller.commitSelectedGame();
      if (!g) return;
    }
    if (!isGameRecord(g)) return;
    const title = g.title || g.id || "game";

    let prepared;
    try {
      prepared = prepareGameLaunch(g);
    } catch (error) {
      setStatus(`Cannot launch ${title}: ${launchErrorMessage(error)}`);
      console.error(error);
      return;
    }
    if (attempt !== launchAttemptToken) return;
    const { info } = prepared;
    const launchGame = prepared.game;

    // Saved favorite: launch from the local IndexedDB copy first.
    if (favoritesStore && favoritesSupported) {
      const key = preparedGameKey(prepared);
      if (key && favoriteKeys.has(key)) {
        setStatus(`Loading saved favorite ${title}…`);
        try {
          const blob = await favoritesStore.getRom(key);
          if (attempt !== launchAttemptToken) return;
          if (!launchAttemptIsCurrent(attempt, prepared)) return;
          if (blob) {
            Player.launch(launchGame, blob);
            return;
          }
          favoriteKeys.delete(key);
          favoriteMetas.delete(key);
          try { await favoritesStore.remove(key); } catch (_) { /* ignore stale cleanup */ }
          applyModelFavorites();
          if (!launchAttemptIsCurrent(attempt, prepared)) return;
        } catch (error) {
          console.warn("Could not load saved favorite", error);
        }
      }
    }

    // Web ROM source (same pattern as the original SF2 page): pass URL directly to EmulatorJS.
    if (g.romUrl) {
      setStatus(`Loading ${title}…`);
      Player.launch(launchGame, g.romUrl);
      return;
    }

    // Local ROM file (user-supplied, served from the platform's configured ROM dirs): check then load.
    if (!launchAttemptIsCurrent(attempt, prepared)) return;
    setStatus(`Looking for local ROM (${info.romFileName})…`);
    for (const localUrl of info.localUrls) {
      if (!launchAttemptIsCurrent(attempt, prepared)) return;
      try {
        const res = await fetch(localUrl, { method: "HEAD", cache: "no-store" });
        if (!launchAttemptIsCurrent(attempt, prepared)) return;
        if (res.ok) {
          setStatus(`Loading ROM: ${localUrl}`);
          Player.launch(launchGame, localUrl);
          return;
        }
        if (res.status === 405 || res.status === 501) {
          const res2 = await fetch(localUrl, { method: "GET", cache: "no-store", headers: { Range: "bytes=0-0" } });
          if (!launchAttemptIsCurrent(attempt, prepared)) return;
          if (res2.ok || res2.status === 206) {
            setStatus(`Loading ROM: ${localUrl}`);
            Player.launch(launchGame, localUrl);
            return;
          }
        }
      } catch (_) {
        if (!launchAttemptIsCurrent(attempt, prepared)) return;
        // ignore and try the next local URL
      }
    }

    if (!launchAttemptIsCurrent(attempt, prepared)) return;
    setStatus(`No local ROM found at ${info.localUrls.join(" or ")}. Choose your own ${info.romFileName} file.`);
    if (playInput && !playInput.disabled) {
      pendingPickerGame = launchGame;
      playInput.click();
    }
  }

  function getActivePresetName() {
    if (window.WWWMAMEControls && typeof window.WWWMAMEControls.readStoredPreset === "function") {
      return window.WWWMAMEControls.readStoredPreset(getStorage());
    }
    return "gamepad";
  }

  function bindInput() {
    if (searchInput) {
      searchInput.addEventListener("focus", () => {
        if (stageView && typeof stageView.finishIntro === "function") stageView.finishIntro();
      });
      searchInput.addEventListener("input", () => {
        if (stageView && typeof stageView.finishIntro === "function") stageView.finishIntro();
        if (controller) controller.setSearch(searchInput.value);
      });
    }

    if (playBtn) {
      playBtn.addEventListener("click", () => { tryAutoPlay(); });
    }

    if (favoriteBtn) {
      favoriteBtn.addEventListener("click", () => { toggleFavorite(); });
    }

    if (playInput) {
      playInput.addEventListener("change", (e) => {
        const file = e.target && e.target.files && e.target.files[0];
        const preparedGame = pendingPickerGame;
        const favoriteGame = pendingFavoriteGame;
        pendingPickerGame = null;
        pendingFavoriteGame = null;
        if (file && favoriteGame) {
          launchAttemptToken += 1;
          savePickedFavorite(favoriteGame, file);
        } else if (file && preparedGame) {
          launchAttemptToken += 1;
          recentPickedFiles.set(gameKeyFor(preparedGame), file);
          launchPreparedGame(preparedGame, file);
        }
        playInput.value = "";
      });

      playInput.addEventListener("cancel", () => {
        pendingPickerGame = null;
        pendingFavoriteGame = null;
        playInput.value = "";
      });
    }

    if (pickLabel) {
      pickLabel.addEventListener("click", (event) => {
        if (!playInput || playInput.disabled || !isGameRecord(getSelectedGame())) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (!controller || typeof controller.commitSelectedGame !== "function") {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        launchAttemptToken += 1;
        pendingPickerGame = null;
        pendingFavoriteGame = null;
        const committed = controller.commitSelectedGame();
        if (!isGameRecord(committed)) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        const title = committed.title || committed.id || "game";
        let prepared;
        try {
          prepared = prepareGameLaunch(committed);
        } catch (error) {
          event.preventDefault();
          event.stopPropagation();
          setStatus(`Cannot launch ${title}: ${launchErrorMessage(error)}`);
          console.error(error);
          return;
        }
        pendingPickerGame = prepared.game;
        setPickerAcceptForGame(currentSnapshot && currentSnapshot.selectedItem, prepared.game);
      });
    }
  }

  function bindHelp() {
    const settingsView = $("#settings-view");
    const controlsRoot = $("#settings-controls") || settingsView;
    const controls = window.WWWMAMEControls;
    const noopHandle = { refresh() {}, start() {}, stop() {} };
    if (!controlsRoot || !controls) {
      if (!controls) console.error("Control presets unavailable");
      window.ControlPresets = {
        getActive: () => {
          try {
            if (controls && typeof controls.readStoredPreset === "function") {
              return controls.readStoredPreset(getStorage());
            }
          } catch (_) { /* ignore */ }
          return "gamepad";
        },
        refresh: noopHandle.refresh,
        start: noopHandle.start,
        stop: noopHandle.stop,
      };
      return noopHandle;
    }

    function isOpen() {
      return !!(settingsView && !settingsView.hidden);
    }

    const tabsEl = controlsRoot.querySelector("#control-config-tabs");
    const tabpanel = controlsRoot.querySelector("#controls-tabpanel");
    const keyboardVisual = controlsRoot.querySelector("#keyboard-visual");
    const visualImg = controlsRoot.querySelector("#controls-visual-img");
    const gamepadLive = controlsRoot.querySelector("#gamepad-live-status");
    const referenceEl = controlsRoot.querySelector("#controls-reference");
    const noteEl = controlsRoot.querySelector("#controls-note");
    const activeStatusEl = controlsRoot.querySelector("#preset-active-status");
    const applyBtn = controlsRoot.querySelector("#preset-apply-btn");
    const tabs = Array.from(controlsRoot.querySelectorAll(".config-tab[data-config]"));
    const deviceSummaryEl = controlsRoot.querySelector("#device-summary");
    const deviceBadgeEl = controlsRoot.querySelector("#device-badge");
    const deviceHintsEl = controlsRoot.querySelector("#device-hints");
    const trackballSelect = controlsRoot.querySelector("#trackball-pref-select");
    const trackballStatusEl = controlsRoot.querySelector("#trackball-pref-status");
    const touchInfoEl = controlsRoot.querySelector("#touch-controls-info");

    function platformLabel(info) {
      switch (info && info.platform) {
        case "steamdeck": return "Steam Deck";
        case "webos": return "LG webOS TV";
        case "tizen": return "Samsung Tizen TV";
        case "firetv": return "Fire TV";
        case "androidtv": return "Android TV";
        case "phone": return "Phone";
        case "tablet": return "Tablet";
        default: return "PC / Desktop";
      }
    }

    function updateDevicePanel() {
      const dev = getDeviceApi();
      if (!dev || !deviceSummaryEl) return;
      const info = dev.detectBrowser();
      const pad = getPad();
      let summary = platformLabel(info);
      if (info.isTouchPrimary) summary += " · touch controls";
      if (pad) {
        const fam = dev.padFamilyLabel(pad);
        const mapNote = pad.mapping === "standard" ? "" : ", non-standard mapping";
        summary += ` · Gamepad: ${pad.id || "connected"} (${fam.family === "generic" ? "generic" : fam.family} layout${mapNote})`;
      } else {
        summary += " · No gamepad detected — press any button to wake one.";
      }
      deviceSummaryEl.textContent = summary;
      if (deviceBadgeEl) deviceBadgeEl.textContent = platformLabel(info);
      if (deviceHintsEl) {
        deviceHintsEl.innerHTML = dev.hints(info).map((h) => `<li>${escapeHtml(h)}</li>`).join("");
      }
      if (touchInfoEl) touchInfoEl.hidden = !info.isTouchPrimary;
      if (trackballSelect) {
        const pref = dev.getTrackballPreference(getStorage());
        trackballSelect.value = pref;
        if (trackballStatusEl) {
          if (pref === "auto") {
            trackballStatusEl.textContent = info.hasFinePointer
              ? "Auto: mouse trackball turns on for trackball, spinner, paddle and dial games only."
              : "Auto: no fine pointer (mouse/trackpad) detected; trackball stays off unless set to On.";
          } else if (pref === "on") {
            trackballStatusEl.textContent = "Mouse trackball is on for every arcade game (next launch).";
          } else {
            trackballStatusEl.textContent = "Mouse trackball is off.";
          }
        }
      }
    }

    if (trackballSelect) {
      trackballSelect.addEventListener("change", () => {
        const dev = getDeviceApi();
        if (!dev) return;
        dev.setTrackballPreference(getStorage(), trackballSelect.value);
        updateDevicePanel();
      });
    }

    let previewPreset = controls.readStoredPreset(getStorage());
    let gamepadRaf = null;
    let storageWarning = "";

    const specialLabels = {
      ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→",
      Space: "Space", Enter: "Enter", Tab: "Tab", Backspace: "⌫",
      ShiftLeft: "Shift", ShiftRight: "Shift", ControlLeft: "Ctrl", ControlRight: "Ctrl",
      AltLeft: "Alt", AltRight: "Alt", CapsLock: "Caps", Backquote: "`",
      Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]",
      Backslash: "\\", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/",
    };

    function keyLabel(code) {
      if (specialLabels[code]) return specialLabels[code];
      if (code.startsWith("Key")) return code.slice(3).toUpperCase();
      if (code.startsWith("Digit")) return code.slice(5);
      return code;
    }

    function keycap(binding) {
      const attrs = [];
      if (binding.key) attrs.push(`data-key="${escapeHtml(binding.key)}"`);
      if (binding.pad) attrs.push(`data-pad="${escapeHtml(binding.pad)}"`);
      if (binding.title) attrs.push(`title="${escapeHtml(binding.title)}"`);
      const label = escapeHtml(binding.label || binding.key || "?");
      return `<kbd ${attrs.join(" ")}>${label}</kbd>`;
    }

    function keycaps(list) {
      return list.map(keycap).join("");
    }

    function refRow(label, keysHtml) {
      return `<div class="ref-row"><span class="ref-label">${escapeHtml(label)}</span><span class="ref-keys">${keysHtml}</span></div>`;
    }

    function refGroup(title, rows) {
      return `<section class="ref-group"><h3 class="ref-title">${escapeHtml(title)}</h3>${rows.join("")}</section>`;
    }

    function actionKeycaps(presetName) {
      return controls.getActionKeys(presetName).map((key, i) => keycap({
        key,
        label: key.toUpperCase(),
        title: `Button ${i + 1}`,
      }));
    }

    function movementKeycaps(presetName) {
      return controls.getMovementKeys(presetName).map((k) => keycap(k));
    }

    function renderReference() {
      if (!referenceEl) return;
      const isGamepad = previewPreset === "gamepad";
      referenceEl.classList.toggle("is-gamepad", isGamepad);
      if (isGamepad) {
        const inGame = [
          refRow("Move", keycaps([
            { label: "D-Pad", pad: "dpad" },
            { label: "Left Stick", pad: "stick" },
          ])),
          refRow("Buttons", keycaps([
            { label: "A", pad: "a" }, { label: "B", pad: "b" },
            { label: "X", pad: "x" }, { label: "Y", pad: "y" },
            { label: "L1", pad: "l1" }, { label: "R1", pad: "r1" },
          ])),
          refRow("Coin", keycaps([{ label: "View / Select", pad: "select" }])),
          refRow("Start", keycaps([{ label: "Menu / Start", pad: "start" }])),
        ];
        const fallback = [
          refRow("Move", movementKeycaps("keyboard-default")),
          refRow("Buttons", actionKeycaps("keyboard-default")),
          refRow("Coin / Start", keycaps([{ key: "5", label: "5" }, { key: "1", label: "1" }])),
        ];
        const launcher = [
          refRow("Move", keycaps([
            { label: "D-Pad ↑↓", pad: "dpad" },
            { label: "Left Stick", pad: "stick" },
          ])),
          refRow("Hop", keycaps([
            { label: "D-Pad ←→", pad: "dpad" },
            { label: "Left Stick", pad: "stick" },
          ])),
          refRow("Open/Play", keycaps([
            { label: "A", pad: "a" }, { label: "Start", pad: "start" },
          ])),
          refRow("Back", keycaps([{ label: "B", pad: "b" }])),
          refRow("Search", keycaps([{ label: "Right Bumper (RB)", pad: "r1" }])),
        ];
        referenceEl.innerHTML = refGroup("In game", inGame)
          + refGroup("Keyboard fallback", fallback)
          + refGroup("Launcher", launcher);
        return;
      }

      const inGame = [
        refRow("Move", movementKeycaps(previewPreset)),
        refRow("Buttons 1–6", actionKeycaps(previewPreset)),
        refRow("Coin", keycaps([{ key: "5", label: "5" }])),
        refRow("Start", keycaps([{ key: "1", label: "1" }])),
      ];
      const launcher = [
        refRow("Move", keycaps([
          { key: "up arrow", label: "↑/↓", title: "Arrow Up / Arrow Down" },
        ]) + `<span class="muted">or</span>` + keycaps([
          { key: "w", label: "W/S", title: "W / S" },
        ])),
        refRow("Hop", keycaps([
          { key: "left arrow", label: "←/→", title: "Arrow Left / Arrow Right" },
        ]) + `<span class="muted">or</span>` + keycaps([
          { key: "a", label: "A/D", title: "A / D" },
        ])),
        refRow("Open/Play", keycaps([{ key: "enter", label: "Enter" }])),
        refRow("Back", keycaps([{ key: "escape", label: "Esc" }])),
        refRow("Search", keycaps([{ key: "f1", label: "F1" }])),
      ];
      referenceEl.innerHTML = refGroup("In game", inGame) + refGroup("Launcher", launcher);
    }

    function keyboardRowsHtml() {
      const mapping = controls.getKeyboardVisualMap(previewPreset);
      const rows = [
        ["Backquote", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0", "Minus", "Equal", "Backspace:w-200"],
        ["Tab:w-150", "KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyO", "KeyP", "BracketLeft", "BracketRight", "Backslash:w-150"],
        ["CapsLock:w-175", "KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL", "Semicolon", "Quote", "Enter:w-225"],
        ["ShiftLeft:w-225", "KeyZ", "KeyX", "KeyC", "KeyV", "KeyB", "KeyN", "KeyM", "Comma", "Period", "Slash", "ShiftRight:w-225"],
        ["ControlLeft:w-150", "AltLeft:w-125", "Space:w-625", "AltRight:w-125", "ControlRight:w-150", "ArrowLeft", "ArrowUp", "ArrowDown", "ArrowRight"],
      ];
      return rows.map((row) => `<div class="kb-row">${row.map((entry) => {
        const [code, widthClass] = entry.split(":");
        const action = mapping[code] || "";
        const key = controls.codeToKey(code);
        const cls = `kb-key${action ? " is-mapped" : ""}${widthClass ? " " + widthClass : ""}`;
        const sub = action ? `<span class="kb-sub">${escapeHtml(action)}</span>` : `<span class="kb-sub">&nbsp;</span>`;
        return `<div class="${cls}" data-key="${escapeHtml(key)}" data-code="${escapeHtml(code)}" aria-label="${escapeHtml(keyLabel(code) + (action ? " — " + action : ""))}"><span class="kb-main">${escapeHtml(keyLabel(code))}</span>${sub}</div>`;
      }).join("")}</div>`).join("");
    }

    function compactKeyboardHtml() {
      const actionKeys = controls.getActionKeys(previewPreset).map((key, i) => ({
        key,
        label: key.toUpperCase(),
        sub: `B${i + 1}`,
        title: `Button ${i + 1}`,
      }));
      const cluster = (title, keys) => `<div class="kb-cluster"><span class="kb-cluster-label">${escapeHtml(title)}</span>${keys.map((k) => `<div class="kb-key is-mapped" data-key="${escapeHtml(k.key)}" title="${escapeHtml(k.title || "")}"><span class="kb-main">${escapeHtml(k.label)}</span><span class="kb-sub">${escapeHtml(k.sub || "")}</span></div>`).join("")}</div>`;
      const coinStart = [
        { key: "5", label: "5", sub: "Coin", title: "Coin" },
        { key: "1", label: "1", sub: "Start", title: "Start" },
      ];
      return `<div class="kb-compact">${cluster("Move", controls.getMovementKeys(previewPreset))}${cluster("Buttons", actionKeys)}${cluster("Coin / Start", coinStart)}</div>`;
    }

    function renderKeyboard() {
      if (!keyboardVisual) return;
      keyboardVisual.innerHTML = `<div class="kb-full">${keyboardRowsHtml()}</div>${compactKeyboardHtml()}`;
    }

    function renderGamepadStatus() {
      if (!gamepadLive) return;
      const chips = [
        ["a", "A"], ["b", "B"], ["x", "X"], ["y", "Y"], ["l1", "L1"], ["r1", "R1"],
        ["select", "View"], ["start", "Menu"], ["dpad", "D-Pad"],
      ];
      gamepadLive.innerHTML = `<div class="pad-status-line" id="pad-status-line">Gamepad: checking…</div><div class="pad-chips">${chips.map(([pad, label]) => `<span class="pad-chip" data-pad="${pad}">${label}</span>`).join("")}</div>`;
    }

    function updateGamepadStatus() {
      if (!isOpen() || previewPreset !== "gamepad") return;
      const gp = getPad();
      const line = controlsRoot.querySelector("#pad-status-line");
      if (line) {
        const mapNote = gp && gp.mapping !== "standard"
          ? ` <span class="device-warn">non-standard mapping — remap in EmulatorJS</span>`
          : "";
        const text = gp
          ? `Gamepad: <strong>${escapeHtml(gp.id || "connected")}</strong>${mapNote}`
          : "Gamepad: not detected. Press any button.";
        if (line.dataset.text !== text) {
          line.innerHTML = text;
          line.dataset.text = text;
        }
      }
      const pressed = new Set();
      if (gp) {
        const padMap = { 0: "a", 1: "b", 2: "x", 3: "y", 4: "l1", 5: "r1", 8: "select", 9: "start", 12: "dpad", 13: "dpad", 14: "dpad", 15: "dpad" };
        for (const [idx, pad] of Object.entries(padMap)) {
          if (gp.buttons[idx] && gp.buttons[idx].pressed) pressed.add(pad);
        }
        const axes = gp.axes || [];
        if (Math.abs(axes[0] || 0) > 0.5 || Math.abs(axes[1] || 0) > 0.5) pressed.add("stick");
      }
      controlsRoot.querySelectorAll("[data-pad]").forEach((el) => {
        if (el.classList.contains("pad-chip") || el.tagName === "KBD") {
          el.classList.toggle("is-pressed", pressed.has(el.dataset.pad));
        }
      });
    }

    function pollGamepad() {
      if (!isOpen() || previewPreset !== "gamepad") {
        gamepadRaf = null;
        return;
      }
      updateGamepadStatus();
      gamepadRaf = requestAnimationFrame(pollGamepad);
    }

    function startGamepadPolling() {
      if (gamepadRaf || !isOpen() || previewPreset !== "gamepad") return;
      gamepadRaf = requestAnimationFrame(pollGamepad);
    }

    function stopGamepadPolling() {
      if (gamepadRaf) {
        cancelAnimationFrame(gamepadRaf);
        gamepadRaf = null;
      }
      controlsRoot.querySelectorAll("[data-pad]").forEach((el) => el.classList.remove("is-pressed"));
    }

    function clearPressed() {
      controlsRoot.querySelectorAll(".is-pressed").forEach((el) => el.classList.remove("is-pressed"));
    }

    function highlightFromEvent(event, pressed) {
      if (!isOpen()) return false;
      const key = controls.normalizeEventKey(event.key);
      let matched = false;
      const selector = `[data-key="${typeof CSS !== "undefined" && CSS.escape ? CSS.escape(key) : String(key).replace(/["\\]/g, "\\$&")}"]`;
      controlsRoot.querySelectorAll(selector).forEach((el) => {
        if (el.classList.contains("kb-key") && !el.classList.contains("is-mapped")) return;
        el.classList.toggle("is-pressed", pressed);
        matched = true;
      });
      return matched;
    }

    function updateStatus() {
      if (!activeStatusEl) return;
      const active = controls.readStoredPreset(getStorage());
      const activeMeta = controls.getPresetMeta(active);
      const meta = controls.getPresetMeta(previewPreset);
      const isActive = active === previewPreset;
      const warning = storageWarning ? ` <span class="muted">· ${escapeHtml(storageWarning)}</span>` : "";
      if (isActive) {
        activeStatusEl.innerHTML = `Active preset: <strong>${escapeHtml(meta.label)}</strong> <span class="muted">· press keys to test</span>${warning}`;
      } else {
        activeStatusEl.innerHTML = `Previewing <strong>${escapeHtml(meta.label)}</strong> · active: ${escapeHtml(activeMeta.label)} <span class="muted">· applies next launch · press keys to test</span>${warning}`;
      }
      activeStatusEl.classList.toggle("is-preview", !isActive);
      if (applyBtn) {
        applyBtn.disabled = isActive;
        applyBtn.textContent = isActive ? "Active preset" : "Use this preset";
        applyBtn.classList.toggle("is-active", isActive);
      }
    }

    function syncUI() {
      const meta = controls.getPresetMeta(previewPreset);
      tabs.forEach((tab) => {
        const active = tab.dataset.config === previewPreset;
        tab.classList.toggle("is-active", active);
        tab.setAttribute("aria-selected", active ? "true" : "false");
        tab.tabIndex = active ? 0 : -1;
      });
      const activeTab = tabs.find((tab) => tab.dataset.config === previewPreset);
      if (activeTab && tabpanel) tabpanel.setAttribute("aria-labelledby", activeTab.id);
      renderReference();
      if (noteEl) noteEl.textContent = meta.note;
      if (meta.type === "keyboard") {
        if (keyboardVisual) keyboardVisual.classList.add("is-visible");
        if (visualImg) visualImg.hidden = true;
        if (gamepadLive) gamepadLive.classList.remove("is-visible");
        renderKeyboard();
        stopGamepadPolling();
      } else {
        if (keyboardVisual) keyboardVisual.classList.remove("is-visible");
        if (visualImg) {
          visualImg.hidden = false;
          visualImg.src = meta.image;
          visualImg.alt = meta.imageAlt;
        }
        if (gamepadLive) gamepadLive.classList.add("is-visible");
        renderGamepadStatus();
        startGamepadPolling();
      }
      updateStatus();
      clearPressed();
    }

    function activatePreset(name, focusTab) {
      previewPreset = controls.normalizePresetName(name);
      syncUI();
      if (focusTab) {
        const tab = tabs.find((t) => t.dataset.config === previewPreset);
        if (tab) tab.focus({ preventScroll: true });
      }
    }

    function onDocumentKeyDown(event) {
      if (!isOpen()) return;
      if (isBackKeyEvent(event)) return;
      if (event.key === "Tab") return;
      if (tabsEl && tabsEl.contains(document.activeElement) && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
        return;
      }
      const active = document.activeElement;
      const tag = active && active.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (active && active.isContentEditable)) return;
      const matched = highlightFromEvent(event, true);
      const scrollRegion = active === tabpanel || tag === "SUMMARY";
      if (matched && !scrollRegion && tag !== "BUTTON" && (event.key.startsWith("Arrow") || event.key === " ")) {
        event.preventDefault();
      }
    }

    function onDocumentKeyUp(event) {
      if (isOpen()) highlightFromEvent(event, false);
    }

    function refresh() {
      previewPreset = controls.readStoredPreset(getStorage());
      storageWarning = "";
      syncUI();
      updateDevicePanel();
    }

    function start() {
      previewPreset = controls.readStoredPreset(getStorage());
      storageWarning = "";
      syncUI();
      updateDevicePanel();
      if (previewPreset === "gamepad") startGamepadPolling();
    }

    function stop() {
      stopGamepadPolling();
      clearPressed();
    }

    tabs.forEach((tab) => {
      tab.addEventListener("click", () => activatePreset(tab.dataset.config));
    });

    if (tabsEl) {
      tabsEl.addEventListener("keydown", (event) => {
        const current = tabs.indexOf(document.activeElement);
        if (current === -1) return;
        let next = null;
        if (event.key === "ArrowRight") next = (current + 1) % tabs.length;
        else if (event.key === "ArrowLeft") next = (current - 1 + tabs.length) % tabs.length;
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = tabs.length - 1;
        if (next === null) return;
        event.preventDefault();
        activatePreset(tabs[next].dataset.config, true);
      });
    }

    if (applyBtn) {
      applyBtn.addEventListener("click", () => {
        const ok = controls.writeStoredPreset(getStorage(), previewPreset);
        storageWarning = ok ? "" : "session only — browser storage is unavailable";
        syncUI();
        const activeTab = tabs.find((tab) => tab.dataset.config === previewPreset);
        if (activeTab) activeTab.focus({ preventScroll: true });
      });
    }

    document.addEventListener("keydown", onDocumentKeyDown);
    document.addEventListener("keyup", onDocumentKeyUp);
    window.addEventListener("blur", clearPressed);

    window.ControlPresets = {
      getActive: () => controls.readStoredPreset(getStorage()),
      refresh,
      refreshDevice: updateDevicePanel,
      start,
      stop,
    };

    // Initial sync while hidden so the first open is instant.
    syncUI();
    updateDevicePanel();

    return { refresh, start, stop };
  }

  function getPad() {
    let pads = [];
    try { pads = navigator.getGamepads ? navigator.getGamepads() : []; } catch (_) { pads = []; }
    const dev = getDeviceApi();
    if (dev && typeof dev.selectPad === "function") {
      try { return dev.selectPad(pads); } catch (_) { /* fall through */ }
    }
    for (const p of pads) if (p && p.connected) return p;
    return null;
  }

  function getDeviceApi() {
    try { return window.WWWMAMEDevice || null; } catch (_) { return null; }
  }

  function isBackKeyEvent(event) {
    if (!event) return false;
    if (event.key === "Escape" || event.key === "Esc") return true;
    const dev = getDeviceApi();
    return !!(dev && typeof dev.isBackEvent === "function" && dev.isBackEvent(event));
  }

  function bindTestpad() {
    const settingsView = $("#settings-view");
    const section = $("#settings-testpad") || settingsView;
    const status = section ? section.querySelector("#testpad-status") : null;
    const padInfo = section ? section.querySelector("#testpad-pad-info") : null;
    const warning = section ? section.querySelector("#testpad-warning") : null;
    const hintsEl = section ? section.querySelector("#testpad-hints") : null;
    const actionStatus = section ? section.querySelector("#testpad-action-status") : null;
    const rumbleBtn = section ? section.querySelector("#testpad-rumble-btn") : null;
    const resetBtn = section ? section.querySelector("#testpad-reset-btn") : null;
    const dotLeft = section ? section.querySelector("#testpad-stick-dot") : null;
    const dotRight = section ? section.querySelector("#testpad-stick-dot-r") : null;
    const axEls = [0, 1, 2, 3].map((i) => (section ? section.querySelector(`#testpad-ax${i}`) : null));
    const dpad = section ? section.querySelector("#testpad-dpad") : null;
    let raf = null;
    let active = false;

    function isOpen() {
      return !!(active && section && settingsView && !settingsView.hidden);
    }

    function setActionStatus(text) {
      if (actionStatus) actionStatus.textContent = text == null ? "" : String(text);
    }

    function renderHints() {
      if (!hintsEl) return;
      const dev = getDeviceApi();
      if (!dev) { hintsEl.innerHTML = ""; return; }
      const info = dev.detectBrowser();
      const items = dev.hints(info).slice();
      const pad = getPad();
      if (pad) {
        const issue = dev.padIssue(pad);
        if (issue) items.unshift(dev.padIssueText(issue));
      }
      hintsEl.innerHTML = items.map((h) => `<li>${escapeHtml(h)}</li>`).join("");
    }

    function renderPad() {
      raf = null;
      if (!isOpen()) return;
      const gp = getPad();
      const dev = getDeviceApi();
      if (status) {
        status.textContent = gp ? `Connected: ${gp.id || "gamepad"}` : "No gamepad detected. Press any button.";
        status.style.color = gp ? "#d8d2c7" : "#ffcc66";
      }
      if (padInfo) {
        if (gp) {
          const fam = dev ? dev.padFamilyLabel(gp) : { family: "generic" };
          const famName = fam.family === "generic" ? "generic" : fam.family;
          const mapName = gp.mapping === "standard" ? "standard mapping" : "non-standard mapping";
          const buttonCount = gp.buttons ? gp.buttons.length : 0;
          const axisCount = gp.axes ? gp.axes.length : 0;
          padInfo.textContent = `Mapping: ${mapName} · Layout: ${famName} · Buttons: ${buttonCount} · Axes: ${axisCount}`;
        } else {
          padInfo.textContent = "Waiting for a controller — browsers hide idle gamepads until a button is pressed.";
        }
      }
      if (warning) {
        const issue = gp
          ? (dev ? dev.padIssue(gp) : (gp.mapping === "standard" ? null : "non-standard"))
          : "no-pad";
        const text = dev ? dev.padIssueText(issue) : (issue ? "Press any button or check mapping." : "");
        if (issue && issue !== "no-pad") {
          warning.hidden = false;
          warning.textContent = text;
          warning.dataset.issue = issue;
        } else {
          warning.hidden = true;
          warning.textContent = "";
          delete warning.dataset.issue;
        }
      }
      if (section) {
        section.querySelectorAll(".testpad-btn[data-idx]").forEach((b) => {
          const i = Number(b.dataset.idx);
          const btn = gp && gp.buttons ? gp.buttons[i] : null;
          const value = btn ? (typeof btn === "number" ? btn : Number(btn.value) || 0) : 0;
          const pressed = !!(btn && (btn.pressed || value > 0.5));
          b.classList.toggle("is-pressed", pressed);
          const meter = b.querySelector(".testpad-meter > span");
          if (meter) meter.style.width = `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
        });
      }
      const axes = gp && gp.axes ? gp.axes : [];
      for (let i = 0; i < 4; i += 1) {
        const v = Number(axes[i] || 0);
        if (axEls[i]) axEls[i].textContent = v.toFixed(2);
      }
      const lx = Number(axes[0] || 0);
      const ly = Number(axes[1] || 0);
      const rx = Number(axes[2] || 0);
      const ry = Number(axes[3] || 0);
      if (dotLeft) {
        dotLeft.style.left = (50 + Math.max(-1, Math.min(1, lx)) * 35) + "%";
        dotLeft.style.top = (50 + Math.max(-1, Math.min(1, ly)) * 35) + "%";
      }
      if (dotRight) {
        dotRight.style.left = (50 + Math.max(-1, Math.min(1, rx)) * 35) + "%";
        dotRight.style.top = (50 + Math.max(-1, Math.min(1, ry)) * 35) + "%";
      }
      const dirs = [];
      if (gp && gp.buttons) {
        if (gp.buttons[12] && gp.buttons[12].pressed) dirs.push("Up");
        if (gp.buttons[13] && gp.buttons[13].pressed) dirs.push("Down");
        if (gp.buttons[14] && gp.buttons[14].pressed) dirs.push("Left");
        if (gp.buttons[15] && gp.buttons[15].pressed) dirs.push("Right");
      }
      if (dpad) dpad.textContent = dirs.join("+") || "—";
      raf = requestAnimationFrame(renderPad);
    }

    function start() {
      active = true;
      renderHints();
      if (window.ControlPresets && typeof window.ControlPresets.refreshDevice === "function") {
        try { window.ControlPresets.refreshDevice(); } catch (_) { /* ignore */ }
      }
      if (!isOpen() || raf) return;
      raf = requestAnimationFrame(renderPad);
    }

    function stop() {
      active = false;
      if (raf) {
        cancelAnimationFrame(raf);
        raf = null;
      }
    }

    if (rumbleBtn) {
      rumbleBtn.addEventListener("click", async () => {
        const gp = getPad();
        const actuator = gp && gp.vibrationActuator;
        if (!actuator || typeof actuator.playEffect !== "function") {
          setActionStatus("Rumble is not supported by this browser/controller (Chrome/Edge and Safari 16.4+ only).");
          return;
        }
        try {
          await actuator.playEffect("dual-rumble", {
            startDelay: 0,
            duration: 400,
            weakMagnitude: 0.6,
            strongMagnitude: 0.8,
          });
          setActionStatus("Rumble sent to the controller.");
        } catch (e) {
          setActionStatus("Rumble failed: " + (e && e.message ? e.message : String(e)));
        }
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", async () => {
        let gameKey = "";
        try {
          const state = window.Player && typeof window.Player.getState === "function" ? window.Player.getState() : null;
          const activeGame = state && state.activeGame ? state.activeGame : null;
          gameKey = activeGame ? gameKeyFor(activeGame) : "";
        } catch (_) { /* ignore */ }
        if (!gameKey) {
          const g = getSelectedGame();
          gameKey = gameKeyFor(g);
        }
        if (!gameKey) {
          setActionStatus("Select a game first to reset its in-game remaps.");
          return;
        }
        let resetCount = 0;
        try {
          // Ensure per-game control metadata (mapping class) is loaded even if
          // no game has been launched in this page session.
          if (window.GameControls && typeof window.GameControls.load === "function") {
            try { await window.GameControls.load(); } catch (_) { /* use fallback */ }
          }
          const storage = getStorage();
          const controlsApi = window.WWWMAMEControls;
          const presetName = controlsApi && typeof controlsApi.readStoredPreset === "function"
            ? controlsApi.readStoredPreset(storage)
            : "gamepad";
          let mappingClass = "fbneo-generic";
          try {
            const entry = window.GameControls && typeof window.GameControls.getEntry === "function"
              ? window.GameControls.getEntry(String(gameKey).split(":").pop())
              : null;
            if (entry && entry.mappingClass) mappingClass = entry.mappingClass;
          } catch (_) { /* default mapping class */ }
          const defaultControls = controlsApi && typeof controlsApi.getControlsForPreset === "function"
            ? controlsApi.getControlsForPreset(presetName, mappingClass)
            : { 0: {}, 1: {}, 2: {}, 3: {} };
          if (storage && typeof storage.length === "number" && typeof storage.key === "function") {
            const keys = [];
            for (let i = 0; i < storage.length; i += 1) {
              const k = storage.key(i);
              if (k && k.startsWith("ejs-") && k.endsWith("-settings") && k.includes(`-${gameKey}-`)) keys.push(k);
            }
            keys.forEach((k) => {
              let handled = false;
              try {
                const raw = storage.getItem(k);
                const parsed = raw ? JSON.parse(raw) : null;
                if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && "controlSettings" in parsed) {
                  // EmulatorJS requires controlSettings to be an Object on load;
                  // restore preset defaults while keeping settings/cheats.
                  parsed.controlSettings = JSON.parse(JSON.stringify(defaultControls));
                  storage.setItem(k, JSON.stringify(parsed));
                  handled = true;
                }
              } catch (_) { /* fall through to remove */ }
              if (!handled) {
                storage.removeItem(k);
                handled = true;
              }
              if (handled) resetCount += 1;
            });
          }
        } catch (_) { /* ignore */ }
        setActionStatus(resetCount > 0
          ? `Cleared saved control remaps for ${gameKey}. Other EmulatorJS settings were kept. Reload the game to use preset defaults.`
          : `No saved in-game remaps found for ${gameKey}.`);
      });
    }

    return { start, stop };
  }

  function defaultAppearance() {
    let reduceMotion = false;
    try {
      reduceMotion = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch (_) {
      reduceMotion = false;
    }
    return {
      version: 1,
      reduceMotion,
      sceneMotion: true,
      scanlines: true,
    };
  }

  function normalizeAppearancePrefs(raw, defaults) {
    const base = defaults || defaultAppearance();
    if (!raw || typeof raw !== "object" || Array.isArray(raw) || raw.version !== 1) return null;
    return {
      version: 1,
      reduceMotion: typeof raw.reduceMotion === "boolean" ? raw.reduceMotion : base.reduceMotion,
      sceneMotion: typeof raw.sceneMotion === "boolean" ? raw.sceneMotion : base.sceneMotion,
      scanlines: typeof raw.scanlines === "boolean" ? raw.scanlines : base.scanlines,
    };
  }

  function readStoredAppearance() {
    const defaults = defaultAppearance();
    let parsed = null;
    try {
      const storage = getStorage();
      const raw = storage && typeof storage.getItem === "function"
        ? storage.getItem(APPEARANCE_STORAGE_KEY)
        : null;
      if (typeof raw === "string" && raw !== "") parsed = JSON.parse(raw);
    } catch (_) {
      parsed = null;
    }
    const prefs = normalizeAppearancePrefs(parsed, defaults);
    if (prefs) return { prefs, saved: true };
    return { prefs: defaults, saved: false };
  }

  function writeStoredAppearance(prefs) {
    try {
      const storage = getStorage();
      if (!storage || typeof storage.setItem !== "function") return false;
      storage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({
        version: 1,
        reduceMotion: !!prefs.reduceMotion,
        sceneMotion: !!prefs.sceneMotion,
        scanlines: !!prefs.scanlines,
      }));
      return true;
    } catch (_) {
      return false;
    }
  }

  function applyAppearance(prefs) {
    const root = document.documentElement;
    if (!root) return;
    if (root.dataset) {
      root.dataset.motion = prefs.reduceMotion ? "reduce" : "full";
      root.dataset.sceneMotion = prefs.sceneMotion ? "on" : "off";
      root.dataset.scanlines = prefs.scanlines ? "on" : "off";
    } else if (typeof root.setAttribute === "function") {
      root.setAttribute("data-motion", prefs.reduceMotion ? "reduce" : "full");
      root.setAttribute("data-scene-motion", prefs.sceneMotion ? "on" : "off");
      root.setAttribute("data-scanlines", prefs.scanlines ? "on" : "off");
    }
  }

  function bindSettings(handles) {
    const opts = handles && typeof handles === "object" ? handles : {};
    const helpHandle = opts.helpHandle || null;
    const testpadHandle = opts.testpadHandle || null;

    const settingsView = $("#settings-view");
    const settingsBackBtn = $("#settings-back-btn");
    const settingsBtn = $("#settings-btn");
    const launcher = $("#launcher");
    const playerView = $("#player-view");
    const playerControlsBtn = $("#player-controls-btn");
    const playerTestpadBtn = $("#player-testpad-btn");
    const motionCheckbox = $("#setting-motion");
    const sceneMotionCheckbox = $("#setting-scene-motion");
    const scanlinesCheckbox = $("#setting-scanlines");

    const loadedAppearance = readStoredAppearance();
    const appearance = loadedAppearance.prefs;
    let appearanceSaved = loadedAppearance.saved;
    let lastFocused = null;

    function syncAppearanceControls() {
      if (motionCheckbox) motionCheckbox.checked = !!appearance.reduceMotion;
      if (sceneMotionCheckbox) sceneMotionCheckbox.checked = !!appearance.sceneMotion;
      if (scanlinesCheckbox) scanlinesCheckbox.checked = !!appearance.scanlines;
    }

    function updateAppearance() {
      appearanceSaved = true;
      applyAppearance(appearance);
      syncAppearanceControls();
      writeStoredAppearance(appearance);
      if (appearance.reduceMotion && stageView && typeof stageView.cancelMotion === "function") {
        stageView.cancelMotion();
      }
    }

    applyAppearance(appearance);
    syncAppearanceControls();

    if (motionCheckbox) {
      motionCheckbox.addEventListener("change", () => {
        appearance.reduceMotion = !!motionCheckbox.checked;
        updateAppearance();
      });
    }
    if (sceneMotionCheckbox) {
      sceneMotionCheckbox.addEventListener("change", () => {
        appearance.sceneMotion = !!sceneMotionCheckbox.checked;
        updateAppearance();
      });
    }
    if (scanlinesCheckbox) {
      scanlinesCheckbox.addEventListener("change", () => {
        appearance.scanlines = !!scanlinesCheckbox.checked;
        updateAppearance();
      });
    }

    try {
      if (window.matchMedia) {
        const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
        if (mq) {
          const onMotionChange = (event) => {
            if (appearanceSaved) return;
            appearance.reduceMotion = !!(event && typeof event.matches === "boolean" ? event.matches : mq.matches);
            applyAppearance(appearance);
            syncAppearanceControls();
            if (appearance.reduceMotion && stageView && typeof stageView.cancelMotion === "function") {
              stageView.cancelMotion();
            }
          };
          if (typeof mq.addEventListener === "function") mq.addEventListener("change", onMotionChange);
          else if (typeof mq.addListener === "function") mq.addListener(onMotionChange);
        }
      }
    } catch (_) { /* ignore */ }

    function isSettingsOpen() {
      return !!(settingsView && !settingsView.hidden);
    }

    function normalizeSectionId(value) {
      let s = typeof value === "string" ? value.trim() : "";
      if (!s) return "";
      if (s.charAt(0) === "#") s = s.slice(1);
      if (!s) return "";
      if (s.indexOf("settings-") !== 0) s = "settings-" + s;
      return s;
    }

    function getSectionElement(target) {
      if (!settingsView) return null;
      const id = normalizeSectionId(target);
      if (!id) return null;
      const el = document.getElementById(id);
      if (el && settingsView.contains(el)) return el;
      return null;
    }

    function navButtons() {
      if (!settingsView) return [];
      return Array.from(settingsView.querySelectorAll("[data-settings-target]"));
    }

    function navTargetId(btn) {
      if (!btn) return "";
      const raw = btn.dataset
        ? btn.dataset.settingsTarget
        : (typeof btn.getAttribute === "function" ? btn.getAttribute("data-settings-target") : "");
      return normalizeSectionId(raw);
    }

    function setActiveNav(sectionId) {
      navButtons().forEach((btn) => {
        const match = !!sectionId && navTargetId(btn) === sectionId;
        if (match) btn.setAttribute("aria-current", "true");
        else btn.removeAttribute("aria-current");
      });
    }

    function scrollToSection(sectionEl) {
      if (!settingsView || !sectionEl) return;
      const behavior = appearance.reduceMotion ? "auto" : "smooth";
      const isTop = sectionEl.id === "settings-controls" || !sectionEl.previousElementSibling;
      if (isTop) {
        try { settingsView.scrollTop = 0; } catch (_) { /* ignore */ }
        return;
      }
      try {
        sectionEl.scrollIntoView({ behavior, block: "start" });
      } catch (_) {
        try { sectionEl.scrollIntoView(); } catch (_) { /* ignore */ }
      }
    }

    function activateSection(name, shouldScroll) {
      if (!settingsView) return null;
      let sectionEl = getSectionElement(name);
      if (!sectionEl) sectionEl = getSectionElement("controls");
      const id = sectionEl ? sectionEl.id : "";
      setActiveNav(id);
      if (sectionEl && shouldScroll) scrollToSection(sectionEl);
      return sectionEl;
    }

    function openSettings(options) {
      if (!settingsView) return;
      if (stageView && typeof stageView.finishIntro === "function") stageView.finishIntro();
      const o = options && typeof options === "object" ? options : {};
      const fromPlayer = !!o.fromPlayer;
      const section = typeof o.section === "string" && o.section.trim() ? o.section.trim() : "controls";
      if (!settingsView.hidden) {
        activateSection(section, true);
        return;
      }

      const returnFocus = fromPlayer && o.returnFocus && typeof o.returnFocus.focus === "function"
        ? o.returnFocus
        : null;
      lastFocused = returnFocus || document.activeElement;
      settingsView.hidden = false;

      if (launcher) {
        try { if ("inert" in launcher) launcher.inert = true; } catch (_) { /* ignore */ }
      }
      const playerVisible = !!(playerView && !playerView.hidden);
      if (playerVisible && playerView) {
        try { if ("inert" in playerView) playerView.inert = true; } catch (_) { /* ignore */ }
      }
      if (window.Player && typeof window.Player.pauseForOverlay === "function" && (playerVisible || fromPlayer)) {
        try { window.Player.pauseForOverlay("settings"); } catch (_) { /* ignore */ }
      }

      if (settingsView.dataset) settingsView.dataset.origin = fromPlayer ? "player" : "launcher";
      if (settingsBackBtn) {
        settingsBackBtn.textContent = (fromPlayer || playerVisible) ? "← Back to game" : "← Back";
      }

      if (helpHandle) {
        if (typeof helpHandle.refresh === "function") helpHandle.refresh();
        if (typeof helpHandle.start === "function") helpHandle.start();
      }
      if (testpadHandle && typeof testpadHandle.start === "function") testpadHandle.start();

      activateSection(section, true);

      if (settingsBackBtn) {
        try { settingsBackBtn.focus({ preventScroll: true }); } catch (_) {
          try { settingsBackBtn.focus(); } catch (_) { /* ignore */ }
        }
      }
    }

    function closeSettings() {
      if (!settingsView || settingsView.hidden) return;
      if (helpHandle && typeof helpHandle.stop === "function") helpHandle.stop();
      if (testpadHandle && typeof testpadHandle.stop === "function") testpadHandle.stop();

      const origin = settingsView.dataset ? settingsView.dataset.origin : "";
      settingsView.hidden = true;

      if (launcher) {
        try { launcher.inert = false; } catch (_) { /* ignore */ }
      }
      if (playerView) {
        try { playerView.inert = false; } catch (_) { /* ignore */ }
      }
      const playerVisible = !!(playerView && !playerView.hidden);
      if (playerVisible || origin === "player") {
        if (window.Player && typeof window.Player.resumeFromOverlay === "function") {
          try { window.Player.resumeFromOverlay("settings"); } catch (_) { /* ignore */ }
        }
      }

      let target = lastFocused;
      lastFocused = null;
      // On compact touch HUDs the menu panel closes after choosing Settings;
      // fall back to the menu toggle instead of focusing a hidden button.
      if (target && typeof target.getClientRects === "function" && target.getClientRects().length === 0) {
        const toggle = document.getElementById("player-hud-toggle");
        if (toggle && typeof toggle.getClientRects === "function" && toggle.getClientRects().length > 0) target = toggle;
      }
      if (target && (target.isConnected === undefined || target.isConnected) && typeof target.focus === "function") {
        try { target.focus({ preventScroll: true }); } catch (_) {
          try { target.focus(); } catch (_) { /* ignore */ }
        }
      }
    }

    function focusableInSettings() {
      if (!settingsView) return [];
      const selector = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
      return Array.from(settingsView.querySelectorAll(selector)).filter((el) => {
        if (!el || el.hidden) return false;
        if (el.closest && el.closest("[hidden]")) return false;
        if (el.getAttribute && el.getAttribute("aria-hidden") === "true") return false;
        if (typeof el.getClientRects === "function") {
          try {
            if (el.getClientRects().length === 0) return false;
          } catch (_) { /* ignore */ }
        }
        return true;
      });
    }

    function onSettingsKeyDown(event) {
      if (!isSettingsOpen()) return;
      if (isBackKeyEvent(event)) {
        event.preventDefault();
        if (typeof event.stopPropagation === "function") event.stopPropagation();
        if (typeof event.stopImmediatePropagation === "function") event.stopImmediatePropagation();
        closeSettings();
        return;
      }
      if (event.key !== "Tab") return;
      const nodes = focusableInSettings();
      if (!nodes.length) {
        event.preventDefault();
        return;
      }
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const active = document.activeElement;
      const inside = !!(active && settingsView.contains(active));
      if (event.shiftKey) {
        if (!inside || active === first) {
          event.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last) {
        event.preventDefault();
        first.focus();
      }
    }

    if (settingsView) {
      navButtons().forEach((btn) => {
        btn.addEventListener("click", () => {
          const target = btn.dataset
            ? btn.dataset.settingsTarget
            : (typeof btn.getAttribute === "function" ? btn.getAttribute("data-settings-target") : "");
          activateSection(target, true);
        });
      });
      document.addEventListener("keydown", onSettingsKeyDown);
    }

    if (settingsBtn) settingsBtn.addEventListener("click", () => {
      if (stageView && typeof stageView.finishIntro === "function") stageView.finishIntro();
      openSettings({});
    });
    if (settingsBackBtn) settingsBackBtn.addEventListener("click", closeSettings);
    if (playerControlsBtn) {
      playerControlsBtn.addEventListener("click", () => openSettings({ section: "controls", fromPlayer: true, returnFocus: playerControlsBtn }));
    }
    if (playerTestpadBtn) {
      playerTestpadBtn.addEventListener("click", () => openSettings({ section: "testpad", fromPlayer: true, returnFocus: playerTestpadBtn }));
    }
  }

  function bindPWA() {
    let deferred = null;
    const btn = $("#install-btn");
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferred = e;
      if (btn) btn.hidden = false;
    });
    if (btn) {
      btn.addEventListener("click", async () => {
        if (!deferred) return;
        const event = deferred;
        deferred = null;
        try { event.prompt(); } catch (_) { /* ignore */ }
        try { await event.userChoice; } catch (_) { /* ignore */ }
        btn.hidden = true;
      });
    }
    if ("serviceWorker" in navigator) {
      window.addEventListener("load", () => {
        navigator.serviceWorker.register("./sw.js").catch(() => {});
      });
    }
  }

  function isMenuBlocked() {
    const playerView = $("#player-view");
    const launcher = $("#launcher");
    const settingsView = $("#settings-view");
    const gameControlsOverlay = $("#game-controls-overlay");
    if (playerView && !playerView.hidden) return true;
    if (launcher && launcher.hidden) return true;
    if (settingsView && !settingsView.hidden) return true;
    if (gameControlsOverlay && !gameControlsOverlay.hidden) return true;
    return false;
  }

  function createStageView() {
    const api = window.StageView;
    if (!api || typeof api.createStageView !== "function") return null;
    const launcher = $("#launcher");
    const stage = $("#stage");
    const root = launcher || stage;
    if (!root) return null;
    try {
      return api.createStageView({
        root,
        stage,
        heroImage: "assets/arcade-hero.webp",
        onSelect: (key, direction) => {
          if (controller) controller.selectKey(key, direction);
        },
        onActivate: () => {
          if (controller) controller.activate();
        },
        onStep: (delta) => {
          if (!controller) return false;
          return controller.moveBy(delta);
        },
        onGoTo: (path) => {
          if (!controller) return;
          const result = controller.goTo(path);
          if (result && stageView && typeof stageView.focus === "function") stageView.focus();
        },
      });
    } catch (error) {
      console.error("Stage view unavailable", error);
      return null;
    }
  }

  function updateCatalogMeta(entries) {
    const metaEl = $("#settings-catalog-meta");
    if (!metaEl) return;
    const count = Array.isArray(entries) ? entries.length : 0;
    let platformCount = 0;
    try {
      if (registry && typeof registry.list === "function") {
        const list = registry.list();
        platformCount = Array.isArray(list) ? list.length : 0;
      }
    } catch (_) { /* ignore */ }
    metaEl.textContent = `${count.toLocaleString()} ${count === 1 ? "game" : "games"} · ${platformCount.toLocaleString()} ${platformCount === 1 ? "platform" : "platforms"} · catalog loaded`;
  }

  async function init() {
    setGameActionsEnabled(false);
    bindInput();
    const helpHandle = bindHelp();
    const testpadHandle = bindTestpad();
    bindSettings({ helpHandle, testpadHandle });
    bindPWA();
    await loadFavorites();
    try {
      await Catalog.load();
      registry = window.PlatformRegistry.getCurrent();
      if (!registry) throw new Error("Platform registry is unavailable");
      const entries = typeof Catalog.getAll === "function" ? Catalog.getAll() : [];
      model = MenuModel.buildMenu({ entries, registry, favorites: Array.from(favoriteKeys) });
      const store = MenuStore.createStore(MenuStore.getDefaultStorage());
      stageView = createStageView();
      controller = MenuController.createMenuController({
        model,
        store,
        startSinglePlatform: true,
        onChange: (snapshot) => {
          currentSnapshot = snapshot;
          renderMenu(snapshot);
        },
        onLaunch: (game) => tryAutoPlay(game),
        onSearchChange: (value) => {
          if (searchInput && searchInput.value !== value) searchInput.value = value;
        },
      });
      currentSnapshot = controller.getSnapshot();
      renderMenu(currentSnapshot);
      const startEffect = typeof controller.consumeStartEffect === "function"
        ? controller.consumeStartEffect()
        : (currentSnapshot && currentSnapshot.startEffect);
      if (startEffect === "letter-intro"
          && stageView
          && typeof stageView.startLetterIntro === "function") {
        stageView.startLetterIntro(currentSnapshot);
      }
      menuInput = MenuInput.createMenuInput({
        controller,
        searchInput,
        focusTarget: () => {
          if (stageView && typeof stageView.focus === "function") stageView.focus();
        },
        isBlocked: isMenuBlocked,
        beforeInput: () => {
          if (stageView && typeof stageView.finishIntro === "function") stageView.finishIntro();
        },
      });
      updateCatalogMeta(entries);
      setStatus("");
    } catch (e) {
      setStatus(`Catalog load failed: ${e.message || e}`);
      console.error(e);
    }
  }

  setGameActionsEnabled(false);

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
