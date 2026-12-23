import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const stageViewSource = readFileSync(new URL("../stage-view.js", import.meta.url), "utf8");

class FakeStyle {
  setProperty(name, value) { this[name] = String(value); }
  removeProperty(name) { delete this[name]; }
}

class FakeClassList {
  constructor(element) { this.element = element; }
  _tokens() { return this.element._className.split(/\s+/).filter(Boolean); }
  _set(tokens) { this.element._className = tokens.join(" "); }
  add(...names) {
    const tokens = this._tokens();
    for (const name of names) if (name && !tokens.includes(name)) tokens.push(name);
    this._set(tokens);
  }
  remove(...names) {
    this._set(this._tokens().filter((token) => !names.includes(token)));
  }
  contains(name) { return this._tokens().includes(name); }
  toggle(name, force) {
    const has = this.contains(name);
    const next = force !== undefined ? !!force : !has;
    if (next) this.add(name); else this.remove(name);
    return next;
  }
}

class FakeNode {
  constructor(env, tagName) {
    this.env = env;
    this.tagName = String(tagName || "DIV").toUpperCase();
    this.nodeName = this.tagName;
    this.parentNode = null;
    this.childNodes = [];
    this.attributes = new Map();
    this.dataset = {};
    this.style = new FakeStyle();
    this._text = "";
    this._className = "";
    this.classList = new FakeClassList(this);
    this.listeners = new Map();
    this.id = "";
    this.type = "";
    this.src = "";
    this.srcset = "";
    this.sizes = "";
    this.alt = "";
    this.referrerPolicy = "";
    this.decoding = "";
    this.inert = false;
    this.complete = false;
    this.naturalWidth = 0;
    this.clientWidth = 0;
    this.offsetHeight = 0;
    this.clientHeight = 0;
  }
  get parentElement() { return this.parentNode && this.parentNode.tagName ? this.parentNode : null; }
  get children() { return this.childNodes.filter((node) => node.tagName); }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
  get nextSibling() {
    if (!this.parentNode) return null;
    const siblings = this.parentNode.childNodes;
    return siblings[siblings.indexOf(this) + 1] || null;
  }
  get className() { return this._className; }
  set className(value) { this._className = String(value || ""); }
  get hidden() { return this.attributes.has("hidden"); }
  set hidden(value) {
    if (value) this.attributes.set("hidden", "");
    else this.attributes.delete("hidden");
  }
  get textContent() {
    if (this.childNodes.length === 0) return this._text;
    return this.childNodes.map((node) => node.textContent).join("");
  }
  set textContent(value) {
    this.childNodes = [];
    this._text = String(value === undefined || value === null ? "" : value);
  }
  appendChild(node) {
    if (!node) return node;
    if (node.tagName === "#FRAGMENT") {
      for (const child of node.childNodes.slice()) this.appendChild(child);
      return node;
    }
    if (node.parentNode) node.parentNode.removeChild(node);
    node.parentNode = this;
    this.childNodes.push(node);
    this._text = "";
    return node;
  }
  insertBefore(node, reference) {
    if (!reference) return this.appendChild(node);
    if (node.parentNode) node.parentNode.removeChild(node);
    const index = this.childNodes.indexOf(reference);
    node.parentNode = this;
    if (index < 0) this.childNodes.push(node);
    else this.childNodes.splice(index, 0, node);
    return node;
  }
  removeChild(node) {
    const index = this.childNodes.indexOf(node);
    if (index >= 0) {
      this.childNodes.splice(index, 1);
      node.parentNode = null;
    }
    return node;
  }
  replaceChildren(...nodes) {
    for (const node of this.childNodes.slice()) node.parentNode = null;
    this.childNodes = [];
    this._text = "";
    for (const node of nodes) this.appendChild(node);
  }
  setAttribute(name, value) {
    const text = String(value);
    this.attributes.set(name, text);
    if (name === "id") this.id = text;
    if (name === "class") this._className = text;
    if (name === "srcset") this.srcset = text;
    if (name === "sizes") this.sizes = text;
    if (name.startsWith("data-")) {
      const key = name.slice(5).replace(/-([a-z])/g, (_, char) => char.toUpperCase());
      this.dataset[key] = text;
    }
  }
  removeAttribute(name) {
    this.attributes.delete(name);
    if (name === "id") this.id = "";
    if (name === "class") this._className = "";
    if (name === "srcset") this.srcset = "";
    if (name === "sizes") this.sizes = "";
    if (name.startsWith("data-")) {
      const key = name.slice(5).replace(/-([a-z])/g, (_, char) => char.toUpperCase());
      delete this.dataset[key];
    }
  }
  getAttribute(name) {
    if (name === "id") return this.id || null;
    if (name === "class") return this._className || null;
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }
  matches(selector) {
    const parts = selector.split(",").map((part) => part.trim()).filter(Boolean);
    return parts.some((part) => {
      if (part.startsWith("#")) return this.id === part.slice(1);
      if (part.startsWith(".")) return part.slice(1).split(".").every((name) => this.classList.contains(name));
      const attr = /^\[([^=\]]+)(?:=['"]?([^'"\]]+)['"]?)?\]$/.exec(part);
      if (attr) {
        const value = this.getAttribute(attr[1]);
        return value !== null && (attr[2] === undefined || value === attr[2]);
      }
      return this.tagName === part.toUpperCase();
    });
  }
  closest(selector) {
    let node = this;
    while (node && node.tagName) {
      if (node.matches(selector)) return node;
      node = node.parentNode;
    }
    return null;
  }
  querySelectorAll(selector) {
    const out = [];
    const visit = (node) => {
      for (const child of node.childNodes) {
        if (child.tagName !== "#FRAGMENT" && child.matches && child.matches(selector)) out.push(child);
        visit(child);
      }
    };
    visit(this);
    return out;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  addEventListener(type, handler, options) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push({ handler, options });
  }
  removeEventListener(type, handler) {
    const list = this.listeners.get(type);
    if (!list) return;
    this.listeners.set(type, list.filter((entry) => entry.handler !== handler));
  }
  dispatchEvent(event) {
    if (!event) return true;
    event.target = event.target || this;
    const path = [];
    let node = this;
    while (node) {
      path.push(node);
      node = node.parentNode;
    }
    const invoke = (target, phase) => {
      event.currentTarget = target;
      const list = (target.listeners.get(event.type) || []).slice();
      for (const entry of list) {
        const capture = !!(entry.options === true || (entry.options && entry.options.capture));
        if (phase === "capture" && !capture) continue;
        if (phase === "bubble" && capture) continue;
        try { entry.handler.call(target, event); } catch (error) { event._errors.push(error); }
        if (event._immediateStopped) return;
      }
      if (phase !== "capture") {
        const handler = target[`on${event.type}`];
        if (typeof handler === "function") {
          try { handler.call(target, event); } catch (error) { event._errors.push(error); }
        }
      }
    };
    for (let index = path.length - 1; index >= 0; index -= 1) {
      invoke(path[index], "capture");
      if (event._stopped || event._immediateStopped) return !event.defaultPrevented;
    }
    for (let index = 0; index < path.length; index += 1) {
      invoke(path[index], "bubble");
      if (event._immediateStopped || event._stopped || !event.bubbles) break;
    }
    return !event.defaultPrevented;
  }
  focus() { this.env.document.activeElement = this; }
  blur() { if (this.env.document.activeElement === this) this.env.document.activeElement = null; }
  select() {}
  click() { this.dispatchEvent(makeEvent("click", { bubbles: true, cancelable: true })); }
  setPointerCapture(id) { this.env.captured.add(id); }
  releasePointerCapture(id) { this.env.captured.delete(id); }
  getBoundingClientRect() {
    return { width: this.clientWidth || 0, height: this.offsetHeight || 0 };
  }
  animate(frames, options) {
    let resolve;
    let reject;
    const finished = new Promise((res, rej) => { resolve = res; reject = rej; });
    const record = { target: this, frames, options, cancelled: false, finished, resolve, reject };
    this.env.animations.push(record);
    return {
      finished,
      cancel: () => {
        record.cancelled = true;
      },
      onfinish: null,
    };
  }
}

function makeEvent(type, overrides = {}) {
  const event = {
    type,
    bubbles: false,
    cancelable: true,
    defaultPrevented: false,
    _stopped: false,
    _immediateStopped: false,
    _bubblePhase: false,
    _errors: [],
    preventDefault() { if (event.cancelable) event.defaultPrevented = true; },
    stopPropagation() { event._stopped = true; },
    stopImmediatePropagation() { event._stopped = true; event._immediateStopped = true; },
    ...overrides,
  };
  return event;
}

