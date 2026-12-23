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
  const sentence = make("h1", { id: "sentence", class: "sentence" });
  const rail = make("div", { id: "stage-rail", class: "stage-rail" });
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
  stage.appendChild(sentence);
  stage.appendChild(rail);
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
  env.rail = rail;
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

// 1. Rest title track: only current is accessible; neighbours are inert previews.
{
  const env = createEnvironment();
  const view = createView(env);
  view.render(snapshot());
  const viewport = env.sentence.querySelector(".title-viewport");
  assert.ok(viewport, "title viewport mounted in sentence");
  const prev = env.sentence.querySelector(".title-slot.is-prev");
  const current = env.sentence.querySelector(".title-slot.is-current");
  const next = env.sentence.querySelector(".title-slot.is-next");
  assert.equal(prev.textContent, "Gamma");
  assert.equal(current.textContent, "Alpha");
  assert.equal(next.textContent, "Beta");
  assert.ok(prev.querySelector(".title-preview"), "prev is preview span");
  assert.equal(prev.querySelector("button"), null, "neighbour has no focusable button");
  assert.equal(next.querySelector("button"), null, "neighbour has no focusable button");
  assert.ok(current.querySelector("button"), "current has real button");
  assert.equal(prev.getAttribute("aria-hidden"), "true");
  assert.equal(next.getAttribute("aria-hidden"), "true");
  assert.equal(viewport.getAttribute("aria-busy"), "false");
  assert.equal(env.rail.hidden, true, "game level uses the title reel as its single picker");
  assert.equal(env.rail.querySelectorAll(".rail-item").length, 0, "no duplicate game rail");
  view.destroy();
}

// 2. Desktop one-slot transition preserves slots, animates in direction, then reindexes cleanly.
await (async () => {
  const env = createEnvironment();
  const view = createView(env);
  view.render(snapshot({ transition: "init" }));
  env.animations.length = 0;
  view.render(snapshot({ transition: "move", direction: 1, selectedIndex: 1, selectedKey: "b" }));
  const titleAnims = env.animations.filter((a) => a.target.classList.contains("title-track"));
  assert.equal(titleAnims.length, 1, "title track animates once");
  assert.ok(titleAnims[0].frames[1].transform.includes("-100"), "next exits toward -100%");
  assert.equal(env.sentence.querySelector(".title-slot.is-current").textContent, "Alpha", "slots stay stable during slide");
  assert.equal(env.sentence.querySelector(".title-viewport").getAttribute("aria-busy"), "true");
  await env.finishAnimations();
  assert.equal(env.sentence.querySelector(".title-slot.is-current").querySelector("button").textContent, "Beta");
  assert.equal(env.sentence.querySelector(".title-slot.is-prev").textContent, "Alpha");
  assert.equal(env.sentence.querySelector(".title-slot.is-next").textContent, "Gamma");
  assert.equal(env.sentence.querySelector(".title-track").style.transform || "", "");
  assert.equal(env.sentence.querySelector(".title-viewport").getAttribute("aria-busy"), "false");
  assert.ok(titleAnims[0].cancelled, "completed title animation is cancelled/cleaned up");
  view.destroy();
})();

// 3. Generic jump uses outgoing preview, incoming current, and resets without stale content.
await (async () => {
  const env = createEnvironment();
  const view = createView(env);
  view.render(snapshot());
  env.animations.length = 0;
  view.render(snapshot({ transition: "lateral", direction: 1, selectedIndex: 2, selectedKey: "c" }));
  const anim = env.animations.find((a) => a.target.classList.contains("title-track"));
  assert.ok(anim, "jump animates");
  assert.ok(anim.frames[0].transform.includes("100."), "generic next jump starts with outgoing centered");
  assert.equal(env.sentence.querySelector(".title-slot.is-prev").textContent, "Alpha", "outgoing old title is preview");
  assert.equal(env.sentence.querySelector(".title-slot.is-next").textContent, "Alpha", "new neighbour preview");
  await env.finishAnimations();
  assert.equal(env.sentence.querySelector(".title-slot.is-current").querySelector("button").textContent, "Gamma");
  assert.equal(env.sentence.querySelector(".title-slot.is-prev").textContent, "Beta");
  assert.equal(env.sentence.querySelector(".title-slot.is-next").textContent, "Alpha");
  view.destroy();
})();

// 4. Reduced motion cuts instantly, skips intro and never invokes WAAPI.
{
  const env = createEnvironment();
  env.document.documentElement.dataset.motion = "reduce";
  const view = createView(env);
  view.render(snapshot({ selectedIndex: 1, selectedKey: "b" }));
  view.render(snapshot({ transition: "move", direction: 1, selectedIndex: 2, selectedKey: "c" }));
  assert.equal(env.animations.length, 0, "no animations under reduced motion");
  assert.equal(env.sentence.querySelector(".title-slot.is-current").textContent, "Gamma");
  const letterSnap = snapshot({ level: "letter", items: [letterItem("A"), letterItem("B"), letterItem("C")], selectedIndex: 0, selectedKey: "A" });
  view.render(letterSnap);
  assert.equal(view.startLetterIntro(letterSnap), false, "intro skipped under reduced motion");
  assert.equal(env.sentence.querySelector(".letter-intro-overlay"), null);
  view.render(snapshot({ selectedIndex: 0, selectedKey: "a" }));
  const reducedButton = env.sentence.querySelector(".title-slot.is-current").querySelector("button");
  env.pointer(reducedButton, "pointerdown", 100, 300);
  env.advance(10);
  env.pointer(reducedButton, "pointermove", 100, 100);
  assert.equal(env.stage.classList.contains("is-dragging"), false, "reduced motion does not scrub");
  assert.equal(env.sentence.querySelector(".title-track").style.transform || "", "");
  env.pointer(reducedButton, "pointerup", 100, 100);
  view.destroy();
}

// 5. Scrub progress follows finger, commit handoff continues from current progress, snapback cancels cleanly.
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
  const viewport = env.sentence.querySelector(".title-viewport");
  viewport.clientWidth = 400;
  viewport.clientHeight = 400;
  const titleButton = env.sentence.querySelector(".title-slot.is-current").querySelector("button");
  env.pointer(titleButton, "pointerdown", 100, 300);
  env.advance(10);
  env.pointer(titleButton, "pointermove", 100, 200);
  assert.equal(env.sentence.querySelector(".title-track").style.transform, "translate3d(0, -25.0000%, 0)");
  assert.ok(env.stage.classList.contains("is-dragging"));
  assert.equal(env.sentence.querySelector(".title-viewport").getAttribute("aria-busy"), "true");
  env.animations.length = 0;
  env.advance(10);
  env.pointer(titleButton, "pointerup", 100, 200);
  assert.deepEqual(calls, [1], "commit routes one step");
  const anim = env.animations.find((a) => a.target.classList.contains("title-track"));
  assert.ok(anim, "handoff animates from drag progress");
  assert.ok(anim.frames[0].transform.includes("-25"), "starts at handoff progress without snapping");
  assert.ok(anim.frames[1].transform.includes("-100"), "continues to next slot");
  assert.equal(env.sentence.querySelector(".title-slot.is-current").textContent, "Alpha", "slots untouched during handoff");
  await env.finishAnimations();
  assert.equal(env.sentence.querySelector(".title-slot.is-current").querySelector("button").textContent, "Beta");
  assert.equal(env.sentence.querySelector(".title-track").style.transform || "", "");
  assert.equal(env.stage.classList.contains("is-dragging"), false);
  view.destroy();
})();

