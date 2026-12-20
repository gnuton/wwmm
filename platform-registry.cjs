(() => {
  "use strict";

  const SCHEMA_VERSION = 1;
  const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const EXTENSION_PATTERN = /^\.[a-z0-9][a-z0-9_+-]*(?:\.[a-z0-9][a-z0-9_+-]*)*$/;
  const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/;

  let currentRegistry = null;

  function fail(message) {
    throw new Error(message);
  }

  function isObject(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
  }

  function requireText(value, field, context) {
    if (typeof value !== "string" || value.trim() === "") {
      fail(`${context}: ${field} must be a non-empty string`);
    }
    return value.trim();
  }

  function normalizeAliases(rawAliases, context) {
    if (rawAliases === undefined) return [];
    if (!Array.isArray(rawAliases)) fail(`${context}: aliases must be an array`);
    return rawAliases.map((alias, index) => {
      if (typeof alias !== "string" || alias.trim() === "") {
        fail(`${context}: aliases[${index}] must be a non-empty string`);
      }
      return alias.trim().toLowerCase();
    });
  }

  function normalizeAllowedCores(rawCores, context) {
    if (!Array.isArray(rawCores) || rawCores.length === 0) {
      fail(`${context}: allowedCores must be a non-empty array`);
    }
    const cores = [];
    const seen = new Set();
    rawCores.forEach((core, index) => {
      if (typeof core !== "string" || core.trim() === "") {
        fail(`${context}: allowedCores[${index}] must be a non-empty string`);
      }
      const normalized = core.trim().toLowerCase();
      if (!seen.has(normalized)) {
        seen.add(normalized);
        cores.push(normalized);
      }
    });
    return { cores, seen };
  }

  function normalizeRomExtensions(rawExtensions, context) {
    if (!Array.isArray(rawExtensions) || rawExtensions.length === 0) {
      fail(`${context}: romExtensions must be a non-empty array`);
    }
    const extensions = [];
    const seen = new Set();
    rawExtensions.forEach((extension, index) => {
      if (typeof extension !== "string") {
        fail(`${context}: romExtensions[${index}] must be a string`);
      }
      let normalized = extension.trim().toLowerCase();
      if (normalized === "") {
        fail(`${context}: romExtensions[${index}] must not be empty`);
      }
      if (!normalized.startsWith(".")) normalized = `.${normalized}`;
      if (!EXTENSION_PATTERN.test(normalized)) {
        fail(`${context}: invalid rom extension "${extension}"`);
      }
      if (!seen.has(normalized)) {
        seen.add(normalized);
        extensions.push(normalized);
      }
    });
    return extensions;
  }

  function normalizeLocalDirs(rawDirs, context) {
    if (!Array.isArray(rawDirs) || rawDirs.length === 0) {
      fail(`${context}: localDirs must be a non-empty array`);
    }
    const dirs = [];
    const seen = new Set();
    rawDirs.forEach((rawDir, index) => {
      if (typeof rawDir !== "string") {
        fail(`${context}: localDirs[${index}] must be a string`);
      }
      const dir = rawDir.trim();
      if (dir === "") {
        fail(`${context}: localDirs[${index}] must be a non-empty relative directory`);
      }
      if (CONTROL_CHAR_PATTERN.test(dir)) {
        fail(`${context}: localDirs[${index}] must not contain control characters`);
      }
      if (dir.includes("\\")) {
        fail(`${context}: localDirs[${index}] must not contain backslashes`);
      }
      if (dir.startsWith("/") || dir.startsWith("~") || /^[A-Za-z]:/.test(dir)) {
        fail(`${context}: localDirs[${index}] must be a relative directory (absolute paths are not allowed)`);
      }
      const segments = dir.split("/");
      if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
        fail(`${context}: localDirs[${index}] must be a safe relative directory without "." or ".." segments`);
      }
      if (!seen.has(dir)) {
        seen.add(dir);
        dirs.push(dir);
      }
    });
    return dirs;
  }

  function normalizePlatform(rawPlatform, index) {
    const where = `platforms[${index}]`;
    if (!isObject(rawPlatform)) fail(`${where} must be an object`);

    if (typeof rawPlatform.id !== "string" || rawPlatform.id.length === 0) {
      fail(`${where}: id must be a non-empty string`);
    }
    if (!ID_PATTERN.test(rawPlatform.id)) {
      fail(`${where}: id "${rawPlatform.id}" must be a lowercase slug (a-z, 0-9, hyphens)`);
    }
    const id = rawPlatform.id;
    const context = `${where} ("${id}")`;

    const label = requireText(rawPlatform.label, "label", context);
    const shortLabel = requireText(rawPlatform.shortLabel, "shortLabel", context);

    if (typeof rawPlatform.order !== "number" || !Number.isFinite(rawPlatform.order)) {
      fail(`${context}: order must be a finite number`);
    }

    const aliases = normalizeAliases(rawPlatform.aliases, context);
    const { cores: allowedCores, seen: seenCores } = normalizeAllowedCores(rawPlatform.allowedCores, context);

    if (typeof rawPlatform.defaultCore !== "string" || rawPlatform.defaultCore.trim() === "") {
      fail(`${context}: defaultCore must be a non-empty string`);
    }
    const defaultCore = rawPlatform.defaultCore.trim().toLowerCase();
    if (!seenCores.has(defaultCore)) {
      fail(`${context}: defaultCore "${defaultCore}" must be included in allowedCores`);
    }

    const romExtensions = normalizeRomExtensions(rawPlatform.romExtensions, context);
    const localDirs = normalizeLocalDirs(rawPlatform.localDirs, context);

    return {
      id,
      label,
      shortLabel,
      order: rawPlatform.order,
      aliases,
      romExtensions,
      defaultCore,
      allowedCores,
      localDirs,
    };
  }

  function clonePlatform(platform) {
    return {
      id: platform.id,
      label: platform.label,
      shortLabel: platform.shortLabel,
      order: platform.order,
      aliases: platform.aliases.slice(),
      romExtensions: platform.romExtensions.slice(),
      defaultCore: platform.defaultCore,
      allowedCores: platform.allowedCores.slice(),
      localDirs: platform.localDirs.slice(),
    };
  }

  function normalizeRef(value) {
    return typeof value === "string" ? value.trim().toLowerCase() : "";
  }

  function fileNameExtension(fileName) {
    const base = fileName.slice(Math.max(fileName.lastIndexOf("/"), fileName.lastIndexOf("\\")) + 1);
    const dot = base.lastIndexOf(".");
    if (dot <= 0) return "";
    return base.slice(dot).toLowerCase();
  }

  function matchRomExtension(fileName, allowedExtensions) {
    if (typeof fileName !== "string" || !Array.isArray(allowedExtensions)) return "";
    const base = fileName
      .slice(Math.max(fileName.lastIndexOf("/"), fileName.lastIndexOf("\\")) + 1)
      .toLowerCase();
    if (!base) return "";

    let best = "";
    for (const rawExtension of allowedExtensions) {
      if (typeof rawExtension !== "string") continue;
      let extension = rawExtension.trim().toLowerCase();
      if (!extension) continue;
      if (!extension.startsWith(".")) extension = `.${extension}`;
      if (extension === ".") continue;
      if (
        extension.length > best.length
        && base.length > extension.length
        && base.endsWith(extension)
      ) {
        best = extension;
      }
    }
    return best;
  }

  function create(rawRegistry) {
    if (!isObject(rawRegistry)) {
      fail("Platform registry must be an object");
    }
    if (rawRegistry.schemaVersion !== SCHEMA_VERSION) {
      fail(`Unsupported platform registry schemaVersion: ${rawRegistry.schemaVersion}; expected ${SCHEMA_VERSION}`);
    }
    if (!Array.isArray(rawRegistry.platforms)) {
      fail("Platform registry platforms must be an array");
    }

    const platforms = [];
    const ids = new Set();
    rawRegistry.platforms.forEach((rawPlatform, index) => {
      const platform = normalizePlatform(rawPlatform, index);
      if (ids.has(platform.id)) {
        fail(`Duplicate platform id "${platform.id}"`);
      }
      ids.add(platform.id);
      platforms.push(platform);
    });

    const names = new Map();
    for (const platform of platforms) names.set(platform.id, platform);
    for (const platform of platforms) {
      for (const alias of platform.aliases) {
        if (ids.has(alias)) {
          fail(`Platform "${platform.id}" alias "${alias}" collides with a platform id`);
        }
        if (names.has(alias)) {
          fail(`Duplicate platform alias "${alias}" on platform "${platform.id}"`);
        }
        names.set(alias, platform);
      }
    }

    for (const platform of platforms) {
      Object.freeze(platform.aliases);
      Object.freeze(platform.romExtensions);
      Object.freeze(platform.allowedCores);
      Object.freeze(platform.localDirs);
      Object.freeze(platform);
    }

    function lookup(ref) {
      return names.get(normalizeRef(ref)) || null;
    }

    function resolveCoreForPlatform(platform, requestedCore) {
      let core;
      if (requestedCore === undefined || requestedCore === null) {
        core = platform.defaultCore;
      } else if (typeof requestedCore !== "string") {
        fail(`Invalid core for platform "${platform.id}": expected a string`);
      } else {
        const normalized = requestedCore.trim().toLowerCase();
        core = normalized === "" ? platform.defaultCore : normalized;
      }
      if (!platform.allowedCores.includes(core)) {
        fail(`Core "${core}" is not allowed for platform "${platform.id}" (allowed: ${platform.allowedCores.join(", ")})`);
      }
      return core;
    }

    function localRomUrlsForPlatform(platform, romFileName) {
      if (typeof romFileName !== "string" || romFileName.trim() === "") {
        fail("romFileName must be a non-empty string");
      }
      if (romFileName === "." || romFileName === "..") {
        fail(`Unsafe romFileName: "${romFileName}"`);
      }
      if (CONTROL_CHAR_PATTERN.test(romFileName)) {
        fail("romFileName must not contain control characters");
      }
      const encodedFile = encodeURIComponent(romFileName);
      return platform.localDirs.map((dir) => {
        const encodedDir = dir
          .split("/")
          .map((segment) => encodeURIComponent(segment))
          .join("/");
        return `./${encodedDir}/${encodedFile}`;
      });
    }

    const registry = {
      list() {
        return platforms
          .slice()
          .sort((a, b) => (a.order - b.order) || a.label.localeCompare(b.label))
          .map(clonePlatform);
      },

      get(idOrAlias) {
        const platform = lookup(idOrAlias);
        return platform ? clonePlatform(platform) : null;
      },

      has(idOrAlias) {
        return lookup(idOrAlias) !== null;
      },

      resolveCore(platformRef, requestedCore) {
        const platform = lookup(platformRef);
        if (!platform) {
          fail(`Unknown platform: "${String(platformRef)}"`);
        }
        return resolveCoreForPlatform(platform, requestedCore);
      },

      localRomUrls(platformRef, romFileName) {
        const platform = lookup(platformRef);
        if (!platform) {
          fail(`Unknown platform: "${String(platformRef)}"`);
        }
        return localRomUrlsForPlatform(platform, romFileName);
      },

      resolveGame(game) {
        if (!isObject(game)) {
          fail("resolveGame(): game must be an object");
        }
        const id = game.id === undefined || game.id === null ? "" : String(game.id).trim();
        if (!id) {
          fail("resolveGame(): game id must be a non-empty string");
        }
        const platformRef = game.platform !== undefined && game.platform !== null
          ? game.platform
          : game.system;
        const platform = lookup(platformRef);
        if (!platform) {
          fail(`Cannot resolve game "${id}": unknown platform "${String(platformRef)}"`);
        }
        const core = resolveCoreForPlatform(platform, game.core);

        const rawRomFileName = game.romFileName;
        let romFileName;
        if (rawRomFileName === undefined || rawRomFileName === null
          || (typeof rawRomFileName === "string" && rawRomFileName.trim() === "")) {
          const preferredExtension = platform.romExtensions.includes(".zip")
            ? ".zip"
            : platform.romExtensions[0];
          if (!preferredExtension) {
            fail(`Cannot infer romFileName for game "${id}": platform "${platform.id}" has no romExtensions`);
          }
          romFileName = `${id}${preferredExtension}`;
        } else if (typeof rawRomFileName !== "string") {
          fail(`Cannot resolve game "${id}": romFileName must be a string`);
        } else {
          romFileName = rawRomFileName.trim();
          const ext = matchRomExtension(romFileName, platform.romExtensions);
          if (!ext) {
            const actualExtension = fileNameExtension(romFileName);
            fail(`Cannot resolve game "${id}": romFileName extension "${actualExtension || "(none)"}" is not allowed for platform "${platform.id}" (allowed: ${platform.romExtensions.join(", ")})`);
          }
        }

        const canonicalKey = `${platform.id}:${id}`;
        const candidateKey = typeof game.gameKey === "string" ? game.gameKey.trim() : "";
        const gameKey = candidateKey === canonicalKey ? candidateKey : canonicalKey;
        return {
          gameKey,
          id,
          platform: clonePlatform(platform),
          core,
          romFileName,
          localUrls: localRomUrlsForPlatform(platform, romFileName),
          accept: platform.romExtensions.join(","),
          remoteUrl: game.romUrl || "",
        };
      },
    };

    return registry;
  }

  async function load(url = "./platforms.json") {
    if (typeof fetch !== "function") {
      fail("PlatformRegistry.load() requires fetch(); use create(data) in Node");
    }
    let response;
    try {
      response = await fetch(url);
    } catch (error) {
      fail(`Failed to fetch platform registry from "${url}": ${error && error.message ? error.message : String(error)}`);
    }
    if (!response || response.ok === false) {
      const status = response
        ? ` (${response.status || "unknown"}${response.statusText ? ` ${response.statusText}` : ""})`
        : "";
      fail(`Failed to load platform registry from "${url}"${status}`);
    }
    let raw;
    try {
      raw = await response.json();
    } catch (error) {
      fail(`Failed to parse platform registry from "${url}": ${error && error.message ? error.message : String(error)}`);
    }
    const registry = create(raw);
    currentRegistry = registry;
    return registry;
  }

  function getCurrent() {
    return currentRegistry;
  }

  function requireCurrent() {
    if (!currentRegistry) {
      fail("No platform registry loaded; call PlatformRegistry.load() first");
    }
    return currentRegistry;
  }

  const api = {
    SCHEMA_VERSION,
    create,
    load,
    getCurrent,
    matchRomExtension,
    list() {
      return requireCurrent().list();
    },
    get(idOrAlias) {
      return requireCurrent().get(idOrAlias);
    },
    has(idOrAlias) {
      return requireCurrent().has(idOrAlias);
    },
    resolveCore(platformRef, requestedCore) {
      return requireCurrent().resolveCore(platformRef, requestedCore);
    },
    localRomUrls(platformRef, romFileName) {
      return requireCurrent().localRomUrls(platformRef, romFileName);
    },
    resolveGame(game) {
      return requireCurrent().resolveGame(game);
    },
  };

  if (typeof window !== "undefined") window.PlatformRegistry = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
