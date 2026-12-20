import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const wheelViewSource = readFileSync(new URL("../wheel-view.js", import.meta.url), "utf8");

function loadWheelView() {
  const module = { exports: {} };
  const fakeWindow = {};
  new Function("module", "window", wheelViewSource)(module, fakeWindow);
  assert.equal(fakeWindow.WheelView, module.exports, "window.WheelView and module.exports must match");
  assert.equal(typeof module.exports.createWheelView, "function");
  assert.equal(typeof module.exports.geometry, "object");

  const browserWindow = {};
  new Function("module", "window", wheelViewSource)(undefined, browserWindow);
  assert.equal(typeof browserWindow.WheelView.createWheelView, "function", "browser global must work without module");

  const bareModule = { exports: {} };
  new Function("module", wheelViewSource)(bareModule);
  assert.equal(typeof bareModule.exports.createWheelView, "function", "module.exports must work without window");
  assert.equal(typeof bareModule.exports.geometry.computeMetrics, "function");
  assert.equal(
    bareModule.exports.geometry.computeMetrics(430).step,
    module.exports.geometry.computeMetrics(430).step,
  );
  return module.exports;
}

const WheelView = loadWheelView();
const geometry = WheelView.geometry;
const { visibleSlotCount, computeMetrics, shortestStep, layoutPositions, selectionTransition, streams } = geometry;

assert.equal(WheelView.POOL_SIZE, 11);
assert.equal(geometry.poolSize, 11);
assert.equal(typeof WheelView.createWheelView, "function");
assert.equal(typeof selectionTransition, "function");
assert.equal(typeof streams, "function");

// 1. Visible slot counts are odd and change at the documented height thresholds.
{
  assert.equal(visibleSlotCount(0), 3);
  assert.equal(visibleSlotCount(120), 3);
  assert.equal(visibleSlotCount(199.9), 3);
  assert.equal(visibleSlotCount(200), 5);
  assert.equal(visibleSlotCount(299.9), 5);
  assert.equal(visibleSlotCount(300), 7);
  assert.equal(visibleSlotCount(429.9), 7);
  assert.equal(visibleSlotCount(430), 9);
  assert.equal(visibleSlotCount(640), 9);
  assert.equal(visibleSlotCount(2000), 9);
  for (const value of [undefined, null, NaN, Infinity, -Infinity, -50, "nope"]) {
    const slots = visibleSlotCount(value);
    assert.ok(slots === 3 || slots === 5 || slots === 7 || slots === 9, `odd slot count for ${String(value)}`);
    assert.equal(slots % 2, 1);
  }
}

// 2. Metrics keep a positive, clamped step and account for stage padding.
{
  for (const height of [0, 50, 120, 150, 199.9, 200, 299.9, 300, 429, 430, 520, 640, 900, 2000]) {
    const metrics = computeMetrics(height);
    assert.equal(metrics.visibleCount, visibleSlotCount(height));
    assert.equal(metrics.visibleCount % 2, 1);
    assert.ok(Number.isFinite(metrics.step));
    assert.ok(metrics.step >= 34 && metrics.step <= 64, `step in range for ${height}`);
    assert.ok(metrics.paddingY >= 0);
    assert.ok(metrics.availableHeight >= 0);
    assert.equal(metrics.availableHeight, Math.max(0, metrics.height - metrics.paddingY));
    assert.equal(metrics.radius, (metrics.visibleCount - 1) / 2);
    assert.equal(metrics.windowSpan, metrics.radius + 1);
  }
  assert.equal(computeMetrics(0).height, 0);
  assert.equal(computeMetrics(0).step, 34);
  assert.equal(computeMetrics(50).step, 34);
  assert.equal(computeMetrics(150).visibleCount, 3);
  assert.equal(computeMetrics(200).visibleCount, 5);
  assert.ok(computeMetrics(150).step >= 34 && computeMetrics(150).step <= 64);
  assert.equal(computeMetrics(2000).step, 64);
  assert.ok(computeMetrics(430).step > 34 && computeMetrics(430).step < 64);
  assert.ok(computeMetrics(430).step > computeMetrics(430, 60).step, "larger padding leaves less room");
  assert.ok(computeMetrics(520).step > computeMetrics(300).step);
  assert.ok(computeMetrics(640).step > computeMetrics(520).step);
}

