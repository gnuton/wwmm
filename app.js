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
      preview.note.textContent = "No ROM is bundled or downloaded. Use your own legally obtained ROM file.";
      return;
    }
    preview.title.textContent = g.title;
    preview.system.textContent = `${(g.system || "mame").toUpperCase()} / ${(g.core || "arcade").toUpperCase()}`;
    preview.meta.textContent = [g.manufacturer, g.year, g.romFileName].filter(Boolean).join("  •  ");
    preview.desc.textContent = g.description || "Load your own legally obtained ROM file to play.";
    preview.maker.textContent = g.manufacturer || "—";
    preview.year.textContent = g.year ? String(g.year) : "—";
    preview.rom.textContent = g.romFileName || "—";
    preview.status.textContent = g.status === "verified" ? "Metadata ready" : g.status;
    preview.logo.textContent = initials(g.title);
    preview.sub.textContent = g.manufacturer || "Arcade";
    preview.bg.style.background = colorFor(g.id || g.title);
    const sourceHint = g.romUrl ? "configured web source" : `./roms/${g.romFileName || "<rom>.zip"}`;
    preview.note.textContent = `Selected: ${g.title}. Play will try the ${sourceHint} first, or you can pick a local ROM file. No ROM is bundled in this repo.`;
  }

  function applyFilter() {
    const q = searchInput.value.trim().toLowerCase();
    const all = Catalog.getAll();
    items = all.filter((g) => {
      if (!q) return true;
      const hay = [g.title, g.manufacturer, g.id, String(g.year || ""), ...(g.tags||[])].join(" ").toLowerCase();
      return hay.includes(q);
    });
    selectedIndex = 0;
    renderWheel();
    renderPreview(getSelected());
  }

  function moveSelection(delta) {
    if (!items.length) return;
    selectedIndex = (selectedIndex + delta + items.length) % items.length;
    renderWheel();
    renderPreview(getSelected());
  }

  function launchSelected(file) {
    const g = getSelected();
    if (!g || !file) return;
    Player.launch(g, file);
  }

  async function fetchRomBlob(url) {
    // Try direct fetch first (works for same-origin/local or CORS-friendly URLs).
    const attempts = [url];
    // Hugging Face resolve URLs redirect with restrictive CORS; try common CORS proxies as fallback.
    if (/^https?:\/\/huggingface\.co\//i.test(url)) {
      attempts.push(`https://corsproxy.io/?url=${encodeURIComponent(url)}`);
      attempts.push(`https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`);
    }
    let lastErr = null;
    for (const u of attempts) {
      try {
        const res = await fetch(u, { cache: "no-store" });
        if (!res.ok) { lastErr = new Error(`HTTP ${res.status}`); continue; }
        const blob = await res.blob();
        if (blob && blob.size > 1024) return blob;
        lastErr = new Error("Empty response");
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error("Failed to fetch ROM");
  }

  async function tryAutoPlay() {
    const g = getSelected();
    if (!g) return;
    const name = (g.romFileName || `${g.id}.zip`).trim();
    const localUrl = `./roms/${encodeURIComponent(name)}`;

    // Web ROM source (same pattern as the original SF2 page): fetch as blob, then launch.
    if (g.romUrl) {
      statusEl.textContent = `Downloading ${g.title} ROM…`;
      try {
        const blob = await fetchRomBlob(g.romUrl);
        statusEl.textContent = `Loaded ${g.title} ROM (${(blob.size / 1024 / 1024).toFixed(1)} MB). Starting…`;
        Player.launch(g, blob);
        return;
      } catch (e) {
        console.warn("Remote ROM fetch failed, falling back to local/picker:", e);
        statusEl.textContent = `Remote ROM load failed (${e.message || e}). Trying local ${name}…`;
        // fall through to local/picker
      }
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
    $("#close-help").addEventListener("click", () => $("#help-panel").hidden = true);
    $("#help-panel").addEventListener("click", (e) => { if (e.target.id === "help-panel") $("#help-panel").hidden = true; });
    $("#controls-btn").addEventListener("click", () => $("#help-panel").hidden = false);
    const pc = $("#player-controls-btn"); if (pc) pc.addEventListener("click", () => $("#help-panel").hidden = false);
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (!$("#testpad-panel").hidden) { $("#testpad-panel").hidden = true; return; }
      if (!$("#help-panel").hidden) { $("#help-panel").hidden = true; return; }
    });
  }

  function bindTestpad() {
    const panel = $("#testpad-panel");
    const status = $("#testpad-status");
    const dot = $("#testpad-stick-dot");
    const ax0 = $("#testpad-ax0"), ax1 = $("#testpad-ax1"), dpad = $("#testpad-dpad");
    let raf = null;
    function getPad() { const pads = navigator.getGamepads ? navigator.getGamepads() : []; for (const p of pads) if (p && p.connected) return p; return null; }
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
