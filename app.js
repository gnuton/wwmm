(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);

  const wheelEl = $("#wheel");
  const searchInput = $("#search-input");
  const countEl = $("#result-count");
  const statusEl = $("#catalog-status");
  const playInput = $("#play-rom-input");
  const infoBtn = $("#info-btn");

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

  function isSafeHttpUrl(v) {
    if (typeof v !== "string" || !v) return false;
    try {
      const u = new URL(v);
      return u.protocol === "http:" || u.protocol === "https:";
    } catch {
      return false;
    }
  }

  function formatPlayers(v) {
    if (v === null || v === undefined || v === "") return "—";
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) return `${n}P`;
    return String(v);
  }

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
      const bLower = buttons.toLowerCase();
      const cLower = control.toLowerCase();
      if (cLower.includes(bLower)) return control;
      return `${buttons} · ${control}`;
    }
    return buttons || control || "—";
  }

  function gameImageCandidates(g) {
    if (!g) return [];
    const out = [];
    const seen = new Set();
    const add = (key, label, url) => {
      if (typeof url !== "string") return;
      const clean = url.trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      out.push({ key, label, url: clean });
    };
    const id = typeof g.id === "string" ? g.id.trim() : "";
    if (id) add("cabinet", "Cabinet", `https://adb.arcadeitalia.net/media/mame/machines/${encodeURIComponent(id)}/cabinet`);
    add("ingame", "In-game", g.image || (id ? `https://adb.arcadeitalia.net/media/mame/machines/${encodeURIComponent(id)}/ingame` : ""));
    add("title", "Title", g.imageTitle || (id ? `https://adb.arcadeitalia.net/media/mame/machines/${encodeURIComponent(id)}/title` : ""));
    if (id) add("marquee", "Marquee", `https://adb.arcadeitalia.net/media/mame/machines/${encodeURIComponent(id)}/marquee`);
    if (id) add("flyer", "Flyer", `https://adb.arcadeitalia.net/media/mame/machines/${encodeURIComponent(id)}/flyer`);
    return out;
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
      infoBtn.disabled = true;
      infoBtn.setAttribute("aria-disabled", "true");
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
    infoBtn.disabled = false;
    infoBtn.setAttribute("aria-disabled", "false");
    const dev = displayDeveloper(g);
    const buttonsControl = formatButtonsControl(g);
    preview.title.textContent = g.title;
    preview.system.textContent = `${(g.system || "mame").toUpperCase()} / ${(g.core || "arcade").toUpperCase()}`;
    const metaBits = [dev !== "—" ? dev : g.manufacturer, g.year, g.genre, g.players ? `${g.players}P` : "", buttonsControl !== "—" ? buttonsControl : null, g.romFileName].filter(Boolean);
    preview.meta.textContent = metaBits.join("  •  ");
    preview.desc.textContent = g.description || "Load your own legally obtained ROM file to play.";
    preview.maker.textContent = dev;
    preview.year.textContent = g.year ? String(g.year) : "—";
    preview.rom.textContent = [g.romFileName, g.core].filter(Boolean).join(" / ") || "—";
    const statusBits = [g.genre || null, g.players ? `${g.players} players` : null, buttonsControl !== "—" ? buttonsControl : null];
    preview.status.textContent = statusBits.filter(Boolean).join(" • ") || g.status || "—";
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

  function bindInfo() {
    const panel = $("#info-panel");
    const closeBtn = $("#close-info");
    const titleEl = $("#info-title");
    const subEl = $("#info-sub");
    const descEl = $("#info-desc");
    const makerEl = $("#info-maker");
    const yearEl = $("#info-year");
    const genreEl = $("#info-genre");
    const playersEl = $("#info-players");
    const buttonsEl = $("#info-buttons");
    const systemEl = $("#info-system");
    const romEl = $("#info-rom");
    const idEl = $("#info-id");
    const tagsEl = $("#info-tags");
    const linksEl = $("#info-links");
    const licenseEl = $("#info-license");
    const mainImg = $("#info-main-image");
    const fallback = $("#info-image-fallback");
    const fallbackLogo = $("#info-fallback-logo");
    const captionEl = $("#info-image-caption");
    const countElInfo = $("#info-image-count");
    const thumbsEl = $("#info-thumbs");

    let lastFocus = null;
    let currentCandidates = [];
    let currentMainIndex = -1;
    let currentGameTitle = "";

    function clearMainImage() {
      mainImg.onload = null;
      mainImg.onerror = null;
      mainImg.removeAttribute("src");
      mainImg.hidden = true;
      mainImg.alt = "";
    }

    function showFallback(message) {
      clearMainImage();
      fallback.hidden = false;
      const sub = fallback.querySelector(".art-sub");
      if (sub) sub.textContent = message || "No artwork available";
    }

    function showMainImage() {
      fallback.hidden = true;
      mainImg.hidden = false;
    }

    function validCandidateCount() {
      return currentCandidates.reduce((n, c) => n + (c && c.url ? 1 : 0), 0);
    }

    function validCandidatePosition(index) {
      let pos = 0;
      for (let i = 0; i <= index && i < currentCandidates.length; i++) {
        if (currentCandidates[i] && currentCandidates[i].url) pos++;
      }
      return pos;
    }

    function updateThumbActive() {
      thumbsEl.querySelectorAll(".info-thumb[data-index]").forEach((btn) => {
        const idx = Number(btn.dataset.index);
        const active = idx === currentMainIndex;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", active ? "true" : "false");
      });
    }

    function invalidateCandidate(index) {
      if (!Array.isArray(currentCandidates) || index < 0 || index >= currentCandidates.length) return false;
      if (!currentCandidates[index]) return false;
      currentCandidates[index] = null;
      const thumb = thumbsEl.querySelector(`.info-thumb[data-index="${index}"]`);
      if (thumb) thumb.remove();
      return true;
    }

    function recoverFromFailedCandidate(failedIndex) {
      const next = currentCandidates.findIndex((c, i) => i > failedIndex && c && c.url);
      if (next >= 0) {
        setMainImage(next);
        return;
      }
      const prev = currentCandidates.map((c, i) => ({ c, i })).filter((x) => x.c && x.c.url && x.i < failedIndex).map((x) => x.i).pop();
      if (prev !== undefined) {
        setMainImage(prev);
        return;
      }
      captionEl.textContent = "No image available";
      countElInfo.textContent = validCandidateCount() ? `0/${validCandidateCount()}` : "";
      showFallback("No additional artwork available for this game.");
      currentMainIndex = -1;
      updateThumbActive();
    }

    function setMainImage(index) {
      if (!Array.isArray(currentCandidates) || index < 0 || index >= currentCandidates.length) {
        captionEl.textContent = "No image available";
        countElInfo.textContent = validCandidateCount() ? `0/${validCandidateCount()}` : "";
        showFallback("No additional artwork available for this game.");
        currentMainIndex = -1;
        updateThumbActive();
        return;
      }
      const candidate = currentCandidates[index];
      if (!candidate || !candidate.url) {
        const next = currentCandidates.findIndex((c, i) => i > index && c && c.url);
        if (next >= 0) { setMainImage(next); return; }
        captionEl.textContent = "No image available";
        countElInfo.textContent = validCandidateCount() ? `0/${validCandidateCount()}` : "";
        showFallback("No additional artwork available for this game.");
        currentMainIndex = -1;
        updateThumbActive();
        return;
      }

      currentMainIndex = index;
      updateThumbActive();
      captionEl.textContent = `Loading ${candidate.label.toLowerCase()}…`;
      countElInfo.textContent = `${validCandidatePosition(index)}/${validCandidateCount()}`;

      clearMainImage();
      mainImg.alt = `${currentGameTitle} — ${candidate.label}`;
      mainImg.onload = () => {
        showMainImage();
        captionEl.textContent = candidate.label;
        countElInfo.textContent = `${validCandidatePosition(index)}/${validCandidateCount()}`;
      };
      mainImg.onerror = () => {
        if (!currentCandidates[index]) return;
        invalidateCandidate(index);
        recoverFromFailedCandidate(index);
      };
      mainImg.src = candidate.url;
    }

    function renderLinks(g) {
      linksEl.innerHTML = "";
      const parts = [];
      const id = typeof g.id === "string" ? g.id.trim() : "";
      if (id) {
        const adbUrl = `https://adb.arcadeitalia.net/dettaglio-mame.php?game_name=${encodeURIComponent(id)}`;
        parts.push({ href: adbUrl, label: "Arcade Database" });
      }
      if (isSafeHttpUrl(g.sourceUrl)) {
        parts.push({ href: g.sourceUrl, label: "Source" });
      }
      if (!parts.length) {
        linksEl.textContent = "—";
        return;
      }
      parts.forEach((p, i) => {
        const a = document.createElement("a");
        a.href = p.href;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = p.label;
        linksEl.appendChild(a);
        if (i < parts.length - 1) linksEl.appendChild(document.createTextNode(" · "));
      });
    }

    function renderInfo(g) {
      const title = g.title || "Game info";
      currentGameTitle = title;
      titleEl.textContent = title;
      const subBits = [
        [g.system, g.core].filter(Boolean).join(" / ").toUpperCase(),
        g.id || null,
      ].filter(Boolean);
      subEl.textContent = subBits.join(" · ") || "—";

      descEl.textContent = g.description || "No description available.";
      makerEl.textContent = displayDeveloper(g);
      yearEl.textContent = g.year ? String(g.year) : "—";
      genreEl.textContent = g.genre || "—";
      playersEl.textContent = formatPlayers(g.players);
      if (buttonsEl) buttonsEl.textContent = formatButtonsControl(g);
      systemEl.textContent = [g.system, g.core].filter(Boolean).join(" / ") || "—";
      romEl.textContent = [g.romFileName, g.status].filter(Boolean).join(" · ") || "—";
      idEl.textContent = g.id || "—";
      tagsEl.textContent = Array.isArray(g.tags) && g.tags.length ? g.tags.join(", ") : "—";
      renderLinks(g);

      licenseEl.textContent = g.license ? `License: ${g.license}` : "";
      licenseEl.hidden = !g.license;

      fallbackLogo.textContent = initials(title);
      thumbsEl.innerHTML = "";
      currentCandidates = gameImageCandidates(g);
      currentMainIndex = -1;

      if (!currentCandidates.length) {
        captionEl.textContent = "No image available";
        countElInfo.textContent = "";
        showFallback("No additional artwork available for this game.");
        return;
      }

      currentCandidates.forEach((candidate, index) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "info-thumb";
        btn.dataset.index = String(index);
        btn.setAttribute("aria-label", `${candidate.label} view`);
        btn.setAttribute("aria-pressed", "false");
        btn.title = candidate.label;

        const img = document.createElement("img");
        img.alt = "";
        img.loading = "lazy";
        img.referrerPolicy = "no-referrer";
        img.src = candidate.url;
        img.onerror = () => {
          if (!invalidateCandidate(index)) return;
          if (index === currentMainIndex) {
            recoverFromFailedCandidate(index);
          } else if (currentMainIndex >= 0) {
            countElInfo.textContent = `${validCandidatePosition(currentMainIndex)}/${validCandidateCount()}`;
          }
        };

        const label = document.createElement("span");
        label.className = "info-thumb-label";
        label.textContent = candidate.label;

        btn.appendChild(img);
        btn.appendChild(label);
        btn.addEventListener("click", () => {
          if (currentCandidates[index]) setMainImage(index);
        });
        thumbsEl.appendChild(btn);
      });

      setMainImage(0);
    }

    function openInfo() {
      const g = getSelected();
      if (!g) return;
      lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      renderInfo(g);
      panel.hidden = false;
      closeBtn.focus({ preventScroll: true });
    }

    function closeInfo() {
      if (panel.hidden) return;
      panel.hidden = true;
      clearMainImage();
      thumbsEl.innerHTML = "";
      captionEl.textContent = "Select a game";
      countElInfo.textContent = "";
      currentCandidates = [];
      currentMainIndex = -1;
      currentGameTitle = "";
      fallback.hidden = false;
      const sub = fallback.querySelector(".art-sub");
      if (sub) sub.textContent = "No artwork available";
      if (lastFocus && typeof lastFocus.focus === "function") {
        lastFocus.focus({ preventScroll: true });
      }
    }

    infoBtn.addEventListener("click", openInfo);
    closeBtn.addEventListener("click", closeInfo);
    panel.addEventListener("click", (e) => {
      if (e.target === panel) closeInfo();
    });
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
      if (!$("#help-panel").hidden || !$("#testpad-panel").hidden || !$("#info-panel").hidden) return;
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
      if (!$("#info-panel").hidden) { $("#close-info").click(); return; }
      if (!$("#testpad-panel").hidden) { $("#close-testpad").click(); return; }
      if (!$("#help-panel").hidden) { $("#close-help").click(); return; }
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
    bindInfo();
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