// 3. shortestStep handles wrap, no-ops, N=1, N=2 ties and fractional positions.
{
  assert.equal(shortestStep(4, 0, 5), 1, "last -> first is one forward step");
  assert.equal(shortestStep(0, 4, 5), -1, "first -> last is one backward step");
  assert.equal(shortestStep(2, 2, 5), 0, "no-op is zero");
  assert.equal(shortestStep(0, 0, 5), 0);
  assert.equal(shortestStep(5, 0, 5), 0);
  assert.equal(shortestStep(0, 1, 5), 1);
  assert.equal(shortestStep(1, 0, 5), -1);
  assert.equal(shortestStep(0, 2, 5), 2);
  assert.equal(shortestStep(0, 3, 5), -2);
  assert.equal(shortestStep(5, 1, 5), 1);
  assert.equal(shortestStep(9, 10, 5), 1);
  assert.equal(shortestStep(0, 6, 9), -3);
  assert.equal(shortestStep(0, 5, 9), -4);
  assert.equal(shortestStep(3, 0, 9), -3);
  assert.equal(shortestStep(0, 1, 1), 0);
  assert.equal(shortestStep(0, 0, 1), 0);
  assert.equal(shortestStep(4.5, 0, 1), 0);
  assert.equal(shortestStep(0, 1, 0), 0);
  assert.equal(shortestStep(0, 1, -3), 0);
  assert.ok(Math.abs(shortestStep(4.4, 0, 5) - 0.6) < 1e-9);
  assert.ok(Math.abs(shortestStep(4.6, 0, 5) - 0.4) < 1e-9);
  assert.ok(Math.abs(shortestStep(0.25, 1, 5) - 0.75) < 1e-9);
  assert.equal(Math.abs(shortestStep(0, 1, 2)), 1);
  assert.equal(Math.abs(shortestStep(1, 0, 2)), 1);
}

function checkLayoutShape(count, current, visibleCount) {
  const slots = layoutPositions(count, current, visibleCount);
  assert.ok(Array.isArray(slots));
  assert.ok(slots.length <= WheelView.POOL_SIZE, `layout must fit pool for ${count}/${visibleCount}`);
  const seen = new Set();
  for (const slot of slots) {
    assert.ok(Number.isInteger(slot.index), "index is an integer");
    assert.ok(slot.index >= 0 && slot.index < count, `index ${slot.index} within 0..${count - 1}`);
    assert.ok(!seen.has(slot.index), `duplicate index ${slot.index}`);
    seen.add(slot.index);
    assert.ok(Number.isFinite(slot.position), "position is finite");
  }
  return slots;
}

// 3b. selectionTransition: small wheels snap and step, large wheels stream.
{
  for (let count = 1; count <= 11; count += 1) {
    const decision = selectionTransition(count, 0, 0);
    assert.equal(decision.snap, true, `small count ${count} snaps`);
    assert.equal(decision.small, true);
    assert.equal(decision.delta, 0);
    assert.equal(decision.className, null);
  }
  for (const count of [12, 27, 250]) {
    const decision = selectionTransition(count, 0, 1);
    assert.equal(decision.snap, false, `large count ${count} streams`);
    assert.equal(decision.small, false);
    assert.equal(decision.className, null);
  }

  assert.deepEqual(selectionTransition(2, 0, 1), {
    snap: true, small: true, delta: 1, className: "is-step-up",
  });
  assert.deepEqual(selectionTransition(2, 1, 0), {
    snap: true, small: true, delta: 1, className: "is-step-up",
  });
  assert.deepEqual(selectionTransition(3, 0, 1), {
    snap: true, small: true, delta: 1, className: "is-step-up",
  });
  assert.deepEqual(selectionTransition(3, 2, 0), {
    snap: true, small: true, delta: 1, className: "is-step-up",
  });
  assert.deepEqual(selectionTransition(3, 0, 2), {
    snap: true, small: true, delta: -1, className: "is-step-down",
  });
  assert.deepEqual(selectionTransition(3, 1, 0), {
    snap: true, small: true, delta: -1, className: "is-step-down",
  });
  assert.deepEqual(selectionTransition(7, 1, 1), {
    snap: true, small: true, delta: 0, className: null,
  });
  assert.deepEqual(selectionTransition(11, 10, 0), {
    snap: true, small: true, delta: 1, className: "is-step-up",
  });
  assert.deepEqual(selectionTransition(11, 0, 10), {
    snap: true, small: true, delta: -1, className: "is-step-down",
  });
  assert.deepEqual(selectionTransition(12, 11, 0), {
    snap: false, small: false, delta: 1, className: null,
  });

  // Jumps of more than one item on small wheels fall back to lateral fade.
  assert.deepEqual(selectionTransition(9, 0, 4), {
    snap: true, small: true, delta: 4, className: "is-enter-lateral",
  });
  assert.deepEqual(selectionTransition(4, 0, 2), {
    snap: true, small: true, delta: 2, className: "is-enter-lateral",
  });
  assert.deepEqual(selectionTransition(1, 0, 0), {
    snap: true, small: true, delta: 0, className: null,
  });
  assert.deepEqual(selectionTransition(0, 0, 0), {
    snap: true, small: false, delta: 0, className: null,
  });
}

