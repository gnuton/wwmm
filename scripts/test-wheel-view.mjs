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
const { visibleSlotCount, computeMetrics, shortestStep, layoutPositions, selectionTransition } = geometry;

assert.equal(WheelView.POOL_SIZE, 11);
assert.equal(geometry.poolSize, 11);
assert.equal(typeof WheelView.createWheelView, "function");
assert.equal(typeof selectionTransition, "function");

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

console.log("wheel-view tests passed");