function createEnvironment() {
  const env = {
    now: 0,
    nextTimer: 1,
    timers: new Map(),
    animations: [],
    captured: new Set(),
    document: null,
    win: null,
  };

  function make(tag, attrs = {}) {
    const node = new FakeNode(env, tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (key === "text") node.textContent = value;
      else if (key === "class") node.className = value;
      else if (key === "clientWidth") node.clientWidth = value;
      else if (key === "offsetHeight") node.offsetHeight = value;
      else if (key === "hidden") node.hidden = !!value;
      else if (key === "src") { node.src = value; node.setAttribute("src", value); }
      else node.setAttribute(key, value);
    }
    return node;
  }

  const html = make("html");
  const body = make("body", { id: "body" });
  html.appendChild(body);
  const launcher = make("main", { id: "launcher", class: "launcher" });
  body.appendChild(launcher);

  const scene = make("div", { id: "scene", class: "scene" });
  launcher.appendChild(scene);
  const sceneImgA = make("img", {
    id: "scene-img-a",
    class: "scene-img is-active",
    src: "assets/arcade-hero.webp",
    srcset: "assets/arcade-hero-960.webp 960w, assets/arcade-hero.webp 1800w",
    sizes: "100vw",
  });
  const sceneImgB = make("img", { id: "scene-img-b", class: "scene-img" });
  scene.appendChild(sceneImgA);
  scene.appendChild(sceneImgB);

  const searchInput = make("input", { id: "search-input", type: "search" });
  launcher.appendChild(searchInput);
  const settingsBtn = make("button", { id: "settings-btn" });
  launcher.appendChild(settingsBtn);

  const stage = make("section", { id: "stage", class: "stage", clientWidth: 1024 });
  launcher.appendChild(stage);
  const wheel = make("div", { id: "sentence-wheel", class: "sentence-wheel", clientWidth: 400 });
  wheel.clientHeight = 120;
  wheel.offsetHeight = 120;
  const wheelPrev = make("div", { id: "wheel-prev-list", class: "wheel-side wheel-prev-list" });
  const wheelNext = make("div", { id: "wheel-next-list", class: "wheel-side wheel-next-list" });
  const sentence = make("h1", { id: "sentence", class: "sentence" });
  wheel.appendChild(wheelPrev);
  wheel.appendChild(sentence);
  wheel.appendChild(wheelNext);
  const meta = make("p", { id: "stage-meta", class: "stage-meta" });
  const actions = make("div", { id: "stage-actions", class: "stage-actions" });
  const visual = make("div", { id: "stage-visual", class: "stage-visual" });
  const glyph = make("div", { id: "stage-glyph", class: "stage-glyph" });
  const monitor = make("figure", { id: "game-monitor", class: "game-monitor" });
  const screen = make("div", { class: "monitor-screen" });
  const shot = make("img", { id: "game-shot", class: "monitor-shot" });
  const shotNext = make("img", { id: "game-shot-next", class: "monitor-shot", hidden: true });
  const glass = make("div", { class: "monitor-glass" });
  screen.appendChild(shot);
  screen.appendChild(shotNext);
  screen.appendChild(glass);
  const caption = make("figcaption", { class: "monitor-caption" });
  const monitorCaption = make("span", { id: "monitor-caption", text: "In-game" });
  const monitorCount = make("span", { id: "monitor-count", class: "monitor-count" });
  caption.appendChild(monitorCaption);
  caption.appendChild(monitorCount);
  monitor.appendChild(screen);
  monitor.appendChild(caption);
  visual.appendChild(glyph);
  visual.appendChild(monitor);
  stage.appendChild(wheel);
  stage.appendChild(meta);
  stage.appendChild(actions);
  stage.appendChild(visual);
  const hint = make("div", { id: "stage-hint", class: "stage-hint" });
  launcher.appendChild(hint);

  const document = {
    documentElement: html,
    body,
    activeElement: null,
    _byId: new Map(),
    createElement(tag) {
      const node = new FakeNode(env, tag);
      return node;
    },
    createDocumentFragment() { return new FakeNode(env, "#FRAGMENT"); },
    getElementById(id) {
      const found = findById(body, id);
      return found;
    },
    querySelector(selector) {
      if (selector.startsWith("#")) return findById(body, selector.slice(1));
      return body.querySelector(selector);
    },
    querySelectorAll(selector) { return body.querySelectorAll(selector); },
    addEventListener() {},
    removeEventListener() {},
  };
  function findById(node, id) {
    if (node.id === id) return node;
    for (const child of node.childNodes) {
      const found = findById(child, id);
      if (found) return found;
    }
    return null;
  }
  env.document = document;

  const win = {
    document,
    PointerEvent: function PointerEvent() {},
    performance: { now: () => env.now },
    setTimeout(fn, ms) {
      const id = env.nextTimer++;
      env.timers.set(id, { fn, at: env.now + Math.max(0, Number(ms) || 0) });
      return id;
    },
    clearTimeout(id) { env.timers.delete(id); },
    requestAnimationFrame(fn) { return win.setTimeout(() => fn(env.now), 16); },
    cancelAnimationFrame(id) { env.timers.delete(id); },
    matchMedia() { return { matches: false, addEventListener() {}, addListener() {} }; },
    navigator: { getGamepads() { return []; } },
  };
  env.win = win;
  html.dataset.motion = "full";
  env.document = document;
  env.win = win;
  env.root = launcher;
  env.stage = stage;
  env.sentence = sentence;
  env.wheel = wheel;
  env.wheelPrev = wheelPrev;
  env.wheelNext = wheelNext;
  env.meta = meta;
  env.actions = actions;
  env.glyph = glyph;
  env.monitor = monitor;
  env.screen = screen;
  env.shot = shot;
  env.shotNext = shotNext;
  env.sceneImgA = sceneImgA;
  env.sceneImgB = sceneImgB;
  env.searchInput = searchInput;
  env.settingsBtn = settingsBtn;

  env.advance = (ms) => {
    env.now += ms;
    let ran = true;
    while (ran) {
      ran = false;
      for (const [id, timer] of Array.from(env.timers.entries())) {
        if (timer.at <= env.now) {
          env.timers.delete(id);
          ran = true;
          timer.fn();
        }
      }
    }
  };
  env.finishAnimations = async () => {
    const pending = env.animations.splice(0);
    for (const record of pending) {
      if (!record.cancelled) record.resolve();
    }
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  };
  env.dispatch = (target, type, props = {}) => {
    let actualTarget = target;
    if (type.startsWith("pointer") && props.pointerId !== undefined && env.captured.has(props.pointerId)) {
      actualTarget = env.stage;
    }
    const event = makeEvent(type, { bubbles: true, cancelable: true, ...props });
    actualTarget.dispatchEvent(event);
    if (event._errors.length) throw event._errors[0];
    return event;
  };
  env.fire = (target, type) => {
    const event = makeEvent(type, { bubbles: false, cancelable: false });
    target.dispatchEvent(event);
    if (event._errors.length) throw event._errors[0];
    return event;
  };
  env.pointer = (target, type, x, y, extra = {}) => env.dispatch(target, type, {
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true,
    clientX: x,
    clientY: y,
    button: 0,
    ...extra,
  });

  const module = { exports: {} };
  new Function("module", "window", stageViewSource)(module, win);
  env.StageView = module.exports;
  return env;
}

function gameItem(key, title, image = "") {
  return {
    kind: "game",
    key,
    label: title,
    gameKey: key,
    game: {
      id: key,
      gameKey: key,
      title,
      image: image || `assets/${key}-shot.png`,
      imageTitle: image || `assets/${key}-bg.webp`,
    },
  };
}

function letterItem(key, label = key) {
  return { kind: "category", key, label, targetPath: `/mame/${key}` };
}

function platformItem(key, label, platformLabel = label) {
  return { kind: "platform", key, label: label || key, platformLabel: platformLabel || label || key, platformId: key };
}

function letterSnapshot(letters, selectedIndex = 0) {
  return snapshot({
    level: "letter",
    items: letters,
    selectedIndex,
    selectedKey: letters[selectedIndex] ? letters[selectedIndex].key : null,
    wheel: {
      level: "letter",
      path: "/mame",
      items: letters,
      platformId: "mame",
      platformLabel: "Arcade / MAME",
    },
  });
}

const ITEMS = [gameItem("a", "Alpha"), gameItem("b", "Beta"), gameItem("c", "Gamma")];

function snapshot(overrides = {}) {
  const items = overrides.items || ITEMS;
  const selectedIndex = overrides.selectedIndex ?? 0;
  const selectedItem = overrides.selectedItem !== undefined ? overrides.selectedItem : (items[selectedIndex] || null);
  const level = overrides.level || "game";
  return {
    transition: "init",
    direction: 0,
    startEffect: null,
    level,
    wheelPath: level === "letter" ? "/mame" : "/mame/A",
    wheel: { level, path: level === "letter" ? "/mame" : "/mame/A", items, platformId: "mame", platformLabel: "Arcade / MAME", bucket: "A" },
    items,
    count: items.length,
    selectedIndex,
    selectedKey: selectedItem ? selectedItem.key : null,
    selectedItem,
    isSearch: level === "search",
    searching: level === "search",
    query: "",
    searchTotal: 0,
    searchTruncated: false,
    ...overrides,
  };
}

function prevButtons(env) {
  return env.wheelPrev.querySelectorAll(".wheel-neighbor");
}

