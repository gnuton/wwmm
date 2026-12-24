(() => {
  "use strict";

  // Platform side-art registry and responsive resolver for wwwmame.
  // Pure logic only: works in Node (module.exports) and as window.PlayerArtCore.

  const VARIANTS = Object.freeze(["desktop", "landscape", "portrait"]);
  const MEDIA = Object.freeze({
    portrait: "(max-aspect-ratio: 5/4)",
    landscape: "(min-aspect-ratio: 5/4) and (max-height: 640px), (min-aspect-ratio: 5/4) and (max-width: 899px)",
  });

  // Canonical platforms mirror platforms.json order/label/shortLabel plus the
  // side-art palette, motif, local logo filename and known aliases.
  const PLATFORM_DATA = [
    {
      id: "mame",
      name: "Arcade / MAME",
      shortLabel: "Arcade",
      logo: "mame.svg",
      hue: 38,
      hue2: 188,
      motif: "arcade-cabinet",
      aliases: [
        "arcade", "fbneo", "fba", "finalburn-neo", "final-burn-neo", "finalburn",
        "mame2003", "mame2010", "arcade-mame",
      ],
    },
    {
      id: "nes",
      name: "Nintendo Entertainment System",
      shortLabel: "NES",
      logo: "nes.svg",
      hue: 8,
      hue2: 45,
      motif: "pixel-controller",
      aliases: [
        "famicom", "nintendo-entertainment-system", "nintendo-nes", "fc",
        "nintendo entertainment system",
      ],
    },
    {
      id: "snes",
      name: "Super Nintendo Entertainment System",
      shortLabel: "SNES",
      logo: "snes.svg",
      hue: 275,
      hue2: 350,
      motif: "face-button-pad",
      aliases: [
        "super-nintendo", "sfc", "super-famicom", "super-nintendo-entertainment-system",
        "super-nes", "nintendo-snes", "super nintendo", "super famicom",
      ],
    },
    {
      id: "sega-md",
      name: "Sega Mega Drive / Genesis",
      shortLabel: "Mega Drive",
      logo: "sega-md.svg",
      hue: 215,
      hue2: 350,
      motif: "blast-six-button",
      aliases: [
        "megadrive", "genesis", "sega-genesis", "sega-mega-drive", "mega-drive",
        "sega-mega-drive-genesis", "sega-megadrive", "md", "mega drive", "sega mega drive",
      ],
    },
    {
      id: "c64",
      name: "Commodore 64",
      shortLabel: "C64",
      logo: "c64.svg",
      hue: 30,
      hue2: 195,
      motif: "breadbin-keyboard",
      aliases: [
        "commodore-64", "commodore64", "commodore-c64", "cbm64", "c-64",
        "commodore-64-logo", "commodore 64",
      ],
    },
    {
      id: "dos",
      name: "DOS",
      shortLabel: "DOS",
      logo: "dos.svg",
      hue: 230,
      hue2: 185,
      motif: "crt-prompt",
      aliases: [
        "ms-dos", "msdos", "dosbox", "dos-box", "ibm-dos", "pc-dos", "pcdos", "ms dos",
      ],
    },
    {
      id: "gb",
      name: "Game Boy",
      shortLabel: "Game Boy",
      logo: "gb.svg",
      hue: 95,
      hue2: 82,
      motif: "handheld-classic",
      aliases: [
        "gameboy", "game-boy", "dmg", "nintendo-game-boy", "nintendo-gameboy", "game boy",
      ],
    },
    {
      id: "gbc",
      name: "Game Boy Color",
      shortLabel: "GBC",
      logo: "gbc.svg",
      hue: 95,
      hue2: 285,
      motif: "handheld-color",
      aliases: [
        "gameboy-color", "game-boy-color", "cgb", "gbc-color", "gameboy-colour",
        "game-boy-colour", "game boy color",
      ],
    },
    {
      id: "gba",
      name: "Game Boy Advance",
      shortLabel: "GBA",
      logo: "gba.svg",
      hue: 95,
      hue2: 250,
      motif: "handheld-wide",
      aliases: [
        "gameboy-advance", "game-boy-advance", "gba-advance", "nintendo-gba",
        "game boy advance",
      ],
    },
    {
      id: "sms",
      name: "Sega Master System",
      shortLabel: "Master System",
      logo: "sms.svg",
      hue: 205,
      hue2: 45,
      motif: "rainbow-console",
      aliases: [
        "mastersystem", "sega-master-system", "mark-iii", "master-system", "sega-sms",
        "sms-plus", "master system",
      ],
    },
    {
      id: "gg",
      name: "Sega Game Gear",
      shortLabel: "Game Gear",
      logo: "gg.svg",
      hue: 210,
      hue2: 350,
      motif: "handheld-brick",
      aliases: [
        "gamegear", "game-gear", "sega-game-gear", "sega-gg", "game gear",
      ],
    },
    {
      id: "pce",
      name: "PC Engine / TurboGrafx-16",
      shortLabel: "PC Engine",
      logo: "pce.svg",
      hue: 280,
      hue2: 355,
      motif: "hucard-console",
      aliases: [
        "pc-engine", "turbografx", "turbografx-16", "tg16", "turbo-grafx",
        "turbo-grafx-16", "tg-16", "pce-cd", "pc engine", "turbografx 16",
      ],
    },
    {
      id: "ngp",
      name: "Neo Geo Pocket",
      shortLabel: "Neo Geo Pocket",
      logo: "ngp.svg",
      hue: 190,
      hue2: 350,
      motif: "handheld-stick",
      aliases: [
        "neo-geo-pocket", "neogeo-pocket", "ngpc", "neo-geo-pocket-color",
        "neogeo-pocket-color", "ngp-color", "neo-geo-pocket-colour", "neo geo pocket",
      ],
    },
    {
      id: "ws",
      name: "WonderSwan",
      shortLabel: "WonderSwan",
      logo: "ws.svg",
      hue: 145,
      hue2: 355,
      motif: "handheld-vertical",
      aliases: [
        "wonderswan", "wonderswan-color", "wsc", "bandai-wonderswan", "wonder-swan",
        "wonderswan-crystal", "wonder swan",
      ],
    },
    {
      id: "atari-2600",
      name: "Atari 2600",
      shortLabel: "Atari 2600",
      logo: "atari-2600.svg",
      hue: 55,
      hue2: 18,
      motif: "woodgrain-joystick",
      aliases: ["atari2600", "2600", "vcs", "atari-vcs", "atari 2600"],
    },
    {
      id: "atari-5200",
      name: "Atari 5200",
      shortLabel: "Atari 5200",
      logo: "atari-5200.svg",
      hue: 55,
      hue2: 215,
      motif: "trakball-keypad",
      aliases: ["atari5200", "5200", "atari-5200-supersystem", "atari 5200"],
    },
    {
      id: "atari-7800",
      name: "Atari 7800",
      shortLabel: "Atari 7800",
      logo: "atari-7800.svg",
      hue: 55,
      hue2: 10,
      motif: "prosystem-rainbow",
      aliases: ["atari7800", "7800", "atari 7800"],
    },
    {
      id: "atari-lynx",
      name: "Atari Lynx",
      shortLabel: "Atari Lynx",
      logo: "atari-lynx.svg",
      hue: 55,
      hue2: 350,
      motif: "handheld-widescreen",
      aliases: [
        "atarilynx", "lynx", "atari-lynx-i", "atari-lynx-ii", "lynx-i", "lynx-ii",
        "atari lynx",
      ],
    },
    {
      id: "virtual-boy",
      name: "Virtual Boy",
      shortLabel: "Virtual Boy",
      logo: "virtual-boy.svg",
      hue: 350,
      hue2: 12,
      motif: "red-visor",
      aliases: ["virtualboy", "vb", "vboy", "virtual boy"],
    },
    {
      id: "coleco",
      name: "ColecoVision",
      shortLabel: "ColecoVision",
      logo: "coleco.svg",
      hue: 320,
      hue2: 195,
      motif: "keypad-console",
      aliases: [
        "colecovision", "coleco-vision", "coleco-vision-adam", "coleco vision",
      ],
    },
    {
      id: "scummvm",
      name: "ScummVM",
      shortLabel: "ScummVM",
      logo: "scummvm.svg",
      hue: 20,
      hue2: 165,
      motif: "pointer-adventure",
      aliases: ["scumm", "scumm-vm", "scummvm"],
    },
  ];

  const PLATFORMS = Object.freeze(PLATFORM_DATA.map((entry) => Object.freeze({
    id: entry.id,
    name: entry.name,
    shortLabel: entry.shortLabel,
    logo: entry.logo,
    hue: entry.hue,
    hue2: entry.hue2,
    motif: entry.motif,
    aliases: Object.freeze(entry.aliases.slice()),
  })));

  const PLATFORM_BY_ID = new Map();
  const PLATFORM_BY_NAME = new Map();
  for (const platform of PLATFORMS) {
    if (PLATFORM_BY_ID.has(platform.id)) {
      throw new Error(`duplicate platform id: ${platform.id}`);
    }
    PLATFORM_BY_ID.set(platform.id, platform);
    PLATFORM_BY_NAME.set(platform.id, platform.id);
  }
  for (const platform of PLATFORMS) {
    for (const alias of platform.aliases) {
      const key = alias.trim().toLowerCase();
      const existing = PLATFORM_BY_NAME.get(key);
      if (existing && existing !== platform.id) {
        throw new Error(`platform alias "${key}" collides between ${existing} and ${platform.id}`);
      }
      PLATFORM_BY_NAME.set(key, platform.id);
    }
  }

  function normalizeId(value) {
    if (typeof value !== "string") return "";
    const key = value.trim().toLowerCase();
    if (!key) return "";
    return PLATFORM_BY_NAME.get(key) || "";
  }

  function entryFor(input) {
    if (typeof input === "string") {
      const id = normalizeId(input);
      return id ? PLATFORM_BY_ID.get(id) : null;
    }
    if (!input || typeof input !== "object") return null;
    const fields = [input.platform, input.system, input.platformId];
    for (const field of fields) {
      if (typeof field === "string") {
        const id = normalizeId(field);
        if (id) return PLATFORM_BY_ID.get(id);
      } else if (field && typeof field === "object") {
        for (const nested of [field.id, field.platformId, field.key, field.name]) {
          const id = normalizeId(nested);
          if (id) return PLATFORM_BY_ID.get(id);
        }
      }
    }
    return null;
  }

  function assetPath(id, variant) {
    const canonical = normalizeId(id);
    if (!canonical) return null;
    if (!VARIANTS.includes(variant)) return null;
    return `assets/player-art/${canonical}/${variant}.svg`;
  }

  function artFromEntry(entry) {
    if (!entry) return null;
    const assets = {
      desktop: assetPath(entry.id, "desktop"),
      landscape: assetPath(entry.id, "landscape"),
      portrait: assetPath(entry.id, "portrait"),
    };
    return {
      id: entry.id,
      name: entry.name,
      shortLabel: entry.shortLabel,
      logo: entry.logo,
      hue: entry.hue,
      hue2: entry.hue2,
      motif: entry.motif,
      assets,
      sources: [
        { media: MEDIA.portrait, src: assets.portrait },
        { media: MEDIA.landscape, src: assets.landscape },
        { src: assets.desktop },
      ],
    };
  }

  function getArt(input) {
    const entry = entryFor(input);
    if (!entry) return null;
    return artFromEntry(entry);
  }

  function sourcesFor(id) {
    const art = getArt(id);
    return art ? art.sources : null;
  }

  function variantForViewport(viewport) {
    const v = viewport && typeof viewport === "object" ? viewport : {};
    const width = Number(v.width);
    const height = Number(v.height);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      return "desktop";
    }
    // CSS aspect ratios compare width/height against 5/4.
    if (width * 4 <= height * 5) return "portrait";
    if (height <= 640 || width <= 899) return "landscape";
    return "desktop";
  }

  function platformIds() {
    return PLATFORMS.map((platform) => platform.id);
  }

  const api = {
    VARIANTS,
    MEDIA,
    PLATFORMS,
    normalizeId,
    getArt,
    assetPath,
    sourcesFor,
    variantForViewport,
    platformIds,
  };

  if (typeof window !== "undefined") window.PlayerArtCore = api;
  if (typeof globalThis !== "undefined") globalThis.PlayerArtCore = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
