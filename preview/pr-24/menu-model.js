(() => {
  "use strict";

  const MARKS_PATTERN = /\p{M}+/gu;
  const LATIN_FOLD_PATTERN = /[ßæœøłđðþıĸŋħŧ]/g;
  const LATIN_FOLD_MAP = {
    "ß": "ss",
    "æ": "ae",
    "œ": "oe",
    "ø": "o",
    "ł": "l",
    "đ": "d",
    "ð": "d",
    "þ": "th",
    "ı": "i",
    "ĸ": "k",
    "ŋ": "ng",
    "ħ": "h",
    "ŧ": "t",
  };
  const LETTER_BUCKETS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z"];
  const DEFAULT_SEARCH_LIMIT = 250;
  const FAVORITES_PATH = "/favorites";
  const FAVORITES_KEY = "__favorites__";
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

  function foldText(value) {
    if (value === null || value === undefined) return "";
    return String(value)
      .normalize("NFKD")
      .replace(MARKS_PATTERN, "")
      .toLowerCase()
      .replace(LATIN_FOLD_PATTERN, (char) => LATIN_FOLD_MAP[char] || char);
  }

  function foldForSearch(value) {
    return foldText(value).trim().replace(/\s+/g, " ");
  }

  function foldInitial(title) {
    const folded = foldText(title).trim();
    if (!folded) return "#";
    for (const char of folded) {
      const upper = char.toUpperCase();
      return /^[A-Z]$/.test(upper) ? upper : "#";
    }
    return "#";
  }

  function initialFor(title) {
    return foldInitial(title);
  }

  function cleanText(value) {
    if (value === null || value === undefined) return "";
    return String(value).trim();
  }

  function compareStrings(a, b) {
    if (a === b) return 0;
    return a < b ? -1 : 1;
  }

  function compareBuckets(a, b) {
    if (a === b) return 0;
    if (a === "#") return -1;
    if (b === "#") return 1;
    return compareStrings(a, b);
  }

  function countMeta(count) {
    return `${count} ${count === 1 ? "game" : "games"}`;
  }

  function gameMeta(game, platform) {
    const creator = cleanText(game.developer) || cleanText(game.manufacturer);
    const year = cleanText(game.year);
    const parts = [];
    if (creator) parts.push(creator);
    if (year) parts.push(year);
    if (parts.length > 0) return parts.join(" • ");
    return cleanText(platform.shortLabel) || cleanText(platform.label);
  }

  function platformIdPath(platformId) {
    return `/${platformId}`;
  }

  function letterPath(platformId, bucket) {
    return `/${platformId}/${encodeURIComponent(bucket)}`;
  }

  function normalizeCatalogPlatforms(catalogIndex) {
    const counts = new Map();
    let list = null;
    if (Array.isArray(catalogIndex)) {
      list = catalogIndex;
    } else if (catalogIndex && typeof catalogIndex === "object" && Array.isArray(catalogIndex.platforms)) {
      list = catalogIndex.platforms;
    }
    if (!list) return counts;
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const id = typeof item.id === "string" ? item.id.trim() : "";
      if (!id) continue;
      const rawCount = item.count;
      const count = typeof rawCount === "number" && Number.isFinite(rawCount) && rawCount >= 0
        ? Math.floor(rawCount)
        : 0;
      counts.set(id, count);
    }
    return counts;
  }

  function sortTitleFor(entry, title) {
    const raw = typeof entry.sortTitle === "string" && entry.sortTitle.trim() !== ""
      ? entry.sortTitle
      : title;
    return foldForSearch(raw);
  }

  function buildMenu(options) {
    const opts = options && typeof options === "object" ? options : {};
    const entries = opts.entries;
    const registry = opts.registry;
    if (!Array.isArray(entries)) {
      throw new TypeError("buildMenu requires an entries array");
    }
    if (!registry || typeof registry.list !== "function" || typeof registry.get !== "function") {
      throw new TypeError("buildMenu requires a platform registry with list() and get()");
    }

    const manifestPlatforms = normalizeCatalogPlatforms(opts.catalogIndex);
    const platformList = registry.list();
    const groupsByPlatform = new Map();
    const seenGameKeys = new Set();
    const recordsByGameKey = new Map();

    for (const entry of entries) {
      if (!entry || typeof entry !== "object") continue;
      const platformRef = entry.platform !== undefined && entry.platform !== null
        ? entry.platform
        : entry.system;
      const platform = registry.get(platformRef);
      if (!platform) continue;

      const id = cleanText(entry.id);
      const title = cleanText(entry.title);
      if (!title) continue;

      const rawGameKey = typeof entry.gameKey === "string" ? entry.gameKey.trim() : "";
      const gameKey = rawGameKey || (id ? `${platform.id}:${id}` : "");
      if (!gameKey || seenGameKeys.has(gameKey)) continue;
      seenGameKeys.add(gameKey);

      const bucket = foldInitial(title);
      const item = {
        kind: "game",
        key: gameKey,
        label: title,
        meta: gameMeta(entry, platform),
        game: entry,
        gameKey,
        platformId: platform.id,
        platformLabel: platform.label,
        bucket,
      };

      const titleFold = foldForSearch(title);
      const fields = [
        title,
        entry.developer,
        entry.manufacturer,
        entry.id,
        gameKey,
        entry.year,
        platform.id,
        platform.label,
        platform.shortLabel,
      ];
      if (Array.isArray(entry.tags)) {
        for (const tag of entry.tags) fields.push(tag);
      }
      const foldedFields = fields
        .map(foldForSearch)
        .filter((field) => field !== "");

      const record = {
        gameKey,
        title: item.label,
        titleFold,
        titleWords: titleFold.split(/[^\p{L}\p{N}]+/u).filter(Boolean),
        sortKey: sortTitleFor(entry, title),
        haystack: foldedFields.join(" "),
        item,
        platformId: platform.id,
        platformLabel: platform.label,
        bucket,
      };
      recordsByGameKey.set(gameKey, record);

      let group = groupsByPlatform.get(platform.id);
      if (!group) {
        group = { platform, buckets: new Map() };
        groupsByPlatform.set(platform.id, group);
      }
      let bucketGames = group.buckets.get(bucket);
      if (!bucketGames) {
        bucketGames = [];
        group.buckets.set(bucket, bucketGames);
      }
      bucketGames.push(record);
    }

    function compareGames(a, b) {
      return collator.compare(a.sortKey, b.sortKey) || compareStrings(a.gameKey, b.gameKey);
    }

    const wheelMap = new Map();
    const locations = new Map();
    const rootItems = [];
    const rootGames = [];
    const platformWheels = new Map();

    for (const listedPlatform of platformList) {
      const group = groupsByPlatform.get(listedPlatform.id);
      if (!group || group.buckets.size === 0) {
        // No entries loaded yet: fall back to the manifest summary so the
        // platform still appears in the menu while its catalog loads lazily.
        const manifestCount = manifestPlatforms.get(listedPlatform.id);
        if (manifestCount === undefined || manifestCount <= 0) continue;
        const platformId = listedPlatform.id;
        const platformLabel = listedPlatform.label;
        const pPath = platformIdPath(platformId);
        const platformWheel = {
          path: pPath,
          level: "letter",
          eyebrow: platformLabel,
          title: "Choose a letter",
          items: [],
          platformId,
          platformLabel,
          gameCount: manifestCount,
        };
        wheelMap.set(pPath, platformWheel);
        platformWheels.set(platformId, platformWheel);
        rootItems.push({
          kind: "category",
          key: platformId,
          label: platformLabel,
          meta: countMeta(manifestCount),
          gameCount: manifestCount,
          targetPath: pPath,
          platformId,
          platformLabel,
        });
        continue;
      }
      const platform = group.platform;
      const platformId = platform.id;
      const platformLabel = platform.label;
      const pPath = platformIdPath(platformId);
      let platformGameCount = 0;
      const letterItems = [];
      const orderedBuckets = [];
      if (group.buckets.has("#")) orderedBuckets.push("#");
      for (const letter of LETTER_BUCKETS) {
        if (group.buckets.has(letter)) orderedBuckets.push(letter);
      }

      for (const bucket of orderedBuckets) {
        const games = group.buckets.get(bucket).slice().sort(compareGames);
        platformGameCount += games.length;

        const lPath = letterPath(platformId, bucket);
        const gameItems = games.map((record) => record.item);
        const letterWheel = {
          path: lPath,
          level: "game",
          eyebrow: `${platformLabel} · ${bucket}`,
          title: "Choose a game",
          items: gameItems,
          platformId,
          platformLabel,
          bucket,
          gameCount: gameItems.length,
        };
        wheelMap.set(lPath, letterWheel);

        games.forEach((record, index) => {
          locations.set(record.gameKey, {
            wheelPath: lPath,
            index,
            item: record.item,
            platformId,
            platformLabel,
            bucket,
            platformWheelPath: pPath,
            rootSelectedKey: platformId,
          });
        });

        letterItems.push({
          kind: "category",
          key: bucket,
          label: bucket,
          meta: countMeta(gameItems.length),
          gameCount: gameItems.length,
          targetPath: lPath,
          platformId,
          platformLabel,
          bucket,
        });
      }

      const platformWheel = {
        path: pPath,
        level: "letter",
        eyebrow: platformLabel,
        title: "Choose a letter",
        items: letterItems,
        platformId,
        platformLabel,
        gameCount: platformGameCount,
      };
      wheelMap.set(pPath, platformWheel);
      platformWheels.set(platformId, platformWheel);

      rootItems.push({
        kind: "category",
        key: platformId,
        label: platformLabel,
        meta: countMeta(platformGameCount),
        gameCount: platformGameCount,
        targetPath: pPath,
        platformId,
        platformLabel,
      });

      for (const bucket of orderedBuckets) {
        for (const record of group.buckets.get(bucket)) rootGames.push(record);
      }
    }

    // rootWheel.gameCount counts only actual loaded game records (rootGames).
    // Manifest placeholder platforms carry their manifest gameCount on their
    // own root items but are intentionally excluded from rootGames.
    const rootWheel = {
      path: "/",
      level: "platform",
      eyebrow: "Platforms",
      title: "Choose a platform",
      items: rootItems,
      gameCount: rootGames.length,
    };
    wheelMap.set("/", rootWheel);

    const baseRootItems = rootItems.slice();
    let favoriteItems = [];

    function favoriteItemFor(record) {
      return {
        ...record.item,
        bucket: "",
      };
    }

    function getFavoriteKeys() {
      return favoriteItems.map((item) => item.gameKey);
    }

    function isFavorite(gameKey) {
      if (typeof gameKey !== "string") return false;
      return favoriteItems.some((item) => item.gameKey === gameKey);
    }

    function setFavoriteKeys(keys) {
      const next = [];
      const seen = new Set();
      let source = null;
      if (Array.isArray(keys)) source = keys;
      else if (typeof Set !== "undefined" && keys instanceof Set) source = Array.from(keys);
      else if (keys && typeof keys !== "string" && typeof keys[Symbol.iterator] === "function") source = Array.from(keys);
      if (source) {
        for (const rawKey of source) {
          if (typeof rawKey !== "string") continue;
          const gameKey = rawKey.trim();
          if (!gameKey || seen.has(gameKey)) continue;
          const record = recordsByGameKey.get(gameKey);
          if (!record) continue;
          seen.add(gameKey);
          next.push(favoriteItemFor(record));
        }
      }
      next.sort((a, b) => compareGames(recordsByGameKey.get(a.gameKey), recordsByGameKey.get(b.gameKey)));
      favoriteItems = next;

      if (favoriteItems.length > 0) {
        wheelMap.set(FAVORITES_PATH, {
          path: FAVORITES_PATH,
          level: "game",
          eyebrow: "Favorites",
          title: "Choose a favorite",
          items: favoriteItems.slice(),
          platformId: "favorites",
          platformLabel: "Favorites",
          bucket: "",
          gameCount: favoriteItems.length,
          favorites: true,
        });
        const favoriteRoot = {
          kind: "category",
          key: FAVORITES_KEY,
          label: "Favorites",
          meta: `${favoriteItems.length} ${favoriteItems.length === 1 ? "game" : "games"} saved locally`,
          gameCount: favoriteItems.length,
          targetPath: FAVORITES_PATH,
          platformId: "favorites",
          platformLabel: "Favorites",
        };
        rootWheel.items = [favoriteRoot].concat(baseRootItems);
      } else {
        wheelMap.delete(FAVORITES_PATH);
        rootWheel.items = baseRootItems.slice();
      }
      return getFavoriteKeys();
    }

    setFavoriteKeys(opts.favorites);

    function getRoot() {
      return rootWheel;
    }

    function getWheel(path) {
      if (typeof path !== "string") return null;
      return wheelMap.get(path) || null;
    }

    function searchWithTotal(query, options) {
      const searchOpts = options && typeof options === "object" ? options : {};
      const rawLimit = searchOpts.limit === undefined ? DEFAULT_SEARCH_LIMIT : searchOpts.limit;
      const limit = typeof rawLimit === "number" && Number.isFinite(rawLimit)
        ? Math.max(0, Math.floor(rawLimit))
        : DEFAULT_SEARCH_LIMIT;

      const queryFold = foldForSearch(query);
      if (!queryFold) return { items: [], total: 0, limit, truncated: false };
      const tokens = queryFold.split(" ").filter(Boolean);
      if (tokens.length === 0) return { items: [], total: 0, limit, truncated: false };

      const matches = [];
      for (const record of recordsByGameKey.values()) {
        if (!tokens.every((token) => record.haystack.includes(token))) continue;

        let rank = 3;
        if (record.titleFold.startsWith(queryFold)) {
          rank = 0;
        } else if (tokens.every((token) => record.titleWords.some((word) => word.startsWith(token)))) {
          rank = 1;
        } else if (tokens.every((token) => record.titleFold.includes(token))) {
          rank = 2;
        }
        matches.push({ record, rank });
      }

      matches.sort((a, b) => {
        return (a.rank - b.rank)
          || collator.compare(a.record.titleFold, b.record.titleFold)
          || compareStrings(a.record.gameKey, b.record.gameKey);
      });

      const results = [];
      const seen = new Set();
      let total = 0;
      for (const match of matches) {
        const key = match.record.gameKey;
        if (seen.has(key)) continue;
        seen.add(key);
        total += 1;
        if (results.length < limit) results.push(match.record.item);
      }
      return {
        items: results,
        total,
        limit,
        truncated: total > results.length,
      };
    }

    function search(query, options) {
      return searchWithTotal(query, options).items;
    }

    function getGameLocation(gameKey) {
      if (typeof gameKey !== "string") return null;
      return locations.get(gameKey) || null;
    }

    return {
      getRoot,
      getWheel,
      search,
      searchWithTotal,
      getGameLocation,
      setFavoriteKeys,
      getFavoriteKeys,
      isFavorite,
    };
  }

  const MenuModel = {
    buildMenu,
    foldInitial,
    initialFor,
    FAVORITES_PATH,
    FAVORITES_KEY,
  };

  if (typeof window !== "undefined") window.MenuModel = MenuModel;
  if (typeof module !== "undefined" && module.exports) module.exports = MenuModel;
})();
