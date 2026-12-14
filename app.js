(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);

  function getStorage() {
    try { return window.localStorage; } catch (_) { return null; }
  }

  const wheelEl = $("#wheel");
  const searchInput = $("#search-input");
  const countEl = $("#result-count");
  const statusEl = $("#catalog-status");
  const playInput = $("#play-rom-input");

  const preview = {
    title: $("#preview-title"),
    system: $("#preview-system"),
    meta: $("#preview-meta"),
    desc: $("#preview-desc"),
    maker: $("#preview-maker"),
    year: $("#preview-year"),
    rom: $("#preview-rom"),
    status: $("#preview-status"),
    logo: $("#preview-logo"),
    sub: $("#preview-sub"),
    bg: $("#preview-bg"),
    note: $("#preview-note"),
    img: $("#preview-image"),
    shot: $("#preview-shot"),
    artFallback: $("#preview-art-fallback"),
  };

  let items = [];
  let selectedIndex = 0;

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;" }[c]));
  }

  function initials(title) {
    return title.split(/[^A-Za-z0-9]+/).filter(Boolean).slice(0, 3).map(w => w[0]).join("").toUpperCase().slice(0, 4) || "ARC";
  }

  function colorFor(id) {
    let h = 0;
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360;
    return `radial-gradient(circle at 70% 25%, hsla(${h}, 90%, 65%, .28), transparent 38%), radial-gradient(circle at 20% 80%, hsla(${(h+60)%360}, 90%, 65%, .20), transparent 35%)`;
  }

  function getSelected() { return items[selectedIndex] || null; }

  function displayDeveloper(g) {
    if (!g) return "—";
    return g.developer || g.manufacturer || "—";
  }

  function formatButtonsControl(g) {
    if (!g) return "—";
    const control = typeof g.control === "string" ? g.control.trim() : "";
    const raw = g.buttons;
    let buttons = "";
    if (raw !== null && raw !== undefined && raw !== "") {
      if (typeof raw === "number" && Number.isFinite(raw)) {
        buttons = raw === 1 ? "1 button" : `${raw} buttons`;
      } else {
        const s = String(raw).trim();
        if (s) {
          const n = Number(s);
          if (Number.isFinite(n) && String(n) === s) buttons = n === 1 ? "1 button" : `${n} buttons`;
          else buttons = s;
        }
      }
    }
    if (buttons && control) {
      if (control.toLowerCase().includes(buttons.toLowerCase())) return control;
      return `${buttons} · ${control}`;
    }
    return buttons || control || "—";
  }

  function renderWheel() {
    if (!items.length) {
      wheelEl.innerHTML = `<div class="overlay-detail" style="padding:24px;">No games match your search.</div>`;
      countEl.textContent = "0 shown";
      renderPreview(null);
      return;
    }
    wheelEl.innerHTML = items.map((g, i) => `
      <button type="button" class="wheel-item ${i === selectedIndex ? "is-selected" : ""}" data-index="${i}" aria-label="${escapeHtml(g.title)}" aria-pressed="${i === selectedIndex}">
        <span class="wheel-title">${escapeHtml(g.title)}</span>
        <span class="wheel-meta">${escapeHtml([g.manufacturer, g.year].filter(Boolean).join(" • ") || g.system)}</span>
      </button>`).join("");
    countEl.textContent = `${items.length} shown`;
    wheelEl.querySelectorAll(".wheel-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.index);
        if (idx === selectedIndex) {
          // second click on selected item starts play
          tryAutoPlay();
          return;
        }
        selectedIndex = idx;
        renderWheel();
        renderPreview(getSelected());
        ensureSelectedVisible();
      });
    });
    ensureSelectedVisible();
  }

  function ensureSelectedVisible() {
    const sel = wheelEl.querySelector(".wheel-item.is-selected");
    if (sel) sel.scrollIntoView({ block: "nearest" });
  }

  function setPreviewImage(url, alt) {
    const img = preview.img;
    const shot = preview.shot;
    const fallback = preview.artFallback;
    if (!url) {
      img.hidden = true;
      img.removeAttribute("src");
      shot.hidden = true;
      shot.removeAttribute("src");
      fallback.hidden = false;
      return;
    }
    fallback.hidden = true;
    img.hidden = false;
    img.alt = alt || "";
    img.src = url;
    img.onerror = () => { img.hidden = true; img.removeAttribute("src"); fallback.hidden = false; };
    shot.hidden = false;
    shot.alt = alt || "";
    shot.src = url;
    shot.onerror = () => { shot.hidden = true; shot.removeAttribute("src"); };
  }

  function renderPreview(g) {
    if (!g) {
      preview.title.textContent = "No game selected";
      preview.system.textContent = "MAME / ARCADE";
      preview.meta.textContent = "";
      preview.desc.textContent = "No catalog entry is selected.";
      preview.maker.textContent = "—";
      preview.year.textContent = "—";
      preview.rom.textContent = "—";
      preview.status.textContent = "—";
      preview.logo.textContent = "ARC";
      preview.sub.textContent = "Arcade";
      preview.bg.style.background = "";
      setPreviewImage("", "");
      preview.note.textContent = "No ROM is bundled or downloaded. Use your own legally obtained ROM file.";
      return;
    }
    preview.title.textContent = g.title;
    preview.system.textContent = `${(g.system || "mame").toUpperCase()} / ${(g.core || "arcade").toUpperCase()}`;
    const dev = displayDeveloper(g);
    const buttonsControl = formatButtonsControl(g);
    const metaBits = [dev !== "—" ? dev : g.manufacturer, g.year, g.genre, g.players ? `${g.players}P` : "", buttonsControl !== "—" ? buttonsControl : null, g.romFileName].filter(Boolean);
    preview.meta.textContent = metaBits.join("  •  ");
    preview.desc.textContent = g.description || "Load your own legally obtained ROM file to play.";
    preview.maker.textContent = dev;
    preview.year.textContent = g.year ? String(g.year) : "—";
    preview.rom.textContent = [g.romFileName, g.core].filter(Boolean).join(" / ") || "—";
    preview.status.textContent = [g.genre || null, g.players ? `${g.players} players` : null, buttonsControl !== "—" ? buttonsControl : null].filter(Boolean).join(" • ") || g.status || "—";
    preview.logo.textContent = initials(g.title);
    preview.sub.textContent = dev !== "—" ? dev : "Arcade";
    preview.bg.style.background = colorFor(g.id || g.title);
    const img = g.image || (g.id ? `https://adb.arcadeitalia.net/media/mame/machines/${encodeURIComponent(g.id)}/ingame` : "");
    setPreviewImage(img, g.title);
    const sourceHint = g.romUrl ? "configured web source" : `./roms/${g.romFileName || "<rom>.zip"}`;
    preview.note.textContent = `Selected: ${g.title}. Play will try the ${sourceHint} first, or you can pick a local ROM file. No ROM is bundled in this repo.`;
  }

  function applyFilter() {
    const q = searchInput.value.trim().toLowerCase();
    const all = Catalog.getAll();
    const filtered = all.filter((g) => {
      if (!q) return true;
      const hay = [g.title, g.manufacturer, g.id, String(g.year || ""), ...(g.tags||[])].join(" ").toLowerCase();
      return hay.includes(q);
    });
    const MAX = 250;
    const capped = !q && filtered.length > MAX;
    items = capped ? filtered.slice(0, MAX) : filtered;
    selectedIndex = 0;
    renderWheel();
    renderPreview(getSelected());
    if (capped) countEl.textContent = `${items.length} shown (${filtered.length} total — type to search)`;
  }

  function moveSelection(delta) {
    if (!items.length) return;
    selectedIndex = (selectedIndex + delta + items.length) % items.length;
    renderWheel();
    renderPreview(getSelected());
  }

  function moveSelectionClamped(delta) {
    if (!items.length) return;
    const next = Math.max(0, Math.min(items.length - 1, selectedIndex + delta));
    if (next === selectedIndex) return;
    selectedIndex = next;
    renderWheel();
    renderPreview(getSelected());
  }

  function launchSelected(file) {
    const g = getSelected();
    if (!g || !file) return;
    Player.launch(g, file);
  }

  async function tryAutoPlay() {
    const g = getSelected();
    if (!g) return;
    const name = (g.romFileName || `${g.id}.zip`).trim();
    const localUrl = `./roms/${encodeURIComponent(name)}`;

    // Web ROM source (same pattern as the original SF2 page): pass URL directly to EmulatorJS.
    if (g.romUrl) {
      statusEl.textContent = `Loading ${g.title}…`;
      Player.launch(g, g.romUrl);
      return;
    }

    // Local ROM file (user-supplied, served from ./roms/): check then load.
    statusEl.textContent = `Looking for local ROM (${name})…`;
    try {
      const res = await fetch(localUrl, { method: "HEAD", cache: "no-store" });
      if (res.ok) {
        statusEl.textContent = `Loading ROM: ${localUrl}`;
        Player.launch(g, localUrl);
        return;
      }
      if (res.status === 405 || res.status === 501) {
        const res2 = await fetch(localUrl, { method: "GET", cache: "no-store", headers: { Range: "bytes=0-0" } });
        if (res2.ok || res2.status === 206) {
          statusEl.textContent = `Loading ROM: ${localUrl}`;
          Player.launch(g, localUrl);
          return;
        }
      }
    } catch (_) {
      // ignore and fall back
    }

    statusEl.textContent = `No local ROM found at ${localUrl}. Choose your own ${name} file.`;
    playInput.click();
  }

  function getActivePresetName() {
    if (window.WWWMAMEControls && typeof window.WWWMAMEControls.readStoredPreset === "function") {
      return window.WWWMAMEControls.readStoredPreset(getStorage());
    }
    return "gamepad";
  }

  function bindInput() {
    searchInput.addEventListener("input", applyFilter);

    $("#play-btn").addEventListener("click", tryAutoPlay);

    playInput.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) launchSelected(file);
      playInput.value = "";
    });

    document.addEventListener("keydown", (e) => {
      if (!$("#help-panel").hidden || !$("#testpad-panel").hidden) return;
      if (!$("#player-view").hidden) return;
      const preset = getActivePresetName();
      const isWasd = preset === "keyboard-wasd";
      const isArrows = preset === "keyboard-arrows" || preset === "keyboard-default" || preset === "gamepad";

      const down = e.key === "ArrowDown" || (isWasd && (e.code === "KeyS" || e.key.toLowerCase() === "s"));
      const up = e.key === "ArrowUp" || (isWasd && (e.code === "KeyW" || e.key.toLowerCase() === "w"));
      const launch = e.key === "Enter" && document.activeElement !== searchInput;

      if (down) { e.preventDefault(); moveSelection(1); }
      else if (up) { e.preventDefault(); moveSelection(-1); }
      else if (launch) {
        const g = getSelected();
        if (g) { e.preventDefault(); tryAutoPlay(); }
      } else if (isWasd && !e.ctrlKey && !e.metaKey && !e.altKey && document.activeElement !== searchInput) {
        // Convenience: allow W/S navigation only; ignore other keys so typing in search still works.
        void isArrows;
      }
    });
  }

  function bindHelp() {
    const panel = $("#help-panel");
    if (!panel) return;
    const controls = window.WWWMAMEControls;
    if (!controls) {
      console.error("Control presets unavailable");
      return;
    }

    const tabsEl = $("#control-config-tabs");
    const tabpanel = $("#controls-tabpanel");
    const keyboardVisual = $("#keyboard-visual");
    const visualImg = $("#controls-visual-img");
    const gamepadLive = $("#gamepad-live-status");
    const referenceEl = $("#controls-reference");
    const noteEl = $("#controls-note");
    const activeStatusEl = $("#preset-active-status");
    const applyBtn = $("#preset-apply-btn");
    const closeBtn = $("#close-help");
    const tabs = Array.from(panel.querySelectorAll(".config-tab[data-config]"));

    let previewPreset = controls.readStoredPreset(getStorage());
    let lastFocused = null;
    let gamepadRaf = null;
    let storageWarning = "";

    const specialLabels = {
      ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→",
      Space: "Space", Enter: "Enter", Tab: "Tab", Backspace: "⌫",
      ShiftLeft: "Shift", ShiftRight: "Shift", ControlLeft: "Ctrl", ControlRight: "Ctrl",
      AltLeft: "Alt", AltRight: "Alt", CapsLock: "Caps", Backquote: "`",
      Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]",
      Backslash: "\\", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/",
    };

    function keyLabel(code) {
      if (specialLabels[code]) return specialLabels[code];
      if (code.startsWith("Key")) return code.slice(3).toUpperCase();
      if (code.startsWith("Digit")) return code.slice(5);
      return code;
    }

    function keycap(binding) {
      const attrs = [];
      if (binding.key) attrs.push(`data-key="${escapeHtml(binding.key)}"`);
      if (binding.pad) attrs.push(`data-pad="${escapeHtml(binding.pad)}"`);
      if (binding.title) attrs.push(`title="${escapeHtml(binding.title)}"`);
      const label = escapeHtml(binding.label || binding.key || "?");
      return `<kbd ${attrs.join(" ")}>${label}</kbd>`;
    }

    function keycaps(list) {
      return list.map(keycap).join("");
    }

    function refRow(label, keysHtml) {
      return `<div class="ref-row"><span class="ref-label">${escapeHtml(label)}</span><span class="ref-keys">${keysHtml}</span></div>`;
    }

    function refGroup(title, rows) {
      return `<section class="ref-group"><h3 class="ref-title">${escapeHtml(title)}</h3>${rows.join("")}</section>`;
    }

    function actionKeycaps(presetName) {
      return controls.getActionKeys(presetName).map((key, i) => keycap({
        key,
        label: key.toUpperCase(),
        title: `Button ${i + 1}`,
      }));
    }

    function movementKeycaps(presetName) {
      return controls.getMovementKeys(presetName).map((k) => keycap(k));
    }

    function renderReference() {
      if (!referenceEl) return;
      const isGamepad = previewPreset === "gamepad";
      referenceEl.classList.toggle("is-gamepad", isGamepad);
      if (isGamepad) {
        const inGame = [
          refRow("Move", keycaps([
            { label: "D-Pad", pad: "dpad" },
            { label: "Left Stick", pad: "stick" },
          ])),
          refRow("Buttons", keycaps([
            { label: "A", pad: "a" }, { label: "B", pad: "b" },
            { label: "X", pad: "x" }, { label: "Y", pad: "y" },
            { label: "L1", pad: "l1" }, { label: "R1", pad: "r1" },
          ])),
          refRow("Coin", keycaps([{ label: "View / Select", pad: "select" }])),
          refRow("Start", keycaps([{ label: "Menu / Start", pad: "start" }])),
        ];
        const fallback = [
          refRow("Move", movementKeycaps("keyboard-default")),
          refRow("Buttons", actionKeycaps("keyboard-default")),
          refRow("Coin / Start", keycaps([{ key: "5", label: "5" }, { key: "1", label: "1" }])),
        ];
        const launcher = [
          refRow("Browse", keycaps([
            { label: "D-Pad ↑↓", pad: "dpad" },
            { label: "Left Stick", pad: "stick" },
          ])),
          refRow("Launch", keycaps([
            { label: "A", pad: "a" }, { label: "Start", pad: "start" },
          ])),
        ];
        referenceEl.innerHTML = refGroup("In game", inGame)
          + refGroup("Keyboard fallback", fallback)
          + refGroup("Launcher", launcher);
        return;
      }

      const inGame = [
        refRow("Move", movementKeycaps(previewPreset)),
        refRow("Buttons 1–6", actionKeycaps(previewPreset)),
        refRow("Coin", keycaps([{ key: "5", label: "5" }])),
        refRow("Start", keycaps([{ key: "1", label: "1" }])),
      ];
      const launcher = [
        refRow("Browse", keycaps([
          { key: "up arrow", label: "↑" },
          { key: "down arrow", label: "↓" },
        ])),
        refRow("Launch", keycaps([{ key: "enter", label: "Enter" }])),
      ];
      referenceEl.innerHTML = refGroup("In game", inGame) + refGroup("Launcher", launcher);
    }

    function keyboardRowsHtml() {
      const mapping = controls.getKeyboardVisualMap(previewPreset);
      const rows = [
        ["Backquote", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0", "Minus", "Equal", "Backspace:w-200"],
        ["Tab:w-150", "KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyO", "KeyP", "BracketLeft", "BracketRight", "Backslash:w-150"],
        ["CapsLock:w-175", "KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL", "Semicolon", "Quote", "Enter:w-225"],
        ["ShiftLeft:w-225", "KeyZ", "KeyX", "KeyC", "KeyV", "KeyB", "KeyN", "KeyM", "Comma", "Period", "Slash", "ShiftRight:w-225"],
        ["ControlLeft:w-150", "AltLeft:w-125", "Space:w-625", "AltRight:w-125", "ControlRight:w-150", "ArrowLeft", "ArrowUp", "ArrowDown", "ArrowRight"],
      ];
      return rows.map((row) => `<div class="kb-row">${row.map((entry) => {
        const [code, widthClass] = entry.split(":");
        const action = mapping[code] || "";
        const key = controls.codeToKey(code);
        const cls = `kb-key${action ? " is-mapped" : ""}${widthClass ? " " + widthClass : ""}`;
        const sub = action ? `<span class="kb-sub">${escapeHtml(action)}</span>` : `<span class="kb-sub">&nbsp;</span>`;
        return `<div class="${cls}" data-key="${escapeHtml(key)}" data-code="${escapeHtml(code)}" aria-label="${escapeHtml(keyLabel(code) + (action ? " — " + action : ""))}"><span class="kb-main">${escapeHtml(keyLabel(code))}</span>${sub}</div>`;
      }).join("")}</div>`).join("");
    }

    function compactKeyboardHtml() {
      const actionKeys = controls.getActionKeys(previewPreset).map((key, i) => ({
        key,
        label: key.toUpperCase(),
        sub: `B${i + 1}`,
        title: `Button ${i + 1}`,
      }));
      const cluster = (title, keys) => `<div class="kb-cluster"><span class="kb-cluster-label">${escapeHtml(title)}</span>${keys.map((k) => `<div class="kb-key is-mapped" data-key="${escapeHtml(k.key)}" title="${escapeHtml(k.title || "")}"><span class="kb-main">${escapeHtml(k.label)}</span><span class="kb-sub">${escapeHtml(k.sub || "")}</span></div>`).join("")}</div>`;
      const coinStart = [
        { key: "5", label: "5", sub: "Coin", title: "Coin" },
        { key: "1", label: "1", sub: "Start", title: "Start" },
      ];
      return `<div class="kb-compact">${cluster("Move", controls.getMovementKeys(previewPreset))}${cluster("Buttons", actionKeys)}${cluster("Coin / Start", coinStart)}</div>`;
    }

    function renderKeyboard() {
      if (!keyboardVisual) return;
      keyboardVisual.innerHTML = `<div class="kb-full">${keyboardRowsHtml()}</div>${compactKeyboardHtml()}`;
    }

    function renderGamepadStatus() {
      if (!gamepadLive) return;
      const chips = [
        ["a", "A"], ["b", "B"], ["x", "X"], ["y", "Y"], ["l1", "L1"], ["r1", "R1"],
        ["select", "View"], ["start", "Menu"], ["dpad", "D-Pad"],
      ];
      gamepadLive.innerHTML = `<div class="pad-status-line" id="pad-status-line">Gamepad: checking…</div><div class="pad-chips">${chips.map(([pad, label]) => `<span class="pad-chip" data-pad="${pad}">${label}</span>`).join("")}</div>`;
    }

    function updateGamepadStatus() {
      if (panel.hidden || previewPreset !== "gamepad") return;
      const gp = getPad();
      const line = $("#pad-status-line");
      if (line) {
        const text = gp
          ? `Gamepad: <strong>${escapeHtml(gp.id || "connected")}</strong>`
          : "Gamepad: not detected. Press any button.";
        if (line.dataset.text !== text) {
          line.innerHTML = text;
          line.dataset.text = text;
        }
      }
      const pressed = new Set();
      if (gp) {
        const padMap = { 0: "a", 1: "b", 2: "x", 3: "y", 4: "l1", 5: "r1", 8: "select", 9: "start", 12: "dpad", 13: "dpad", 14: "dpad", 15: "dpad" };
        for (const [idx, pad] of Object.entries(padMap)) {
          if (gp.buttons[idx] && gp.buttons[idx].pressed) pressed.add(pad);
        }
        const axes = gp.axes || [];
        if (Math.abs(axes[0] || 0) > 0.5 || Math.abs(axes[1] || 0) > 0.5) pressed.add("stick");
      }
      panel.querySelectorAll("[data-pad]").forEach((el) => {
        if (el.classList.contains("pad-chip") || el.tagName === "KBD") {
          el.classList.toggle("is-pressed", pressed.has(el.dataset.pad));
        }
      });
    }

    function pollGamepad() {
      if (panel.hidden || previewPreset !== "gamepad") {
        gamepadRaf = null;
        return;
      }
      updateGamepadStatus();
      gamepadRaf = requestAnimationFrame(pollGamepad);
    }

    function startGamepadPolling() {
      if (gamepadRaf || panel.hidden || previewPreset !== "gamepad") return;
      gamepadRaf = requestAnimationFrame(pollGamepad);
    }

    function stopGamepadPolling() {
      if (gamepadRaf) {
        cancelAnimationFrame(gamepadRaf);
        gamepadRaf = null;
      }
      panel.querySelectorAll("[data-pad]").forEach((el) => el.classList.remove("is-pressed"));
    }

    function clearPressed() {
      panel.querySelectorAll(".is-pressed").forEach((el) => el.classList.remove("is-pressed"));
    }

    function highlightFromEvent(event, pressed) {
      if (panel.hidden) return false;
      const key = controls.normalizeEventKey(event.key);
      let matched = false;
      panel.querySelectorAll(`[data-key="${CSS.escape(key)}"]`).forEach((el) => {
        if (el.classList.contains("kb-key") && !el.classList.contains("is-mapped")) return;
        el.classList.toggle("is-pressed", pressed);
        matched = true;
      });
      return matched;
    }

    function updateStatus() {
      if (!activeStatusEl) return;
      const active = controls.readStoredPreset(getStorage());
      const activeMeta = controls.getPresetMeta(active);
      const meta = controls.getPresetMeta(previewPreset);
      const isActive = active === previewPreset;
      const warning = storageWarning ? ` <span class="muted">· ${escapeHtml(storageWarning)}</span>` : "";
      if (isActive) {
        activeStatusEl.innerHTML = `Active preset: <strong>${escapeHtml(meta.label)}</strong> <span class="muted">· press keys to test</span>${warning}`;
      } else {
        activeStatusEl.innerHTML = `Previewing <strong>${escapeHtml(meta.label)}</strong> · active: ${escapeHtml(activeMeta.label)} <span class="muted">· applies next launch · press keys to test</span>${warning}`;
      }
      activeStatusEl.classList.toggle("is-preview", !isActive);
      if (applyBtn) {
        applyBtn.disabled = isActive;
        applyBtn.textContent = isActive ? "Active preset" : "Use this preset";
        applyBtn.classList.toggle("is-active", isActive);
      }
    }

    function syncUI() {
      const meta = controls.getPresetMeta(previewPreset);
      tabs.forEach((tab) => {
        const active = tab.dataset.config === previewPreset;
        tab.classList.toggle("is-active", active);
        tab.setAttribute("aria-selected", active ? "true" : "false");
        tab.tabIndex = active ? 0 : -1;
      });
      const activeTab = tabs.find((tab) => tab.dataset.config === previewPreset);
      if (activeTab && tabpanel) tabpanel.setAttribute("aria-labelledby", activeTab.id);
      renderReference();
      if (noteEl) noteEl.textContent = meta.note;
      if (meta.type === "keyboard") {
        if (keyboardVisual) keyboardVisual.classList.add("is-visible");
        if (visualImg) visualImg.hidden = true;
        if (gamepadLive) gamepadLive.classList.remove("is-visible");
        renderKeyboard();
        stopGamepadPolling();
      } else {
        if (keyboardVisual) keyboardVisual.classList.remove("is-visible");
        if (visualImg) {
          visualImg.hidden = false;
          visualImg.src = meta.image;
          visualImg.alt = meta.imageAlt;
        }
        if (gamepadLive) gamepadLive.classList.add("is-visible");
        renderGamepadStatus();
        startGamepadPolling();
      }
      updateStatus();
      clearPressed();
    }

    function activatePreset(name, focusTab) {
      previewPreset = controls.normalizePresetName(name);
      syncUI();
      if (focusTab) {
        const tab = tabs.find((t) => t.dataset.config === previewPreset);
        if (tab) tab.focus({ preventScroll: true });
      }
    }

    function trapFocus(event) {
      const nodes = Array.from(panel.querySelectorAll('button:not([disabled]), [href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])'))
        .filter((el) => el.offsetParent !== null);
      if (!nodes.length) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    function onDocumentKeyDown(event) {
      if (panel.hidden) return;
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key === "Tab") {
        trapFocus(event);
        return;
      }
      if (tabsEl && tabsEl.contains(document.activeElement) && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
        return;
      }
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (document.activeElement && document.activeElement.isContentEditable)) return;
      const matched = highlightFromEvent(event, true);
      const scrollRegion = document.activeElement === tabpanel || tag === "SUMMARY";
      if (matched && !scrollRegion && tag !== "BUTTON" && (event.key.startsWith("Arrow") || event.key === " ")) {
        event.preventDefault();
      }
    }

    function onDocumentKeyUp(event) {
      if (!panel.hidden) highlightFromEvent(event, false);
    }

    function open() {
      if (window.Player && typeof window.Player.pauseForOverlay === "function") {
        window.Player.pauseForOverlay("controls");
      }
      if (!$("#testpad-panel").hidden) $("#close-testpad").click();
      lastFocused = document.activeElement;
      previewPreset = controls.readStoredPreset(getStorage());
      storageWarning = "";
      panel.hidden = false;
      syncUI();
      if (closeBtn) closeBtn.focus({ preventScroll: true });
    }

    function close() {
      if (panel.hidden) return;
      panel.hidden = true;
      stopGamepadPolling();
      clearPressed();
      if (window.Player && typeof window.Player.resumeFromOverlay === "function") {
        window.Player.resumeFromOverlay("controls");
      }
      if (lastFocused && typeof lastFocused.focus === "function") {
        lastFocused.focus({ preventScroll: true });
      }
      lastFocused = null;
    }

    tabs.forEach((tab) => {
      tab.addEventListener("click", () => activatePreset(tab.dataset.config));
    });

    if (tabsEl) {
      tabsEl.addEventListener("keydown", (event) => {
        const current = tabs.indexOf(document.activeElement);
        if (current === -1) return;
        let next = null;
        if (event.key === "ArrowRight") next = (current + 1) % tabs.length;
        else if (event.key === "ArrowLeft") next = (current - 1 + tabs.length) % tabs.length;
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = tabs.length - 1;
        if (next === null) return;
        event.preventDefault();
        activatePreset(tabs[next].dataset.config, true);
      });
    }

    if (applyBtn) {
      applyBtn.addEventListener("click", () => {
        const ok = controls.writeStoredPreset(getStorage(), previewPreset);
        storageWarning = ok ? "" : "session only — browser storage is unavailable";
        syncUI();
        const activeTab = tabs.find((tab) => tab.dataset.config === previewPreset);
        if (activeTab) activeTab.focus({ preventScroll: true });
      });
    }

    if (closeBtn) closeBtn.addEventListener("click", close);
    panel.addEventListener("click", (event) => {
      if (event.target === panel) close();
    });
    const topControlsBtn = $("#controls-btn");
    if (topControlsBtn) topControlsBtn.addEventListener("click", open);
    const playerControlsBtn = $("#player-controls-btn");
    if (playerControlsBtn) playerControlsBtn.addEventListener("click", open);

    document.addEventListener("keydown", onDocumentKeyDown);
    document.addEventListener("keyup", onDocumentKeyUp);
    window.addEventListener("blur", clearPressed);

    window.ControlPresets = {
      getActive: () => controls.readStoredPreset(getStorage()),
      open,
    };

    // Initial sync while hidden so the first open is instant.
    syncUI();
  }

  function getPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) if (p && p.connected) return p;
    return null;
  }

  function bindTestpad() {
    const panel = $("#testpad-panel");
    const status = $("#testpad-status");
    const dot = $("#testpad-stick-dot");
    const ax0 = $("#testpad-ax0"), ax1 = $("#testpad-ax1"), dpad = $("#testpad-dpad");
    let raf = null;
    function renderPad() {
      if (panel.hidden) { raf = null; return; }
      const gp = getPad();
      status.textContent = gp ? `Connected: ${gp.id}` : "No gamepad detected. Press any button.";
      status.style.color = gp ? "#d8d2c7" : "#ffcc66";
      panel.querySelectorAll(".testpad-btn[data-idx]").forEach((b) => {
        const i = Number(b.dataset.idx); b.classList.toggle("is-pressed", !!(gp && gp.buttons[i] && gp.buttons[i].pressed));
      });
      const x = gp?.axes?.[0] || 0, y = gp?.axes?.[1] || 0;
      ax0.textContent = x.toFixed(2); ax1.textContent = y.toFixed(2);
      dot.style.left = (50 + Math.max(-1,Math.min(1,x))*35) + "%";
      dot.style.top = (50 + Math.max(-1,Math.min(1,y))*35) + "%";
      const dirs = []; if (gp?.buttons?.[12]?.pressed) dirs.push("Up"); if (gp?.buttons?.[13]?.pressed) dirs.push("Down"); if (gp?.buttons?.[14]?.pressed) dirs.push("Left"); if (gp?.buttons?.[15]?.pressed) dirs.push("Right");
      dpad.textContent = dirs.join("+") || "—";
      raf = requestAnimationFrame(renderPad);
    }
    let lastFocused = null;
    function trapFocus(e) {
      const nodes = Array.from(panel.querySelectorAll('button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
        .filter((el) => el.offsetParent !== null);
      if (!nodes.length) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    function open() {
      if (window.Player && typeof window.Player.pauseForOverlay === "function") window.Player.pauseForOverlay("testpad");
      if (!$("#help-panel").hidden) $("#close-help").click();
      lastFocused = document.activeElement;
      panel.hidden = false;
      if (!raf) raf = requestAnimationFrame(renderPad);
      $("#close-testpad").focus({ preventScroll: true });
    }
    function close() {
      if (panel.hidden) return;
      panel.hidden = true;
      if (raf) { cancelAnimationFrame(raf); raf = null; }
      if (window.Player && typeof window.Player.resumeFromOverlay === "function") window.Player.resumeFromOverlay("testpad");
      if (lastFocused && typeof lastFocused.focus === "function") lastFocused.focus({ preventScroll: true });
      lastFocused = null;
    }
    $("#testpad-btn").addEventListener("click", open);
    const pt = $("#player-testpad-btn"); if (pt) pt.addEventListener("click", open);
    $("#close-testpad").addEventListener("click", close);
    panel.addEventListener("click", (e) => { if (e.target === panel) close(); });
    document.addEventListener("keydown", (e) => {
      if (panel.hidden) return;
      if (e.key === "Escape") { e.preventDefault(); close(); return; }
      if (e.key === "Tab") trapFocus(e);
    });
  }

  function bindLauncherGamepad() {
    // Allow navigating the game wheel with a gamepad (Steam Deck / Xbox / etc).
    // D-pad up/down or left stick up/down moves selection; A or Start launches.
    let heldDir = 0;
    let nextRepeat = 0;
    let prevA = false;
    let prevStart = false;
    let suppressLaunch = false;
    const REPEAT_DELAY = 320;
    const REPEAT_RATE = 110;
    const DEADZONE = 0.55;

    function poll() {
      requestAnimationFrame(poll);
      const launcherHidden = $("#launcher").hidden;
      const playerVisible = !$("#player-view").hidden;
      const modalOpen = !$("#help-panel").hidden || !$("#testpad-panel").hidden;
      if (launcherHidden || playerVisible || modalOpen) {
        heldDir = 0; prevA = false; prevStart = false;
        suppressLaunch = true;
        return;
      }
      const gp = getPad();
      if (!gp) { heldDir = 0; return; }

      const up = !!(gp.buttons[12] && gp.buttons[12].pressed) || (gp.axes[1] || 0) < -DEADZONE;
      const down = !!(gp.buttons[13] && gp.buttons[13].pressed) || (gp.axes[1] || 0) > DEADZONE;
      const dir = up && !down ? -1 : down && !up ? 1 : 0;
      const now = performance.now();

      if (dir !== 0) {
        if (dir !== heldDir) {
          moveSelection(dir);
          heldDir = dir;
          nextRepeat = now + REPEAT_DELAY;
        } else if (now >= nextRepeat) {
          moveSelection(dir);
          nextRepeat = now + REPEAT_RATE;
        }
      } else {
        heldDir = 0;
      }

      // A (0) or Start (9) launches the selected game.
      const a = !!(gp.buttons[0] && gp.buttons[0].pressed);
      const start = !!(gp.buttons[9] && gp.buttons[9].pressed);
      if (suppressLaunch) {
        // Closing a modal while A/Start is held must not instantly launch a game.
        if (!a && !start) suppressLaunch = false;
        prevA = a;
        prevStart = start;
        return;
      }
      if ((a && !prevA) || (start && !prevStart)) {
        // Only trigger when the action is a fresh press.
        const active = document.activeElement;
        const typing = active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.isContentEditable);
        if (!typing) tryAutoPlay();
      }
      prevA = a;
      prevStart = start;
    }
    requestAnimationFrame(poll);
  }

  function bindPWA() {
    let deferred = null;
    const btn = $("#install-btn");
    window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; btn.hidden = false; });
    btn.addEventListener("click", async () => { if (!deferred) return; deferred.prompt(); try { await deferred.userChoice; } catch {} deferred = null; btn.hidden = true; });
    if ("serviceWorker" in navigator) window.addEventListener("load", () => { navigator.serviceWorker.register("./sw.js").catch(() => {}); });
  }

  async function init() {
    bindInput();
    bindHelp();
    bindTestpad();
    bindLauncherGamepad();
    bindPWA();
    try {
      await Catalog.load();
      applyFilter();
      statusEl.textContent = "Catalog loaded. Select a game and press Play (auto-loads ./roms/<rom>.zip when present) or pick a ROM file.";
    } catch (e) {
      statusEl.textContent = `Catalog load failed: ${e.message || e}`;
      console.error(e);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
