(() => {
  "use strict";

  const DEFAULT_HERO_IMAGE = "assets/arcade-hero.webp";

  const WHEEL_STEP_THRESHOLD_PX = 80;
  const WHEEL_LINE_HEIGHT_PX = 16;
  const WHEEL_PAGE_HEIGHT_PX = 300;

  const SWIPE_THRESHOLD_PX = 44;
  const SWIPE_MOVE_SLOP_PX = 10;
  const SUPPRESS_CLICK_MS = 400;
  const SWIPE_COMMIT_FRACTION = 0.25;
  const SWIPE_FLICK_VELOCITY = 0.35;
  const SWIPE_FLICK_MIN_PX = 18;
  const SWIPE_VELOCITY_WINDOW_MS = 80;

  const MOTION = Object.freeze({
    titleMs: 240,
    sceneMs: 380,
    monitorMs: 300,
    monitorDelayMs: 40,
    driftMs: 180,
    driftDelayMs: 50,
    driftPx: 10,
    snapMinMs: 120,
    snapMaxMs: 220,
    commitMinMs: 120,
    commitMaxMs: 240,
    easeOut: "cubic-bezier(.22,.8,.25,1)",
    easeRoll: "cubic-bezier(.2,.75,.25,1)",
    introStepMs: 140,
    introHoldMs: 120,
    introSettleMs: 60,
    introMaxMs: 580,
    letterStepMs: 200,
    scenePanPercent: 2.5,
  });

  const TITLE_SHORT_MAX = 16;
  const TITLE_MEDIUM_MAX = 32;
  const RAIL_WINDOW_RADIUS = 2;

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
  function clampNumber(value, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return min;
    return Math.max(min, Math.min(max, n));
  }

  /**
   * Visual-only intro sequence for a letter target: up to two available
   * following alphabet letters (never wrapping through "#"), shown backwards,
   * ending with the real target. ["A","B","C"] -> ["C","B","A"].
   */
  function letterIntroSequence(items, targetKey) {
    const target = cleanText(targetKey).toUpperCase();
    if (target === "" || !/^[A-Z]$/.test(target)) return target === "" ? [] : [target];
    const keys = new Set();
    for (const item of Array.isArray(items) ? items : []) {
      const key = itemKeyString(item).toUpperCase();
      if (/^[A-Z]$/.test(key)) keys.add(key);
    }
    keys.add(target);
    const targetIndex = target.charCodeAt(0) - 65;
    const previews = [];
    for (let offset = 1; offset <= 2; offset += 1) {
      const index = targetIndex + offset;
      if (index >= 26) break;
      const letter = String.fromCharCode(65 + index);
      if (keys.has(letter)) previews.push(letter);
    }
    previews.reverse();
    previews.push(target);
    return previews;
  }

  /**
   * Pure release decision shared by pointer and touch gestures.
   * dx<0 (swipe left) means next (+1); dx>0 means previous (-1).
   */
  function resolveSwipeRelease(input) {
    const raw = input && typeof input === "object" ? input : {};
    const dx = Number.isFinite(raw.dx) ? raw.dx : 0;
    const dy = Number.isFinite(raw.dy) ? raw.dy : 0;
    const width = Number.isFinite(raw.width) && raw.width > 0 ? raw.width : 320;
    const hasHeight = Number.isFinite(raw.height) && raw.height > 0;
    const height = hasHeight ? raw.height : width;
    const vx = Number.isFinite(raw.velocityX) ? raw.velocityX : 0;
    const vy = Number.isFinite(raw.velocityY) ? raw.velocityY : 0;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    if (Math.max(absX, absY) < SWIPE_MOVE_SLOP_PX) {
      return { axis: "none", direction: 0, commit: false, progress: 0, snap: false };
    }
    if (absX > absY) {
      const progress = clampNumber(-dx / width, -1, 1);
      const direction = progress >= 0 ? 1 : -1;
      const threshold = Math.max(SWIPE_THRESHOLD_PX, SWIPE_COMMIT_FRACTION * width);
      const flick = Math.abs(vx) >= SWIPE_FLICK_VELOCITY
        && ((vx < 0 && dx < 0) || (vx > 0 && dx > 0))
        && absX >= SWIPE_FLICK_MIN_PX;
      const commit = absX >= threshold || flick;
      return {
        axis: "horizontal",
        direction,
        commit,
        progress: commit ? direction : progress,
        snap: true,
      };
    }
    const progress = clampNumber(-dy / height, -1, 1);
    const direction = progress > 0 ? 1 : (progress < 0 ? -1 : (dy < 0 ? 1 : -1));
    const flick = Math.abs(vy) >= SWIPE_FLICK_VELOCITY
      && ((vy < 0 && dy < 0) || (vy > 0 && dy > 0))
      && absY >= SWIPE_FLICK_MIN_PX;
    const threshold = hasHeight
      ? Math.max(SWIPE_THRESHOLD_PX, SWIPE_COMMIT_FRACTION * height)
      : SWIPE_THRESHOLD_PX;
    const commit = absY >= threshold || flick;
    return {
      axis: "vertical",
      direction,
      commit,
      progress: commit ? direction : progress,
      snap: true,
    };
  }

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

  function railWindowItems(items, index, radius) {
    if (!Array.isArray(items) || items.length === 0) return [];
    const length = items.length;
    const numeric = Number.isFinite(index) ? Math.trunc(index) : 0;
    const normalized = ((numeric % length) + length) % length;
    const span = Math.max(0, Number.isFinite(radius) ? Math.trunc(radius) : RAIL_WINDOW_RADIUS);
    const size = span * 2 + 1;
    const slots = new Array(size).fill(null);
    const used = new Set();
    function place(offset) {
      const slot = span + offset;
      if (slot < 0 || slot >= size) return;
      const itemIndex = ((normalized + offset) % length + length) % length;
      if (used.has(itemIndex)) return;
      used.add(itemIndex);
      slots[slot] = { item: items[itemIndex], index: itemIndex, offset };
    }
    place(0);
    for (let distance = 1; distance <= span; distance += 1) {
      place(-distance);
      place(distance);
    }
    return slots;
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
    const gameShotNextEl = resolveElement("game-shot-next", ["gameShotNext", "gameShotNextEl"], ["gameShotNext", "gameShotNextEl"]);
    const monitorCaptionEl = resolveElement("monitor-caption", ["monitorCaption", "monitorCaptionEl", "caption", "captionEl"], ["monitorCaption", "monitorCaptionEl", "caption", "captionEl"]);
    const monitorCountEl = resolveElement("monitor-count", ["monitorCount", "monitorCountEl", "countEl"], ["monitorCount", "monitorCountEl", "countEl"]);
    const hintEl = resolveElement("stage-hint", ["hint", "hintEl"], ["hint", "hintEl", "stageHint"]);
    const sceneImgA = resolveElement("scene-img-a", ["sceneImgA", "sceneA", "sceneImageA", "sceneLayerA"], ["sceneImgA", "sceneA", "sceneImageA", "sceneLayerA"]);
    const sceneImgB = resolveElement("scene-img-b", ["sceneImgB", "sceneB", "sceneImageB", "sceneLayerB"], ["sceneImgB", "sceneB", "sceneImageB", "sceneLayerB"]);

    const heroImage = cleanText(opts.heroImage) || DEFAULT_HERO_IMAGE;
    const onSelect = typeof opts.onSelect === "function" ? opts.onSelect : null;
    const onActivate = typeof opts.onActivate === "function" ? opts.onActivate : null;
    const onStep = typeof opts.onStep === "function" ? opts.onStep : null;
    const onHop = typeof opts.onHop === "function" ? opts.onHop : null;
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
    const preloadedShotUrls = new Set();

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

    // ---- Input / motion state -------------------------------------------
    const stageListeners = [];
    let wheelAccum = 0;
    let swipe = null;
    let suppressClick = false;
    let suppressClickTimer = null;
    let renderedCtx = null;
    let pendingScrubCommit = null;
    let scrubPreview = null;
    let scrubSnapMotion = null;
    let titleMotion = null;
    let titleFocusRestore = false;
    let scrubApplying = false;
    let letterIntroState = null;
    let letterRollState = null;
    let letterWrapEl = null;
    let sceneMotion = null;
    let sceneReleaseMotion = null;
    let scenePreviewState = null;
    let scenePreviewToken = 0;
    let monitorMotion = null;
    let monitorReleaseMotion = null;
    let monitorPreviewState = null;
    let monitorPreviewToken = 0;
    let monitorFrontEl = gameShotEl || null;
    let monitorFrontUrl = null;
    let monitorFrontShown = false;
    const activeMotionHandles = new Set();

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

    function motionAllowed() {
      try {
        const rootEl = doc && doc.documentElement;
        if (rootEl) {
          let value = "";
          if (rootEl.dataset && typeof rootEl.dataset.motion === "string") value = rootEl.dataset.motion;
          else if (typeof rootEl.getAttribute === "function") value = rootEl.getAttribute("data-motion") || "";
          if (value === "reduce") return false;
          if (value === "full") return true;
        }
        if (win && typeof win.matchMedia === "function") {
          return !win.matchMedia("(prefers-reduced-motion: reduce)").matches;
        }
      } catch (error) {
        // Fall through to allowed motion.
      }
      return true;
    }

    function clearMotionTimer(timer) {
      if (timer === null || timer === undefined || !timerClear) return;
      try {
        timerClear(timer);
      } catch (error) {
        // Ignore timer cleanup errors.
      }
    }

    function runAnimation(target, frames, options, onDone) {
      const opts = options && typeof options === "object" ? options : {};
      const duration = Number.isFinite(opts.duration) ? Math.max(0, opts.duration) : 0;
      const delay = Number.isFinite(opts.delay) ? Math.max(0, opts.delay) : 0;
      const easing = typeof opts.easing === "string" ? opts.easing : "linear";
      let settled = false;
      let animation = null;
      let timer = null;
      const handle = {
        cancel() {
          if (settled) return;
          settled = true;
          clearMotionTimer(timer);
          activeMotionHandles.delete(handle);
          if (animation) {
            try { animation.cancel(); } catch (error) { /* ignore */ }
          }
        },
        finish() {
          complete(true);
        },
      };
      function complete(natural) {
        if (settled) return;
        settled = true;
        clearMotionTimer(timer);
        activeMotionHandles.delete(handle);
        if (animation) {
          try { animation.cancel(); } catch (error) { /* ignore */ }
        }
        if (typeof onDone === "function") {
          try { onDone(!!natural); } catch (error) { /* ignore animation callback errors */ }
        }
      }
      if (!motionAllowed() || duration <= 0 || !target || typeof target.animate !== "function") {
        settled = true;
        if (typeof onDone === "function") {
          try { onDone(true); } catch (error) { /* ignore */ }
        }
        return handle;
      }
      try {
        animation = target.animate(frames, { duration, delay, easing, fill: "both" });
      } catch (error) {
        settled = true;
        if (typeof onDone === "function") {
          try { onDone(true); } catch (innerError) { /* ignore */ }
        }
        return handle;
      }
      activeMotionHandles.add(handle);
      if (animation && animation.finished && typeof animation.finished.then === "function") {
        animation.finished.then(
          () => complete(true),
          () => { if (!settled) complete(false); },
        );
      } else if (animation) {
        try { animation.onfinish = () => complete(true); } catch (error) { /* ignore */ }
      }
      if (timerSet) {
        try {
          timer = timerSet(() => complete(true), duration + delay + 90);
        } catch (error) {
          timer = null;
        }
      }
      return handle;
    }

    function measureHeight(element) {
      if (!element) return 0;
      try {
        const rect = typeof element.getBoundingClientRect === "function" ? element.getBoundingClientRect() : null;
        if (rect && Number.isFinite(rect.height) && rect.height > 0) return rect.height;
      } catch (error) { /* ignore */ }
      const value = element.offsetHeight || element.clientHeight || 0;
      return Number.isFinite(value) && value > 0 ? value : 0;
    }

    function clearInlineTransform(element) {
      if (!element || !element.style) return;
      try {
        element.style.transform = "";
        if (typeof element.style.removeProperty === "function") element.style.removeProperty("transform");
      } catch (error) { /* ignore */ }
    }

    function setInlineTransform(element, value) {
      if (!element || !element.style) return;
      try { element.style.transform = value; } catch (error) { /* ignore */ }
    }

    function forceStyleFlush(element) {
      if (!element) return;
      try { void element.offsetWidth; } catch (error) { /* ignore */ }
      try {
        if (win && typeof win.getComputedStyle === "function") {
          const computed = win.getComputedStyle(element);
          if (computed) void computed.opacity;
        }
      } catch (error) { /* ignore */ }
    }

    function currentTransformValue(element, fallback) {
      if (!element) return fallback;
      try {
        const view = win && typeof win.getComputedStyle === "function" ? win : null;
        if (view) {
          const computed = view.getComputedStyle(element);
          if (computed && computed.transform && computed.transform !== "none") return computed.transform;
        }
      } catch (error) { /* ignore */ }
      try {
        if (element.style && element.style.transform) return element.style.transform;
      } catch (error) { /* ignore */ }
      return fallback;
    }

    function clearAllMotion() {
      for (const handle of Array.from(activeMotionHandles)) {
        try { handle.cancel(); } catch (error) { /* ignore */ }
      }
      activeMotionHandles.clear();
      if (titleMotion) {
        const motion = titleMotion;
        titleMotion = null;
        if (motion.cancel) motion.cancel();
      }
      if (sceneMotion) {
        const motion = sceneMotion;
        sceneMotion = null;
        if (motion.cancel) motion.cancel();
      }
      if (monitorMotion) {
        const motion = monitorMotion;
        monitorMotion = null;
        if (motion.cancel) motion.cancel();
      }
      if (sceneReleaseMotion) {
        const motion = sceneReleaseMotion;
        sceneReleaseMotion = null;
        if (motion.handle) {
          try { motion.handle.cancel(); } catch (error) { /* ignore */ }
        }
      }
      if (monitorReleaseMotion) {
        const motion = monitorReleaseMotion;
        monitorReleaseMotion = null;
        if (motion.handle) {
          try { motion.handle.cancel(); } catch (error) { /* ignore */ }
        }
      }
      titleTrack && clearInlineTransform(titleTrack);
      if (titleViewport && titleViewport.style) {
        try { titleViewport.style.height = ""; } catch (error) { /* ignore */ }
      }
    }

    // ---- Persistent title reel / monitor layers --------------------------
    let titleViewport = null;
    let titleTrack = null;
    let titleSlots = null;
    try {
      if (doc && typeof doc.createElement === "function") {
        titleViewport = createElement("span");
        titleViewport.className = "title-viewport";
        setAttributeSafe(titleViewport, "data-swipe-surface", "true");
        titleTrack = createElement("span");
        titleTrack.className = "title-track";
        titleSlots = {
          prev: createElement("span"),
          current: createElement("span"),
          next: createElement("span"),
        };
        for (const name of ["prev", "current", "next"]) {
          titleSlots[name].className = `title-slot is-${name}`;
          if (name !== "current") setAttributeSafe(titleSlots[name], "aria-hidden", "true");
          titleTrack.appendChild(titleSlots[name]);
        }
        titleViewport.appendChild(titleTrack);
      }
    } catch (error) {
      titleViewport = null;
      titleTrack = null;
      titleSlots = null;
    }

    for (const shotLayer of [gameShotEl, gameShotNextEl]) {
      if (!shotLayer) continue;
      try { shotLayer.loading = "eager"; } catch (error) { /* ignore */ }
    }
    if (gameShotEl && gameShotNextEl) {
      try {
        if (gameShotEl.parentNode && typeof gameShotEl.parentNode.insertBefore === "function"
            && gameShotNextEl.parentNode !== gameShotEl.parentNode) {
          const glass = gameShotEl.nextSibling || null;
          gameShotEl.parentNode.insertBefore(gameShotNextEl, glass);
        }
        setHidden(gameShotNextEl, true);
        setAttributeSafe(gameShotNextEl, "aria-hidden", "true");
      } catch (error) { /* ignore */ }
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
          finishLetterIntro();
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
          finishLetterIntro();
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
      letterWrapEl = null;
      if (!sentenceEl) return;
      if (titleViewport && titleViewport.parentNode === sentenceEl) {
        try { sentenceEl.removeChild(titleViewport); } catch (error) { /* ignore */ }
      }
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
          const wrap = makeSpan("sentence-letter-reel", "");
          append(wrap);
          const letterButton = appendActiveToken(
            wrap,
            "sentence-token is-active is-letter is-glyph",
            "letter",
            ctx.letter,
            `Browse ${ctx.letter} games`,
            onActivate,
          );
          setAttributeSafe(letterButton, "data-letter", ctx.letter);
          letterWrapEl = wrap;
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
          if (titleViewport) {
            append(titleViewport);
          } else {
            const title = ctx.title || "Untitled";
            appendActiveToken(host, "sentence-token is-active is-title", "game", title, `Play ${title}`, onActivate);
          }
        }
      } else if (level === "search") {
        appendSentenceBreak(host);
        if (ctx.items.length > 0 && ctx.selectedItem) {
          if (titleViewport) {
            append(titleViewport);
          } else {
            const title = ctx.title || "Untitled";
            appendActiveToken(host, "sentence-token is-active is-title", "game", title, `Play ${title}`, onActivate);
          }
        } else {
          const empty = makeSpan("sentence-token is-empty", "No matches");
          setAttributeSafe(empty, "aria-hidden", "false");
          append(empty);
        }
      }

      if (frag) sentenceEl.appendChild(frag);
    }

    // ---- Title reel ------------------------------------------------------

    function titleContext(ctx) {
      return !!(ctx && ctx.selectedIsGame && (ctx.level === "game" || ctx.level === "search"));
    }

    function titleTextForCtx(ctx) {
      return cleanText(ctx && ctx.title) || "Untitled";
    }

    function resetTitleViewportVisuals() {
      if (titleTrack) clearInlineTransform(titleTrack);
      if (titleViewport && titleViewport.style) {
        try { titleViewport.style.height = ""; } catch (error) { /* ignore */ }
      }
      if (titleViewport) setAttributeSafe(titleViewport, "aria-busy", "false");
    }

    function createTitleButton(text) {
      const button = makeButton("sentence-token is-active is-title", text);
      setAttributeSafe(button, "data-token", "game");
      setAttributeSafe(button, "aria-label", `Play ${text}`);
      setAttributeSafe(button, "title", `Play ${text}`);
      if (typeof button.addEventListener === "function") {
        button.addEventListener("click", (event) => {
          if (destroyed) return;
          finishLetterIntro();
          stopEvent(event);
          focusStage();
          if (onActivate) onActivate();
        });
      }
      return button;
    }

    function createTitlePreview(text) {
      const preview = makeSpan("sentence-token is-active is-title title-preview", text);
      setAttributeSafe(preview, "aria-hidden", "true");
      try { preview.inert = true; } catch (error) { /* ignore */ }
      return preview;
    }

    function setTitleSlot(slot, content, hidden) {
      if (!slot) return;
      clearElement(slot);
      setHidden(slot, !!hidden);
      if (content) slot.appendChild(content);
    }

    function elementContainsNode(parent, node) {
      let current = node;
      while (current) {
        if (current === parent) return true;
        current = current.parentNode || current.parentElement || null;
      }
      return false;
    }

    function titleCurrentHasFocus() {
      if (!titleSlots || !titleSlots.current || !doc) return false;
      const active = doc.activeElement;
      if (!active) return false;
      return elementContainsNode(titleSlots.current, active);
    }

    function focusTitleButton(button) {
      if (!button || typeof button.focus !== "function") return;
      try {
        button.focus({ preventScroll: true });
      } catch (error) {
        try { button.focus(); } catch (innerError) { /* ignore */ }
      }
    }

    function shouldRestoreTitleFocus() {
      if (!titleFocusRestore || !doc) return false;
      const active = doc.activeElement;
      if (!active || active === doc.body) return true;
      return titleCurrentHasFocus();
    }

    function populateTitleRest(ctx, suppressFocusRestore) {
      if (!titleSlots || !titleViewport) return;
      if (!titleContext(ctx)) {
        titleFocusRestore = false;
        resetTitleViewportVisuals();
        return;
      }
      const restoreFocus = !suppressFocusRestore && shouldRestoreTitleFocus();
      if (!suppressFocusRestore) titleFocusRestore = false;
      const title = titleTextForCtx(ctx);
      const newCurrent = createTitleButton(title);
      setTitleSlot(titleSlots.current, newCurrent, false);
      let prevItem = null;
      let nextItem = null;
      if (Array.isArray(ctx.items) && ctx.items.length > 1 && ctx.selectedIndex >= 0) {
        const pair = neighborItems(ctx.items, ctx.selectedIndex);
        prevItem = pair.prev;
        nextItem = pair.next;
      }
      const prevText = prevItem ? (gameTitleFor(prevItem, gameFromItem(prevItem)) || "Untitled") : "";
      const nextText = nextItem ? (gameTitleFor(nextItem, gameFromItem(nextItem)) || "Untitled") : "";
      setTitleSlot(titleSlots.prev, createTitlePreview(prevText), !prevItem);
      setTitleSlot(titleSlots.next, createTitlePreview(nextText), !nextItem);
      resetTitleViewportVisuals();
      if (restoreFocus) focusTitleButton(newCurrent);
    }

    function cancelTitleAnimation(prevCtx, preserveFocusRestore) {
      if (titleMotion) {
        const motion = titleMotion;
        titleMotion = null;
        try {
          for (const handle of motion.handles) handle.cancel();
        } catch (error) { /* ignore */ }
      }
      resetTitleViewportVisuals();
      if (prevCtx && titleContext(prevCtx) && titleSlots) populateTitleRest(prevCtx, !!preserveFocusRestore);
    }

    function titleTransformFor(progress) {
      return `translate3d(0, ${(-progress * 100).toFixed(4)}%, 0)`;
    }

    function transitionTitle(prevCtx, ctx, snapshot, handoff, priorTitleHeight) {
      if (!titleSlots || !titleTrack || !titleViewport) return;
      if (!titleContext(ctx)) {
        titleFocusRestore = false;
        resetTitleViewportVisuals();
        return;
      }
      const transition = snapshot && snapshot.transition;
      const rawDirection = snapshot && snapshot.direction;
      const direction = rawDirection === 1 ? 1 : (rawDirection === -1 ? -1 : 0);
      const slideAllowed = transition === "move" || transition === "hop" || transition === "lateral";
      const previousTitle = titleContext(prevCtx);
      const sameKey = previousTitle && prevCtx.selectedKey === ctx.selectedKey;
      if (!previousTitle || sameKey || direction === 0 || !slideAllowed) {
        populateTitleRest(ctx);
        return;
      }

      const prevPair = neighborItems(prevCtx.items, prevCtx.selectedIndex);
      const adjacent = direction > 0
        ? !!(prevPair.next && prevPair.next.key === ctx.selectedKey)
        : !!(prevPair.prev && prevPair.prev.key === ctx.selectedKey);
      const handoffValid = !!(handoff
        && handoff.direction === direction
        && handoff.expectedKey === ctx.selectedKey
        && adjacent
        && Number.isFinite(handoff.progress));
      const targetProgress = direction;
      const startProgress = handoffValid ? clampNumber(handoff.progress, -1, 1) : 0;
      const oldHeight = Number.isFinite(priorTitleHeight) && priorTitleHeight > 0
        ? priorTitleHeight
        : measureHeight(titleViewport);

      const motion = {
        handles: [],
        cancel() {
          for (const handle of motion.handles) handle.cancel();
        },
      };
      titleMotion = motion;
      setAttributeSafe(titleViewport, "aria-busy", "true");
      resetTitleViewportVisuals();
      setAttributeSafe(titleViewport, "aria-busy", "true");

      let startP = startProgress;
      let endP = targetProgress;
      let targetHeight = 0;

      if (adjacent) {
        targetHeight = measureHeight(titleSlots[direction > 0 ? "next" : "prev"]);
      } else {
        const title = titleTextForCtx(ctx);
        const outgoing = createTitlePreview(titleTextForCtx(prevCtx));
        const newCurrent = createTitleButton(title);
        const pair = neighborItems(ctx.items, ctx.selectedIndex);
        const prevText = pair.prev ? (gameTitleFor(pair.prev, gameFromItem(pair.prev)) || "Untitled") : "";
        const nextText = pair.next ? (gameTitleFor(pair.next, gameFromItem(pair.next)) || "Untitled") : "";
        if (direction > 0) {
          setTitleSlot(titleSlots.prev, outgoing, false);
          setTitleSlot(titleSlots.current, newCurrent, false);
          setTitleSlot(titleSlots.next, createTitlePreview(nextText), !pair.next);
          startP = -1;
          endP = 0;
        } else {
          setTitleSlot(titleSlots.prev, createTitlePreview(prevText), !pair.prev);
          setTitleSlot(titleSlots.current, newCurrent, false);
          setTitleSlot(titleSlots.next, outgoing, false);
          startP = 1;
          endP = 0;
        }
        targetHeight = measureHeight(titleViewport);
      }

      const animateHeight = motionAllowed()
        && oldHeight > 0
        && targetHeight > 0
        && Math.abs(targetHeight - oldHeight) > 1;
      if (animateHeight) {
        try { titleViewport.style.height = `${oldHeight}px`; } catch (error) { /* ignore */ }
      }

      const fromTransform = titleTransformFor(startP);
      const toTransform = titleTransformFor(endP);
      setInlineTransform(titleTrack, fromTransform);

      const remaining = Math.abs(endP - startP);
      const duration = handoffValid
        ? clampNumber(120 + 140 * remaining, MOTION.commitMinMs, MOTION.commitMaxMs)
        : MOTION.titleMs;

      function finish() {
        if (titleMotion !== motion) return;
        titleMotion = null;
        populateTitleRest(ctx);
      }

      if (animateHeight) {
        const hHandle = runAnimation(
          titleViewport,
          [{ height: `${oldHeight}px` }, { height: `${targetHeight}px` }],
          { duration, easing: MOTION.easeOut },
          () => {},
        );
        motion.handles.push(hHandle);
      }
      const handle = runAnimation(
        titleTrack,
        [{ transform: fromTransform }, { transform: toTransform }],
        { duration, easing: MOTION.easeOut },
        finish,
      );
      motion.handles.push(handle);
    }

    // ---- Rail ------------------------------------------------------------

    function railAriaLabel(level) {
      if (level === "platform") return "Choose a platform";
      if (level === "letter") return "Choose a letter";
      if (level === "game") return "Choose a game";
      if (level === "search") return "Search results";
      return "Options";
    }

    function wireRailButton(button, key, direction) {
      if (typeof button.addEventListener !== "function") return;
      button.addEventListener("click", (event) => {
        if (destroyed) return;
        finishLetterIntro();
        stopEvent(event);
        if (typeof key === "string" && key !== "") {
          if (onSelect) onSelect(key, direction === 1 || direction === -1 ? direction : 0);
          focusStage();
        }
      });
    }

    function makeRailButton(className, key, label, selected, ariaLabel, position, total) {
      const button = makeButton(`${className}${selected ? " is-selected" : ""}`, label);
      setAttributeSafe(button, "type", "button");
      setAttributeSafe(button, "role", "option");
      setAttributeSafe(button, "data-key", key);
      if (typeof ariaLabel === "string" && ariaLabel !== "") {
        setAttributeSafe(button, "aria-label", ariaLabel);
        setAttributeSafe(button, "title", ariaLabel);
      }
      setAttributeSafe(button, "aria-selected", selected ? "true" : "false");
      if (Number.isFinite(position) && position > 0) {
        setAttributeSafe(button, "aria-posinset", String(position));
      }
      if (Number.isFinite(total) && total > 0) {
        setAttributeSafe(button, "aria-setsize", String(total));
      }
      wireRailButton(button, key);
      return button;
    }

    function railLabelFor(ctx, item) {
      if (!item || typeof item !== "object") return "";
      if (ctx.level === "platform") return platformDisplayLabel(item) || "Platform";
      if (ctx.level === "letter") return itemLabelString(item) || itemKeyString(item);
      return gameTitleFor(item, gameFromItem(item)) || itemLabelString(item) || itemKeyString(item);
    }

    function railHasFocus() {
      if (!railEl || !doc) return false;
      let node = doc.activeElement;
      while (node) {
        if (node === railEl) return true;
        node = node.parentNode || node.parentElement || null;
      }
      return false;
    }

    function focusRailButton(button) {
      if (!button || typeof button.focus !== "function") return;
      try {
        button.focus({ preventScroll: true });
      } catch (error) {
        try { button.focus(); } catch (innerError) { /* ignore */ }
      }
    }

    function buildRail(ctx) {
      if (!railEl) return;
      const keepFocus = railHasFocus();
      setAttributeSafe(railEl, "role", "listbox");
      setAttributeSafe(railEl, "aria-orientation", "vertical");
      setAttributeSafe(railEl, "aria-label", railAriaLabel(ctx.level));
      clearElement(railEl);

      const items = Array.isArray(ctx.items) ? ctx.items : [];
      const selectedIndex = Number.isFinite(ctx.selectedIndex) ? Math.trunc(ctx.selectedIndex) : -1;
      let cells = [];

      // Game/search levels use the vertical title reel as their single picker.
      if (ctx.level === "platform") {
        if (items.length > 1) cells = railWindowItems(items, selectedIndex, RAIL_WINDOW_RADIUS);
      } else if (ctx.level === "letter") {
        if (items.length > 0) cells = railWindowItems(items, selectedIndex, RAIL_WINDOW_RADIUS);
      }

      let renderedCount = 0;
      let selectedButton = null;
      for (const cell of cells) {
        const item = cell && cell.item;
        if (!item) {
          const spacer = createElement("span");
          spacer.className = "rail-spacer";
          setAttributeSafe(spacer, "aria-hidden", "true");
          setAttributeSafe(spacer, "role", "presentation");
          railEl.appendChild(spacer);
          continue;
        }
        const key = itemKeyString(item);
        if (key === "") continue;
        const label = railLabelFor(ctx, item);
        if (label === "") continue;
        let className = "rail-item";
        if (ctx.level === "platform") className += " platform-item";
        else className += " letter-item";
        const ariaLabel = `Choose ${label}`;
        const selected = cell.index === selectedIndex;
        const button = makeRailButton(className, key, label, selected, ariaLabel, cell.index + 1, items.length);
        railEl.appendChild(button);
        renderedCount += 1;
        if (selected) selectedButton = button;
      }

      setHidden(railEl, renderedCount === 0);
      if (keepFocus && renderedCount > 0 && selectedButton) focusRailButton(selectedButton);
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
        clearElement(glyphEl);
        const live = makeSpan("stage-glyph-live", text);
        glyphEl.appendChild(live);
        removeClass(glyphEl, "is-intro-active");
        setHidden(glyphEl, false);
        setAttributeSafe(glyphEl, "aria-hidden", "true");
      } else {
        clearElement(glyphEl);
        removeClass(glyphEl, "is-intro-active");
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

    function clearScenePreviewListeners() {
      if (scenePreviewState && scenePreviewState.cleanup) {
        const cleanup = scenePreviewState.cleanup;
        scenePreviewState.cleanup = null;
        try { cleanup(); } catch (error) { /* ignore */ }
      }
    }

    function scenePanScale(t, amount) {
      const clamped = clampNumber(t, 0, 1);
      return 1 + amount * Math.sin(Math.PI * clamped);
    }

    function sceneStyleFor(layer, direction, t) {
      const d = direction >= 0 ? 1 : -1;
      const clamped = clampNumber(t, 0, 1);
      const scale = scenePanScale(clamped, 0.04).toFixed(4);
      if (layer === activeSceneLayer) {
        return {
          opacity: String(1 - clamped),
          transform: `translate3d(0, ${(-d * clamped * MOTION.scenePanPercent).toFixed(3)}%, 0) scale(${scale})`,
        };
      }
      return {
        opacity: String(clamped),
        transform: `translate3d(0, ${(d * (1 - clamped) * MOTION.scenePanPercent).toFixed(3)}%, 0) scale(${scale})`,
      };
    }

    function sceneFallbackStyle(progress) {
      const p = clampNumber(progress, -1, 1);
      const t = Math.abs(p);
      const d = p >= 0 ? 1 : -1;
      // Fallback has no opacity handoff; keep monotonic overscan ahead of the pan so
      // no background edge shows even near full progress or at release start.
      const scale = (1 + 0.045 * t).toFixed(4);
      return {
        opacity: "1",
        transform: `translate3d(0, ${(-d * t * 0.8 * MOTION.scenePanPercent).toFixed(3)}%, 0) scale(${scale})`,
      };
    }

    function sceneFramesFor(layer, direction, fromT, toT) {
      const a = sceneStyleFor(layer, direction, fromT);
      const b = sceneStyleFor(layer, direction, (fromT + toT) / 2);
      const c = sceneStyleFor(layer, direction, toT);
      return [
        { opacity: a.opacity, transform: a.transform },
        { opacity: b.opacity, transform: b.transform, offset: 0.5 },
        { opacity: c.opacity, transform: c.transform },
      ];
    }

    function sceneFallbackFrames(progress) {
      const p = clampNumber(progress, -1, 1);
      const start = sceneFallbackStyle(p);
      const mid = sceneFallbackStyle(p / 2);
      return [
        { opacity: "1", transform: start.transform },
        { opacity: "1", transform: mid.transform, offset: 0.5 },
        { opacity: "1", transform: "translate3d(0, 0, 0) scale(1)" },
      ];
    }

    function clearSingleSceneLayerMotion(layer) {
      if (!layer) return;
      try { layer.style.opacity = ""; } catch (error) { /* ignore */ }
      clearInlineTransform(layer);
      removeClass(layer, "is-motion");
    }

    function clearSceneLayerMotion() {
      // Clear inline styles while transition is still disabled, commit that style, then remove the guard.
      for (const layer of [sceneImgA, sceneImgB]) {
        if (!layer) continue;
        try { layer.style.opacity = ""; } catch (error) { /* ignore */ }
        clearInlineTransform(layer);
      }
      for (const layer of [sceneImgA, sceneImgB]) {
        if (layer) forceStyleFlush(layer);
      }
      for (const layer of [sceneImgA, sceneImgB]) {
        if (!layer) continue;
        removeClass(layer, "is-motion");
      }
    }

    function swapSceneActive(previous, incoming) {
      if (previous && previous !== incoming) {
        removeClass(previous, "is-active");
        setHidden(previous, true);
      }
      if (incoming) {
        setHidden(incoming, false);
        addClass(incoming, "is-active");
        setAttributeSafe(incoming, "aria-hidden", "true");
        activeSceneLayer = incoming;
      }
    }

    function swapSceneActiveInstant(previous, incoming) {
      for (const layer of [sceneImgA, sceneImgB]) {
        if (layer) addClass(layer, "is-motion");
      }
      swapSceneActive(previous, incoming);
      clearSceneLayerMotion();
    }

    function cancelSceneMotion(finalize) {
      if (sceneMotion) {
        const motion = sceneMotion;
        sceneMotion = null;
        for (const handle of motion.handles) handle.cancel();
        if (finalize && motion.incoming) swapSceneActive(motion.previous, motion.incoming);
      }
      clearSceneLayerMotion();
    }

    function cancelSceneReleaseMotion(clearStyles) {
      if (sceneReleaseMotion) {
        const motion = sceneReleaseMotion;
        sceneReleaseMotion = null;
        if (motion.handle) {
          try { motion.handle.cancel(); } catch (error) { /* ignore */ }
        }
      }
      if (clearStyles && !sceneMotion) clearSceneLayerMotion();
    }

    function startSceneReleaseFromHandoff(handoff) {
      if (!handoff || !Number.isFinite(handoff.progress) || !activeSceneLayer) return;
      const p = clampNumber(handoff.progress, -1, 1);
      if (Math.abs(p) < 0.001) return;
      cancelSceneReleaseMotion(false);
      const layer = activeSceneLayer;
      if (!motionAllowed()) {
        if (!sceneMotion) clearSceneLayerMotion();
        return;
      }
      const from = sceneFallbackStyle(p);
      const duration = clampNumber(120 + 180 * (1 - Math.abs(p)), MOTION.commitMinMs, MOTION.commitMaxMs);
      addClass(layer, "is-motion");
      try { layer.style.opacity = "1"; } catch (error) { /* ignore */ }
      setInlineTransform(layer, from.transform);
      const motion = { layer, handle: null };
      sceneReleaseMotion = motion;
      motion.handle = runAnimation(
        layer,
        sceneFallbackFrames(p),
        { duration, easing: MOTION.easeOut },
        () => {
          if (sceneReleaseMotion !== motion) return;
          sceneReleaseMotion = null;
          if (sceneMotion) return;
          try { layer.style.opacity = ""; } catch (error) { /* ignore */ }
          clearInlineTransform(layer);
          removeClass(layer, "is-motion");
          if (layer === activeSceneLayer) {
            setHidden(layer, false);
            addClass(layer, "is-active");
          }
        },
      );
    }

    function animateSceneSwap(previous, incoming, direction, startT, duration, onDone) {
      if (!incoming) return null;
      const d = direction >= 0 ? 1 : -1;
      if (!motionAllowed() || duration <= 0 || !previous || previous === incoming || direction === 0) {
        cancelSceneReleaseMotion(false);
        cancelSceneMotion(false);
        swapSceneActiveInstant(previous, incoming);
        if (typeof onDone === "function") onDone();
        return null;
      }
      const releasingPrevious = !!(sceneReleaseMotion && sceneReleaseMotion.layer === previous);
      const baseFromOut = sceneStyleFor(previous, d, startT);
      const releaseTransform = releasingPrevious ? currentTransformValue(previous, baseFromOut.transform) : "";
      cancelSceneReleaseMotion(true);
      cancelSceneMotion(true);
      if (sceneMotion) return null;
      setHidden(incoming, false);
      removeClass(incoming, "is-active");
      addClass(previous, "is-motion");
      addClass(incoming, "is-motion");
      const fromIn = sceneStyleFor(incoming, d, startT);
      const fromOut = releasingPrevious
        ? { opacity: "1", transform: releaseTransform }
        : baseFromOut;
      const toOut = sceneStyleFor(previous, d, 1);
      try {
        previous.style.opacity = fromOut.opacity;
        setInlineTransform(previous, fromOut.transform);
        incoming.style.opacity = fromIn.opacity;
        setInlineTransform(incoming, fromIn.transform);
      } catch (error) { /* ignore */ }
      const motion = { handles: [], previous, incoming, onDone };
      sceneMotion = motion;
      function complete() {
        if (sceneMotion !== motion) return;
        sceneMotion = null;
        swapSceneActive(previous, incoming);
        clearSceneLayerMotion();
        if (typeof onDone === "function") onDone();
      }
      let remaining = 2;
      function oneDone() {
        remaining -= 1;
        if (remaining <= 0) complete();
      }
      const framesIn = sceneFramesFor(incoming, d, startT, 1);
      const framesOut = releasingPrevious
        ? [
            { opacity: fromOut.opacity, transform: fromOut.transform },
            { opacity: "0.5", transform: toOut.transform, offset: 0.5 },
            { opacity: toOut.opacity, transform: toOut.transform },
          ]
        : sceneFramesFor(previous, d, startT, 1);
      const hIn = runAnimation(incoming, framesIn, { duration, easing: MOTION.easeOut }, oneDone);
      if (sceneMotion !== motion) return hIn;
      const hOut = runAnimation(previous, framesOut, { duration, easing: MOTION.easeOut }, oneDone);
      motion.handles.push(hIn, hOut);
      return motion;
    }

    function clearSceneResponsiveSources(layer) {
      if (!layer) return;
      let removed = false;
      try {
        if (typeof layer.removeAttribute === "function") {
          layer.removeAttribute("srcset");
          layer.removeAttribute("sizes");
          removed = true;
        }
      } catch (error) {
        removed = false;
      }
      if (removed) return;
      try {
        if ("srcset" in layer) layer.srcset = "";
      } catch (error) { /* ignore */ }
      try {
        if ("sizes" in layer) layer.sizes = "";
      } catch (error) { /* ignore */ }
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

    function loadSceneAttempt(layer, candidates, index, token, direction) {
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

      if (layer !== activeSceneLayer) {
        removeClass(layer, "is-active");
        clearSingleSceneLayerMotion(layer);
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
        if (previous && previous !== layer) {
          const dir = direction === 1 ? 1 : (direction === -1 ? -1 : 0);
          if (dir !== 0 && motionAllowed()) {
            animateSceneSwap(previous, layer, dir, 0, MOTION.sceneMs);
            return;
          }
          swapSceneActiveInstant(previous, layer);
          return;
        }
        swapSceneActiveInstant(null, layer);
      }

      function handleError() {
        if (settled) return;
        settled = true;
        cleanup();
        if (destroyed || token !== sceneToken) return;
        removeClass(layer, "is-active");
        if (index + 1 < candidates.length) {
          loadSceneAttempt(layer, candidates, index + 1, token, direction);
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

      clearSceneResponsiveSources(layer);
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

    function resetScenePreview() {
      cancelSceneReleaseMotion(false);
      if (sceneMotion) cancelSceneMotion(true);
      clearScenePreviewListeners();
      scenePreviewState = null;
      scenePreviewToken += 1;
      clearSceneLayerMotion();
      if (activeSceneLayer) {
        addClass(activeSceneLayer, "is-active");
        setHidden(activeSceneLayer, false);
      }
      const other = chooseSceneLayer();
      if (other && other !== activeSceneLayer) {
        removeClass(other, "is-active");
        setHidden(other, true);
      }
    }

    function prepareScenePreview(url) {
      const desired = cleanText(url);
      if (!desired) return null;
      // Never disturb an in-flight primary load; the title can still scrub without image previews.
      if (sceneCleanup) return null;
      const activeUrl = activeSceneLayer
        ? (cleanText(getAttributeSafe(activeSceneLayer, "src")) || cleanText(activeSceneLayer.src))
        : "";
      if (desired === activeUrl) return { url: desired, layer: activeSceneLayer, ready: true, same: true };
      if (scenePreviewState && scenePreviewState.url === desired && scenePreviewState.layer) return scenePreviewState;
      if (sceneMotion) cancelSceneMotion(true);
      clearScenePreviewListeners();
      scenePreviewToken += 1;
      const layer = chooseSceneLayer();
      if (!layer || layer === activeSceneLayer) return null;
      const token = scenePreviewToken;
      const state = { url: desired, layer, ready: false, token, cleanup: null, same: false };
      scenePreviewState = state;
      removeClass(layer, "is-active");
      clearSingleSceneLayerMotion(layer);
      setHidden(layer, false);
      setAttributeSafe(layer, "alt", "");
      setAttributeSafe(layer, "aria-hidden", "true");
      setAttributeSafe(layer, "referrerpolicy", "no-referrer");
      setAttributeSafe(layer, "decoding", "async");
      let settled = false;
      function cleanup() {
        try {
          if (typeof layer.removeEventListener === "function") {
            layer.removeEventListener("load", handlePreviewLoad);
            layer.removeEventListener("error", handlePreviewError);
          }
        } catch (error) { /* ignore */ }
        try {
          if (layer.onload === handlePreviewLoad) layer.onload = null;
          if (layer.onerror === handlePreviewError) layer.onerror = null;
        } catch (error) { /* ignore */ }
        if (state.cleanup === cleanup) state.cleanup = null;
      }
      function handlePreviewLoad() {
        if (settled) return;
        settled = true;
        cleanup();
        if (destroyed || token !== scenePreviewToken || scenePreviewState !== state) return;
        state.ready = true;
        if (!isScrubPreviewActive()) {
          clearSingleSceneLayerMotion(layer);
          setHidden(layer, true);
          return;
        }
        refreshScrubVisualsFromPreview();
      }
      function handlePreviewError() {
        if (settled) return;
        settled = true;
        cleanup();
        if (destroyed || token !== scenePreviewToken || scenePreviewState !== state) return;
        state.ready = false;
        state.failed = true;
      }
      state.cleanup = cleanup;
      try {
        if (typeof layer.addEventListener === "function") {
          layer.addEventListener("load", handlePreviewLoad);
          layer.addEventListener("error", handlePreviewError);
        }
      } catch (error) { /* ignore */ }
      try { layer.onload = handlePreviewLoad; layer.onerror = handlePreviewError; } catch (error) { /* ignore */ }
      clearSceneResponsiveSources(layer);
      try { layer.src = desired; } catch (error) { handlePreviewError(); return state; }
      if (layer.complete && typeof layer.naturalWidth === "number" && layer.naturalWidth > 0) {
        handlePreviewLoad();
      }
      return state;
    }

    function applyScenePreviewProgress(progress) {
      const p = clampNumber(progress, -1, 1);
      const t = Math.abs(p);
      const d = p >= 0 ? 1 : -1;
      if (activeSceneLayer) addClass(activeSceneLayer, "is-motion");
      const state = scenePreviewState;
      const canShowIncoming = !!(state && state.ready && state.layer && state.layer !== activeSceneLayer && !state.same);
      if (!canShowIncoming) {
        if (activeSceneLayer) {
          const fallback = sceneFallbackStyle(p);
          try { activeSceneLayer.style.opacity = fallback.opacity; } catch (error) { /* ignore */ }
          setInlineTransform(activeSceneLayer, fallback.transform);
        }
        return;
      }
      const incoming = state.layer;
      addClass(incoming, "is-motion");
      setHidden(incoming, false);
      const outStyle = sceneStyleFor(activeSceneLayer, d, t);
      const inStyle = sceneStyleFor(incoming, d, t);
      try {
        activeSceneLayer.style.opacity = outStyle.opacity;
        incoming.style.opacity = inStyle.opacity;
      } catch (error) { /* ignore */ }
      setInlineTransform(activeSceneLayer, outStyle.transform);
      setInlineTransform(incoming, inStyle.transform);
    }

    function commitScenePreview(handoff, desiredUrl) {
      const state = scenePreviewState;
      if (!state || !state.ready || !state.layer || state.layer === activeSceneLayer || state.url !== desiredUrl) return false;
      if (!handoff || !Number.isFinite(handoff.progress)) return false;
      const incoming = state.layer;
      const previous = activeSceneLayer;
      if (!previous) return false;
      cancelSceneReleaseMotion(false);
      clearScenePreviewListeners();
      sceneDesiredUrl = desiredUrl;
      sceneToken += 1;
      const token = sceneToken;
      if (!motionAllowed()) {
        swapSceneActiveInstant(previous, incoming);
        scenePreviewState = null;
        scenePreviewToken += 1;
        return true;
      }
      const startT = Math.abs(clampNumber(handoff.progress, -1, 1));
      const d = handoff.direction >= 0 ? 1 : -1;
      const duration = clampNumber(120 + 180 * (1 - startT), MOTION.commitMinMs, MOTION.sceneMs);
      addClass(previous, "is-motion");
      addClass(incoming, "is-motion");
      const fromIn = sceneStyleFor(incoming, d, startT);
      const toIn = sceneStyleFor(incoming, d, 1);
      const fromOut = sceneStyleFor(previous, d, startT);
      const toOut = sceneStyleFor(previous, d, 1);
      try {
        previous.style.opacity = fromOut.opacity;
        setInlineTransform(previous, fromOut.transform);
        incoming.style.opacity = fromIn.opacity;
        setInlineTransform(incoming, fromIn.transform);
      } catch (error) { /* ignore */ }
      const motion = { handles: [], previous, incoming };
      sceneMotion = motion;
      let remaining = 2;
      function oneDone() {
        remaining -= 1;
        if (remaining > 0 || sceneMotion !== motion) return;
        sceneMotion = null;
        if (token !== sceneToken || destroyed) return;
        swapSceneActive(previous, incoming);
        clearSceneLayerMotion();
        scenePreviewState = null;
        scenePreviewToken += 1;
      }
      const framesIn = sceneFramesFor(incoming, d, startT, 1);
      const framesOut = sceneFramesFor(previous, d, startT, 1);
      const hIn = runAnimation(incoming, framesIn, { duration, easing: MOTION.easeOut }, oneDone);
      if (sceneMotion !== motion) return true;
      const hOut = runAnimation(previous, framesOut, { duration, easing: MOTION.easeOut }, oneDone);
      motion.handles.push(hIn, hOut);
      return true;
    }

    function animateSceneSnapback(startProgress, duration, onDone) {
      const state = scenePreviewState;
      const canShowIncoming = !!(state && state.ready && state.layer && state.layer !== activeSceneLayer && !state.same);
      if (!motionAllowed() || duration <= 0) {
        resetScenePreview();
        if (typeof onDone === "function") onDone();
        return [];
      }
      if (!canShowIncoming) {
        if (!activeSceneLayer) {
          resetScenePreview();
          if (typeof onDone === "function") onDone();
          return [];
        }
        const previous = activeSceneLayer;
        const fromOut = sceneFallbackStyle(startProgress);
        addClass(previous, "is-motion");
        try { previous.style.opacity = "1"; } catch (error) { /* ignore */ }
        setInlineTransform(previous, fromOut.transform);
        const handle = runAnimation(
          previous,
          sceneFallbackFrames(startProgress),
          { duration, easing: MOTION.easeOut },
          () => {
            if (scenePreviewState) {
              resetScenePreview();
            } else {
              clearSingleSceneLayerMotion(previous);
              if (previous === activeSceneLayer) {
                addClass(previous, "is-active");
                setHidden(previous, false);
              }
            }
            if (typeof onDone === "function") onDone();
          },
        );
        return [handle];
      }
      const incoming = state.layer;
      const previous = activeSceneLayer;
      const d = startProgress >= 0 ? 1 : -1;
      const startT = Math.abs(clampNumber(startProgress, -1, 1));
      addClass(previous, "is-motion");
      addClass(incoming, "is-motion");
      let remaining = 2;
      function oneDone() {
        remaining -= 1;
        if (remaining <= 0) {
          resetScenePreview();
          if (typeof onDone === "function") onDone();
        }
      }
      const hIn = runAnimation(incoming, sceneFramesFor(incoming, d, startT, 0), { duration, easing: MOTION.easeOut }, oneDone);
      const hOut = runAnimation(previous, sceneFramesFor(previous, d, startT, 0), { duration, easing: MOTION.easeOut }, oneDone);
      return [hIn, hOut];
    }

    function updateScene(ctx, direction, handoff) {
      const game = ctx.isGameContext ? ctx.selectedGame : null;
      const primary = game ? gameBackgroundUrl(game) : null;
      const desired = primary || heroImage;
      if (!desired) return;
      const dir = direction === 1 ? 1 : (direction === -1 ? -1 : 0);
      if (handoff && commitScenePreview(handoff, desired)) return;
      if (sceneMotion) {
        const finalUrl = desired === sceneDesiredUrl;
        cancelSceneMotion(true);
        if (finalUrl) {
          if (handoff) startSceneReleaseFromHandoff(handoff);
          return;
        }
      }
      if (desired === sceneDesiredUrl) {
        if (scenePreviewState) resetScenePreview();
        if (handoff) startSceneReleaseFromHandoff(handoff);
        else if (sceneReleaseMotion) cancelSceneReleaseMotion(true);
        return;
      }
      if (scenePreviewState) {
        const previewLayer = scenePreviewState.layer;
        clearScenePreviewListeners();
        scenePreviewState = null;
        scenePreviewToken += 1;
        if (previewLayer && previewLayer !== activeSceneLayer) {
          clearSingleSceneLayerMotion(previewLayer);
          if (previewLayer !== activeSceneLayer) {
            removeClass(previewLayer, "is-active");
            setHidden(previewLayer, true);
          }
        }
      }
      if (handoff) startSceneReleaseFromHandoff(handoff);
      else if (sceneReleaseMotion) cancelSceneReleaseMotion(true);
      sceneDesiredUrl = desired;
      sceneToken += 1;
      const token = sceneToken;
      const layer = chooseSceneLayer();
      if (!layer) return;
      const candidates = buildSceneCandidates(game);
      loadSceneAttempt(layer, candidates, 0, token, dir);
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
        if (url && !preloadedSceneUrls.has(url) && !seenNow.has(url)) {
          seenNow.add(url);
          preloadedSceneUrls.add(url);
          try {
            const preload = new ImageCtor();
            preload.src = url;
          } catch (error) {
            preloadedSceneUrls.delete(url);
          }
        }
        const shot = gameShotUrl(game);
        if (shot && !preloadedShotUrls.has(shot) && !seenNow.has(`shot:${shot}`)) {
          seenNow.add(`shot:${shot}`);
          preloadedShotUrls.add(shot);
          try {
            const preload = new ImageCtor();
            preload.src = shot;
          } catch (error) {
            preloadedShotUrls.delete(shot);
          }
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

    function clearMonitorPreviewListeners() {
      if (monitorPreviewState && monitorPreviewState.cleanup) {
        const cleanup = monitorPreviewState.cleanup;
        monitorPreviewState.cleanup = null;
        try { cleanup(); } catch (error) { /* ignore */ }
      }
    }

    function getMonitorBackLayer() {
      if (!gameShotEl || !gameShotNextEl) return null;
      if (monitorFrontEl === gameShotEl) return gameShotNextEl;
      if (monitorFrontEl === gameShotNextEl) return gameShotEl;
      return null;
    }

    function clearMonitorLayerStyles() {
      for (const layer of [gameShotEl, gameShotNextEl]) {
        if (!layer) continue;
        clearInlineTransform(layer);
        removeClass(layer, "is-motion");
        removeClass(layer, "is-pending");
      }
    }

    function clearMonitorLayerOnly(layer) {
      if (!layer) return;
      clearInlineTransform(layer);
      removeClass(layer, "is-motion");
      removeClass(layer, "is-pending");
    }

    function hideMonitorLayer(layer) {
      if (!layer) return;
      clearMonitorLayerOnly(layer);
      setHidden(layer, true);
      setAttributeSafe(layer, "aria-hidden", "true");
      try { layer.alt = ""; } catch (error) { /* ignore */ }
    }

    function prepareMonitorLayerForLoad(layer) {
      if (!layer) return;
      clearMonitorLayerOnly(layer);
      setHidden(layer, false);
      addClass(layer, "is-pending");
      setAttributeSafe(layer, "aria-hidden", "true");
      setAttributeSafe(layer, "alt", "");
      try { layer.alt = ""; } catch (error) { /* ignore */ }
    }

    function swapMonitorFront(incoming, url, altText) {
      if (!incoming) return;
      const previous = monitorFrontEl;
      if (previous && previous !== incoming) hideMonitorLayer(previous);
      clearMonitorLayerOnly(incoming);
      setHidden(incoming, false);
      try {
        incoming.alt = altText || "";
      } catch (error) { /* ignore */ }
      setAttributeSafe(incoming, "alt", altText || "");
      removeAttributeSafe(incoming, "aria-hidden");
      monitorFrontEl = incoming;
      monitorFrontUrl = url || null;
      monitorFrontShown = true;
      if (monitorEl) removeClass(monitorEl, "is-missing");
    }

    function cancelMonitorMotion(finalize) {
      if (monitorMotion) {
        const motion = monitorMotion;
        monitorMotion = null;
        for (const handle of motion.handles) handle.cancel();
        if (finalize && motion.incoming) {
          swapMonitorFront(motion.incoming, motion.url, motion.altText);
        }
      }
      clearMonitorLayerStyles();
    }

    function clearMonitorReleaseVisual(layer) {
      if (!layer) return;
      clearInlineTransform(layer);
      removeClass(layer, "is-motion");
    }

    function cancelMonitorReleaseMotion(clearStyles) {
      if (monitorReleaseMotion) {
        const motion = monitorReleaseMotion;
        monitorReleaseMotion = null;
        if (motion.handle) {
          try { motion.handle.cancel(); } catch (error) { /* ignore */ }
        }
        if (clearStyles) clearMonitorReleaseVisual(motion.layer);
      }
    }

    function monitorFallbackTransform(progress) {
      const p = clampNumber(progress, -1, 1);
      const t = Math.abs(p);
      const d = p >= 0 ? 1 : -1;
      return `translate3d(0, ${(-d * t * 6).toFixed(3)}%, 0)`;
    }

    function startMonitorFallbackRelease(handoff) {
      if (!handoff || !Number.isFinite(handoff.progress) || !monitorFrontEl || !monitorFrontShown) return;
      const p = clampNumber(handoff.progress, -1, 1);
      if (Math.abs(p) < 0.001) return;
      cancelMonitorReleaseMotion(true);
      const layer = monitorFrontEl;
      if (!motionAllowed()) {
        if (!monitorMotion) clearMonitorReleaseVisual(layer);
        return;
      }
      const from = monitorFallbackTransform(p);
      const duration = clampNumber(120 + 180 * (1 - Math.abs(p)), MOTION.commitMinMs, MOTION.commitMaxMs);
      addClass(layer, "is-motion");
      setInlineTransform(layer, from);
      const motion = { layer, handle: null };
      monitorReleaseMotion = motion;
      motion.handle = runAnimation(
        layer,
        [{ transform: from }, { transform: "translate3d(0, 0, 0)" }],
        { duration, easing: MOTION.easeRoll },
        () => {
          if (monitorReleaseMotion !== motion) return;
          monitorReleaseMotion = null;
          if (monitorMotion) return;
          clearMonitorReleaseVisual(layer);
          if (layer === monitorFrontEl && monitorFrontShown) setHidden(layer, false);
        },
      );
    }

    function hideMonitor() {
      monitorToken += 1;
      monitorPreviewToken += 1;
      clearMonitorListeners();
      clearMonitorPreviewListeners();
      cancelMonitorReleaseMotion(false);
      if (monitorMotion) {
        const motion = monitorMotion;
        monitorMotion = null;
        for (const handle of motion.handles) handle.cancel();
      }
      monitorPreviewState = null;
      monitorAssignedUrl = null;
      monitorFrontUrl = null;
      monitorFrontShown = false;
      if (monitorEl) {
        setHidden(monitorEl, true);
        removeClass(monitorEl, "is-missing");
      }
      hideMonitorLayer(gameShotEl);
      hideMonitorLayer(gameShotNextEl);
      clearMonitorLayerStyles();
    }

    function loadShotInto(layer, url, token, checkToken, onLoad, onError) {
      let settled = false;
      function cleanup() {
        cleanup.settled = true;
        try {
          if (typeof layer.removeEventListener === "function") {
            layer.removeEventListener("load", handleLoad);
            layer.removeEventListener("error", handleError);
          }
        } catch (error) { /* ignore */ }
        try {
          if (layer.onload === handleLoad) layer.onload = null;
          if (layer.onerror === handleError) layer.onerror = null;
        } catch (error) { /* ignore */ }
      }
      function handleLoad() {
        if (settled) return;
        settled = true;
        cleanup();
        if (!checkToken()) return;
        onLoad();
      }
      function handleError() {
        if (settled) return;
        settled = true;
        cleanup();
        if (!checkToken()) return;
        onError();
      }
      setAttributeSafe(layer, "referrerpolicy", "no-referrer");
      setAttributeSafe(layer, "decoding", "async");
      try {
        layer.referrerPolicy = "no-referrer";
        layer.decoding = "async";
      } catch (error) { /* ignore */ }
      try { layer.loading = "eager"; } catch (error) { /* ignore */ }
      try {
        if (typeof layer.addEventListener === "function") {
          layer.addEventListener("load", handleLoad);
          layer.addEventListener("error", handleError);
        }
      } catch (error) { /* ignore */ }
      try { layer.onload = handleLoad; layer.onerror = handleError; } catch (error) { /* ignore */ }
      try {
        if (getAttributeSafe(layer, "src") === url && typeof layer.removeAttribute === "function") {
          layer.removeAttribute("src");
        }
      } catch (error) { /* ignore */ }
      try {
        layer.src = url;
      } catch (error) {
        handleError();
        return cleanup;
      }
      cleanup.settled = false;
      if (layer.complete && typeof layer.naturalWidth === "number" && layer.naturalWidth > 0) {
        handleLoad();
      }
      return cleanup;
    }

    function registerMonitorCleanup(cleanup) {
      monitorCleanup = cleanup && !cleanup.settled ? cleanup : null;
    }

    function monitorTransformFor(layer, direction, t) {
      const d = direction >= 0 ? 1 : -1;
      const clamped = clampNumber(t, 0, 1);
      if (layer === monitorFrontEl) {
        return `translate3d(0, ${(-d * clamped * 100).toFixed(3)}%, 0)`;
      }
      return `translate3d(0, ${(d * (1 - clamped) * 100).toFixed(3)}%, 0)`;
    }

    function animateMonitorSwap(previous, incoming, direction, startT, duration, delay, url, altText, onDone) {
      if (!incoming) return null;
      const noMotion = !motionAllowed()
        || duration <= 0
        || !previous
        || previous === incoming
        || direction === 0;
      if (noMotion) {
        cancelMonitorReleaseMotion(true);
        cancelMonitorMotion(false);
        swapMonitorFront(incoming, url, altText);
        clearMonitorLayerStyles();
        if (typeof onDone === "function") onDone();
        return null;
      }
      const releasingPrevious = !!(monitorReleaseMotion && monitorReleaseMotion.layer === previous);
      const baseFromOut = monitorTransformFor(previous, direction >= 0 ? 1 : -1, startT);
      const releaseTransform = releasingPrevious ? currentTransformValue(previous, baseFromOut) : "";
      cancelMonitorReleaseMotion(true);
      cancelMonitorMotion(false);
      if (monitorEl) removeClass(monitorEl, "is-missing");
      setHidden(incoming, false);
      setAttributeSafe(incoming, "aria-hidden", "true");
      addClass(previous, "is-motion");
      addClass(incoming, "is-motion");
      const d = direction >= 0 ? 1 : -1;
      const fromIn = monitorTransformFor(incoming, d, startT);
      const toIn = monitorTransformFor(incoming, d, 1);
      const fromOut = releasingPrevious ? releaseTransform : monitorTransformFor(previous, d, startT);
      const toOut = monitorTransformFor(previous, d, 1);
      setInlineTransform(previous, fromOut);
      setInlineTransform(incoming, fromIn);
      const motion = { handles: [], previous, incoming, url, altText };
      monitorMotion = motion;
      let remaining = 2;
      function oneDone() {
        remaining -= 1;
        if (remaining > 0 || monitorMotion !== motion) return;
        monitorMotion = null;
        swapMonitorFront(incoming, url, altText);
        clearMonitorLayerStyles();
        if (typeof onDone === "function") onDone();
      }
      const hIn = runAnimation(incoming, [{ transform: fromIn }, { transform: toIn }], { duration, delay, easing: MOTION.easeRoll }, oneDone);
      if (monitorMotion !== motion) return hIn;
      const hOut = runAnimation(previous, [{ transform: fromOut }, { transform: toOut }], { duration, delay, easing: MOTION.easeRoll }, oneDone);
      motion.handles.push(hIn, hOut);
      return motion;
    }

    function startMonitorLoad(url, altText, direction) {
      if (monitorMotion) cancelMonitorMotion(true);
      monitorToken += 1;
      const token = monitorToken;
      clearMonitorListeners();
      monitorAssignedUrl = url;
      if (!monitorFrontShown || !monitorFrontEl) {
        const front = monitorFrontEl || gameShotEl;
        if (!front) return;
        cancelMonitorReleaseMotion(true);
        prepareMonitorLayerForLoad(front);
        const cleanup = loadShotInto(front, url, token, () => (
          !destroyed && token === monitorToken && monitorAssignedUrl === url
        ), () => {
          monitorCleanup = null;
          swapMonitorFront(front, url, altText);
        }, () => {
          monitorCleanup = null;
          hideMonitorLayer(front);
          if (monitorEl) addClass(monitorEl, "is-missing");
          monitorFrontShown = false;
        });
        registerMonitorCleanup(cleanup);
        return;
      }
      const incoming = getMonitorBackLayer();
      if (!incoming) {
        const front = monitorFrontEl;
        const ImageCtor = getImageCtor();
        if (ImageCtor) {
          let preloader = null;
          try { preloader = new ImageCtor(); } catch (error) { preloader = null; }
          if (preloader) {
            const cleanup = loadShotInto(preloader, url, token, () => (
              !destroyed && token === monitorToken && monitorAssignedUrl === url
            ), () => {
              monitorCleanup = null;
              cancelMonitorReleaseMotion(true);
              try { front.src = url; } catch (error) { /* ignore */ }
              swapMonitorFront(front, url, altText);
            }, () => {
              monitorCleanup = null;
              cancelMonitorReleaseMotion(true);
              hideMonitorLayer(front);
              if (monitorEl) addClass(monitorEl, "is-missing");
              monitorFrontShown = false;
              monitorFrontUrl = null;
            });
            registerMonitorCleanup(cleanup);
            return;
          }
        }
        const cleanup = loadShotInto(front, url, token, () => (
          !destroyed && token === monitorToken && monitorAssignedUrl === url
        ), () => {
          monitorCleanup = null;
          cancelMonitorReleaseMotion(true);
          swapMonitorFront(front, url, altText);
        }, () => {
          monitorCleanup = null;
          cancelMonitorReleaseMotion(true);
          hideMonitorLayer(front);
          if (monitorEl) addClass(monitorEl, "is-missing");
          monitorFrontShown = false;
          monitorFrontUrl = null;
        });
        registerMonitorCleanup(cleanup);
        return;
      }
      const previous = monitorFrontEl;
      prepareMonitorLayerForLoad(incoming);
      const cleanup = loadShotInto(incoming, url, token, () => (
        !destroyed && token === monitorToken && monitorAssignedUrl === url
      ), () => {
        monitorCleanup = null;
        removeClass(incoming, "is-pending");
        setHidden(incoming, false);
        const dir = direction === 1 ? 1 : (direction === -1 ? -1 : 0);
        animateMonitorSwap(previous, incoming, dir, 0, MOTION.monitorMs, dir !== 0 ? MOTION.monitorDelayMs : 0, url, altText);
      }, () => {
        monitorCleanup = null;
        hideMonitorLayer(incoming);
        if (monitorMotion) cancelMonitorMotion(false);
        cancelMonitorReleaseMotion(true);
        if (monitorEl) addClass(monitorEl, "is-missing");
        hideMonitorLayer(previous);
        monitorFrontShown = false;
        monitorFrontUrl = null;
      });
      registerMonitorCleanup(cleanup);
    }

    function resetMonitorPreview() {
      clearMonitorPreviewListeners();
      monitorPreviewToken += 1;
      monitorPreviewState = null;
      cancelMonitorReleaseMotion(false);
      if (monitorMotion) cancelMonitorMotion(false);
      clearMonitorLayerStyles();
      const back = getMonitorBackLayer();
      if (back && back !== monitorFrontEl) hideMonitorLayer(back);
      if (monitorFrontEl && monitorFrontShown) {
        clearMonitorLayerOnly(monitorFrontEl);
        setHidden(monitorFrontEl, false);
      }
    }

    function prepareMonitorPreview(url, altText) {
      const desired = cleanText(url);
      if (!desired || !monitorFrontShown || !monitorFrontEl) return null;
      if (monitorCleanup || monitorMotion) return null;
      if (desired === monitorFrontUrl) return { url: desired, layer: monitorFrontEl, ready: true, same: true };
      if (monitorPreviewState && monitorPreviewState.url === desired && monitorPreviewState.layer) return monitorPreviewState;
      clearMonitorPreviewListeners();
      const layer = getMonitorBackLayer();
      if (!layer || layer === monitorFrontEl) return null;
      monitorPreviewToken += 1;
      const token = monitorPreviewToken;
      const state = { url: desired, layer, ready: false, token, cleanup: null, same: false, altText };
      monitorPreviewState = state;
      clearMonitorLayerOnly(layer);
      setHidden(layer, false);
      addClass(layer, "is-pending");
      setAttributeSafe(layer, "aria-hidden", "true");
      const cleanup = loadShotInto(layer, desired, token, () => (
        !destroyed && token === monitorPreviewToken && monitorPreviewState === state
      ), () => {
        state.cleanup = null;
        state.ready = true;
        if (!isScrubPreviewActive()) {
          hideMonitorLayer(layer);
          return;
        }
        removeClass(layer, "is-pending");
        setHidden(layer, false);
        setAttributeSafe(layer, "aria-hidden", "true");
        refreshScrubVisualsFromPreview();
      }, () => {
        state.cleanup = null;
        state.failed = true;
        state.ready = false;
        hideMonitorLayer(layer);
      });
      state.cleanup = cleanup && !cleanup.settled ? cleanup : null;
      return state;
    }

    function applyMonitorPreviewProgress(progress) {
      if (!monitorFrontEl || !monitorFrontShown) return;
      const p = clampNumber(progress, -1, 1);
      const t = Math.abs(p);
      const d = p >= 0 ? 1 : -1;
      const state = monitorPreviewState;
      const canShowIncoming = !!(state && state.ready && state.layer && state.layer !== monitorFrontEl && !state.same);
      addClass(monitorFrontEl, "is-motion");
      if (!canShowIncoming) {
        setInlineTransform(monitorFrontEl, monitorFallbackTransform(p));
        return;
      }
      const incoming = state.layer;
      addClass(incoming, "is-motion");
      setHidden(incoming, false);
      setAttributeSafe(incoming, "aria-hidden", "true");
      setInlineTransform(monitorFrontEl, monitorTransformFor(monitorFrontEl, d, t));
      setInlineTransform(incoming, monitorTransformFor(incoming, d, t));
    }

    function commitMonitorPreview(handoff, url, altText) {
      const state = monitorPreviewState;
      if (!state || !state.ready || !state.layer || state.layer === monitorFrontEl || state.url !== url) return false;
      if (!handoff || !Number.isFinite(handoff.progress)) return false;
      const incoming = state.layer;
      const previous = monitorFrontEl;
      cancelMonitorReleaseMotion(true);
      clearMonitorPreviewListeners();
      monitorToken += 1;
      monitorAssignedUrl = url;
      monitorPreviewState = null;
      monitorPreviewToken += 1;
      if (!motionAllowed()) {
        swapMonitorFront(incoming, url, altText);
        clearMonitorLayerStyles();
        return true;
      }
      const startT = Math.abs(clampNumber(handoff.progress, -1, 1));
      const d = handoff.direction >= 0 ? 1 : -1;
      const duration = clampNumber(120 + 180 * (1 - startT), MOTION.commitMinMs, MOTION.monitorMs);
      const fromIn = monitorTransformFor(incoming, d, startT);
      const toIn = monitorTransformFor(incoming, d, 1);
      const fromOut = monitorTransformFor(previous, d, startT);
      const toOut = monitorTransformFor(previous, d, 1);
      setHidden(incoming, false);
      addClass(previous, "is-motion");
      addClass(incoming, "is-motion");
      setInlineTransform(previous, fromOut);
      setInlineTransform(incoming, fromIn);
      const motion = { handles: [], previous, incoming, url, altText };
      monitorMotion = motion;
      let remaining = 2;
      function oneDone() {
        remaining -= 1;
        if (remaining > 0 || monitorMotion !== motion) return;
        monitorMotion = null;
        swapMonitorFront(incoming, url, altText);
        clearMonitorLayerStyles();
      }
      const hIn = runAnimation(incoming, [{ transform: fromIn }, { transform: toIn }], { duration, easing: MOTION.easeRoll }, oneDone);
      if (monitorMotion !== motion) return true;
      const hOut = runAnimation(previous, [{ transform: fromOut }, { transform: toOut }], { duration, easing: MOTION.easeRoll }, oneDone);
      motion.handles.push(hIn, hOut);
      return true;
    }

    function animateMonitorSnapback(startProgress, duration, onDone) {
      const state = monitorPreviewState;
      const canShowIncoming = !!(state && state.ready && state.layer && state.layer !== monitorFrontEl && !state.same);
      if (!motionAllowed() || duration <= 0) {
        resetMonitorPreview();
        if (typeof onDone === "function") onDone();
        return [];
      }
      if (!canShowIncoming) {
        if (!monitorFrontShown || !monitorFrontEl) {
          resetMonitorPreview();
          if (typeof onDone === "function") onDone();
          return [];
        }
        const previous = monitorFrontEl;
        const fromOut = monitorFallbackTransform(startProgress);
        addClass(previous, "is-motion");
        setInlineTransform(previous, fromOut);
        const handle = runAnimation(
          previous,
          [{ transform: fromOut }, { transform: "translate3d(0, 0, 0)" }],
          { duration, easing: MOTION.easeRoll },
          () => {
            if (monitorPreviewState) {
              resetMonitorPreview();
            } else {
              clearMonitorLayerOnly(previous);
              if (previous === monitorFrontEl && monitorFrontShown) {
                setHidden(previous, false);
              }
            }
            if (typeof onDone === "function") onDone();
          },
        );
        return [handle];
      }
      const incoming = state.layer;
      const previous = monitorFrontEl;
      const d = startProgress >= 0 ? 1 : -1;
      const startT = Math.abs(clampNumber(startProgress, -1, 1));
      const fromIn = monitorTransformFor(incoming, d, startT);
      const toIn = monitorTransformFor(incoming, d, 0);
      const fromOut = monitorTransformFor(previous, d, startT);
      const toOut = monitorTransformFor(previous, d, 0);
      let remaining = 2;
      function oneDone() {
        remaining -= 1;
        if (remaining <= 0) {
          resetMonitorPreview();
          if (typeof onDone === "function") onDone();
        }
      }
      const hIn = runAnimation(incoming, [{ transform: fromIn }, { transform: toIn }], { duration, easing: MOTION.easeRoll }, oneDone);
      const hOut = runAnimation(previous, [{ transform: fromOut }, { transform: toOut }], { duration, easing: MOTION.easeRoll }, oneDone);
      return [hIn, hOut];
    }

    function buildMonitor(ctx, direction, handoff) {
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
      if (handoff && commitMonitorPreview(handoff, shotUrl, altText)) return;
      if (monitorAssignedUrl === shotUrl) {
        if (monitorMotion) cancelMonitorMotion(true);
        if (monitorPreviewState) resetMonitorPreview();
        const back = getMonitorBackLayer();
        if (back && back !== monitorFrontEl) hideMonitorLayer(back);
        if (monitorFrontEl && monitorFrontShown) {
          setAttributeSafe(monitorFrontEl, "alt", altText);
          try { monitorFrontEl.alt = altText; } catch (error) { /* ignore */ }
          if (handoff) startMonitorFallbackRelease(handoff);
          else if (!monitorMotion && !monitorReleaseMotion) {
            clearMonitorLayerOnly(monitorFrontEl);
            setHidden(monitorFrontEl, false);
          }
        }
        return;
      }
      if (monitorPreviewState) resetMonitorPreview();
      if (handoff) startMonitorFallbackRelease(handoff);
      else if (monitorReleaseMotion) cancelMonitorReleaseMotion(true);
      startMonitorLoad(shotUrl, altText, direction);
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
      finishLetterIntro();
      if (scrubSnapMotion || scrubPreview) clearScrubVisuals();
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

    function clockNow() {
      try {
        if (win && win.performance && typeof win.performance.now === "function") {
          const value = win.performance.now();
          if (Number.isFinite(value)) return value;
        }
        if (typeof performance !== "undefined" && performance && typeof performance.now === "function") {
          const value = performance.now();
          if (Number.isFinite(value)) return value;
        }
      } catch (error) { /* ignore */ }
      return Date.now();
    }

    function isTitleSwipeSurface(target) {
      if (!target || !titleViewport) return false;
      let node = target;
      for (let depth = 0; node && depth < 8; depth += 1) {
        if (node === titleViewport || node === titleTrack) return true;
        if (typeof node.closest === "function") {
          try {
            if (node.closest("[data-swipe-surface]")) return true;
          } catch (error) { /* ignore */ }
        }
        node = node.parentNode || node.parentElement || null;
      }
      return false;
    }

    function canScrubNow() {
      if (!onStep || !titleViewport || !titleTrack || !renderedCtx) return false;
      if (!motionAllowed()) return false;
      if (!titleContext(renderedCtx)) return false;
      if (!Array.isArray(renderedCtx.items) || renderedCtx.items.length < 2) return false;
      if (!renderedCtx.selectedItem) return false;
      const pair = neighborItems(renderedCtx.items, renderedCtx.selectedIndex);
      return !!(pair.prev || pair.next);
    }

    function neighborForDirection(direction) {
      if (!canScrubNow()) return null;
      const pair = neighborItems(renderedCtx.items, renderedCtx.selectedIndex);
      const item = direction >= 0 ? pair.next : pair.prev;
      if (!item || item.kind !== "game") return null;
      return item;
    }

    function currentTitleWidth() {
      if (!titleViewport) return 320;
      let width = 0;
      try { width = Number(titleViewport.clientWidth) || 0; } catch (error) { width = 0; }
      if (!width && typeof titleViewport.getBoundingClientRect === "function") {
        try {
          const rect = titleViewport.getBoundingClientRect();
          if (rect && Number.isFinite(rect.width)) width = rect.width;
        } catch (error) { width = 0; }
      }
      if (!width && stage) {
        try { width = Number(stage.clientWidth) || 0; } catch (error) { width = 0; }
      }
      return width > 0 ? width : 320;
    }

    function currentTitleHeight() {
      if (!titleViewport) return 320;
      let height = 0;
      try { height = Number(titleViewport.clientHeight) || 0; } catch (error) { height = 0; }
      if (!height && typeof titleViewport.getBoundingClientRect === "function") {
        try {
          const rect = titleViewport.getBoundingClientRect();
          if (rect && Number.isFinite(rect.height)) height = rect.height;
        } catch (error) { height = 0; }
      }
      if (!height) {
        try { height = Number(titleViewport.offsetHeight) || 0; } catch (error) { height = 0; }
      }
      if (!height && stage) {
        try { height = Number(stage.clientHeight) || 0; } catch (error) { height = 0; }
      }
      return height > 0 ? height : 320;
    }

    function cancelScrubSnapback() {
      if (scrubSnapMotion) {
        const motion = scrubSnapMotion;
        scrubSnapMotion = null;
        for (const handle of motion.handles) {
          try { handle.cancel(); } catch (error) { /* ignore */ }
        }
      }
    }

    function clearScrubVisuals() {
      cancelScrubSnapback();
      scrubPreview = null;
      if (titleTrack) clearInlineTransform(titleTrack);
      if (titleViewport) setAttributeSafe(titleViewport, "aria-busy", "false");
      cancelSceneReleaseMotion(false);
      cancelMonitorReleaseMotion(false);
      if (scenePreviewState) {
        resetScenePreview();
      } else {
        if (activeSceneLayer) {
          clearSingleSceneLayerMotion(activeSceneLayer);
          addClass(activeSceneLayer, "is-active");
          setHidden(activeSceneLayer, false);
        }
        const otherScene = chooseSceneLayer();
        if (otherScene && otherScene !== activeSceneLayer && !sceneCleanup && !sceneMotion) {
          clearSingleSceneLayerMotion(otherScene);
          removeClass(otherScene, "is-active");
          setHidden(otherScene, true);
        }
      }
      if (monitorPreviewState) {
        resetMonitorPreview();
      } else {
        if (monitorReleaseMotion) cancelMonitorReleaseMotion(true);
        if (monitorFrontEl && monitorFrontShown) {
          clearMonitorLayerOnly(monitorFrontEl);
          setHidden(monitorFrontEl, false);
        }
      }
    }

    function isScrubPreviewActive() {
      return !!(scrubPreview
        && swipe
        && swipe.scrubActive
        && !scrubSnapMotion
        && !sceneReleaseMotion
        && !monitorReleaseMotion);
    }

    function refreshScrubVisualsFromPreview() {
      if (!isScrubPreviewActive() || scrubApplying) return;
      applyScrubVisuals(scrubPreview.progress);
    }

    function applyScrubVisuals(progress) {
      if (scrubApplying) return;
      scrubApplying = true;
      try {
        applyScrubVisualsInner(progress);
      } finally {
        scrubApplying = false;
      }
    }

    function applyScrubVisualsInner(progress) {
      if (!titleTrack || !renderedCtx) return;
      const p = clampNumber(progress, -1, 1);
      if (p === 0) {
        clearScrubVisuals();
        return;
      }
      const direction = p > 0 ? 1 : -1;
      const neighbor = neighborForDirection(direction);
      if (!neighbor) {
        clearScrubVisuals();
        return;
      }
      const neighborKey = itemKeyString(neighbor);
      if (!scrubPreview || scrubPreview.direction !== direction || scrubPreview.neighborKey !== neighborKey) {
        const game = gameFromItem(neighbor);
        const sceneUrl = game ? (gameBackgroundUrl(game) || "") : "";
        const shotUrl = game ? (gameShotUrl(game) || "") : "";
        const altText = `${gameTitleFor(neighbor, game) || "Game"} in-game screenshot`;
        if ((!scrubPreview || scrubPreview.direction !== direction) && scenePreviewState && scenePreviewState.url !== sceneUrl) {
          const previewLayer = scenePreviewState.layer;
          clearScenePreviewListeners();
          scenePreviewState = null;
          scenePreviewToken += 1;
          if (previewLayer && previewLayer !== activeSceneLayer) {
            clearSingleSceneLayerMotion(previewLayer);
            removeClass(previewLayer, "is-active");
            setHidden(previewLayer, true);
          }
        }
        if ((!scrubPreview || scrubPreview.direction !== direction) && monitorPreviewState && monitorPreviewState.url !== shotUrl) {
          const previewLayer = monitorPreviewState.layer;
          clearMonitorPreviewListeners();
          monitorPreviewState = null;
          monitorPreviewToken += 1;
          if (previewLayer && previewLayer !== monitorFrontEl) hideMonitorLayer(previewLayer);
        }
        scrubPreview = {
          direction,
          progress: p,
          neighborKey,
          expectedKey: neighborKey,
          sceneUrl,
          monitorUrl: shotUrl,
        };
        prepareScenePreview(sceneUrl);
        prepareMonitorPreview(shotUrl, altText);
      } else {
        scrubPreview.progress = p;
      }
      setInlineTransform(titleTrack, titleTransformFor(p));
      setAttributeSafe(titleViewport, "aria-busy", "true");
      applyScenePreviewProgress(p);
      applyMonitorPreviewProgress(p);
    }

    function updateScrubDirectionPreview(dy, height) {
      if (!swipe || !swipe.scrubActive) return;
      const p = clampNumber(-dy / height, -1, 1);
      if (p === 0) {
        clearScrubVisuals();
        return;
      }
      applyScrubVisuals(p);
    }

    function snapbackScrub(progress) {
      const p = clampNumber(progress, -1, 1);
      if (!motionAllowed() || Math.abs(p) < 0.001) {
        clearScrubVisuals();
        return;
      }
      cancelScrubSnapback();
      const duration = clampNumber(120 + 100 * Math.abs(p), MOTION.snapMinMs, MOTION.snapMaxMs);
      const motion = { handles: [], pending: 3 };
      scrubSnapMotion = motion;
      function partDone() {
        motion.pending -= 1;
        if (motion.pending > 0) return;
        if (scrubSnapMotion === motion) {
          scrubSnapMotion = null;
          scrubPreview = null;
        }
      }
      const from = titleTransformFor(p);
      const to = titleTransformFor(0);
      const titleHandle = runAnimation(
        titleTrack,
        [{ transform: from }, { transform: to }],
        { duration, easing: MOTION.easeOut },
        () => {
          if (scrubSnapMotion !== motion) return;
          clearInlineTransform(titleTrack);
          if (titleViewport) setAttributeSafe(titleViewport, "aria-busy", "false");
          partDone();
        },
      );
      motion.handles.push(titleHandle);
      const sceneHandles = animateSceneSnapback(p, duration, partDone);
      if (Array.isArray(sceneHandles)) motion.handles.push(...sceneHandles);
      const monitorHandles = animateMonitorSnapback(p, duration, partDone);
      if (Array.isArray(monitorHandles)) motion.handles.push(...monitorHandles);
    }

    function captureSwipePointer(state) {
      if (!state || state.captured || !state.captureEl || state.pointerId === undefined) return;
      if (typeof state.captureEl.setPointerCapture !== "function") return;
      try {
        state.captureEl.setPointerCapture(state.pointerId);
        state.captured = true;
      } catch (error) {
        state.captured = false;
      }
    }

    function startSwipe(pointerId, x, y, captureEl) {
      const now = clockNow();
      swipe = {
        pointerId,
        startX: Number.isFinite(x) ? x : 0,
        startY: Number.isFinite(y) ? y : 0,
        lastX: Number.isFinite(x) ? x : 0,
        lastY: Number.isFinite(y) ? y : 0,
        maxDist: 0,
        axis: null,
        scrubActive: false,
        direction: 0,
        width: 320,
        height: 320,
        samples: [{ x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0, t: now }],
        captureEl: captureEl || null,
        captured: false,
      };
    }

    function velocityXFromSwipe(state) {
      if (!state || !Array.isArray(state.samples) || state.samples.length < 2) return 0;
      const last = state.samples[state.samples.length - 1];
      let first = state.samples[0];
      for (let index = state.samples.length - 2; index >= 0; index -= 1) {
        const sample = state.samples[index];
        if (last.t - sample.t > SWIPE_VELOCITY_WINDOW_MS) break;
        first = sample;
      }
      const dt = last.t - first.t;
      if (!(dt > 0)) return 0;
      return (last.x - first.x) / dt;
    }

    function velocityYFromSwipe(state) {
      if (!state || !Array.isArray(state.samples) || state.samples.length < 2) return 0;
      const last = state.samples[state.samples.length - 1];
      let first = state.samples[0];
      for (let index = state.samples.length - 2; index >= 0; index -= 1) {
        const sample = state.samples[index];
        if (last.t - sample.t > SWIPE_VELOCITY_WINDOW_MS) break;
        first = sample;
      }
      const dt = last.t - first.t;
      if (!(dt > 0)) return 0;
      return (last.y - first.y) / dt;
    }

    function updateSwipe(x, y) {
      if (!swipe) return;
      const nx = Number.isFinite(x) ? x : swipe.lastX;
      const ny = Number.isFinite(y) ? y : swipe.lastY;
      swipe.lastX = nx;
      swipe.lastY = ny;
      const now = clockNow();
      const samples = swipe.samples;
      samples.push({ x: nx, y: ny, t: now });
      while (samples.length > 2 && now - samples[0].t > SWIPE_VELOCITY_WINDOW_MS * 2) samples.shift();
      const dx = nx - swipe.startX;
      const dy = ny - swipe.startY;
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      const dist = Math.max(absX, absY);
      if (dist > swipe.maxDist) swipe.maxDist = dist;
      if (!swipe.axis && dist >= SWIPE_MOVE_SLOP_PX) {
        if (absX > absY) {
          swipe.axis = "horizontal";
          swipe.width = currentTitleWidth();
          swipe.scrubActive = false;
          captureSwipePointer(swipe);
        } else {
          swipe.axis = "vertical";
          swipe.height = currentTitleHeight();
          swipe.scrubActive = canScrubNow();
          captureSwipePointer(swipe);
          if (swipe.scrubActive) {
            if (titleMotion) cancelTitleAnimation(renderedCtx);
            if (sceneMotion) cancelSceneMotion(true);
            if (monitorMotion) cancelMonitorMotion(true);
            if (sceneReleaseMotion) cancelSceneReleaseMotion(true);
            if (monitorReleaseMotion) cancelMonitorReleaseMotion(true);
            addClass(stage, "is-dragging");
          }
        }
      }
      if (swipe.axis === "vertical" && swipe.scrubActive) {
        const height = swipe.height || currentTitleHeight();
        const p = clampNumber(-dy / height, -1, 1);
        swipe.direction = p >= 0 ? 1 : -1;
        updateScrubDirectionPreview(dy, height);
      }
    }

    function finishSwipe(x, y) {
      if (!swipe) return;
      const state = swipe;
      if (Number.isFinite(x)) state.lastX = x;
      if (Number.isFinite(y)) state.lastY = y;
      updateSwipe(state.lastX, state.lastY);
      swipe = null;
      releasePointerCapture(state);
      removeClass(stage, "is-dragging");

      const dx = state.lastX - state.startX;
      const dy = state.lastY - state.startY;
      const velocityX = velocityXFromSwipe(state);
      const velocityY = velocityYFromSwipe(state);
      const width = state.width || currentTitleWidth();
      const height = state.scrubActive ? (state.height || currentTitleHeight()) : 0;
      const decision = resolveSwipeRelease({ dx, dy, width, height, velocityX, velocityY });
      if (state.axis === "horizontal" || state.axis === "vertical" || (decision.axis === "vertical" && decision.commit)) {
        armSuppressClick();
      }

      if (state.scrubActive) {
        const preview = scrubPreview;
        if (decision.axis === "vertical" && decision.commit && preview && preview.neighborKey && onStep) {
          pendingScrubCommit = {
            direction: decision.direction,
            progress: clampNumber(preview.progress, -1, 1),
            expectedKey: preview.expectedKey,
          };
          try {
            onStep(decision.direction);
          } catch (error) {
            // Fall through to snapback below.
          }
          if (pendingScrubCommit) {
            pendingScrubCommit = null;
            snapbackScrub(preview ? preview.progress : decision.progress);
          }
          return;
        }
        snapbackScrub(preview ? preview.progress : 0);
        return;
      }

      if (decision.axis === "none" || !decision.commit) return;
      if (decision.axis === "horizontal") {
        if (onHop) onHop(decision.direction);
        return;
      }
      if (titleContext(renderedCtx) && Array.isArray(renderedCtx.items) && renderedCtx.items.length < 2) return;
      if (onStep) onStep(decision.direction);
    }

    function cancelActiveSwipe() {
      if (!swipe) return;
      const state = swipe;
      swipe = null;
      releasePointerCapture(state);
      removeClass(stage, "is-dragging");
      if (state.scrubActive) snapbackScrub(scrubPreview ? scrubPreview.progress : 0);
    }

    function handlePointerDown(event) {
      if (destroyed || !event) return;
      if (event.isPrimary === false) return;
      if (event.pointerType === "mouse" && typeof event.button === "number" && event.button !== 0) return;
      finishLetterIntro();
      clearSuppressClick();
      if (isInteractiveTarget(event.target) && !isTitleSwipeSurface(event.target)) return;
      wheelAccum = 0;
      if (swipe) cancelActiveSwipe();
      if (scrubSnapMotion || scrubPreview) clearScrubVisuals();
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
      if (swipe.axis === "horizontal" || (swipe.axis === "vertical" && swipe.scrubActive)) preventEvent(event);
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
      cancelActiveSwipe();
    }

    function handleLostPointerCapture(event) {
      if (!swipe) return;
      if (event && event.pointerId !== undefined && swipe.pointerId !== undefined && event.pointerId !== swipe.pointerId) return;
      // Transferring capture from the original target to the stage fires a bubbling
      // lostpointercapture on the target; ignore it unless the stage itself lost capture.
      if (!swipe.captured) return;
      if (event && event.target && swipe.captureEl && event.target !== swipe.captureEl) return;
      cancelActiveSwipe();
    }

    function handleDragStart(event) {
      if (swipe && (swipe.axis === "horizontal" || swipe.scrubActive)) preventEvent(event);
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
      finishLetterIntro();
      clearSuppressClick();
      if (isInteractiveTarget(event.target) && !isTitleSwipeSurface(event.target)) return;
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
      if (swipe.axis === "horizontal" || (swipe.axis === "vertical" && swipe.scrubActive)) preventEvent(event);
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
      cancelActiveSwipe();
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

    // ---- Letter intro / letter reel --------------------------------------

    function railButtonForKey(key) {
      if (!railEl) return null;
      const target = String(key || "");
      if (!target) return null;
      let nodes = [];
      try {
        if (typeof railEl.querySelectorAll === "function") nodes = Array.from(railEl.querySelectorAll(".rail-item"));
        else if (railEl.children && typeof railEl.children.length === "number") nodes = Array.from(railEl.children);
        else if (railEl.childNodes && typeof railEl.childNodes.length === "number") nodes = Array.from(railEl.childNodes);
      } catch (error) { nodes = []; }
      for (const node of nodes) {
        if (!node || typeof node.getAttribute !== "function") continue;
        if (getAttributeSafe(node, "data-key") === target) return node;
      }
      return null;
    }

    function clearRailPreview() {
      if (!railEl) return;
      let nodes = [];
      try {
        if (typeof railEl.querySelectorAll === "function") nodes = Array.from(railEl.querySelectorAll(".is-intro-preview"));
        else if (railEl.children && typeof railEl.children.length === "number") nodes = Array.from(railEl.children);
      } catch (error) { nodes = []; }
      for (const node of nodes) removeClass(node, "is-intro-preview");
    }

    function setRailPreview(key) {
      if (!railEl) return;
      clearRailPreview();
      const button = railButtonForKey(key);
      if (button) addClass(button, "is-intro-preview");
    }

    function createLetterFx(initialLetter) {
      let sentenceOverlay = null;
      let glyphOverlay = null;
      if (letterWrapEl) {
        sentenceOverlay = makeSpan(
          "sentence-token is-active is-letter is-glyph letter-intro-overlay letter-intro-sentence",
          initialLetter,
        );
        setAttributeSafe(sentenceOverlay, "aria-hidden", "true");
        letterWrapEl.appendChild(sentenceOverlay);
        addClass(letterWrapEl, "is-intro-active");
      }
      if (glyphEl && !glyphEl.hidden) {
        glyphOverlay = makeSpan("stage-glyph-intro letter-intro-overlay stage-glyph-letter", initialLetter);
        setAttributeSafe(glyphOverlay, "aria-hidden", "true");
        glyphEl.appendChild(glyphOverlay);
        addClass(glyphEl, "is-intro-active");
      }
      if (!sentenceOverlay && !glyphOverlay && !railEl) return null;
      if (railEl) addClass(railEl, "is-intro-active");
      return {
        sentenceOverlay,
        glyphOverlay,
        railActive: !!railEl,
        timers: [],
        handles: [],
      };
    }

    function cleanupLetterFx(state) {
      if (!state) return;
      for (const timer of state.timers || []) clearMotionTimer(timer);
      state.timers = [];
      for (const handle of state.handles || []) {
        try { handle.cancel(); } catch (error) { /* ignore */ }
      }
      state.handles = [];
      if (state.sentenceOverlay && state.sentenceOverlay.parentNode) {
        try { state.sentenceOverlay.parentNode.removeChild(state.sentenceOverlay); } catch (error) { /* ignore */ }
      }
      if (state.glyphOverlay && state.glyphOverlay.parentNode) {
        try { state.glyphOverlay.parentNode.removeChild(state.glyphOverlay); } catch (error) { /* ignore */ }
      }
      if (letterWrapEl) removeClass(letterWrapEl, "is-intro-active");
      if (glyphEl) removeClass(glyphEl, "is-intro-active");
      if (railEl) removeClass(railEl, "is-intro-active");
      clearRailPreview();
    }

    function setLetterFxText(state, letter) {
      if (state.sentenceOverlay) state.sentenceOverlay.textContent = letter;
      if (state.glyphOverlay) state.glyphOverlay.textContent = letter;
    }

    function animateLetterIn(state, duration, direction, onDone) {
      const nodes = [state.sentenceOverlay, state.glyphOverlay].filter(Boolean);
      if (!motionAllowed() || duration <= 0 || nodes.length === 0) {
        if (typeof onDone === "function") onDone();
        return;
      }
      const d = direction === -1 ? -1 : 1;
      const startY = d > 0 ? ".18em" : "-.18em";
      const frames = [
        { opacity: "0", transform: `translate3d(0, ${startY}, 0) scale(.98)` },
        { opacity: "1", transform: "translate3d(0, 0, 0) scale(1)" },
      ];
      let remaining = nodes.length;
      let completed = false;
      function oneDone() {
        if (completed) return;
        remaining -= 1;
        if (remaining > 0) return;
        completed = true;
        if (typeof onDone === "function") onDone();
      }
      for (const node of nodes) {
        const handle = runAnimation(node, frames, { duration, easing: MOTION.easeOut }, oneDone);
        state.handles.push(handle);
      }
    }

    function animateLetterOut(state, duration, direction) {
      if (!motionAllowed() || duration <= 0) return;
      const d = direction === -1 ? -1 : 1;
      const endY = d > 0 ? "-.18em" : ".18em";
      const frames = [
        { opacity: "1", transform: "translate3d(0, 0, 0)" },
        { opacity: "0", transform: `translate3d(0, ${endY}, 0)` },
      ];
      for (const node of [state.sentenceOverlay, state.glyphOverlay]) {
        if (!node) continue;
        const handle = runAnimation(node, frames, { duration, easing: MOTION.easeOut }, () => {});
        state.handles.push(handle);
      }
    }

    function finishLetterIntro() {
      if (!letterIntroState) return false;
      const state = letterIntroState;
      letterIntroState = null;
      cleanupLetterFx(state);
      return true;
    }

    function finishLetterRoll() {
      if (!letterRollState) return false;
      const state = letterRollState;
      letterRollState = null;
      cleanupLetterFx(state);
      return true;
    }

    function startLetterIntro(snapshot) {
      if (destroyed || !motionAllowed() || letterIntroState || !renderedCtx) return false;
      const ctx = renderedCtx;
      if (ctx.level !== "letter" || !ctx.letter) return false;
      const targetKey = itemKeyString(ctx.selectedItem) || ctx.letter;
      const sequence = letterIntroSequence(ctx.items, targetKey);
      if (!Array.isArray(sequence) || sequence.length < 2) return false;
      finishLetterRoll();
      const state = createLetterFx(sequence[0]);
      if (!state) return false;
      state.sequence = sequence;
      letterIntroState = state;
      setRailPreview(sequence[0]);
      animateLetterIn(state, MOTION.introStepMs * 0.8);

      let at = MOTION.introHoldMs;
      for (let index = 1; index < sequence.length; index += 1) {
        ((stepIndex, stepAt) => {
          const timer = timerSet ? timerSet(() => {
            if (letterIntroState !== state || destroyed) return;
            const letter = sequence[stepIndex];
            setLetterFxText(state, letter);
            setRailPreview(itemKeyString(
              ctx.items.find((item) => itemKeyString(item).toUpperCase() === String(letter).toUpperCase())
              || { key: letter },
            ) || letter);
            animateLetterIn(state, MOTION.introStepMs * 0.85);
          }, stepAt) : null;
          if (timer !== null && timer !== undefined) state.timers.push(timer);
        })(index, at);
        at += MOTION.introStepMs + MOTION.introHoldMs;
      }
      const finishAt = Math.max(at - MOTION.introHoldMs + MOTION.introSettleMs, MOTION.introHoldMs + MOTION.introStepMs);
      const finishTimer = timerSet ? timerSet(() => {
        if (letterIntroState === state) finishLetterIntro();
      }, finishAt) : null;
      if (finishTimer !== null && finishTimer !== undefined) state.timers.push(finishTimer);
      return true;
    }

    function startLetterRoll(prevCtx, ctx, direction) {
      if (destroyed || !motionAllowed() || !prevCtx || !ctx) return false;
      if (prevCtx.level !== "letter" || ctx.level !== "letter") return false;
      if (!prevCtx.letter || !ctx.letter || prevCtx.letter === ctx.letter) return false;
      finishLetterIntro();
      finishLetterRoll();
      const state = createLetterFx(prevCtx.letter);
      if (!state) return false;
      state.from = prevCtx.letter;
      state.to = ctx.letter;
      state.direction = direction === -1 ? -1 : 1;
      letterRollState = state;
      setRailPreview(prevCtx.selectedKey || prevCtx.letter);
      const outDuration = Math.round(MOTION.letterStepMs * 0.45);
      animateLetterOut(state, outDuration, state.direction);
      const timer = timerSet ? timerSet(() => {
        if (letterRollState !== state || destroyed) return;
        setLetterFxText(state, state.to);
        setRailPreview(ctx.selectedKey || ctx.letter);
        animateLetterIn(state, Math.max(40, MOTION.letterStepMs - outDuration), state.direction, () => {
          if (letterRollState === state) finishLetterRoll();
        });
      }, outDuration) : null;
      if (timer !== null && timer !== undefined) state.timers.push(timer);
      return true;
    }

    function animateDrift(element, direction, delay) {
      if (!element || !motionAllowed()) return;
      const d = direction >= 0 ? 1 : -1;
      const offset = d * MOTION.driftPx;
      const frames = [
        { opacity: "0.35", transform: `translate3d(0, ${offset}px, 0)` },
        { opacity: "1", transform: "translate3d(0, 0, 0)" },
      ];
      runAnimation(element, frames, { duration: MOTION.driftMs, delay, easing: MOTION.easeOut }, () => {});
    }

    // ---- Render ----------------------------------------------------------

    function render(snapshot) {
      if (destroyed) return;
      const snap = snapshot && typeof snapshot === "object" ? snapshot : {};
      const prevCtx = renderedCtx;
      const rawHandoff = pendingScrubCommit;
      pendingScrubCommit = null;
      const hasActiveScrub = !!(swipe && swipe.scrubActive);
      if (hasActiveScrub) cancelActiveSwipe();
      if (letterRollState) finishLetterRoll();
      const restoreFocusAtStart = titleCurrentHasFocus() || titleFocusRestore;
      if (titleMotion) cancelTitleAnimation(prevCtx, true);
      if (restoreFocusAtStart) titleFocusRestore = true;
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

      const sameLetterIntroContext = !!(letterIntroState
        && !hasActiveScrub
        && !rawHandoff
        && prevCtx
        && prevCtx.level === "letter"
        && ctx.level === "letter"
        && prevCtx.selectedKey === ctx.selectedKey
        && (snap.direction === undefined || snap.direction === 0));
      if (letterIntroState && sameLetterIntroContext) {
        renderedCtx = ctx;
        return;
      }
      if (letterIntroState) finishLetterIntro();

      // Root/stage data contract.
      setData(root, "level", level);
      setData(root, "scene", selectedGame ? "game" : "hero");
      setData(stage, "level", level);
      const titleForLength = level === "platform"
        ? platformName
        : (level === "letter" ? letterText : title);
      const priorTitleHeight = titleViewport && prevCtx && titleContext(prevCtx)
        ? measureHeight(titleViewport)
        : 0;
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

      const direction = snap.direction === 1 ? 1 : (snap.direction === -1 ? -1 : 0);
      let handoff = null;
      if (rawHandoff && rawHandoff.expectedKey === ctx.selectedKey && rawHandoff.direction === direction) {
        handoff = rawHandoff;
      } else if (rawHandoff || scrubPreview || scrubSnapMotion) {
        clearScrubVisuals();
      }

      // Managed elements.
      buildSentence(ctx);
      buildRail(ctx);
      buildMeta(ctx);
      buildHint(ctx);
      buildGlyph(ctx);
      if (actionsEl) setHidden(actionsEl, !selectedIsGame);
      buildMonitor(ctx, direction, handoff);
      updateScene(ctx, direction, handoff);
      transitionTitle(prevCtx, ctx, snap, handoff, priorTitleHeight);
      preloadNeighborArt(ctx);

      if (prevCtx
          && prevCtx.level === "letter"
          && ctx.level === "letter"
          && prevCtx.letter !== ctx.letter
          && direction !== 0
          && (snap.transition === "move" || snap.transition === "hop")) {
        startLetterRoll(prevCtx, ctx, direction);
      }

      const selectionChanged = !prevCtx
        || prevCtx.level !== ctx.level
        || prevCtx.selectedKey !== ctx.selectedKey;
      if (selectionChanged
          && direction !== 0
          && (snap.transition === "move" || snap.transition === "hop" || snap.transition === "lateral")) {
        animateDrift(railEl, direction, MOTION.driftDelayMs);
        animateDrift(metaEl, direction, MOTION.driftDelayMs);
      }

      if (handoff) scrubPreview = null;
      renderedCtx = ctx;
    }

    function cancelMotion() {
      finishLetterIntro();
      finishLetterRoll();
      cancelScrubSnapback();
      pendingScrubCommit = null;
      scrubPreview = null;
      if (swipe) {
        const state = swipe;
        swipe = null;
        releasePointerCapture(state);
      }
      if (titleMotion) {
        const motion = titleMotion;
        titleMotion = null;
        try { motion.cancel(); } catch (error) { /* ignore */ }
        resetTitleViewportVisuals();
        if (renderedCtx && titleContext(renderedCtx) && titleSlots) populateTitleRest(renderedCtx);
      }
      if (sceneReleaseMotion) cancelSceneReleaseMotion(true);
      if (monitorReleaseMotion) cancelMonitorReleaseMotion(true);
      if (sceneMotion) cancelSceneMotion(true);
      if (monitorMotion) cancelMonitorMotion(true);
      if (scenePreviewState) resetScenePreview();
      else clearSceneLayerMotion();
      if (monitorPreviewState) resetMonitorPreview();
      else if (monitorFrontEl && monitorFrontShown) clearMonitorLayerOnly(monitorFrontEl);
      resetTitleViewportVisuals();
      clearAllMotion();
      clearSceneLayerMotion();
      if (monitorPreviewState || !monitorCleanup) {
        if (!monitorMotion) clearMonitorLayerStyles();
      }
      removeClass(stage, "is-dragging");
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      finishLetterIntro();
      finishLetterRoll();
      cancelScrubSnapback();
      pendingScrubCommit = null;
      scrubPreview = null;
      scrubApplying = false;
      titleFocusRestore = false;
      cancelSceneReleaseMotion(false);
      cancelMonitorReleaseMotion(false);
      sceneToken += 1;
      monitorToken += 1;
      scenePreviewToken += 1;
      monitorPreviewToken += 1;
      clearSceneListeners();
      clearScenePreviewListeners();
      scenePreviewState = null;
      clearMonitorListeners();
      clearMonitorPreviewListeners();
      monitorPreviewState = null;
      clearAllMotion();
      if (titleSlots) {
        for (const slot of [titleSlots.prev, titleSlots.current, titleSlots.next]) clearElement(slot);
      }
      resetTitleViewportVisuals();
      clearSceneLayerMotion();
      clearMonitorLayerStyles();
      clearSuppressClickTimer();
      if (swipe) {
        releasePointerCapture(swipe);
        swipe = null;
      }
      removeClass(stage, "is-dragging");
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

    if (railEl) setAttributeSafe(railEl, "data-swipe-surface", "true");
    registerStageListener("wheel", handleWheel, { passive: false });
    registerStageListener("pointerdown", handlePointerDown, { passive: true });
    registerStageListener("pointermove", handlePointerMove, { passive: false });
    registerStageListener("pointerup", handlePointerUp, { passive: true });
    registerStageListener("pointercancel", handlePointerCancel, { passive: true });
    registerStageListener("lostpointercapture", handleLostPointerCapture, { passive: true });
    registerStageListener("dragstart", handleDragStart, { passive: false });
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
      startLetterIntro,
      finishIntro: finishLetterIntro,
      cancelMotion,
      destroy,
    };
  }

  const StageView = {
    createStageView,
    letterIntroSequence,
    resolveSwipeRelease,
    MOTION,
    platformDisplayLabel,
    hueForKey,
    platformHue,
    gameMeta,
    neighborItems,
    railWindowItems,
    gameBackgroundUrl,
    gameShotUrl,
    initialsFor,
  };

  if (typeof window !== "undefined") window.StageView = StageView;
  if (typeof module !== "undefined" && module.exports) module.exports = StageView;
})();