function nextButtons(env) {
  return env.wheelNext.querySelectorAll(".wheel-neighbor");
}

function nearestPrev(env) {
  const buttons = prevButtons(env);
  return buttons.length ? buttons[buttons.length - 1] : null;
}

function nearestNext(env) {
  const buttons = nextButtons(env);
  return buttons.length ? buttons[0] : null;
}

function sideTracks(env) {
  return env.wheel.querySelectorAll(".wheel-side-track");
}

function createView(env, options = {}) {
  return env.StageView.createStageView({
    document: env.document,
    root: env.root,
    stage: env.stage,
    onSelect: options.onSelect || (() => {}),
    onActivate: options.onActivate || (() => {}),
    onStep: options.onStep || (() => false),
    onHop: options.onHop || (() => false),
    onGoTo: options.onGoTo || (() => {}),
  });
}

function createLineMorphEnvironment() {
  const env = createEnvironment();
  const wrapLines = new Map([
    ["Street Fighter II' Champion Edition", 2],
  ]);
  const activeFontSize = 80;
  const activeLineHeight = 68.8;
  const neighborFontSize = 26.4;
  const neighborLineHeight = 27.72;
  const isLongTitle = (text) => (wrapLines.get(text) || (String(text).length > 34 ? 2 : 1)) > 1;
  const originalCreateElement = env.document.createElement.bind(env.document);
  env.document.createElement = (tag) => {
    const node = originalCreateElement(tag);
    if (String(tag).toLowerCase() === "button") {
      node.getBoundingClientRect = function getButtonRect() {
        const isActive = this.classList.contains("is-active");
        if (isActive) {
          const height = isLongTitle(this.textContent) ? activeLineHeight * 2 : activeLineHeight;
          return { left: 20, top: 80, width: 360, height, right: 380, bottom: 80 + height };
        }
        const inPrev = typeof this.closest === "function" && this.closest("#wheel-prev-list");
        const top = inPrev ? 30 : 150;
        return { left: 20, top, width: 360, height: 30, right: 380, bottom: top + 30 };
      };
    }
    return node;
  };
  env.win.getComputedStyle = (element) => {
    const active = !!(element && element.classList && (element.classList.contains("is-active") || element.classList.contains("wheel-ghost")));
    const neighbor = !!(element && element.classList && element.classList.contains("wheel-neighbor"));
    const fontSize = active ? activeFontSize : (neighbor ? neighborFontSize : 16);
    const lineHeight = active ? activeLineHeight : (neighbor ? neighborLineHeight : 16);
    return {
      fontSize: `${fontSize}px`,
      lineHeight: `${lineHeight}px`,
      opacity: element && element.style && element.style.opacity ? element.style.opacity : "0.5",
      transform: element && element.style && element.style.transform ? element.style.transform : "none",
    };
  };
  env.wheel.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 320, right: 400, bottom: 320 });
  return env;
}


// 1. Rest wheel shows previous/next around the active sentence and handles edge cases.
{
  const env = createEnvironment();
  const view = createView(env);
  view.render(snapshot());
  assert.equal(env.wheel.getAttribute("role"), "group");
  assert.equal(env.wheel.getAttribute("aria-label"), "Game options");
  assert.equal(env.wheel.dataset.hasNeighbors, "true");
  assert.equal(env.sentence.querySelector("[data-active-value]").textContent, "Alpha");
  assert.equal(env.wheelPrev.hidden, false);
  assert.equal(env.wheelNext.hidden, false);
  assert.equal(nearestPrev(env).textContent, "Gamma");
  assert.equal(nearestNext(env).textContent, "Beta");
  assert.equal(nearestPrev(env).getAttribute("aria-label"), "Previous game: Gamma (3 of 3)");
  assert.equal(nearestNext(env).getAttribute("aria-label"), "Next game: Beta (2 of 3)");
  assert.equal(nearestPrev(env).getAttribute("disabled"), null);
  assert.equal(env.wheel.querySelectorAll(".wheel-ghost").length, 0);
  view.destroy();

  const singleEnv = createEnvironment();
  const singleView = createView(singleEnv);
  singleView.render(snapshot({ items: [gameItem("a", "Alpha")], selectedIndex: 0, selectedKey: "a" }));
  assert.equal(singleEnv.wheelPrev.hidden, true);
  assert.equal(singleEnv.wheelNext.hidden, true);
  assert.equal(singleEnv.wheel.dataset.hasNeighbors, "false");
  singleView.destroy();

  const platformEnv = createEnvironment();
  const platformView = createView(platformEnv);
  const platforms = [
    platformItem("mame", "MAME", "Arcade / MAME"),
    platformItem("nes", "NES"),
    platformItem("snes", "SNES"),
    platformItem("genesis", "Genesis"),
    platformItem("c64", "Commodore 64"),
  ];
  platformView.render(snapshot({
    level: "platform",
    items: platforms,
    selectedIndex: 0,
    selectedKey: "mame",
    wheel: { level: "platform", path: "/", items: platforms },
  }));
  assert.deepEqual(prevButtons(platformEnv).map((b) => b.textContent), ["Genesis", "Commodore 64"], "previous platforms farthest first");
  assert.deepEqual(nextButtons(platformEnv).map((b) => b.textContent), ["NES", "SNES"], "next platforms nearest first");
  assert.equal(nearestPrev(platformEnv).textContent, "Commodore 64", "circular nearest previous platform");
  assert.equal(nearestNext(platformEnv).textContent, "NES");
  assert.equal(nearestPrev(platformEnv).getAttribute("aria-label"), "Previous platform: Commodore 64 (5 of 5)");
  const activePlatform = platformEnv.sentence.querySelector("[data-active-value]");
  assert.ok(activePlatform.querySelector(".platform-logo"), "active platform renders a logo image");
  assert.equal(activePlatform.querySelector(".platform-logo").getAttribute("src"), "assets/logos/mame.svg");
  assert.equal(activePlatform.querySelector(".sr-only").textContent, "MAME", "active platform logo keeps accessible name text");
  assert.equal(activePlatform.textContent, "MAME", "active platform textContent still includes name");
  assert.equal(activePlatform.getAttribute("aria-label"), "Browse MAME games");
  assert.deepEqual(
    [prevButtons(platformEnv)[0], prevButtons(platformEnv)[1], nextButtons(platformEnv)[0], nextButtons(platformEnv)[1]]
      .map((b) => b.querySelector(".platform-logo") && b.querySelector(".platform-logo").getAttribute("src")),
    ["assets/logos/sega-md.svg", "assets/logos/c64.svg", "assets/logos/nes.svg", "assets/logos/snes.svg"],
    "platform wheel rows map aliases/ids to logo files",
  );
  assert.ok(prevButtons(platformEnv)[0].querySelector(".sr-only"), "platform wheel logo keeps sr-only name");
  assert.equal(prevButtons(platformEnv).length, 2);
  assert.ok(prevButtons(platformEnv).every((b) => !b.querySelector(".wheel-neighbor-label")), "logo rows do not add visible text labels");
  platformView.destroy();

  const fallbackEnv = createEnvironment();
  const fallbackView = createView(fallbackEnv);
  const fallbackPlatforms = [
    platformItem("favorites", "Favorites"),
    platformItem("mystery", "Mystery System"),
  ];
  fallbackView.render(snapshot({
    level: "platform",
    items: fallbackPlatforms,
    selectedIndex: 0,
    selectedKey: "favorites",
    wheel: { level: "platform", path: "/", items: fallbackPlatforms },
  }));
  const fallbackActive = fallbackEnv.sentence.querySelector("[data-active-value]");
  assert.equal(fallbackActive.querySelector(".platform-logo"), null, "favorites active token uses text/star fallback");
  assert.ok(fallbackActive.querySelector(".platform-fallback-star"), "favorites fallback includes a star");
  assert.ok(fallbackActive.textContent.includes("Favorites"), "favorites fallback keeps visible name");
  const fallbackNext = nearestNext(fallbackEnv);
  assert.equal(fallbackNext.querySelector(".platform-logo"), null, "unknown platform uses text fallback");
  assert.equal(fallbackNext.textContent, "Mystery System");
  assert.ok(fallbackNext.querySelector(".wheel-neighbor-label"), "text fallback is ellipsis-wrapped");
  fallbackView.destroy();

  const emptyEnv = createEnvironment();
  const emptyView = createView(emptyEnv);
  emptyView.render(snapshot({
    level: "search",
    items: [],
    selectedIndex: -1,
    selectedItem: null,
    selectedKey: null,
    isSearch: true,
    searching: true,
    query: "zzz",
    transition: "search",
    direction: 0,
  }));
  assert.equal(emptyEnv.sentence.textContent.includes("No matches"), true);
  assert.equal(emptyEnv.wheelPrev.hidden, true);
  assert.equal(emptyEnv.wheelNext.hidden, true);
  emptyView.destroy();

  const twoEnv = createEnvironment();
  const twoView = createView(twoEnv);
  const two = [gameItem("a", "Alpha"), gameItem("b", "Beta")];
  twoView.render(snapshot({ items: two, selectedIndex: 0, selectedKey: "a" }));
  assert.equal(twoEnv.wheelPrev.hidden, true, "two-item list hides duplicate previous label");
  assert.equal(prevButtons(twoEnv).length, 0);
  assert.equal(nearestNext(twoEnv).textContent, "Beta");
  twoView.destroy();
}