// 6. Slow short drag snaps back; pointercancel snaps back; interactive controls do not scrub.
await (async () => {
  const env = createEnvironment();
  const calls = [];
  const view = createView(env, { onStep: (direction) => { calls.push(direction); return true; } });
  view.render(snapshot());
  env.sentence.querySelector(".title-viewport").clientWidth = 400;
  env.sentence.querySelector(".title-viewport").clientHeight = 400;
  const button = env.sentence.querySelector(".title-slot.is-current").querySelector("button");
  env.pointer(button, "pointerdown", 100, 300);
  env.advance(220);
  env.pointer(button, "pointermove", 100, 250);
  assert.equal(env.sentence.querySelector(".title-track").style.transform, "translate3d(0, -12.5000%, 0)");
  env.animations.length = 0;
  env.pointer(button, "pointerup", 100, 250);
  assert.deepEqual(calls, [], "below threshold does not commit");
  const snap = env.animations.find((a) => a.target.classList.contains("title-track"));
  assert.ok(snap && snap.frames[1].transform.includes("0.0000%"), "snapback target is rest");
  await env.finishAnimations();
  assert.equal(env.sentence.querySelector(".title-slot.is-current").textContent, "Alpha");
  assert.equal(env.stage.classList.contains("is-dragging"), false);

  env.pointer(button, "pointerdown", 100, 300);
  env.advance(10);
  env.pointer(button, "pointermove", 100, 100);
  env.pointer(button, "pointercancel", 100, 100, { cancelable: false });
  assert.deepEqual(calls, [], "cancel never commits");
  assert.equal(env.sentence.querySelector(".title-viewport").getAttribute("aria-busy"), "true");
  await env.finishAnimations();
  assert.equal(env.sentence.querySelector(".title-viewport").getAttribute("aria-busy"), "false");

  const letters = [letterItem("A"), letterItem("B"), letterItem("C")];
  view.render(snapshot({
    level: "letter",
    transition: "init",
    items: letters,
    selectedIndex: 0,
    selectedKey: "A",
    wheel: { level: "letter", path: "/mame", items: letters, platformId: "mame", platformLabel: "Arcade / MAME" },
  }));
  calls.length = 0;
  const railButton = env.rail.querySelector(".rail-item");
  assert.ok(railButton, "letter rail rendered");
  env.pointer(railButton, "pointerdown", 100, 300);
  env.advance(10);
  env.pointer(railButton, "pointermove", 100, 200);
  env.pointer(railButton, "pointerup", 100, 200);
  assert.deepEqual(calls, [1], "vertical drag starting on a rail option steps the selection");
  view.destroy();
})();

// 7. Single-item game wheel disables scrub; title previews remain hidden.
{
  const env = createEnvironment();
  const calls = [];
  const view = createView(env, { onStep: (dir) => { calls.push(dir); return false; } });
  const single = [gameItem("a", "Alpha")];
  view.render(snapshot({ items: single, selectedIndex: 0, selectedKey: "a" }));
  assert.equal(env.sentence.querySelector(".title-slot.is-prev").hidden, true);
  assert.equal(env.sentence.querySelector(".title-slot.is-next").hidden, true);
  const button = env.sentence.querySelector(".title-slot.is-current").querySelector("button");
  env.pointer(button, "pointerdown", 100, 300);
  env.advance(10);
  env.pointer(button, "pointermove", 100, 100);
  assert.equal(env.sentence.querySelector(".title-track").style.transform || "", "");
  assert.equal(env.stage.classList.contains("is-dragging"), false);
  env.pointer(button, "pointerup", 100, 100);
  assert.deepEqual(calls, []);
  view.destroy();
}

// 8. Letter intro plays C -> B -> A visually, keeps real A state, and interrupts cleanly.
{
  const env = createEnvironment();
  const view = createView(env);
  const letters = [letterItem("A"), letterItem("B"), letterItem("C")];
  const snap = snapshot({
    level: "letter",
    items: letters,
    selectedIndex: 0,
    selectedKey: "A",
    wheel: { level: "letter", path: "/mame", items: letters, platformId: "mame", platformLabel: "Arcade / MAME" },
  });
  view.render(snap);
  const realLetter = env.sentence.querySelector(".sentence-letter-reel").childNodes
    .find((node) => node.classList.contains("sentence-token") && !node.classList.contains("letter-intro-overlay"));
  assert.equal(realLetter.textContent, "A");
  assert.equal(view.startLetterIntro(snap), true);
  assert.equal(env.sentence.querySelector(".letter-intro-sentence").textContent, "C");
  assert.equal(env.glyph.querySelector(".stage-glyph-intro").textContent, "C");
  const railA = env.rail.querySelectorAll(".rail-item").find((b) => b.getAttribute("data-key") === "A");
  const railC = env.rail.querySelectorAll(".rail-item").find((b) => b.getAttribute("data-key") === "C");
  assert.ok(railA.classList.contains("is-selected"));
  assert.equal(railA.getAttribute("aria-selected"), "true", "real aria state stays on A");
  assert.equal(railA.getAttribute("role"), "option");
  assert.ok(railC.classList.contains("is-intro-preview"));
  assert.equal(realLetter.textContent, "A", "real sentence token text never changes");
  view.render({ ...snap, transition: "refresh", direction: 0 });
  assert.equal(env.sentence.querySelector(".letter-intro-sentence").textContent, "C", "same-context refresh preserves intro");
  assert.ok(env.rail.classList.contains("is-intro-active"));
  env.advance(120);
  assert.equal(env.sentence.querySelector(".letter-intro-sentence").textContent, "B");
  assert.equal(env.glyph.querySelector(".stage-glyph-intro").textContent, "B");
  assert.ok(env.rail.querySelectorAll(".rail-item").find((b) => b.getAttribute("data-key") === "B").classList.contains("is-intro-preview"));
  env.advance(260);
  assert.equal(env.sentence.querySelector(".letter-intro-sentence").textContent, "A");
  env.advance(260);
  assert.equal(env.sentence.querySelector(".letter-intro-overlay"), null, "overlays removed after intro");
  assert.equal(env.rail.classList.contains("is-intro-active"), false);
  assert.equal(env.rail.querySelectorAll(".is-intro-preview").length, 0);

  assert.equal(view.startLetterIntro(snap), true);
  assert.ok(env.sentence.querySelector(".letter-intro-overlay"));
  assert.equal(view.finishIntro(), true);
  assert.equal(view.finishIntro(), false);
  assert.equal(env.sentence.querySelector(".letter-intro-overlay"), null);
  assert.equal(env.sentence.querySelector(".sentence-letter-reel").classList.contains("is-intro-active"), false);
  view.destroy();
}

