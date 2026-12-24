(() => {
  "use strict";

  const state = {
    loaded: false,
    loading: null,
    entries: {},
    source: null,
  };

  async function fetchJson(url) {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return res.json();
  }

  function normalizeFile(data) {
    if (!data) return {};
    if (data.entries && typeof data.entries === "object" && !Array.isArray(data.entries)) return data.entries;
    if (Array.isArray(data)) {
      const out = {};
      for (const e of data) { if (e && e.id) out[String(e.id).toLowerCase()] = e; }
      return out;
    }
    if (typeof data === "object") return data;
    return {};
  }

  async function load() {
    if (state.loaded) return state.entries;
    if (state.loading) return state.loading;
    state.loading = (async () => {
      // Prefer generated local file if present, then hand-authored overrides. Both may 404 in dev; that's ok.
      const candidates = ["./data/game-controls.json", "./data/game-controls-overrides.json"];
      let merged = {};
      let used = [];
      for (const url of candidates) {
        try {
          const data = await fetchJson(url);
          const entries = normalizeFile(data);
          // overrides file should win when loaded after generated? We want overrides to win.
          // Load generated first, then overrides.
          merged = Object.assign(merged, entries);
          used.push(url);
        } catch (_) {
          // ignore missing/invalid
        }
      }
      state.entries = merged;
      state.source = used.join(", ") || null;
      state.loaded = true;
      state.loading = null;
      return state.entries;
    })();
    return state.loading;
  }

  function getEntry(gameId) {
    const id = String(gameId || "").toLowerCase();
    return state.entries[id] || null;
  }

  function getModel(game, presetName, options) {
    const core = window.GameControlsCore;
    const entry = getEntry(game && game.id);
    const o = options && typeof options === "object" ? options : {};
    if (core && typeof core.buildDisplayModel === "function") {
      const base = core.buildDisplayModel({ game, controlsEntry: entry, presetName });
      if (o.launchConfig && typeof core.applyLaunchConfigToModel === "function") {
        return core.applyLaunchConfigToModel(base, o.launchConfig);
      }
      return base;
    }
    // Minimal fallback if core not loaded.
    return {
      gameId: (game && game.id) || "",
      title: (game && game.title) || "Game",
      preset: presetName || "gamepad",
      state: entry ? "generic-labels" : "unknown",
      buttons: entry && typeof entry.buttons === "number" ? entry.buttons : null,
      players: entry && entry.players || null,
      mappingClass: "fbneo-generic",
      mappingConfidence: "unknown",
      primaryControl: (entry && entry.primaryControl) || "unknown",
      movement: { kind: "unknown", label: "Controls not verified", note: "Default mapping", icon: "unknown", keys: ["↑","↓","←","→"], directions: { up: "↑", down: "↓", left: "←", right: "→" }, input: "key" },
      sockets: [1,2,3,4,5,6].map((i) => ({ index:i, active:false, label:"", key:"", padLabel:"", shortLabel:"" })),
      extraBindings: [],
      extraCount: 0,
      actionBindings: [],
      coinStart: { coinKey: "5", startKey: "1" },
      badges: [{ text: "Controls not verified", tone: "warn" }],
      notes: ["Control data unavailable."],
    };
  }

  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;" }[c]));
  }

  function badgeHtml(badges) {
    return (badges || []).map((b) => `<span class="gc-badge gc-badge-${esc(b.tone||"muted")}">${esc(b.text)}</span>`).join("");
  }

  function bindingHtml(binding) {
    const hasKey = !!binding.key;
    const hasPad = !!binding.padLabel;
    if (!hasKey && !hasPad) return "";
    return `<div class="gc-btn-bindings">
      ${hasKey ? `<span class="gc-binding"><span class="gc-k">KEY</span><kbd>${esc(String(binding.key).toUpperCase())}</kbd></span>` : ""}
      ${hasPad ? `<span class="gc-binding"><span class="gc-k">PAD</span><span class="gc-padpill">${esc(binding.padLabel)}</span></span>` : ""}
    </div>`;
  }

  function arcadeButtonHtml(binding) {
    const n = binding.buttonNum;
    const label = binding.label || `Button ${n}`;
    const short = binding.shortLabel || `B${n}`;
    const color = ((n - 1) % 9) + 1;
    const aria = `Button ${n}, ${label}${binding.key ? `, key ${String(binding.key).toUpperCase()}` : ""}${binding.padLabel ? `, pad ${binding.padLabel}` : ""}`;
    const keyAttr = binding.key ? ` data-key="${esc(String(binding.key).toLowerCase())}"` : "";
    const padAttr = binding.padLabel ? ` data-pad="${esc(binding.padLabel)}"` : "";
    return `<div class="gc-btn-wrap">
      <div class="gc-btn gc-btn-${color}"${keyAttr}${padAttr} role="img" aria-label="${esc(aria)}">
        <span class="gc-btn-gloss" aria-hidden="true"></span>
        <span class="gc-btn-num">${n}</span>
        <span class="gc-btn-short">${esc(short)}</span>
      </div>
      <div class="gc-btn-label" title="${esc(label)}">${esc(label)}</div>
      ${bindingHtml(binding)}
    </div>`;
  }

  function buttonsPanelHtml(model) {
    const bindings = model.actionBindings || [];
    if (!bindings.length) return "";
    const cols = Math.min(3, bindings.length);
    const hasKey = bindings.some((b) => !!b.key);
    const hasPad = bindings.some((b) => !!b.padLabel);
    const badges = `${hasKey ? '<span class="gc-input-badge">KEY</span>' : ""}${hasPad ? '<span class="gc-input-badge">PAD</span>' : ""}`;
    const gridStyle = `--cols:${cols}${cols < 3 ? `;max-width:${cols * 160}px;margin-inline:auto` : ""}`;
    const totalButtons = Number(model.buttons);
    const moreHtml = Number.isFinite(totalButtons) && totalButtons > bindings.length
      ? `<div class="gc-buttons-more">${totalButtons - bindings.length} additional buttons are not shown; keyboard presets map up to 10.</div>`
      : "";
    return `<div class="gc-buttons-col">
      <div class="gc-panel-head">
        <span class="gc-panel-label">Arcade action buttons</span>
        <span class="gc-input-badges">${badges}</span>
      </div>
      <div class="gc-buttons-panel">
        <div class="gc-buttons-grid" style="${gridStyle}">
          ${bindings.map(arcadeButtonHtml).join("")}
        </div>
        ${moreHtml}
      </div>
    </div>`;
  }

  function joystickSvg() {
    return `<svg class="gc-stick-svg" viewBox="0 0 200 200" aria-hidden="true">
      <defs>
        <linearGradient id="gcPlate" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stop-color="#2b3545"/><stop offset="1" stop-color="#101620"/>
        </linearGradient>
        <radialGradient id="gcGate" cx="50%" cy="40%" r="70%">
          <stop offset="0" stop-color="#121a26"/><stop offset="1" stop-color="#070b12"/>
        </radialGradient>
        <linearGradient id="gcShaft" gradientUnits="userSpaceOnUse" x1="92" x2="108" y1="0" y2="0">
          <stop offset="0" stop-color="#3b4454"/><stop offset=".45" stop-color="#d6dee8"/><stop offset=".72" stop-color="#707c90"/><stop offset="1" stop-color="#2a3240"/>
        </linearGradient>
        <radialGradient id="gcBall" cx="35%" cy="28%" r="75%">
          <stop offset="0" stop-color="#ffb3c7"/><stop offset=".45" stop-color="#e6396a"/><stop offset="1" stop-color="#8c1238"/>
        </radialGradient>
      </defs>
      <rect x="16" y="16" width="168" height="168" rx="28" fill="url(#gcPlate)" stroke="rgba(255,255,255,.15)" stroke-width="2"/>
      <rect x="26" y="26" width="148" height="148" rx="21" fill="none" stroke="rgba(255,255,255,.05)"/>
      <circle cx="31" cy="31" r="4" fill="#c2cad6"/><circle cx="169" cy="31" r="4" fill="#c2cad6"/>
      <circle cx="31" cy="169" r="4" fill="#c2cad6"/><circle cx="169" cy="169" r="4" fill="#c2cad6"/>
      <circle cx="100" cy="110" r="52" fill="url(#gcGate)" stroke="#3a465c" stroke-width="3"/>
      <circle cx="100" cy="110" r="42" fill="none" stroke="#26303f" stroke-width="2"/>
      <g class="gc-stick-motion">
        <rect x="92" y="48" width="16" height="64" rx="8" fill="url(#gcShaft)" stroke="#1b2230" stroke-width="1.5"/>
        <path d="M96 57 L96 107" stroke="rgba(255,255,255,.24)" stroke-width="3" stroke-linecap="round"/>
        <circle cx="100" cy="48" r="22" fill="url(#gcBall)" stroke="rgba(0,0,0,.2)" stroke-width="1"/>
        <ellipse cx="92" cy="40" rx="7" ry="4.5" fill="rgba(255,255,255,.55)" transform="rotate(-20 92 40)"/>
      </g>
      <ellipse cx="100" cy="110" rx="31" ry="19" fill="#0a0f17" stroke="#3b485e" stroke-width="2"/>
    </svg>`;
  }

  function buttonsPadSvg() {
    return `<svg class="gc-stick-svg" viewBox="0 0 200 200" aria-hidden="true">
      <defs>
        <linearGradient id="gcPadPlate" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stop-color="#2b3545"/><stop offset="1" stop-color="#101620"/>
        </linearGradient>
        <linearGradient id="gcPad" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stop-color="#3a465c"/><stop offset="1" stop-color="#1a2231"/>
        </linearGradient>
      </defs>
      <rect x="16" y="16" width="168" height="168" rx="28" fill="url(#gcPadPlate)" stroke="rgba(255,255,255,.15)" stroke-width="2"/>
      <rect x="26" y="26" width="148" height="148" rx="21" fill="none" stroke="rgba(255,255,255,.05)"/>
      <circle cx="31" cy="31" r="4" fill="#c2cad6"/><circle cx="169" cy="31" r="4" fill="#c2cad6"/>
      <circle cx="31" cy="169" r="4" fill="#c2cad6"/><circle cx="169" cy="169" r="4" fill="#c2cad6"/>
      <rect x="84" y="56" width="32" height="88" rx="11" fill="url(#gcPad)" stroke="#52627c" stroke-width="1.5"/>
      <rect x="56" y="84" width="88" height="32" rx="11" fill="url(#gcPad)" stroke="#52627c" stroke-width="1.5"/>
      <circle cx="100" cy="100" r="12" fill="#0e141e" stroke="rgba(255,255,255,.08)"/>
    </svg>`;
  }

  function movementHtml(model) {
    const m = model.movement || {};
    const dirs = m.directions || {};
    const keys = (m.keys || []).map((k) => `<kbd>${esc(k)}</kbd>`).join("");
    const icon = m.icon || "joystick";
    const icons = {
      joystick: "🕹️",
      dial: "🎛️",
      paddle: "🎚️",
      trackball: "⚪",
      lightgun: "🔫",
      buttons: "🔘",
      unknown: "❔",
    };
    const sym = icons[icon] || "🕹️";
    const inputBadges = { pad: "PAD", touch: "TOUCH", pointer: "MOUSE", key: "KEY" };
    const input = inputBadges[m.input] || "KEY";
    const isStick = m.kind === "joystick" || m.kind === "only_buttons" || m.kind === "unknown";
    let scene;
    if (isStick) {
      const dirKbd = (dir) => {
        const fallback = dir === "up" ? "↑" : dir === "down" ? "↓" : dir === "left" ? "←" : "→";
        return `<kbd>${esc(dirs[dir] || fallback)}</kbd>`;
      };
      scene = `<div class="gc-stick-scene" aria-hidden="true">
        <span class="gc-dir gc-dir-up" data-dir="up">${dirKbd("up")}</span>
        <span class="gc-dir gc-dir-left" data-dir="left">${dirKbd("left")}</span>
        <span class="gc-dir gc-dir-right" data-dir="right">${dirKbd("right")}</span>
        <span class="gc-dir gc-dir-down" data-dir="down">${dirKbd("down")}</span>
        ${m.kind === "only_buttons" ? buttonsPadSvg() : joystickSvg()}
      </div>`;
    } else {
      scene = `<div class="gc-alt-control"><span class="gc-alt-icon" aria-hidden="true">${sym}</span><div class="gc-alt-title">${esc(m.label || "Movement")}</div><div class="gc-move-keys">${keys || `<span class="muted">${esc(m.emptyKeys || "Default")}</span>`}</div></div>`;
    }
    return `<div class="gc-move-panel">
      <div class="gc-move-head">
        <span class="gc-move-icon" aria-hidden="true">${sym}</span>
        <div class="gc-move-text">
          <div class="gc-move-title">${esc(m.label || "Movement")}</div>
          <div class="gc-move-note">${esc(m.note || "")}</div>
        </div>
        <span class="gc-input-badge">${input}</span>
      </div>
      ${scene}
    </div>`;
  }


  function bindCard(root, model) {
    const core = window.GameControlsCore;
    if (!root || !model || !core || typeof core.resolveKeyInput !== "function") return () => {};
    let disposed = false;
    let raf = null;
    const keyDirections = new Set();
    const padDirections = new Set();
    const keyButtons = new Set();
    const padButtons = new Set();
    const dirEls = new Map();
    root.querySelectorAll(".gc-dir[data-dir]").forEach((el) => dirEls.set(el.dataset.dir, el));
    const btnEls = Array.from(root.querySelectorAll(".gc-btn"));
    const stickScene = root.querySelector(".gc-stick-scene");
    const overlay = root.closest(".gc-overlay");

    function isVisible() {
      if (disposed || !root.isConnected) return false;
      if (overlay && overlay.hidden) return false;
      return root.offsetParent !== null;
    }
    function otherModalOpen() {
      const settings = document.querySelector("#settings-view");
      return !!(settings && !settings.hidden);
    }
    function isTyping() {
      const el = document.activeElement;
      return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
    }
    function apply() {
      const dirs = new Set([...keyDirections, ...padDirections]);
      dirEls.forEach((el, dir) => el.classList.toggle("is-pressed", dirs.has(dir)));
      const x = (dirs.has("right") ? 1 : 0) - (dirs.has("left") ? 1 : 0);
      const y = (dirs.has("down") ? 1 : 0) - (dirs.has("up") ? 1 : 0);
      if (stickScene) {
        stickScene.style.setProperty("--stick-x", `${x * 7}px`);
        stickScene.style.setProperty("--stick-y", `${y * 7}px`);
      }
      btnEls.forEach((el) => {
        const key = el.dataset.key || "";
        const pad = el.dataset.pad || "";
        const pressed = (key && keyButtons.has(key)) || (pad && padButtons.has(pad));
        el.classList.toggle("is-pressed", !!pressed);
      });
    }
    function clear() {
      keyDirections.clear();
      padDirections.clear();
      keyButtons.clear();
      padButtons.clear();
      apply();
    }
    function onKeyDown(event) {
      if (!isVisible() || otherModalOpen() || isTyping()) { clear(); return; }
      if (event.key === "Escape" || event.key === "Tab" || event.key === "Enter" || event.key === " ") return;
      const result = core.resolveKeyInput(model, event);
      if (!result) return;
      const hasDirections = dirEls.size > 0;
      if (result.direction && hasDirections) keyDirections.add(result.direction);
      if (result.button && result.button.key) keyButtons.add(String(result.button.key).toLowerCase());
      if (result.preventDefault && hasDirections) event.preventDefault();
      apply();
    }
    function onKeyUp(event) {
      if (disposed) return;
      const result = core.resolveKeyInput(model, event, { release: true });
      if (!result) return;
      if (result.direction) keyDirections.delete(result.direction);
      if (result.button && result.button.key) keyButtons.delete(String(result.button.key).toLowerCase());
      apply();
    }
    function onBlur() { clear(); }
    function onVisibility() { if (document.hidden) clear(); }
    function poll() {
      raf = null;
      if (disposed) return;
      if (!isVisible() || otherModalOpen()) {
        clear();
        raf = requestAnimationFrame(poll);
        return;
      }
      let pads = [];
      try { pads = navigator.getGamepads ? navigator.getGamepads() : []; } catch (_) {}
      const dev = window.WWWMAMEDevice;
      const gp = dev && typeof dev.selectPad === "function" ? dev.selectPad(pads) : core.selectGamepad(pads);
      const state = core.getGamepadState(gp);
      padDirections.clear();
      state.directions.forEach((d) => padDirections.add(d));
      padButtons.clear();
      state.buttons.forEach((b) => padButtons.add(b));
      apply();
      raf = requestAnimationFrame(poll);
    }

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVisibility);
    raf = requestAnimationFrame(poll);

    return () => {
      if (disposed) return;
      disposed = true;
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVisibility);
      if (raf) cancelAnimationFrame(raf);
      raf = null;
      clear();
    };
  }

  function renderCard(model, opts) {
    const o = opts || {};
    const mode = o.mode || "loading"; // loading | modal
    const showLoading = mode === "loading";
    const title = model.title || "Game";
    const hasButtons = (model.actionBindings || []).length > 0;
    const statusLine = model.state === "unknown"
      ? "Control metadata unavailable. Showing default movement and coin/start."
      : (model.state === "zero" ? "This game uses no action buttons." : `Action buttons for this game (P1).`);
    const coinStart = model.coinStart || { coinKey: "5", startKey: "1" };
    const isPad = model.showPad !== undefined ? !!model.showPad : model.preset === "gamepad";
    const padLabels = o.padLabels || { coin: "Select", start: "Start" };
    const coinRow = (label, padLabel, key) => `<div class="gc-coinstart-row">
      <span class="gc-k">${esc(label)}</span>
      ${isPad ? `<span class="gc-k">PAD</span><span class="gc-padpill">${esc(padLabel)}</span>` : ""}
      <span class="gc-k">KEY</span><kbd>${esc(key || "—")}</kbd>
    </div>`;
    const buttons = buttonsPanelHtml(model);
    const notes = (model.notes || []).filter(Boolean).map((n) => `<li>${esc(n)}</li>`).join("");
    const deviceNotes = [];
    if (o.trackballHint) deviceNotes.push(`<p class="gc-device-note gc-note-trackball">${esc(o.trackballHint)}</p>`);
    if (o.touchHint) deviceNotes.push(`<p class="gc-device-note gc-note-touch">${esc(o.touchHint)}</p>`);
    else if (o.touch) deviceNotes.push('<p class="gc-device-note gc-note-touch">Touch controls are enabled for this game: use the on-screen stick and buttons.</p>');
    if (o.deviceHint) deviceNotes.push(`<p class="gc-device-note">${esc(o.deviceHint)}</p>`);

    return `
      <div class="gc-card" data-mode="${esc(mode)}">
        <div class="gc-head">
          <div>
            <div class="gc-eyebrow">How to play</div>
            <h2 class="gc-title">${esc(title)}</h2>
            <div class="gc-badges">${badgeHtml(model.badges)}</div>
          </div>
          <div class="gc-head-right">
            <div class="gc-coinstart">
              ${coinRow("Coin", padLabels.coin || "Select", coinStart.coinKey || "5")}
              ${coinRow("Start", padLabels.start || "Start", coinStart.startKey || "1")}
            </div>
            <div class="gc-coinstart-order">Coin first, then Start</div>
          </div>
        </div>

        <p class="gc-status-line">${esc(statusLine)}</p>
        ${deviceNotes.length ? `<div class="gc-device-notes">${deviceNotes.join("")}</div>` : ""}

        <div class="gc-layout${hasButtons ? "" : " is-solo"}">
          <div class="gc-stick-col">
            ${movementHtml(model)}
          </div>
          ${buttons}
        </div>

        ${notes ? `<ul class="gc-notes">${notes}</ul>` : ""}

        <div class="gc-footer">
          <div class="gc-footer-left">
            ${showLoading ? `<div class="gc-loading-inline"><span class="gc-spinner" aria-hidden="true"></span><span id="gc-loading-text">${esc(o.loadingText || "Loading ROM…")}</span></div>` : `<div class="gc-loading-inline is-idle">${esc(o.idleText || (mode === "modal" ? "Press Close to return to the game." : ""))}</div>`}
          </div>
          <div class="gc-footer-right">
            ${mode === "modal" ? `<button type="button" class="hud-btn" id="gc-close-btn">Close</button>` : `<button type="button" class="hud-btn" id="gc-hide-btn">Hide controls</button>`}
            <button type="button" class="hud-btn" id="gc-back-btn">Back to library</button>
          </div>
        </div>
      </div>`;
  }

  window.GameControls = {
    load,
    getEntry,
    getModel,
    renderCard,
    bindCard,
    state,
  };
})();