// 3c. streams gates large-wheel animation and drag following.
{
  for (let count = -1; count <= WheelView.POOL_SIZE; count += 1) {
    assert.equal(streams(count), false, `count ${count} must not stream`);
  }
  for (const count of [WheelView.POOL_SIZE + 1, 27, 250]) {
    assert.equal(streams(count), true, `count ${count} streams`);
  }
  for (const value of [undefined, null, NaN, Infinity, -Infinity, "12"]) {
    assert.equal(streams(value), false, `invalid count ${String(value)} does not stream`);
  }
}

// 4. layoutPositions handles empty and small wheels without duplicates.
{
  assert.deepEqual(layoutPositions(0, 0, 9), []);
  assert.deepEqual(layoutPositions(-3, 0, 5), []);
  assert.deepEqual(checkLayoutShape(1, 0, 9), [{ index: 0, position: 0 }]);
  assert.deepEqual(checkLayoutShape(1, 7.25, 5), [{ index: 0, position: 0 }]);
  assert.deepEqual(checkLayoutShape(1, -3.5, 7), [{ index: 0, position: 0 }]);

  for (const count of [2, 3, 7, 9]) {
    for (const current of [0, 1, 2.35, count - 1, count, count + 2.4]) {
      const slots = checkLayoutShape(count, current, 9);
      assert.equal(slots.length, count, `every item appears once for count ${count}`);
      assert.equal(new Set(slots.map((slot) => slot.position)).size, count, "positions are unique");
    }
    for (let selected = 0; selected < count; selected += 1) {
      const slots = checkLayoutShape(count, selected, 9);
      const center = slots.find((slot) => slot.index === selected);
      assert.ok(center, `selected index ${selected} present`);
      assert.equal(center.position, 0, "selected item settles at position 0");
    }
  }
  {
    const slots = checkLayoutShape(3, 0, 9);
    const byIndex = new Map(slots.map((slot) => [slot.index, slot.position]));
    assert.equal(byIndex.get(0), 0);
    assert.equal(byIndex.get(1), 1);
    assert.equal(byIndex.get(2), -1);
  }
  {
    const wrapped = checkLayoutShape(7, 7, 9);
    const center = wrapped.find((slot) => slot.index === 0);
    assert.equal(center.position, 0, "wrapped current maps back to item 0");
  }
}

// 5. layoutPositions handles large wheels with a bounded, unique virtual window.
{
  for (const visibleCount of [3, 5, 7, 9]) {
    const radius = (visibleCount - 1) / 2;
    const span = radius + 1;
    const slots = checkLayoutShape(27, 5, visibleCount);
    assert.equal(slots.length, 2 * span + 1);
    const positions = slots.map((slot) => slot.position);
    assert.equal(Math.min(...positions), -span);
    assert.equal(Math.max(...positions), span);
    const center = slots.find((slot) => slot.index === 5);
    assert.ok(center);
    assert.equal(center.position, 0);
  }
  {
    const slots = checkLayoutShape(27, 26, 9);
    assert.equal(slots.length, 11);
    const byIndex = new Map(slots.map((slot) => [slot.index, slot.position]));
    assert.equal(byIndex.get(26), 0);
    assert.equal(byIndex.get(0), 1);
    assert.equal(byIndex.get(25), -1);
    assert.ok(byIndex.has(4));
    assert.ok(byIndex.has(21));
  }
  {
    assert.equal(checkLayoutShape(12, 0.4, 9).length, 11);
    assert.equal(checkLayoutShape(12, 0.6, 9).length, 11);
    assert.equal(checkLayoutShape(12, 11.5, 9).length, 11);
    assert.equal(checkLayoutShape(11, 3.25, 9).length, 11, "pool-sized wheel shows every item once");
    const poolWheel = checkLayoutShape(11, 3.25, 9);
    assert.equal(new Set(poolWheel.map((slot) => slot.index)).size, 11);
  }
  {
    const at40 = checkLayoutShape(27, 5.4, 9);
    const at60 = checkLayoutShape(27, 5.6, 9);
    const map40 = new Map(at40.map((slot) => [slot.index, slot.position]));
    const map60 = new Map(at60.map((slot) => [slot.index, slot.position]));
    let common = 0;
    for (let index = 0; index < 27; index += 1) {
      if (!map40.has(index) || !map60.has(index)) continue;
      common += 1;
      const diff = map60.get(index) - map40.get(index);
      assert.ok(Math.abs(diff + 0.2) < 1e-9, `slot ${index} moves smoothly: ${diff}`);
    }
    assert.ok(common >= 9, "fractional frames share most of their window");
  }
  {
    const atWrap40 = checkLayoutShape(27, 26.4, 9);
    const atWrap60 = checkLayoutShape(27, 26.6, 9);
    const map40 = new Map(atWrap40.map((slot) => [slot.index, slot.position]));
    const map60 = new Map(atWrap60.map((slot) => [slot.index, slot.position]));
    let common = 0;
    for (const [index, position40] of map40) {
      if (!map60.has(index)) continue;
      common += 1;
      const diff = map60.get(index) - position40;
      assert.ok(Math.abs(diff + 0.2) < 1e-9, `wrapped slot ${index} moves smoothly: ${diff}`);
    }
    assert.ok(common >= 9);
  }
}