// 9. Later letter navigation reuses the roll; search typing cancels title motion without sliding.
await (async () => {
  const env = createEnvironment();
  const view = createView(env);
  const letters = [letterItem("A"), letterItem("B"), letterItem("C")];
  const aSnap = snapshot({ level: "letter", items: letters, selectedIndex: 0, selectedKey: "A", transition: "init" });
  view.render(aSnap);
  view.render(snapshot({ level: "letter", items: letters, selectedIndex: 1, selectedKey: "B", transition: "move", direction: 1 }));
  assert.equal(env.sentence.querySelector(".letter-intro-sentence").textContent, "A", "roll starts from previous letter");
  env.advance(90);
  assert.equal(env.sentence.querySelector(".letter-intro-sentence").textContent, "B");
  await env.finishAnimations();
  assert.equal(env.sentence.querySelector(".letter-intro-overlay"), null);

  view.render(snapshot({ transition: "init" }));
  env.animations.length = 0;
  view.render(snapshot({ transition: "move", direction: 1, selectedIndex: 1, selectedKey: "b" }));
  assert.ok(env.animations.some((a) => a.target.classList.contains("title-track")), "title transition active");
  env.animations.length = 0;
  const searchSnap = snapshot({
    level: "search",
    transition: "search",
    direction: 0,
    isSearch: true,
    searching: true,
    query: "gamma",
    selectedIndex: 2,
    selectedKey: "c",
    wheel: { level: "game", path: "/search", items: ITEMS, platformId: "mame", platformLabel: "Arcade / MAME" },
  });
  view.render(searchSnap);
  assert.equal(env.animations.filter((a) => a.target.classList.contains("title-track")).length, 0, "search typing does not slide title");
  assert.equal(env.sentence.querySelector(".title-slot.is-current").textContent, "Gamma");
  assert.equal(env.sentence.querySelector(".title-track").style.transform || "", "");
  view.destroy();
})();

// 10. Destroy while scrub/intro active clears DOM, timers, listeners and active handles.
{
  const env = createEnvironment();
  const view = createView(env);
  const letters = [letterItem("A"), letterItem("B"), letterItem("C")];
  const snap = snapshot({ level: "letter", items: letters, selectedIndex: 0, selectedKey: "A" });
  view.render(snap);
  view.startLetterIntro(snap);
  view.render(snapshot());
  const button = env.sentence.querySelector(".title-slot.is-current").querySelector("button");
  env.pointer(button, "pointerdown", 100, 300);
  env.advance(10);
  env.pointer(button, "pointermove", 100, 100);
  view.destroy();
  assert.equal(env.stage.classList.contains("is-dragging"), false);
  assert.equal(env.animations.filter((a) => !a.cancelled).length, 0, "active animations cancelled on destroy");
  assert.equal(env.timers.size, 0, "timers cleared on destroy");
  const viewport = env.sentence.querySelector(".title-viewport");
  assert.equal(viewport.getAttribute("aria-busy"), "false", "destroy resets aria-busy");
  assert.equal(viewport.style.height || "", "", "destroy clears title height");
  assert.equal(env.sentence.querySelector(".title-track").style.transform || "", "");
  assert.equal(env.sceneImgA.classList.contains("is-motion"), false);
  assert.equal(env.shotNext.classList.contains("is-pending"), false);
}

// 10b. Destroy during an active intro removes overlays and timers cleanly.
{
  const env = createEnvironment();
  const view = createView(env);
  const letters = [letterItem("A"), letterItem("B"), letterItem("C")];
  const snap = snapshot({ level: "letter", items: letters, selectedIndex: 0, selectedKey: "A" });
  view.render(snap);
  assert.equal(view.startLetterIntro(snap), true);
  assert.ok(env.sentence.querySelector(".letter-intro-overlay"));
  view.destroy();
  assert.equal(env.sentence.querySelector(".letter-intro-overlay"), null);
  assert.equal(env.timers.size, 0);
  assert.equal(env.sentence.querySelector(".sentence-letter-reel").classList.contains("is-intro-active"), false);
}

// 11. Scene and monitor previews follow scrub when neighbour images are ready, and snap back cleanly.
await (async () => {
  const env = createEnvironment();
  const view = createView(env, { onStep: () => false });
  view.render(snapshot());
  env.fire(env.sceneImgB, "load");
  env.fire(env.shot, "load");
  assert.equal(env.sceneImgB.classList.contains("is-active"), true);
  assert.equal(env.shot.hidden, false);
  const button = env.sentence.querySelector(".title-slot.is-current").querySelector("button");
  env.sentence.querySelector(".title-viewport").clientWidth = 400;
  env.sentence.querySelector(".title-viewport").clientHeight = 400;
  env.pointer(button, "pointerdown", 100, 300);
  env.advance(10);
  env.pointer(button, "pointermove", 100, 100);
  assert.equal(env.sentence.querySelector(".title-track").style.transform, "translate3d(0, -50.0000%, 0)");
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
  assert.equal(env.sentence.querySelector(".title-viewport").getAttribute("aria-busy"), "false");
  assert.equal(env.sentence.querySelector(".title-slot.is-current").textContent, "Alpha");
  assert.equal(env.shot.hidden, false);
  assert.equal(env.shotNext.hidden, true);
  assert.equal(env.sceneImgB.classList.contains("is-active"), true);
  assert.equal(env.sceneImgA.hidden, true);
  view.destroy();
})();

// 12. Failed incoming monitor image keeps current frame until error then shows NO SIGNAL state.
{
  const env = createEnvironment();
  const view = createView(env);
  view.render(snapshot());
  env.fire(env.shot, "load");
  env.fire(env.sceneImgB, "load");
  view.render(snapshot({ transition: "move", direction: 1, selectedIndex: 1, selectedKey: "b" }));
  assert.ok(env.shotNext.src.includes("b-shot"));
  env.fire(env.shotNext, "error");
  assert.ok(env.monitor.classList.contains("is-missing"));
  assert.equal(env.shot.hidden, true);
  assert.equal(env.shotNext.hidden, true);
  view.destroy();
}

// 13. Pointer capture is deferred until horizontal drag: taps/clicks reach title button, drags suppress click-through.
await (async () => {
  const env = createEnvironment();
  let activated = 0;
  const view = createView(env, { onActivate: () => { activated += 1; } });
  view.render(snapshot());
  env.sentence.querySelector(".title-viewport").clientWidth = 400;
  env.sentence.querySelector(".title-viewport").clientHeight = 400;
  const button = env.sentence.querySelector(".title-slot.is-current").querySelector("button");
  env.pointer(button, "pointerdown", 100, 300);
  assert.equal(env.captured.size, 0, "pointerdown must not capture/retarget the click");
  assert.equal(env.stage.classList.contains("is-dragging"), false);
  env.pointer(button, "pointerup", 100, 300);
  env.dispatch(button, "click", {});
  assert.equal(activated, 1, "tap/click reaches title button");
  env.pointer(button, "pointerdown", 100, 300);
  env.advance(220);
  env.pointer(button, "pointermove", 100, 250);
  assert.ok(env.captured.has(1), "pointer captured after horizontal drag lock");
  assert.equal(env.stage.classList.contains("is-dragging"), true);
  env.dispatch(button, "lostpointercapture", { pointerId: 1, cancelable: false });
  assert.equal(env.stage.classList.contains("is-dragging"), true, "capture-transfer lost event from old target is ignored");
  env.pointer(button, "pointerup", 100, 250);
  env.dispatch(button, "click", {});
  assert.equal(activated, 1, "drag click-through is suppressed");
  await env.finishAnimations();
  env.advance(500);
  env.dispatch(button, "click", {});
  assert.equal(activated, 2, "normal clicks work again after suppression window");
  view.destroy();
})();