// 2. Wheel move uses FLIP scale/translate, ghost cleanup and height tween.
await (async () => {
  const env = createEnvironment();
  const view = createView(env);
  view.render(snapshot({ transition: "init" }));
  env.animations.length = 0;
  view.render(snapshot({ transition: "move", direction: 1, selectedIndex: 1, selectedKey: "b" }));
  assert.equal(env.wheel.getAttribute("aria-busy"), "true");
  assert.equal(nearestPrev(env).textContent, "Alpha", "old active lands in previous slot");
  assert.equal(nearestNext(env).textContent, "Gamma", "next-next enters below");
  const ghostAnim = env.animations.find((a) => a.target.classList.contains("wheel-ghost"));
  assert.ok(ghostAnim, "outgoing active value becomes a shrinking ghost");
  assert.ok(ghostAnim.frames[0].transform.includes("scale(1)"));
  assert.ok(ghostAnim.frames[1].transform.includes("scale(0.3600)"));
  assert.ok(ghostAnim.frames[1].transform.includes("-56.00px"), "next step moves old active upward");
  const activeAnim = env.animations.find((a) => a.target.classList.contains("sentence-token") && a.target.classList.contains("is-active") && !a.target.classList.contains("wheel-ghost"));
  assert.ok(activeAnim, "incoming active value animates");
  assert.ok(activeAnim.frames[0].transform.includes("56.00px"), "incoming starts below");
  assert.ok(activeAnim.frames[0].transform.includes("scale(0.3600)"));
  assert.ok(activeAnim.frames[1].transform.includes("scale(1)"));
  const trackAnims = env.animations.filter((a) => a.target.classList.contains("wheel-side-track"));
  assert.equal(trackAnims.length, 2, "both side tracks slide one row");
  for (const trackAnim of trackAnims) {
    assert.ok(trackAnim.frames[0].transform.includes("30.00px"), "track starts offset one row");
    assert.ok(trackAnim.frames[1].transform.includes("0"));
  }
  assert.equal(nearestPrev(env).style.opacity, "0", "landing neighbour hidden under ghost");
  await env.finishAnimations();
  assert.equal(env.wheel.querySelectorAll(".wheel-ghost").length, 0, "ghost removed after motion");
  assert.equal(env.wheel.style.height || "", "", "wheel height cleared after motion");
  assert.equal(nearestPrev(env).style.opacity || "", "", "landing neighbour restored");
  for (const track of sideTracks(env)) assert.equal(track.style.transform || "", "");
  assert.equal(env.sentence.querySelector("[data-active-value]").textContent, "Beta");
  view.destroy();
})();

// 3. Backward wheel step mirrors direction and reduced motion cuts instantly.
await (async () => {
  const env = createEnvironment();
  const view = createView(env);
  view.render(snapshot({ selectedIndex: 1, selectedKey: "b" }));
  env.animations.length = 0;
  view.render(snapshot({ transition: "move", direction: -1, selectedIndex: 0, selectedKey: "a" }));
  const ghostAnim = env.animations.find((a) => a.target.classList.contains("wheel-ghost"));
  assert.ok(ghostAnim);
  assert.ok(ghostAnim.frames[1].transform.includes("56.00px"), "previous step moves old active downward");
  const activeAnim = env.animations.find((a) => a.target.classList.contains("sentence-token") && a.target.classList.contains("is-active") && !a.target.classList.contains("wheel-ghost"));
  assert.ok(activeAnim && activeAnim.frames[0].transform.includes("-56.00px"));
  const trackAnim = env.animations.find((a) => a.target.classList.contains("wheel-side-track"));
  assert.ok(trackAnim && trackAnim.frames[0].transform.includes("-30.00px"), "previous step slides tracks downward into place");
  await env.finishAnimations();
  view.destroy();

  const reducedEnv = createEnvironment();
  reducedEnv.document.documentElement.dataset.motion = "reduce";
  const reducedView = createView(reducedEnv);
  reducedView.render(snapshot());
  reducedEnv.animations.length = 0;
  reducedView.render(snapshot({ transition: "move", direction: 1, selectedIndex: 1, selectedKey: "b" }));
  assert.equal(reducedEnv.animations.length, 0, "reduced motion uses an instant cut");
  assert.equal(reducedEnv.wheel.querySelectorAll(".wheel-ghost").length, 0);
  assert.equal(reducedEnv.sentence.querySelector("[data-active-value]").textContent, "Beta");
  reducedView.destroy();
})();

// 4. Height changes animate from the prior wheel height.
await (async () => {
  const env = createEnvironment();
  const view = createView(env);
  view.render(snapshot());
  env.animations.length = 0;
  const originalSetAttribute = env.stage.setAttribute.bind(env.stage);
  env.stage.setAttribute = (name, value) => {
    originalSetAttribute(name, value);
    if (name === "data-title-length") env.wheel.offsetHeight = 180;
  };
  view.render(snapshot({ transition: "move", direction: 1, selectedIndex: 1, selectedKey: "b" }));
  const heightAnim = env.animations.find((a) => a.target === env.wheel && a.frames.some((f) => f.height));
  assert.ok(heightAnim, "wheel height tween created");
  assert.equal(heightAnim.frames[0].height, "120px");
  assert.equal(heightAnim.frames[1].height, "180px");
  await env.finishAnimations();
  assert.equal(env.wheel.style.height || "", "");
  view.destroy();
})();

// 5. Neighbour clicks route select with direction and focus returns to the stage.
{
  const env = createEnvironment();
  const selected = [];
  const view = createView(env, { onSelect: (key, dir) => selected.push([key, dir]) });
  view.render(snapshot());
  nearestNext(env).click();
  nearestPrev(env).click();
  assert.deepEqual(selected, [["b", 1], ["c", -1]]);
  assert.equal(env.document.activeElement, env.stage);
  view.destroy();
}

// 6. Vertical drag on a neighbour/drum steps; horizontal swipe hops without stepping.
await (async () => {
  const env = createEnvironment();
  const steps = [];
  const hops = [];
  const view = createView(env, {
    onStep: (dir) => { steps.push(dir); return true; },
    onHop: (dir) => { hops.push(dir); return true; },
  });
  const letters = [letterItem("A"), letterItem("B"), letterItem("C")];
  view.render(letterSnapshot(letters, 0));
  const nextButton = nearestNext(env);
  assert.ok(nextButton);
  env.pointer(nextButton, "pointerdown", 100, 300);
  assert.equal(env.captured.size, 0, "pointerdown does not capture before slop");
  env.advance(10);
  env.pointer(nextButton, "pointermove", 100, 220);
  assert.ok(env.captured.has(1), "vertical drag captures pointer after slop");
  env.pointer(nextButton, "pointerup", 100, 220);
  assert.deepEqual(steps, [1], "vertical drag on neighbour steps selection");
  assert.deepEqual(hops, []);

  env.pointer(env.wheel, "pointerdown", 100, 300);
  env.advance(10);
  env.pointer(env.wheel, "pointermove", 380, 300);
  env.pointer(env.wheel, "pointerup", 380, 300);
  assert.deepEqual(hops, [-1], "right swipe hops previous");
  assert.deepEqual(steps, [1], "horizontal swipe never steps");
  view.destroy();
})();

