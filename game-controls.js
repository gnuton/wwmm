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

  function socketHtml(socket, state) {
    if (state === "unknown") {
      return `
        <div class="gc-socket-wrap is-unknown" aria-label="Button ${socket.index} unknown">
          <div class="gc-callout">
            <div class="gc-key">KEY ?</div>
            <div class="gc-pad">PAD ?</div>
            <div class="gc-action">Not verified</div>
          </div>
          <div class="gc-arrow" aria-hidden="true"></div>
          <div class="gc-socket is-empty"><span class="gc-socket-num">${socket.index}</span><span class="gc-socket-label">?</span></div>
        </div>`;
    }
    if (!socket.active) {
      return `
        <div class="gc-socket-wrap is-empty" aria-hidden="true">
          <div class="gc-callout gc-callout-empty">
            <div class="gc-key muted">—</div>
            <div class="gc-pad muted">—</div>
            <div class="gc-action muted">Empty</div>
          </div>
          <div class="gc-arrow" aria-hidden="true"></div>
          <div class="gc-socket is-empty"><span class="gc-socket-num">${socket.index}</span><span class="gc-socket-label">Empty</span></div>
        </div>`;
    }
    const action = socket.label || `Button ${socket.index}`;
    const key = socket.key ? String(socket.key).toUpperCase() : "—";
    const pad = socket.padLabel || "—";
    const short = socket.shortLabel || `B${socket.index}`;
    return `
      <div class="gc-socket-wrap is-active">
        <div class="gc-callout">
          <div class="gc-key"><span class="gc-k">KEY</span> <kbd>${esc(key)}</kbd></div>
          <div class="gc-pad"><span class="gc-k">PAD</span> <span class="gc-padpill">${esc(pad)}</span></div>
          <div class="gc-action" title="${esc(action)}">${esc(action)}</div>
        </div>
        <div class="gc-arrow" aria-hidden="true"><span class="gc-arrow-stem"></span><span class="gc-arrow-head"></span></div>
        <div class="gc-socket is-active" aria-label="Button ${socket.index}, key ${esc(key)}, pad ${esc(pad)}, ${esc(action)}">
          <span class="gc-socket-num">${socket.index}</span>
          <span class="gc-socket-label">${esc(short)}</span>
        </div>
      </div>`;
  }

  function movementHtml(model) {
    const m = model.movement || {};
    const keys = (m.keys || []).map(k => `<kbd>${esc(k)}</kbd>`).join("");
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
    return `
      <div class="gc-move">
        <div class="gc-move-icon" aria-hidden="true">${sym}</div>
        <div class="gc-move-body">
          <div class="gc-move-title">${esc(m.label || "Movement")}</div>
          <div class="gc-move-keys">${keys || '<span class="muted">Default</span>'}</div>
          <div class="gc-move-note">${esc(m.note || "")}</div>
        </div>
      </div>`;
  }

  function renderCard(model, opts) {
    const o = opts || {};
    const mode = o.mode || "preflight"; // preflight | loading | ready | modal
    const showStart = mode === "preflight";
    const showLoading = mode === "loading";
    const title = model.title || "Game";
    const statusLine = model.state === "unknown"
      ? "Action button count unavailable. Showing default movement and coin/start."
      : (model.state === "zero" ? "This game uses no action buttons." : `Action buttons for this game (P1).`);
    const extra = (model.extraBindings || []).length > 0
      ? `<div class="gc-extra">+${model.extraBindings.length} more: ${model.extraBindings.map(b => `<span class="gc-extra-item"><kbd>${esc((b.key||"?").toUpperCase())}</kbd> ${esc(b.label||("Button "+b.buttonNum))}</span>`).join("")}</div>`
      : "";

    const sockets = (model.sockets || []).map(s => socketHtml(s, model.state)).join("");
    const notes = (model.notes || []).filter(Boolean).map(n => `<li>${esc(n)}</li>`).join("");

    return `
      <div class="gc-card" data-mode="${esc(mode)}">
        <div class="gc-head">
          <div>
            <div class="gc-eyebrow">How to play</div>
            <h2 class="gc-title">${esc(title)}</h2>
            <div class="gc-badges">${badgeHtml(model.badges)}</div>
          </div>
          <div class="gc-head-right">
            <div class="gc-coinstart"><span class="gc-k">Coin</span> <kbd>5</kbd> <span class="muted">·</span> <span class="gc-k">Start</span> <kbd>1</kbd></div>
          </div>
        </div>

        <p class="gc-status-line">${esc(statusLine)}</p>

        <div class="gc-layout">
          <div class="gc-stick-col">
            ${movementHtml(model)}
            <div class="gc-stick-figure" aria-hidden="true">
              <div class="gc-stick-base">
                <div class="gc-stick-shaft"></div>
                <div class="gc-stick-ball"></div>
              </div>
              <div class="gc-stick-label">Arcade stick</div>
            </div>
          </div>

          <div class="gc-buttons-col">
            <div class="gc-panel-label">Action buttons (fixed layout)</div>
            <div class="gc-sockets" role="list" aria-label="Action buttons">
              ${sockets}
            </div>
            ${extra}
          </div>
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
