(() => {
  "use strict";

  const DEFAULT_HERO_IMAGE = "assets/arcade-hero.webp";

  const WHEEL_STEP_THRESHOLD_PX = 80;
  const WHEEL_LINE_HEIGHT_PX = 16;
  const WHEEL_PAGE_HEIGHT_PX = 300;

  const SWIPE_THRESHOLD_PX = 44;
  const SWIPE_MOVE_SLOP_PX = 10;
  const SUPPRESS_CLICK_MS = 400;

  const TITLE_SHORT_MAX = 16;
  const TITLE_MEDIUM_MAX = 32;

  const INTERACTIVE_SELECTOR = "button, a, input, label, select, textarea, [contenteditable='true'], [role='button']";
  const WHEEL_IGNORE_SELECTOR = "input, textarea, select, [contenteditable='true'], [data-wheel-ignore], dialog, [role='dialog'], [aria-modal='true'], .settings, #settings, #settings-view, #settings-panel, .modal";

  const PLATFORM_HUES = {
    mame: 38,
    arcade: 38,
    nes: 8,
    snes: 275,
    gb: 95,
    gba: 95,
    genesis: 215,
    megadrive: 215,
  };
  const DEFAULT_PLATFORM_HUE = 210;

  const PLATFORM_DISPLAY_NAMES = {
    mame: "MAME",
    arcade: "MAME",
    fbneo: "FBNeo",
    nes: "NES",
    famicom: "Famicom",
    snes: "SNES",
    gb: "Game Boy",
    gbc: "Game Boy Color",
    gba: "GBA",
    genesis: "Genesis",
    megadrive: "Mega Drive",
    sms: "Master System",
    gg: "Game Gear",
    gamegear: "Game Gear",
    pce: "PC Engine",
    tg16: "TurboGrafx-16",
    neogeo: "Neo Geo",
    n64: "N64",
    nds: "Nintendo DS",
    psx: "PlayStation",
    ps1: "PlayStation",
  };
  const PLATFORM_ABBREVIATIONS = new Set([
    "mame", "fbneo", "nes", "snes", "gb", "gbc", "gba", "sms", "gg", "pce",
    "tg16", "n64", "nds", "psp", "psx", "ps1", "ps2",
  ]);

  function cleanText(value) {
    if (value === null || value === undefined) return "";
    if (typeof value === "number" && !Number.isFinite(value)) return "";
    return String(value).trim();
  }

  function firstText() {
    for (let index = 0; index < arguments.length; index += 1) {
      const text = cleanText(arguments[index]);
      if (text !== "") return text;
    }
    return "";
  }

  function hasOwn(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  function itemKeyString(item) {
    if (!item || typeof item !== "object") return "";
    return typeof item.key === "string" ? item.key : "";
  }

  function itemLabelString(item) {
    if (!item || typeof item !== "object") return "";
    return firstText(item.label, item.title, item.name);
  }

  function normalizePlatformCandidate(raw) {
    let text = cleanText(raw);
    if (text === "") return "";
    const slash = text.lastIndexOf("/");
    if (slash >= 0) text = text.slice(slash + 1).trim();
    if (text === "") return "";
    const lower = text.toLowerCase();
    if (hasOwn(PLATFORM_DISPLAY_NAMES, lower)) return PLATFORM_DISPLAY_NAMES[lower];
    if (PLATFORM_ABBREVIATIONS.has(lower)) return text.toUpperCase();
    return text;
  }

  /**
   * Human-facing platform label from a platform item, id/path label, or string.
   * "Arcade / MAME" -> "MAME"; "mame" -> "MAME"; empty input -> "Platform".
   */
  function platformDisplayLabel(value) {
    if (typeof value === "string") {
      return normalizePlatformCandidate(value) || "Platform";
    }
    if (!value || typeof value !== "object") return "Platform";

    const platformLabel = normalizePlatformCandidate(value.platformLabel);
    if (platformLabel !== "") return platformLabel;

    const rawLabel = cleanText(value.label);
    if (rawLabel !== "" && rawLabel.indexOf("/") >= 0) {
      const segment = normalizePlatformCandidate(rawLabel);
      if (segment !== "") return segment;
    }

    const id = firstText(value.platformId, value.key, value.id, value.system);
    const idLower = id.toLowerCase();
    if (id !== "") {
      if (hasOwn(PLATFORM_DISPLAY_NAMES, idLower)) return PLATFORM_DISPLAY_NAMES[idLower];
      if (PLATFORM_ABBREVIATIONS.has(idLower)) return id.toUpperCase();
    }

    const normalizedLabel = normalizePlatformCandidate(rawLabel);
    if (normalizedLabel !== "") return normalizedLabel;

    const shortLabel = normalizePlatformCandidate(value.shortLabel);
    if (shortLabel !== "") return shortLabel;

    if (id !== "") return id;
    return "Platform";
  }

  /** Deterministic hue (integer 0..359) for a game key/id/title. */
  function hueForKey(key) {
    const text = cleanText(key);
    let hash = 2166136261;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    const hue = (hash >>> 0) % 360;
    return Number.isInteger(hue) ? Math.abs(hue) : 0;
  }

  function platformHue(platformId) {
    let id = "";
    if (typeof platformId === "string") {
      id = platformId.trim().toLowerCase();
    } else if (platformId && typeof platformId === "object") {
      id = firstText(platformId.platformId, platformId.key, platformId.id, platformId.system).toLowerCase();
    }
    if (id !== "" && hasOwn(PLATFORM_HUES, id)) return PLATFORM_HUES[id];
    return DEFAULT_PLATFORM_HUE;
  }

  function formatPlayers(value) {
    if (value === null || value === undefined) return "";
    if (typeof value === "number") {
      if (!Number.isFinite(value)) return "";
      const count = Math.trunc(value);
      return count === 1 ? "1 player" : `${count} players`;
    }
    const text = cleanText(value);
    if (text === "") return "";
    if (/player/i.test(text)) return text;
    if (/^\d+$/.test(text)) {
      const count = parseInt(text, 10);
      return count === 1 ? "1 player" : `${count} players`;
    }
    return `${text} players`;
  }

  function formatButtons(value) {
    if (value === null || value === undefined) return "";
    if (typeof value === "number") {
      if (!Number.isFinite(value)) return "";
      const count = Math.trunc(value);
      if (count <= 0) return "";
      return count === 1 ? "1 button" : `${count} buttons`;
    }
    const text = cleanText(value);
    if (text === "") return "";
    if (/^\d+$/.test(text)) {
      const count = parseInt(text, 10);
      if (count <= 0) return "";
      return count === 1 ? "1 button" : `${count} buttons`;
    }
    if (/button/i.test(text)) return text;
    return text;
  }

  /**
   * Metadata line for a catalog game: creator, year, genre, players, controls.
   * Uses " · " separators and never leaves dangling separators.
   */
  function gameMeta(game) {
    if (!game || typeof game !== "object") return "";
    const parts = [];
    const seen = new Set();

    function push(value) {
      const text = cleanText(value);
      if (text === "") return;
      const key = text.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      parts.push(text);
    }

    push(firstText(game.developer, game.manufacturer));
    push(cleanText(game.year));
    push(cleanText(game.genre));
    push(formatPlayers(game.players));

    const buttonsText = formatButtons(game.buttons);
    push(buttonsText);
    if (buttonsText === "") push(cleanText(game.control));

    return parts.join(" · ");
  }

  /** Previous/next items, wrapping circularly; null neighbours for fewer than 2 items. */
  function neighborItems(items, index) {
    if (!Array.isArray(items) || items.length < 2) return { prev: null, next: null };
    const length = items.length;
    const numeric = Number.isFinite(index) ? Math.trunc(index) : 0;
    const normalized = ((numeric % length) + length) % length;
    const prev = items[(normalized - 1 + length) % length];
    const next = items[(normalized + 1) % length];
    return {
      prev: prev === undefined ? null : prev,
      next: next === undefined ? null : next,
    };
  }

  function gameBackgroundUrl(game) {
    if (!game || typeof game !== "object") return null;
    return firstText(game.imageTitle, game.image) || null;
  }

  function gameShotUrl(game) {
    if (!game || typeof game !== "object") return null;
    return firstText(game.image, game.imageTitle) || null;
  }

  /** Up to four uppercase initials from a title, falling back to "ARC". */
  function initialsFor(title) {
    const text = cleanText(title);
    if (text === "") return "ARC";
    const words = text.replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(/\s+/).filter(Boolean);
    let initials = "";
    for (const word of words) {
      const chars = Array.from(word);
      const first = chars.length > 0 ? chars[0] : "";
      if (first === "") continue;
      initials += first.toUpperCase();
      if (Array.from(initials).length >= 4) break;
    }
    const capped = Array.from(initials).slice(0, 4).join("");
    return capped || "ARC";
  }

  function setAttributeSafe(element, name, value) {
    if (!element || typeof element.setAttribute !== "function") return;
    try {
      element.setAttribute(name, String(value));
    } catch (error) {
      // Ignore attribute errors from constrained DOM shims.
    }
  }

  function removeAttributeSafe(element, name) {
    if (!element) return;
    try {
      if (typeof element.removeAttribute === "function") element.removeAttribute(name);
    } catch (error) {
      // Ignore attribute errors.
    }
  }

  function getAttributeSafe(element, name) {
    if (!element || typeof element.getAttribute !== "function") return null;
    try {
      return element.getAttribute(name);
    } catch (error) {
      return null;
    }
  }

  function addClass(element, name) {
    if (!element || !name) return;
    try {
      if (element.classList && typeof element.classList.add === "function") {
        element.classList.add(name);
        return;
      }
    } catch (error) {
      // Fall back to className below.
    }
    try {
      const current = typeof element.className === "string" ? element.className : "";
      const tokens = current.split(/\s+/).filter(Boolean);
      if (tokens.indexOf(name) < 0) tokens.push(name);
      element.className = tokens.join(" ");
    } catch (error) {
      // Ignore class errors.
    }
  }

  function hasClass(element, name) {
    if (!element || !name) return false;
    try {
      if (element.classList && typeof element.classList.contains === "function") {
        return element.classList.contains(name);
      }
    } catch (error) {
      // Fall back to className below.
    }
    return typeof element.className === "string"
      && element.className.split(/\s+/).indexOf(name) >= 0;
  }

  function removeClass(element, name) {
    if (!element || !name) return;
    try {
      if (element.classList && typeof element.classList.remove === "function") {
        element.classList.remove(name);
        return;
      }
    } catch (error) {
      // Fall back to className below.
    }
    try {
      const current = typeof element.className === "string" ? element.className : "";
      element.className = current.split(/\s+/).filter((token) => token && token !== name).join(" ");
    } catch (error) {
      // Ignore class errors.
    }
  }

  function setHidden(element, hidden) {
    if (!element) return;
    const next = !!hidden;
    try {
      element.hidden = next;
    } catch (error) {
      // Ignore property errors.
    }
    try {
      if (next) {
        if (typeof element.setAttribute === "function") element.setAttribute("hidden", "");
      } else if (typeof element.removeAttribute === "function") {
        element.removeAttribute("hidden");
      } else if (typeof element.setAttribute === "function") {
        element.setAttribute("hidden", "false");
      }
    } catch (error) {
      // Ignore attribute errors.
    }
  }

  function setData(element, key, value) {
    if (!element || !key) return;
    const text = String(value);
    try {
      if (element.dataset && typeof element.dataset === "object") {
        element.dataset[key] = text;
      }
    } catch (error) {
      // Ignore dataset errors; attribute fallback below still runs.
    }
    const attr = `data-${key.replace(/[A-Z]/g, (match) => `-${match.toLowerCase()}`)}`;
    setAttributeSafe(element, attr, text);
  }

  function setStyleVar(element, name, value) {
    if (!element || !element.style) return;
    const text = String(value);
    try {
      if (typeof element.style.setProperty === "function") {
        element.style.setProperty(name, text);
      } else {
        element.style[name] = text;
      }
    } catch (error) {
      // Ignore style errors.
    }
  }

  function clearElement(element) {
    if (!element) return;
    try {
      if (typeof element.replaceChildren === "function") {
        element.replaceChildren();
        return;
      }
    } catch (error) {
      // Fall through to node removal.
    }
    try {
      while (element.firstChild) element.removeChild(element.firstChild);
      if (!element.firstChild) return;
    } catch (error) {
      // Fall through to textContent.
    }
    try {
      if (typeof element.removeChild === "function") {
        while (element.lastChild) element.removeChild(element.lastChild);
      }
    } catch (error) {
      // Ignore fallback errors.
    }
    if (element.childNodes && element.childNodes.length > 0) {
      try {
        element.textContent = "";
      } catch (error) {
        // Ignore textContent errors.
      }
    }
  }

  function isInteractiveTarget(target) {
    if (!target) return false;
    let node = target;
    for (let depth = 0; node && depth < 8; depth += 1) {
      if (typeof node.closest === "function") {
        try {
          return !!node.closest(INTERACTIVE_SELECTOR);
        } catch (error) {
          // Fall back to walking parents.
        }
      }
      if (typeof node.matches === "function") {
        try {
          if (node.matches(INTERACTIVE_SELECTOR)) return true;
        } catch (error) {
          // Ignore selector errors.
        }
      }
      node = node.parentNode || node.parentElement || null;
    }
    return false;
  }

  function isWheelIgnoredTarget(target) {
    if (!target) return false;
    let node = target;
    for (let depth = 0; node && depth < 10; depth += 1) {
      if (typeof node.closest === "function") {
        try {
          return !!node.closest(WHEEL_IGNORE_SELECTOR);
        } catch (error) {
          // Fall back to walking parents.
        }
      }
      if (typeof node.matches === "function") {
        try {
          if (node.matches(WHEEL_IGNORE_SELECTOR)) return true;
        } catch (error) {
          // Ignore selector errors.
        }
      }
      node = node.parentNode || node.parentElement || null;
    }
    return false;
  }

  function resolveLevel(snapshot) {
    const wheel = snapshot && snapshot.wheel && typeof snapshot.wheel === "object" ? snapshot.wheel : {};
    let level = "";
    if (snapshot && typeof snapshot.level === "string" && snapshot.level.trim() !== "") {
      level = snapshot.level.trim();
    } else if (snapshot && (snapshot.isSearch === true || snapshot.searching === true)) {
      level = "search";
    } else if (typeof wheel.level === "string" && wheel.level.trim() !== "") {
      level = wheel.level.trim();
    } else {
      level = "platform";
    }
    if (snapshot && (snapshot.isSearch === true || snapshot.searching === true)) level = "search";
    return level;
  }

  function resolveItems(snapshot) {
    if (snapshot && Array.isArray(snapshot.items)) return snapshot.items;
    const wheel = snapshot && snapshot.wheel && typeof snapshot.wheel === "object" ? snapshot.wheel : {};
    return Array.isArray(wheel.items) ? wheel.items : [];
  }

  function resolveSelectedIndex(snapshot, items) {
    const length = items.length;
    if (length === 0) return -1;
    const raw = snapshot ? snapshot.selectedIndex : undefined;
    if (Number.isInteger(raw) && raw >= 0 && raw < length) return raw;
    const key = snapshot && typeof snapshot.selectedKey === "string" ? snapshot.selectedKey : null;
    if (key !== null) {
      for (let index = 0; index < length; index += 1) {
        if (itemKeyString(items[index]) === key) return index;
      }
    }
    return 0;
  }

  function resolveQuery(snapshot) {
    if (snapshot && typeof snapshot.query === "string") return snapshot.query.trim();
    if (snapshot && snapshot.wheel && typeof snapshot.wheel.query === "string") return snapshot.wheel.query.trim();
    return "";
  }

  function splitPath(path) {
    const cleaned = cleanText(path);
    if (cleaned === "") return [];
    const raw = cleaned.split("/").filter(Boolean);
    return raw.map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch (error) {
        return segment;
      }
    });
  }

  function gameFromItem(item) {
    if (!item || typeof item !== "object") return null;
    if (item.game && typeof item.game === "object") return item.game;
    return item;
  }

  function gameTitleFor(item, game) {
    const label = itemLabelString(item);
    if (label !== "") return label;
    const title = game ? firstText(game.title, game.label, game.name) : "";
    return title;
  }

  function letterCountFor(item) {
    if (!item || typeof item !== "object") return null;
    if (typeof item.gameCount === "number" && Number.isFinite(item.gameCount)) {
      return Math.max(0, Math.trunc(item.gameCount));
    }
    if (typeof item.gameCount === "string" && /^\d+$/.test(item.gameCount.trim())) {
      return parseInt(item.gameCount.trim(), 10);
    }
    const meta = cleanText(item.meta);
    const match = /^(\d+)/.exec(meta);
    if (match) return parseInt(match[1], 10);
    return null;
  }

  function titleLengthFor(text) {
    const length = cleanText(text).length;
    if (length <= TITLE_SHORT_MAX) return "short";
    if (length <= TITLE_MEDIUM_MAX) return "medium";
    return "long";
  }

  function createStageView(options) {
    const opts = options && typeof options === "object" ? options : {};
    const win = typeof window !== "undefined" ? window : null;

    let doc = opts.document && typeof opts.document === "object" ? opts.document : null;
    if (!doc && typeof document !== "undefined" && document && typeof document.createElement === "function") {
      doc = document;
    }
    function lookupById(id) {
      if (!doc) return null;
      if (typeof doc.getElementById === "function") {
        try {
          const found = doc.getElementById(id);
          if (found) return found;
        } catch (error) {
          // Fall through to querySelector.
        }
      }
      if (typeof doc.querySelector === "function") {
        try {
          return doc.querySelector(`#${id}`);
        } catch (error) {
          // Ignore selector errors.
        }
      }
      return null;
    }
    const stage = opts.stage || opts.stageEl || lookupById("stage");
    if (!stage || typeof stage !== "object") {
      throw new TypeError("createStageView requires a stage element");
    }
    if (!doc) {
      const owner = stage.ownerDocument;
      if (owner && typeof owner.createElement === "function") doc = owner;
    }
    if (!doc || typeof doc.createElement !== "function") {
      throw new TypeError("createStageView requires a DOM document");
    }

    const root = opts.root
      || opts.rootEl
      || lookupById("launcher")
      || null;

    const elementsOverrides = [];
    if (opts.elements && typeof opts.elements === "object") elementsOverrides.push(opts.elements);
    if (opts.els && typeof opts.els === "object") elementsOverrides.push(opts.els);

    function findById(id) {
      const viaDocument = lookupById(id);
      if (viaDocument) return viaDocument;
      if (root && typeof root.querySelector === "function") {
        try {
          const found = root.querySelector(`#${id}`);
          if (found) return found;
        } catch (error) {
          // Ignore selector errors.
        }
      }
      if (stage && typeof stage.querySelector === "function") {
        try {
          const found = stage.querySelector(`#${id}`);
          if (found) return found;
        } catch (error) {
          // Ignore selector errors.
        }
      }
      return null;
    }

    function resolveElement(id, optionNames, overrideNames) {
      for (const name of optionNames) {
        if (opts[name] !== undefined && opts[name] !== null) return opts[name];
      }
      for (const override of elementsOverrides) {
        for (const name of overrideNames) {
          if (override[name] !== undefined && override[name] !== null) return override[name];
        }
        if (override[id] !== undefined && override[id] !== null) return override[id];
      }
      return findById(id);
    }

    const sentenceEl = resolveElement("sentence", ["sentence", "sentenceEl"], ["sentence", "sentenceEl"]);
    const railEl = resolveElement("stage-rail", ["rail", "railEl"], ["rail", "railEl", "stageRail"]);
    const metaEl = resolveElement("stage-meta", ["meta", "metaEl"], ["meta", "metaEl", "stageMeta"]);
    const actionsEl = resolveElement("stage-actions", ["actions", "actionsEl"], ["actions", "actionsEl", "stageActions"]);
    const glyphEl = resolveElement("stage-glyph", ["glyph", "glyphEl"], ["glyph", "glyphEl", "stageGlyph"]);
    const monitorEl = resolveElement("game-monitor", ["monitor", "monitorEl", "gameMonitor"], ["monitor", "monitorEl", "gameMonitor"]);
    const gameShotEl = resolveElement("game-shot", ["gameShot", "gameShotEl", "shot", "shotEl"], ["gameShot", "gameShotEl", "shot", "shotEl"]);
    const monitorCaptionEl = resolveElement("monitor-caption", ["monitorCaption", "monitorCaptionEl", "caption", "captionEl"], ["monitorCaption", "monitorCaptionEl", "caption", "captionEl"]);
    const monitorCountEl = resolveElement("monitor-count", ["monitorCount", "monitorCountEl", "countEl"], ["monitorCount", "monitorCountEl", "countEl"]);
    const hintEl = resolveElement("stage-hint", ["hint", "hintEl"], ["hint", "hintEl", "stageHint"]);
    const sceneImgA = resolveElement("scene-img-a", ["sceneImgA", "sceneA", "sceneImageA", "sceneLayerA"], ["sceneImgA", "sceneA", "sceneImageA", "sceneLayerA"]);
    const sceneImgB = resolveElement("scene-img-b", ["sceneImgB", "sceneB", "sceneImageB", "sceneLayerB"], ["sceneImgB", "sceneB", "sceneImageB", "sceneLayerB"]);

    const heroImage = cleanText(opts.heroImage) || DEFAULT_HERO_IMAGE;
    const onSelect = typeof opts.onSelect === "function" ? opts.onSelect : null;
    const onActivate = typeof opts.onActivate === "function" ? opts.onActivate : null;
    const onStep = typeof opts.onStep === "function" ? opts.onStep : null;
    const onGoTo = typeof opts.onGoTo === "function" ? opts.onGoTo : null;

    const timerSet = win && typeof win.setTimeout === "function"
      ? win.setTimeout.bind(win)
      : (typeof setTimeout === "function" ? setTimeout : null);
    const timerClear = win && typeof win.clearTimeout === "function"
      ? win.clearTimeout.bind(win)
      : (typeof clearTimeout === "function" ? clearTimeout : null);

    let destroyed = false;

    // ---- Scene crossfade state -------------------------------------------
    let activeSceneLayer = null;
    let sceneDesiredUrl = null;
    let sceneToken = 0;
    let sceneCleanup = null;
    const preloadedSceneUrls = new Set();

    // The static HTML marks the hero layer active before the first render.
    for (const initialLayer of [sceneImgA, sceneImgB]) {
      if (!initialLayer || !hasClass(initialLayer, "is-active")) continue;
      activeSceneLayer = initialLayer;
      sceneDesiredUrl = cleanText(getAttributeSafe(initialLayer, "src"))
        || cleanText(initialLayer.src)
        || null;
      break;
    }

    // ---- Monitor state ---------------------------------------------------
    let monitorAssignedUrl = null;
    let monitorToken = 0;
    let monitorCleanup = null;

    // ---- Input state -----------------------------------------------------
    const stageListeners = [];
    let wheelAccum = 0;
    let swipe = null;
    let suppressClick = false;
    let suppressClickTimer = null;

    function focusStage() {
      if (destroyed || !stage || typeof stage.focus !== "function") return;
      try {
        stage.focus({ preventScroll: true });
      } catch (error) {
        try {
          stage.focus();
        } catch (innerError) {
          // Ignore focus failures.
        }
      }
    }

    function stopEvent(event) {
      if (!event) return;
      try {
        if (typeof event.stopPropagation === "function") event.stopPropagation();
      } catch (error) {
        // Ignore event errors.
      }
    }

    function preventEvent(event) {
      if (!event || event.cancelable === false) return;
      try {
        if (typeof event.preventDefault === "function") event.preventDefault();
      } catch (error) {
        // Ignore event errors.
      }
    }

    function createElement(tag) {
      return doc.createElement(tag);
    }

    function makeSpan(className, text) {
      const span = createElement("span");
      span.className = className;
      span.textContent = text;
      return span;
    }

    function makeButton(className, text) {
      const button = createElement("button");
      button.className = className;
      button.type = "button";
      setAttributeSafe(button, "type", "button");
      button.textContent = text;
      return button;
    }

    // ---- Sentence --------------------------------------------------------

    function appendDoneToken(parent, tokenKind, text, path, ariaLabel) {
      const labelText = `${text},`;
      const button = makeButton("sentence-token is-done", labelText);
      setAttributeSafe(button, "data-token", tokenKind);
      setAttributeSafe(button, "aria-label", ariaLabel);
      setAttributeSafe(button, "title", ariaLabel);
      if (typeof button.addEventListener === "function") {
        button.addEventListener("click", (event) => {
          if (destroyed) return;
          stopEvent(event);
          focusStage();
          if (onGoTo && typeof path === "string" && path !== "") onGoTo(path);
        });
      }
      parent.appendChild(button);
      return button;
    }

    function appendActiveToken(parent, className, tokenKind, text, ariaLabel, handler) {
      const button = makeButton(className, text);
      setAttributeSafe(button, "data-token", tokenKind);
      setAttributeSafe(button, "aria-label", ariaLabel);
      if (typeof button.addEventListener === "function") {
        button.addEventListener("click", (event) => {
          if (destroyed) return;
          stopEvent(event);
          focusStage();
          if (handler) handler();
        });
      }
      parent.appendChild(button);
      return button;
    }

    function appendSentenceBreak(parent) {
      const br = makeSpan("sentence-break", "");
      setAttributeSafe(br, "aria-hidden", "true");
      parent.appendChild(br);
      return br;
    }

    function buildSentence(ctx) {
      if (!sentenceEl) return;
      clearElement(sentenceEl);
      const frag = typeof doc.createDocumentFragment === "function" ? doc.createDocumentFragment() : null;
      const host = frag || sentenceEl;
      const append = (node) => {
        if (node) host.appendChild(node);
      };

      append(makeSpan("sentence-lead", "Let's play"));

      const level = ctx.level;
      const platformId = ctx.platformId;
      const platformName = ctx.platformName;

      if (level === "platform") {
        if (ctx.selectedItem) {
          const name = platformDisplayLabel(ctx.selectedItem) || "Platform";
          appendActiveToken(
            host,
            "sentence-token is-active is-platform",
            "platform",
            name,
            `Browse ${name} games`,
            onActivate,
          );
        }
      } else if (level === "letter") {
        if (platformId !== "") {
          const displayName = platformName || platformId;
          appendDoneToken(
            host,
            "platform",
            displayName,
            "/",
            `Go back to ${displayName}`,
          );
        }
        if (ctx.letter !== "") {
          appendActiveToken(
            host,
            "sentence-token is-active is-letter is-glyph",
            "letter",
            ctx.letter,
            `Browse ${ctx.letter} games`,
            onActivate,
          );
        }
      } else if (level === "game") {
        if (platformId !== "") {
          const displayName = platformName || platformId;
          appendDoneToken(
            host,
            "platform",
            displayName,
            "/",
            `Go back to ${displayName}`,
          );
        }
        if (ctx.bucket !== "" && platformId !== "") {
          appendDoneToken(
            host,
            "letter",
            ctx.bucket,
            `/${platformId}`,
            `Go back to ${ctx.bucket}`,
          );
        }
        if (ctx.selectedItem) {
          appendSentenceBreak(host);
          const title = ctx.title || "Untitled";
          appendActiveToken(
            host,
            "sentence-token is-active is-title",
            "game",
            title,
            `Play ${title}`,
            onActivate,
          );
        }
      } else if (level === "search") {
        appendSentenceBreak(host);
        if (ctx.items.length > 0 && ctx.selectedItem) {
          const title = ctx.title || "Untitled";
          appendActiveToken(
            host,
            "sentence-token is-active is-title",
            "game",
            title,
            `Play ${title}`,
            onActivate,
          );
        } else {
          const empty = makeSpan("sentence-token is-empty", "No matches");
          setAttributeSafe(empty, "aria-hidden", "false");
          append(empty);
        }
      }

      if (frag) sentenceEl.appendChild(frag);
    }

    // ---- Rail ------------------------------------------------------------

    function railAriaLabel(level) {
      if (level === "platform") return "Choose a platform";
      if (level === "letter") return "Choose a letter";
      if (level === "game") return "Neighbouring games";
      if (level === "search") return "Search result neighbours";
      return "Options";
    }

    function wireRailButton(button, key) {
      if (typeof button.addEventListener !== "function") return;
      button.addEventListener("click", (event) => {
        if (destroyed) return;
        stopEvent(event);
        if (typeof key === "string" && key !== "") {
          if (onSelect) onSelect(key);
          focusStage();
        }
      });
    }

    function makeRailButton(className, key, label, selected) {
      const button = makeButton(`${className}${selected ? " is-selected" : ""}`, label);
      setAttributeSafe(button, "data-key", key);
      setAttributeSafe(button, "aria-pressed", selected ? "true" : "false");
      wireRailButton(button, key);
      return button;
    }

    function makeNeighborButton(item, direction) {
      const key = itemKeyString(item);
      if (key === "") return null;
      const isPrev = direction === "prev";
      const title = itemLabelString(item) || "Untitled";
      const button = createElement("button");
      button.className = `rail-item neighbor-item ${isPrev ? "is-prev" : "is-next"}`;
      button.type = "button";
      setAttributeSafe(button, "type", "button");
      setAttributeSafe(button, "data-key", key);
      setAttributeSafe(
        button,
        "aria-label",
        `${isPrev ? "Previous" : "Next"} game: ${title}`,
      );
      const kicker = makeSpan("neighbor-kicker", isPrev ? "Prev" : "Next");
      const titleSpan = makeSpan("neighbor-title", title);
      button.appendChild(kicker);
      button.appendChild(titleSpan);
      wireRailButton(button, key);
      return button;
    }

    function buildRail(ctx) {
      if (!railEl) return;
      setAttributeSafe(railEl, "role", "group");
      setAttributeSafe(railEl, "aria-label", railAriaLabel(ctx.level));
      clearElement(railEl);

      let renderedCount = 0;
      function append(button) {
        if (!button) return;
        railEl.appendChild(button);
        renderedCount += 1;
      }

      if (ctx.level === "platform") {
        if (ctx.items.length > 1) {
          ctx.items.forEach((item, index) => {
            const key = itemKeyString(item);
            if (key === "") return;
            const label = platformDisplayLabel(item) || "Platform";
            append(makeRailButton("rail-item platform-item", key, label, index === ctx.selectedIndex));
          });
        }
      } else if (ctx.level === "letter") {
        ctx.items.forEach((item, index) => {
          const key = itemKeyString(item);
          if (key === "") return;
          const label = itemLabelString(item) || key;
          append(makeRailButton("rail-item letter-item", key, label, index === ctx.selectedIndex));
        });
      } else if (ctx.level === "game" || ctx.level === "search") {
        if (ctx.items.length > 1 && ctx.selectedItem) {
          const pair = neighborItems(ctx.items, ctx.selectedIndex);
          append(makeNeighborButton(pair.prev, "prev"));
          append(makeNeighborButton(pair.next, "next"));
        }
      }

      setHidden(railEl, renderedCount === 0);
    }

    // ---- Meta ------------------------------------------------------------

    function buildMetaText(ctx) {
      const level = ctx.level;
      const items = ctx.items;
      const selectedItem = ctx.selectedItem;
      const selectedIndex = ctx.selectedIndex;

      if (level === "platform") {
        if (!selectedItem) return "";
        const itemMeta = cleanText(selectedItem.meta);
        const parts = [];
        if (items.length > 1) {
          if (itemMeta !== "") parts.push(itemMeta);
          parts.push(`${selectedIndex + 1} of ${items.length} platforms`);
        } else if (itemMeta !== "") {
          parts.push(itemMeta);
        } else {
          const count = typeof selectedItem.gameCount === "number" && Number.isFinite(selectedItem.gameCount)
            ? Math.max(0, Math.trunc(selectedItem.gameCount))
            : items.length;
          parts.push(`${count} ${count === 1 ? "game" : "games"}`);
        }
        return parts.join(" · ");
      }

      if (level === "letter") {
        if (ctx.letter === "" && !selectedItem) return "";
        const parts = [];
        if (ctx.letter !== "") {
          const count = letterCountFor(selectedItem);
          if (count !== null) {
            parts.push(`${ctx.letter} — ${count} ${count === 1 ? "game" : "games"}`);
          } else {
            parts.push(ctx.letter);
          }
        }
        if (items.length > 0) {
          parts.push(`${selectedIndex + 1} of ${items.length} letters`);
        }
        return parts.join(" · ");
      }

      if (level === "game") {
        const parts = [];
        if (ctx.selectedGame) {
          const metaText = gameMeta(ctx.selectedGame);
          if (metaText !== "") parts.push(metaText);
          const romName = cleanText(ctx.selectedGame.romFileName) || cleanText(ctx.selectedGame.id);
          if (romName !== "" && romName !== ctx.title) parts.push(romName);
        }
        if (selectedItem) parts.push(`${selectedIndex + 1} of ${items.length}`);
        return parts.join(" · ");
      }

      if (level === "search") {
        const query = ctx.query;
        if (items.length > 0) {
          const count = items.length;
          const total = Math.max(ctx.searchTotal, count);
          const resultText = total > count
            ? `${count} of ${total} results`
            : `${count} ${count === 1 ? "result" : "results"}`;
          const prefix = query !== "" ? `Search “${query}”` : "Search";
          return `${prefix} · ${resultText}`;
        }
        if (query !== "") return `No games match “${query}”`;
        return "Search to find a game";
      }

      return cleanText(selectedItem && selectedItem.meta);
    }

    function buildMeta(ctx) {
      if (!metaEl) return;
      metaEl.textContent = buildMetaText(ctx);
    }

    function buildHint(ctx) {
      if (!hintEl) return;
      clearElement(hintEl);
      const groups = [];
      if (ctx.level === "platform") {
        groups.push([["↑", "↓"], "Change platform"]);
        groups.push([["Enter"], ctx.selectedItem && ctx.selectedItem.platformId === "favorites" ? "Saved games" : "Letters"]);
        groups.push([["/"], "Search"]);
      } else if (ctx.level === "letter") {
        groups.push([["↑", "↓"], "Letter"]);
        groups.push([["←", "→"], "Jump"]);
        groups.push([["Enter"], "Games"]);
        groups.push([["Esc"], "Back"]);
      } else if (ctx.level === "game") {
        groups.push([["↑", "↓"], "Game"]);
        groups.push([["←", "→"], ctx.wheel && ctx.wheel.favorites ? "Jump favorites" : "Jump letter"]);
        groups.push([["Enter"], "Play"]);
        groups.push([["Esc"], "Back"]);
      } else if (ctx.level === "search") {
        groups.push([["↑", "↓"], "Result"]);
        groups.push([["Enter"], "Play"]);
        groups.push([["Esc"], "Clear search"]);
      } else {
        groups.push([["/"], "Search"]);
      }
      const frag = typeof doc.createDocumentFragment === "function" ? doc.createDocumentFragment() : null;
      const host = frag || hintEl;
      groups.forEach((group, index) => {
        if (index > 0) host.appendChild(makeSpan("hint-sep", "·"));
        const item = makeSpan("hint-item", "");
        (group[0] || []).forEach((keyText) => {
          const kbd = createElement("kbd");
          kbd.textContent = keyText;
          item.appendChild(kbd);
        });
        item.appendChild(makeSpan("hint-label", group[1] || ""));
        host.appendChild(item);
      });
      if (frag) hintEl.appendChild(frag);
    }

    // ---- Glyph / actions -------------------------------------------------

    function buildGlyph(ctx) {
      if (!glyphEl) return;
      let text = "";
      if (ctx.level === "letter") text = ctx.letter;
      else if (ctx.level === "platform") text = ctx.platformActiveName;
      if (text !== "") {
        glyphEl.textContent = text;
        setHidden(glyphEl, false);
        setAttributeSafe(glyphEl, "aria-hidden", "true");
      } else {
        glyphEl.textContent = "";
        setHidden(glyphEl, true);
      }
    }

    // ---- Scene -----------------------------------------------------------

    function getImageCtor() {
      if (win && typeof win.Image === "function") return win.Image;
      if (typeof Image === "function") return Image;
      return null;
    }

    function chooseSceneLayer() {
      if (!sceneImgA && !sceneImgB) return null;
      if (!sceneImgA) return sceneImgB;
      if (!sceneImgB) return sceneImgA;
      if (activeSceneLayer === sceneImgA) return sceneImgB;
      if (activeSceneLayer === sceneImgB) return sceneImgA;
      return sceneImgA;
    }

    function clearSceneListeners() {
      if (sceneCleanup) {
        const cleanup = sceneCleanup;
        sceneCleanup = null;
        try {
          cleanup();
        } catch (error) {
          // Ignore cleanup errors.
        }
      }
    }

    function buildSceneCandidates(game) {
      const candidates = [];
      function add(url) {
        const text = cleanText(url);
        if (text === "" || candidates.indexOf(text) >= 0) return;
        candidates.push(text);
      }
      if (game) {
        const primary = gameBackgroundUrl(game);
        add(primary);
        if (primary) {
          const title = cleanText(game.imageTitle);
          const shot = cleanText(game.image);
          if (primary === title) add(shot);
          else add(title);
        }
      }
      add(heroImage);
      return candidates;
    }

    function loadSceneAttempt(layer, candidates, index, token) {
      if (destroyed || token !== sceneToken) return;
      if (!layer || index >= candidates.length) {
        if (layer) {
          removeClass(layer, "is-active");
          setAttributeSafe(layer, "aria-hidden", "true");
          setHidden(layer, true);
        }
        return;
      }

      const url = candidates[index];
      clearSceneListeners();

      // The incoming layer must be ready to crossfade in, never already active.
      if (layer !== activeSceneLayer) {
        removeClass(layer, "is-active");
      }
      setHidden(layer, false);
      setAttributeSafe(layer, "alt", "");
      setAttributeSafe(layer, "aria-hidden", "true");
      setAttributeSafe(layer, "referrerpolicy", "no-referrer");
      setAttributeSafe(layer, "decoding", "async");
      try {
        layer.alt = "";
        layer.referrerPolicy = "no-referrer";
        layer.decoding = "async";
      } catch (error) {
        // Optional image properties.
      }

      let settled = false;

      function cleanup() {
        try {
          if (typeof layer.removeEventListener === "function") {
            layer.removeEventListener("load", handleLoad);
            layer.removeEventListener("error", handleError);
          }
        } catch (error) {
          // Ignore listener cleanup errors.
        }
        try {
          if (layer.onload === handleLoad) layer.onload = null;
          if (layer.onerror === handleError) layer.onerror = null;
        } catch (error) {
          // Ignore handler cleanup errors.
        }
        if (sceneCleanup === cleanup) sceneCleanup = null;
      }

      function handleLoad() {
        if (settled) return;
        settled = true;
        cleanup();
        if (destroyed || token !== sceneToken) return;
        const previous = activeSceneLayer;
        if (previous && previous !== layer) removeClass(previous, "is-active");
        setHidden(layer, false);
        addClass(layer, "is-active");
        setAttributeSafe(layer, "aria-hidden", "true");
        activeSceneLayer = layer;
      }

      function handleError() {
        if (settled) return;
        settled = true;
        cleanup();
        if (destroyed || token !== sceneToken) return;
        removeClass(layer, "is-active");
        if (index + 1 < candidates.length) {
          loadSceneAttempt(layer, candidates, index + 1, token);
        } else {
          setAttributeSafe(layer, "aria-hidden", "true");
          setHidden(layer, true);
        }
      }

      sceneCleanup = cleanup;
      try {
        if (typeof layer.addEventListener === "function") {
          layer.addEventListener("load", handleLoad);
          layer.addEventListener("error", handleError);
        }
      } catch (error) {
        // Ignore listener registration errors.
      }
      try {
        layer.onload = handleLoad;
        layer.onerror = handleError;
      } catch (error) {
        // Ignore handler assignment errors.
      }

      try {
        layer.src = url;
      } catch (error) {
        handleError();
        return;
      }

      if (layer.complete && typeof layer.naturalWidth === "number" && layer.naturalWidth > 0) {
        handleLoad();
      }
    }

    function updateScene(ctx) {
      const game = ctx.isGameContext ? ctx.selectedGame : null;
      const primary = game ? gameBackgroundUrl(game) : null;
      const desired = primary || heroImage;
      if (!desired) return;
      if (desired === sceneDesiredUrl) return;
      sceneDesiredUrl = desired;
      sceneToken += 1;
      const token = sceneToken;
      const layer = chooseSceneLayer();
      if (!layer) return;
      const candidates = buildSceneCandidates(game);
      loadSceneAttempt(layer, candidates, 0, token);
    }

    function preloadNeighborArt(ctx) {
      if (ctx.level !== "game" && ctx.level !== "search") return;
      if (ctx.items.length < 2 || !ctx.selectedItem) return;
      const ImageCtor = getImageCtor();
      if (!ImageCtor) return;
      const pair = neighborItems(ctx.items, ctx.selectedIndex);
      const queue = [pair.prev, pair.next];
      const seenNow = new Set();
      for (const item of queue) {
        if (!item || typeof item !== "object") continue;
        if (item.kind !== "game") continue;
        const game = gameFromItem(item);
        const url = gameBackgroundUrl(game);
        if (!url) continue;
        if (preloadedSceneUrls.has(url) || seenNow.has(url)) continue;
        seenNow.add(url);
        preloadedSceneUrls.add(url);
        try {
          const preload = new ImageCtor();
          preload.src = url;
        } catch (error) {
          preloadedSceneUrls.delete(url);
        }
      }
    }

    // ---- Monitor ---------------------------------------------------------

    function clearMonitorListeners() {
      if (monitorCleanup) {
        const cleanup = monitorCleanup;
        monitorCleanup = null;
        try {
          cleanup();
        } catch (error) {
          // Ignore cleanup errors.
        }
      }
    }

    function hideMonitor() {
      monitorToken += 1;
      clearMonitorListeners();
      monitorAssignedUrl = null;
      if (monitorEl) {
        setHidden(monitorEl, true);
        removeClass(monitorEl, "is-missing");
      }
      if (gameShotEl) setHidden(gameShotEl, true);
    }

    function startMonitorLoad(url, altText) {
      monitorToken += 1;
      const token = monitorToken;
      clearMonitorListeners();
      monitorAssignedUrl = url;

      removeClass(monitorEl, "is-missing");
      setHidden(gameShotEl, false);
      setAttributeSafe(gameShotEl, "alt", altText);
      setAttributeSafe(gameShotEl, "referrerpolicy", "no-referrer");
      setAttributeSafe(gameShotEl, "decoding", "async");
      try {
        gameShotEl.alt = altText;
        gameShotEl.referrerPolicy = "no-referrer";
        gameShotEl.decoding = "async";
      } catch (error) {
        // Optional image properties.
      }

      let settled = false;

      function cleanup() {
        try {
          if (typeof gameShotEl.removeEventListener === "function") {
            gameShotEl.removeEventListener("load", handleLoad);
            gameShotEl.removeEventListener("error", handleError);
          }
        } catch (error) {
          // Ignore listener cleanup errors.
        }
        try {
          if (gameShotEl.onload === handleLoad) gameShotEl.onload = null;
          if (gameShotEl.onerror === handleError) gameShotEl.onerror = null;
        } catch (error) {
          // Ignore handler cleanup errors.
        }
        if (monitorCleanup === cleanup) monitorCleanup = null;
      }

      function handleLoad() {
        if (settled) return;
        settled = true;
        cleanup();
        if (destroyed || token !== monitorToken || monitorAssignedUrl !== url) return;
        removeClass(monitorEl, "is-missing");
        setHidden(gameShotEl, false);
      }

      function handleError() {
        if (settled) return;
        settled = true;
        cleanup();
        if (destroyed || token !== monitorToken || monitorAssignedUrl !== url) return;
        addClass(monitorEl, "is-missing");
        setHidden(gameShotEl, true);
      }

      monitorCleanup = cleanup;
      try {
        if (typeof gameShotEl.addEventListener === "function") {
          gameShotEl.addEventListener("load", handleLoad);
          gameShotEl.addEventListener("error", handleError);
        }
      } catch (error) {
        // Ignore listener registration errors.
      }
      try {
        gameShotEl.onload = handleLoad;
        gameShotEl.onerror = handleError;
      } catch (error) {
        // Ignore handler assignment errors.
      }

      try {
        if (getAttributeSafe(gameShotEl, "src") === url && typeof gameShotEl.removeAttribute === "function") {
          gameShotEl.removeAttribute("src");
        }
      } catch (error) {
        // Optional force reload.
      }

      try {
        gameShotEl.src = url;
      } catch (error) {
        handleError();
        return;
      }

      if (gameShotEl.complete && typeof gameShotEl.naturalWidth === "number" && gameShotEl.naturalWidth > 0) {
        handleLoad();
      }
    }

    function buildMonitor(ctx) {
      const title = ctx.title;
      if (monitorEl) setData(monitorEl, "initials", initialsFor(title));

      const showLevel = (ctx.level === "game" || ctx.level === "search") && ctx.selectedIsGame;
      const game = ctx.selectedGame;
      const shotUrl = showLevel && game ? gameShotUrl(game) : null;

      if (!showLevel || !shotUrl) {
        hideMonitor();
        return;
      }

      if (monitorEl) setHidden(monitorEl, false);
      if (monitorCaptionEl) monitorCaptionEl.textContent = "In-game";
      if (monitorCountEl) monitorCountEl.textContent = `${ctx.selectedIndex + 1} / ${ctx.items.length}`;

      if (!gameShotEl) return;
      const altText = `${title || "Game"} in-game screenshot`;
      if (monitorAssignedUrl === shotUrl) {
        setAttributeSafe(gameShotEl, "alt", altText);
        try {
          gameShotEl.alt = altText;
        } catch (error) {
          // Optional image property.
        }
        return;
      }
      startMonitorLoad(shotUrl, altText);
    }

    // ---- Input: wheel / swipe -------------------------------------------

    function clearSuppressClickTimer() {
      if (suppressClickTimer !== null && timerClear) {
        try {
          timerClear(suppressClickTimer);
        } catch (error) {
          // Ignore timer cleanup errors.
        }
      }
      suppressClickTimer = null;
    }

    function clearSuppressClick() {
      clearSuppressClickTimer();
      suppressClick = false;
    }

    function armSuppressClick() {
      clearSuppressClickTimer();
      suppressClick = true;
      if (!timerSet) return;
      try {
        const timer = timerSet(() => {
          suppressClickTimer = null;
          suppressClick = false;
        }, SUPPRESS_CLICK_MS);
        suppressClickTimer = timer === undefined ? null : timer;
      } catch (error) {
        suppressClickTimer = null;
      }
    }

    function handleStageClick(event) {
      if (!suppressClick) return;
      clearSuppressClick();
      if (event) {
        try {
          if (typeof event.preventDefault === "function") event.preventDefault();
          if (typeof event.stopPropagation === "function") event.stopPropagation();
          if (typeof event.stopImmediatePropagation === "function") event.stopImmediatePropagation();
        } catch (error) {
          // Ignore event errors.
        }
      }
    }

    function handleWheel(event) {
      if (destroyed || !event) return;
      if (event.ctrlKey) return;
      if (isWheelIgnoredTarget(event.target)) return;
      if (!onStep) return;
      preventEvent(event);

      let deltaY = Number(event.deltaY);
      if (!Number.isFinite(deltaY) || deltaY === 0) return;
      if (event.deltaMode === 1) {
        deltaY *= WHEEL_LINE_HEIGHT_PX;
      } else if (event.deltaMode === 2) {
        deltaY *= WHEEL_PAGE_HEIGHT_PX;
      }

      if (wheelAccum !== 0 && (wheelAccum > 0) !== (deltaY > 0)) wheelAccum = 0;
      wheelAccum += deltaY;
      if (Math.abs(wheelAccum) < WHEEL_STEP_THRESHOLD_PX) return;
      const direction = wheelAccum > 0 ? 1 : -1;
      wheelAccum = 0;
      onStep(direction);
    }

    function releasePointerCapture(state) {
      if (!state || !state.captureEl || !state.captured) return;
      try {
        if (typeof state.captureEl.releasePointerCapture === "function" && state.pointerId !== undefined) {
          state.captureEl.releasePointerCapture(state.pointerId);
        }
      } catch (error) {
        // Ignore capture release errors.
      }
      state.captured = false;
    }

    function startSwipe(pointerId, x, y, captureEl) {
      let captured = false;
      if (captureEl && pointerId !== undefined && typeof captureEl.setPointerCapture === "function") {
        try {
          captureEl.setPointerCapture(pointerId);
          captured = true;
        } catch (error) {
          captured = false;
        }
      }
      swipe = {
        pointerId,
        startX: Number.isFinite(x) ? x : 0,
        startY: Number.isFinite(y) ? y : 0,
        lastX: Number.isFinite(x) ? x : 0,
        lastY: Number.isFinite(y) ? y : 0,
        maxDist: 0,
        captureEl: captureEl || null,
        captured,
      };
    }

    function updateSwipe(x, y) {
      if (!swipe) return;
      if (Number.isFinite(x)) swipe.lastX = x;
      if (Number.isFinite(y)) swipe.lastY = y;
      const dx = Math.abs(swipe.lastX - swipe.startX);
      const dy = Math.abs(swipe.lastY - swipe.startY);
      const dist = Math.max(dx, dy);
      if (dist > swipe.maxDist) swipe.maxDist = dist;
    }

    function finishSwipe(x, y) {
      if (!swipe) return;
      const state = swipe;
      if (Number.isFinite(x)) state.lastX = x;
      if (Number.isFinite(y)) state.lastY = y;
      updateSwipe(state.lastX, state.lastY);
      swipe = null;
      releasePointerCapture(state);

      const dx = state.lastX - state.startX;
      const dy = state.lastY - state.startY;
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      if (Math.max(absX, absY, state.maxDist) < SWIPE_THRESHOLD_PX) return;
      if (absX === 0 && absY === 0) return;

      armSuppressClick();
      let direction;
      if (absX >= absY) {
        direction = dx < 0 ? 1 : -1; // swipe left = next, right = previous
      } else {
        direction = dy < 0 ? 1 : -1; // swipe up = next, down = previous
      }
      if (onStep) onStep(direction);
    }

    function handlePointerDown(event) {
      if (destroyed || !event) return;
      if (event.isPrimary === false) return;
      if (event.pointerType === "mouse" && typeof event.button === "number" && event.button !== 0) return;
      clearSuppressClick();
      if (isInteractiveTarget(event.target)) return;
      wheelAccum = 0;
      if (swipe) releasePointerCapture(swipe);
      const captureEl = typeof stage.setPointerCapture === "function" ? stage : null;
      startSwipe(
        event.pointerId,
        Number.isFinite(event.clientX) ? event.clientX : 0,
        Number.isFinite(event.clientY) ? event.clientY : 0,
        captureEl,
      );
    }

    function handlePointerMove(event) {
      if (destroyed || !swipe || !event) return;
      if (event.pointerId !== undefined && swipe.pointerId !== undefined && event.pointerId !== swipe.pointerId) return;
      updateSwipe(
        Number.isFinite(event.clientX) ? event.clientX : swipe.lastX,
        Number.isFinite(event.clientY) ? event.clientY : swipe.lastY,
      );
      if (swipe.maxDist > SWIPE_MOVE_SLOP_PX) preventEvent(event);
    }

    function handlePointerUp(event) {
      if (destroyed || !swipe || !event) return;
      if (event.pointerId !== undefined && swipe.pointerId !== undefined && event.pointerId !== swipe.pointerId) return;
      const x = Number.isFinite(event.clientX) ? event.clientX : swipe.lastX;
      const y = Number.isFinite(event.clientY) ? event.clientY : swipe.lastY;
      finishSwipe(x, y);
    }

    function handlePointerCancel(event) {
      if (!swipe) return;
      if (event && event.pointerId !== undefined && swipe.pointerId !== undefined && event.pointerId !== swipe.pointerId) return;
      const state = swipe;
      swipe = null;
      releasePointerCapture(state);
    }

    function touchPoint(event, listName) {
      const list = event && event[listName];
      if (!list || typeof list.length !== "number" || list.length === 0) return null;
      return list[0] || null;
    }

    function handleTouchStart(event) {
      if (destroyed || !event) return;
      const touches = event.touches;
      if (!touches || touches.length !== 1) return;
      clearSuppressClick();
      if (isInteractiveTarget(event.target)) return;
      const point = touchPoint(event, "touches");
      if (!point) return;
      wheelAccum = 0;
      startSwipe(undefined, Number.isFinite(point.clientX) ? point.clientX : 0, Number.isFinite(point.clientY) ? point.clientY : 0, null);
    }

    function handleTouchMove(event) {
      if (destroyed || !swipe || !event) return;
      const point = touchPoint(event, "touches");
      if (!point) return;
      updateSwipe(point.clientX, point.clientY);
      if (swipe.maxDist > SWIPE_MOVE_SLOP_PX) preventEvent(event);
    }

    function handleTouchEnd(event) {
      if (destroyed || !swipe || !event) return;
      const point = touchPoint(event, "changedTouches") || touchPoint(event, "touches");
      finishSwipe(
        point && Number.isFinite(point.clientX) ? point.clientX : swipe.lastX,
        point && Number.isFinite(point.clientY) ? point.clientY : swipe.lastY,
      );
    }

    function handleTouchCancel() {
      if (!swipe) return;
      const state = swipe;
      swipe = null;
      releasePointerCapture(state);
    }

    function registerStageListener(type, handler, options) {
      if (!stage || typeof stage.addEventListener !== "function") return;
      let usedOptions = options;
      try {
        stage.addEventListener(type, handler, options);
      } catch (error) {
        usedOptions = typeof options === "object" && options ? !!options.capture : !!options;
        try {
          stage.addEventListener(type, handler, usedOptions);
        } catch (innerError) {
          try {
            stage.addEventListener(type, handler, false);
            usedOptions = false;
          } catch (lastError) {
            return;
          }
        }
      }
      stageListeners.push({ type, handler, options: usedOptions });
    }

    // ---- Render ----------------------------------------------------------

    function render(snapshot) {
      if (destroyed) return;
      const snap = snapshot && typeof snapshot === "object" ? snapshot : {};
      const level = resolveLevel(snap);
      const items = resolveItems(snap);
      const selectedIndex = resolveSelectedIndex(snap, items);
      const selectedItem = selectedIndex >= 0 ? items[selectedIndex] || null : null;
      const selectedIsGame = !!(selectedItem && selectedItem.kind === "game");
      const isGameContext = selectedIsGame && (level === "game" || level === "search");
      const selectedGame = isGameContext ? gameFromItem(selectedItem) : null;
      const wheel = snap.wheel && typeof snap.wheel === "object" ? snap.wheel : {};
      const wheelPath = typeof snap.wheelPath === "string"
        ? snap.wheelPath
        : (typeof wheel.path === "string" ? wheel.path : "");
      const pathSegments = level === "game" || level === "letter" ? splitPath(wheelPath) : [];

      let platformId = "";
      if (level === "platform") {
        if (selectedItem) platformId = firstText(selectedItem.platformId, selectedItem.key);
      } else if (level === "letter" || level === "game") {
        platformId = firstText(wheel.platformId, selectedItem && selectedItem.platformId);
        if (platformId === "" && pathSegments.length > 0) platformId = pathSegments[0];
      } else if (level === "search") {
        platformId = firstText(selectedItem && selectedItem.platformId, wheel.platformId);
      }

      let bucket = "";
      if (level === "game") {
        bucket = firstText(selectedItem && selectedItem.bucket, wheel.bucket);
        if (bucket === "" && pathSegments.length > 1) bucket = pathSegments[1];
      }

      let platformName = "";
      if (level === "platform") {
        platformName = selectedItem ? platformDisplayLabel(selectedItem) : "";
      } else if (level === "letter" || level === "game") {
        const rawLabel = firstText(wheel.platformLabel, selectedItem && selectedItem.platformLabel);
        if (rawLabel !== "") platformName = platformDisplayLabel(rawLabel);
        if ((platformName === "" || platformName === "Platform") && platformId !== "") {
          platformName = platformDisplayLabel(platformId);
        }
      }

      const letterText = level === "letter"
        ? (selectedItem ? (itemLabelString(selectedItem) || itemKeyString(selectedItem) || cleanText(selectedItem.bucket)) : "")
        : "";
      const title = selectedItem ? gameTitleFor(selectedItem, selectedGame) : "";
      const query = resolveQuery(snap);
      let searchTotal = items.length;
      let rawTotal = typeof snap.searchTotal === "number" && Number.isFinite(snap.searchTotal)
        ? snap.searchTotal
        : null;
      if (rawTotal === null && wheel && typeof wheel.total === "number" && Number.isFinite(wheel.total)) {
        rawTotal = wheel.total;
      }
      if (rawTotal !== null) {
        searchTotal = Math.max(items.length, Math.max(0, Math.trunc(rawTotal)));
      }

      const ctx = {
        level,
        items,
        selectedIndex,
        selectedItem,
        selectedKey: selectedItem ? itemKeyString(selectedItem) : "",
        selectedIsGame,
        isGameContext,
        selectedGame,
        wheel,
        wheelPath,
        platformId,
        platformName,
        platformActiveName: level === "platform" ? platformName : "",
        bucket,
        letter: letterText,
        title,
        query,
        searchTotal,
      };

      // Root/stage data contract.
      setData(root, "level", level);
      setData(root, "scene", selectedGame ? "game" : "hero");
      setData(stage, "level", level);
      const titleForLength = level === "platform"
        ? platformName
        : (level === "letter" ? letterText : title);
      setData(stage, "titleLength", titleLengthFor(titleForLength));

      // Accent hue: deterministic for games, platform-derived elsewhere.
      let hue;
      if (selectedGame) {
        const hueKey = firstText(
          selectedItem && selectedItem.gameKey,
          selectedItem && selectedItem.key,
          selectedGame.gameKey,
          selectedGame.id,
          selectedGame.title,
          selectedItem && selectedItem.label,
        );
        hue = hueForKey(hueKey);
      } else {
        hue = platformHue(platformId);
      }
      if (!Number.isInteger(hue)) hue = 0;
      hue = ((hue % 360) + 360) % 360;
      const hue2 = (hue + 330) % 360;
      setStyleVar(root, "--accent-h", hue);
      setStyleVar(root, "--accent-h2", hue2);

      // Managed elements.
      buildSentence(ctx);
      buildRail(ctx);
      buildMeta(ctx);
      buildHint(ctx);
      buildGlyph(ctx);
      if (actionsEl) setHidden(actionsEl, !selectedIsGame);
      buildMonitor(ctx);
      updateScene(ctx);
      preloadNeighborArt(ctx);
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      sceneToken += 1;
      monitorToken += 1;
      clearSceneListeners();
      clearMonitorListeners();
      clearSuppressClickTimer();
      if (swipe) {
        releasePointerCapture(swipe);
        swipe = null;
      }
      wheelAccum = 0;
      for (const listener of stageListeners) {
        try {
          stage.removeEventListener(listener.type, listener.handler, listener.options);
        } catch (error) {
          try {
            stage.removeEventListener(listener.type, listener.handler, false);
          } catch (innerError) {
            // Ignore listener cleanup errors.
          }
        }
      }
      stageListeners.length = 0;
    }

    // ---- Setup -----------------------------------------------------------

    try {
      if (!getAttributeSafe(stage, "tabindex")) setAttributeSafe(stage, "tabindex", "0");
    } catch (error) {
      // Ignore attribute setup errors.
    }

    registerStageListener("wheel", handleWheel, { passive: false });
    registerStageListener("pointerdown", handlePointerDown, { passive: true });
    registerStageListener("pointermove", handlePointerMove, { passive: false });
    registerStageListener("pointerup", handlePointerUp, { passive: true });
    registerStageListener("pointercancel", handlePointerCancel, { passive: true });
    registerStageListener("click", handleStageClick, true);

    const hasPointerEvents = !!(win && typeof win.PointerEvent !== "undefined");
    if (!hasPointerEvents) {
      registerStageListener("touchstart", handleTouchStart, { passive: true });
      registerStageListener("touchmove", handleTouchMove, { passive: false });
      registerStageListener("touchend", handleTouchEnd, { passive: true });
      registerStageListener("touchcancel", handleTouchCancel, { passive: true });
    }

    return {
      render,
      focus: focusStage,
      destroy,
    };
  }

  const StageView = {
    createStageView,
    platformDisplayLabel,
    hueForKey,
    platformHue,
    gameMeta,
    neighborItems,
    gameBackgroundUrl,
    gameShotUrl,
    initialsFor,
  };

  if (typeof window !== "undefined") window.StageView = StageView;
  if (typeof module !== "undefined" && module.exports) module.exports = StageView;
})();