// 14. Monitor return navigation, rapid navigation and same-image scrub commit stay in sync without stale layers.
await (async () => {
  const env = createEnvironment();
  const view = createView(env);
  view.render(snapshot());
  env.fire(env.shot, "load");
  assert.equal(env.shot.hidden, false);
  assert.ok(env.shot.src.includes("a-shot"));
  assert.equal(env.shot.classList.contains("is-pending"), false);

  view.render(snapshot({ transition: "move", direction: 1, selectedIndex: 1, selectedKey: "b" }));
  assert.equal(env.shotNext.classList.contains("is-pending"), true);
  assert.equal(env.shotNext.hidden, false, "pending layer stays laid out (visibility hidden), not display:none");
  assert.ok(env.shotNext.src.includes("b-shot"));
  env.fire(env.shotNext, "load");
  assert.ok(env.animations.some((a) => a.target === env.shotNext));
  await env.finishAnimations();
  assert.equal(env.shotNext.hidden, false);
  assert.ok(env.shotNext.src.includes("b-shot"));
  assert.equal(env.shot.hidden, true);

  view.render(snapshot({ transition: "move", direction: -1, selectedIndex: 0, selectedKey: "a" }));
  assert.equal(env.shot.classList.contains("is-pending"), true);
  env.fire(env.shot, "load");
  await env.finishAnimations();
  assert.equal(env.shot.hidden, false);
  assert.ok(env.shot.src.includes("a-shot"));
  assert.equal(env.shotNext.hidden, true);
  assert.equal(env.shotNext.classList.contains("is-pending"), false);

  // Rapid B -> C before B's image load completes: old listeners are removed, C wins.
  view.render(snapshot({ transition: "move", direction: 1, selectedIndex: 1, selectedKey: "b" }));
  const staleShotHandler = env.shotNext.onload;
  view.render(snapshot({ transition: "move", direction: 1, selectedIndex: 2, selectedKey: "c" }));
  assert.ok(env.shotNext.src.includes("c-shot"));
  assert.notEqual(env.shotNext.onload, staleShotHandler, "old pending handler detached");
  env.fire(env.shotNext, "load");
  await env.finishAnimations();
  assert.ok(env.shotNext.src.includes("c-shot"));
  assert.equal(env.shotNext.hidden, false);
  assert.equal(env.shot.hidden, true);

  // Same-image scrub commit clears the fallback offset smoothly and never exposes a stale incoming layer.
  const sharedItems = [gameItem("a", "Alpha"), gameItem("b", "Beta")].map((item, index) => ({
    ...item,
    game: {
      ...item.game,
      image: "assets/shared-shot.png",
      imageTitle: `assets/${index}-bg.webp`,
    },
  }));
  const env2 = createEnvironment();
  let view2 = null;
  view2 = createView(env2, {
    onStep(direction) {
      view2.render(snapshot({
        items: sharedItems,
        transition: "move",
        direction,
        selectedIndex: 1,
        selectedKey: "b",
      }));
      return true;
    },
  });
  view2.render(snapshot({ items: sharedItems, selectedIndex: 0, selectedKey: "a" }));
  env2.fire(env2.shot, "load");
  env2.sentence.querySelector(".title-viewport").clientWidth = 400;
  env2.sentence.querySelector(".title-viewport").clientHeight = 400;
  const sharedButton = env2.sentence.querySelector(".title-slot.is-current").querySelector("button");
  env2.pointer(sharedButton, "pointerdown", 100, 300);
  env2.advance(10);
  env2.pointer(sharedButton, "pointermove", 100, 200);
  assert.equal(env2.shot.style.transform, "translate3d(0, -1.500%, 0)");
  env2.animations.length = 0;
  env2.pointer(sharedButton, "pointerup", 100, 200);
  assert.ok(env2.animations.some((a) => a.target === env2.shot), "same-image commit animates fallback back to rest");
  assert.equal(env2.shotNext.hidden, true);
  assert.equal(env2.shotNext.classList.contains("is-pending"), false);
  await env2.finishAnimations();
  assert.equal(env2.shot.hidden, false);
  assert.equal(env2.shot.style.transform || "", "");
  assert.equal(env2.shotNext.hidden, true);
  assert.equal(env2.shot.classList.contains("is-motion"), false);
  view.destroy();
  view2.destroy();
})();

// 15. Direction-0 scene/monitor swaps are instant cuts with no WAAPI animations even when images load later.
{
  const env = createEnvironment();
  const view = createView(env);
  view.render(snapshot());
  env.fire(env.sceneImgB, "load");
  env.fire(env.shot, "load");
  env.animations.length = 0;
  view.render(snapshot({
    level: "search",
    transition: "search",
    direction: 0,
    isSearch: true,
    searching: true,
    query: "beta",
    selectedIndex: 1,
    selectedKey: "b",
    wheel: { level: "game", path: "/search", items: ITEMS, platformId: "mame", platformLabel: "Arcade / MAME" },
  }));
  env.fire(env.sceneImgA, "load");
  env.fire(env.shotNext, "load");
  assert.equal(env.animations.length, 0, "direction 0 load callbacks trigger no animations");
  assert.equal(env.sceneImgA.classList.contains("is-active"), true);
  assert.equal(env.sceneImgA.classList.contains("is-motion"), false);
  assert.equal(env.sceneImgA.style.opacity || "", "");
  assert.equal(env.sceneImgA.style.transform || "", "");
  assert.equal(env.sceneImgB.hidden, true);
  assert.equal(env.shotNext.hidden, false);
  assert.equal(env.shotNext.classList.contains("is-pending"), false);
  assert.equal(env.shot.hidden, true);
  assert.equal(env.monitor.classList.contains("is-missing"), false);
  view.destroy();
}

// 16. Title length class change starts the height tween from prior font metrics, not the new ones.
{
  const env = createEnvironment();
  const view = createView(env);
  const longTitle = "Alpha Extremely Long Wrapping Title For Height Measurement";
  const items = [gameItem("a", longTitle), gameItem("b", "Beta"), gameItem("c", "Gamma")];
  view.render(snapshot({ items, selectedIndex: 0, selectedKey: "a" }));
  const viewport = env.sentence.querySelector(".title-viewport");
  const nextSlot = env.sentence.querySelector(".title-slot.is-next");
  viewport.offsetHeight = 300;
  nextSlot.offsetHeight = 120;
  const originalSetAttribute = env.stage.setAttribute.bind(env.stage);
  let sawTitleClass = null;
  env.stage.setAttribute = (name, value) => {
    originalSetAttribute(name, value);
    if (name === "data-title-length" && value === "short") {
      sawTitleClass = env.stage.getAttribute("data-title-length");
      viewport.offsetHeight = 120; // simulate CSS font-size shrinking old content immediately
    }
  };
  env.animations.length = 0;
  view.render(snapshot({ items, transition: "move", direction: 1, selectedIndex: 1, selectedKey: "b" }));
  assert.equal(sawTitleClass, "short");
  const heightAnim = env.animations.find((a) => a.target === viewport && a.frames.some((f) => f.height));
  assert.ok(heightAnim, "height tween created when title-length changes");
  assert.equal(heightAnim.frames[0].height, "300px", "starts at prior geometry");
  assert.equal(heightAnim.frames[1].height, "120px", "ends at measured new geometry");
  view.destroy();
}

