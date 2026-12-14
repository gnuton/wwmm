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

  function getModel(game, presetName) {
    const core = window.GameControlsCore;
    const entry = getEntry(game && game.id);
    if (core && typeof core.buildDisplayModel === "function") {
      return core.buildDisplayModel({ game, controlsEntry: entry, presetName });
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
      movement: { label: "Controls not verified", note: "Default mapping", keys: ["↑","↓","←","→"], icon: "unknown" },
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
    return `<div class="gc-btn-wrap">
      <div class="gc-btn gc-btn-${color}" role="img" aria-label="${esc(aria)}">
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
        <linearGradient id="gcShaft" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stop-color="#3b4454"/><stop offset=".45" stop-color="#c8d2df"/><stop offset=".72" stop-color="#6c778b"/><stop offset="1" stop-color="#2a3240"/>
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
      <ellipse cx="100" cy="110" rx="31" ry="19" fill="#0a0f17" stroke="#3b485e" stroke-width="2"/>
      <path d="M100 111 L100 70" stroke="url(#gcShaft)" stroke-width="14" stroke-linecap="round"/>
      <circle cx="100" cy="52" r="26" fill="url(#gcBall)" stroke="rgba(0,0,0,.2)" stroke-width="1"/>
      <ellipse cx="91" cy="43" rx="8" ry="5" fill="rgba(255,255,255,.55)" transform="rotate(-20 91 43)"/>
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
    const input = m.input === "pad" ? "PAD" : "KEY";
    const isStick = m.kind === "joystick" || m.kind === "only_buttons" || m.kind === "unknown";
    let scene;
    if (isStick) {
      const dirKbd = (dir) => {
        const fallback = dir === "up" ? "↑" : dir === "down" ? "↓" : dir === "left" ? "←" : "→";
        return `<kbd>${esc(dirs[dir] || fallback)}</kbd>`;
      };
      scene = `<div class="gc-stick-scene" aria-hidden="true">
        <span class="gc-dir gc-dir-up">${dirKbd("up")}</span>
        <span class="gc-dir gc-dir-left">${dirKbd("left")}</span>
        <span class="gc-dir gc-dir-right">${dirKbd("right")}</span>
        <span class="gc-dir gc-dir-down">${dirKbd("down")}</span>
        ${m.kind === "only_buttons" ? buttonsPadSvg() : joystickSvg()}
      </div>`;
    } else {
      scene = `<div class="gc-alt-control"><span class="gc-alt-icon" aria-hidden="true">${sym}</span><div class="gc-alt-title">${esc(m.label || "Movement")}</div><div class="gc-move-keys">${keys || '<span class="muted">Default</span>'}</div></div>`;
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


  function renderCard(model, opts) {
    const o = opts || {};
    const mode = o.mode || "preflight"; // preflight | loading | ready | modal
    const showStart = mode === "preflight";
    const showLoading = mode === "loading";
    const title = model.title || "Game";
    const hasButtons = (model.actionBindings || []).length > 0;
    const statusLine = model.state === "unknown"
      ? "Control metadata unavailable. Showing default movement and coin/start."
      : (model.state === "zero" ? "This game uses no action buttons." : `Action buttons for this game (P1).`);
    const coinStart = model.coinStart || { coinKey: "5", startKey: "1" };
    const isPad = model.preset === "gamepad";
    const coinRow = (label, padLabel, key) => `<div class="gc-coinstart-row">
      <span class="gc-k">${esc(label)}</span>
      ${isPad ? `<span class="gc-k">PAD</span><span class="gc-padpill">${esc(padLabel)}</span>` : ""}
      <span class="gc-k">KEY</span><kbd>${esc(key)}</kbd>
    </div>`;
    const buttons = buttonsPanelHtml(model);
    const notes = (model.notes || []).filter(Boolean).map((n) => `<li>${esc(n)}</li>`).join("");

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
              ${coinRow("Coin", "Select", coinStart.coinKey || "5")}
              ${coinRow("Start", "Start", coinStart.startKey || "1")}
            </div>
          </div>
        </div>

        <p class="gc-status-line">${esc(statusLine)}</p>

        <div class="gc-layout${hasButtons ? "" : " is-solo"}">
          <div class="gc-stick-col">
            ${movementHtml(model)}
          </div>
          ${buttons}
        </div>

        ${notes ? `<ul class="gc-notes">${notes}</ul>` : ""}

        <div class="gc-footer">
          <div class="gc-footer-left">
            ${showLoading ? `<div class="gc-loading-inline"><span class="gc-spinner" aria-hidden="true"></span><span id="gc-loading-text">${esc(o.loadingText || "Loading ROM…")}</span></div>` : `<div class="gc-loading-inline is-idle">${esc(o.idleText || "Review controls, then start.")}</div>`}
          </div>
          <div class="gc-footer-right">
            ${showStart ? `<button type="button" class="hud-btn hud-btn-accent" id="gc-start-btn">Start playing</button>` : ""}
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
    state,
  };
})();
