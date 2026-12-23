#!/usr/bin/env node
/**
 * Optional headless-browser QA suite for wwwmame.
 *
 * Requirements:
 *   - Node.js 22+ (uses global fetch + WebSocket)
 *   - python3 (local static file server bound to 127.0.0.1)
 *   - Google Chrome / Chromium (override with CHROME_BIN)
 *
 * Usage:
 *   npm run test:browser
 *   node scripts/qa/browser-qa.mjs --require-chrome   # fail instead of skipping
 *
 * The suite serves the app on an ephemeral localhost port, drives headless
 * Chrome over CDP, blocks the EmulatorJS CDN and disables external DNS in
 * Chrome so the run stays local. It exercises desktop, phone (touch),
 * TV (webOS) and Steam Deck flows.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { launch, findChrome } from "./cdp.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PHONE_UA = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
const WEBOS_UA = "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/87.0.4280.88 Safari/537.36 WebAppManager";
const LINUX_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

let BASE = "";

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function startServer(cwd = ROOT) {
  const proc = spawn("python3", ["-u", "-m", "http.server", "0", "--bind", "127.0.0.1"], {
    cwd,
    stdio: ["ignore", "pipe", "pipe"],
  });
  return new Promise((resolve, reject) => {
    let output = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      proc.kill("SIGKILL");
      reject(new Error("local http server did not start (is python3 installed?)"));
    }, 8000);
    const onData = (chunk) => {
      output += chunk.toString();
      const match = output.match(/port (\d+)/i);
      if (match && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ proc, port: Number(match[1]) });
      }
    };
    proc.stdout.on("data", onData);
    proc.stderr.on("data", onData);
    proc.once("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error("Failed to start python3 http server: " + err.message));
    });
    proc.once("exit", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error("http server exited early (code " + code + "): " + output.trim()));
    });
  });
}

async function waitFor(page, expression, timeout = 6000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try {
      if (await page.eval(expression)) return true;
    } catch (_) { /* evaluation during navigation/DOM swap */ }
    await sleep(100);
  }
  throw new Error("timeout waiting for condition: " + expression);
}

async function ready(page) {
  await waitFor(page, `(() => {
    const count = document.querySelector("#result-count")?.textContent || "";
    return !!window.WWWMAMEDevice && !!window.Player && count.length > 0;
  })()`, 15000);
}