// 7. Vertical scrub previews the next game scaling in, snapback cancels, commit hands off.
await (async () => {
  const env = createEnvironment();
  const calls = [];
  let view = null;
  view = createView(env, {
    onStep(direction) {
      calls.push(direction);
      view.render(snapshot({ transition: "move", direction, selectedIndex: 1, selectedKey: "b" }));
      return true;
    },
  });
  view.render(snapshot());
  env.wheel.clientHeight = 400;
  const active = env.sentence.querySelector("[data-active-value]");
  env.pointer(active, "pointerdown", 100, 300);
  env.advance(10);
  env.pointer(active, "pointermove", 100, 200);
  assert.equal(active.style.transform, "translate3d(0.00px, -14.00px, 0) scale(0.8400)");
  assert.equal(active.style.opacity, "0.875");
  assert.equal(nearestNext(env).style.transform, "translate3d(0.00px, -14.00px, 0) scale(1.4444)");
  assert.equal(nearestNext(env).style.opacity, "0.625");
  assert.equal(nearestPrev(env).style.opacity, "0.375");
  assert.equal(env.wheel.getAttribute("aria-busy"), "true");
  assert.ok(env.stage.classList.contains("is-dragging"));
  env.animations.length = 0;
  env.advance(10);
  env.pointer(active, "pointerup", 100, 200);
  assert.deepEqual(calls, [1]);
  const activeAnim = env.animations.find((a) => a.target.classList.contains("sentence-token") && a.target.classList.contains("is-active") && !a.target.classList.contains("wheel-ghost"));
  assert.ok(activeAnim, "commit animates the new active value");
  assert.ok(activeAnim.frames[0].transform.includes("42.00px"), "handoff starts from scrub progress");
  assert.ok(activeAnim.frames[0].transform.includes("scale(0.5200)"));
  assert.equal(activeAnim.frames[0].opacity, "0.625");
  assert.ok(activeAnim.frames[1].transform.includes("scale(1)"));
  await env.finishAnimations();
  assert.equal(env.wheel.getAttribute("aria-busy"), "false");
  assert.equal(env.sentence.querySelector("[data-active-value]").textContent, "Beta");
  assert.equal(env.stage.classList.contains("is-dragging"), false);
  view.destroy();

  const snapEnv = createEnvironment();
  const snapCalls = [];
  const snapView = createView(snapEnv, { onStep: (d) => { snapCalls.push(d); return true; } });
  snapView.render(snapshot());
  snapEnv.wheel.clientHeight = 400;
  const snapActive = snapEnv.sentence.querySelector("[data-active-value]");
  snapEnv.pointer(snapActive, "pointerdown", 100, 300);
  snapEnv.advance(220);
  snapEnv.pointer(snapActive, "pointermove", 100, 240);
  assert.equal(snapActive.style.transform, "translate3d(0.00px, -8.40px, 0) scale(0.9040)");
  snapEnv.animations.length = 0;
  snapEnv.pointer(snapActive, "pointerup", 100, 240);
  assert.deepEqual(snapCalls, [], "below threshold does not commit");
  assert.ok(snapEnv.animations.length >= 1, "snapback animates");
  await snapEnv.finishAnimations();
  await snapEnv.finishAnimations();
  assert.equal(snapActive.style.transform || "", "");
  assert.equal(snapActive.style.opacity || "", "");
  assert.equal(nearestNext(snapEnv).style.transform || "", "");
  assert.equal(nearestNext(snapEnv).style.opacity || "", "");
  assert.equal(nearestPrev(snapEnv).style.opacity || "", "");
  assert.equal(snapEnv.wheel.getAttribute("aria-busy"), "false");
  snapView.destroy();

  const cancelEnv = createEnvironment();
  const cancelCalls = [];
  const cancelView = createView(cancelEnv, { onStep: (d) => { cancelCalls.push(d); return true; } });
  cancelView.render(snapshot());
  cancelEnv.wheel.clientHeight = 400;
  const cancelActive = cancelEnv.sentence.querySelector("[data-active-value]");
  cancelEnv.pointer(cancelActive, "pointerdown", 100, 300);
  cancelEnv.advance(10);
  cancelEnv.pointer(cancelActive, "pointermove", 100, 100);
  cancelEnv.pointer(cancelActive, "pointercancel", 100, 100, { cancelable: false });
  assert.deepEqual(cancelCalls, []);
  assert.equal(cancelEnv.wheel.getAttribute("aria-busy"), "true");
  await cancelEnv.finishAnimations();
  await cancelEnv.finishAnimations();
  assert.equal(cancelEnv.wheel.getAttribute("aria-busy"), "false");
  cancelView.destroy();
})();

// 8. Single-item game wheel disables neighbour navigation and scrub.
{
  const env = createEnvironment();
  const calls = [];
  const view = createView(env, { onStep: (dir) => { calls.push(dir); return false; } });
  view.render(snapshot({ items: [gameItem("a", "Alpha")], selectedIndex: 0, selectedKey: "a" }));
  assert.equal(env.wheelPrev.hidden, true);
  assert.equal(env.wheelNext.hidden, true);
  assert.equal(nearestPrev(env), null);
  assert.equal(nearestNext(env), null);
  const button = env.sentence.querySelector("[data-active-value]");
  env.pointer(button, "pointerdown", 100, 300);
  env.advance(10);
  env.pointer(button, "pointermove", 100, 100);
  assert.equal(button.style.transform || "", "");
  assert.equal(env.stage.classList.contains("is-dragging"), false);
  env.pointer(button, "pointerup", 100, 100);
  assert.deepEqual(calls, []);
  view.destroy();
}

// 9. Letter intro/roll overlays work without a rail and wheel neighbours stay in sync.
await (async () => {
  const env = createEnvironment();
  const view = createView(env);
  const letters = [letterItem("A"), letterItem("B"), letterItem("C")];
  const snap = letterSnapshot(letters, 0);
  view.render(snap);
  assert.equal(nearestPrev(env).textContent, "C");
  assert.equal(nearestNext(env).textContent, "B");
  const realLetter = env.sentence.querySelector(".sentence-letter-reel").childNodes
    .find((node) => node.classList.contains("sentence-token") && !node.classList.contains("letter-intro-overlay"));
  assert.equal(realLetter.textContent, "A");
  assert.equal(view.startLetterIntro(snap), true);
  assert.equal(env.sentence.querySelector(".letter-intro-sentence").textContent, "C");
  assert.equal(env.glyph.querySelector(".stage-glyph-intro").textContent, "C");
  assert.ok(env.wheel.classList.contains("is-intro-active"));
  env.advance(120);
  assert.equal(env.sentence.querySelector(".letter-intro-sentence").textContent, "B");
  assert.equal(env.glyph.querySelector(".stage-glyph-intro").textContent, "B");
  env.advance(260);
  assert.equal(env.sentence.querySelector(".letter-intro-sentence").textContent, "A");
  env.advance(260);
  assert.equal(env.sentence.querySelector(".letter-intro-overlay"), null);
  assert.equal(env.wheel.classList.contains("is-intro-active"), false);
  assert.equal(view.finishIntro(), false);
  view.render(letterSnapshot(letters, 1));
  assert.equal(nearestPrev(env).textContent, "A");
  assert.equal(nearestNext(env).textContent, "C");
  assert.equal(env.sentence.querySelector("[data-active-value]").textContent, "B");
  await env.finishAnimations();
  assert.equal(env.wheel.querySelectorAll(".wheel-ghost").length, 0);
  view.destroy();
})();

// 10. Search typing cuts the wheel without sliding; neighbours follow the ranked results.
{
  const env = createEnvironment();
  const view = createView(env);
  view.render(snapshot());
  env.animations.length = 0;
  view.render(snapshot({
    level: "search",
    transition: "search",
    direction: 0,
    isSearch: true,
    searching: true,
    query: "gamma",
    selectedIndex: 2,
    selectedKey: "c",
    wheel: { level: "game", path: "/search", items: ITEMS, platformId: "mame", platformLabel: "Arcade / MAME" },
  }));
  assert.equal(env.animations.filter((a) => a.target.classList.contains("wheel-ghost")).length, 0);
  assert.equal(env.animations.length, 0, "search typing performs an instant wheel cut");
  assert.equal(env.sentence.querySelector("[data-active-value]").textContent, "Gamma");
  assert.equal(nearestPrev(env).textContent, "Beta");
  assert.equal(nearestNext(env).textContent, "Alpha");
  view.destroy();
}

// 11. Focus on the active value is restored across rebuilds and never stolen from the stage.
{
  const env = createEnvironment();
  const view = createView(env);
  view.render(snapshot());
  const firstButton = env.sentence.querySelector("[data-active-value]");
  firstButton.focus();
  assert.equal(env.document.activeElement, firstButton);
  view.render(snapshot({ transition: "move", direction: 1, selectedIndex: 1, selectedKey: "b" }));
  const nextButton = env.sentence.querySelector("[data-active-value]");
  assert.equal(env.document.activeElement, nextButton, "focus follows the active title button");
  assert.equal(nextButton.textContent, "Beta");
  env.finishAnimations();
  env.stage.focus();
  assert.equal(env.document.activeElement, env.stage);
  view.render(snapshot({ transition: "move", direction: 1, selectedIndex: 2, selectedKey: "c" }));
  assert.equal(env.document.activeElement, env.stage, "stage focus is not replaced by the active value");
  await env.finishAnimations();
  view.destroy();
}

