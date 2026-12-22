import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    process.env.CHROME_PATH,
    "google-chrome",
    "google-chrome-stable",
    "chromium",
    "chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (candidate.includes("/") && fs.existsSync(candidate)) return candidate;
    const dirs = (process.env.PATH || "").split(path.delimiter);
    for (const dir of dirs) {
      const full = path.join(dir, candidate);
      if (fs.existsSync(full)) return full;
    }
  }
  return null;
}

function waitForExit(child, timeoutMs = 1500) {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve(true);
      return;
    }
    let settled = false;
    const finish = (exited) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(exited);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    child.once("exit", () => finish(true));
    child.once("close", () => finish(true));
  });
}

async function removeProfile(profile) {
  for (let i = 0; i < 12; i++) {
    try {
      fs.rmSync(profile, { recursive: true, force: true });
      return;
    } catch (_) {
      await sleep(100);
    }
  }
}

export async function launch({ width = 1440, height = 900, dpr = 1, mobile = false, timeoutMs = 20000 } = {}) {
  const chromeBin = findChrome();
  if (!chromeBin) throw new Error("No Chrome/Chromium binary found (set CHROME_BIN)");
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "wwmm-chrome-"));
  const chrome = spawn(chromeBin, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
    "--disable-dev-shm-usage", "--autoplay-policy=no-user-gesture-required",
    "--no-first-run", "--no-default-browser-check",
    "--disable-background-networking", "--disable-component-update",
    "--disable-sync", "--disable-default-apps", "--disable-extensions",
    "--disable-domain-reliability", "--metrics-recording-only", "--no-pings",
    // Block external DNS/network so the QA run stays local-only.
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost",
    "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
  ], { stdio: "ignore" });
  let spawnError = null;
  chrome.once("error", (err) => { spawnError = err; });

  async function forceCleanup() {
    try { chrome.kill("SIGTERM"); } catch (_) { /* ignore */ }
    if (!(await waitForExit(chrome, 1200))) {
      try { chrome.kill("SIGKILL"); } catch (_) { /* ignore */ }
      await waitForExit(chrome, 1200);
    }
    await removeProfile(profile);
  }

  try {
    // Chrome writes the chosen port to <profile>/DevToolsActivePort.
    const portFile = path.join(profile, "DevToolsActivePort");
    let debugPort = 0;
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      if (spawnError) throw new Error("Failed to start Chrome: " + spawnError.message);
      if (chrome.exitCode !== null) throw new Error("Chrome exited early (code " + chrome.exitCode + ")");
      try {
        const port = Number(fs.readFileSync(portFile, "utf8").split(/\r?\n/)[0].trim());
        if (Number.isInteger(port) && port > 0) {
          debugPort = port;
          break;
        }
      } catch (_) { /* not written yet */ }
      await sleep(100);
    }
    if (!debugPort) throw new Error("Chrome DevTools port did not become available");

    let target = null;
    const listStarted = Date.now();
    while (Date.now() - listStarted < timeoutMs) {
      if (chrome.exitCode !== null) throw new Error("Chrome exited before exposing a page target");
      try {
        const res = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
        const list = await res.json();
        target = list.find((t) => t.type === "page");
        if (target) break;
      } catch (_) { /* retry */ }
      await sleep(100);
    }
    if (!target) throw new Error("Chrome did not expose a page target");

    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Chrome DevTools WebSocket open timeout")), timeoutMs);
      ws.addEventListener("open", () => { clearTimeout(timer); resolve(); }, { once: true });
      ws.addEventListener("error", () => { clearTimeout(timer); reject(new Error("Chrome DevTools WebSocket error")); }, { once: true });
    });

    let id = 0;
    let closed = false;
    const pending = new Map();
    const events = [];

    function failPending(message) {
      for (const entry of pending.values()) entry.reject(new Error(message));
      pending.clear();
    }

    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const entry = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) entry.reject(new Error(JSON.stringify(msg.error)));
        else entry.resolve(msg.result);
      } else if (msg.method) {
        events.push(msg);
      }
    });
    ws.addEventListener("close", () => {
      closed = true;
      failPending("Chrome DevTools connection closed");
    });
    ws.addEventListener("error", () => {
      closed = true;
      failPending("Chrome DevTools connection error");
    });
    chrome.once("exit", () => {
      closed = true;
      failPending("Chrome process exited");
    });

    const send = (method, params = {}, sendTimeoutMs = 15000) => new Promise((resolve, reject) => {
      if (closed) {
        reject(new Error("Chrome DevTools connection closed"));
        return;
      }
      const mid = ++id;
      const timer = setTimeout(() => {
        pending.delete(mid);
        reject(new Error(`Chrome DevTools timeout: ${method}`));
      }, sendTimeoutMs);
      pending.set(mid, {
        resolve: (value) => { clearTimeout(timer); resolve(value); },
        reject: (err) => { clearTimeout(timer); reject(err); },
      });
      try {
        ws.send(JSON.stringify({ id: mid, method, params }));
      } catch (err) {
        pending.delete(mid);
        clearTimeout(timer);
        reject(err);
      }
    });

    const page = {
      chrome, send, events,
      async init() {
        await send("Page.enable");
        await send("Runtime.enable");
        await send("Emulation.setDeviceMetricsOverride", {
          width, height, deviceScaleFactor: dpr, mobile,
          screenWidth: width, screenHeight: height,
        });
        if (mobile) {
          await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
        }
      },
      async goto(url, timeout = 15000) {
        await send("Page.navigate", { url });
        const started = Date.now();
        while (Date.now() - started < timeout) {
          try {
            const state = await page.eval(`({ ready: document.readyState, href: location.href })`);
            if (state && state.ready === "complete" && typeof state.href === "string" && state.href.startsWith(url)) {
              await sleep(60);
              return;
            }
          } catch (_) { /* navigation in progress */ }
          await sleep(100);
        }
        throw new Error("navigation timeout: " + url);
      },
      async eval(expression) {
        const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
        if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
        return r.result.value;
      },
      async key(key, code, keyCode) {
        const base = { key, code: code || key, windowsVirtualKeyCode: keyCode || 0, nativeVirtualKeyCode: keyCode || 0 };
        await send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...base });
        await send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
        await sleep(80);
      },
      async keyCodeEvent(keyCode, key = "Unidentified") {
        const base = { key, code: "", windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode };
        await send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...base });
        await send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
        await sleep(120);
      },
      exceptions() {
        return events.filter((e) => e.method === "Runtime.exceptionThrown");
      },
      async close() {
        closed = true;
        failPending("Page closed");
        try { ws.close(); } catch (_) { /* ignore */ }
        await forceCleanup();
      },
    };
    await page.init();
    return page;
  } catch (err) {
    await forceCleanup();
    throw err;
  }
}
