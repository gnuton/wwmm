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
    return `<div class="gc-buttons-col">
      <div class="gc-panel-head">
        <span class="gc-panel-label">Arcade action buttons</span>
        <span class="gc-input-badges">${badges}</span>
      </div>
      <div class="gc-buttons-panel">
        <div class="gc-buttons-grid" style="${gridStyle}">
          ${bindings.map(arcadeButtonHtml).join("")}
        </div>
      </div>
    </div>`;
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
      scene = `<div class="gc-stick-scene ${m.kind === "only_buttons" ? "is-buttons" : ""}" aria-hidden="true">
        <span class="gc-dir gc-dir-up">${dirKbd("up")}</span>
        <span class="gc-dir gc-dir-left">${dirKbd("left")}</span>
        <span class="gc-dir gc-dir-right">${dirKbd("right")}</span>
        <span class="gc-dir gc-dir-down">${dirKbd("down")}</span>
        <div class="gc-stick-plate">
          <span class="gc-screw gc-screw-tl"></span><span class="gc-screw gc-screw-tr"></span>
          <span class="gc-screw gc-screw-bl"></span><span class="gc-screw gc-screw-br"></span>
          <div class="gc-stick-gate"><span class="gc-stick-boot"></span><span class="gc-stick-shaft"></span><span class="gc-stick-ball"></span></div>
          <div class="gc-center-pad"></div>
        </div>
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