// 12. Scene and monitor previews follow vertical scrub and snap back cleanly.
await (async () => {
  const env = createEnvironment();
  const view = createView(env, { onStep: () => false });
  view.render(snapshot());
  env.fire(env.sceneImgB, "load");
  env.fire(env.shot, "load");
  assert.equal(env.sceneImgB.classList.contains("is-active"), true);
  assert.equal(env.shot.hidden, false);
  env.wheel.clientHeight = 400;
  const button = env.sentence.querySelector("[data-active-value]");
  env.pointer(button, "pointerdown", 100, 300);
  env.advance(10);
  env.pointer(button, "pointermove", 100, 100);
  assert.equal(button.style.transform, "translate3d(0.00px, -28.00px, 0) scale(0.6800)");
  assert.ok(env.sceneImgA.src.includes("b-bg"), "incoming scene prepared for next item");
  assert.ok(env.shotNext.src.includes("b-shot"), "incoming shot prepared for next item");
  env.fire(env.sceneImgA, "load");
  env.fire(env.shotNext, "load");
  assert.equal(env.shotNext.hidden, false);
  assert.equal(env.shot.style.transform, "translate3d(0, -50.000%, 0)");
  assert.equal(env.shotNext.style.transform, "translate3d(0, 50.000%, 0)");
  assert.notEqual(env.sceneImgA.style.opacity, "");
  assert.notEqual(env.sceneImgB.style.opacity, "");
  env.animations.length = 0;
  env.pointer(button, "pointercancel", 100, 100, { cancelable: false });
  assert.ok(env.animations.some((a) => a.target === env.shot), "monitor snaps back");
  assert.ok(env.animations.some((a) => a.target === env.sceneImgA), "scene snaps back");
  await env.finishAnimations();
  await env.finishAnimations();
  assert.equal(env.wheel.getAttribute("aria-busy"), "false");
  assert.equal(env.sentence.querySelector("[data-active-value]").textContent, "Alpha");
  assert.equal(env.shot.hidden, false);
  assert.equal(env.shotNext.hidden, true);
  assert.equal(env.sceneImgB.classList.contains("is-active"), true);
  assert.equal(env.sceneImgA.hidden, true);
  view.destroy();
})();

// 13. Failed incoming monitor keeps the missing state; cached previews can flip direction cleanly.
await (async () => {
  const failEnv = createEnvironment();
  const failView = createView(failEnv);
  failView.render(snapshot());
  failEnv.fire(failEnv.shot, "load");
  failEnv.fire(failEnv.sceneImgB, "load");
  failView.render(snapshot({ transition: "move", direction: 1, selectedIndex: 1, selectedKey: "b" }));
  assert.ok(failEnv.shotNext.src.includes("b-shot"));
  failEnv.fire(failEnv.shotNext, "error");
  assert.ok(failEnv.monitor.classList.contains("is-missing"));
  assert.equal(failEnv.shot.hidden, true);
  assert.equal(failEnv.shotNext.hidden, true);
  failView.destroy();

  const env = createEnvironment();
  for (const node of [env.sceneImgA, env.sceneImgB, env.shot, env.shotNext]) {
    node.complete = true;
    node.naturalWidth = 100;
  }
  const view = createView(env);
  view.render(snapshot());
  env.wheel.clientHeight = 400;
  const button = env.sentence.querySelector("[data-active-value]");
  env.pointer(button, "pointerdown", 100, 300);
  assert.equal(env.captured.size, 0, "pointerdown must not capture before drag slop");
  env.advance(10);
  env.pointer(button, "pointermove", 100, 100);
  assert.ok(env.captured.has(1), "pointer captured after vertical drag lock");
  assert.ok(env.sceneImgA.src.includes("b-bg"));
  assert.ok(env.shotNext.src.includes("b-shot"));
  env.pointer(button, "pointermove", 100, 500);
  assert.ok(env.sceneImgA.src.includes("c-bg"), "opposite direction preview loaded cleanly");
  assert.ok(env.shotNext.src.includes("c-shot"));
  assert.equal(env.shot.style.transform, "translate3d(0, 50.000%, 0)");
  assert.equal(env.shotNext.style.transform, "translate3d(0, -50.000%, 0)");
  assert.doesNotThrow(() => env.pointer(button, "pointermove", 100, 100));
  assert.ok(env.sceneImgA.src.includes("b-bg"));
  view.destroy();
})();

// 14. Drag click-through is suppressed; normal clicks work after the suppression window.
await (async () => {
  const env = createEnvironment();
  let activated = 0;
  const view = createView(env, {
    onActivate: () => { activated += 1; },
    onStep: () => true,
  });
  view.render(snapshot());
  env.wheel.clientHeight = 400;
  const button = env.sentence.querySelector("[data-active-value]");
  env.pointer(button, "pointerdown", 100, 300);
  env.pointer(button, "pointerup", 100, 300);
  env.dispatch(button, "click", {});
  assert.equal(activated, 1, "tap/click reaches title button");
  env.pointer(button, "pointerdown", 100, 300);
  env.advance(220);
  env.pointer(button, "pointermove", 100, 250);
  env.pointer(button, "pointerup", 100, 250);
  env.dispatch(button, "click", {});
  assert.equal(activated, 1, "drag click-through is suppressed");
  await env.finishAnimations();
  await env.finishAnimations();
  env.advance(500);
  env.dispatch(button, "click", {});
  assert.equal(activated, 2, "normal clicks work again after suppression window");
  view.destroy();
})();

// 15. Cancel and destroy clean up ghosts, animations, styles and timers.
{
  const env = createEnvironment();
  const view = createView(env);
  view.render(snapshot());
  env.animations.length = 0;
  view.render(snapshot({ transition: "move", direction: 1, selectedIndex: 1, selectedKey: "b" }));
  assert.ok(env.wheel.querySelector(".wheel-ghost"), "ghost present during motion");
  view.cancelMotion();
  assert.equal(env.wheel.querySelector(".wheel-ghost"), null);
  assert.equal(env.animations.filter((a) => !a.cancelled).length, 0);
  assert.equal(env.wheel.getAttribute("aria-busy"), "false");
  assert.equal(env.wheel.style.height || "", "");
  view.destroy();
  assert.equal(env.timers.size, 0, "timers cleared on destroy");
}

// 16. Scene swaps keep vertical pan, scale 1 at rest and clear inline styles before motion guards.
await (async () => {
  const env = createEnvironment();
  const view = createView(env);
  view.render(snapshot());
  env.fire(env.sceneImgB, "load");
  env.fire(env.shot, "load");
  env.animations.length = 0;
  view.render(snapshot({ transition: "move", direction: 1, selectedIndex: 1, selectedKey: "b" }));
  env.fire(env.sceneImgA, "load");
  const outgoing = env.animations.find((a) => a.target === env.sceneImgB);
  const incoming = env.animations.find((a) => a.target === env.sceneImgA);
  assert.ok(outgoing && incoming, "scene swap animates both layers");
  assert.ok(outgoing.frames[0].transform.includes("translate3d(0,"), "scene pan is vertical");
  const mid = outgoing.frames.find((frame) => frame.offset === 0.5);
  assert.ok(mid && mid.transform.includes("scale(1.04"), "overscan happens mid-motion only");
  assert.ok(incoming.frames[incoming.frames.length - 1].transform.includes("scale(1.0000)"));
  await env.finishAnimations();
  await env.finishAnimations();
  assert.equal(env.sceneImgA.style.transform || "", "");
  view.destroy();
})();

// 17. Non-regular transitions (push/pop) do not spin the wheel.
{
  const env = createEnvironment();
  const view = createView(env);
  view.render(snapshot());
  env.animations.length = 0;
  view.render(snapshot({ transition: "push", direction: 1, selectedIndex: 1, selectedKey: "b" }));
  assert.equal(env.animations.filter((a) => a.target.classList.contains("wheel-ghost")).length, 0);
  assert.equal(env.animations.length, 0);
  view.destroy();
}

// 18. Desktop letter wheel renders many neighbours above and below with distance classes.
{
  const env = createEnvironment();
  const view = createView(env);
  const letters = Array.from({ length: 27 }, (_, i) => {
    const key = String.fromCharCode(65 + i);
    return letterItem(key);
  });
  view.render(letterSnapshot(letters, 10));
  const prev = prevButtons(env);
  const next = nextButtons(env);
  assert.equal(prev.length, 9, "desktop shows multiple previous neighbours");
  assert.equal(next.length, 9, "desktop shows multiple next neighbours");
  assert.deepEqual(prev.map((b) => b.textContent), ["B", "C", "D", "E", "F", "G", "H", "I", "J"]);
  assert.deepEqual(next.map((b) => b.textContent), ["L", "M", "N", "O", "P", "Q", "R", "S", "T"]);
  assert.ok(prev[0].classList.contains("is-distance-9"), "farthest previous is first");
  assert.ok(prev[prev.length - 1].classList.contains("is-distance-1"), "nearest previous is last");
  assert.ok(next[0].classList.contains("is-distance-1"), "nearest next is first");
  assert.ok(next[next.length - 1].classList.contains("is-distance-9"), "farthest next is last");
  assert.ok(prev[0].querySelector(".wheel-neighbor-label"), "letter rows keep text in ellipsis wrapper");
  view.destroy();
}