function createFakeDom(options = {}) {
  const paddingY = options.paddingY !== undefined ? options.paddingY : 12;
  const created = [];
  let now = 0;
  const rafQueue = new Map();
  let nextRafId = 0;
  const cancelledFrames = [];
  const timers = new Map();
  let nextTimerId = 0;
  const windowListeners = new Map();

  function addListener(map, type, handler) {
    if (typeof handler !== "function") return;
    const key = String(type);
    let list = map.get(key);
    if (!list) {
      list = [];
      map.set(key, list);
    }
    list.push(handler);
  }

  function removeListener(map, type, handler) {
    const list = map.get(String(type));
    if (!list) return;
    const index = list.indexOf(handler);
    if (index >= 0) list.splice(index, 1);
  }

  function createFakeElement(tagName) {
    const attributes = new Map();
    const listeners = new Map();
    const children = [];
    const classes = new Set();
    const style = {};
    const classList = {
      add(...names) {
        for (const name of names) {
          if (name !== undefined && name !== null && String(name) !== "") classes.add(String(name));
        }
      },
      remove(...names) {
        for (const name of names) classes.delete(String(name));
      },
      contains(name) {
        return classes.has(String(name));
      },
      toggle(name, force) {
        const key = String(name);
        if (force === undefined) {
          if (classes.has(key)) {
            classes.delete(key);
            return false;
          }
          classes.add(key);
          return true;
        }
        if (force) {
          classes.add(key);
          return true;
        }
        classes.delete(key);
        return false;
      },
    };
    const element = {
      nodeType: 1,
      tagName: String(tagName).toUpperCase(),
      ownerDocument: null,
      parentNode: null,
      children,
      style,
      classList,
      hidden: false,
      textContent: "",
      id: "",
      type: "",
      clientHeight: 0,
      offsetWidth: 320,
      focusCount: 0,
      pointerCaptured: false,
      get className() {
        return Array.from(classes).join(" ");
      },
      set className(value) {
        classes.clear();
        for (const token of String(value || "").split(/\s+/)) {
          if (token) classes.add(token);
        }
      },
      setAttribute(name, value) {
        const key = String(name);
        attributes.set(key, String(value));
        if (key === "id") element.id = String(value);
      },
      getAttribute(name) {
        const key = String(name);
        return attributes.has(key) ? attributes.get(key) : null;
      },
      removeAttribute(name) {
        const key = String(name);
        attributes.delete(key);
        if (key === "id") element.id = "";
      },
      hasAttribute(name) {
        return attributes.has(String(name));
      },
      appendChild(child) {
        if (!child) return child;
        if (child.parentNode && typeof child.parentNode.removeChild === "function") {
          child.parentNode.removeChild(child);
        }
        child.parentNode = element;
        children.push(child);
        return child;
      },
      removeChild(child) {
        const index = children.indexOf(child);
        if (index >= 0) {
          children.splice(index, 1);
          child.parentNode = null;
        }
        return child;
      },
      addEventListener(type, handler) {
        addListener(listeners, type, handler);
      },
      removeEventListener(type, handler) {
        removeListener(listeners, type, handler);
      },
      dispatchEvent(event) {
        const evt = event && typeof event === "object" ? event : { type: String(event) };
        if (!evt.type) evt.type = "event";
        if (!evt.target) evt.target = element;
        if (!evt.currentTarget) evt.currentTarget = element;
        if (typeof evt.preventDefault !== "function") {
          evt.preventDefault = function preventDefault() {
            evt.defaultPrevented = true;
          };
        }
        const list = listeners.get(String(evt.type));
        if (list) {
          for (const handler of list.slice()) handler.call(element, evt);
        }
        return evt.defaultPrevented !== true;
      },
      click() {
        const event = {
          type: "click",
          target: element,
          currentTarget: element,
          preventDefault() {
            this.defaultPrevented = true;
          },
        };
        element.dispatchEvent(event);
        return event;
      },
      focus() {
        element.focusCount += 1;
        if (element.ownerDocument) element.ownerDocument.activeElement = element;
      },
      blur() {
        if (element.ownerDocument && element.ownerDocument.activeElement === element) {
          element.ownerDocument.activeElement = null;
        }
      },
      setPointerCapture() {
        element.pointerCaptured = true;
      },
      releasePointerCapture() {
        element.pointerCaptured = false;
      },
      getBoundingClientRect() {
        return {
          width: element.offsetWidth,
          height: element.clientHeight,
          top: 0,
          left: 0,
          right: element.offsetWidth,
          bottom: element.clientHeight,
          x: 0,
          y: 0,
        };
      },
      listenerCount(type) {
        if (type !== undefined) {
          const list = listeners.get(String(type));
          return list ? list.length : 0;
        }
        let total = 0;
        for (const list of listeners.values()) total += list.length;
        return total;
      },
    };
    return element;
  }

  const doc = {
    activeElement: null,
    createdElements: created,
    createElement(tagName) {
      const element = createFakeElement(tagName);
      element.ownerDocument = doc;
      created.push(element);
      return element;
    },
  };

  const win = {
    document: doc,
    performance: { now: () => now },
    requestAnimationFrame(callback) {
      const id = ++nextRafId;
      rafQueue.set(id, callback);
      return id;
    },
    cancelAnimationFrame(id) {
      rafQueue.delete(id);
      cancelledFrames.push(id);
    },
    setTimeout(callback) {
      const id = ++nextTimerId;
      timers.set(id, callback);
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    getComputedStyle() {
      return { paddingTop: `${paddingY}px`, paddingBottom: "0px" };
    },
    addEventListener(type, handler) {
      addListener(windowListeners, type, handler);
    },
    removeEventListener(type, handler) {
      removeListener(windowListeners, type, handler);
    },
  };

  const stage = doc.createElement("div");
  stage.clientHeight = options.height !== undefined ? options.height : 150;
  stage.offsetWidth = 320;

  function createView(callbacks = {}) {
    const module = { exports: {} };
    new Function("module", "window", "document", wheelViewSource)(module, win, doc);
    assert.equal(win.WheelView, module.exports, "window.WheelView matches module.exports in DOM harness");
    return module.exports.createWheelView({ stage, ...callbacks });
  }

  return {
    doc,
    win,
    stage,
    created,
    rafQueue,
    cancelledFrames,
    timers,
    windowListeners,
    createView,
    optionNodes() {
      return stage.children.filter((node) => node.tagName === "BUTTON" && node.classList.contains("wheel-item"));
    },
    pendingFrames() {
      return rafQueue.size;
    },
    runAllFrames(maxFrames = 1000) {
      let frames = 0;
      while (rafQueue.size > 0 && frames < maxFrames) {
        const first = rafQueue.entries().next();
        if (first.done) break;
        const [id, callback] = first.value;
        rafQueue.delete(id);
        now += 16.7;
        callback(now);
        frames += 1;
      }
      assert.equal(rafQueue.size, 0, `animation should settle within ${maxFrames} frames`);
      return frames;
    },
  };
}

// 6. Interaction coverage with a compact fake DOM harness.
{
  const items3 = [
    { key: "a", label: "Alpha", meta: "one", kind: "category" },
    { key: "b", label: "Beta", meta: "two", kind: "game" },
    { key: "c", label: "Gamma", meta: "", kind: "game" },
  ];
  const makeSnapshot = (items, selectedIndex, extra = {}) => ({
    items,
    selectedIndex,
    wheelPath: "/root",
    level: "root",
    wheel: { title: "Test wheel", eyebrow: "Menu" },
    ...extra,
  });

  const env = createFakeDom({ height: 150 });
  const activated = [];
  const selectedKeys = [];
  const stepCalls = [];
  const view = env.createView({
    onActivate: () => activated.push(true),
    onSelect: (key) => selectedKeys.push(key),
    onStep: (steps) => stepCalls.push(steps),
  });
  const stage = env.stage;
  const byKey = (key) => env.optionNodes().find((node) => node.getAttribute("data-key") === key);

  view.render(makeSnapshot(items3, 0));
  const pool = env.optionNodes();
  assert.equal(pool.length, WheelView.POOL_SIZE, "pooled option buttons are attached");
  assert.equal(
    env.created.filter((element) => element.tagName === "BUTTON").length,
    WheelView.POOL_SIZE,
    "pooled option buttons are created",
  );
  const visible = pool.filter((node) => !node.hidden);
  assert.equal(visible.length, 3);
  for (const node of visible) {
    const key = node.getAttribute("data-key");
    const index = items3.findIndex((item) => item.key === key);
    assert.ok(index >= 0, `rendered option ${key} maps to an item`);
    assert.equal(node.getAttribute("aria-posinset"), String(index + 1));
    assert.equal(node.getAttribute("aria-setsize"), String(items3.length));
    assert.equal(node.getAttribute("aria-hidden"), null, "visible option is not aria-hidden");
  }
  for (const node of pool) {
    if (!node.hidden) continue;
    assert.equal(node.getAttribute("aria-hidden"), "true");
    assert.equal(node.getAttribute("aria-selected"), "false");
    assert.equal(node.getAttribute("aria-posinset"), null);
    assert.equal(node.getAttribute("aria-setsize"), null);
  }
  const nodeA = byKey("a");
  const nodeB = byKey("b");
  const nodeC = byKey("c");
  assert.ok(nodeA && nodeB && nodeC);
  assert.equal(nodeA.getAttribute("aria-selected"), "true");
  assert.ok(nodeA.classList.contains("is-selected"));
  assert.equal(nodeB.getAttribute("aria-selected"), "false");
  assert.equal(nodeC.getAttribute("aria-selected"), "false");
  assert.equal(stage.getAttribute("aria-activedescendant"), nodeA.id);
  assert.equal(stage.getAttribute("data-selected-key"), "a");
  assert.equal(stage.getAttribute("aria-label"), "Menu — Test wheel");

  // Tap/click semantics: selected activates, another option selects its key.
  nodeA.click();
  assert.equal(activated.length, 1);
  assert.equal(selectedKeys.length, 0);
  nodeB.click();
  assert.deepEqual(selectedKeys, ["b"]);
  assert.ok(stage.focusCount >= 2, "clicks focus the stage");

  // aria-setsize/posinset updates even when content/signature is reused.
  const items4 = items3.concat([{ key: "d", label: "Delta", meta: "", kind: "game" }]);
  view.render(makeSnapshot(items4, 0));
  const visible4 = env.optionNodes().filter((node) => !node.hidden);
  assert.equal(visible4.length, 4);
  for (const node of visible4) {
    const index = items4.findIndex((item) => item.key === node.getAttribute("data-key"));
    assert.equal(node.getAttribute("aria-posinset"), String(index + 1));
    assert.equal(node.getAttribute("aria-setsize"), "4", "aria-setsize updates when total grows");
  }
  view.render(makeSnapshot(items3, 0));
  for (const node of env.optionNodes().filter((node) => !node.hidden)) {
    assert.equal(node.getAttribute("aria-setsize"), "3", "aria-setsize updates when total shrinks");
  }

  // Small-wheel drag: track gesture, never apply fractional layout, commit steps.
  const metrics = geometry.computeMetrics(stage.clientHeight, 12);
  const step = metrics.step;
  assert.ok(step > 0);
  const pointerEvent = (type, clientY, pointerId = 7) => ({
    type,
    pointerId,
    isPrimary: true,
    pointerType: "touch",
    clientX: 100,
    clientY,
    button: 0,
    cancelable: true,
    target: stage,
    preventDefault() {
      this.defaultPrevented = true;
    },
  });
  const visualSnapshot = () => env.optionNodes().map((node) => ({
    key: node.getAttribute("data-key"),
    transform: node.style.transform,
    opacity: node.style.opacity,
    selected: node.getAttribute("aria-selected"),
    ariaHidden: node.getAttribute("aria-hidden"),
    nodeHidden: node.hidden,
  }));

  const beforeDrag = visualSnapshot();
  stage.dispatchEvent(pointerEvent("pointerdown", 200));
  const moveUp = pointerEvent("pointermove", 200 - step * 1.1);
  stage.dispatchEvent(moveUp);
  assert.equal(moveUp.defaultPrevented, true, "drag move prevents default after threshold");
  assert.ok(stage.classList.contains("is-dragging"));
  assert.deepEqual(visualSnapshot(), beforeDrag, "small-wheel transforms stay unchanged during drag move");
  assert.deepEqual(stepCalls, [], "small wheel does not step until pointerup");
  assert.equal(env.pendingFrames(), 0, "small-wheel drag schedules no rAF");
  stage.dispatchEvent(pointerEvent("pointerup", 200 - step * 1.1));
  assert.deepEqual(stepCalls, [1]);
  assert.ok(!stage.classList.contains("is-dragging"));
  assert.deepEqual(visualSnapshot(), beforeDrag, "small wheel stays snapped when no render responds");
  assert.equal(env.pendingFrames(), 0);

  // A controller response renders snapped selection and plays the step class.
  view.render(makeSnapshot(items3, 1));
  const renderedB = byKey("b");
  const renderedA = byKey("a");
  assert.equal(renderedB.getAttribute("aria-selected"), "true");
  assert.equal(renderedB.getAttribute("aria-hidden"), null);
  assert.ok(renderedB.classList.contains("is-selected"));
  assert.ok(renderedB.style.transform.includes("calc(-50% + 0.00px)"), "selected item settles centered");
  assert.equal(renderedA.getAttribute("aria-selected"), "false");
  assert.ok(!renderedA.classList.contains("is-selected"));
  assert.equal(stage.getAttribute("aria-activedescendant"), renderedB.id);
  assert.equal(stage.getAttribute("data-selected-key"), "b");
  assert.ok(stage.classList.contains("is-step-up"), "small-wheel selection plays snap step transition");

  const beforeDragDown = visualSnapshot();
  stage.dispatchEvent(pointerEvent("pointerdown", 200));
  stage.dispatchEvent(pointerEvent("pointermove", 200 + step * 1.1));
  assert.deepEqual(visualSnapshot(), beforeDragDown, "small-wheel down drag keeps snapped layout");
  stage.dispatchEvent(pointerEvent("pointerup", 200 + step * 1.1));
  assert.deepEqual(stepCalls, [1, -1]);
  assert.deepEqual(visualSnapshot(), beforeDragDown);

  stage.dispatchEvent(pointerEvent("pointerdown", 200));
  stage.dispatchEvent(pointerEvent("pointermove", 200 - step * 1.1));
  assert.ok(stage.classList.contains("is-dragging"));
  stage.dispatchEvent(pointerEvent("pointercancel", 200 - step * 1.1));
  assert.ok(!stage.classList.contains("is-dragging"));
  assert.deepEqual(stepCalls, [1, -1], "pointercancel does not commit a step");
  assert.deepEqual(visualSnapshot(), beforeDragDown, "pointercancel leaves the wheel snapped");

  view.render(makeSnapshot(items3, 0));
  assert.ok(stage.classList.contains("is-step-down"), "returning selection plays step-down class");
  assert.equal(stage.getAttribute("data-selected-key"), "a");

  // Destroy removes listeners/nodes, clears timers and ignores later renders.
  assert.ok(stage.listenerCount() > 0);
  view.destroy();
  assert.equal(stage.listenerCount(), 0, "destroy removes stage listeners");
  assert.equal(stage.children.length, 0, "destroy detaches pooled nodes");
  assert.equal(env.pendingFrames(), 0);
  assert.equal(env.timers.size, 0, "destroy clears pending click-suppression timer");
  assert.equal(env.windowListeners.get("resize") ? env.windowListeners.get("resize").length : 0, 0);
  assert.equal(stage.getAttribute("aria-activedescendant"), null);
  assert.equal(stage.getAttribute("data-selected-key"), null);
  assert.doesNotThrow(() => view.render(makeSnapshot(items3, 1)));
  assert.equal(stage.children.length, 0, "render after destroy is a no-op");
  assert.doesNotThrow(() => view.destroy());
}

// 6b. Opacity/focus accessibility on a small wheel and reuse after clear.
{
  const env = createFakeDom({ height: 150 });
  const view = env.createView();
  const items9 = Array.from({ length: 9 }, (_, index) => ({
    key: `k${index}`,
    label: `Item ${index}`,
    meta: "",
    kind: "game",
  }));
  const makeSnapshot = (items, selectedIndex) => ({
    items,
    selectedIndex,
    wheelPath: "/nine",
    level: "root",
    wheel: { title: "Nine" },
  });
  view.render(makeSnapshot(items9, 0));
  const rendered = env.optionNodes().filter((node) => !node.hidden);
  assert.equal(rendered.length, 9);
  let fadedCount = 0;
  for (const node of rendered) {
    const key = node.getAttribute("data-key");
    const index = items9.findIndex((item) => item.key === key);
    const opacity = Number.parseFloat(node.style.opacity);
    assert.ok(Number.isFinite(opacity));
    assert.equal(node.getAttribute("aria-posinset"), String(index + 1));
    assert.equal(node.getAttribute("aria-setsize"), "9");
    if (opacity < 0.05) {
      fadedCount += 1;
      assert.equal(node.getAttribute("aria-hidden"), "true", "faded option is hidden from a11y tree");
      assert.equal(node.getAttribute("aria-selected"), "false");
      assert.notEqual(env.stage.getAttribute("aria-activedescendant"), node.id);
    } else {
      assert.equal(node.getAttribute("aria-hidden"), null, "visible option is exposed");
    }
  }
  assert.ok(fadedCount > 0, "outer small-wheel slots fade below the interactivity threshold");
  const node0 = env.optionNodes().find((node) => node.getAttribute("data-key") === "k0");
  assert.equal(node0.getAttribute("aria-selected"), "true");
  assert.equal(env.stage.getAttribute("aria-activedescendant"), node0.id);

  view.render(makeSnapshot(items9, 3));
  const node3 = env.optionNodes().find((node) => node.getAttribute("data-key") === "k3");
  const oldNode0 = env.optionNodes().find((node) => node.getAttribute("data-key") === "k0");
  assert.ok(Number.parseFloat(oldNode0.style.opacity) < 0.05);
  assert.equal(oldNode0.getAttribute("aria-selected"), "false");
  assert.equal(oldNode0.getAttribute("aria-hidden"), "true");
  assert.equal(node3.getAttribute("aria-selected"), "true");
  assert.equal(node3.getAttribute("aria-hidden"), null);
  assert.equal(env.stage.getAttribute("aria-activedescendant"), node3.id);
  assert.equal(env.stage.getAttribute("data-selected-key"), "k3");

  // Clearing removes stage selection references cleanly; later reuse works.
  view.render(makeSnapshot([], -1));
  assert.equal(env.stage.children.length, 0);
  assert.equal(env.stage.getAttribute("aria-activedescendant"), null);
  assert.equal(env.stage.getAttribute("data-selected-key"), null);
  view.render(makeSnapshot(items9, 1));
  const reused1 = env.optionNodes().find((node) => node.getAttribute("data-key") === "k1");
  assert.equal(reused1.getAttribute("aria-selected"), "true");
  assert.equal(reused1.getAttribute("aria-hidden"), null);
  assert.equal(env.stage.getAttribute("aria-activedescendant"), reused1.id);
  assert.equal(env.stage.getAttribute("data-selected-key"), "k1");
  view.destroy();
}

// 6c. Large-wheel streaming keeps offscreen selected items out of a11y until centered.
{
  const env = createFakeDom({ height: 200 });
  const view = env.createView();
  const items12 = Array.from({ length: 12 }, (_, index) => ({
    key: `g${index}`,
    label: `Game ${index}`,
    meta: "",
    kind: "game",
  }));
  const renderGames = (selectedIndex) => view.render({
    items: items12,
    selectedIndex,
    wheelPath: "/games",
    level: "root",
    wheel: { title: "Games" },
  });
  renderGames(0);
  assert.ok(env.optionNodes().some((node) => node.getAttribute("data-key") === "g3"));
  renderGames(3);
  assert.ok(env.pendingFrames() > 0, "large-wheel selection streams through rAF");
  const streamingNode3 = env.optionNodes().find((node) => node.getAttribute("data-key") === "g3");
  assert.ok(streamingNode3 && !streamingNode3.hidden);
  assert.ok(Number.parseFloat(streamingNode3.style.opacity) < 0.05, "selected target starts offscreen");
  assert.equal(streamingNode3.getAttribute("aria-hidden"), "true");
  assert.equal(streamingNode3.getAttribute("aria-selected"), "false", "offscreen selected option is not aria-selected");
  assert.equal(env.stage.getAttribute("aria-activedescendant"), null, "offscreen selected option is not active");
  assert.equal(env.stage.getAttribute("data-selected-key"), "g3", "stage data-selected-key stays on target");

  const frames = env.runAllFrames();
  assert.ok(frames > 0);
  const settledNode3 = env.optionNodes().find((node) => node.getAttribute("data-key") === "g3");
  assert.equal(settledNode3, streamingNode3, "streaming reuses the same pooled node");
  assert.equal(settledNode3.getAttribute("aria-hidden"), null);
  assert.equal(settledNode3.getAttribute("aria-selected"), "true", "settled selected option becomes aria-selected");
  assert.ok(settledNode3.classList.contains("is-selected"));
  assert.equal(env.stage.getAttribute("aria-activedescendant"), settledNode3.id);
  assert.equal(env.stage.getAttribute("data-selected-key"), "g3");

  renderGames(6);
  assert.ok(env.pendingFrames() > 0);
  const cancelledBefore = env.cancelledFrames.length;
  assert.ok(env.stage.listenerCount() > 0);
  view.destroy();
  assert.equal(env.pendingFrames(), 0, "destroy cancels pending rAF");
  assert.ok(env.cancelledFrames.length > cancelledBefore, "destroy calls cancelAnimationFrame");
  assert.equal(env.stage.listenerCount(), 0);
  assert.equal(env.stage.children.length, 0);
  assert.equal(env.stage.getAttribute("aria-activedescendant"), null);
  assert.equal(env.stage.getAttribute("data-selected-key"), null);
  assert.doesNotThrow(() => renderGames(9));
  assert.equal(env.stage.children.length, 0, "render after destroy is a no-op");
  assert.equal(env.pendingFrames(), 0);
}

console.log("wheel-view tests passed");