async function domClick(page, selector) {
  await page.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (el) el.click(); })()`);
}

async function openPage({ width = 1280, height = 800, dpr = 1, mobile = false, ua = "", base = BASE } = {}) {
  const page = await launch({ width, height, dpr, mobile });
  try {
    await page.send("Network.enable");
    await page.send("Network.setBlockedURLs", { urls: ["*cdn.emulatorjs.org*"] });
    if (ua) await page.send("Emulation.setUserAgentOverride", { userAgent: ua });
    await page.goto(base);
    await ready(page);
    return page;
  } catch (err) {
    try { await page.close(); } catch (_) { /* ignore */ }
    throw err;
  }
}

function requestedUrls(page, pattern) {
  return page.events
    .filter((event) => event.method === "Network.requestWillBeSent")
    .map((event) => event.params && event.params.request && event.params.request.url)
    .filter((url) => typeof url === "string" && pattern.test(url));
}

async function typeSearch(page, query) {
  await page.eval(`(() => {
    const input = document.querySelector("#search-input");
    input.focus();
    input.value = ${JSON.stringify(query)};
    input.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
  await waitFor(page, `(() => {
    const text = document.querySelector("#result-count")?.textContent || "";
    return /result/i.test(text);
  })()`);
}

async function searchGame(page, query) {
  await typeSearch(page, query);
  await page.key("Enter", "Enter", 13);
  await waitFor(page, `(() => {
    const overlay = document.querySelector("#input-setup-overlay");
    return !!(overlay && !overlay.hidden);
  })()`);
}

async function pickSetupMethod(page, pattern) {
  await domClick(page, '[data-is-action="count-continue"]');
  await waitFor(page, `document.querySelectorAll('[data-is-action="method"]').length > 0`);
  const clicked = await page.eval(`(() => {
    const re = new RegExp(${JSON.stringify(pattern)}, "i");
    const btn = Array.from(document.querySelectorAll('[data-is-action="method"]')).find((b) => re.test(b.textContent));
    if (!btn || btn.disabled) return false;
    btn.click();
    return true;
  })()`);
  assert(clicked, `setup method "${pattern}" not available`);
  await waitFor(page, `(() => {
    const btn = document.querySelector('[data-is-action="methods-continue"]');
    return !!(btn && !btn.disabled);
  })()`);
  await domClick(page, '[data-is-action="methods-continue"]');
  await waitFor(page, `!!document.querySelector('[data-is-action="start"]')`);
}

async function launchThroughSetup(page, query, methodPattern) {
  await searchGame(page, query);
  await pickSetupMethod(page, methodPattern);
  const readyText = await page.eval(`document.querySelector("#input-setup-sheet")?.innerText || ""`);
  assert(/Ready to play|START GAME/i.test(readyText), `not on ready step for ${query}: ${readyText.slice(0, 200)}`);
  await domClick(page, '[data-is-action="start"]');
  await waitFor(page, `!!window.EJS_pathtodata`);
  const state = await page.eval(`(() => ({
    defaultControls: !!window.EJS_defaultControls,
    defaultOptions: window.EJS_defaultOptions,
    pathtodata: window.EJS_pathtodata,
    trackball: window.EJS_wwwmameTrackball,
    touchPreset: window.EJS_wwwmameTouchPreset,
    browserMode: window.EJS_browserMode,
    virtualPad: Array.isArray(window.EJS_VirtualGamepadSettings) ? window.EJS_VirtualGamepadSettings : null,
    scriptSrc: document.querySelector('script[data-ejs-loader="1"]')?.src || "",
    cardText: (document.querySelector("#game-controls-card")?.textContent || "").replace(/\\s+/g, " "),
    coinHint: (document.querySelector("#coin-hint-text")?.textContent || "").replace(/\\s+/g, " "),
  }))()`);
  return { readyText, state };
}

function assertNoExceptions(page, label) {
  const exceptions = page.exceptions();
  assert(exceptions.length === 0, `${label}: page exceptions ${JSON.stringify(exceptions.slice(0, 2))}`);
}

async function openSettings(page) {
  await domClick(page, "#settings-btn");
  await waitFor(page, `document.querySelector("#settings-view")?.hidden === false`);
}

async function openTestpadSection(page) {
  await domClick(page, '[data-settings-target="settings-testpad"]');
  await waitFor(page, `!!document.querySelector("#settings-testpad")`);
}

// ---------------------------------------------------------------------------

async function scenarioDesktopSettingsAndTestpad() {
  const page = await openPage({ width: 1440, height: 900 });
  try {
    await openSettings(page);
    const panel = await page.eval(`(() => ({
      summary: document.querySelector("#device-summary")?.textContent || "",
      badge: document.querySelector("#device-badge")?.textContent || "",
      hints: Array.from(document.querySelectorAll("#device-hints li")).map((x) => x.textContent),
      touchInfoHidden: document.querySelector("#touch-controls-info")?.hidden,
    }))()`);
    assert(/PC \/ Desktop/.test(panel.summary), "device summary wrong: " + panel.summary);
    assert(panel.badge === "PC / Desktop", "device badge wrong: " + panel.badge);
    assert(panel.hints.length > 0, "device hints missing");
    assert(panel.touchInfoHidden === true, "touch info should be hidden on desktop");

    // Controls reference + saved setup summary still render.
    const summary = await page.eval(`(() => ({
      setup: document.querySelector("#input-setup-summary")?.textContent || "",
      reference: document.querySelector("#controls-reference")?.textContent || "",
    }))()`);
    assert(summary.setup.length > 0, "input setup summary missing");
    assert(summary.reference.length > 0, "controls reference missing");

    // Controller test with a fake standard Xbox pad.
    await openTestpadSection(page);
    await page.eval(`(() => {
      const mk = (pressed, value) => ({ pressed: !!pressed, value: value === undefined ? (pressed ? 1 : 0) : value });
      const buttons = Array.from({ length: 17 }, () => mk(false));
      buttons[9] = mk(true);
      buttons[6] = mk(false, 0.65);
      buttons[12] = mk(true);
      window.__fakePads = [{
        connected: true,
        id: "Microsoft X-Box 360 pad 0 (STANDARD GAMEPAD Vendor: 045e Product: 028e)",
        mapping: "standard",
        buttons,
        axes: [0.5, -0.25, 0.1, 0.2],
        vibrationActuator: { playEffect: async () => "complete" },
      }];
      Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => window.__fakePads });
    })()`);
    await waitFor(page, `(document.querySelector("#testpad-status")?.textContent || "").includes("X-Box 360")`);
    const tp = await page.eval(`(() => ({
      status: document.querySelector("#testpad-status")?.textContent || "",
      info: document.querySelector("#testpad-pad-info")?.textContent || "",
      warningHidden: document.querySelector("#testpad-warning")?.hidden,
      pressed9: document.querySelector('.testpad-btn[data-idx="9"]')?.classList.contains("is-pressed"),
      pressed0: document.querySelector('.testpad-btn[data-idx="0"]')?.classList.contains("is-pressed"),
      axes: ["#testpad-ax0", "#testpad-ax1", "#testpad-ax2", "#testpad-ax3"].map((s) => document.querySelector(s)?.textContent),
      dpad: document.querySelector("#testpad-dpad")?.textContent,
    }))()`);
    assert(/standard mapping/.test(tp.info) && /xbox/.test(tp.info), "testpad info wrong: " + tp.info);
    assert(tp.warningHidden === true, "standard pad should not warn");
    assert(tp.pressed9 === true && tp.pressed0 === false, "testpad button press state wrong");
    assert(JSON.stringify(tp.axes) === JSON.stringify(["0.50", "-0.25", "0.10", "0.20"]), "testpad axes wrong: " + tp.axes.join(","));
    assert(tp.dpad === "Up", "testpad dpad wrong: " + tp.dpad);

    await domClick(page, "#testpad-rumble-btn");
    await waitFor(page, `(document.querySelector("#testpad-action-status")?.textContent || "").includes("Rumble sent")`);

    // Non-standard layout warning.
    await page.eval(`(() => {
      window.__fakePads = [{
        connected: true, id: "Generic USB Joystick", mapping: "",
        buttons: Array.from({ length: 8 }, () => ({ pressed: false, value: 0 })), axes: [0, 0],
      }];
    })()`);
    await waitFor(page, `(document.querySelector("#testpad-pad-info")?.textContent || "").includes("non-standard mapping")`);
    const nonStd = await page.eval(`(() => ({
      warnHidden: document.querySelector("#testpad-warning")?.hidden,
      warn: document.querySelector("#testpad-warning")?.textContent || "",
    }))()`);
    assert(nonStd.warnHidden === false && /non-standard/i.test(nonStd.warn), "non-standard warning missing");

    // Virtual TV remote is skipped when a real standard pad is present.
    await page.eval(`(() => {
      const std = {
        connected: true,
        id: "DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)",
        mapping: "standard",
        buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
        axes: [0, 0, 0, 0],
      };
      const vr = {
        connected: true, id: "webOS Virtual Smart Remote", mapping: "",
        buttons: Array.from({ length: 4 }, () => ({ pressed: false, value: 0 })), axes: [0, 0],
      };
      window.__fakePads = [vr, std];
    })()`);
    await waitFor(page, `(document.querySelector("#testpad-status")?.textContent || "").includes("DualSense")`);

    assertNoExceptions(page, "desktop settings/testpad");
    console.log("ok - desktop settings, device panel and Controller test");
  } finally {
    await page.close();
  }
}

async function scenarioResetRemaps() {
  const page = await openPage({ width: 1440, height: 900 });
  try {
    // Generic mapping class game (Pac-Man).
    await page.eval(`localStorage.setItem("ejs-1-arcade-mame:pacman-settings", JSON.stringify({
      controlSettings: { 0: { 0: { value: "k" } } },
      settings: { scanlines: true },
      cheats: [{ name: "keep" }],
    }))`);
    await typeSearch(page, "Pac-Man");
    await openSettings(page);
    await openTestpadSection(page);
    await domClick(page, "#testpad-reset-btn");
    await waitFor(page, `(() => { try {
      const p = JSON.parse(localStorage.getItem("ejs-1-arcade-mame:pacman-settings"));
      return !!(p && p.controlSettings && p.controlSettings[0] && p.controlSettings[0][0] && p.controlSettings[0][0].value === "j");
    } catch (_) { return false; } })()`);
    const pac = await page.eval(`(() => {
      const parsed = JSON.parse(localStorage.getItem("ejs-1-arcade-mame:pacman-settings"));
      return { controls: parsed.controlSettings, settings: parsed.settings, cheats: parsed.cheats, status: document.querySelector("#testpad-action-status")?.textContent || "" };
    })()`);
    assert(pac.controls && typeof pac.controls === "object", "controlSettings must stay an object for EmulatorJS");
    assert(pac.settings && pac.settings.scanlines === true && Array.isArray(pac.cheats) && pac.cheats.length === 1, "other EJS settings/cheats were not preserved");
    assert(/Cleared saved control remaps/.test(pac.status), "reset status wrong: " + pac.status);

    // Per-game mapping class (Street Fighter II' Champion Edition).
    await page.key("Escape", "Escape", 27);
    await waitFor(page, `document.querySelector("#settings-view")?.hidden === true`);
    await page.eval(`localStorage.setItem("ejs-1-arcade-mame:sf2ce-settings", JSON.stringify({
      controlSettings: { 0: { 0: { value: "k" } } },
      settings: { scanlines: true },
      cheats: [],
    }))`);
    await typeSearch(page, "Street Fighter II': Champion Edition");
    await openSettings(page);
    await openTestpadSection(page);
    await domClick(page, "#testpad-reset-btn");
    await waitFor(page, `(() => { try {
      const p = JSON.parse(localStorage.getItem("ejs-1-arcade-mame:sf2ce-settings"));
      return !!(p && p.controlSettings && p.controlSettings[0] && p.controlSettings[0][1] && p.controlSettings[0][1].value === "j");
    } catch (_) { return false; } })()`);
    const sf = await page.eval(`(() => {
      const parsed = JSON.parse(localStorage.getItem("ejs-1-arcade-mame:sf2ce-settings"));
      return { controls: parsed.controlSettings, settings: parsed.settings };
    })()`);
    assert(sf.controls && sf.controls[0] && sf.controls[0][0]?.value === "u", "SF2 reset did not use fbneo-street-fighter defaults");
    assert(sf.settings && sf.settings.scanlines === true, "SF2 reset wiped settings");

    assertNoExceptions(page, "reset remaps");
    console.log("ok - reset in-game remaps restores preset controls and keeps other EJS settings");
  } finally {
    await page.close();
  }
}

async function scenarioDesktopLaunches() {
  // Trackball game (Centipede): Mouse/trackball method -> nightly CDN + device 773.
  let page = await openPage({ width: 1280, height: 800 });
  try {
    const cent = await launchThroughSetup(page, "centiped", "trackball");
    assert(/Mouse \/ trackball/i.test(cent.readyText), "Centipede ready card should show trackball method");
    assert(cent.state.trackball === true, "Centipede should enable trackball");
    assert(cent.state.defaultOptions && cent.state.defaultOptions["controller-port-device-p1"] === "773" && cent.state.defaultOptions.lockMouse === "enabled",
      "trackball EJS_defaultOptions wrong: " + JSON.stringify(cent.state.defaultOptions));
    assert(/nightly/.test(cent.state.pathtodata) && /nightly/.test(cent.state.scriptSrc), "trackball should use nightly CDN");
    assert(/Mouse trackball is enabled/.test(cent.state.cardText), "trackball hint missing from card");
    assert(/Coin first, then Start/.test(cent.state.cardText), "coin-first order missing from card");

    assertNoExceptions(page, "desktop trackball launch");
    console.log("ok - desktop trackball setup enables nightly CDN + mouse trackball");
  } finally {
    await page.close();
  }

  // Keyboard game (Pac-Man): stable CDN, keyboard controls, no trackball/touch.
  page = await openPage({ width: 1280, height: 800 });
  try {
    const pac = await launchThroughSetup(page, "Pac-Man", "Keyboard");
    assert(pac.state.defaultControls === true, "EJS_defaultControls missing");
    assert(pac.state.trackball === false, "Pac-Man should not enable trackball");
    assert(pac.state.touchPreset === null, "desktop Pac-Man should not use a touch preset");
    assert(/stable/.test(pac.state.pathtodata) && /stable/.test(pac.state.scriptSrc), "keyboard launch should use stable CDN");
    assert(pac.state.defaultOptions === undefined, "keyboard launch should not set defaultOptions: " + JSON.stringify(pac.state.defaultOptions));
    assert(/\(coin first\)/.test(pac.state.coinHint), "keyboard coin hint missing coin-first order: " + pac.state.coinHint);

    assertNoExceptions(page, "desktop keyboard launch");
    console.log("ok - desktop keyboard setup uses stable CDN and keyboard defaults");
  } finally {
    await page.close();
  }
}

async function resetToLauncher(page) {
  await page.eval("localStorage.clear()");
  await page.goto(BASE);
  await ready(page);
}

async function scenarioPhoneTouch() {
  const options = { width: 390, height: 844, dpr: 2, mobile: true, ua: PHONE_UA };
  const page = await openPage(options);
  try {
    const info = await page.eval(`(() => {
      const i = window.WWWMAMEDevice.detectBrowser();
      return { platform: i.platform, touch: i.isTouchPrimary, fine: i.hasFinePointer };
    })()`);
    assert(info.platform === "phone" && info.touch === true && info.fine === false, "phone detection wrong: " + JSON.stringify(info));

    await openSettings(page);
    await waitFor(page, `document.querySelector("#device-badge")?.textContent === "Phone"`);
    const panel = await page.eval(`(() => ({
      touchInfoHidden: document.querySelector("#touch-controls-info")?.hidden,
      hints: Array.from(document.querySelectorAll("#device-hints li")).map((x) => x.textContent),
    }))()`);
    assert(panel.touchInfoHidden === false, "touch info should be visible on phone");
    assert(panel.hints.some((h) => /Touch/i.test(h)), "phone touch hint missing");

    // Pac-Man: D-pad + Coin/Start only touch preset.
    await resetToLauncher(page);
    const pac = await launchThroughSetup(page, "Pac-Man", "Touchscreen");
    assert(/D-pad \+ Coin\/Start/.test(pac.readyText), "Pac-Man ready sheet should describe touch layout: " + pac.readyText.slice(0, 300));
    assert(pac.state.touchPreset === "stick-0", "Pac-Man touch preset wrong: " + pac.state.touchPreset);
    assert(Array.isArray(pac.state.virtualPad), "EJS_VirtualGamepadSettings missing");
    assert(pac.state.browserMode === 1, "EJS_browserMode should be 1 on touch");
    assert(pac.state.defaultOptions && pac.state.defaultOptions["menu-bar-button"] === "hidden" && pac.state.defaultOptions["virtual-gamepad"] === "enabled",
      "touch EJS_defaultOptions wrong: " + JSON.stringify(pac.state.defaultOptions));
    assert(!pac.state.defaultOptions["controller-port-device-p1"], "touch-only phone should not auto-enable mouse trackball");
    const pacPad = pac.state.virtualPad;
    assert(pacPad.some((s) => s.type === "dpad") && pacPad.some((s) => s.id === "coin" && s.input_value === 2) && pacPad.some((s) => s.id === "start" && s.input_value === 3),
      "Pac-Man touch pad layout wrong");
    assert(!pacPad.some((s) => /^b\d+$/.test(s.id || "")), "Pac-Man touch pad should have no action buttons");
    const toggled = await page.eval(`(() => {
      const results = [];
      window.EJS_emulator = { toggleVirtualGamepad(v) { results.push(["stable", v]); } };
      window.EJS_onGameStart();
      window.EJS_emulator = { frontend: { toggleVirtualGamepad(v) { results.push(["nightly", v]); } } };
      window.EJS_onGameStart();
      return results;
    })()`);
    assert(toggled.length === 2 && toggled[0][0] === "stable" && toggled[1][0] === "nightly" && toggled.every((r) => r[1] === true),
      "EJS_onGameStart did not force the virtual pad visible: " + JSON.stringify(toggled));
    assert(/on-screen/i.test(pac.state.coinHint), "touch coin hint missing: " + pac.state.coinHint);

    // Street Fighter: six-button touch layout with labels and mapping-class inputs.
    await resetToLauncher(page);
    const sf = await launchThroughSetup(page, "Champion Edition", "Touchscreen");
    assert(sf.state.touchPreset === "six", "SF2 touch preset wrong: " + sf.state.touchPreset);
    const sfButtons = sf.state.virtualPad.filter((s) => s.type === "button" && /^b\d$/.test(s.id || ""));
    assert(sfButtons.length === 6, "SF2 should have 6 touch buttons, got " + sfButtons.length);
    assert(JSON.stringify(sfButtons.map((b) => b.input_value)) === JSON.stringify([1, 9, 10, 0, 8, 11]), "SF2 touch input values wrong");
    assert(JSON.stringify(sfButtons.map((b) => b.text)) === JSON.stringify(["LP", "MP", "HP", "LK", "MK", "HK"]), "SF2 touch labels wrong");

    // Centipede: analog trackball touch layout.
    await resetToLauncher(page);
    const cent = await launchThroughSetup(page, "centiped", "Touchscreen");
    assert(cent.state.touchPreset === "trackball", "Centipede touch preset wrong: " + cent.state.touchPreset);
    const zone = cent.state.virtualPad.find((s) => s.type === "zone");
    assert(zone && zone.joystickInput === true && JSON.stringify(zone.inputValues) === JSON.stringify([16, 17, 18, 19]),
      "Centipede touch layout should use an analog zone: " + JSON.stringify(zone));

    assertNoExceptions(page, "phone touch");
    console.log("ok - phone touch detection, setup layouts and virtual pad globals");
  } finally {
    await page.close();
  }
}

async function scenarioTVWebOS() {
  const page = await openPage({ width: 1920, height: 1080, ua: WEBOS_UA });
  try {
    const info = await page.eval(`(() => {
      const i = window.WWWMAMEDevice.detectBrowser();
      return { platform: i.platform, tv: i.isTV, fine: i.hasFinePointer };
    })()`);
    assert(info.platform === "webos" && info.tv === true && info.fine === false, "webOS detection wrong: " + JSON.stringify(info));

    await openSettings(page);
    await waitFor(page, `document.querySelector("#device-badge")?.textContent === "LG webOS TV"`);
    const hints = await page.eval(`Array.from(document.querySelectorAll("#device-hints li")).map((x) => x.textContent)`);
    assert(hints.some((h) => /TV remote/.test(h)), "webOS remote hint missing");

    // Remote Back (webOS keyCode 461) closes the visible Settings view.
    await page.keyCodeEvent(461);
    await waitFor(page, `document.querySelector("#settings-view")?.hidden === true`);
    await page.eval(`document.querySelector("#stage")?.focus()`);
    await sleep(200);

    // Remote OK (13) -> next level, Down (40) moves, Back (461) returns.
    const s0 = await page.eval(`document.querySelector("#sentence")?.textContent || ""`);
    await page.keyCodeEvent(13);
    await waitFor(page, `document.querySelector("#sentence")?.textContent !== ${JSON.stringify(s0)}`);
    const s1 = await page.eval(`document.querySelector("#sentence")?.textContent || ""`);
    await page.keyCodeEvent(40);
    await waitFor(page, `document.querySelector("#sentence")?.textContent !== ${JSON.stringify(s1)}`);
    const s2 = await page.eval(`document.querySelector("#sentence")?.textContent || ""`);
    await page.keyCodeEvent(461);
    await waitFor(page, `document.querySelector("#sentence")?.textContent === ${JSON.stringify(s0)}`);
    assert(s2 !== s1, "TV remote Down did not move selection");

    assertNoExceptions(page, "webOS TV");
    console.log("ok - webOS TV detection, hints, remote keys and Settings close");
  } finally {
    await page.close();
  }
}

async function scenarioSteamDeck() {
  const page = await openPage({ width: 1280, height: 800, ua: LINUX_UA });
  try {
    await page.eval(`(() => {
      const valve = {
        connected: true,
        id: "Microsoft X-Box 360 pad 0 (STANDARD GAMEPAD Vendor: 28de Product: 11ff)",
        mapping: "standard",
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
        axes: [0, 0, 0, 0],
      };
      Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => [valve] });
    })()`);
    const info = await page.eval(`(() => {
      const i = window.WWWMAMEDevice.detectBrowser();
      return { platform: i.platform, family: i.padFamily };
    })()`);
    assert(info.platform === "steamdeck" && info.family === "steam-input", "Steam Deck detection wrong: " + JSON.stringify(info));

    await openSettings(page);
    await waitFor(page, `document.querySelector("#device-badge")?.textContent === "Steam Deck"`);
    const hints = await page.eval(`Array.from(document.querySelectorAll("#device-hints li")).map((x) => x.textContent)`);
    assert(hints.some((h) => /hold Menu/i.test(h)), "Deck gamepad-mode hint missing");
    assert(hints.some((h) => /flatpak/i.test(h)), "Deck Flatpak hint missing");

    // Controller test sees the Valve/Steam Input virtual pad as a standard pad.
    await openTestpadSection(page);
    await waitFor(page, `(() => {
      const text = document.querySelector("#testpad-pad-info")?.textContent || "";
      return text.includes("standard mapping") && text.includes("steam-input");
    })()`);

    assertNoExceptions(page, "Steam Deck");
    console.log("ok - Steam Deck detection, hints and Steam Input pad layout");
  } finally {
    await page.close();
  }
}

async function scenarioManifestLazyLoading() {
  const fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), "wwmm-manifest-qa-"));
  const excluded = new Set(["catalog.index.json", "catalog.json", "catalog.trace.json", "catalogs", ".git"]);
  for (const name of fs.readdirSync(ROOT)) {
    if (excluded.has(name)) continue;
    try {
      fs.symlinkSync(path.join(ROOT, name), path.join(fixtureDir, name));
    } catch (_) { /* ignore symlink failures for optional entries */ }
  }
  const fixtureEntries = {
    mame: [
      { id: "pacman", title: "Pac-Man", platform: "mame", core: "arcade", year: 1980, manufacturer: "Namco", tags: [] },
    ],
    nes: [
      { id: "contra", title: "Contra", platform: "nes", core: "fceumm", year: 1988, manufacturer: "Konami", tags: [] },
      { id: "zelda", title: "The Legend of Zelda", platform: "nes", core: "fceumm", year: 1986, manufacturer: "Nintendo", tags: [] },
    ],
    snes: [
      { id: "supermario", title: "Super Mario World", platform: "snes", core: "snes9x", year: 1990, manufacturer: "Nintendo", tags: [] },
    ],
  };
  fs.mkdirSync(path.join(fixtureDir, "catalogs"));
  for (const [id, entries] of Object.entries(fixtureEntries)) {
    fs.writeFileSync(
      path.join(fixtureDir, "catalogs", `${id}.json`),
      JSON.stringify({ schemaVersion: 2, entries }),
    );
  }
  // c64.json is intentionally absent so loadAll() fails after snes commits.
  fs.writeFileSync(path.join(fixtureDir, "catalog.index.json"), JSON.stringify({
    schemaVersion: 3,
    generatedAt: "2026-01-01T00:00:00.000Z",
    defaultPlatform: "mame",
    platforms: [
      { id: "mame", order: 10, count: 1, file: "catalogs/mame.json" },
      { id: "nes", order: 20, count: 5, file: "catalogs/nes.json" },
      { id: "snes", order: 30, count: 1, file: "catalogs/snes.json" },
      { id: "c64", order: 40, count: 1, file: "catalogs/c64.json" },
    ],
  }, null, 2));

  const server = await startServer(fixtureDir);
  const base = `http://127.0.0.1:${server.port}/`;
  let page = null;
  try {
    page = await openPage({ base });
    await waitFor(page, `(document.querySelector("#result-count")?.textContent || "") === "4 platforms"`);
    const startup = await page.eval(`(() => ({
      meta: document.querySelector("#settings-catalog-meta")?.textContent || "",
      count: document.querySelector("#result-count")?.textContent || "",
      all: window.Catalog.getAll().length,
      loaded: ["mame", "nes", "snes", "c64"].map((id) => window.Catalog.isPlatformLoaded(id)),
      sentence: document.querySelector("#sentence")?.textContent || "",
    }))()`);
    assert(startup.meta.includes("8 games · 4 platforms"), "manifest meta wrong: " + startup.meta);
    assert(startup.all === 1, "startup should load only default platform entries: " + startup.all);
    assert(JSON.stringify(startup.loaded) === JSON.stringify([true, false, false, false]),
      "startup loaded state wrong: " + JSON.stringify(startup.loaded));
    assert(/MAME|Arcade/i.test(startup.sentence), "startup root selection wrong: " + startup.sentence);
    let chunkRequests = requestedUrls(page, /\/catalogs\//);
    assert(chunkRequests.length === 1 && /\/catalogs\/mame\.json$/.test(chunkRequests[0]),
      "startup should fetch only default chunk: " + JSON.stringify(chunkRequests));

    // Hold a gamepad direction across the lazy-load rebuild: it must not double-fire.
    await page.eval(`(() => {
      const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
      window.__testPad = {
        connected: true,
        id: "Test Pad (STANDARD GAMEPAD Vendor: 0000 Product: 0000)",
        mapping: "standard",
        buttons,
        axes: [0, 0, 0, 0],
      };
      window.__testPads = [window.__testPad];
      Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => window.__testPads });
    })()`);
    await sleep(150);
    await page.eval(`(() => {
      window.__testPad.buttons[13].pressed = true;
      window.__testPad.buttons[13].value = 1;
    })()`);
    await waitFor(page, `window.Catalog.isPlatformLoaded("nes")`);
    await waitFor(page, `(() => (document.querySelector("#sentence")?.textContent || "").includes("Nintendo Entertainment System"))()`);
    await sleep(300);
    const heldAfterRebuild = await page.eval(`(() => ({
      saved: localStorage.getItem("wwwmame.menu.v1") || "",
      snesLoaded: window.Catalog.isPlatformLoaded("snes"),
      all: window.Catalog.getAll().length,
      sentence: document.querySelector("#sentence")?.textContent || "",
    }))()`);
    assert(heldAfterRebuild.saved.includes('"key":"nes"'), "rebuild lost NES selection: " + heldAfterRebuild.saved);
    assert(!heldAfterRebuild.snesLoaded, "held gamepad button double-fired across rebuild");
    assert(heldAfterRebuild.all === 3, "NES chunk entries missing: " + heldAfterRebuild.all);
    chunkRequests = requestedUrls(page, /\/catalogs\//);
    assert(chunkRequests.filter((u) => /\/catalogs\/nes\.json$/.test(u)).length === 1,
      "nes chunk not fetched exactly once: " + JSON.stringify(chunkRequests));
    assert(chunkRequests.filter((u) => /\/catalogs\/snes\.json$/.test(u)).length === 0,
      "snes chunk fetched before search: " + JSON.stringify(chunkRequests));

    // Release, then verify the pad works again and moves back to MAME.
    await page.eval(`(() => {
      window.__testPad.buttons[13].pressed = false;
      window.__testPad.buttons[13].value = 0;
    })()`);
    await sleep(150);
    await page.eval(`(() => {
      window.__testPad.buttons[12].pressed = true;
      window.__testPad.buttons[12].value = 1;
    })()`);
    await waitFor(page, `(() => (document.querySelector("#sentence")?.textContent || "").includes("MAME"))()`);
    await page.eval(`(() => {
      window.__testPad.buttons[12].pressed = false;
      window.__testPad.buttons[12].value = 0;
      window.__testPads = [];
    })()`);
    await sleep(120);

    // Search triggers loadAll(): snes commits, c64 404s. Rebuild must expose snes.
    await page.eval(`(() => {
      const input = document.querySelector("#search-input");
      input.focus();
      input.value = "Mario";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    await waitFor(page, `window.Catalog.isPlatformLoaded("snes")`);
    await waitFor(page, `(document.querySelector("#catalog-status")?.textContent || "").includes("Could not load all platforms")`);
    await waitFor(page, `(document.querySelector("#result-count")?.textContent || "") === "1 result"`);
    await sleep(500);
    const partial = await page.eval(`(() => ({
      status: document.querySelector("#catalog-status")?.textContent || "",
      input: document.querySelector("#search-input")?.value || "",
      count: document.querySelector("#result-count")?.textContent || "",
      meta: document.querySelector("#settings-catalog-meta")?.textContent || "",
      sentence: document.querySelector("#sentence")?.textContent || "",
      all: window.Catalog.getAll().length,
      loaded: ["mame", "nes", "snes", "c64"].map((id) => window.Catalog.isPlatformLoaded(id)),
    }))()`);
    assert(partial.input === "Mario", "search query lost after failure rebuild: " + partial.input);
    assert(partial.count === "1 result", "loaded chunk missing from post-failure search model: " + partial.count);
    assert(partial.sentence.includes("Super Mario World"), "post-failure search render wrong: " + partial.sentence);
    assert(partial.status.includes("Could not load all platforms"), "failure status not shown after rebuild: " + partial.status);
    assert(partial.all === 4, "committed chunks missing after partial loadAll failure: " + partial.all);
    assert(JSON.stringify(partial.loaded) === JSON.stringify([true, true, true, false]),
      "partial loaded state wrong: " + JSON.stringify(partial.loaded));
    assert(partial.meta.includes("8 games · 4 platforms"), "manifest meta changed after lazy loads: " + partial.meta);
    chunkRequests = requestedUrls(page, /\/catalogs\//);
    assert(chunkRequests.filter((u) => /\/catalogs\/snes\.json$/.test(u)).length === 1,
      "snes chunk fetch count wrong: " + JSON.stringify(chunkRequests));
    assert(chunkRequests.filter((u) => /\/catalogs\/c64\.json$/.test(u)).length === 1,
      "failed c64 chunk retried in a loop: " + JSON.stringify(chunkRequests));

    // Clearing search returns to the menu; committed platforms must be usable without refetching.
    await page.eval(`(() => {
      const input = document.querySelector("#search-input");
      input.value = "";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.blur();
      const stage = document.querySelector("#stage");
      if (stage) stage.focus();
    })()`);
    await waitFor(page, `(document.querySelector("#result-count")?.textContent || "") === "4 platforms"`);
    await page.key("ArrowDown", "ArrowDown", 40);
    await waitFor(page, `(() => (document.querySelector("#sentence")?.textContent || "").includes("Nintendo Entertainment System"))()`);
    await page.key("ArrowDown", "ArrowDown", 40);
    await waitFor(page, `(() => (document.querySelector("#sentence")?.textContent || "").includes("Super Nintendo Entertainment System"))()`);
    await page.key("Enter", "Enter", 13);
    await waitFor(page, `(document.querySelector("#result-count")?.textContent || "") === "1 letter"`);
    const afterClear = await page.eval(`(() => ({
      count: document.querySelector("#result-count")?.textContent || "",
      sentence: document.querySelector("#sentence")?.textContent || "",
      all: window.Catalog.getAll().length,
      snesLoaded: window.Catalog.isPlatformLoaded("snes"),
      status: document.querySelector("#catalog-status")?.textContent || "",
    }))()`);
    assert(afterClear.snesLoaded && afterClear.all === 4, "loaded chunks unusable after clearing search: " + JSON.stringify(afterClear));
    assert(afterClear.count === "1 letter", "snes letter wheel wrong after clearing search: " + afterClear.count);
    assert(afterClear.status.includes("Could not load all platforms"), "failure status lost after clearing search: " + afterClear.status);
    chunkRequests = requestedUrls(page, /\/catalogs\//);
    assert(chunkRequests.filter((u) => /\/catalogs\/nes\.json$/.test(u)).length === 1,
      "nes chunk refetched after clear search: " + JSON.stringify(chunkRequests));
    assert(chunkRequests.filter((u) => /\/catalogs\/snes\.json$/.test(u)).length === 1,
      "snes chunk refetched after clear search: " + JSON.stringify(chunkRequests));
    assert(chunkRequests.filter((u) => /\/catalogs\/c64\.json$/.test(u)).length === 1,
      "c64 chunk retried after clearing search: " + JSON.stringify(chunkRequests));

    // Saved favorites on lazy platforms must survive reload: seed a NES favorite,
    // clear menu state, reload, and verify startup loads only MAME + NES and shows
    // the Favorites root entry without fetching snes/c64.
    await page.eval(`new Promise((resolve, reject) => {
      const req = indexedDB.open("wwwmame.favorites.v1", 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("favorites")) db.createObjectStore("favorites", { keyPath: "gameKey" });
        if (!db.objectStoreNames.contains("roms")) db.createObjectStore("roms");
      };
      req.onerror = () => reject(req.error || new Error("indexedDB open failed"));
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction("favorites", "readwrite");
        tx.objectStore("favorites").put({
          gameKey: "nes:contra",
          title: "Contra",
          romFileName: "contra.nes",
          size: 1,
          type: "application/octet-stream",
          savedAt: Date.now(),
        });
        tx.oncomplete = () => { db.close(); resolve(true); };
        tx.onerror = () => reject(tx.error || new Error("favorite seed failed"));
      };
    })`);
    await page.eval(`localStorage.clear()`);
    const chunkRequestsBeforeReload = requestedUrls(page, /\/catalogs\//).length;
    await page.goto(base + "?favorite-reload=1");
    await waitFor(page, `window.Catalog && Catalog.state.loaded && Catalog.isPlatformLoaded("nes") && Catalog.getAll().length === 3`, 12000);
    await waitFor(page, `(document.querySelector("#result-count")?.textContent || "").length > 0`, 12000);
    await sleep(300);
    const favoriteReload = await page.eval(`(() => ({
      loaded: ["mame", "nes", "snes", "c64"].map((id) => window.Catalog.isPlatformLoaded(id)),
      contra: !!window.Catalog.getByKey("nes:contra"),
      all: window.Catalog.getAll().length,
      stage: (document.querySelector("#stage")?.innerText || "").replace(/\\s+/g, " "),
      count: document.querySelector("#result-count")?.textContent || "",
    }))()`);
    assert(JSON.stringify(favoriteReload.loaded) === JSON.stringify([true, true, false, false]),
      "startup should load only default + favorite platform chunks: " + JSON.stringify(favoriteReload.loaded));
    assert(favoriteReload.contra && favoriteReload.all === 3, "favorite NES game missing after reload: " + JSON.stringify(favoriteReload));
    assert(/Favorites/i.test(favoriteReload.stage), "Favorites entry missing after reload: " + favoriteReload.stage.slice(0, 200));
    const reloadChunkRequests = requestedUrls(page, /\/catalogs\//).slice(chunkRequestsBeforeReload);
    assert(reloadChunkRequests.some((u) => /\/catalogs\/mame\.json$/.test(u)), "default chunk not fetched on favorites reload");
    assert(reloadChunkRequests.some((u) => /\/catalogs\/nes\.json$/.test(u)), "favorite platform chunk not fetched on reload");
    assert(!reloadChunkRequests.some((u) => /\/catalogs\/(snes|c64)\.json$/.test(u)),
      "unrelated platform chunks fetched on favorites reload: " + JSON.stringify(reloadChunkRequests));
    assertNoExceptions(page, "manifest lazy loading");
    console.log("ok - manifest lazy loading, held gamepad latch and partial loadAll failure recovery");
  } finally {
    try { if (page) await page.close(); } catch (_) { /* ignore */ }
    try { server.proc.kill("SIGKILL"); } catch (_) { /* ignore */ }
    try { fs.rmSync(fixtureDir, { recursive: true, force: true }); } catch (_) { /* ignore */ }
  }
}

async function readPlatformWheelSample(page) {
  return page.eval(`(() => {
    const stage = document.querySelector("#stage");
    const wheel = document.querySelector("#sentence-wheel");
    const sentence = document.querySelector("#sentence");
    const lead = document.querySelector(".sentence-lead");
    const active = document.querySelector("[data-active-value]");
    const logo = active && active.querySelector(".platform-logo");
    const rect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    return {
      titleLength: stage.dataset.titleLength || "",
      wheelFont: lead ? getComputedStyle(wheel).fontSize : "",
      leadFont: lead ? getComputedStyle(lead).fontSize : "",
      wheelRect: rect(wheel),
      sentenceRect: rect(sentence),
      activeRect: rect(active),
      logoRect: rect(logo),
      logoSrc: logo ? logo.getAttribute("src") : "",
      logoLoaded: !!(logo && logo.complete && logo.naturalWidth > 0),
      wheelScrollWidth: wheel.scrollWidth,
      wheelClientWidth: wheel.clientWidth,
      docScrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
  })()`);
}

async function assertPlatformWheelStable(page, label) {
  await page.eval(`document.querySelector("#stage")?.focus()`);
  const samples = [];
  let previousSrc = "";
  for (let step = 0; step < 5; step += 1) {
    if (step > 0) {
      await page.key("ArrowDown", "ArrowDown", 40);
      await waitFor(page, `(() => {
        const wheel = document.querySelector("#sentence-wheel");
        const logo = document.querySelector("[data-active-value] .platform-logo");
        return !!wheel && wheel.getAttribute("aria-busy") === "false"
          && !!logo && logo.getAttribute("src") !== ${JSON.stringify(previousSrc)};
      })()`);
      await sleep(80);
    }
    const sample = await readPlatformWheelSample(page);
    assert(sample.logoLoaded, `${label}: platform logo failed to load: ${JSON.stringify(sample)}`);
    assert(sample.titleLength === "short", `${label}: platform title-length must stay stable: ${JSON.stringify(sample)}`);
    assert(sample.activeRect && sample.activeRect.width > 0 && sample.activeRect.height > 0, `${label}: active platform collapsed: ${JSON.stringify(sample)}`);
    assert(sample.activeRect.left >= sample.wheelRect.left - 1 && sample.activeRect.right <= sample.wheelRect.right + 1,
      `${label}: active platform spills outside wheel: ${JSON.stringify(sample)}`);
    assert(sample.logoRect && sample.logoRect.width > 0 && sample.logoRect.height > 0,
      `${label}: logo box collapsed: ${JSON.stringify(sample)}`);
    assert(sample.wheelScrollWidth <= sample.wheelClientWidth + 1, `${label}: wheel overflows horizontally: ${JSON.stringify(sample)}`);
    assert(sample.docScrollWidth <= sample.innerWidth + 1, `${label}: page overflows horizontally: ${JSON.stringify(sample)}`);
    samples.push(sample);
    previousSrc = sample.logoSrc;
  }
  const base = samples[0];
  for (const sample of samples.slice(1)) {
    assert(sample.wheelFont === base.wheelFont, `${label}: platform wheel font changed ${base.wheelFont} -> ${sample.wheelFont}`);
    assert(sample.leadFont === base.leadFont, `${label}: Let's play font changed ${base.leadFont} -> ${sample.leadFont}`);
    assert(Math.abs(sample.wheelRect.height - base.wheelRect.height) <= 1,
      `${label}: platform wheel height jumped ${base.wheelRect.height} -> ${sample.wheelRect.height}`);
    assert(Math.abs(sample.sentenceRect.height - base.sentenceRect.height) <= 1,
      `${label}: platform sentence height jumped ${base.sentenceRect.height} -> ${sample.sentenceRect.height}`);
  }
  // Entering the currently selected platform (C64) keeps the logo in the breadcrumb.
  await page.key("Enter", "Enter", 13);
  await waitFor(page, `document.querySelector("#stage")?.dataset.level === "letter"`);
  await waitFor(page, `document.querySelector("#sentence-wheel")?.getAttribute("aria-busy") === "false"`);
  const crumb = await page.eval(`(() => {
    const wheel = document.querySelector("#sentence-wheel");
    const crumbButton = Array.from(document.querySelectorAll(".sentence-token.is-done"))
      .find((button) => button.getAttribute("data-token") === "platform");
    const logo = crumbButton && crumbButton.querySelector(".platform-logo");
    const wr = wheel.getBoundingClientRect();
    const br = crumbButton ? crumbButton.getBoundingClientRect() : null;
    const lr = logo ? logo.getBoundingClientRect() : null;
    return {
      src: logo ? logo.getAttribute("src") : "",
      loaded: !!(logo && logo.complete && logo.naturalWidth > 0),
      crumbRect: br ? { left: br.left, right: br.right } : null,
      logoRect: lr ? { width: lr.width, height: lr.height, left: lr.left, right: lr.right } : null,
      wheelRect: { left: wr.left, right: wr.right },
      docScrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
  })()`);
  assert(/c64\.svg$/.test(crumb.src) && crumb.loaded, `${label}: C64 breadcrumb logo missing: ${JSON.stringify(crumb)}`);
  assert(crumb.crumbRect && crumb.crumbRect.left >= crumb.wheelRect.left - 1 && crumb.crumbRect.right <= crumb.wheelRect.right + 1,
    `${label}: breadcrumb logo spills outside wheel: ${JSON.stringify(crumb)}`);
  assert(crumb.logoRect && crumb.logoRect.width > 0 && crumb.logoRect.height > 0, `${label}: breadcrumb logo collapsed: ${JSON.stringify(crumb)}`);
  assert(crumb.docScrollWidth <= crumb.innerWidth + 1, `${label}: breadcrumb causes horizontal overflow: ${JSON.stringify(crumb)}`);
}

async function captureWheelMotion(page, key, code, keyCode) {
  await page.eval(`(() => {
    window.__wheelMotionFrames = [];
    const t0 = performance.now();
    const rect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    function snap() {
      const stage = document.querySelector("#stage");
      const wheel = document.querySelector("#sentence-wheel");
      const active = document.querySelector("[data-active-value]");
      const ghost = document.querySelector(".wheel-ghost");
      const morph = document.querySelector(".wheel-morph-ghost");
      const cs = (el) => el ? getComputedStyle(el) : null;
      window.__wheelMotionFrames.push({
        t: performance.now() - t0,
        busy: wheel ? wheel.getAttribute("aria-busy") : null,
        wheelRect: rect(wheel),
        active: active ? { rect: rect(active), clip: cs(active).clipPath, opacity: cs(active).opacity, transform: cs(active).transform } : null,
        ghost: ghost ? { rect: rect(ghost), clip: cs(ghost).clipPath, opacity: cs(ghost).opacity } : null,
        morph: morph ? { rect: rect(morph), opacity: cs(morph).opacity, transform: cs(morph).transform } : null,
        wheelStyleHeight: wheel ? (wheel.style.height || "") : "",
        docScrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      });
      if (performance.now() - t0 < 520) requestAnimationFrame(snap);
    }
    requestAnimationFrame(snap);
  })()`);
  await page.key(key, key, keyCode);
  await sleep(620);
  return page.eval(`window.__wheelMotionFrames`);
}

function clipCollapses(clip) {
  if (!clip || clip === "none") return false;
  const match = /inset\(0px 0px ([0-9.]+)%(?: 0px)?\)/.exec(clip);
  return !!match && Number(match[1]) > 0.5;
}

async function activeTitleState(page) {
  return page.eval(`(() => {
    const active = document.querySelector("[data-active-value]");
    const wheel = document.querySelector("#sentence-wheel");
    if (!active) return null;
    const cs = getComputedStyle(active);
    const r = active.getBoundingClientRect();
    const lineHeight = parseFloat(cs.lineHeight) || 1;
    const neighbors = Array.from(document.querySelectorAll(".wheel-neighbor")).map((button) => {
      const ncs = getComputedStyle(button);
      return {
        text: button.textContent,
        title: button.getAttribute("title") || "",
        ariaLabel: button.getAttribute("aria-label") || "",
        textOverflow: ncs.textOverflow,
        whiteSpace: ncs.whiteSpace,
        lines: Math.round(button.getBoundingClientRect().height / lineHeight),
      };
    });
    return {
      text: active.textContent,
      lines: Math.max(1, Math.round(r.height / lineHeight)),
      clip: cs.clipPath,
      transform: cs.transform,
      busy: wheel ? wheel.getAttribute("aria-busy") : null,
      wheelStyleHeight: wheel ? (wheel.style.height || "") : "",
      ghosts: document.querySelectorAll(".wheel-ghost, .wheel-morph-ghost").length,
      neighbors,
    };
  })()`);
}

function assertWheelMotionFrames(frames, label, options = {}) {
  assert(frames.length > 0, `${label}: no animation frames captured`);
  const busyFrames = frames.filter((frame) => frame.busy === "true");
  assert(busyFrames.length > 0, `${label}: wheel was never aria-busy during the transition`);
  const ghostFrames = frames.filter((frame) => frame.ghost);
  assert(ghostFrames.length > 0, `${label}: outgoing ghost was not rendered during transition`);
  if (options.incomingMorph) {
    const morphFrames = frames.filter((frame) => frame.morph && Number(frame.morph.opacity) > 0);
    assert(morphFrames.length > 0, `${label}: single-line morph ghost never appeared`);
    assert(frames.some((frame) => frame.active && clipCollapses(frame.active.clip)),
      `${label}: incoming wrapped active title never expanded from a clipped single-line state`);
    assert(frames.some((frame) => frame.active && (frame.active.clip === "none" || /inset\(0px 0px 0(?:\.00)?%(?: 0px)?\)/.test(frame.active.clip || ""))),
      `${label}: incoming active title clip never settled to full layout`);
  }
  if (options.outgoingCollapse) {
    assert(frames.some((frame) => frame.ghost && clipCollapses(frame.ghost.clip)),
      `${label}: outgoing wrapped ghost never collapsed toward a single line`);
  }
  for (const frame of frames) {
    if (!frame.wheelRect || !frame.active) continue;
    const left = frame.wheelRect.left;
    const right = frame.wheelRect.right;
    for (const layer of [frame.active, frame.ghost, frame.morph]) {
      if (!layer || !layer.rect) continue;
      assert(layer.rect.left >= left - 2 && layer.rect.left <= left + 2,
        `${label}: transitioning text drifted off the wheel indent: ${JSON.stringify({ layer, wheel: frame.wheelRect })}`);
      assert(layer.rect.right <= right + 2,
        `${label}: transitioning text overflowed the wheel horizontally: ${JSON.stringify({ layer, wheel: frame.wheelRect })}`);
    }
    assert(frame.docScrollWidth <= frame.innerWidth + 1, `${label}: transition caused horizontal page overflow`);
  }
  const settled = frames[frames.length - 1];
  assert(settled.busy === "false", `${label}: wheel stayed busy after transition`);
  assert(!settled.ghost && !settled.morph, `${label}: ghost layers were not cleaned up`);
  assert(settled.active && settled.active.clip === "none", `${label}: active clip was not cleared`);
  assert(settled.active && (settled.active.transform === "none" || settled.active.transform === "matrix(1, 0, 0, 1, 0, 0)"),
    `${label}: active transform was not cleared: ${settled.active && settled.active.transform}`);
  assert(settled.wheelStyleHeight === "", `${label}: wheel height tween style was not cleared`);
}

async function scenarioWheelPlatformAndTitleMorph() {
  for (const config of [
    { label: "desktop", options: { width: 1440, height: 900 } },
    { label: "mobile", options: { width: 390, height: 844, dpr: 2, mobile: true, ua: PHONE_UA } },
    { label: "compact landscape", options: { width: 1024, height: 600 } },
  ]) {
    const page = await openPage(config.options);
    try {
      await assertPlatformWheelStable(page, config.label);
      assertNoExceptions(page, `${config.label} platform wheel stability`);
    } finally {
      await page.close();
    }
  }

  const page = await openPage({ width: 1440, height: 900 });
  try {
    await typeSearch(page, "Pac-Man");
    await page.eval(`document.querySelector("#stage")?.focus()`);
    // Move to the second single-line "Pac-Man" entry (long wrapped title follows it).
    await page.key("ArrowDown", "ArrowDown", 40);
    await waitFor(page, `document.querySelector("#sentence-wheel")?.getAttribute("aria-busy") === "false"`);
    await sleep(80);
    const singleBefore = await activeTitleState(page);
    assert(singleBefore.text === "Pac-Man" && singleBefore.lines === 1,
      `morph fixture: expected a single-line Pac-Man title before scrolling down: ${JSON.stringify(singleBefore)}`);

    const downFrames = await captureWheelMotion(page, "ArrowDown", "ArrowDown", 40);
    const longAfter = await activeTitleState(page);
    assert(/Championship Edition/.test(longAfter.text) && longAfter.lines >= 3,
      `morph single->multi: expected wrapped long title: ${JSON.stringify(longAfter)}`);
    assertWheelMotionFrames(downFrames, "single-line -> wrapped title", { incomingMorph: true });

    const upFrames = await captureWheelMotion(page, "ArrowUp", "ArrowUp", 38);
    const singleAfter = await activeTitleState(page);
    assert(singleAfter.text === "Pac-Man" && singleAfter.lines === 1,
      `morph multi->single: expected single-line title after scrolling up: ${JSON.stringify(singleAfter)}`);
    assertWheelMotionFrames(upFrames, "wrapped title -> single-line", { outgoingCollapse: true });
    const longNeighbor = singleAfter.neighbors.find((neighbor) => /Championship Edition/.test(neighbor.text));
    assert(longNeighbor, "wrapped title should appear as a single-line ellipsis neighbour row once scrolled away");
    assert(longNeighbor.textOverflow === "ellipsis" && longNeighbor.whiteSpace === "nowrap",
      `neighbour rows must stay single-line ellipsis: ${JSON.stringify(longNeighbor)}`);
    assert(longNeighbor.title.includes("Championship Edition") && /(game|result)/i.test(longNeighbor.ariaLabel),
      `neighbour row must keep full title/title/aria-label: ${JSON.stringify(longNeighbor)}`);

    assertNoExceptions(page, "wheel platform stability and title morph");
    console.log("ok - platform wheel stays stable and long titles morph smoothly to/from single-line rows");
  } finally {
    await page.close();
  }
}

async function main() {
  const requireChrome = process.argv.includes("--require-chrome") || process.env.WWMM_QA_REQUIRE_CHROME === "1";
  if (!findChrome()) {
    if (requireChrome) {
      console.error("FAIL: no Chrome/Chromium binary found (set CHROME_BIN)");
      process.exit(1);
    }
    console.log("SKIP: no Chrome/Chromium binary found (set CHROME_BIN to enable browser QA)");
    process.exit(0);
  }
  const server = await startServer();
  BASE = `http://127.0.0.1:${server.port}/`;
  try {
    const scenarios = [
      scenarioDesktopSettingsAndTestpad,
      scenarioResetRemaps,
      scenarioDesktopLaunches,
      scenarioPhoneTouch,
      scenarioTVWebOS,
      scenarioSteamDeck,
      scenarioManifestLazyLoading,
      scenarioWheelPlatformAndTitleMorph,
    ];
    for (const scenario of scenarios) await scenario();
    console.log("browser QA tests passed");
  } finally {
    try { server.proc.kill("SIGKILL"); } catch (_) { /* ignore */ }
  }
}

main().catch((err) => {
  console.error("BROWSER QA FAIL:", err && err.message ? err.message : err);
  process.exit(1);
});
