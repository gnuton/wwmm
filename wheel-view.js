(() => {
  "use strict";

  // Maximum number of pooled option nodes. The widest visible window is
  // 9 slots (radius 4) plus one fading slot on each edge (11 total).
  const POOL_SIZE = 11;

  const ENTER_CLASSES = ["is-enter-push", "is-enter-pop", "is-enter-lateral"];
  const STEP_CLASSES = ["is-step-up", "is-step-down"];
  const STAGE_ANIMATION_CLASSES = ENTER_CLASSES.concat(STEP_CLASSES);

  // Geometry constants. `step` is the vertical distance between neighbouring
  // wheel items in pixels; vertical padding is reserved inside the stage so
  // the first/last visible items have breathing room.
  const DEFAULT_PADDING_Y = 12;
  const MIN_STEP = 34;
  const MAX_STEP = 64;

  const DRAG_THRESHOLD_PX = 6;
  const WHEEL_STEP_THRESHOLD_PX = 40;
  const WHEEL_STEP_MAX = 3;
  const WHEEL_LINE_HEIGHT_PX = 16;

  const ANIMATION_TAU_MS = 48;
  const SNAP_EPSILON = 0.003;
  const MAX_FRAME_DT_MS = 64;
  const INTERACTIVE_OPACITY_THRESHOLD = 0.05;

  let viewCounter = 0;

  function clampNumber(value, min, max) {
    if (!Number.isFinite(value)) return min;
    return Math.min(max, Math.max(min, value));
  }

  /**
   * Number of item slots in the circular window for a stage height.
   * Always odd: 9 slots at >= 430px, 7 at >= 300px, 5 at >= 200px,
   * otherwise 3 for very short stages.
   */
  function visibleSlotCount(height) {
    const h = Number.isFinite(height) ? height : 0;
    if (h >= 430) return 9;
    if (h >= 300) return 7;
    if (h >= 200) return 5;
    return 3;
  }

  /**
   * Layout metrics for a stage viewport.
   *
   * Returns:
   *   height         finite viewport height in px (0 when unknown)
   *   paddingY       vertical stage padding reserved, in px
   *   availableHeight height minus vertical padding, >= 0
   *   visibleCount   odd slot count (3, 5, 7 or 9)
   *   step           vertical distance between adjacent items, 34..64 px
   *   radius         (visibleCount - 1) / 2
   *   windowSpan     radius + 1; |position| at/above this is fully faded
   */
  function computeMetrics(height, paddingY) {
    const h = Number.isFinite(height) && height > 0 ? height : 0;
    const pad = Number.isFinite(paddingY) && paddingY >= 0 ? paddingY : DEFAULT_PADDING_Y;
    const visibleCount = visibleSlotCount(h);
    const availableHeight = Math.max(0, h - pad);
    let step = availableHeight / visibleCount;
    if (!Number.isFinite(step) || step <= 0) step = MIN_STEP;
    step = Math.min(MAX_STEP, Math.max(MIN_STEP, step));
    const radius = (visibleCount - 1) / 2;
    return {
      height: h,
      paddingY: pad,
      availableHeight,
      visibleCount,
      step,
      radius,
      windowSpan: radius + 1,
    };
  }

  /**
   * Shortest signed offset from `from` to `to` on a ring of `count` items.
   * Result is in (-count/2, count/2]; exact half-way deltas are positive.
   * Works with fractional `from` (moving animation position) and unwrapped
   * coordinates. Returns 0 for count <= 1 or non-finite inputs.
   */
  function shortestStep(from, to, count) {
    const n = Number.isFinite(count) ? Math.floor(count) : 0;
    if (n <= 1) return 0;
    if (!Number.isFinite(from) || !Number.isFinite(to)) return 0;
    let delta = (to - from) % n;
    if (delta < 0) delta += n;
    if (delta > n / 2) delta -= n;
    if (Object.is(delta, -0)) delta = 0;
    return delta;
  }

  /**
   * True when a wheel has more items than the pooled option-node count.
   * Streaming renders and finger-following drag animation are only valid for
   * such large wheels; small wheels always render settled integer positions.
   */
  function streams(count) {
    const n = Number.isFinite(count) ? Math.floor(count) : 0;
    return n > POOL_SIZE;
  }

  function normalizeVisibleCount(value) {
    if (!Number.isFinite(value)) return 9;
    const count = Math.floor(value);
    if (count <= 3) return 3;
    if (count <= 5) return 5;
    if (count <= 7) return 7;
    return 9;
  }

  /**
   * Positions for the item nodes visible around `current`.
   * Each entry is { index, position }:
   *   index    item index in [0, count), unique within the result
   *   position signed slot offset from the centre (item y = position * step)
   *
   * Small wheels (count <= POOL_SIZE) include every item exactly once at its
   * nearest wrapped position around `current`, so items are never duplicated.
   * Small-wheel results are intended for settled integer positions only:
   * fractional `current` can jump across the seam at the antipode (for example
   * N=2 or N=3), so small wheels must never stream or follow drag fractions.
   * Use `streams(count)` to gate streaming/finger-following behavior.
   * Render uses small-wheel layouts only at snapped integer selected indices
   * (no streaming rAF); selection changes snap and play a stage step class.
   * Large wheels return a virtual window around round(current) spanning at
   * least +/- (radius + 1) slots, mapped modulo count; this is used for the
   * streaming animation around the unwrapped `current` / `target`.
   * At an integer `current` the item at position 0 is index current mod count.
   */
  function layoutPositions(count, current, visibleCount) {
    const n = Number.isFinite(count) ? Math.floor(count) : 0;
    if (n <= 0) return [];
    const cur = Number.isFinite(current) ? current : 0;
    const windowCount = normalizeVisibleCount(visibleCount);
    const radius = (windowCount - 1) / 2;

    if (n <= POOL_SIZE) {
      const out = [];
      for (let index = 0; index < n; index += 1) {
        let position = shortestStep(cur, index, n);
        if (Object.is(position, -0)) position = 0;
        out.push({ index, position });
      }
      return out;
    }

    const anchor = Math.round(cur);
    const span = radius + 1;
    const out = [];
    for (let offset = -span; offset <= span; offset += 1) {
      const unwrapped = anchor + offset;
      const index = ((unwrapped % n) + n) % n;
      let position = shortestStep(cur, index, n);
      if (Object.is(position, -0)) position = 0;
      out.push({ index, position });
    }
    return out;
  }

  function itemKeyString(item) {
    if (!item || typeof item !== "object") return "";
    if (typeof item.key === "string") return item.key;
    if (item.key === null || item.key === undefined) return "";
    return String(item.key);
  }

  function itemLabelString(item) {
    if (!item || typeof item !== "object") return "";
    const value = item.label !== undefined && item.label !== null ? item.label : item.title;
    if (value === null || value === undefined) return "";
    return String(value);
  }

  function itemMetaString(item) {
    if (!item || typeof item !== "object") return "";
    const value = item.meta;
    if (value === null || value === undefined) return "";
    return String(value);
  }

  function itemKindString(item) {
    if (!item || typeof item !== "object") return "";
    return typeof item.kind === "string" ? item.kind : "";
  }

  function sameItemKeys(a, b) {
    if (a === b) return true;
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let index = 0; index < a.length; index += 1) {
      if (itemKeyString(a[index]) !== itemKeyString(b[index])) return false;
    }
    return true;
  }

  function sameItemContent(a, b) {
    if (a === b) return true;
    if (itemKeyString(a) !== itemKeyString(b)) return false;
    if (itemKindString(a) !== itemKindString(b)) return false;
    if (itemLabelString(a) !== itemLabelString(b)) return false;
    if (itemMetaString(a) !== itemMetaString(b)) return false;
    return true;
  }

  function sameItemList(a, b) {
    if (a === b) return true;
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let index = 0; index < a.length; index += 1) {
      if (!sameItemContent(a[index], b[index])) return false;
    }
    return true;
  }

  function optionAriaLabel(kind, label, meta) {
    const name = label || "Untitled";
    if (kind === "category") {
      return meta ? `${name}, category, ${meta}` : `${name}, category`;
    }
    if (kind === "game") {
      return meta ? `${name}, game, ${meta}` : `${name}, game`;
    }
    return meta ? `${name}, ${meta}` : name;
  }

  function enterClassForTransition(transition) {
    if (transition === "push" || transition === "search") return "is-enter-push";
    if (transition === "pop" || transition === "back") return "is-enter-pop";
    if (transition === "lateral" || transition === "search-exit") return "is-enter-lateral";
    return null;
  }

  /**
   * Render-time selection decision for a wheel of `count` items.
   *
   * Returns { snap, small, delta, className }:
   *   snap       true for small wheels (count <= POOL_SIZE): render must set
   *              current = target = selectedIndex and skip streaming rAF;
   *              false for large wheels, which keep streaming animation
   *   small      true when 1 <= count <= POOL_SIZE
   *   delta      shortestStep(previousIndex, nextIndex, count) (0 for count<=1
   *              or non-finite indices)
   *   className  stage animation class for small-wheel selection changes:
   *              "is-step-up" for delta > 0, "is-step-down" for delta < 0,
   *              "is-enter-lateral" for jumps of more than one item
   *              (ambiguous direction / large crossfade), otherwise null
   */
  function selectionTransition(count, previousIndex, nextIndex) {
    const n = Number.isFinite(count) ? Math.floor(count) : 0;
    if (n <= 0) return { snap: true, small: false, delta: 0, className: null };
    const small = !streams(n);
    const delta = n > 1 && Number.isFinite(previousIndex) && Number.isFinite(nextIndex)
      ? shortestStep(previousIndex, nextIndex, n)
      : 0;
    if (!small) return { snap: false, small: false, delta, className: null };
    if (n <= 1 || delta === 0) return { snap: true, small: true, delta: 0, className: null };
    if (Math.abs(delta) > 1) {
      return { snap: true, small: true, delta, className: "is-enter-lateral" };
    }
    return {
      snap: true,
      small: true,
      delta,
      className: delta > 0 ? "is-step-up" : "is-step-down",
    };
  }

  function resolveStageLabel(snapshot, wheel) {
    const eyebrowRaw = wheel && typeof wheel.eyebrow === "string" && wheel.eyebrow.trim() !== ""
      ? wheel.eyebrow.trim()
      : (snapshot && typeof snapshot.eyebrow === "string" && snapshot.eyebrow.trim() !== "" ? snapshot.eyebrow.trim() : "");
    const titleRaw = wheel && typeof wheel.title === "string" && wheel.title.trim() !== ""
      ? wheel.title.trim()
      : (snapshot && typeof snapshot.title === "string" && snapshot.title.trim() !== "" ? snapshot.title.trim() : "");
    if (eyebrowRaw && titleRaw && eyebrowRaw !== titleRaw) return `${eyebrowRaw} — ${titleRaw}`;
    return titleRaw || eyebrowRaw || "Game wheel";
  }

  function resolveSelectedIndex(snapshot, items) {
    const length = items.length;
    if (length === 0) return -1;
    const raw = snapshot && snapshot.selectedIndex;
    if (Number.isInteger(raw) && raw >= 0 && raw < length) return raw;
    const key = snapshot && typeof snapshot.selectedKey === "string" ? snapshot.selectedKey : null;
    if (key !== null) {
      for (let index = 0; index < length; index += 1) {
        if (itemKeyString(items[index]) === key) return index;
      }
    }
    return 0;
  }

  /**
   * Create a circular wheel presentation bound to a stage element.
   *
   * options:
   *   stage       focusable role="listbox" element (the #wheel stage)
   *   onSelect    called with key when a non-selected item is clicked
   *   onActivate  called when the selected item is clicked
   *   onStep      called with signed integer steps for mouse wheel / swipe
   *
   * Returns { render(snapshot), focus(), destroy(), refreshLayout() }.
   * The view is presentation-only; it never changes selection itself.
   */
  function createWheelView(options) {
    const opts = options && typeof options === "object" ? options : {};
    const stage = opts.stage;
    if (!stage || typeof stage !== "object") {
      throw new TypeError("createWheelView requires a stage element");
    }
    if (typeof document === "undefined" || !document || typeof document.createElement !== "function") {
      throw new TypeError("createWheelView requires a DOM document");
    }

    const onSelect = typeof opts.onSelect === "function" ? opts.onSelect : null;
    const onActivate = typeof opts.onActivate === "function" ? opts.onActivate : null;
    const onStep = typeof opts.onStep === "function" ? opts.onStep : null;
    const win = typeof window !== "undefined" ? window : null;
    const doc = document;
    const prefix = `wheel-view-${++viewCounter}`;

    let destroyed = false;
    let hasRendered = false;
    let items = [];
    let count = 0;
    let selectedIndex = -1;
    let selectedKey = null;
    let wheelPath = null;
    let level = null;

    // `current` is a float animation position, `target` an unwrapped integer
    // congruent to snapshot.selectedIndex modulo count.
    let current = 0;
    let target = 0;

    let rafId = null;
    let lastFrameTime = null;
    let renderVersion = 0;

    let drag = null;
    let suppressClick = false;
    let suppressClickTimer = null;
    let wheelAccum = 0;

    let metrics = computeMetrics(0, DEFAULT_PADDING_Y);
    let reducedMotion = false;
    let mediaQuery = null;
    let motionChangeHandler = null;
    let motionListenerMode = null;
    let resizeObserver = null;
    let windowResizeHandler = null;
    let enterClass = null;

    let lastStageLabel = null;
    let lastActiveDescendant = null;
    let lastDataSelectedKey = null;

    const pool = [];
    const assignedByIndex = new Map();
    const stageListeners = [];
    let poolAttached = false;

    const raf = win && typeof win.requestAnimationFrame === "function"
      ? win.requestAnimationFrame.bind(win)
      : null;
    const caf = win && typeof win.cancelAnimationFrame === "function"
      ? win.cancelAnimationFrame.bind(win)
      : null;
    const timerSet = win && typeof win.setTimeout === "function"
      ? win.setTimeout.bind(win)
      : (typeof setTimeout === "function" ? setTimeout : null);
    const timerClear = win && typeof win.clearTimeout === "function"
      ? win.clearTimeout.bind(win)
      : (typeof clearTimeout === "function" ? clearTimeout : null);

    function classListAdd(el, name) {
      if (!el || !el.classList || typeof el.classList.add !== "function") return;
      try {
        el.classList.add(name);
      } catch (error) {
        // Ignore classList errors from exotic DOM shims.
      }
    }

    function classListRemove(el, name) {
      if (!el || !el.classList || typeof el.classList.remove !== "function") return;
      try {
        el.classList.remove(name);
      } catch (error) {
        // Ignore classList errors from exotic DOM shims.
      }
    }

    function classListContains(el, name) {
      if (!el || !el.classList || typeof el.classList.contains !== "function") return false;
      try {
        return el.classList.contains(name);
      } catch (error) {
        return false;
      }
    }

    function measureStageHeight() {
      let height = 0;
      try {
        height = Number(stage.clientHeight) || 0;
      } catch (error) {
        height = 0;
      }
      if (height <= 0 && typeof stage.getBoundingClientRect === "function") {
        try {
          const rect = stage.getBoundingClientRect();
          if (rect && Number.isFinite(rect.height)) height = rect.height;
        } catch (error) {
          height = 0;
        }
      }
      return height > 0 ? height : 0;
    }

    function readStagePaddingY() {
      if (!win || typeof win.getComputedStyle !== "function") return DEFAULT_PADDING_Y;
      try {
        const computed = win.getComputedStyle(stage);
        if (!computed) return DEFAULT_PADDING_Y;
        const top = parseFloat(computed.paddingTop);
        const bottom = parseFloat(computed.paddingBottom);
        if (Number.isFinite(top) || Number.isFinite(bottom)) {
          return Math.max(0, (Number.isFinite(top) ? top : 0) + (Number.isFinite(bottom) ? bottom : 0));
        }
      } catch (error) {
        return DEFAULT_PADDING_Y;
      }
      return DEFAULT_PADDING_Y;
    }

    function refreshMetrics() {
      metrics = computeMetrics(measureStageHeight(), readStagePaddingY());
      return metrics;
    }

    function focusStage() {
      if (destroyed || !stage || typeof stage.focus !== "function") return;
      try {
        stage.focus({ preventScroll: true });
      } catch (error) {
        try {
          stage.focus();
        } catch (innerError) {
          // Ignore focus failures in constrained environments.
        }
      }
    }

    function updateStageLabel(snapshot, wheel) {
      const label = resolveStageLabel(snapshot, wheel);
      if (label === lastStageLabel) return;
      lastStageLabel = label;
      try {
        stage.setAttribute("aria-label", label);
      } catch (error) {
        // Ignore attribute errors.
      }
    }

    function setStageAttr(name, value) {
      try {
        stage.setAttribute(name, value);
      } catch (error) {
        // Ignore attribute errors.
      }
    }

    function removeStageAttr(name) {
      try {
        if (typeof stage.removeAttribute === "function") stage.removeAttribute(name);
      } catch (error) {
        // Ignore attribute errors.
      }
    }

    // ---- Pool management -------------------------------------------------

    function createPoolEntry(index) {
      const node = doc.createElement("button");
      node.type = "button";
      node.className = "wheel-item";
      node.id = `${prefix}-option-${index}`;
      node.setAttribute("role", "option");
      node.setAttribute("tabindex", "-1");
      node.setAttribute("aria-selected", "false");
      node.setAttribute("aria-hidden", "true");
      node.hidden = true;

      const title = doc.createElement("span");
      title.className = "wheel-title";
      const meta = doc.createElement("span");
      meta.className = "wheel-meta";
      node.appendChild(title);
      node.appendChild(meta);

      const entry = {
        node,
        title,
        meta,
        index: -1,
        key: null,
        kind: "",
        label: "",
        metaText: "",
        signature: null,
        selected: false,
        ariaSelected: false,
        interactive: false,
        ariaHidden: true,
        posInSet: null,
        setSize: null,
        hidden: true,
        transform: "",
        opacity: "",
        zIndex: "",
        pointerEvents: "",
        clickHandler: null,
      };
      entry.clickHandler = (event) => handleItemClick(entry, event);
      if (typeof node.addEventListener === "function") {
        node.addEventListener("click", entry.clickHandler);
      }
      return entry;
    }

    function buildPool() {
      for (let index = 0; index < POOL_SIZE; index += 1) {
        pool.push(createPoolEntry(index));
      }
    }

    function ensurePoolAttached() {
      if (poolAttached) return;
      for (const entry of pool) {
        try {
          if (entry.node.parentNode !== stage) stage.appendChild(entry.node);
        } catch (error) {
          // Ignore append errors.
        }
      }
      poolAttached = true;
    }

    function setEntryAriaSelected(entry, isSelected) {
      const next = !!isSelected;
      if (entry.ariaSelected === next) return;
      entry.ariaSelected = next;
      try {
        if (typeof entry.node.setAttribute === "function") {
          entry.node.setAttribute("aria-selected", next ? "true" : "false");
        }
      } catch (error) {
        // Ignore selection attribute errors.
      }
    }

    function setEntryAriaHidden(entry, isHidden) {
      const next = !!isHidden;
      if (entry.ariaHidden === next) return;
      entry.ariaHidden = next;
      try {
        if (next) {
          if (typeof entry.node.setAttribute === "function") {
            entry.node.setAttribute("aria-hidden", "true");
          }
        } else if (typeof entry.node.removeAttribute === "function") {
          entry.node.removeAttribute("aria-hidden");
        } else if (typeof entry.node.setAttribute === "function") {
          entry.node.setAttribute("aria-hidden", "false");
        }
      } catch (error) {
        // Ignore hidden attribute errors.
      }
    }

    function setEntrySetPosition(entry, index, total) {
      const validTotal = Number.isFinite(total) && total > 0;
      const pos = validTotal && Number.isInteger(index) && index >= 0 ? String(index + 1) : null;
      const size = validTotal ? String(Math.floor(total)) : null;
      if (entry.posInSet !== pos) {
        entry.posInSet = pos;
        try {
          if (pos !== null) {
            if (typeof entry.node.setAttribute === "function") {
              entry.node.setAttribute("aria-posinset", pos);
            }
          } else if (typeof entry.node.removeAttribute === "function") {
            entry.node.removeAttribute("aria-posinset");
          }
        } catch (error) {
          // Ignore position attribute errors.
        }
      }
      if (entry.setSize !== size) {
        entry.setSize = size;
        try {
          if (size !== null) {
            if (typeof entry.node.setAttribute === "function") {
              entry.node.setAttribute("aria-setsize", size);
            }
          } else if (typeof entry.node.removeAttribute === "function") {
            entry.node.removeAttribute("aria-setsize");
          }
        } catch (error) {
          // Ignore set-size attribute errors.
        }
      }
    }

    function updateEntrySelectedAria(entry) {
      setEntryAriaSelected(entry, !!entry.selected && !entry.hidden && !!entry.interactive);
    }

    function resetEntry(entry) {
      entry.index = -1;
      entry.key = null;
      entry.kind = "";
      entry.label = "";
      entry.metaText = "";
      entry.signature = null;
      entry.selected = false;
      entry.ariaSelected = false;
      entry.interactive = false;
      entry.ariaHidden = true;
      entry.posInSet = null;
      entry.setSize = null;
      entry.hidden = true;
      entry.transform = "";
      entry.opacity = "";
      entry.zIndex = "";
      entry.pointerEvents = "";
      try {
        entry.title.textContent = "";
        entry.meta.textContent = "";
        entry.meta.hidden = true;
        entry.node.hidden = true;
        entry.node.setAttribute("aria-selected", "false");
        entry.node.setAttribute("aria-hidden", "true");
        if (typeof entry.node.removeAttribute === "function") {
          entry.node.removeAttribute("data-key");
          entry.node.removeAttribute("data-kind");
          entry.node.removeAttribute("aria-label");
          entry.node.removeAttribute("aria-posinset");
          entry.node.removeAttribute("aria-setsize");
        }
        entry.node.style.transform = "";
        entry.node.style.opacity = "";
        entry.node.style.zIndex = "";
        entry.node.style.pointerEvents = "";
        classListRemove(entry.node, "is-selected");
      } catch (error) {
        // Ignore reset errors.
      }
    }

    function hideEntry(entry) {
      setEntrySelected(entry, false);
      entry.hidden = true;
      entry.interactive = false;
      setEntryAriaHidden(entry, true);
      setEntrySetPosition(entry, -1, 0);
      updateEntrySelectedAria(entry);
      entry.transform = "";
      entry.opacity = "0";
      entry.zIndex = "";
      entry.pointerEvents = "none";
      try {
        entry.node.hidden = true;
        entry.node.style.transform = "";
        entry.node.style.opacity = "0";
        entry.node.style.zIndex = "";
        entry.node.style.pointerEvents = "none";
      } catch (error) {
        // Ignore style errors.
      }
    }

    function detachPool() {
      assignedByIndex.clear();
      for (const entry of pool) {
        resetEntry(entry);
        try {
          if (entry.node.parentNode === stage && typeof stage.removeChild === "function") {
            stage.removeChild(entry.node);
          }
        } catch (error) {
          // Ignore detach errors.
        }
      }
      poolAttached = false;
    }

    function syncEntryContent(entry, item, index, total) {
      const keyText = itemKeyString(item);
      const key = item && typeof item.key === "string" ? item.key : (keyText !== "" ? keyText : null);
      const label = itemLabelString(item);
      const metaText = itemMetaString(item);
      const kind = itemKindString(item);
      const signature = `${kind}\u0000${keyText}\u0000${label}\u0000${metaText}`;

      entry.index = index;
      entry.key = key;
      entry.kind = kind;
      entry.label = label;
      entry.metaText = metaText;
      // Position/set-size are outside the content signature: nodes can keep
      // identical content while the wheel's total item count changes.
      setEntrySetPosition(entry, index, total);
      if (entry.signature === signature) return;
      entry.signature = signature;
      try {
        entry.title.textContent = label;
        entry.meta.textContent = metaText;
        entry.meta.hidden = metaText === "";
        if (key !== null && typeof entry.node.setAttribute === "function") {
          entry.node.setAttribute("data-key", key);
        } else if (typeof entry.node.removeAttribute === "function") {
          entry.node.removeAttribute("data-key");
        }
        if (kind !== "" && typeof entry.node.setAttribute === "function") {
          entry.node.setAttribute("data-kind", kind);
        } else if (typeof entry.node.removeAttribute === "function") {
          entry.node.removeAttribute("data-kind");
        }
        if (typeof entry.node.setAttribute === "function") {
          entry.node.setAttribute("aria-label", optionAriaLabel(kind, label, metaText));
        }
      } catch (error) {
        // Ignore content errors.
      }
    }

    function setEntrySelected(entry, isSelected) {
      const next = !!isSelected;
      if (entry.selected !== next) {
        entry.selected = next;
        try {
          if (next) classListAdd(entry.node, "is-selected");
          else classListRemove(entry.node, "is-selected");
        } catch (error) {
          // Ignore selection class errors.
        }
      }
      updateEntrySelectedAria(entry);
    }

    function showEntry(entry) {
      if (!entry.hidden) return;
      entry.hidden = false;
      entry.interactive = false;
      // Stay out of the accessibility tree until applyEntryPosition computes
      // opacity for the node's new position.
      setEntryAriaHidden(entry, true);
      updateEntrySelectedAria(entry);
      try {
        entry.node.hidden = false;
      } catch (error) {
        // Ignore hidden errors.
      }
    }

    function applyEntryPosition(entry, position) {
      const abs = Math.abs(position);
      const maxDistance = metrics.radius + 1;
      const normalized = maxDistance > 0 ? Math.min(1, abs / maxDistance) : 1;
      const rawOpacity = abs >= maxDistance ? 0 : Math.pow(Math.max(0, 1 - normalized), 1.5);
      const opacity = Math.round(rawOpacity * 1000) / 1000;
      const scale = Math.max(0.72, 1 - abs * 0.055);
      const curve = Math.min(22, abs * abs * 1.35);
      const x = (position < 0 ? -1 : 1) * curve;
      const y = position * metrics.step;
      const zIndex = Math.max(1, Math.round(1000 - abs * 100));
      const px = (value) => `${Number.isFinite(value) ? value.toFixed(2) : "0.00"}px`;
      const transform = `translate3d(${px(x)}, calc(-50% + ${px(y)}), 0) scale(${scale.toFixed(3)})`;
      const opacityText = opacity.toFixed(3);
      const interactive = opacity >= INTERACTIVE_OPACITY_THRESHOLD;
      const zIndexText = String(zIndex);
      const pointerEvents = interactive ? "" : "none";

      if (entry.transform !== transform) {
        entry.transform = transform;
        try {
          entry.node.style.transform = transform;
        } catch (error) {
          // Ignore style errors.
        }
      }
      if (entry.opacity !== opacityText) {
        entry.opacity = opacityText;
        try {
          entry.node.style.opacity = opacityText;
        } catch (error) {
          // Ignore style errors.
        }
      }
      if (entry.zIndex !== zIndexText) {
        entry.zIndex = zIndexText;
        try {
          entry.node.style.zIndex = zIndexText;
        } catch (error) {
          // Ignore style errors.
        }
      }
      if (entry.pointerEvents !== pointerEvents) {
        entry.pointerEvents = pointerEvents;
        try {
          entry.node.style.pointerEvents = pointerEvents;
        } catch (error) {
          // Ignore style errors.
        }
      }
      entry.interactive = interactive;
      setEntryAriaHidden(entry, !interactive);
      updateEntrySelectedAria(entry);
    }

    function updateStageSelection() {
      const selectedEntry = count > 0 ? assignedByIndex.get(selectedIndex) : null;
      const activeId = selectedEntry
        && !selectedEntry.hidden
        && selectedEntry.interactive
        && !selectedEntry.ariaHidden
        && typeof selectedEntry.node.id === "string"
        ? selectedEntry.node.id
        : null;
      if (activeId !== lastActiveDescendant) {
        lastActiveDescendant = activeId;
        if (activeId) setStageAttr("aria-activedescendant", activeId);
        else removeStageAttr("aria-activedescendant");
      }
      const keyAttr = count > 0 && typeof selectedKey === "string" ? selectedKey : null;
      if (keyAttr !== lastDataSelectedKey) {
        lastDataSelectedKey = keyAttr;
        if (keyAttr !== null) setStageAttr("data-selected-key", keyAttr);
        else removeStageAttr("data-selected-key");
      }
    }

    function applyLayout(visualOverride, syncContent) {
      if (!poolAttached) {
        updateStageSelection();
        return;
      }
      const cur = Number.isFinite(visualOverride)
        ? visualOverride
        : (Number.isFinite(current) ? current : 0);
      const positions = layoutPositions(count, cur, metrics.visibleCount);
      const wanted = new Set();
      for (const slot of positions) wanted.add(slot.index);

      for (const entry of Array.from(assignedByIndex.entries())) {
        const index = entry[0];
        const assigned = entry[1];
        if (!wanted.has(index)) {
          assignedByIndex.delete(index);
          hideEntry(assigned);
        }
      }

      const used = new Set(assignedByIndex.values());
      for (const slot of positions) {
        let entry = assignedByIndex.get(slot.index);
        let newlyAssigned = false;
        if (!entry) {
          for (const candidate of pool) {
            if (!used.has(candidate)) {
              entry = candidate;
              break;
            }
          }
          if (!entry) continue;
          used.add(entry);
          assignedByIndex.set(slot.index, entry);
          showEntry(entry);
          newlyAssigned = true;
        }
        if (newlyAssigned || syncContent) {
          syncEntryContent(entry, items[slot.index], slot.index, count);
        }
        setEntrySelected(entry, slot.index === selectedIndex);
        applyEntryPosition(entry, slot.position);
      }
      updateStageSelection();
    }

    // ---- Animation -------------------------------------------------------

    function animationNow() {
      if (win && win.performance && typeof win.performance.now === "function") {
        return win.performance.now();
      }
      return Date.now();
    }

    function cancelFrame() {
      if (rafId !== null) {
        if (caf) {
          try {
            caf(rafId);
          } catch (error) {
            // Ignore cancellation errors.
          }
        }
        rafId = null;
      }
      lastFrameTime = null;
    }

    function tick(timestamp) {
      rafId = null;
      if (destroyed) return;
      if (reducedMotion) {
        current = target;
        applyLayout();
        return;
      }
      const now = Number.isFinite(timestamp) ? timestamp : animationNow();
      let dt = 16.7;
      if (lastFrameTime !== null) {
        dt = Math.min(MAX_FRAME_DT_MS, Math.max(0, now - lastFrameTime));
      }
      lastFrameTime = now;

      const diff = target - current;
      if (!Number.isFinite(diff) || Math.abs(diff) <= SNAP_EPSILON) {
        current = target;
        lastFrameTime = null;
        applyLayout();
        return;
      }

      const factor = 1 - Math.exp(-dt / ANIMATION_TAU_MS);
      let next = current + diff * factor;
      if (!Number.isFinite(next) || Math.abs(target - next) <= SNAP_EPSILON) next = target;
      current = next;
      applyLayout();

      if (current !== target) {
        try {
          rafId = raf ? raf(tick) : null;
        } catch (error) {
          rafId = null;
        }
        if (rafId === null) {
          current = target;
          lastFrameTime = null;
          applyLayout();
        }
      } else {
        lastFrameTime = null;
      }
    }

    function startAnimation() {
      if (destroyed) return;
      if (count > 0 && !streams(count)) {
        // Small wheels never stream: positions are modulo-wrapped and only
        // valid/continuous at the snapped selected index.
        cancelFrame();
        current = target;
        applyLayout();
        return;
      }
      if (reducedMotion || !raf) {
        current = target;
        applyLayout();
        return;
      }
      if (!Number.isFinite(current) || !Number.isFinite(target)) {
        current = Number.isFinite(target) ? target : 0;
        target = current;
        applyLayout();
        return;
      }
      if (Math.abs(target - current) <= SNAP_EPSILON) {
        current = target;
        applyLayout();
        return;
      }
      if (rafId !== null) return;
      lastFrameTime = null;
      try {
        rafId = raf(tick);
      } catch (error) {
        rafId = null;
        current = target;
        applyLayout();
      }
    }

    function snapToTarget() {
      cancelFrame();
      current = target;
      applyLayout();
    }

    // ---- Stage animations -------------------------------------------------

    function clearStageAnimationClasses() {
      for (const name of STAGE_ANIMATION_CLASSES) classListRemove(stage, name);
      enterClass = null;
    }

    function playStageAnimation(name) {
      clearStageAnimationClasses();
      if (reducedMotion || !name) return;
      try {
        // Force a reflow so removing/re-adding the class restarts the keyframes.
        void stage.offsetWidth;
      } catch (error) {
        // Reading offsetWidth is optional.
      }
      classListAdd(stage, name);
      enterClass = name;
    }

    function playEnterAnimation(transition) {
      playStageAnimation(enterClassForTransition(transition));
    }

    function handleAnimationEnd(event) {
      if (event && event.target && event.target !== stage) return;
      clearStageAnimationClasses();
    }

    // ---- Pointer / click / wheel input -----------------------------------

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
        }, 0);
        suppressClickTimer = timer === undefined ? null : timer;
      } catch (error) {
        suppressClickTimer = null;
      }
    }

    function releasePointerCapture(state) {
      if (!state || !state.captureEl || !state.captureHeld) return;
      try {
        if (typeof state.captureEl.releasePointerCapture === "function") {
          state.captureEl.releasePointerCapture(state.pointerId);
        }
      } catch (error) {
        // Ignore pointer capture release errors.
      }
      state.captureHeld = false;
    }

    function clearDragState(apply) {
      if (!drag) return;
      const state = drag;
      drag = null;
      releasePointerCapture(state);
      classListRemove(stage, "is-dragging");
      if (apply && count > 0 && poolAttached) applyLayout();
    }

    function dragVisualCurrent() {
      if (!drag) return current;
      const step = metrics.step > 0 ? metrics.step : MIN_STEP;
      return current - drag.deltaY / step;
    }

    function handleItemClick(entry, event) {
      if (destroyed) return;
      if (suppressClick) {
        clearSuppressClick();
        if (event && typeof event.preventDefault === "function") event.preventDefault();
        return;
      }
      if (count <= 0 || entry.hidden || entry.index < 0 || entry.key === null) return;
      focusStage();
      if (entry.index === selectedIndex) {
        if (onActivate) onActivate();
      } else if (onSelect) {
        onSelect(entry.key);
      }
    }

    function handlePointerDown(event) {
      if (destroyed || !event) return;
      if (event.isPrimary === false) return;
      if (event.pointerType === "mouse" && typeof event.button === "number" && event.button !== 0) return;
      if (count <= 0) return;
      if (drag) clearDragState(true);

      clearSuppressClick();
      wheelAccum = 0;
      const pointerId = event.pointerId;
      let captureEl = null;
      let captureHeld = false;
      const targetEl = event.target && typeof event.target.setPointerCapture === "function"
        ? event.target
        : (typeof stage.setPointerCapture === "function" ? stage : null);
      if (targetEl && pointerId !== undefined) {
        try {
          targetEl.setPointerCapture(pointerId);
          captureEl = targetEl;
          captureHeld = true;
        } catch (error) {
          captureEl = null;
          captureHeld = false;
        }
      }
      drag = {
        pointerId,
        startX: Number.isFinite(event.clientX) ? event.clientX : 0,
        startY: Number.isFinite(event.clientY) ? event.clientY : 0,
        deltaY: 0,
        dragging: false,
        captureEl,
        captureHeld,
      };
    }

    function handlePointerMove(event) {
      if (destroyed || !drag || !event) return;
      if (event.pointerId !== undefined && drag.pointerId !== undefined && event.pointerId !== drag.pointerId) return;
      const clientY = Number.isFinite(event.clientY) ? event.clientY : drag.startY;
      const deltaY = clientY - drag.startY;
      drag.deltaY = deltaY;
      if (!drag.dragging && Math.abs(deltaY) > DRAG_THRESHOLD_PX) {
        drag.dragging = true;
        cancelFrame();
        classListAdd(stage, "is-dragging");
      }
      if (!drag.dragging) return;
      if (event.cancelable !== false && typeof event.preventDefault === "function") {
        try {
          event.preventDefault();
        } catch (error) {
          // Ignore preventDefault errors.
        }
      }
      // Small wheels must never receive fractional drag layout: their
      // shortest-step positions are only valid at settled integer indices.
      // Keep tracking the gesture and commit whole steps on pointerup instead.
      if (!streams(count)) return;
      applyLayout(dragVisualCurrent());
    }

    function handlePointerUp(event) {
      if (destroyed || !drag || !event) return;
      if (event.pointerId !== undefined && drag.pointerId !== undefined && event.pointerId !== drag.pointerId) return;
      const state = drag;
      if (Number.isFinite(event.clientY)) state.deltaY = event.clientY - state.startY;
      releasePointerCapture(state);
      drag = null;
      classListRemove(stage, "is-dragging");

      if (!state.dragging) {
        applyLayout();
        return;
      }

      armSuppressClick();
      const step = metrics.step > 0 ? metrics.step : MIN_STEP;

      if (!streams(count)) {
        const steps = Number.isFinite(state.deltaY) ? Math.round(-state.deltaY / step) : 0;
        const staySnapped = () => {
          cancelFrame();
          current = target;
          applyLayout();
        };
        if (steps !== 0) {
          const versionBefore = renderVersion;
          if (onStep) {
            try {
              onStep(steps);
            } finally {
              if (renderVersion === versionBefore) staySnapped();
            }
          } else if (renderVersion === versionBefore) {
            staySnapped();
          }
        } else {
          staySnapped();
        }
        return;
      }

      const visualCurrent = current - state.deltaY / step;
      const steps = Number.isFinite(visualCurrent) ? Math.round(visualCurrent - current) : 0;

      if (steps !== 0) {
        const versionBefore = renderVersion;
        current = visualCurrent;
        cancelFrame();
        if (onStep) {
          try {
            onStep(steps);
          } finally {
            if (renderVersion === versionBefore) {
              if (reducedMotion) snapToTarget();
              else {
                applyLayout();
                startAnimation();
              }
            }
          }
        } else if (renderVersion === versionBefore) {
          if (reducedMotion) snapToTarget();
          else {
            applyLayout();
            startAnimation();
          }
        }
      } else {
        current = visualCurrent;
        cancelFrame();
        if (reducedMotion) {
          snapToTarget();
        } else {
          applyLayout();
          startAnimation();
        }
      }
    }

    function handlePointerCancel(event) {
      if (destroyed || !drag) return;
      if (event && event.pointerId !== undefined && drag.pointerId !== undefined && event.pointerId !== drag.pointerId) return;
      const state = drag;
      drag = null;
      releasePointerCapture(state);
      classListRemove(stage, "is-dragging");
      if (state.dragging) armSuppressClick();
      if (!streams(count)) {
        cancelFrame();
        current = target;
        applyLayout();
        return;
      }
      if (reducedMotion) snapToTarget();
      else {
        applyLayout();
        if (Math.abs(target - current) > SNAP_EPSILON) startAnimation();
        else {
          current = target;
          applyLayout();
        }
      }
    }

    function handleWheel(event) {
      if (destroyed || count <= 0 || !event) return;
      if (event.ctrlKey) return;
      if (event.cancelable !== false && typeof event.preventDefault === "function") {
        try {
          event.preventDefault();
        } catch (error) {
          // Ignore preventDefault errors.
        }
      }
      let deltaY = Number(event.deltaY);
      if (!Number.isFinite(deltaY) || deltaY === 0) return;
      if (event.deltaMode === 1) {
        deltaY *= WHEEL_LINE_HEIGHT_PX;
      } else if (event.deltaMode === 2) {
        const height = measureStageHeight();
        deltaY *= Math.max(120, height || 300);
      }
      wheelAccum += deltaY;
      if (Math.abs(wheelAccum) < WHEEL_STEP_THRESHOLD_PX) return;
      let steps = Math.trunc(wheelAccum / WHEEL_STEP_THRESHOLD_PX);
      wheelAccum -= steps * WHEEL_STEP_THRESHOLD_PX;
      if (steps > WHEEL_STEP_MAX) steps = WHEEL_STEP_MAX;
      else if (steps < -WHEEL_STEP_MAX) steps = -WHEEL_STEP_MAX;
      if (steps !== 0 && onStep) onStep(steps);
    }

    // ---- Public API ------------------------------------------------------

    function render(snapshot) {
      if (destroyed) return;
      renderVersion += 1;
      const snap = snapshot && typeof snapshot === "object" ? snapshot : {};
      const nextItems = Array.isArray(snap.items) ? snap.items : [];
      const nextCount = nextItems.length;
      const nextWheel = snap.wheel && typeof snap.wheel === "object" ? snap.wheel : {};
      const nextWheelPath = typeof snap.wheelPath === "string"
        ? snap.wheelPath
        : (typeof nextWheel.path === "string" ? nextWheel.path : "/");
      const nextLevel = typeof snap.level === "string"
        ? snap.level
        : (typeof nextWheel.level === "string" ? nextWheel.level : "");
      const transition = typeof snap.transition === "string" ? snap.transition : "";
      const nextSelectedIndex = resolveSelectedIndex(snap, nextItems);

      updateStageLabel(snap, nextWheel);

      if (nextCount === 0) {
        cancelFrame();
        clearDragState(false);
        clearStageAnimationClasses();
        detachPool();
        items = [];
        count = 0;
        selectedIndex = -1;
        selectedKey = null;
        wheelPath = nextWheelPath;
        level = nextLevel;
        current = 0;
        target = 0;
        hasRendered = true;
        wheelAccum = 0;
        lastActiveDescendant = null;
        lastDataSelectedKey = null;
        removeStageAttr("aria-activedescendant");
        removeStageAttr("data-selected-key");
        return;
      }

      const nextSelectedItem = nextItems[nextSelectedIndex];
      const nextSelectedKey = nextSelectedItem && typeof nextSelectedItem.key === "string"
        ? nextSelectedItem.key
        : (typeof snap.selectedKey === "string" ? snap.selectedKey : null);

      const previousItems = items;
      const previousCount = count;
      const previousPath = wheelPath;
      const previousLevel = level;
      const previousSelectedIndex = selectedIndex;
      const wasEmpty = previousCount === 0;

      const pathChanged = hasRendered && nextWheelPath !== previousPath;
      const levelChanged = hasRendered && nextLevel !== previousLevel;
      const itemsChanged = !sameItemList(previousItems, nextItems);
      const keysChanged = !sameItemKeys(previousItems, nextItems);
      const contentChanged = previousCount !== nextCount || itemsChanged;
      const resetTransition = transition === "search" || transition === "init" || transition === "restore";

      let wheelChanged = !hasRendered || wasEmpty || pathChanged || levelChanged || previousCount !== nextCount;
      if (!wheelChanged && keysChanged) wheelChanged = true;
      if (!wheelChanged && resetTransition && contentChanged) wheelChanged = true;

      cancelFrame();
      if (drag && (wheelChanged || nextSelectedIndex !== previousSelectedIndex)) {
        clearDragState(false);
      }

      items = nextItems;
      count = nextCount;
      selectedIndex = nextSelectedIndex;
      selectedKey = nextSelectedKey;
      wheelPath = nextWheelPath;
      level = nextLevel;
      ensurePoolAttached();

      if (wheelChanged) {
        clearDragState(false);
        wheelAccum = 0;
        for (const entry of assignedByIndex.values()) {
          setEntrySelected(entry, false);
          hideEntry(entry);
        }
        assignedByIndex.clear();
        current = nextSelectedIndex;
        target = current;
        applyLayout(undefined, true);
        playEnterAnimation(transition);
        hasRendered = true;
        return;
      }

      if (!Number.isFinite(current)) current = nextSelectedIndex;
      if (!Number.isFinite(target)) target = current;

      const selection = selectionTransition(count, previousSelectedIndex, nextSelectedIndex);
      if (selection.snap) {
        // Small wheels snap to the new selected index without streaming rAF;
        // the short directional step (or lateral fade) comes from the stage class.
        current = nextSelectedIndex;
        target = current;
        cancelFrame();
        applyLayout(undefined, true);
        if (previousSelectedIndex !== nextSelectedIndex || selection.className !== null) {
          playStageAnimation(selection.className);
        }
        hasRendered = true;
        return;
      }

      const targetModulo = ((Math.round(target) % count) + count) % count;
      if (nextSelectedIndex !== targetModulo) {
        target += shortestStep(targetModulo, nextSelectedIndex, count);
      }

      if (reducedMotion) {
        current = target;
        applyLayout(undefined, true);
      } else {
        applyLayout(undefined, true);
        if (Math.abs(target - current) > SNAP_EPSILON) {
          startAnimation();
        } else {
          current = target;
          applyLayout();
        }
      }
      hasRendered = true;
    }

    function refreshLayout() {
      if (destroyed) return metrics;
      refreshMetrics();
      if (count > 0 && poolAttached) {
        const override = drag && drag.dragging && streams(count) ? dragVisualCurrent() : undefined;
        applyLayout(override);
      }
      if (!reducedMotion && current !== target && rafId === null) {
        startAnimation();
      }
      return metrics;
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      clearSuppressClick();
      cancelFrame();
      if (drag) {
        releasePointerCapture(drag);
        drag = null;
      }
      classListRemove(stage, "is-dragging");
      clearStageAnimationClasses();

      if (resizeObserver) {
        try {
          resizeObserver.disconnect();
        } catch (error) {
          // Ignore observer errors.
        }
        resizeObserver = null;
      }
      if (win && windowResizeHandler && typeof win.removeEventListener === "function") {
        try {
          win.removeEventListener("resize", windowResizeHandler);
        } catch (error) {
          // Ignore listener cleanup errors.
        }
        windowResizeHandler = null;
      }
      if (mediaQuery && motionChangeHandler) {
        try {
          if (motionListenerMode === "addEventListener" && typeof mediaQuery.removeEventListener === "function") {
            mediaQuery.removeEventListener("change", motionChangeHandler);
          } else if (motionListenerMode === "addListener" && typeof mediaQuery.removeListener === "function") {
            mediaQuery.removeListener(motionChangeHandler);
          }
        } catch (error) {
          // Ignore media listener cleanup errors.
        }
        motionChangeHandler = null;
        mediaQuery = null;
      }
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
      for (const entry of pool) {
        try {
          if (entry.clickHandler && typeof entry.node.removeEventListener === "function") {
            entry.node.removeEventListener("click", entry.clickHandler);
          }
        } catch (error) {
          // Ignore listener cleanup errors.
        }
      }
      detachPool();
      removeStageAttr("aria-activedescendant");
      removeStageAttr("data-selected-key");
    }

    // ---- Setup -----------------------------------------------------------

    function addStageListener(type, handler, options) {
      if (!stage || typeof stage.addEventListener !== "function") return;
      let usedOptions = options;
      try {
        stage.addEventListener(type, handler, options);
      } catch (error) {
        usedOptions = !!options;
        try {
          stage.addEventListener(type, handler, usedOptions);
        } catch (innerError) {
          usedOptions = false;
        }
      }
      stageListeners.push({ type, handler, options: usedOptions });
    }

    try {
      stage.setAttribute("role", "listbox");
      stage.setAttribute("tabindex", "0");
      if (stage.getAttribute && !stage.getAttribute("aria-label")) {
        stage.setAttribute("aria-label", "Game wheel");
      }
    } catch (error) {
      // Ignore attribute setup errors.
    }

    // Reduced motion preference, with legacy listener fallback.
    if (win && typeof win.matchMedia === "function") {
      try {
        const query = win.matchMedia("(prefers-reduced-motion: reduce)");
        if (query) {
          mediaQuery = query;
          reducedMotion = !!query.matches;
          motionChangeHandler = (event) => {
            reducedMotion = event && typeof event.matches === "boolean" ? event.matches : !!mediaQuery.matches;
            if (reducedMotion) {
              cancelFrame();
              clearStageAnimationClasses();
              current = target;
              applyLayout();
            } else if (!drag && current !== target) {
              startAnimation();
            }
          };
          if (typeof query.addEventListener === "function") {
            query.addEventListener("change", motionChangeHandler);
            motionListenerMode = "addEventListener";
          } else if (typeof query.addListener === "function") {
            query.addListener(motionChangeHandler);
            motionListenerMode = "addListener";
          }
        }
      } catch (error) {
        mediaQuery = null;
        motionChangeHandler = null;
        motionListenerMode = null;
        reducedMotion = false;
      }
    }

    buildPool();
    refreshMetrics();

    addStageListener("pointerdown", handlePointerDown, { passive: true });
    addStageListener("pointermove", handlePointerMove, { passive: false });
    addStageListener("pointerup", handlePointerUp);
    addStageListener("pointercancel", handlePointerCancel);
    addStageListener("wheel", handleWheel, { passive: false });
    addStageListener("animationend", handleAnimationEnd);

    if (win && typeof win.ResizeObserver === "function") {
      try {
        resizeObserver = new win.ResizeObserver(() => {
          refreshLayout();
        });
        resizeObserver.observe(stage);
      } catch (error) {
        resizeObserver = null;
      }
    }
    if (win && typeof win.addEventListener === "function") {
      windowResizeHandler = () => {
        refreshLayout();
      };
      try {
        win.addEventListener("resize", windowResizeHandler, { passive: true });
      } catch (error) {
        try {
          win.addEventListener("resize", windowResizeHandler);
        } catch (innerError) {
          windowResizeHandler = null;
        }
      }
    }

    return {
      render,
      focus: focusStage,
      destroy,
      refreshLayout,
    };
  }

  const geometry = {
    visibleSlotCount,
    computeMetrics,
    shortestStep,
    layoutPositions,
    selectionTransition,
    streams,
    poolSize: POOL_SIZE,
  };

  const WheelView = {
    createWheelView,
    geometry,
    POOL_SIZE,
  };

  if (typeof window !== "undefined") window.WheelView = WheelView;
  if (typeof module !== "undefined" && module.exports) module.exports = WheelView;
})();