// 19. Dynamic wheel indent follows active value x, updates on resize, and cleans up.
{
  const env = createEnvironment();
  const resizeListeners = [];
  env.win.addEventListener = (type, handler) => {
    if (type === "resize") resizeListeners.push(handler);
  };
  env.win.removeEventListener = (type, handler) => {
    if (type !== "resize") return;
    const index = resizeListeners.indexOf(handler);
    if (index >= 0) resizeListeners.splice(index, 1);
  };
  const view = createView(env);
  const platforms = [platformItem("mame", "MAME"), platformItem("nes", "NES"), platformItem("snes", "SNES")];
  view.render(snapshot({
    level: "platform",
    items: platforms,
    selectedIndex: 0,
    selectedKey: "mame",
    wheel: { level: "platform", path: "/", items: platforms },
  }));
  assert.equal(env.wheel.style["--wheel-indent"], "0px", "missing layout rects fall back to zero indent");
  assert.equal(resizeListeners.length, 1, "resize listener registered");
  const active = env.sentence.querySelector("[data-active-value]");
  active.getBoundingClientRect = () => ({ left: 250, top: 110, width: 120, height: 40, right: 370, bottom: 150 });
  env.wheel.getBoundingClientRect = () => ({ left: 70, top: 60, width: 500, height: 220, right: 570, bottom: 280 });
  resizeListeners[0]();
  assert.equal(env.wheel.style["--wheel-indent"], "180px", "resize aligns wheel rows to active value left edge");

  const originalCreateElement = env.document.createElement;
  env.document.createElement = (tag) => {
    const node = originalCreateElement(tag);
    if (tag === "button") {
      node.getBoundingClientRect = () => ({ left: 205, top: 100, width: 110, height: 40, right: 315, bottom: 140 });
    }
    return node;
  };
  view.render(snapshot({
    level: "platform",
    items: platforms,
    selectedIndex: 1,
    selectedKey: "nes",
    wheel: { level: "platform", path: "/", items: platforms },
  }));
  assert.equal(env.wheel.style["--wheel-indent"], "135px", "render re-measures and sets indent");
  env.document.createElement = originalCreateElement;
  const nextActive = env.sentence.querySelector("[data-active-value]");
  nextActive.getBoundingClientRect = () => ({ left: 20, top: 110, width: 120, height: 40, right: 140, bottom: 150 });
  env.wheel.getBoundingClientRect = () => ({ left: 70, top: 60, width: 500, height: 220, right: 570, bottom: 280 });
  resizeListeners[0]();
  assert.equal(env.wheel.style["--wheel-indent"], "0px", "indent clamps non-negative when active left is left of wheel");
  view.destroy();
  assert.equal(resizeListeners.length, 0, "resize listener removed on destroy");
}

// 20. Platform wheel moves still animate logo tokens/ghosts cleanly.
await (async () => {
  const env = createEnvironment();
  const view = createView(env);
  const platforms = [
    platformItem("mame", "MAME", "Arcade / MAME"),
    platformItem("nes", "NES"),
    platformItem("snes", "SNES"),
  ];
  const platformSnapshot = (selectedIndex, selectedKey, extra = {}) => snapshot({
    level: "platform",
    items: platforms,
    selectedIndex,
    selectedKey,
    wheel: { level: "platform", path: "/", items: platforms },
    ...extra,
  });
  view.render(platformSnapshot(0, "mame"));
  env.animations.length = 0;
  view.render(platformSnapshot(1, "nes", { transition: "move", direction: 1 }));
  const ghostAnim = env.animations.find((a) => a.target.classList.contains("wheel-ghost"));
  assert.ok(ghostAnim, "outgoing platform logo token becomes a ghost");
  assert.ok(ghostAnim.target.querySelector(".platform-logo"), "ghost retains its logo image");
  assert.equal(ghostAnim.target.querySelector(".platform-logo").getAttribute("src"), "assets/logos/mame.svg");
  assert.ok(ghostAnim.frames[1].transform.includes("scale(0.3600)"));
  const activeAnim = env.animations.find((a) => a.target.classList.contains("sentence-token") && a.target.classList.contains("is-active") && !a.target.classList.contains("wheel-ghost"));
  assert.ok(activeAnim, "incoming platform logo token animates");
  assert.equal(activeAnim.target.querySelector(".platform-logo").getAttribute("src"), "assets/logos/nes.svg");
  assert.equal(activeAnim.target.textContent, "NES");
  const tracks = env.animations.filter((a) => a.target.classList.contains("wheel-side-track"));
  assert.equal(tracks.length, 2, "platform wheel side tracks still slide");
  await env.finishAnimations();
  assert.equal(env.wheel.querySelectorAll(".wheel-ghost").length, 0, "logo ghost removed after motion");
  assert.equal(env.sentence.querySelector("[data-active-value]").querySelector(".platform-logo").getAttribute("src"), "assets/logos/nes.svg");
  assert.equal(env.wheel.style["--wheel-indent"], "0px");
  view.destroy();
})();

// 19. Platform breadcrumb in letter/game levels keeps the logo instead of reverting to text.
{
  const env = createEnvironment();
  const view = createView(env);
  const letters = [letterItem("A"), letterItem("B"), letterItem("C")];
  view.render(letterSnapshot(letters, 0));
  const platformDone = env.sentence.querySelectorAll(".sentence-token.is-done")
    .find((button) => button.getAttribute("data-token") === "platform");
  assert.ok(platformDone, "platform breadcrumb rendered");
  const logo = platformDone.querySelector(".platform-logo");
  assert.ok(logo, "platform breadcrumb uses logo");
  assert.equal(logo.getAttribute("src"), "assets/logos/mame.svg");
  assert.equal(platformDone.getAttribute("aria-label"), "Go back to MAME");
  assert.ok(platformDone.textContent.includes("MAME"), "accessible platform name remains");
  assert.ok(platformDone.querySelector(".sentence-done-sep"), "comma separator remains");
  view.destroy();
}

// 21. Platform wheel sentence sizing is stable regardless of platform label length.
{
  const env = createEnvironment();
  const view = createView(env);
  const platforms = [
    platformItem("mame", "MAME", "Arcade / MAME"),
    platformItem("nes", "NES", "Nintendo Entertainment System"),
    platformItem("snes", "SNES", "Super Nintendo Entertainment System"),
    platformItem("genesis", "Genesis", "Sega Mega Drive / Genesis"),
    platformItem("c64", "Commodore 64", "Commodore 64"),
  ];
  const lengths = [];
  for (let index = 0; index < platforms.length; index += 1) {
    const item = platforms[index];
    view.render(snapshot({
      level: "platform",
      items: platforms,
      selectedIndex: index,
      selectedKey: item.key,
      wheel: { level: "platform", path: "/", items: platforms },
    }));
    lengths.push(env.stage.dataset.titleLength);
    assert.equal(env.sentence.querySelector("[data-active-value]").querySelector(".platform-logo") !== null, true);
  }
  assert.deepEqual(lengths, ["short", "short", "short", "short", "short"],
    "platform selections keep one stable title-length bucket so the wheel font never jumps");
  view.destroy();
}