// 17. Pending primary loads survive scrub snapback, and commit hands off without corrupting listeners.
await (async () => {
  const env = createEnvironment();
  const view = createView(env);
  view.render(snapshot());
  const scenePrimary = env.sceneImgB.src;
  assert.ok(scenePrimary.includes("a-bg"));
  assert.equal(env.shot.classList.contains("is-pending"), true);
  const sceneHandler = env.sceneImgB.onload;
  env.sentence.querySelector(".title-viewport").clientWidth = 400;
  env.sentence.querySelector(".title-viewport").clientHeight = 400;
  const button = env.sentence.querySelector(".title-slot.is-current").querySelector("button");
  env.pointer(button, "pointerdown", 100, 300);
  env.advance(10);
  env.pointer(button, "pointermove", 100, 100);
  assert.equal(env.sceneImgB.src, scenePrimary, "scrub skipped preview while primary scene load pending");
  assert.equal(env.sceneImgB.onload, sceneHandler, "primary scene listeners untouched");
  assert.equal(env.shotNext.classList.contains("is-pending"), false, "scrub skipped monitor preview while primary pending");
  env.pointer(button, "pointercancel", 100, 100, { cancelable: false });
  assert.ok(env.animations.some((a) => a.target === env.sceneImgB || a.target === env.sceneImgA), "fallback offset animates back");
  await env.finishAnimations();
  assert.equal(env.sceneImgB.src, scenePrimary, "primary scene request preserved after snapback");
  assert.equal(env.sceneImgB.onload, sceneHandler);
  env.fire(env.sceneImgB, "load");
  assert.equal(env.sceneImgB.classList.contains("is-active"), true, "deferred primary scene load still completes");
  env.fire(env.shot, "load");
  assert.equal(env.shot.hidden, false);
  assert.ok(env.shot.src.includes("a-shot"));
  assert.equal(env.shot.classList.contains("is-pending"), false);

  // Ready-preview path: cancel cleans preview layers and keeps active images.
  env.pointer(button, "pointerdown", 100, 300);
  env.advance(10);
  env.pointer(button, "pointermove", 100, 100);
  const sceneActiveBefore = env.sceneImgB;
  const previewScene = env.sceneImgA;
  const previewShot = env.shotNext;
  assert.ok(previewScene.src.includes("b-bg"));
  assert.ok(previewShot.src.includes("b-shot"));
  assert.equal(previewShot.classList.contains("is-pending"), true);
  env.animations.length = 0;
  env.pointer(button, "pointercancel", 100, 100, { cancelable: false });
  assert.ok(env.animations.some((a) => a.target === sceneActiveBefore), "unready preview snapback animates active scene");
  assert.ok(env.animations.some((a) => a.target === env.shot), "unready preview snapback animates active monitor");
  await env.finishAnimations();
  assert.equal(sceneActiveBefore.classList.contains("is-active"), true);
  assert.equal(previewScene.hidden, true);
  assert.equal(previewShot.hidden, true);
  assert.equal(previewShot.classList.contains("is-pending"), false);
  view.destroy();

  // Commit while previews are still pending: primary load starts fresh, active offset releases smoothly.
  const env2 = createEnvironment();
  let view2 = null;
  let commit = 0;
  view2 = createView(env2, {
    onStep(direction) {
      commit += 1;
      view2.render(snapshot({ transition: "move", direction, selectedIndex: 1, selectedKey: "b" }));
      return true;
    },
  });
  view2.render(snapshot());
  env2.fire(env2.sceneImgB, "load");
  env2.fire(env2.shot, "load");
  env2.sentence.querySelector(".title-viewport").clientWidth = 400;
  env2.sentence.querySelector(".title-viewport").clientHeight = 400;
  const commitButton = env2.sentence.querySelector(".title-slot.is-current").querySelector("button");
  env2.pointer(commitButton, "pointerdown", 100, 300);
  env2.advance(10);
  env2.pointer(commitButton, "pointermove", 100, 150);
  // Preview files have started but not loaded; commit now.
  env2.animations.length = 0;
  env2.pointer(commitButton, "pointerup", 100, 150);
  assert.equal(commit, 1);
  assert.ok(env2.sceneImgA.src.includes("b-bg"), "primary load restarted on clean layer for target");
  assert.ok(env2.shotNext.src.includes("b-shot"));
  assert.equal(env2.shotNext.classList.contains("is-pending"), true);
  assert.ok(env2.animations.some((a) => a.target === env2.sceneImgB), "scene fallback release animates while target loads");
  assert.ok(env2.animations.some((a) => a.target === env2.shot), "monitor fallback release animates while target loads");
  env2.fire(env2.sceneImgA, "load");
  env2.fire(env2.shotNext, "load");
  await env2.finishAnimations();
  await env2.finishAnimations();
  assert.equal(env2.sceneImgA.classList.contains("is-active"), true);
  assert.equal(env2.shotNext.hidden, false);
  assert.ok(env2.shotNext.src.includes("b-shot"));
  assert.equal(env2.shot.hidden, true);
  assert.equal(env2.sceneImgA.style.opacity || "", "");
  assert.equal(env2.sceneImgA.style.transform || "", "");
  view2.destroy();
})();

// 18. Scene keyframes rest on scale 1 and cleanup clears inline styles before removing motion guards.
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
  for (const anim of [outgoing, incoming]) {
    assert.ok(!anim.frames[0].transform.includes("1.04"), "start frame does not pop scale");
    assert.ok(!anim.frames[anim.frames.length - 1].transform.includes("1.04"), "end frame does not pop scale");
    const mid = anim.frames.find((frame) => frame.offset === 0.5);
    assert.ok(mid && mid.transform.includes("scale(1.04"), "overscan happens mid-motion only");
  }
  assert.ok(outgoing.frames[0].transform.includes("scale(1.0000)"));
  assert.ok(incoming.frames[incoming.frames.length - 1].transform.includes("scale(1.0000)"));
  const cleanupOps = [];
  const originalRemove = env.sceneImgA.classList.remove.bind(env.sceneImgA.classList);
  env.sceneImgA.classList.remove = (...names) => {
    if (names.includes("is-motion")) {
      cleanupOps.push({ opacity: env.sceneImgA.style.opacity || "", transform: env.sceneImgA.style.transform || "" });
    }
    return originalRemove(...names);
  };
  await env.finishAnimations();
  assert.ok(cleanupOps.length >= 1);
  assert.equal(cleanupOps[0].opacity, "", "inline opacity cleared before motion class removal");
  assert.equal(cleanupOps[0].transform, "", "inline transform cleared before motion class removal");
  view.destroy();
})();

