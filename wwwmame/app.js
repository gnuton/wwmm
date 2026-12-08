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
    const metaBits = [g.manufacturer, g.year, g.genre, g.players ? `${g.players}P` : "", g.romFileName].filter(Boolean);
    preview.meta.textContent = metaBits.join("  •  ");
    preview.desc.textContent = g.description || "Load your own legally obtained ROM file to play.";
    preview.maker.textContent = g.manufacturer || "—";
    preview.year.textContent = g.year ? String(g.year) : "—";
    preview.rom.textContent = [g.romFileName, g.core].filter(Boolean).join(" / ") || "—";
    preview.status.textContent = [g.genre || null, g.players ? `${g.players} players` : null, (g.tags||[]).slice(0,2).join(", ") || null].filter(Boolean).join(" • ") || g.status || "—";
    preview.logo.textContent = initials(g.title);
    preview.sub.textContent = g.manufacturer || "Arcade";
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
      if (e.key === "ArrowDown") { e.preventDefault(); moveSelection(1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); moveSelection(-1); }
      else if (e.key === "Enter" && document.activeElement !== searchInput) {
        const g = getSelected();
        if (g) { e.preventDefault(); tryAutoPlay(); }
      }
    });
  }

  function bindHelp() {
    const panel = $("#help-panel");
    const close = () => { panel.hidden = true; };
    const open = () => { panel.hidden = false; syncControlConfig(activeControlConfig); };

    const configs = {
      "gamepad": {
        img: "assets/controls-steamdeck.svg",
        alt: "Steam Deck gamepad control mapping",
        move: `<kbd>D-Pad</kbd><span class="muted">/</span><kbd>Left Stick</kbd>`,
        buttons: `<kbd>A</kbd><kbd>B</kbd><kbd>X</kbd><kbd>Y</kbd><span class="muted">/</span><kbd>L1</kbd><kbd>R1</kbd>`,
        coin: `<kbd>View / Select</kbd><span class="muted">/</span><kbd>Menu / Start</kbd>`,
        launcher: `<kbd>D-Pad ↑↓</kbd><span class="muted">or</span><kbd>Stick</kbd><span class="muted">·</span><kbd>A</kbd><span class="muted">/</span><kbd>Start</kbd> play`,
        note: `Recommended on Steam Deck: use the D-Pad or left stick to browse the list, then press <kbd>A</kbd> (or Start) to launch the selected game. In-game, use the same pad; remap in the EmulatorJS menu if needed.`
      },
      "keyboard-arrows": {
        img: "assets/controls-keyboard-arrows.svg",
        alt: "Keyboard arrows arcade control mapping",
        move: `<kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd>`,
        buttons: `<kbd>Z</kbd><kbd>X</kbd><kbd>C</kbd> <span class="muted">/</span> <kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>`,
        coin: `<kbd>5</kbd><span class="muted">/</span><kbd>1</kbd>`,
        launcher: `<kbd>↑</kbd><kbd>↓</kbd> select <span class="muted">·</span> <kbd>Enter</kbd> play`,
        note: `Common arcade-style keyboard layout. Arrow keys move; left-hand keys handle actions. Coin/Start use <kbd>5</kbd> and <kbd>1</kbd> (classic MAME).`
      },
      "keyboard-wasd": {
        img: "assets/controls-keyboard-wasd.svg",
        alt: "Keyboard WASD control mapping",
        move: `<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>`,
        buttons: `<kbd>J</kbd><kbd>K</kbd><kbd>L</kbd> <span class="muted">/</span> <kbd>U</kbd><kbd>I</kbd><kbd>O</kbd>`,
        coin: `<kbd>5</kbd><span class="muted">/</span><kbd>1</kbd>`,
        launcher: `<kbd>↑</kbd><kbd>↓</kbd> select <span class="muted">·</span> <kbd>Enter</kbd> play`,
        note: `Comfortable PC layout: WASD for movement and right-hand keys for actions. In the launcher, use <kbd>↑</kbd>/<kbd>↓</kbd> and <kbd>Enter</kbd> (or a gamepad).`
      },
      "keyboard-default": {
        img: "assets/controls-keyboard-default.svg",
        alt: "Default keyboard control mapping",
        move: `<kbd>Arrows</kbd>`,
        buttons: `<kbd>J</kbd><kbd>K</kbd><kbd>L</kbd> <span class="muted">/</span> <kbd>U</kbd><kbd>I</kbd><kbd>O</kbd>`,
        coin: `<kbd>5</kbd><span class="muted">/</span><kbd>1</kbd>`,
        launcher: `<kbd>↑</kbd><kbd>↓</kbd> select <span class="muted">·</span> <kbd>Enter</kbd> play`,
        note: `Default launcher reference mapping. Actual in-game bindings depend on the EmulatorJS core; use the in-game menu to remap if your controller differs.`
      }
    };
    let activeControlConfig = "gamepad";

    function syncControlConfig(name) {
      const cfg = configs[name] || configs.gamepad;
      activeControlConfig = name in configs ? name : "gamepad";
      const img = $("#controls-visual-img");
      if (img) { img.src = cfg.img; img.alt = cfg.alt; }
      const move = $("#cfg-move"); if (move) move.innerHTML = cfg.move;
      const buttons = $("#cfg-buttons"); if (buttons) buttons.innerHTML = cfg.buttons;
      const coin = $("#cfg-coin"); if (coin) coin.innerHTML = cfg.coin;
      const launcher = $("#cfg-launcher"); if (launcher) launcher.innerHTML = cfg.launcher;
      const note = $("#controls-note"); if (note) note.innerHTML = cfg.note;
      panel.querySelectorAll(".config-tab[data-config]").forEach((btn) => {
        const active = btn.dataset.config === activeControlConfig;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", active ? "true" : "false");
        btn.tabIndex = active ? 0 : -1;
      });
    }

    panel.querySelectorAll(".config-tab[data-config]").forEach((btn) => {
      btn.addEventListener("click", () => syncControlConfig(btn.dataset.config));
    });

    $("#close-help").addEventListener("click", close);
    panel.addEventListener("click", (e) => { if (e.target.id === "help-panel") close(); });
    $("#controls-btn").addEventListener("click", open);
    const pc = $("#player-controls-btn"); if (pc) pc.addEventListener("click", open);
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (!$("#testpad-panel").hidden) { $("#testpad-panel").hidden = true; return; }
      if (!panel.hidden) { close(); return; }
    });

    // Expose for initial sync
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
