(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);

  function getStorage() {
    try { return window.localStorage; } catch (_) { return null; }
  }

  const wheelEl = $("#wheel");
  const wheelEyebrowEl = $("#wheel-eyebrow");
  const breadcrumbEl = $("#menu-breadcrumb");
  const wheelLiveEl = $("#wheel-live");
  const searchInput = $("#search-input");
  const countEl = $("#result-count");
  const statusEl = $("#catalog-status");
  const playBtn = $("#play-btn");
  const playInput = $("#play-rom-input");
  const pickLabel = $("#pick-rom-label");
  const defaultPickTitle = pickLabel && typeof pickLabel.getAttribute === "function"
    ? (pickLabel.getAttribute("title") || "Pick a local ROM file manually")
    : "Pick a local ROM file manually";

  const preview = {
    title: $("#preview-title"),
    system: $("#preview-system"),
    meta: $("#preview-meta"),
    desc: $("#preview-desc"),
    maker: $("#preview-maker"),
    year: $("#preview-year"),
    rom: $("#preview-rom"),
    status: $("#preview-status"),
    logo: $("#preview-logo"),
    sub: $("#preview-sub"),
    bg: $("#preview-bg"),
    note: $("#preview-note"),
    img: $("#preview-image"),
    shot: $("#preview-shot"),
    artFallback: $("#preview-art-fallback"),
  };

  let currentSnapshot = null;
  let controller = null;
  let wheelView = null;
  let menuInput = null;
  let registry = null;
  let pendingPickerGame = null;
  let launchAttemptToken = 0;

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;" }[c]));
  }

  function initials(title) {
    return title.split(/[^A-Za-z0-9]+/).filter(Boolean).slice(0, 3).map(w => w[0]).join("").toUpperCase().slice(0, 4) || "ARC";
  }

  function colorFor(id) {
    let h = 0;
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360;
    return `radial-gradient(circle at 70% 25%, hsla(${h}, 90%, 65%, .28), transparent 38%), radial-gradient(circle at 20% 80%, hsla(${(h+60)%360}, 90%, 65%, .20), transparent 35%)`;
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
      statusEl.textContent = "Selection changed. Launch cancelled.";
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

  function formatButtonsControl(g) {
    if (!g) return "—";
    const control = typeof g.control === "string" ? g.control.trim() : "";
    const raw = g.buttons;
    let buttons = "";
    if (raw !== null && raw !== undefined && raw !== "") {
      if (typeof raw === "number" && Number.isFinite(raw)) {
        buttons = raw === 1 ? "1 button" : `${raw} buttons`;
      } else {
        const s = String(raw).trim();
        if (s) {
          const n = Number(s);
          if (Number.isFinite(n) && String(n) === s) buttons = n === 1 ? "1 button" : `${n} buttons`;
          else buttons = s;
        }
      }
    }
    if (buttons && control) {
      if (control.toLowerCase().includes(buttons.toLowerCase())) return control;
      return `${buttons} · ${control}`;
    }
    return buttons || control || "—";
  }

  function renderBreadcrumb(snapshot) {
    if (!breadcrumbEl) return;
    const crumbs = snapshot && Array.isArray(snapshot.breadcrumb) ? snapshot.breadcrumb : [];
    while (breadcrumbEl.firstChild) breadcrumbEl.removeChild(breadcrumbEl.firstChild);
    if (crumbs.length === 0) {
      breadcrumbEl.hidden = true;
      return;
    }
    breadcrumbEl.hidden = false;
    crumbs.forEach((crumb, index) => {
      if (index > 0) {
        const sep = document.createElement("span");
        sep.className = "crumb-sep";
        sep.setAttribute("aria-hidden", "true");
        sep.textContent = "›";
        breadcrumbEl.appendChild(sep);
      }
      const label = crumb && crumb.label !== undefined && crumb.label !== null ? String(crumb.label) : "";
      const path = crumb && typeof crumb.path === "string" ? crumb.path : null;
      const isCurrent = index === crumbs.length - 1 || path === null;
      if (isCurrent) {
        const span = document.createElement("span");
        span.className = "is-current";
        span.setAttribute("aria-current", "page");
        span.textContent = label;
        breadcrumbEl.appendChild(span);
      } else {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = label;
        btn.addEventListener("click", () => {
          if (controller) controller.goTo(path);
          if (wheelView) wheelView.focus();
        });
        breadcrumbEl.appendChild(btn);
      }
    });
  }

  function updateLiveAnnouncement(snapshot) {
    if (!wheelLiveEl) return;
    const transition = snapshot && typeof snapshot.transition === "string" ? snapshot.transition : "";
    if (transition === "init") return;
    const items = snapshot && Array.isArray(snapshot.items) ? snapshot.items : [];
    const count = items.length;
    const wheel = snapshot && snapshot.wheel ? snapshot.wheel : {};
    const eyebrow = typeof wheel.eyebrow === "string" && wheel.eyebrow.trim() !== "" ? wheel.eyebrow.trim() : "Library";
    const title = typeof wheel.title === "string" ? wheel.title.trim() : "";
    const selectedItem = snapshot && snapshot.selectedItem ? snapshot.selectedItem : null;
    const isSearch = !!(snapshot && (snapshot.isSearch || snapshot.searching || snapshot.level === "search" || wheel.level === "search"));
    const totalCount = snapshot && Number.isFinite(snapshot.searchTotal)
      ? Math.max(0, Math.floor(snapshot.searchTotal))
      : count;
    const searchTruncated = isSearch && ((snapshot && snapshot.searchTruncated === true) || totalCount > count);
    let text = "";
    if (count === 0) {
      if (isSearch) {
        const query = snapshot && typeof snapshot.query === "string" ? snapshot.query.trim() : "";
        text = `No games match "${query}".`;
      } else {
        text = "No items.";
      }
    } else {
      const selectedIndex = snapshot && Number.isInteger(snapshot.selectedIndex) && snapshot.selectedIndex >= 0
        ? snapshot.selectedIndex
        : 0;
      const label = selectedItem
        ? (selectedItem.label !== undefined && selectedItem.label !== null
          ? String(selectedItem.label)
          : String(selectedItem.title || selectedItem.key || ""))
        : "";
      const meta = selectedItem && selectedItem.kind === "category" && selectedItem.meta
        ? String(selectedItem.meta)
        : "";
      const truncationNote = searchTruncated ? ` ${count} of ${totalCount} results.` : "";
      if (transition === "move" || transition === "hop") {
        text = `${label}${meta ? ", " + meta : ""}. ${selectedIndex + 1} of ${count}.${truncationNote}`;
      } else {
        const head = eyebrow && title ? `${eyebrow} — ${title}` : (title || eyebrow);
        text = `${head}. ${label}${meta ? ", " + meta : ""}. ${selectedIndex + 1} of ${count}.${truncationNote}`;
      }
    }
    if (!text) return;
    if (wheelLiveEl.textContent !== text) wheelLiveEl.textContent = text;
  }

  function renderGamePreview(item) {
    const g = item && item.game ? item.game : {};
    let launchInfo = null;
    try {
      launchInfo = prepareGameLaunch(g).info;
    } catch (_) {
      launchInfo = null;
    }
    const platformId = launchInfo ? launchInfo.platform.id : canonicalPlatformId(item, g);
    const resolvedCore = launchInfo
      ? launchInfo.core
      : (typeof g.core === "string" && g.core.trim() ? g.core.trim().toLowerCase() : "");
    const resolvedRomFileName = launchInfo
      ? launchInfo.romFileName
      : (typeof g.romFileName === "string" ? g.romFileName.trim() : "");
    preview.title.textContent = g.title;
    preview.system.textContent = `${(platformId || "mame").toUpperCase()} / ${(resolvedCore || "—").toUpperCase()}`;
    const dev = displayDeveloper(g);
    const buttonsControl = formatButtonsControl(g);
    const metaBits = [dev !== "—" ? dev : g.manufacturer, g.year, g.genre, g.players ? `${g.players}P` : "", buttonsControl !== "—" ? buttonsControl : null, resolvedRomFileName].filter(Boolean);
    preview.meta.textContent = metaBits.join("  •  ");
    preview.desc.textContent = g.description || "Load your own legally obtained ROM file to play.";
    preview.maker.textContent = dev;
    preview.year.textContent = g.year ? String(g.year) : "—";
    preview.rom.textContent = [resolvedRomFileName, resolvedCore].filter(Boolean).join(" / ") || "—";
    preview.status.textContent = [g.genre || null, g.players ? `${g.players} players` : null, buttonsControl !== "—" ? buttonsControl : null].filter(Boolean).join(" • ") || g.status || "—";
    preview.logo.textContent = initials(g.title);
    preview.sub.textContent = dev !== "—" ? dev : "Arcade";
    preview.bg.style.background = colorFor(g.id || g.title);
    const img = g.image || (platformId === "mame" && g.id
      ? `https://adb.arcadeitalia.net/media/mame/machines/${encodeURIComponent(g.id)}/ingame`
      : "");
    setPreviewImage(img, g.title);
    let sourceHint;
    if (g.romUrl) {
      sourceHint = "configured web source";
    } else if (launchInfo && launchInfo.localUrls.length > 0) {
      sourceHint = launchInfo.localUrls.join(" or ");
    } else {
      sourceHint = `./roms/${resolvedRomFileName || "<rom>.zip"}`;
    }
    preview.note.textContent = g.romUrl
      ? `Selected: ${g.title}. Play will try the ${sourceHint} first, or you can pick a local ROM file. No ROM is bundled in this repo.`
      : `Selected: ${g.title}. Play will try ${sourceHint} first, or you can pick a local ROM file. No ROM is bundled in this repo.`;
    setGameActionsEnabled(true);
    setPickerAcceptForGame(item, g);
  }

  function renderCategoryPreview(item, snapshot) {
    const levelKey = snapshot && snapshot.level === "platform"
      ? "platform"
      : (snapshot && snapshot.level === "letter" ? "letter" : "category");
    const levelLabel = levelKey === "platform" ? "Platform" : (levelKey === "letter" ? "Letter" : "Category");
    const gameCount = Number.isFinite(item.gameCount) ? Math.max(0, Math.floor(item.gameCount)) : 0;
    const countLabel = pluralize(gameCount, "game", "games");
    const label = item.label !== undefined && item.label !== null ? String(item.label) : "";
    const isHash = item.key === "#" || item.bucket === "#" || item.label === "#";
    const platformLabel = (snapshot && snapshot.wheel && (snapshot.wheel.platformLabel || snapshot.wheel.eyebrow))
      || item.platformLabel
      || "";
    const categoryMeta = item.meta || countLabel;
    const metaParts = [];
    if (levelKey === "letter" && platformLabel) metaParts.push(platformLabel);
    if (categoryMeta) metaParts.push(categoryMeta);

    preview.system.textContent = `${levelLabel.toUpperCase()} / ${gameCount} ${gameCount === 1 ? "GAME" : "GAMES"}`;
    preview.title.textContent = label;
    preview.meta.textContent = metaParts.join("  •  ");
    if (isHash) {
      preview.desc.textContent = `Browse ${countLabel} under # — titles under # begin with a number or symbol.`;
    } else if (levelKey === "platform") {
      preview.desc.textContent = `Browse ${countLabel} in ${label}.`;
    } else if (platformLabel) {
      preview.desc.textContent = `Browse ${countLabel} under ${label} in ${platformLabel}.`;
    } else {
      preview.desc.textContent = `Browse ${countLabel} under ${label}.`;
    }
    preview.maker.textContent = "—";
    preview.year.textContent = "—";
    preview.rom.textContent = "—";
    preview.status.textContent = "—";
    preview.logo.textContent = isHash ? "#" : initials(label);
    preview.sub.textContent = levelLabel;
    preview.bg.style.background = colorFor(`${item.key || ""}${(snapshot && snapshot.wheelPath) || ""}`);
    setPreviewImage("", "");
    preview.note.textContent = `Press Enter or gamepad A to open ${label} and browse its ${countLabel}.`;
    setGameActionsEnabled(false);
    setPickerAcceptForGame(null, null);
  }

  function renderEmptyPreview(snapshot) {
    const wheel = snapshot && snapshot.wheel ? snapshot.wheel : {};
    const query = snapshot && typeof snapshot.query === "string" ? snapshot.query.trim() : "";
    const isSearchEmpty = !!(snapshot && (snapshot.isSearch || snapshot.searching || snapshot.level === "search" || wheel.level === "search"));
    preview.maker.textContent = "—";
    preview.year.textContent = "—";
    preview.rom.textContent = "—";
    preview.status.textContent = "—";
    if (isSearchEmpty) {
      preview.system.textContent = "SEARCH / 0 RESULTS";
      preview.title.textContent = "No games found";
      preview.meta.textContent = query ? `Search: "${query}"` : "Search";
      preview.desc.textContent = query
        ? `No games match "${query}". Try a different title, developer, platform, or year.`
        : "No games match your search. Try a different title, developer, platform, or year.";
      preview.logo.textContent = "0";
      preview.sub.textContent = "Search";
      preview.bg.style.background = colorFor(`search${(snapshot && snapshot.wheelPath) || ""}`);
      preview.note.textContent = "Clear or change the search to see games again.";
    } else {
      preview.system.textContent = "LIBRARY";
      preview.title.textContent = "Library is empty";
      preview.meta.textContent = "";
      preview.desc.textContent = "No catalog entries are available. Check that the catalog loaded and reload the page.";
      preview.logo.textContent = "ARC";
      preview.sub.textContent = "Library";
      preview.bg.style.background = colorFor(`library${(snapshot && snapshot.wheelPath) || ""}`);
      preview.note.textContent = "No games are available to play.";
    }
    setPreviewImage("", "");
    setGameActionsEnabled(false);
    setPickerAcceptForGame(null, null);
  }

  function renderMenu(snapshot) {
    if (!snapshot) return;
    if (wheelView) wheelView.render(snapshot);

    const wheel = snapshot.wheel || {};
    if (wheelEyebrowEl) {
      wheelEyebrowEl.textContent = typeof wheel.eyebrow === "string" && wheel.eyebrow.trim() !== ""
        ? wheel.eyebrow
        : "Library";
    }

    renderBreadcrumb(snapshot);

    const items = Array.isArray(snapshot.items) ? snapshot.items : [];
    if (countEl) {
      if (snapshot.level === "search" || snapshot.isSearch || snapshot.searching) {
        const total = Number.isFinite(snapshot.searchTotal) ? snapshot.searchTotal : items.length;
        const truncated = snapshot.searchTruncated === true
          || (Number.isFinite(total) && total > items.length);
        countEl.textContent = formatResultCount("search", items.length, total, truncated);
      } else {
        countEl.textContent = formatResultCount(snapshot.level, items.length);
      }
    }

    updateLiveAnnouncement(snapshot);

    const item = snapshot.selectedItem || null;
    if (!item) {
      renderEmptyPreview(snapshot);
    } else if (item.kind === "game") {
      renderGamePreview(item);
    } else if (item.kind === "category") {
      renderCategoryPreview(item, snapshot);
    } else {
      renderEmptyPreview(snapshot);
    }
  }

  function setPreviewImage(url, alt) {
    const img = preview.img;
    const shot = preview.shot;
    const fallback = preview.artFallback;
    if (!url) {
      img.hidden = true;
      img.removeAttribute("src");
      shot.hidden = true;
      shot.removeAttribute("src");
      fallback.hidden = false;
      return;
    }
    fallback.hidden = true;
    img.hidden = false;
    img.alt = alt || "";
    img.src = url;
    img.onerror = () => { img.hidden = true; img.removeAttribute("src"); fallback.hidden = false; };
    shot.hidden = false;
    shot.alt = alt || "";
    shot.src = url;
    shot.onerror = () => { shot.hidden = true; shot.removeAttribute("src"); };
  }

  function launchPreparedGame(preparedGame, file) {
    if (!preparedGame || !file) return;
    const title = preparedGame.title || preparedGame.id || "game";
    try {
      Player.launch(preparedGame, file);
    } catch (error) {
      statusEl.textContent = `Cannot launch ${title}: ${launchErrorMessage(error)}`;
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
      statusEl.textContent = `Cannot launch ${title}: ${launchErrorMessage(error)}`;
      console.error(error);
      return;
    }
    if (attempt !== launchAttemptToken) return;
    const { info } = prepared;
    const launchGame = prepared.game;

    // Web ROM source (same pattern as the original SF2 page): pass URL directly to EmulatorJS.
    if (g.romUrl) {
      statusEl.textContent = `Loading ${title}…`;
      Player.launch(launchGame, g.romUrl);
      return;
    }

    // Local ROM file (user-supplied, served from the platform's configured ROM dirs): check then load.
    if (!launchAttemptIsCurrent(attempt, prepared)) return;
    statusEl.textContent = `Looking for local ROM (${info.romFileName})…`;
    for (const localUrl of info.localUrls) {
      if (!launchAttemptIsCurrent(attempt, prepared)) return;
      try {
        const res = await fetch(localUrl, { method: "HEAD", cache: "no-store" });
        if (!launchAttemptIsCurrent(attempt, prepared)) return;
        if (res.ok) {
          statusEl.textContent = `Loading ROM: ${localUrl}`;
          Player.launch(launchGame, localUrl);
          return;
        }
        if (res.status === 405 || res.status === 501) {
          const res2 = await fetch(localUrl, { method: "GET", cache: "no-store", headers: { Range: "bytes=0-0" } });
          if (!launchAttemptIsCurrent(attempt, prepared)) return;
          if (res2.ok || res2.status === 206) {
            statusEl.textContent = `Loading ROM: ${localUrl}`;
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
    statusEl.textContent = `No local ROM found at ${info.localUrls.join(" or ")}. Choose your own ${info.romFileName} file.`;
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
    searchInput.addEventListener("input", () => {
      if (controller) controller.setSearch(searchInput.value);
    });

    playBtn.addEventListener("click", () => { tryAutoPlay(); });

    playInput.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      const preparedGame = pendingPickerGame;
      pendingPickerGame = null;
      if (file && preparedGame) {
        launchAttemptToken += 1;
        launchPreparedGame(preparedGame, file);
      }
      playInput.value = "";
    });

    playInput.addEventListener("cancel", () => {
      pendingPickerGame = null;
      playInput.value = "";
    });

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
          statusEl.textContent = `Cannot launch ${title}: ${launchErrorMessage(error)}`;
          console.error(error);
          return;
        }
        pendingPickerGame = prepared.game;
        setPickerAcceptForGame(currentSnapshot && currentSnapshot.selectedItem, prepared.game);
      });
    }
  }

  function bindHelp() {
    const panel = $("#help-panel");
    if (!panel) return;
    const controls = window.WWWMAMEControls;
    if (!controls) {
      console.error("Control presets unavailable");
      return;
    }

    const tabsEl = $("#control-config-tabs");
    const tabpanel = $("#controls-tabpanel");
    const keyboardVisual = $("#keyboard-visual");
    const visualImg = $("#controls-visual-img");
    const gamepadLive = $("#gamepad-live-status");
    const referenceEl = $("#controls-reference");
    const noteEl = $("#controls-note");
    const activeStatusEl = $("#preset-active-status");
    const applyBtn = $("#preset-apply-btn");
    const closeBtn = $("#close-help");
    const tabs = Array.from(panel.querySelectorAll(".config-tab[data-config]"));

    let previewPreset = controls.readStoredPreset(getStorage());
    let lastFocused = null;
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
      if (panel.hidden || previewPreset !== "gamepad") return;
      const gp = getPad();
      const line = $("#pad-status-line");
      if (line) {
        const text = gp
          ? `Gamepad: <strong>${escapeHtml(gp.id || "connected")}</strong>`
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
      panel.querySelectorAll("[data-pad]").forEach((el) => {
        if (el.classList.contains("pad-chip") || el.tagName === "KBD") {
          el.classList.toggle("is-pressed", pressed.has(el.dataset.pad));
        }
      });
    }

    function pollGamepad() {
      if (panel.hidden || previewPreset !== "gamepad") {
        gamepadRaf = null;
        return;
      }
      updateGamepadStatus();
      gamepadRaf = requestAnimationFrame(pollGamepad);
    }

    function startGamepadPolling() {
      if (gamepadRaf || panel.hidden || previewPreset !== "gamepad") return;
      gamepadRaf = requestAnimationFrame(pollGamepad);
    }

    function stopGamepadPolling() {
      if (gamepadRaf) {
        cancelAnimationFrame(gamepadRaf);
        gamepadRaf = null;
      }
      panel.querySelectorAll("[data-pad]").forEach((el) => el.classList.remove("is-pressed"));
    }

    function clearPressed() {
      panel.querySelectorAll(".is-pressed").forEach((el) => el.classList.remove("is-pressed"));
    }

    function highlightFromEvent(event, pressed) {
      if (panel.hidden) return false;
      const key = controls.normalizeEventKey(event.key);
      let matched = false;
      panel.querySelectorAll(`[data-key="${CSS.escape(key)}"]`).forEach((el) => {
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

    function trapFocus(event) {
      const nodes = Array.from(panel.querySelectorAll('button:not([disabled]), [href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])'))
        .filter((el) => el.offsetParent !== null);
      if (!nodes.length) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    function onDocumentKeyDown(event) {
      if (panel.hidden) return;
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key === "Tab") {
        trapFocus(event);
        return;
      }
      if (tabsEl && tabsEl.contains(document.activeElement) && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
        return;
      }
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (document.activeElement && document.activeElement.isContentEditable)) return;
      const matched = highlightFromEvent(event, true);
      const scrollRegion = document.activeElement === tabpanel || tag === "SUMMARY";
      if (matched && !scrollRegion && tag !== "BUTTON" && (event.key.startsWith("Arrow") || event.key === " ")) {
        event.preventDefault();
      }
    }

    function onDocumentKeyUp(event) {
      if (!panel.hidden) highlightFromEvent(event, false);
    }

    function open() {
      if (window.Player && typeof window.Player.pauseForOverlay === "function") {
        window.Player.pauseForOverlay("controls");
      }
      if (!$("#testpad-panel").hidden) $("#close-testpad").click();
      lastFocused = document.activeElement;
      previewPreset = controls.readStoredPreset(getStorage());
      storageWarning = "";
      panel.hidden = false;
      syncUI();
      if (closeBtn) closeBtn.focus({ preventScroll: true });
    }

    function close() {
      if (panel.hidden) return;
      panel.hidden = true;
      stopGamepadPolling();
      clearPressed();
      if (window.Player && typeof window.Player.resumeFromOverlay === "function") {
        window.Player.resumeFromOverlay("controls");
      }
      if (lastFocused && typeof lastFocused.focus === "function") {
        lastFocused.focus({ preventScroll: true });
      }
      lastFocused = null;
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

    if (closeBtn) closeBtn.addEventListener("click", close);
    panel.addEventListener("click", (event) => {
      if (event.target === panel) close();
    });
    const topControlsBtn = $("#controls-btn");
    if (topControlsBtn) topControlsBtn.addEventListener("click", open);
    const playerControlsBtn = $("#player-controls-btn");
    if (playerControlsBtn) playerControlsBtn.addEventListener("click", open);

    document.addEventListener("keydown", onDocumentKeyDown);
    document.addEventListener("keyup", onDocumentKeyUp);
    window.addEventListener("blur", clearPressed);

    window.ControlPresets = {
      getActive: () => controls.readStoredPreset(getStorage()),
      open,
    };

    // Initial sync while hidden so the first open is instant.
    syncUI();
  }

  function getPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) if (p && p.connected) return p;
    return null;
  }

  function bindTestpad() {
    const panel = $("#testpad-panel");
    const status = $("#testpad-status");
    const dot = $("#testpad-stick-dot");
    const ax0 = $("#testpad-ax0"), ax1 = $("#testpad-ax1"), dpad = $("#testpad-dpad");
    let raf = null;
    function renderPad() {
      if (panel.hidden) { raf = null; return; }
      const gp = getPad();
      status.textContent = gp ? `Connected: ${gp.id}` : "No gamepad detected. Press any button.";
      status.style.color = gp ? "#d8d2c7" : "#ffcc66";
      panel.querySelectorAll(".testpad-btn[data-idx]").forEach((b) => {
        const i = Number(b.dataset.idx); b.classList.toggle("is-pressed", !!(gp && gp.buttons[i] && gp.buttons[i].pressed));
      });
      const x = gp?.axes?.[0] || 0, y = gp?.axes?.[1] || 0;
      ax0.textContent = x.toFixed(2); ax1.textContent = y.toFixed(2);
      dot.style.left = (50 + Math.max(-1,Math.min(1,x))*35) + "%";
      dot.style.top = (50 + Math.max(-1,Math.min(1,y))*35) + "%";
      const dirs = []; if (gp?.buttons?.[12]?.pressed) dirs.push("Up"); if (gp?.buttons?.[13]?.pressed) dirs.push("Down"); if (gp?.buttons?.[14]?.pressed) dirs.push("Left"); if (gp?.buttons?.[15]?.pressed) dirs.push("Right");
      dpad.textContent = dirs.join("+") || "—";
      raf = requestAnimationFrame(renderPad);
    }
    let lastFocused = null;
    function trapFocus(e) {
      const nodes = Array.from(panel.querySelectorAll('button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
        .filter((el) => el.offsetParent !== null);
      if (!nodes.length) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    function open() {
      if (window.Player && typeof window.Player.pauseForOverlay === "function") window.Player.pauseForOverlay("testpad");
      if (!$("#help-panel").hidden) $("#close-help").click();
      lastFocused = document.activeElement;
      panel.hidden = false;
      if (!raf) raf = requestAnimationFrame(renderPad);
      $("#close-testpad").focus({ preventScroll: true });
    }
    function close() {
      if (panel.hidden) return;
      panel.hidden = true;
      if (raf) { cancelAnimationFrame(raf); raf = null; }
      if (window.Player && typeof window.Player.resumeFromOverlay === "function") window.Player.resumeFromOverlay("testpad");
      if (lastFocused && typeof lastFocused.focus === "function") lastFocused.focus({ preventScroll: true });
      lastFocused = null;
    }
    $("#testpad-btn").addEventListener("click", open);
    const pt = $("#player-testpad-btn"); if (pt) pt.addEventListener("click", open);
    $("#close-testpad").addEventListener("click", close);
    panel.addEventListener("click", (e) => { if (e.target === panel) close(); });
    document.addEventListener("keydown", (e) => {
      if (panel.hidden) return;
      if (e.key === "Escape") { e.preventDefault(); close(); return; }
      if (e.key === "Tab") trapFocus(e);
    });
  }

  function bindPWA() {
    let deferred = null;
    const btn = $("#install-btn");
    window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; btn.hidden = false; });
    btn.addEventListener("click", async () => { if (!deferred) return; deferred.prompt(); try { await deferred.userChoice; } catch {} deferred = null; btn.hidden = true; });
    if ("serviceWorker" in navigator) window.addEventListener("load", () => { navigator.serviceWorker.register("./sw.js").catch(() => {}); });
  }

  function isMenuBlocked() {
    const playerView = $("#player-view");
    const launcher = $("#launcher");
    const helpPanel = $("#help-panel");
    const testpadPanel = $("#testpad-panel");
    if (playerView && !playerView.hidden) return true;
    if (launcher && launcher.hidden) return true;
    if (helpPanel && !helpPanel.hidden) return true;
    if (testpadPanel && !testpadPanel.hidden) return true;
    return false;
  }

  async function init() {
    setGameActionsEnabled(false);
    bindInput();
    bindHelp();
    bindTestpad();
    bindPWA();
    try {
      await Catalog.load();
      registry = window.PlatformRegistry.getCurrent();
      if (!registry) throw new Error("Platform registry is unavailable");
      const model = MenuModel.buildMenu({ entries: Catalog.getAll(), registry });
      const store = MenuStore.createStore(MenuStore.getDefaultStorage());
      wheelView = WheelView.createWheelView({
        stage: wheelEl,
        onSelect: (key) => controller.selectKey(key),
        onActivate: () => controller.activate(),
        onStep: (delta) => controller.moveBy(delta),
      });
      controller = MenuController.createMenuController({
        model,
        store,
        onChange: (snapshot) => {
          currentSnapshot = snapshot;
          renderMenu(snapshot);
        },
        onLaunch: (game) => tryAutoPlay(game),
        onSearchChange: (value) => {
          if (searchInput.value !== value) searchInput.value = value;
        },
      });
      currentSnapshot = controller.getSnapshot();
      renderMenu(currentSnapshot);
      menuInput = MenuInput.createMenuInput({
        controller,
        searchInput,
        focusTarget: () => wheelView.focus(),
        isBlocked: isMenuBlocked,
      });
      statusEl.textContent = "Catalog loaded. ↑/↓ move · ←/→ hop · Enter open/play · Esc back · F1 search. Play tries a configured remote ROM first, otherwise the platform's local ROM dirs — or use Pick ROM file.";
    } catch (e) {
      statusEl.textContent = `Catalog load failed: ${e.message || e}`;
      console.error(e);
    }
  }

  setGameActionsEnabled(false);

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