// 19. Single-layer monitor fallback keeps current shot visible while loading next.
{
  const env = createEnvironment();
  env.shotNext.parentNode.removeChild(env.shotNext);
  const view = createView(env);
  view.render(snapshot());
  env.fire(env.shot, "load");
  assert.equal(env.shot.hidden, false);
  assert.ok(env.shot.src.includes("a-shot"));
  view.render(snapshot({ transition: "move", direction: 1, selectedIndex: 1, selectedKey: "b" }));
  assert.equal(env.shot.hidden, false, "current shot stays visible while replacement loads");
  assert.equal(env.shot.classList.contains("is-pending"), false);
  assert.ok(env.shot.src.includes("b-shot"));
  env.fire(env.shot, "load");
  assert.equal(env.shot.hidden, false);
  assert.ok(env.shot.src.includes("b-shot"));
  assert.equal(env.monitor.classList.contains("is-missing"), false);
  view.destroy();
}

// 20. Focus on replaced title button is restored; same-context refresh never steals another focus.
{
  const env = createEnvironment();
  const view = createView(env);
  view.render(snapshot());
  const firstButton = env.sentence.querySelector(".title-slot.is-current").querySelector("button");
  firstButton.focus();
  assert.equal(env.document.activeElement, firstButton);
  view.render(snapshot({ transition: "move", direction: 1, selectedIndex: 1, selectedKey: "b" }));
  await env.finishAnimations();
  const nextButton = env.sentence.querySelector(".title-slot.is-current").querySelector("button");
  assert.equal(env.document.activeElement, nextButton, "focus follows new title button after settle");
  assert.equal(nextButton.textContent, "Beta");
  nextButton.focus();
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
  const searchButton = env.sentence.querySelector(".title-slot.is-current").querySelector("button");
  assert.equal(env.document.activeElement, searchButton, "direction-0 replacement restores focus immediately");
  view.destroy();
}

// 21. Cached monitor load registers no stale cleanup; scrub monitor previews still start.
await (async () => {
  const env = createEnvironment();
  env.shot.complete = true;
  env.shot.naturalWidth = 100;
  env.shotNext.complete = true;
  env.shotNext.naturalWidth = 100;
  const view = createView(env);
  view.render(snapshot());
  assert.equal(env.shot.hidden, false, "cached initial monitor load completed synchronously");
  assert.ok(env.shot.src.includes("a-shot"));
  assert.equal(env.shot.classList.contains("is-pending"), false);
  env.sentence.querySelector(".title-viewport").clientWidth = 400;
  env.sentence.querySelector(".title-viewport").clientHeight = 400;
  const button = env.sentence.querySelector(".title-slot.is-current").querySelector("button");
  env.pointer(button, "pointerdown", 100, 300);
  env.advance(10);
  env.pointer(button, "pointermove", 100, 100);
  assert.equal(env.shotNext.classList.contains("is-pending"), false, "cached preview resolved synchronously");
  assert.equal(env.shotNext.hidden, false, "monitor preview visible despite cached initial load");
  assert.equal(env.shot.style.transform, "translate3d(0, -50.000%, 0)");
  assert.equal(env.shotNext.style.transform, "translate3d(0, 50.000%, 0)");
  env.pointer(button, "pointercancel", 100, 100, { cancelable: false });
  await env.finishAnimations();
  view.destroy();
})();

// 22. Cached preview reentrancy: flipping swipe direction never queues stale progress or recurses.
{
  const env = createEnvironment();
  for (const node of [env.sceneImgA, env.sceneImgB, env.shot, env.shotNext]) {
    node.complete = true;
    node.naturalWidth = 100;
  }
  const view = createView(env);
  view.render(snapshot());
  env.sentence.querySelector(".title-viewport").clientWidth = 400;
  env.sentence.querySelector(".title-viewport").clientHeight = 400;
  const button = env.sentence.querySelector(".title-slot.is-current").querySelector("button");
  env.pointer(button, "pointerdown", 100, 300);
  env.advance(10);
  assert.doesNotThrow(() => env.pointer(button, "pointermove", 100, 100));
  assert.equal(env.sentence.querySelector(".title-track").style.transform, "translate3d(0, -50.0000%, 0)");
  assert.ok(env.sceneImgA.src.includes("b-bg"));
  assert.ok(env.shotNext.src.includes("b-shot"));
  assert.doesNotThrow(() => env.pointer(button, "pointermove", 100, 500));
  assert.equal(env.sentence.querySelector(".title-track").style.transform, "translate3d(0, 50.0000%, 0)");
  assert.ok(env.sceneImgA.src.includes("c-bg"), "opposite direction preview loaded cleanly");
  assert.ok(env.shotNext.src.includes("c-shot"), "opposite direction monitor preview loaded cleanly");
  assert.equal(env.sceneImgA.style.opacity, "0.5", "scene preview positioned for previous");
  assert.equal(env.shot.style.transform, "translate3d(0, 50.000%, 0)");
  assert.equal(env.shotNext.style.transform, "translate3d(0, -50.000%, 0)");
  // Flip back to next direction again; cached sync callbacks must not recurse.
  assert.doesNotThrow(() => env.pointer(button, "pointermove", 100, 100));
  assert.equal(env.sentence.querySelector(".title-track").style.transform, "translate3d(0, -50.0000%, 0)");
  view.destroy();
}

// 23. Preview load finishing during snapback must not reveal incoming layers or start visuals.
await (async () => {
  const env = createEnvironment();
  const view = createView(env);
  view.render(snapshot());
  env.fire(env.sceneImgB, "load");
  env.fire(env.shot, "load");
  env.sentence.querySelector(".title-viewport").clientWidth = 400;
  env.sentence.querySelector(".title-viewport").clientHeight = 400;
  const button = env.sentence.querySelector(".title-slot.is-current").querySelector("button");
  env.pointer(button, "pointerdown", 100, 300);
  env.advance(220);
  env.pointer(button, "pointermove", 100, 260);
  assert.ok(env.sceneImgA.src.includes("b-bg"));
  assert.ok(env.shotNext.src.includes("b-shot"));
  assert.equal(env.shotNext.classList.contains("is-pending"), true);
  env.animations.length = 0;
  env.pointer(button, "pointerup", 100, 260);
  assert.ok(env.animations.length >= 3, "snapback animations running");
  const animCount = env.animations.length;
  const frontTransform = env.shot.style.transform;
  env.fire(env.sceneImgA, "load");
  env.fire(env.shotNext, "load");
  assert.equal(env.animations.length, animCount, "preview load during snapback starts no new animations");
  assert.equal(env.sceneImgA.hidden, true, "incoming scene stays hidden during snapback");
  assert.equal(env.sceneImgA.style.opacity || "", "");
  assert.equal(env.sceneImgA.style.transform || "", "");
  assert.equal(env.shotNext.hidden, true, "incoming monitor stays hidden during snapback");
  assert.equal(env.shotNext.classList.contains("is-pending"), false);
  assert.equal(env.shotNext.style.transform || "", "");
  assert.equal(env.shot.hidden, false);
  assert.equal(env.shot.style.transform, frontTransform, "active monitor snapback state untouched");
  assert.equal(env.sceneImgB.classList.contains("is-active"), true);
  await env.finishAnimations();
  assert.equal(env.sentence.querySelector(".title-slot.is-current").textContent, "Alpha");
  assert.equal(env.sceneImgB.classList.contains("is-active"), true);
  assert.equal(env.sceneImgA.hidden, true);
  assert.equal(env.shot.hidden, false);
  assert.equal(env.shotNext.hidden, true);
  assert.equal(env.shot.style.transform || "", "");
  view.destroy();
})();