// 22. Long wrapped title -> single-line neighbour collapses its lines and fades into the landing row.
await (async () => {
  const env = createLineMorphEnvironment();
  const view = createView(env);
  const items = [
    gameItem("long", "Street Fighter II' Champion Edition"),
    gameItem("a", "Alpha"),
    gameItem("b", "Beta"),
  ];
  const searchSnapshot = (selectedIndex, extra = {}) => snapshot({
    level: "search",
    items,
    selectedIndex,
    selectedKey: items[selectedIndex].key,
    isSearch: true,
    searching: true,
    wheel: { level: "game", path: "/search", items, platformId: "mame", platformLabel: "Arcade / MAME" },
    ...extra,
  });
  view.render(searchSnapshot(0));
  env.animations.length = 0;
  view.render(searchSnapshot(1, { transition: "move", direction: 1 }));
  const ghostAnim = env.animations.find((a) => a.target.classList.contains("wheel-ghost"));
  assert.ok(ghostAnim, "outgoing wrapped title becomes a ghost");
  assert.equal(ghostAnim.target.style.fontSize, "80px", "outgoing ghost keeps its pre-transition font size");
  assert.match(ghostAnim.frames[0].clipPath, /inset\(0px 0px 0(?:\.00)?%/);
  assert.match(ghostAnim.frames[1].clipPath, /inset\(0px 0px 50\.00%/);
  assert.equal(ghostAnim.frames[1].opacity, "0", "wrapped ghost fades out as the single-line row fades in");
  const landingAnim = env.animations.find((a) => a.target.classList.contains("wheel-neighbor") && a.frames.some((f) => f.opacity));
  assert.ok(landingAnim, "single-line landing row crossfades in under the collapsing ghost");
  assert.equal(landingAnim.frames[0].opacity, "0");
  const activeAnim = env.animations.find((a) => a.target.classList.contains("is-active") && !a.target.classList.contains("wheel-ghost"));
  assert.ok(activeAnim, "incoming single-line active value animates");
  assert.equal(activeAnim.frames[0].clipPath, undefined, "single-line incoming active value is not clipped");
  await env.finishAnimations();
  assert.equal(env.wheel.querySelectorAll(".wheel-ghost").length, 0);
  assert.equal(env.wheel.querySelectorAll(".wheel-morph-ghost").length, 0);
  assert.equal(env.wheel.getAttribute("aria-busy"), "false");
  assert.equal(env.sentence.querySelector("[data-active-value]").textContent, "Alpha");
  view.destroy();
})();

// 23. Single-line neighbour -> long wrapped title expands lines while the single-line ghost bridges in.
await (async () => {
  const env = createLineMorphEnvironment();
  const view = createView(env);
  const items = [
    gameItem("a", "Alpha"),
    gameItem("long", "Street Fighter II' Champion Edition"),
    gameItem("b", "Beta"),
  ];
  const searchSnapshot = (selectedIndex, extra = {}) => snapshot({
    level: "search",
    items,
    selectedIndex,
    selectedKey: items[selectedIndex].key,
    isSearch: true,
    searching: true,
    wheel: { level: "game", path: "/search", items, platformId: "mame", platformLabel: "Arcade / MAME" },
    ...extra,
  });
  view.render(searchSnapshot(0));
  env.animations.length = 0;
  view.render(searchSnapshot(1, { transition: "move", direction: 1 }));
  const active = env.sentence.querySelector("[data-active-value]");
  const activeAnim = env.animations.find((a) => a.target === active);
  assert.ok(activeAnim, "incoming wrapped active title animates");
  assert.equal(activeAnim.frames[0].opacity, "0");
  assert.match(activeAnim.frames[0].clipPath, /inset\(0px 0px 50\.00%/);
  assert.equal(activeAnim.frames[1].opacity, "1");
  assert.match(activeAnim.frames[1].clipPath, /inset\(0px 0px 0px 0px\)/);
  const morphAnim = env.animations.find((a) => a.target.classList.contains("wheel-morph-ghost"));
  assert.ok(morphAnim, "old single-line neighbour row becomes a morph ghost");
  assert.equal(morphAnim.target.textContent, "Street Fighter II' Champion Edition");
  assert.equal(morphAnim.frames[0].opacity, "0.5");
  assert.equal(morphAnim.frames[1].opacity, "0");
  assert.match(morphAnim.frames[1].transform, /scale\(1\)/);
  const ghostAnim = env.animations.find((a) => a.target.classList.contains("wheel-ghost"));
  assert.ok(ghostAnim, "outgoing single-line active value still animates");
  assert.equal(ghostAnim.frames[0].clipPath, undefined, "single-line outgoing ghost is not clipped");
  await env.finishAnimations();
  assert.equal(env.wheel.querySelectorAll(".wheel-ghost").length, 0);
  assert.equal(env.wheel.querySelectorAll(".wheel-morph-ghost").length, 0);
  assert.equal(active.style.clipPath || "", "", "active clip is cleared after motion");
  assert.equal(active.style.transform || "", "");
  assert.equal(env.wheel.getAttribute("aria-busy"), "false");
  assert.equal(env.sentence.querySelector("[data-active-value]").textContent, "Street Fighter II' Champion Edition");
  view.destroy();
})();

// 24. Multi-line scrub collapses the active title and snapback restores its full layout.
await (async () => {
  const env = createLineMorphEnvironment();
  const view = createView(env, { onStep: () => false });
  const items = [
    gameItem("long", "Street Fighter II' Champion Edition"),
    gameItem("a", "Alpha"),
    gameItem("b", "Beta"),
  ];
  view.render(snapshot({
    level: "search",
    items,
    selectedIndex: 0,
    selectedKey: "long",
    isSearch: true,
    searching: true,
    wheel: { level: "game", path: "/search", items, platformId: "mame", platformLabel: "Arcade / MAME" },
  }));
  env.wheel.clientHeight = 400;
  const active = env.sentence.querySelector("[data-active-value]");
  env.pointer(active, "pointerdown", 100, 300);
  env.advance(10);
  env.pointer(active, "pointermove", 100, 200);
  assert.match(active.style.clipPath, /^inset\(0px 0px \d/);
  assert.notEqual(active.style.clipPath, "inset(0px 0px 0px 0px)");
  env.animations.length = 0;
  env.pointer(active, "pointercancel", 100, 200, { cancelable: false });
  const snapAnim = env.animations.find((a) => a.target === active);
  assert.ok(snapAnim, "multi-line scrub snapback animates active title");
  assert.match(snapAnim.frames[0].clipPath, /^inset\(0px 0px \d/);
  assert.equal(snapAnim.frames[1].clipPath, "inset(0px 0px 0px 0px)");
  await env.finishAnimations();
  await env.finishAnimations();
  assert.equal(active.style.clipPath || "", "", "snapback clears clip");
  assert.equal(env.wheel.getAttribute("aria-busy"), "false");
  view.destroy();
})();

// 25. Scrubbing a wrapped title into a single-line neighbour hands off without restarting from scratch.
await (async () => {
  const env = createLineMorphEnvironment();
  const view = createView(env, {
    onStep(direction) {
      view.render(snapshot({
        level: "search",
        items: [gameItem("long", "Street Fighter II' Champion Edition"), gameItem("a", "Alpha"), gameItem("b", "Beta")],
        selectedIndex: 1,
        selectedKey: "a",
        isSearch: true,
        searching: true,
        transition: "move",
        direction,
        wheel: { level: "game", path: "/search", items: [gameItem("long", "Street Fighter II' Champion Edition"), gameItem("a", "Alpha"), gameItem("b", "Beta")], platformId: "mame", platformLabel: "Arcade / MAME" },
      }));
      return true;
    },
  });
  const items = [gameItem("long", "Street Fighter II' Champion Edition"), gameItem("a", "Alpha"), gameItem("b", "Beta")];
  view.render(snapshot({
    level: "search",
    items,
    selectedIndex: 0,
    selectedKey: "long",
    isSearch: true,
    searching: true,
    wheel: { level: "game", path: "/search", items, platformId: "mame", platformLabel: "Arcade / MAME" },
  }));
  env.wheel.clientHeight = 400;
  const active = env.sentence.querySelector("[data-active-value]");
  env.pointer(active, "pointerdown", 100, 300);
  env.advance(10);
  env.pointer(active, "pointermove", 100, 200);
  assert.match(active.style.clipPath, /^inset\(0px 0px \d/);
  env.animations.length = 0;
  env.pointer(active, "pointerup", 100, 200);
  const ghostAnim = env.animations.find((a) => a.target.classList.contains("wheel-ghost"));
  assert.ok(ghostAnim, "wrapped ghost animates on scrub commit");
  assert.match(ghostAnim.frames[0].clipPath, /inset\(0px 0px 12\.50% 0px\)/);
  assert.equal(ghostAnim.frames[0].opacity, "0.875", "ghost starts at the scrub handoff opacity");
  const activeAnim = env.animations.find((a) => a.target.classList.contains("is-active") && !a.target.classList.contains("wheel-ghost"));
  assert.ok(activeAnim, "incoming active title animates on scrub commit");
  assert.equal(activeAnim.frames[0].clipPath, undefined, "single-line commit does not clip the incoming title");
  await env.finishAnimations();
  assert.equal(env.wheel.querySelectorAll(".wheel-ghost, .wheel-morph-ghost").length, 0);
  assert.equal(env.wheel.getAttribute("aria-busy"), "false");
  assert.equal(env.sentence.querySelector("[data-active-value]").textContent, "Alpha");
  view.destroy();
})();

// 26. Reduced motion cuts line morphs instantly and cancellation cleans up morph layers.
{
  const items = [gameItem("long", "Street Fighter II' Champion Edition"), gameItem("a", "Alpha"), gameItem("b", "Beta")];
  const makeSnap = (levelItems, selectedIndex, extra = {}) => snapshot({
    level: "search",
    items: levelItems,
    selectedIndex,
    selectedKey: levelItems[selectedIndex].key,
    isSearch: true,
    searching: true,
    wheel: { level: "game", path: "/search", items: levelItems, platformId: "mame", platformLabel: "Arcade / MAME" },
    ...extra,
  });
  const reducedEnv = createLineMorphEnvironment();
  reducedEnv.document.documentElement.dataset.motion = "reduce";
  const reducedView = createView(reducedEnv);
  reducedView.render(makeSnap(items, 0));
  reducedEnv.animations.length = 0;
  reducedView.render(makeSnap(items, 1, { transition: "move", direction: 1 }));
  assert.equal(reducedEnv.animations.length, 0, "reduced motion cuts wrapped-to-single transitions instantly");
  assert.equal(reducedEnv.wheel.querySelectorAll(".wheel-ghost, .wheel-morph-ghost").length, 0);
  assert.equal(reducedEnv.sentence.querySelector("[data-active-value]").style.clipPath || "", "");
  reducedView.destroy();

  const cancelEnv = createLineMorphEnvironment();
  const cancelView = createView(cancelEnv);
  cancelView.render(makeSnap(items, 1));
  cancelEnv.animations.length = 0;
  cancelView.render(makeSnap(items, 0, { transition: "move", direction: -1 }));
  assert.ok(cancelEnv.wheel.querySelector(".wheel-morph-ghost"), "morph ghost present during wrapped transition");
  cancelView.cancelMotion();
  assert.equal(cancelEnv.wheel.querySelectorAll(".wheel-ghost, .wheel-morph-ghost").length, 0);
  assert.equal(cancelEnv.sentence.querySelector("[data-active-value]").style.clipPath || "", "");
  assert.equal(cancelEnv.wheel.getAttribute("aria-busy"), "false");
  cancelView.destroy();
}

console.log("stage-motion tests passed");
