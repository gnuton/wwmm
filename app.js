(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);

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
    try { return localStorage.getItem("wwwmame.controlPreset") || "gamepad"; } catch (_) { return "gamepad"; }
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
    const navLabel = $("#preset-nav-label");
    const counterEl = $("#preset-counter");
    const layoutBadge = $("#layout-badge");
    const gamepadBadge = $("#gamepad-badge");
    const keyboardVisual = $("#keyboard-visual");
    const legendEl = $("#preset-legend");
    const activeNameEl = $("#preset-active-name");
    const applyBtn = $("#preset-apply-btn");
    const prevBtn = $("#preset-prev");
    const nextBtn = $("#preset-next");
    const STORAGE_KEY = "wwwmame.controlPreset";

    const configs = {
      "gamepad": {
        label: "Steam Deck / Gamepad",
        type: "gamepad",
        img: "assets/controls-steamdeck.svg",
        alt: "Steam Deck gamepad control mapping",
        move: `<kbd>D-Pad</kbd><span class="muted">/</span><kbd>Left Stick</kbd>`,
        buttons: `<kbd>A</kbd><kbd>B</kbd><kbd>X</kbd><kbd>Y</kbd><span class="muted">/</span><kbd>L1</kbd><kbd>R1</kbd>`,
        coin: `<kbd>View / Select</kbd><span class="muted">/</span><kbd>Menu / Start</kbd>`,
        launcher: `<kbd>D-Pad ↑↓</kbd><span class="muted">or</span><kbd>Stick</kbd><span class="muted">·</span><kbd>A</kbd><span class="muted">/</span><kbd>Start</kbd> play`,
        note: `Recommended on Steam Deck / PC gamepad: use D-Pad or left stick to browse, then press <kbd>A</kbd> (or Start) to launch. This preset is applied to EmulatorJS on launch (gamepad defaults + keyboard fallback).`
      },
      "keyboard-arrows": {
        label: "Keyboard: Arrows",
        type: "keyboard",
        img: "assets/controls-keyboard-arrows.svg",
        alt: "Keyboard arrows arcade control mapping",
        move: `<kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd>`,
        buttons: `<kbd>Z</kbd><kbd>X</kbd><kbd>C</kbd> <span class="muted">/</span> <kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>`,
        coin: `<kbd>5</kbd><span class="muted">/</span><kbd>1</kbd>`,
        launcher: `<kbd>↑</kbd><kbd>↓</kbd> select <span class="muted">·</span> <kbd>Enter</kbd> play`,
        note: `Arcade-style keyboard layout applied to EmulatorJS on launch. Arrow keys move; left-hand keys handle actions. Coin/Start use <kbd>5</kbd> and <kbd>1</kbd> (classic MAME).`,
        mapping: {
          "ArrowUp":"Up", "ArrowDown":"Down", "ArrowLeft":"Left", "ArrowRight":"Right",
          "KeyZ":"Btn 1", "KeyX":"Btn 2", "KeyC":"Btn 3",
          "KeyA":"Btn 4", "KeyS":"Btn 5", "KeyD":"Btn 6",
          "Digit5":"Coin", "Digit1":"Start"
        }
      },
      "keyboard-wasd": {
        label: "Keyboard: WASD",
        type: "keyboard",
        img: "assets/controls-keyboard-wasd.svg",
        alt: "Keyboard WASD control mapping",
        move: `<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>`,
        buttons: `<kbd>J</kbd><kbd>K</kbd><kbd>L</kbd> <span class="muted">/</span> <kbd>U</kbd><kbd>I</kbd><kbd>O</kbd>`,
        coin: `<kbd>5</kbd><span class="muted">/</span><kbd>1</kbd>`,
        launcher: `<kbd>↑</kbd><kbd>↓</kbd> select <span class="muted">·</span> <kbd>Enter</kbd> play`,
        note: `Comfortable PC layout applied to EmulatorJS on launch: WASD for movement and right-hand keys for actions. In the launcher, use <kbd>↑</kbd>/<kbd>↓</kbd> and <kbd>Enter</kbd> (or a gamepad).`,
        mapping: {
          "KeyW":"Up", "KeyS":"Down", "KeyA":"Left", "KeyD":"Right",
          "KeyJ":"Btn 1", "KeyK":"Btn 2", "KeyL":"Btn 3",
          "KeyU":"Btn 4", "KeyI":"Btn 5", "KeyO":"Btn 6",
          "Digit5":"Coin", "Digit1":"Start"
        }
      },
      "keyboard-default": {
        label: "Keyboard: Default",
        type: "keyboard",
        img: "assets/controls-keyboard-default.svg",
        alt: "Default keyboard control mapping",
        move: `<kbd>Arrows</kbd>`,
        buttons: `<kbd>J</kbd><kbd>K</kbd><kbd>L</kbd> <span class="muted">/</span> <kbd>U</kbd><kbd>I</kbd><kbd>O</kbd>`,
        coin: `<kbd>5</kbd><span class="muted">/</span><kbd>1</kbd>`,
        launcher: `<kbd>↑</kbd><kbd>↓</kbd> select <span class="muted">·</span> <kbd>Enter</kbd> play`,
        note: `Default keyboard mapping applied to EmulatorJS on launch (arrows + JKL/UIO, Coin 5 / Start 1). You can still remap inside the EmulatorJS menu if needed.`,
        mapping: {
          "ArrowUp":"Up", "ArrowDown":"Down", "ArrowLeft":"Left", "ArrowRight":"Right",
          "KeyJ":"Btn 1", "KeyK":"Btn 2", "KeyL":"Btn 3",
          "KeyU":"Btn 4", "KeyI":"Btn 5", "KeyO":"Btn 6",
          "Digit5":"Coin", "Digit1":"Start"
        }
      }
    };
    const presetOrder = ["gamepad", "keyboard-arrows", "keyboard-wasd", "keyboard-default"];
    let activeControlConfig = presetOrder.includes(localStorage.getItem(STORAGE_KEY)) ? localStorage.getItem(STORAGE_KEY) : "gamepad";
    let layoutMap = null; // Map-like from navigator.keyboard.getLayoutMap()
    let layoutLabel = "standard";

    function getCodeLabel(code) {
      // Prefer detected layout label for letter/digit keys.
      if (layoutMap && layoutMap.has(code)) {
        const v = String(layoutMap.get(code) || "").toUpperCase();
        if (v) return v;
      }
      const special = {
        ArrowUp:"↑", ArrowDown:"↓", ArrowLeft:"←", ArrowRight:"→",
        Digit1:"1", Digit2:"2", Digit3:"3", Digit4:"4", Digit5:"5", Digit6:"6", Digit7:"7", Digit8:"8", Digit9:"9", Digit0:"0",
        Minus:"-", Equal:"=", BracketLeft:"[", BracketRight:"]", Backslash:"\\",
        Semicolon:";", Quote:"'", Comma:",", Period:".", Slash:"/", Backquote:"`",
        Space:"Space", Enter:"Enter", ShiftLeft:"Shift", ShiftRight:"Shift", Tab:"Tab", ControlLeft:"Ctrl", ControlRight:"Ctrl", AltLeft:"Alt", AltRight:"Alt"
      };
      if (special[code]) return special[code];
      if (code.startsWith("Key")) return code.slice(3);
      if (code.startsWith("Digit")) return code.slice(5);
      return code;
    }

    function keyDef(code, widthClass) {
      return { code, widthClass: widthClass || "" };
    }

    const keyboardRows = [
      [keyDef("Backquote"), keyDef("Digit1"), keyDef("Digit2"), keyDef("Digit3"), keyDef("Digit4"), keyDef("Digit5"), keyDef("Digit6"), keyDef("Digit7"), keyDef("Digit8"), keyDef("Digit9"), keyDef("Digit0"), keyDef("Minus"), keyDef("Equal"), keyDef("Backspace","w-200")],
      [keyDef("Tab","w-150"), keyDef("KeyQ"), keyDef("KeyW"), keyDef("KeyE"), keyDef("KeyR"), keyDef("KeyT"), keyDef("KeyY"), keyDef("KeyU"), keyDef("KeyI"), keyDef("KeyO"), keyDef("KeyP"), keyDef("BracketLeft"), keyDef("BracketRight"), keyDef("Backslash","w-150")],
      [keyDef("CapsLock","w-175"), keyDef("KeyA"), keyDef("KeyS"), keyDef("KeyD"), keyDef("KeyF"), keyDef("KeyG"), keyDef("KeyH"), keyDef("KeyJ"), keyDef("KeyK"), keyDef("KeyL"), keyDef("Semicolon"), keyDef("Quote"), keyDef("Enter","w-225")],
      [keyDef("ShiftLeft","w-225"), keyDef("KeyZ"), keyDef("KeyX"), keyDef("KeyC"), keyDef("KeyV"), keyDef("KeyB"), keyDef("KeyN"), keyDef("KeyM"), keyDef("Comma"), keyDef("Period"), keyDef("Slash"), keyDef("ShiftRight","w-225")],
      [keyDef("ControlLeft","w-150"), keyDef("AltLeft","w-125"), keyDef("Space","w-625"), keyDef("AltRight","w-125"), keyDef("ControlRight","w-150"), keyDef("ArrowLeft"), keyDef("ArrowUp"), keyDef("ArrowDown"), keyDef("ArrowRight")]
    ];

    function renderKeyboard(cfg) {
      if (!keyboardVisual) return;
      const mapping = (cfg && cfg.mapping) || {};
      const rowsHtml = keyboardRows.map((row) => {
        const keys = row.map((k) => {
          const label = getCodeLabel(k.code);
          const action = mapping[k.code] || "";
          const mapped = action ? " is-mapped" : "";
          const sub = action ? `<span class="kb-sub">${escapeHtml(action)}</span>` : `<span class="kb-sub">&nbsp;</span>`;
          const w = k.widthClass ? ` ${k.widthClass}` : "";
          return `<div class="kb-key${mapped}${w}" data-code="${escapeHtml(k.code)}" aria-label="${escapeHtml(label + (action ? ' - ' + action : ''))}"><span class="kb-main">${escapeHtml(label)}</span>${sub}</div>`;
        }).join("");
        return `<div class="kb-row">${keys}</div>`;
      }).join("");
      keyboardVisual.innerHTML = rowsHtml;
    }

    function renderLegend(cfg) {
      if (!legendEl) return;
      if (!cfg || cfg.type !== "keyboard") {
        legendEl.innerHTML = `<span class="legend-item"><span class="legend-dot"></span>Mapped control</span><span class="legend-item"><span class="legend-dot pressed"></span>Pressed now</span><span class="muted">Connect a gamepad to use it in the launcher/player.</span>`;
        return;
      }
      legendEl.innerHTML = `
        <span class="legend-item"><span class="legend-dot"></span>Mapped control</span>
        <span class="legend-item"><span class="legend-dot pressed"></span>Pressed now</span>
        <span class="legend-item"><span class="muted">Detected layout labels are used when your browser exposes them.</span></span>`;
    }

    function updateBadges() {
      if (layoutBadge) {
        layoutBadge.textContent = `Layout: ${layoutLabel}`;
        layoutBadge.classList.toggle("is-detected", layoutLabel !== "standard");
      }
      const gp = getPad();
      if (gamepadBadge) {
        if (gp) {
          gamepadBadge.textContent = "Gamepad: connected";
          gamepadBadge.classList.remove("is-warn");
          gamepadBadge.classList.add("is-detected");
        } else {
          gamepadBadge.textContent = "Gamepad: not detected";
          gamepadBadge.classList.add("is-warn");
          gamepadBadge.classList.remove("is-detected");
        }
      }
      const live = document.getElementById("gamepad-live-status");
      if (live) {
        const cfg = configs[activeControlConfig] || configs.gamepad;
        const show = cfg.type === "gamepad";
        live.classList.toggle("is-visible", show);
        if (show) {
          if (!gp) {
            live.innerHTML = `<strong>Joystick:</strong> not detected. Connect a gamepad and press any button.`;
          } else {
            const pressed = [];
            const names = {0:"A",1:"B",2:"X",3:"Y",4:"L1",5:"R1",8:"Select/Coin",9:"Start",12:"Up",13:"Down",14:"Left",15:"Right"};
            Object.keys(names).forEach((i) => { if (gp.buttons[i] && gp.buttons[i].pressed) pressed.push(names[i]); });
            const axes = (gp.axes || []).slice(0,2).map((v) => Number(v||0).toFixed(2)).join(", ");
            live.innerHTML = `<strong>Joystick:</strong> ${escapeHtml(gp.id || "Gamepad")} <span class="muted">|</span> Axes: ${axes} <span class="muted">|</span> Pressed: ${pressed.length ? escapeHtml(pressed.join(" + ")) : "none"}`;
          }
        }
      }
    }

    async function detectKeyboardLayout() {
      try {
        if (navigator.keyboard && navigator.keyboard.getLayoutMap) {
          layoutMap = await navigator.keyboard.getLayoutMap();
          // Derive a small label: show QWERTY/AZERTY/QWERTZ hint from KeyQ/KeyW/KeyZ/KeyY/KeyA.
          const q = (layoutMap.get("KeyQ") || "q").toLowerCase();
          const w = (layoutMap.get("KeyW") || "w").toLowerCase();
          const z = (layoutMap.get("KeyZ") || "z").toLowerCase();
          const y = (layoutMap.get("KeyY") || "y").toLowerCase();
          const a = (layoutMap.get("KeyA") || "a").toLowerCase();
          let name = `${q}${w}${z}`.toUpperCase();
          if (q === "q" && w === "w" && y === "y") name = "QWERTY";
          if (q === "a" && z === "w") name = "AZERTY";
          if (q === "q" && z === "y") name = "QWERTZ";
          layoutLabel = `detected (${name})`;
          return;
        }
      } catch (_) { /* ignore */ }
      layoutMap = null;
      layoutLabel = "standard (browser API unavailable)";
    }

    function setActivePreset(name, opts) {
      const cfg = configs[name] || configs.gamepad;
      activeControlConfig = name in configs ? name : "gamepad";
      if (opts && opts.persist) {
        try { localStorage.setItem(STORAGE_KEY, activeControlConfig); } catch (_) {}
      }
      if (activeNameEl) activeNameEl.textContent = (configs[activeControlConfig] || configs.gamepad).label;
      if (applyBtn) {
        const isCurrent = localStorage.getItem(STORAGE_KEY) === activeControlConfig;
        applyBtn.textContent = isCurrent ? "Active preset" : "Use this preset";
        applyBtn.disabled = isCurrent;
      }
    }

    function syncControlConfig(name, opts) {
      const cfg = configs[name] || configs.gamepad;
      activeControlConfig = name in configs ? name : "gamepad";
      if (navLabel) navLabel.textContent = cfg.label;
      if (counterEl) counterEl.textContent = `${presetOrder.indexOf(activeControlConfig) + 1} / ${presetOrder.length}`;

      const img = $("#controls-visual-img");
      if (img) { img.src = cfg.img; img.alt = cfg.alt; }
      const move = $("#cfg-move"); if (move) move.innerHTML = cfg.move;
      const buttons = $("#cfg-buttons"); if (buttons) buttons.innerHTML = cfg.buttons;
      const coin = $("#cfg-coin"); if (coin) coin.innerHTML = cfg.coin;
      const launcher = $("#cfg-launcher"); if (launcher) launcher.innerHTML = cfg.launcher;
      const note = $("#controls-note"); if (note) note.innerHTML = cfg.note;

      // Show keyboard visual for keyboard presets, SVG for gamepad.
      if (keyboardVisual) keyboardVisual.classList.toggle("is-visible", cfg.type === "keyboard");
      if (img) img.style.display = cfg.type === "gamepad" ? "" : "none";
      renderKeyboard(cfg);
      renderLegend(cfg);
      updateBadges();

      panel.querySelectorAll(".config-tab[data-config]").forEach((btn) => {
        const active = btn.dataset.config === activeControlConfig;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", active ? "true" : "false");
        btn.tabIndex = active ? 0 : -1;
      });

      if (opts && opts.persist) setActivePreset(activeControlConfig, { persist: true });
      else {
        // keep apply button state in sync
        if (activeNameEl) activeNameEl.textContent = (configs[localStorage.getItem(STORAGE_KEY)] || configs.gamepad).label;
        if (applyBtn) {
          const isCurrent = localStorage.getItem(STORAGE_KEY) === activeControlConfig;
          applyBtn.textContent = isCurrent ? "Active preset" : "Use this preset";
          applyBtn.disabled = isCurrent;
        }
      }
    }

    function movePreset(delta) {
      const idx = Math.max(0, presetOrder.indexOf(activeControlConfig));
      const next = (idx + delta + presetOrder.length) % presetOrder.length;
      syncControlConfig(presetOrder[next]);
    }

    function highlightPressedCodes() {
      // handled via event listeners; this is a no-op placeholder for clarity
    }

    function setKeyPressed(code, pressed) {
      if (!keyboardVisual) return;
      const elKey = keyboardVisual.querySelector(`.kb-key[data-code="${CSS.escape(code)}"]`);
      if (elKey) elKey.classList.toggle("is-pressed", !!pressed);
    }

    function clearPressedKeys() {
      if (!keyboardVisual) return;
      keyboardVisual.querySelectorAll(".kb-key.is-pressed").forEach((n) => n.classList.remove("is-pressed"));
    }

    function onModalKeyDown(e) {
      if (panel.hidden) return;
      const tag = (document.activeElement && document.activeElement.tagName) || "";
      const typing = tag === "INPUT" || tag === "TEXTAREA" || (document.activeElement && document.activeElement.isContentEditable);
      if (typing) return;

      // Live highlight physical key (including arrows) so users can test the mapping.
      if (e.code) setKeyPressed(e.code, true);

      // Use [ and ] as optional carousel shortcuts; arrow keys are left for live key testing/highlight.
      if (e.key === "[" ) { e.preventDefault(); movePreset(-1); return; }
      if (e.key === "]" ) { e.preventDefault(); movePreset(1); return; }
    }
    function onModalKeyUp(e) {
      if (panel.hidden) return;
      if (e.code) setKeyPressed(e.code, false);
    }
    function onWindowBlur() { clearPressedKeys(); }

    let badgeTimer = null;
    function startBadgePolling() {
      updateBadges();
      if (badgeTimer) return;
      badgeTimer = window.setInterval(updateBadges, 150);
    }
    function stopBadgePolling() {
      if (badgeTimer) { window.clearInterval(badgeTimer); badgeTimer = null; }
    }

    const close = () => { panel.hidden = true; clearPressedKeys(); stopBadgePolling(); };
    const open = async (presetName) => {
      panel.hidden = false;
      startBadgePolling();
      await detectKeyboardLayout();
      syncControlConfig(presetName || activeControlConfig);
      // focus close for accessibility
      const closeBtn = $("#close-help"); if (closeBtn) closeBtn.focus({ preventScroll: true });
    };

    panel.querySelectorAll(".config-tab[data-config]").forEach((btn) => {
      btn.addEventListener("click", () => syncControlConfig(btn.dataset.config));
    });
    if (prevBtn) prevBtn.addEventListener("click", () => movePreset(-1));
    if (nextBtn) nextBtn.addEventListener("click", () => movePreset(1));
    if (applyBtn) applyBtn.addEventListener("click", () => { setActivePreset(activeControlConfig, { persist: true }); syncControlConfig(activeControlConfig); });

    $("#close-help").addEventListener("click", close);
    panel.addEventListener("click", (e) => { if (e.target.id === "help-panel") close(); });
    $("#controls-btn").addEventListener("click", () => open(activeControlConfig));
    const keyPresetsBtn = $("#keypresets-btn");
    if (keyPresetsBtn) keyPresetsBtn.addEventListener("click", () => {
      const saved = localStorage.getItem(STORAGE_KEY);
      const preferred = saved || (activeControlConfig === "gamepad" ? "keyboard-arrows" : activeControlConfig);
      open(preferred);
    });
    const pc = $("#player-controls-btn"); if (pc) pc.addEventListener("click", () => open(activeControlConfig));
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (!$("#testpad-panel").hidden) { $("#testpad-panel").hidden = true; return; }
        if (!panel.hidden) { close(); return; }
        return;
      }
      onModalKeyDown(e);
    });
    document.addEventListener("keyup", onModalKeyUp);
    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("gamepadconnected", updateBadges);
    window.addEventListener("gamepaddisconnected", updateBadges);

    // Expose for other parts (player can read selected preset).
    window.ControlPresets = {
      getActive: () => localStorage.getItem(STORAGE_KEY) || "gamepad",
      getActiveConfig: () => configs[localStorage.getItem(STORAGE_KEY)] || configs.gamepad,
      configs,
      open,
    };

    // Initial sync (no open)
    setActivePreset(activeControlConfig, { persist: false });
    syncControlConfig(activeControlConfig);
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
    function open() { panel.hidden = false; if (!raf) raf = requestAnimationFrame(renderPad); $("#close-testpad").focus(); }
    function close() { panel.hidden = true; if (raf) { cancelAnimationFrame(raf); raf = null; } }
    $("#testpad-btn").addEventListener("click", open);
    const pt = $("#player-testpad-btn"); if (pt) pt.addEventListener("click", open);
    $("#close-testpad").addEventListener("click", close);
    panel.addEventListener("click", (e) => { if (e.target === panel) close(); });
  }

  function bindLauncherGamepad() {
    // Allow navigating the game wheel with a gamepad (Steam Deck / Xbox / etc).
    // D-pad up/down or left stick up/down moves selection; A or Start launches.
    let lastNav = 0;
    let heldDir = 0;
    let nextRepeat = 0;
    let prevA = false;
    let prevStart = false;
    const REPEAT_DELAY = 320;
    const REPEAT_RATE = 110;
    const DEADZONE = 0.55;

    function poll() {
      requestAnimationFrame(poll);
      const launcherHidden = $("#launcher").hidden;
      const playerVisible = !$("#player-view").hidden;
      const modalOpen = !$("#help-panel").hidden || !$("#testpad-panel").hidden;
      if (launcherHidden || playerVisible || modalOpen) {
        heldDir = 0; prevA = false; prevStart = false; return;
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