// 24. Scene fallback overscan is monotonic and covers full drag/release start; snapback ends at rest.
await (async () => {
  const env = createEnvironment();
  const view = createView(env);
  view.render(snapshot());
  env.fire(env.sceneImgB, "load");
  env.fire(env.shot, "load");
  env.sentence.querySelector(".title-viewport").clientWidth = 400;
  env.sentence.querySelector(".title-viewport").clientHeight = 400;
  const button = env.sentence.querySelector(".title-slot.is-current").querySelector("button");
  env.pointer(button, "pointerdown", 100, 300);
  env.advance(10);
  env.pointer(button, "pointermove", 100, -100);
  const fullStyle = env.sceneImgB.style.transform;
  assert.ok(fullStyle.includes("translate3d(0, -2.000%, 0)"));
  const scaleMatch = /scale\(([0-9.]+)\)/.exec(fullStyle);
  assert.ok(scaleMatch, "fallback has explicit scale");
  assert.ok(Number(scaleMatch[1]) >= 1.04, `fallback full-drag scale ${scaleMatch[1]} covers full translation`);
  env.animations.length = 0;
  env.pointer(button, "pointercancel", 100, -100, { cancelable: false });
  const sceneSnap = env.animations.find((a) => a.target === env.sceneImgB);
  assert.ok(sceneSnap, "active scene snapback animation exists");
  const frames = sceneSnap.frames;
  assert.ok(frames[0].transform.includes("scale(1.0450)"), "release starts from full overscan");
  assert.ok(frames[frames.length - 1].transform.includes("scale(1)"), "release ends at rest scale");
  const mid = frames.find((frame) => frame.offset === 0.5);
  assert.ok(mid && mid.transform.includes("scale(1.0225)"), "overscan decreases monotonically with pan");
  await env.finishAnimations();
  assert.equal(env.sceneImgB.style.transform || "", "");
  view.destroy();
})();

// 25. Low-frame-rate letter roll keeps overlay until incoming animation actually completes.
await (async () => {
  const env = createEnvironment();
  const view = createView(env);
  const letters = [letterItem("A"), letterItem("B"), letterItem("C")];
  view.render(snapshot({ level: "letter", items: letters, selectedIndex: 0, selectedKey: "A", transition: "init" }));
  view.render(snapshot({ level: "letter", items: letters, selectedIndex: 1, selectedKey: "B", transition: "move", direction: 1 }));
  // Switch timer is delayed to t=160 (instead of 90) under a low frame budget.
  env.advance(160);
  assert.equal(env.sentence.querySelector(".letter-intro-sentence").textContent, "B");
  // Past the old fixed 200ms cleanup deadline, overlay must remain while incoming animation runs.
  env.advance(100);
  assert.ok(env.sentence.querySelector(".letter-intro-overlay"), "roll overlay not removed early by fixed timer");
  await env.finishAnimations();
  assert.equal(env.sentence.querySelector(".letter-intro-overlay"), null, "roll cleans up when incoming animation completes");
  view.destroy();
})();

// 26. Scene loads/previews clear responsive srcset/sizes so game art is not shadowed by stale hero srcset.
await (async () => {
  const env = createEnvironment();
  assert.ok(env.sceneImgA.srcset.includes("arcade-hero-960"), "initial optimized hero srcset present before reuse");
  assert.equal(env.sceneImgA.sizes, "100vw");
  let rawSceneASrc = env.sceneImgA.src;
  env.sceneImgA.complete = true;
  env.sceneImgA.naturalWidth = 389;
  Object.defineProperty(env.sceneImgA, "src", {
    configurable: true,
    get() { return rawSceneASrc; },
    set(value) {
      rawSceneASrc = String(value);
      // Model Chromium: with srcset still present, currentSrc/complete stay on the hero;
      // once srcset is cleared, assigning src makes the new image pending.
      if (env.sceneImgA.srcset) {
        env.sceneImgA.complete = true;
        env.sceneImgA.naturalWidth = 389;
      } else {
        env.sceneImgA.complete = false;
        env.sceneImgA.naturalWidth = 0;
      }
    },
  });
  function effectiveSceneSrc(img) {
    const candidates = (img.srcset || "").trim();
    if (candidates) return candidates.split(",")[0].trim().split(/\s+/)[0];
    return img.src || img.getAttribute("src") || "";
  }
  env.sceneImgB.setAttribute("srcset", "assets/arcade-hero-960.webp 960w");
  env.sceneImgB.setAttribute("sizes", "50vw");
  env.sceneImgB.srcset = "assets/arcade-hero-960.webp 960w";
  env.sceneImgB.sizes = "50vw";
  const view = createView(env);
  view.render(snapshot());
  assert.ok(env.sceneImgB.src.includes("a-bg"));
  assert.equal(env.sceneImgB.getAttribute("srcset"), null, "primary scene load clears srcset");
  assert.equal(env.sceneImgB.getAttribute("sizes"), null, "primary scene load clears sizes");
  env.fire(env.sceneImgB, "load");
  assert.equal(env.sceneImgB.classList.contains("is-active"), true);
  env.sentence.querySelector(".title-viewport").clientWidth = 400;
  env.sentence.querySelector(".title-viewport").clientHeight = 400;
  const button = env.sentence.querySelector(".title-slot.is-current").querySelector("button");
  env.pointer(button, "pointerdown", 100, 300);
  env.advance(10);
  env.pointer(button, "pointermove", 100, 100);
  assert.ok(env.sceneImgA.src.includes("b-bg"));
  assert.equal(env.sceneImgA.getAttribute("srcset"), null, "srcset cleared before assigning preview src");
  assert.equal(env.sceneImgA.getAttribute("sizes"), null, "sizes cleared before assigning preview src");
  assert.equal(env.sceneImgA.srcset, "");
  assert.equal(env.sceneImgA.sizes, "");
  assert.ok(effectiveSceneSrc(env.sceneImgA).includes("b-bg"), "effective preview source is game art, not hero candidate");
  assert.equal(env.sceneImgA.complete, false, "cleared responsive image loads as pending, not stale hero");
  assert.equal(env.sceneImgB.style.opacity, "1", "pending preview uses active fallback, not stale ready hero");
  assert.equal(env.sceneImgA.style.opacity || "", "", "unready preview stays unpositioned");
  env.fire(env.sceneImgA, "load");
  assert.equal(env.sceneImgB.style.opacity, "0.5", "loaded preview starts crossfade at current progress");
  assert.equal(env.sceneImgA.style.opacity, "0.5");
  env.pointer(button, "pointercancel", 100, 100, { cancelable: false });
  await env.finishAnimations();
  view.destroy();

  // Return/fallback to hero clears stale responsive attributes on whatever layer receives it.
  const env2 = createEnvironment();
  env2.sceneImgA.setAttribute("srcset", "assets/arcade-hero-960.webp 960w");
  env2.sceneImgA.setAttribute("sizes", "100vw");
  env2.sceneImgA.srcset = "assets/arcade-hero-960.webp 960w";
  env2.sceneImgA.sizes = "100vw";
  const view2 = createView(env2);
  view2.render(snapshot());
  env2.fire(env2.sceneImgB, "load");
  // Force a hero/fallback assignment onto layer A by making the next game's candidates fail to hero.
  const heroOnly = [gameItem("a", "Alpha"), gameItem("b", "Beta", "assets/arcade-hero.webp")];
  heroOnly[1].game.imageTitle = "assets/arcade-hero.webp";
  view2.render(snapshot({ items: heroOnly, transition: "move", direction: 1, selectedIndex: 1, selectedKey: "b" }));
  // Preview layer is A (the layer holding stale srcset); clear must happen before hero/fallback src assignment.
  env2.sentence.querySelector(".title-viewport").clientWidth = 400;
  env2.sentence.querySelector(".title-viewport").clientHeight = 400;
  const button2 = env2.sentence.querySelector(".title-slot.is-current").querySelector("button");
  env2.pointer(button2, "pointerdown", 100, 300);
  env2.advance(10);
  env2.pointer(button2, "pointermove", 100, 200);
  assert.equal(env2.sceneImgA.getAttribute("srcset"), null, "fallback/hero reuse also clears srcset");
  assert.equal(env2.sceneImgA.getAttribute("sizes"), null);
  assert.ok(env2.sceneImgA.src.includes("arcade-hero.webp"));
  env2.pointer(button2, "pointercancel", 100, 200, { cancelable: false });
  await env2.finishAnimations();
  view2.destroy();
})();

// 27. Horizontal swipes hop without scrolling options; vertical rail window centers the selected option.
await (async () => {
  const env = createEnvironment();
  const hops = [];
  const steps = [];
  const view = createView(env, {
    onStep(direction) { steps.push(direction); return true; },
    onHop(direction) { hops.push(direction); return true; },
  });
  view.render(snapshot());
  const viewport = env.sentence.querySelector(".title-viewport");
  viewport.clientWidth = 400;
  viewport.clientHeight = 400;
  env.pointer(env.stage, "pointerdown", 100, 300);
  env.advance(10);
  env.pointer(env.stage, "pointermove", 350, 300);
  env.pointer(env.stage, "pointerup", 350, 300);
  assert.deepEqual(hops, [-1], "right swipe hops previous");
  assert.deepEqual(steps, [], "horizontal swipe never steps selection");
  env.pointer(env.stage, "pointerdown", 350, 300);
  env.advance(10);
  env.pointer(env.stage, "pointermove", 50, 300);
  env.pointer(env.stage, "pointerup", 50, 300);
  assert.deepEqual(hops, [-1, 1], "left swipe hops next");
  assert.deepEqual(steps, [], "horizontal swipe still never calls onStep");
  view.destroy();

  const railEnv = createEnvironment();
  const selected = [];
  const railView = createView(railEnv, { onSelect: (key) => selected.push(key) });
  const eightLetters = ["A", "B", "C", "D", "E", "F", "G", "H"].map((key) => letterItem(key));
  railView.render(snapshot({
    level: "letter",
    items: eightLetters,
    selectedIndex: 0,
    selectedKey: "A",
    wheel: { level: "letter", path: "/mame", items: eightLetters, platformId: "mame", platformLabel: "Arcade / MAME" },
  }));
  assert.equal(railEnv.rail.getAttribute("role"), "listbox");
  assert.equal(railEnv.rail.getAttribute("aria-orientation"), "vertical");
  const buttons = railEnv.rail.querySelectorAll(".rail-item");
  assert.equal(buttons.length, 5, "windowed rail shows five options");
  assert.deepEqual(buttons.map((b) => b.getAttribute("data-key")), ["G", "H", "A", "B", "C"]);
  assert.ok(buttons[2].classList.contains("is-selected"));
  assert.equal(buttons[2].getAttribute("aria-selected"), "true");
  assert.equal(buttons[2].getAttribute("aria-posinset"), "1");
  assert.equal(buttons[2].getAttribute("aria-setsize"), "8");
  buttons[4].click();
  assert.deepEqual(selected, ["C"], "tapping a vertical option selects its key");

  const fiveLetters = ["A", "B", "C", "D", "E"].map((key) => letterItem(key));
  railView.render(snapshot({
    level: "letter",
    items: fiveLetters,
    selectedIndex: 0,
    selectedKey: "A",
    wheel: { level: "letter", path: "/mame", items: fiveLetters, platformId: "mame", platformLabel: "Arcade / MAME" },
  }));
  const fiveButtons = railEnv.rail.querySelectorAll(".rail-item");
  assert.deepEqual(fiveButtons.map((b) => b.getAttribute("data-key")), ["D", "E", "A", "B", "C"]);
  assert.ok(fiveButtons[2].classList.contains("is-selected"), "five-item list is centered like longer lists");

  const threeLetters = ["A", "B", "C"].map((key) => letterItem(key));
  railView.render(snapshot({
    level: "letter",
    items: threeLetters,
    selectedIndex: 0,
    selectedKey: "A",
    wheel: { level: "letter", path: "/mame", items: threeLetters, platformId: "mame", platformLabel: "Arcade / MAME" },
  }));
  assert.equal(railEnv.rail.children.length, 5, "short lists keep the same five-slot height");
  assert.ok(railEnv.rail.children[0].classList.contains("rail-spacer"));
  assert.ok(railEnv.rail.children[4].classList.contains("rail-spacer"));
  const shortButtons = railEnv.rail.querySelectorAll(".rail-item");
  assert.deepEqual(shortButtons.map((b) => b.getAttribute("data-key")), ["C", "A", "B"]);
  assert.ok(shortButtons[1].classList.contains("is-selected"), "short list keeps the selected option centered");
  railView.destroy();

  const focusEnv = createEnvironment();
  const focusView = createView(focusEnv);
  const focusLetters = [letterItem("A"), letterItem("B"), letterItem("C")];
  const focusSnap = (selectedIndex) => snapshot({
    level: "letter",
    transition: "move",
    direction: 1,
    items: focusLetters,
    selectedIndex,
    selectedKey: focusLetters[selectedIndex].key,
    wheel: { level: "letter", path: "/mame", items: focusLetters, platformId: "mame", platformLabel: "Arcade / MAME" },
  });
  focusView.render(focusSnap(0));
  const focusedOption = focusEnv.rail.querySelector(".rail-item.is-selected");
  focusedOption.focus();
  assert.equal(focusEnv.document.activeElement, focusedOption);
  focusView.render(focusSnap(1));
  const nextOption = focusEnv.rail.querySelector(".rail-item.is-selected");
  assert.equal(focusEnv.document.activeElement, nextOption, "focus follows the selected option across a rail rebuild");
  assert.equal(nextOption.getAttribute("data-key"), "B");
  focusView.destroy();
})();

console.log("stage-motion tests passed");
