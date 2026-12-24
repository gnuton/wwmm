#!/usr/bin/env node
/**
 * Deterministically build the self-contained platform side-art SVGs under
 * assets/player-art/<platform-id>/{desktop,landscape,portrait}.svg.
 *
 * Each SVG embeds its platform logo as a base64 SVG data URI so the artwork
 * works when loaded through <img>/<picture> without fetching external files.
 * No external dependencies and no network access.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const core = require("../player-art-core.cjs");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LOGO_DIR = path.join(ROOT, "assets", "logos");
const OUT_DIR = path.join(ROOT, "assets", "player-art");

const XML_ENTITIES = Object.freeze({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
});

function esc(value) {
  return String(value).replace(/[&<>"']/g, (ch) => XML_ENTITIES[ch]);
}

function num(value) {
  const rounded = Math.round(Number(value) * 100) / 100;
  return Object.is(rounded, -0) ? "0" : String(rounded);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function wrapHue(value) {
  return ((Number(value) % 360) + 360) % 360;
}

function hsl(hue, sat, light) {
  return `hsl(${num(wrapHue(hue))}, ${num(clamp(sat, 0, 100))}%, ${num(clamp(light, 0, 100))}%)`;
}

// Light logo plates are used for dark/brand-colored marks; dark plates keep
// light wordmarks readable against the dark side-art background.
const LIGHT_PLATES = new Set(["mame", "snes", "c64", "gba", "pce", "virtual-boy", "coleco", "scummvm"]);

const PATTERN_TYPES = Object.freeze({
  mame: "diamonds",
  nes: "pixels",
  snes: "plus",
  "sega-md": "slashes",
  c64: "keys",
  dos: "scan",
  gb: "dots",
  gbc: "rings",
  gba: "chevrons",
  sms: "stripes",
  gg: "grid",
  pce: "rings",
  ngp: "dots",
  ws: "chevrons",
  "atari-2600": "wood",
  "atari-5200": "grid",
  "atari-7800": "stripes",
  "atari-lynx": "slashes",
  "virtual-boy": "cross",
  coleco: "keys",
  scummvm: "scan",
});

const LAYOUTS = Object.freeze({
  desktop: {
    w: 200,
    h: 1080,
    plate: { x: 36, y: 170, w: 128, h: 112, rx: 16 },
    logo: { x: 46, y: 184, w: 108, h: 84 },
    label: { cx: 100, cy: 322, maxWidth: 126, base: 16 },
    underline: { cx: 100, y: 341, w: 64, sideY: 343, sideX1: 40, sideX2: 66, sideX3: 134, sideX4: 160 },
    emblem: { cx: 100, cy: 548, size: 132, ring: 88, tick: 7 },
    strip: { x: 34, y: 748, w: 132, h: 10 },
    barcode: { x: 40, y: 856, w: 120, h: 30 },
    top: { cx: 100, cy: 148, span: 62 },
    bottomSpark: { x: 100, y: 918, r: 6 },
    plateStroke: 2,
    frame: { x: 10, y: 12, w: 180, h: 1056, rx: 22 },
    edge: { line: 4, glow: 22 },
    corner: { inset: 20, arm: 16 },
    patternTile: 30,
    glow: { r1x: 150, r1y: 280, topCy: 140, r2x: 120, r2y: 150 },
  },
  landscape: {
    w: 150,
    h: 480,
    plate: { x: 39, y: 58, w: 72, h: 68, rx: 11 },
    logo: { x: 46, y: 66, w: 58, h: 52 },
    label: { cx: 75, cy: 150, maxWidth: 72, base: 10 },
    underline: { cx: 75, y: 161, w: 34, sideY: 162, sideX1: 42, sideX2: 62, sideX3: 88, sideX4: 108 },
    emblem: { cx: 75, cy: 258, size: 72, ring: 48, tick: 5 },
    strip: { x: 39, y: 346, w: 72, h: 8 },
    barcode: { x: 45, y: 394, w: 60, h: 18 },
    top: { cx: 75, cy: 31, span: 28 },
    bottomSpark: { x: 75, y: 446, r: 4 },
    plateStroke: 1.6,
    frame: { x: 5, y: 6, w: 140, h: 468, rx: 18 },
    edge: { line: 3, glow: 16 },
    corner: { inset: 15, arm: 11 },
    patternTile: 22,
    glow: { r1x: 100, r1y: 160, topCy: 40, r2x: 85, r2y: 80 },
  },
  portrait: {
    w: 44,
    h: 844,
    plate: { x: 11, y: 170, w: 22, h: 190, rx: 10 },
    portraitLogo: { cx: 22, cy: 265, boxW: 176, boxH: 18 },
    label: { cx: 22, cy: 424, maxLen: 118, base: 9 },
    emblem: { cx: 22, cy: 552, size: 22, ring: 12, tick: 0 },
    strip: { x: 12, y: 626, w: 20, h: 8 },
    barcode: { x: 13, y: 688, w: 18, h: 20 },
    top: { cx: 22, cy: 106, span: 10 },
    bottomSpark: { x: 22, y: 742, r: 3 },
    plateStroke: 1.2,
    frame: { x: 3, y: 5, w: 38, h: 834, rx: 12 },
    edge: { line: 2, glow: 10 },
    corner: { inset: 9, arm: 6 },
    patternTile: 12,
    glow: { r1x: 30, r1y: 180, topCy: 150, r2x: 24, r2y: 160 },
  },
});

// ---------------------------------------------------------------------------
// Platform logo embedding
// ---------------------------------------------------------------------------

function attrValue(openTag, name) {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i");
  const match = openTag.match(re);
  if (!match) return "";
  return match[1] !== undefined ? match[1] : match[2];
}

function parseLength(value) {
  const match = String(value || "").match(/-?\d+(?:\.\d+)?/);
  return match ? Number.parseFloat(match[0]) : 0;
}

function rewriteRootTag(openTag, viewBox) {
  const kept = [];
  const allowed = new Set(["id", "version", "fill", "xml:space", "fill-rule", "clip-rule"]);
  const re = /\s+([A-Za-z_:][A-Za-z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match;
  while ((match = re.exec(openTag))) {
    const name = match[1];
    const lowerName = name.toLowerCase();
    // Keep namespace declarations: several source logos still carry
    // inkscape:/sodipodi: attributes that would be invalid XML without them.
    if (!allowed.has(lowerName) && !lowerName.startsWith("xmlns:")) continue;
    const value = match[2] !== undefined ? match[2] : match[3];
    kept.push(`${name}="${esc(value)}"`);
  }
  const rest = kept.length ? ` ${kept.join(" ")}` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${esc(viewBox)}" preserveAspectRatio="xMidYMid meet"${rest}>`;
}

function prepareLogo(platform) {
  const logoFile = platform.logo.includes("/")
    ? path.join(ROOT, platform.logo)
    : path.join(LOGO_DIR, platform.logo);
  const raw = fs.readFileSync(logoFile, "utf8");
  let svg = raw.replace(/^\uFEFF/, "");
  svg = svg.replace(/<\?xml[\s\S]*?\?>/gi, "");
  svg = svg.replace(/<!DOCTYPE[^>]*(?:\[[\s\S]*?\]\s*)?>/gi, "");
  svg = svg.replace(/<!--[\s\S]*?-->/g, "");
  svg = svg.replace(/<metadata\b[\s\S]*?<\/metadata>/gi, "");
  svg = svg.replace(/<sodipodi:namedview\b[\s\S]*?<\/sodipodi:namedview>/gi, "");
  svg = svg.replace(/<sodipodi:namedview\b[^>]*\/>/gi, "");

  const openMatch = svg.match(/<svg\b[^>]*>/i);
  if (!openMatch) throw new Error(`logo is not SVG: ${logoFile}`);
  const openTag = openMatch[0];

  let viewBox = attrValue(openTag, "viewBox").trim();
  if (platform.id === "snes") {
    // The source logo declares a 0 0 1 1 viewBox but its paths live in a
    // ~3.9 x 1.0 coordinate space; use the real bounds so the wordmark renders.
    viewBox = "-1.549 0 4 1.015";
  } else if (!viewBox) {
    const width = parseLength(attrValue(openTag, "width"));
    const height = parseLength(attrValue(openTag, "height"));
    if (!(width > 0 && height > 0)) throw new Error(`logo has no usable size: ${logoFile}`);
    viewBox = `0 0 ${num(width)} ${num(height)}`;
  }
  const parts = viewBox.split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || parts.some((value) => !Number.isFinite(value)) || !(parts[2] > 0) || !(parts[3] > 0)) {
    throw new Error(`logo has invalid viewBox "${viewBox}": ${logoFile}`);
  }

  const nextOpen = rewriteRootTag(openTag, viewBox);
  svg = (svg.slice(0, openMatch.index) + nextOpen + svg.slice(openMatch.index + openTag.length))
    .replace(/>\s+</g, "><")
    .trim();
  if (!svg.includes("<svg") || !svg.includes("</svg>")) {
    throw new Error(`logo sanitize failed: ${logoFile}`);
  }

  return {
    dataUri: `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`,
    aspect: parts[2] / parts[3],
  };
}

// ---------------------------------------------------------------------------
// Shared decorative layers
// ---------------------------------------------------------------------------

function buildPattern(art, variant, a, b) {
  const type = PATTERN_TYPES[art.id] || "dots";
  const tile = LAYOUTS[variant].patternTile;
  const scale = tile / 40;
  const light = "#f4efe3";
  let glyphs = "";

  switch (type) {
    case "diamonds":
      glyphs = `<path d="M20 4 L36 20 L20 36 L4 20 Z" fill="none" stroke="${a}" stroke-width="1.6" opacity=".55"/><circle cx="20" cy="20" r="2.2" fill="${b}" opacity=".65"/>`;
      break;
    case "pixels":
      glyphs = `<rect x="3" y="3" width="9" height="9" fill="${a}" opacity=".5"/><rect x="22" y="13" width="7" height="7" fill="${light}" opacity=".35"/><rect x="10" y="27" width="8" height="8" fill="${b}" opacity=".45"/><rect x="28" y="29" width="5" height="5" fill="${a}" opacity=".55"/>`;
      break;
    case "plus":
      glyphs = `<path d="M17 5h6v12h12v6H23v12h-6V23H5v-6h12z" fill="${a}" opacity=".34"/>`;
      break;
    case "slashes":
      glyphs = `<path d="M-4 44 L44 -4 M6 44 L44 6" stroke="${a}" stroke-width="2" opacity=".38"/><path d="M-4 24 L24 -4" stroke="${b}" stroke-width="2" opacity=".28"/>`;
      break;
    case "keys":
      glyphs = `<rect x="3" y="3" width="14" height="12" rx="2" fill="none" stroke="${a}" stroke-width="1.6" opacity=".55"/><rect x="21" y="3" width="14" height="12" rx="2" fill="${a}" opacity=".25"/><rect x="3" y="21" width="14" height="12" rx="2" fill="${b}" opacity=".24"/><rect x="21" y="21" width="14" height="12" rx="2" fill="none" stroke="${light}" stroke-width="1.6" opacity=".28"/>`;
      break;
    case "scan":
      glyphs = `<path d="M0 8 H40 M0 20 H40 M0 32 H40" stroke="${a}" stroke-width="1.5" opacity=".38"/>`;
      break;
    case "dots":
      glyphs = `<circle cx="10" cy="10" r="2.2" fill="${a}" opacity=".6"/><circle cx="30" cy="30" r="2.2" fill="${b}" opacity=".55"/><circle cx="30" cy="10" r="1.5" fill="${light}" opacity=".32"/>`;
      break;
    case "rings":
      glyphs = `<circle cx="20" cy="20" r="12" fill="none" stroke="${a}" stroke-width="2" opacity=".4"/><circle cx="20" cy="20" r="4" fill="${b}" opacity=".36"/>`;
      break;
    case "chevrons":
      glyphs = `<path d="M4 25 L20 9 L36 25 M4 38 L20 22 L36 38" fill="none" stroke="${a}" stroke-width="2.2" opacity=".4"/>`;
      break;
    case "stripes":
      glyphs = `<path d="M-6 34 L34 -6 M6 46 L46 6" stroke="${a}" stroke-width="5" opacity=".22"/><path d="M-6 18 L18 -6" stroke="${b}" stroke-width="3" opacity=".25"/>`;
      break;
    case "grid":
      glyphs = `<path d="M0 20 H40 M20 0 V40" stroke="${a}" stroke-width="1.5" opacity=".36"/><circle cx="20" cy="20" r="2.2" fill="${b}" opacity=".52"/>`;
      break;
    case "wood":
      glyphs = `<path d="M0 10 Q10 3 20 10 T40 10 M0 24 Q12 17 22 24 T40 24 M0 36 Q10 30 20 36 T40 36" fill="none" stroke="${hsl(28, 55, 52)}" stroke-width="2.2" opacity=".45"/>`;
      break;
    case "cross":
      glyphs = `<path d="M0 20 H40 M20 0 V40" stroke="${a}" stroke-width="1.5" opacity=".36"/><circle cx="20" cy="20" r="6" fill="none" stroke="${b}" stroke-width="1.6" opacity=".46"/>`;
      break;
    default:
      glyphs = `<circle cx="20" cy="20" r="2" fill="${a}" opacity=".5"/>`;
  }

  return `<pattern id="pat" width="${tile}" height="${tile}" patternUnits="userSpaceOnUse"><g transform="scale(${num(scale)})">${glyphs}</g></pattern>`;
}

function buildDefs(art, variant, a, b) {
  const lightPlate = LIGHT_PLATES.has(art.id);
  const plateStops = lightPlate
    ? [`<stop offset="0" stop-color="#faf5e9"/><stop offset="1" stop-color="#e2d6be"/>`]
    : [`<stop offset="0" stop-color="${hsl(art.hue, 30, 18)}"/><stop offset="1" stop-color="${hsl(art.hue2, 28, 8)}"/>`];

  return `<defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${hsl(art.hue, 42, 16)}"/>
      <stop offset="0.35" stop-color="${hsl(art.hue, 34, 10)}"/>
      <stop offset="0.72" stop-color="${hsl(art.hue2, 30, 7)}"/>
      <stop offset="1" stop-color="${hsl(art.hue2, 28, 4)}"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="${a}" stop-opacity="0.44"/>
      <stop offset="0.55" stop-color="${b}" stop-opacity="0.14"/>
      <stop offset="1" stop-color="${b}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${a}"/>
      <stop offset="1" stop-color="${b}"/>
    </linearGradient>
    <linearGradient id="plate" x1="0" y1="0" x2="0.35" y2="1">
      ${plateStops.join("")}
    </linearGradient>
    <linearGradient id="edge" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${a}" stop-opacity="0.15"/>
      <stop offset="0.22" stop-color="${a}" stop-opacity="0.9"/>
      <stop offset="0.5" stop-color="${b}" stop-opacity="0.35"/>
      <stop offset="0.78" stop-color="${a}" stop-opacity="0.9"/>
      <stop offset="1" stop-color="${b}" stop-opacity="0.15"/>
    </linearGradient>
    <linearGradient id="edgeGlow" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${a}" stop-opacity="0"/>
      <stop offset="1" stop-color="${a}" stop-opacity="0.34"/>
    </linearGradient>
    ${buildPattern(art, variant, a, b)}
  </defs>`;
}

function buildBackground(art, layout, variant, a) {
  const { w, h } = layout;
  const g = layout.glow;
  const cy = layout.emblem.cy;
  return `<g>
    <rect width="${w}" height="${h}" fill="url(#bg)"/>
    <ellipse cx="${layout.emblem.cx}" cy="${cy}" rx="${g.r1x}" ry="${g.r1y}" fill="url(#glow)"/>
    <ellipse cx="${layout.emblem.cx}" cy="${g.topCy}" rx="${g.r2x}" ry="${g.r2y}" fill="url(#glow)" opacity="0.5"/>
    <path d="M${w} 0 L${num(w * 0.58)} 0 L${num(w * 0.28)} ${h} L${w} ${h} Z" fill="url(#accent)" opacity="0.045"/>
    <path d="M0 ${num(h * 0.26)} L${w} ${num(h * 0.18)} L${w} ${num(h * 0.25)} L0 ${num(h * 0.33)} Z" fill="url(#accent)" opacity="0.055"/>
    <rect width="${w}" height="${h}" fill="url(#pat)" opacity="0.88"/>
    <line x1="0" y1="${num(h * 0.31)}" x2="${w}" y2="${num(h * 0.27)}" stroke="${a}" stroke-width="1" opacity="0.18"/>
  </g>`;
}

function buildFrame(art, layout, variant, a, b) {
  const { w, h } = layout;
  const f = layout.frame;
  const corner = layout.corner;
  const { inset, arm } = corner;
  const topLeft = `M${inset} ${inset + arm} V${inset} H${inset + arm}`;
  const bottomLeft = `M${inset} ${h - inset - arm} V${h - inset} H${inset + arm}`;
  return `<g>
    <rect x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" rx="${f.rx}" fill="none" stroke="${a}" stroke-opacity="0.18" stroke-width="1.5"/>
    <rect x="${num(w - layout.edge.glow)}" y="0" width="${layout.edge.glow}" height="${h}" fill="url(#edgeGlow)"/>
    <rect x="${num(w - layout.edge.line)}" y="0" width="${layout.edge.line}" height="${h}" fill="url(#edge)"/>
    <line x1="1.5" y1="16" x2="1.5" y2="${h - 16}" stroke="${b}" stroke-opacity="0.22" stroke-width="1.5"/>
    <path d="${topLeft}" fill="none" stroke="${b}" stroke-opacity="0.55" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${bottomLeft}" fill="none" stroke="${b}" stroke-opacity="0.55" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  </g>`;
}

function buildTopOrnament(art, layout, variant, a, b) {
  const { cx, cy, span } = layout.top;
  if (variant === "portrait") {
    return `<g>
      <rect x="${cx - 3}" y="${cy - 3}" width="6" height="6" rx="1" transform="rotate(45 ${cx} ${cy})" fill="url(#accent)"/>
      <line x1="${cx}" y1="${cy - 26}" x2="${cx}" y2="${cy - 12}" stroke="${a}" stroke-width="1.5" stroke-linecap="round" opacity="0.5"/>
      <line x1="${cx}" y1="${cy + 12}" x2="${cx}" y2="${cy + 30}" stroke="${a}" stroke-width="1.5" stroke-linecap="round" opacity="0.5"/>
      <circle cx="${cx}" cy="${cy - 34}" r="1.6" fill="${b}" opacity="0.75"/>
    </g>`;
  }
  const dotL = cx - span - 6;
  const dotR = cx + span + 6;
  return `<g opacity="0.92">
    <line x1="${cx - span}" y1="${cy}" x2="${cx - 16}" y2="${cy}" stroke="${a}" stroke-width="1.5" stroke-linecap="round" opacity="0.55"/>
    <line x1="${cx + 16}" y1="${cy}" x2="${cx + span}" y2="${cy}" stroke="${a}" stroke-width="1.5" stroke-linecap="round" opacity="0.55"/>
    <rect x="${cx - 6}" y="${cy - 6}" width="12" height="12" rx="2" transform="rotate(45 ${cx} ${cy})" fill="url(#accent)"/>
    <circle cx="${dotL}" cy="${cy}" r="2" fill="${b}" opacity="0.75"/>
    <circle cx="${dotR}" cy="${cy}" r="2" fill="${b}" opacity="0.75"/>
  </g>`;
}

function buildPlate(art, layout, variant, logo, a) {
  const p = layout.plate;
  const lightPlate = LIGHT_PLATES.has(art.id);
  const strokeColor = lightPlate ? hsl(art.hue, 55, 38) : a;
  const barW = variant === "portrait" ? 14 : 32;
  let out = `<g>
    <rect x="${p.x - 3}" y="${p.y - 3}" width="${p.w + 6}" height="${p.h + 6}" rx="${p.rx + 3}" fill="${a}" opacity="0.08"/>
    <rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="${p.rx}" fill="url(#plate)" stroke="${strokeColor}" stroke-opacity="${lightPlate ? "0.44" : "0.58"}" stroke-width="${layout.plateStroke}"/>
    <rect x="${num(p.x + 1.5)}" y="${num(p.y + 1.5)}" width="${num(p.w - 3)}" height="${num(p.h - 3)}" rx="${num(p.rx - 1.5)}" fill="none" stroke="#fff" stroke-opacity="${lightPlate ? "0.5" : "0.16"}" stroke-width="1"/>
    <rect x="${num(p.x + p.w / 2 - barW / 2)}" y="${p.y - 2}" width="${barW}" height="3" rx="1.5" fill="url(#accent)"/>
  `;

  if (variant === "portrait") {
    const pl = layout.portraitLogo;
    out += `<g transform="translate(${pl.cx} ${pl.cy}) rotate(-90)">
      <image href="${logo.dataUri}" x="${num(-pl.boxW / 2)}" y="${num(-pl.boxH / 2)}" width="${pl.boxW}" height="${pl.boxH}" preserveAspectRatio="xMidYMid meet"/>
    </g>`;
  } else {
    const g = layout.logo;
    out += `<image href="${logo.dataUri}" x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" preserveAspectRatio="xMidYMid meet"/>`;
  }
  out += "</g>";
  return out;
}

function buildLabel(art, layout, variant) {
  const label = art.shortLabel.toUpperCase();
  if (variant === "portrait") {
    const cfg = layout.label;
    const fontSize = Math.min(cfg.base, cfg.maxLen / Math.max(1, label.length * 0.78));
    const letterSpacing = fontSize * 0.12;
    const baseline = fontSize * 0.35;
    const estimatedLength = label.length * (fontSize * 0.62 + letterSpacing);
    const dotOffset = Math.min(72, estimatedLength / 2 + 8);
    const b = hsl(art.hue2, 86, 60);
    return `<g>
      <g transform="translate(${cfg.cx} ${cfg.cy}) rotate(-90)">
        <text x="0" y="${num(baseline)}" text-anchor="middle" font-family="sans-serif" font-size="${num(fontSize)}" font-weight="700" letter-spacing="${num(letterSpacing)}" fill="#f4efe3" fill-opacity="0.95">${esc(label)}</text>
      </g>
      <circle cx="${cfg.cx}" cy="${num(cfg.cy - dotOffset)}" r="1.6" fill="${b}" opacity="0.75"/>
      <circle cx="${cfg.cx}" cy="${num(cfg.cy + dotOffset)}" r="1.6" fill="${b}" opacity="0.75"/>
    </g>`;
  }

  const cfg = layout.label;
  const u = layout.underline;
  const fontSize = Math.min(cfg.base, cfg.maxWidth / Math.max(1, label.length * 0.78));
  const letterSpacing = fontSize * 0.14;
  const baseline = cfg.cy + fontSize * 0.35;
  const a = hsl(art.hue, 86, 62);
  return `<g>
    <text x="${cfg.cx}" y="${num(baseline)}" text-anchor="middle" font-family="sans-serif" font-size="${num(fontSize)}" font-weight="700" letter-spacing="${num(letterSpacing)}" fill="#f4efe3" fill-opacity="0.95">${esc(label)}</text>
    <line x1="${u.sideX1}" y1="${u.sideY}" x2="${u.sideX2}" y2="${u.sideY}" stroke="${a}" stroke-width="1.2" stroke-linecap="round" opacity="0.35"/>
    <line x1="${u.sideX3}" y1="${u.sideY}" x2="${u.sideX4}" y2="${u.sideY}" stroke="${a}" stroke-width="1.2" stroke-linecap="round" opacity="0.35"/>
    <rect x="${num(u.cx - u.w / 2)}" y="${u.y}" width="${u.w}" height="${variant === "landscape" ? "2" : "3"}" rx="1.5" fill="url(#accent)"/>
  </g>`;
}

function buildEmblem(art, layout, variant, a, b, motif) {
  const cfg = layout.emblem;
  const scale = cfg.size / 200;
  const ring = cfg.ring;
  let ticks = "";
  if (cfg.tick > 0) {
    for (const deg of [0, 90, 180, 270]) {
      const rad = (deg * Math.PI) / 180;
      const r1 = ring + 4;
      const r2 = ring + 4 + cfg.tick;
      const x1 = cfg.cx + Math.cos(rad) * r1;
      const y1 = cfg.cy + Math.sin(rad) * r1;
      const x2 = cfg.cx + Math.cos(rad) * r2;
      const y2 = cfg.cy + Math.sin(rad) * r2;
      ticks += `<line x1="${num(x1)}" y1="${num(y1)}" x2="${num(x2)}" y2="${num(y2)}" stroke="${a}" stroke-width="1.6" stroke-linecap="round" opacity="0.55"/>`;
    }
  }
  const outerRing = ring + (variant === "portrait" ? 2 : 6);
  return `<g>
    <circle cx="${cfg.cx}" cy="${cfg.cy}" r="${ring}" fill="none" stroke="${a}" stroke-width="${variant === "portrait" ? "1" : "1.6"}" stroke-dasharray="${variant === "portrait" ? "1.5 5" : "2 9"}" opacity="0.5"/>
    <circle cx="${cfg.cx}" cy="${cfg.cy}" r="${outerRing}" fill="none" stroke="${b}" stroke-width="${variant === "portrait" ? "1.4" : "2.4"}" stroke-dasharray="${variant === "portrait" ? "14 40" : "28 150"}" stroke-linecap="round" opacity="0.6" transform="rotate(-40 ${cfg.cx} ${cfg.cy})"/>
    ${ticks}
    <g transform="translate(${num(cfg.cx - cfg.size / 2)} ${num(cfg.cy - cfg.size / 2)}) scale(${num(scale)})" stroke-linecap="round" stroke-linejoin="round">
      ${motif}
    </g>
  </g>`;
}

function signatureColors(art) {
  const a = hsl(art.hue, 82, 60);
  const b = hsl(art.hue2, 82, 58);
  switch (art.id) {
    case "c64":
    case "sms":
    case "pce":
    case "atari-7800":
    case "coleco":
      return ["#ef4444", "#f97316", "#facc15", "#22c55e", "#38bdf8"];
    case "atari-2600":
      return ["#5b3216", "#8a5124", "#6b3d1c", "#a86a35"];
    case "atari-5200":
      return ["#cbd5e1", "#5b3216", "#334155", "#8a5124"];
    case "mame":
      return ["#ffcc33", "#ff4d4d", "#33d6ff", "#ffe9a3"];
    case "nes":
      return ["#ef4444", "#f4efe3", "#ef4444", "#9ca3af"];
    case "snes":
      return ["#4a6bd8", "#22c55e", "#ef4444", "#facc15"];
    case "sega-md":
      return ["#3b82f6", "#e11d48", "#facc15", "#e2e8f0"];
    case "dos":
      return ["#38bdf8", "#818cf8", "#22d3ee", "#a78bfa"];
    case "gb":
      return ["#9aa0ff", "#95c46a", "#d8e8b0", "#5c6b2f"];
    case "gbc":
      return ["#22c55e", "#facc15", "#38bdf8", "#e11d48", "#a855f7"];
    case "gba":
      return ["#818cf8", "#22d3ee", "#c084fc", "#f0abfc"];
    case "gg":
      return ["#38bdf8", "#38bdf8", "#e11d48", "#facc15"];
    case "ngp":
      return ["#38bdf8", "#22d3ee", "#e11d48", "#facc15"];
    case "ws":
      return ["#34d399", "#5eead4", "#e11d48", "#f4efe3"];
    case "atari-lynx":
      return ["#facc15", "#ef4444", "#f4efe3", "#fb923c"];
    case "virtual-boy":
      return ["#ef4444", "#7f1d1d", "#f87171", "#450a0a"];
    default:
      return [a, b, hsl(art.hue, 80, 74)];
  }
}

function buildStrip(art, layout, a) {
  const { x, y, w, h } = layout.strip;
  const colors = signatureColors(art);
  const gap = 1.5;
  const segWidth = (w - 4 - (colors.length - 1) * gap) / colors.length;
  let out = `<g>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${num(h / 2)}" fill="#0b0f16" fill-opacity="0.55" stroke="${a}" stroke-opacity="0.35" stroke-width="1"/>
  `;
  colors.forEach((color, index) => {
    const sx = x + 2 + index * (segWidth + gap);
    out += `<rect x="${num(sx)}" y="${y + 2}" width="${num(segWidth)}" height="${h - 4}" rx="${num(Math.max(0.5, (h - 4) / 2))}" fill="${color}"/>`;
  });
  out += "</g>";
  return out;
}

function hashString(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function buildBarcode(art, layout, a, b) {
  const { x, y, w, h } = layout.barcode;
  const count = Math.max(6, Math.min(32, Math.round(w / 5.2)));
  const slot = w / count;
  let seed = hashString(`${art.id}:barcode`);
  let out = "<g>";
  for (let index = 0; index < count; index += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const topFraction = 0.18 + ((seed >>> 12) % 45) / 100;
    const barW = slot * (0.34 + ((seed >>> 4) % 34) / 100);
    const barH = h * (1 - topFraction);
    const bx = x + index * slot + (slot - barW) / 2;
    const by = y + h - barH;
    const fill = index % 3 === 0 ? b : "#f4efe3";
    out += `<rect x="${num(bx)}" y="${num(by)}" width="${num(barW)}" height="${num(barH)}" rx="${num(Math.min(1, barW / 3))}" fill="${fill}" opacity="${index % 3 === 0 ? "0.62" : "0.44"}"/>`;
  }
  out += "</g>";
  return out;
}

function buildBottomSpark(art, layout, a, b) {
  const { x, y, r } = layout.bottomSpark;
  return `<g>
    <rect x="${x - r}" y="${y - r}" width="${r * 2}" height="${r * 2}" rx="${num(r * 0.25)}" transform="rotate(45 ${x} ${y})" fill="none" stroke="${a}" stroke-width="1.5" opacity="0.55"/>
    <circle cx="${x}" cy="${y}" r="${num(r * 0.32)}" fill="${b}" opacity="0.8"/>
  </g>`;
}

function buildConnectorLines(art, layout, variant, a) {
  if (variant === "portrait") {
    return `<g>
      <line x1="22" y1="362" x2="22" y2="370" stroke="${a}" stroke-width="1.2" opacity="0.35"/>
      <line x1="22" y1="494" x2="22" y2="534" stroke="${a}" stroke-width="1.2" stroke-dasharray="2 5" opacity="0.32"/>
    </g>`;
  }
  if (variant === "landscape") {
    return `<g>
      <line x1="75" y1="166" x2="75" y2="196" stroke="${a}" stroke-width="1.2" stroke-dasharray="2 6" opacity="0.35"/>
      <line x1="75" y1="322" x2="75" y2="342" stroke="${a}" stroke-width="1.2" stroke-dasharray="2 6" opacity="0.35"/>
    </g>`;
  }
  const cx = layout.emblem.cx;
  return `<g>
    <line x1="${cx}" y1="350" x2="${cx}" y2="444" stroke="${a}" stroke-width="1.4" stroke-dasharray="2 7" opacity="0.38"/>
    <circle cx="${cx}" cy="397" r="3" fill="${a}" opacity="0.65"/>
    <line x1="${cx}" y1="652" x2="${cx}" y2="740" stroke="${a}" stroke-width="1.4" stroke-dasharray="2 7" opacity="0.38"/>
    <circle cx="${cx}" cy="696" r="3" fill="${a}" opacity="0.65"/>
  </g>`;
}

// ---------------------------------------------------------------------------
// Platform motifs (drawn in a 200x200 local coordinate box)
// ---------------------------------------------------------------------------

const MOTIFS = {
  "arcade-cabinet": ({ a, b, light, hue, hue2 }) => `
    <rect x="44" y="18" width="112" height="164" rx="11" fill="#13161f" stroke="${a}" stroke-width="3"/>
    <rect x="54" y="28" width="92" height="28" rx="5" fill="url(#accent)"/>
    <path d="M64 42 h72" stroke="${light}" stroke-width="3" opacity="0.7" stroke-dasharray="6 8"/>
    <rect x="54" y="64" width="92" height="54" rx="5" fill="${hsl(hue2, 62, 10)}" stroke="${light}" stroke-opacity="0.5" stroke-width="2"/>
    <rect x="66" y="76" width="8" height="8" fill="${b}"/>
    <rect x="82" y="90" width="6" height="6" fill="${a}"/>
    <path d="M106 78 h16 v4 h-6 v6 h-4 v-6 h-6z" fill="${a}"/>
    <rect x="124" y="96" width="8" height="8" fill="${light}" opacity="0.7"/>
    <path d="M46 126 L154 126 L162 152 L38 152 Z" fill="${hsl(hue, 30, 18)}" stroke="${a}" stroke-width="2"/>
    <line x1="74" y1="146" x2="74" y2="115" stroke="${light}" stroke-width="5"/>
    <circle cx="74" cy="110" r="9" fill="${b}" stroke="${light}" stroke-opacity="0.5" stroke-width="2"/>
    <circle cx="102" cy="130" r="7" fill="${a}"/>
    <circle cx="120" cy="130" r="7" fill="${b}"/>
    <circle cx="138" cy="130" r="7" fill="${light}" opacity="0.9"/>
    <circle cx="108" cy="144" r="6" fill="${b}"/>
    <circle cx="126" cy="144" r="6" fill="${a}"/>
    <rect x="76" y="158" width="20" height="10" rx="2" fill="#0b0d13" stroke="${a}" stroke-width="2"/>
    <rect x="104" y="158" width="20" height="10" rx="2" fill="#0b0d13" stroke="${a}" stroke-width="2"/>
    <line x1="86" y1="161" x2="86" y2="166" stroke="${a}" stroke-width="2"/>
    <line x1="114" y1="161" x2="114" y2="166" stroke="${a}" stroke-width="2"/>
    <path d="M34 38 L40 38 L28 82 L22 82 Z" fill="${a}" opacity="0.65"/>
    <path d="M166 38 L160 38 L172 82 L178 82 Z" fill="${b}" opacity="0.65"/>
    <rect x="56" y="172" width="16" height="4" rx="2" fill="${b}" opacity="0.7"/>
    <rect x="128" y="172" width="16" height="4" rx="2" fill="${a}" opacity="0.7"/>`,

  "pixel-controller": ({ a, b, light, hue }) => `
    <rect x="20" y="24" width="12" height="12" fill="${b}" opacity="0.9"/>
    <rect x="36" y="34" width="8" height="8" fill="${a}" opacity="0.8"/>
    <rect x="160" y="28" width="12" height="12" fill="${a}" opacity="0.85"/>
    <rect x="148" y="40" width="7" height="7" fill="${light}" opacity="0.5"/>
    <rect x="24" y="158" width="10" height="10" fill="${a}" opacity="0.65"/>
    <rect x="42" y="170" width="8" height="8" fill="${b}" opacity="0.7"/>
    <rect x="156" y="166" width="14" height="14" fill="${b}" opacity="0.55"/>
    <rect x="14" y="62" width="172" height="82" rx="12" fill="#d9d4c7" stroke="${light}" stroke-opacity="0.4" stroke-width="2"/>
    <rect x="22" y="70" width="156" height="10" rx="5" fill="#b8b1a2" opacity="0.65"/>
    <rect x="42" y="76" width="116" height="58" rx="6" fill="#20222b" stroke="${a}" stroke-opacity="0.45" stroke-width="2"/>
    <rect x="63" y="82" width="14" height="44" rx="3" fill="#3a3d4a" stroke="${light}" stroke-opacity="0.28" stroke-width="1.5"/>
    <rect x="50" y="97" width="40" height="14" rx="3" fill="#3a3d4a" stroke="${light}" stroke-opacity="0.28" stroke-width="1.5"/>
    <circle cx="70" cy="104" r="4" fill="#20222b"/>
    <circle cx="141" cy="97" r="10" fill="${hsl(hue, 82, 52)}" stroke="${light}" stroke-opacity="0.35" stroke-width="2"/>
    <circle cx="117" cy="112" r="10" fill="${hsl(hue, 82, 52)}" stroke="${light}" stroke-opacity="0.35" stroke-width="2"/>
    <circle cx="138" cy="94" r="3" fill="#fff" opacity="0.35"/>
    <circle cx="114" cy="109" r="3" fill="#fff" opacity="0.35"/>
    <rect x="96" y="118" width="14" height="6" rx="3" fill="#6b6f7d" transform="rotate(-20 103 121)"/>
    <rect x="114" y="118" width="14" height="6" rx="3" fill="#6b6f7d" transform="rotate(-20 121 121)"/>
    <rect x="22" y="72" width="4" height="20" rx="2" fill="${a}"/>
    <rect x="174" y="112" width="4" height="20" rx="2" fill="${a}"/>`,

  "face-button-pad": ({ a, b, light }) => `
    <path d="M40 54 L34 42 C40 38 58 38 64 42 L68 54 Z" fill="#b9b3c9" stroke="${b}" stroke-width="2"/>
    <path d="M132 54 L136 42 C142 38 160 38 166 42 L160 54 Z" fill="#b9b3c9" stroke="${b}" stroke-width="2"/>
    <path d="M52 56 C26 56 14 76 14 102 C14 132 30 148 56 148 L144 148 C170 148 186 132 186 102 C186 76 174 56 148 56 Z" fill="#ded9ea" stroke="${b}" stroke-width="3"/>
    <rect x="86" y="62" width="28" height="6" rx="3" fill="${a}" opacity="0.75"/>
    <rect x="56" y="86" width="16" height="48" rx="4" fill="#39344b"/>
    <rect x="40" y="102" width="48" height="16" rx="4" fill="#39344b"/>
    <circle cx="64" cy="110" r="5" fill="#ded9ea"/>
    <circle cx="142" cy="86" r="9" fill="#3b82f6" stroke="${light}" stroke-opacity="0.4" stroke-width="1.5"/>
    <circle cx="123" cy="106" r="9" fill="#22c55e" stroke="${light}" stroke-opacity="0.4" stroke-width="1.5"/>
    <circle cx="161" cy="106" r="9" fill="#ef4444" stroke="${light}" stroke-opacity="0.4" stroke-width="1.5"/>
    <circle cx="142" cy="126" r="9" fill="#facc15" stroke="${light}" stroke-opacity="0.4" stroke-width="1.5"/>
    <circle cx="135" cy="80" r="2.5" fill="#fff" opacity="0.4"/>
    <rect x="83" y="132" width="14" height="6" rx="3" fill="#8b849e" transform="rotate(-18 90 135)"/>
    <rect x="104" y="132" width="14" height="6" rx="3" fill="#8b849e" transform="rotate(-18 111 135)"/>
    <circle cx="28" cy="104" r="4" fill="#a78bfa" opacity="0.6"/>
    <circle cx="172" cy="104" r="4" fill="#a78bfa" opacity="0.6"/>
    <path d="M32 32 h8 v4 h-4 v4 h-4z" fill="${a}" opacity="0.7"/>
    <path d="M162 34 h8 v8 h-4 v-4 h-4z" fill="${b}" opacity="0.7"/>`,

  "blast-six-button": ({ a, b, light }) => `
    <path d="M18 38 L44 38 L30 56 L54 56" fill="none" stroke="${a}" stroke-width="3" opacity="0.55"/>
    <path d="M182 144 L156 144 L170 126 L146 126" fill="none" stroke="${b}" stroke-width="3" opacity="0.55"/>
    <rect x="12" y="54" width="176" height="96" rx="36" fill="#171b24" stroke="${b}" stroke-width="3"/>
    <path d="M34 70 C46 62 62 60 74 62" fill="none" stroke="${light}" stroke-opacity="0.25" stroke-width="3"/>
    <path d="M166 70 C154 62 138 60 126 62" fill="none" stroke="${light}" stroke-opacity="0.25" stroke-width="3"/>
    <rect x="51" y="78" width="14" height="42" rx="3" fill="#303647"/>
    <rect x="37" y="92" width="42" height="14" rx="3" fill="#303647"/>
    <circle cx="58" cy="99" r="4" fill="#171b24"/>
    <rect x="88" y="66" width="24" height="9" rx="4.5" fill="${b}" stroke="${light}" stroke-opacity="0.3" stroke-width="1.5"/>
    <circle cx="116" cy="84" r="8.5" fill="${b}" stroke="${light}" stroke-opacity="0.3" stroke-width="1.5"/>
    <circle cx="137" cy="84" r="8.5" fill="${b}" stroke="${light}" stroke-opacity="0.3" stroke-width="1.5"/>
    <circle cx="158" cy="84" r="8.5" fill="${b}" stroke="${light}" stroke-opacity="0.3" stroke-width="1.5"/>
    <circle cx="116" cy="106" r="8.5" fill="${a}" stroke="${light}" stroke-opacity="0.3" stroke-width="1.5"/>
    <circle cx="137" cy="106" r="8.5" fill="${a}" stroke="${light}" stroke-opacity="0.3" stroke-width="1.5"/>
    <circle cx="158" cy="106" r="8.5" fill="${a}" stroke="${light}" stroke-opacity="0.3" stroke-width="1.5"/>
    <circle cx="113" cy="81" r="2.5" fill="#fff" opacity="0.35"/>
    <rect x="74" y="126" width="52" height="18" rx="9" fill="#0c0f17" stroke="${a}" stroke-width="2"/>
    <text x="100" y="139" text-anchor="middle" font-family="sans-serif" font-size="10.5" font-weight="700" letter-spacing="0.8" fill="${light}">16-BIT</text>`,

  "breadbin-keyboard": ({ a, b, light }) => {
    const keys = [];
    for (let row = 0; row < 4; row += 1) {
      const y = 74 + row * 15;
      const isBottom = row === 3;
      for (let col = 0; col < 11; col += 1) {
        if (isBottom && col >= 3 && col <= 6) continue;
        const x = 34 + col * 12;
        keys.push(`<rect x="${x}" y="${y}" width="10" height="10" rx="2" fill="#e9dfcb" stroke="#3a2e25" stroke-width="1"/>`);
      }
    }
    return `
    <g transform="rotate(-8 120 40)">
      <rect x="76" y="30" width="14" height="9" rx="1" fill="#ef4444"/>
      <rect x="92" y="30" width="14" height="9" fill="#f97316"/>
      <rect x="108" y="30" width="14" height="9" fill="#facc15"/>
      <rect x="124" y="30" width="14" height="9" fill="#22c55e"/>
      <rect x="140" y="30" width="14" height="9" fill="#38bdf8"/>
    </g>
    <path d="M26 56 L174 56 L186 148 L14 148 Z" fill="#c8b597" stroke="#4a3724" stroke-width="3"/>
    <path d="M32 66 L168 66 L177 140 L23 140 Z" fill="#3c3128"/>
    ${keys.join("")}
    <rect x="72" y="119" width="56" height="10" rx="3" fill="#e9dfcb" stroke="#3a2e25" stroke-width="1"/>
    <circle cx="48" cy="58" r="4" fill="${a}" stroke="${light}" stroke-opacity="0.4" stroke-width="1.5"/>
    <rect x="128" y="58" width="14" height="4" rx="2" fill="${b}" opacity="0.8"/>
    <path d="M20 38 h8 v8 h-8z" fill="${a}" opacity="0.6"/>
    <path d="M172 112 h8 v8 h-8z" fill="${b}" opacity="0.6"/>`;
  },

  "crt-prompt": ({ a, b, light, hue, hue2 }) => `
    <rect x="24" y="26" width="152" height="116" rx="14" fill="#d8ccb2" stroke="#6b5e45" stroke-width="3"/>
    <rect x="34" y="36" width="132" height="90" rx="10" fill="#c3b594" opacity="0.7"/>
    <rect x="40" y="42" width="120" height="78" rx="7" fill="${hsl(hue, 55, 9)}" stroke="${a}" stroke-width="2"/>
    <text x="50" y="68" font-family="monospace" font-size="16" font-weight="700" fill="${hsl(hue2, 90, 68)}">C:\\&gt;</text>
    <rect x="50" y="75" width="6" height="12" fill="${hsl(hue2, 90, 68)}"/>
    <rect x="62" y="79" width="46" height="4" rx="2" fill="${a}" opacity="0.65"/>
    <rect x="50" y="92" width="72" height="4" rx="2" fill="${a}" opacity="0.4"/>
    <rect x="50" y="102" width="52" height="4" rx="2" fill="${a}" opacity="0.55"/>
    <rect x="50" y="112" width="64" height="4" rx="2" fill="${a}" opacity="0.35"/>
    <path d="M46 46 H82 L58 116 H44 Z" fill="#fff" opacity="0.06"/>
    <rect x="82" y="142" width="36" height="12" rx="3" fill="#8d7f65"/>
    <rect x="58" y="154" width="84" height="12" rx="6" fill="#b8a98c" stroke="#6b5e45" stroke-width="2"/>
    <g transform="rotate(8 154 148)">
      <rect x="132" y="122" width="48" height="52" rx="5" fill="${b}" stroke="${light}" stroke-opacity="0.35" stroke-width="2"/>
      <rect x="146" y="122" width="22" height="16" rx="2" fill="#cbd5e1"/>
      <rect x="153" y="124" width="8" height="12" fill="#475569"/>
      <rect x="140" y="148" width="32" height="18" rx="2" fill="#f4efe3" opacity="0.85"/>
      <line x1="144" y1="154" x2="168" y2="154" stroke="#475569" stroke-width="2"/>
      <line x1="144" y1="160" x2="162" y2="160" stroke="#475569" stroke-width="2"/>
    </g>
    <path d="M18 30 h8 v8 h-8z" fill="${a}" opacity="0.6"/>
    <path d="M170 176 h8 v8 h-8z" fill="${a}" opacity="0.5"/>`,

  "handheld-classic": ({ a, b, light, hue, hue2 }) => `
    <rect x="48" y="14" width="104" height="172" rx="16" fill="#cfc8b6" stroke="#6e6755" stroke-width="3"/>
    <path d="M142 22 C154 40 152 152 136 180" fill="none" stroke="#b7af9b" stroke-width="8" opacity="0.55"/>
    <rect x="62" y="30" width="76" height="62" rx="7" fill="#5b5e63" stroke="#36383c" stroke-width="2"/>
    <rect x="70" y="38" width="60" height="44" rx="3" fill="${hsl(hue, 42, 58)}"/>
    <rect x="76" y="46" width="10" height="10" fill="#3f4a2c"/>
    <rect x="90" y="46" width="6" height="6" fill="#3f4a2c"/>
    <rect x="108" y="54" width="14" height="8" fill="#3f4a2c"/>
    <rect x="80" y="64" width="24" height="6" fill="#3f4a2c"/>
    <rect x="112" y="68" width="10" height="6" fill="#3f4a2c"/>
    <circle cx="66" cy="101" r="3.5" fill="#e04455"/>
    <text x="75" y="104" font-family="sans-serif" font-size="7" font-weight="700" letter-spacing="0.6" fill="#6c6555">DOT MATRIX</text>
    <rect x="66" y="118" width="16" height="40" rx="3" fill="#2f3036"/>
    <rect x="54" y="130" width="40" height="16" rx="3" fill="#2f3036"/>
    <circle cx="74" cy="138" r="4" fill="#5b5e63"/>
    <circle cx="128" cy="132" r="10" fill="#9b2d6b" stroke="#5e1a41" stroke-width="2"/>
    <circle cx="114" cy="146" r="10" fill="#9b2d6b" stroke="#5e1a41" stroke-width="2"/>
    <rect x="82" y="162" width="14" height="6" rx="3" fill="#8b8474" transform="rotate(-22 89 165)"/>
    <rect x="100" y="162" width="14" height="6" rx="3" fill="#8b8474" transform="rotate(-22 107 165)"/>
    <g stroke="#6e6755" stroke-width="2" opacity="0.7">
      <line x1="116" y1="172" x2="128" y2="158"/>
      <line x1="123" y1="172" x2="135" y2="158"/>
      <line x1="130" y1="172" x2="142" y2="158"/>
      <line x1="137" y1="172" x2="149" y2="158"/>
    </g>
    <rect x="26" y="40" width="8" height="8" fill="${a}" opacity="0.6"/>
    <rect x="164" y="156" width="10" height="10" fill="${b}" opacity="0.55"/>`,

  "handheld-color": ({ a, b, light, hue2 }) => `
    <path d="M56 14 H142 C153 14 158 24 158 42 V154 C158 174 148 186 130 186 H68 C50 186 42 174 42 154 V42 C42 24 47 14 56 14 Z" fill="${hsl(hue2, 42, 25)}" stroke="${b}" stroke-width="3"/>
    <path d="M50 50 V150" stroke="#fff" stroke-width="6" opacity="0.13"/>
    <rect x="58" y="28" width="84" height="66" rx="7" fill="#14151c" stroke="#3b3654" stroke-width="2"/>
    <rect x="66" y="36" width="68" height="50" rx="3" fill="${hsl(260, 35, 16)}"/>
    <rect x="72" y="42" width="10" height="38" rx="2" fill="#ef4444" opacity="0.88"/>
    <rect x="84" y="42" width="10" height="38" rx="2" fill="#facc15" opacity="0.88"/>
    <rect x="96" y="42" width="10" height="38" rx="2" fill="#22c55e" opacity="0.88"/>
    <rect x="108" y="42" width="10" height="38" rx="2" fill="#38bdf8" opacity="0.88"/>
    <rect x="120" y="42" width="8" height="38" rx="2" fill="#a855f7" opacity="0.88"/>
    <path d="M68 38 H88 L72 84 H64 Z" fill="#fff" opacity="0.12"/>
    <circle cx="62" cy="104" r="3" fill="#ef4444"/>
    <rect x="60" y="116" width="16" height="38" rx="3" fill="#262332"/>
    <rect x="48" y="128" width="40" height="16" rx="3" fill="#262332"/>
    <circle cx="68" cy="136" r="4" fill="#4a4560"/>
    <circle cx="124" cy="130" r="10" fill="#ef4444" opacity="0.9" stroke="#fecaca" stroke-width="1.5"/>
    <circle cx="138" cy="116" r="10" fill="#38bdf8" opacity="0.9" stroke="#bae6fd" stroke-width="1.5"/>
    <rect x="78" y="158" width="14" height="6" rx="3" fill="#9ca3af" transform="rotate(-22 85 161)"/>
    <rect x="98" y="158" width="14" height="6" rx="3" fill="#9ca3af" transform="rotate(-22 105 161)"/>
    <g stroke="#b9a8e6" stroke-width="2" opacity="0.65">
      <line x1="112" y1="176" x2="124" y2="162"/>
      <line x1="120" y1="176" x2="132" y2="162"/>
      <line x1="128" y1="176" x2="140" y2="162"/>
    </g>
    <path d="M28 36 h8 v8 h-8z" fill="${a}" opacity="0.7"/>
    <path d="M166 44 h8 v8 h-8z" fill="#facc15" opacity="0.75"/>
    <circle cx="160" cy="140" r="4" fill="#22c55e" opacity="0.6"/>`,

  "handheld-wide": ({ a, b, light, hue2 }) => `
    <rect x="22" y="52" width="46" height="16" rx="8" fill="#c7d2fe" opacity="0.8"/>
    <rect x="132" y="52" width="46" height="16" rx="8" fill="#c7d2fe" opacity="0.8"/>
    <path d="M40 58 H160 C178 58 190 74 188 96 C186 124 172 144 150 144 H50 C28 144 14 124 12 96 C10 74 22 58 40 58 Z" fill="${hsl(hue2, 42, 34)}" stroke="${b}" stroke-width="3"/>
    <path d="M30 78 C36 68 46 66 56 66" fill="none" stroke="${light}" stroke-opacity="0.25" stroke-width="3"/>
    <rect x="64" y="70" width="72" height="56" rx="5" fill="#141621" stroke="${a}" stroke-width="2"/>
    <rect x="70" y="76" width="60" height="44" rx="3" fill="${hsl(190, 55, 42)}"/>
    <path d="M74 80 H98 L86 116 H72 Z" fill="#fff" opacity="0.14"/>
    <rect x="86" y="88" width="10" height="10" fill="${light}" opacity="0.75"/>
    <rect x="102" y="96" width="16" height="6" fill="${light}" opacity="0.65"/>
    <rect x="30" y="88" width="12" height="30" rx="3" fill="#e2e8f0" opacity="0.92"/>
    <rect x="21" y="97" width="30" height="12" rx="3" fill="#e2e8f0" opacity="0.92"/>
    <circle cx="36" cy="103" r="3.5" fill="${hsl(hue2, 42, 34)}"/>
    <circle cx="166" cy="96" r="9" fill="#e2e8f0" opacity="0.92"/>
    <circle cx="152" cy="112" r="9" fill="#e2e8f0" opacity="0.92"/>
    <rect x="86" y="130" width="12" height="5" rx="2.5" fill="#cbd5e1" transform="rotate(-18 92 132)"/>
    <rect x="102" y="130" width="12" height="5" rx="2.5" fill="#cbd5e1" transform="rotate(-18 108 132)"/>
    <g stroke="#c7d2fe" stroke-width="2" opacity="0.5">
      <line x1="24" y1="132" x2="36" y2="122"/>
      <line x1="32" y1="136" x2="44" y2="126"/>
      <line x1="152" y1="132" x2="164" y2="122"/>
      <line x1="160" y1="136" x2="172" y2="126"/>
    </g>
    <path d="M28 28 h8 v8 h-8z" fill="${a}" opacity="0.7"/>
    <rect x="164" y="30" width="10" height="10" fill="${b}" opacity="0.7"/>`,

  "rainbow-console": ({ a, b, light }) => `
    <path d="M18 150 C50 112 90 170 182 122" fill="none" stroke="#ef4444" stroke-width="9" stroke-linecap="round" opacity="0.9"/>
    <path d="M18 162 C54 126 94 182 182 134" fill="none" stroke="#facc15" stroke-width="9" stroke-linecap="round" opacity="0.9"/>
    <path d="M18 174 C58 140 98 192 182 146" fill="none" stroke="#38bdf8" stroke-width="9" stroke-linecap="round" opacity="0.9"/>
    <rect x="74" y="44" width="52" height="12" rx="3" fill="#0c0f16" stroke="${light}" stroke-opacity="0.35" stroke-width="2"/>
    <rect x="82" y="40" width="36" height="8" rx="2" fill="${a}" opacity="0.85"/>
    <rect x="32" y="54" width="136" height="70" rx="9" fill="#171b26" stroke="${a}" stroke-width="3"/>
    <rect x="40" y="62" width="120" height="6" rx="3" fill="${light}" opacity="0.14"/>
    <circle cx="54" cy="94" r="6" fill="${a}"/>
    <rect x="68" y="88" width="66" height="9" rx="4.5" fill="#0d1119" stroke="${light}" stroke-opacity="0.25" stroke-width="1.5"/>
    <rect x="146" y="84" width="12" height="22" rx="3" fill="${light}" opacity="0.15"/>
    <circle cx="152" cy="70" r="3" fill="#22c55e"/>
    <path d="M44 72 H156" stroke="${b}" stroke-opacity="0.35" stroke-width="1.5"/>
    <path d="M24 38 h8 v8 h-8z" fill="${b}" opacity="0.65"/>
    <circle cx="172" cy="166" r="4" fill="${a}" opacity="0.65"/>`,

  "handheld-brick": ({ a, b, light, hue2 }) => `
    <rect x="10" y="48" width="180" height="108" rx="22" fill="#1a1e2b" stroke="${a}" stroke-width="3"/>
    <path d="M22 64 C34 56 120 56 178 64" fill="none" stroke="${light}" stroke-opacity="0.15" stroke-width="3"/>
    <rect x="62" y="58" width="90" height="86" rx="8" fill="#2b3142" stroke="${light}" stroke-opacity="0.25" stroke-width="2"/>
    <rect x="69" y="65" width="76" height="72" rx="4" fill="${hsl(hue2 - 145, 62, 36)}"/>
    <rect x="76" y="74" width="26" height="8" fill="${light}" opacity="0.6"/>
    <rect x="108" y="88" width="18" height="18" fill="#facc15" opacity="0.8"/>
    <rect x="78" y="104" width="42" height="6" fill="${b}" opacity="0.9"/>
    <rect x="78" y="116" width="26" height="6" fill="${light}" opacity="0.5"/>
    <path d="M72 68 H96 L80 134 H66 Z" fill="#fff" opacity="0.12"/>
    <rect x="31" y="82" width="14" height="36" rx="3" fill="#d6d9e4"/>
    <rect x="19" y="93" width="38" height="14" rx="3" fill="#d6d9e4"/>
    <circle cx="38" cy="100" r="4" fill="#2b3142"/>
    <circle cx="170" cy="90" r="9" fill="${b}" stroke="${light}" stroke-opacity="0.35" stroke-width="1.5"/>
    <circle cx="170" cy="116" r="9" fill="${a}" stroke="${light}" stroke-opacity="0.35" stroke-width="1.5"/>
    <rect x="160" y="134" width="16" height="6" rx="3" fill="#9ca3af" transform="rotate(-25 168 137)"/>
    <g stroke="${light}" stroke-width="2" opacity="0.4">
      <line x1="132" y1="142" x2="144" y2="128"/>
      <line x1="140" y1="144" x2="152" y2="130"/>
    </g>
    <circle cx="24" cy="62" r="3" fill="#ef4444"/>
    <path d="M30 30 h8 v8 h-8z" fill="${a}" opacity="0.6"/>
    <path d="M164 164 h8 v8 h-8z" fill="${b}" opacity="0.6"/>`,

  "hucard-console": ({ a, b, light }) => `
    <g transform="rotate(-12 104 92)">
      <rect x="64" y="40" width="80" height="102" rx="9" fill="url(#accent)" stroke="${light}" stroke-opacity="0.4" stroke-width="2"/>
      <rect x="74" y="52" width="60" height="8" rx="4" fill="${light}" opacity="0.5"/>
      <rect x="88" y="76" width="32" height="26" rx="4" fill="#facc15" stroke="#a16207" stroke-width="2"/>
      <path d="M94 82 h20 M94 88 h20 M94 94 h12" stroke="#a16207" stroke-width="2"/>
      <rect x="74" y="118" width="60" height="6" rx="3" fill="${light}" opacity="0.35"/>
    </g>
    <rect x="36" y="126" width="128" height="48" rx="10" fill="#f3eee2" stroke="#8b8170" stroke-width="2.5"/>
    <rect x="46" y="134" width="108" height="8" rx="4" fill="#e0d6c2"/>
    <rect x="50" y="148" width="36" height="10" rx="2" fill="#2f3238"/>
    <circle cx="144" cy="152" r="9" fill="${a}"/>
    <circle cx="120" cy="152" r="4" fill="#22c55e"/>
    <rect x="48" y="162" width="20" height="4" rx="2" fill="#ef4444"/>
    <rect x="70" y="162" width="20" height="4" rx="2" fill="#facc15"/>
    <rect x="92" y="162" width="20" height="4" rx="2" fill="#38bdf8"/>
    <path d="M26 44 h8 v8 h-8z" fill="${a}" opacity="0.75"/>
    <path d="M166 38 h8 v8 h-8z" fill="${b}" opacity="0.75"/>
    <circle cx="174" cy="96" r="4" fill="${b}" opacity="0.6"/>`,

  "handheld-stick": ({ a, b, light, hue2 }) => `
    <rect x="62" y="12" width="76" height="176" rx="24" fill="#1b2330" stroke="${a}" stroke-width="3"/>
    <path d="M70 34 C70 24 78 20 86 20" fill="none" stroke="${light}" stroke-opacity="0.2" stroke-width="3"/>
    <rect x="72" y="28" width="56" height="56" rx="6" fill="#0e131b" stroke="${a}" stroke-opacity="0.5" stroke-width="2"/>
    <rect x="78" y="34" width="44" height="44" rx="3" fill="${hsl(hue2 - 160, 60, 42)}"/>
    <rect x="84" y="42" width="12" height="12" fill="${light}" opacity="0.7"/>
    <rect x="100" y="52" width="14" height="6" fill="${b}" opacity="0.9"/>
    <rect x="84" y="62" width="24" height="5" fill="${light}" opacity="0.45"/>
    <circle cx="86" cy="122" r="16" fill="#2d3748" stroke="${a}" stroke-width="2"/>
    <circle cx="86" cy="122" r="9" fill="${b}" stroke="${light}" stroke-opacity="0.5" stroke-width="1.5"/>
    <path d="M86 111 V116 M86 133 V128 M75 122 H80 M97 122 H92" stroke="${light}" stroke-opacity="0.5" stroke-width="2"/>
    <circle cx="122" cy="112" r="9" fill="${b}" stroke="${light}" stroke-opacity="0.35" stroke-width="1.5"/>
    <circle cx="122" cy="136" r="9" fill="${a}" stroke="${light}" stroke-opacity="0.35" stroke-width="1.5"/>
    <rect x="90" y="156" width="16" height="5" rx="2.5" fill="#94a3b8" transform="rotate(-20 98 158)"/>
    <rect x="100" y="168" width="16" height="5" rx="2.5" fill="#94a3b8" transform="rotate(-20 108 170)"/>
    <g fill="${light}" opacity="0.4">
      <circle cx="78" cy="158" r="1.5"/>
      <circle cx="78" cy="164" r="1.5"/>
      <circle cx="78" cy="170" r="1.5"/>
      <circle cx="84" cy="170" r="1.5"/>
    </g>
    <rect x="26" y="38" width="8" height="8" fill="${a}" opacity="0.65"/>
    <rect x="166" y="150" width="8" height="8" fill="${b}" opacity="0.65"/>`,

  "handheld-vertical": ({ a, b, light, hue }) => `
    <path d="M76 12 H124 C134 12 140 22 138 36 L130 164 C128 178 120 188 108 188 H92 C80 188 72 178 70 164 L62 36 C60 22 66 12 76 12 Z" fill="${hsl(hue, 34, 28)}" stroke="${a}" stroke-width="3"/>
    <rect x="76" y="26" width="48" height="54" rx="5" fill="#0c1312" stroke="${a}" stroke-opacity="0.6" stroke-width="2"/>
    <rect x="81" y="31" width="38" height="44" rx="3" fill="${hsl(hue, 48, 46)}"/>
    <rect x="86" y="38" width="10" height="10" fill="${light}" opacity="0.7"/>
    <rect x="100" y="46" width="12" height="6" fill="${b}" opacity="0.9"/>
    <rect x="86" y="58" width="20" height="5" fill="${light}" opacity="0.5"/>
    <rect x="77" y="102" width="14" height="34" rx="3" fill="#d1d5db"/>
    <rect x="68" y="112" width="32" height="14" rx="3" fill="#d1d5db"/>
    <circle cx="84" cy="119" r="4" fill="${hsl(hue, 34, 28)}"/>
    <circle cx="116" cy="112" r="9" fill="${b}" stroke="${light}" stroke-opacity="0.35" stroke-width="1.5"/>
    <circle cx="116" cy="134" r="9" fill="${a}" stroke="${light}" stroke-opacity="0.35" stroke-width="1.5"/>
    <rect x="86" y="154" width="12" height="5" rx="2.5" fill="#9ca3af" transform="rotate(-20 92 156)"/>
    <rect x="102" y="154" width="12" height="5" rx="2.5" fill="#9ca3af" transform="rotate(-20 108 156)"/>
    <g stroke="${light}" stroke-width="2" opacity="0.4">
      <line x1="82" y1="174" x2="118" y2="174"/>
      <line x1="86" y1="179" x2="114" y2="179"/>
    </g>
    <circle cx="74" cy="90" r="3" fill="#ef4444"/>
    <rect x="24" y="40" width="8" height="8" fill="${a}" opacity="0.6"/>
    <rect x="168" y="150" width="8" height="8" fill="${b}" opacity="0.6"/>`,

  "woodgrain-joystick": ({ a, b, light }) => `
    <rect x="20" y="38" width="142" height="64" rx="8" fill="${hsl(25, 45, 28)}" stroke="#3a2210" stroke-width="3"/>
    <path d="M28 52 Q54 44 84 52 T154 50" fill="none" stroke="#a97142" stroke-width="2.5" opacity="0.55"/>
    <path d="M26 68 Q58 60 90 70 T156 64" fill="none" stroke="#5c3618" stroke-width="2.5" opacity="0.7"/>
    <path d="M28 84 Q58 78 88 86 T154 82" fill="none" stroke="#b47b49" stroke-width="2.5" opacity="0.45"/>
    <rect x="28" y="34" width="126" height="16" rx="5" fill="#17181b"/>
    <g stroke="#4b4f57" stroke-width="2">
      <line x1="42" y1="37" x2="42" y2="47"/>
      <line x1="56" y1="37" x2="56" y2="47"/>
      <line x1="70" y1="37" x2="70" y2="47"/>
      <line x1="84" y1="37" x2="84" y2="47"/>
      <line x1="98" y1="37" x2="98" y2="47"/>
      <line x1="112" y1="37" x2="112" y2="47"/>
      <line x1="126" y1="37" x2="126" y2="47"/>
      <line x1="140" y1="37" x2="140" y2="47"/>
    </g>
    <rect x="32" y="86" width="110" height="10" rx="3" fill="#121316"/>
    <rect x="40" y="89" width="16" height="4" rx="2" fill="#6b7280"/>
    <rect x="64" y="89" width="16" height="4" rx="2" fill="#6b7280"/>
    <circle cx="134" cy="91" r="3" fill="${a}"/>
    <line x1="153" y1="128" x2="153" y2="104" stroke="#4b4f57" stroke-width="7"/>
    <circle cx="153" cy="96" r="10" fill="${b}" stroke="${light}" stroke-opacity="0.35" stroke-width="2"/>
    <rect x="124" y="128" width="58" height="44" rx="7" fill="#14151a" stroke="#3b3f48" stroke-width="2.5"/>
    <rect x="134" y="142" width="20" height="12" rx="3" fill="${b}"/>
    <path d="M24 26 h8 v8 h-8z" fill="${a}" opacity="0.65"/>
    <path d="M176 54 h8 v8 h-8z" fill="${a}" opacity="0.55"/>`,

  "trakball-keypad": ({ a, b, light }) => `
    <rect x="20" y="38" width="160" height="58" rx="8" fill="#181b22" stroke="${a}" stroke-width="3"/>
    <rect x="26" y="44" width="16" height="46" rx="3" fill="${hsl(25, 45, 28)}"/>
    <rect x="158" y="44" width="16" height="46" rx="3" fill="${hsl(25, 45, 28)}"/>
    <rect x="48" y="48" width="104" height="10" rx="3" fill="#cbd5e1" opacity="0.8"/>
    <rect x="84" y="32" width="32" height="10" rx="2" fill="#0c0f14" stroke="${light}" stroke-opacity="0.3" stroke-width="1.5"/>
    <g stroke="${light}" stroke-width="2" opacity="0.25">
      <line x1="52" y1="72" x2="148" y2="72"/>
      <line x1="52" y1="80" x2="148" y2="80"/>
      <line x1="52" y1="88" x2="148" y2="88"/>
    </g>
    <circle cx="86" cy="62" r="3" fill="${b}"/>
    <rect x="46" y="112" width="108" height="68" rx="10" fill="#242832" stroke="${a}" stroke-width="2.5"/>
    <g fill="#12151c" stroke="${light}" stroke-opacity="0.25" stroke-width="1">
      <rect x="56" y="124" width="12" height="10" rx="2"/>
      <rect x="72" y="124" width="12" height="10" rx="2"/>
      <rect x="88" y="124" width="12" height="10" rx="2"/>
      <rect x="56" y="138" width="12" height="10" rx="2"/>
      <rect x="72" y="138" width="12" height="10" rx="2"/>
      <rect x="88" y="138" width="12" height="10" rx="2"/>
      <rect x="56" y="152" width="12" height="10" rx="2"/>
      <rect x="72" y="152" width="12" height="10" rx="2"/>
      <rect x="88" y="152" width="12" height="10" rx="2"/>
      <rect x="56" y="166" width="12" height="10" rx="2"/>
      <rect x="72" y="166" width="12" height="10" rx="2"/>
      <rect x="88" y="166" width="12" height="10" rx="2"/>
    </g>
    <circle cx="128" cy="138" r="14" fill="#12151c" stroke="${a}" stroke-width="2"/>
    <circle cx="128" cy="134" r="8" fill="${b}" stroke="${light}" stroke-opacity="0.4" stroke-width="1.5"/>
    <line x1="128" y1="138" x2="128" y2="144" stroke="${a}" stroke-width="2"/>
    <circle cx="124" cy="162" r="6" fill="${a}"/>
    <circle cx="140" cy="162" r="6" fill="${b}"/>
    <path d="M164 28 h8 v8 h-8z" fill="${b}" opacity="0.65"/>
    <path d="M26 170 h8 v8 h-8z" fill="${a}" opacity="0.6"/>`,

  "prosystem-rainbow": ({ a, light }) => `
    <g fill="none" stroke-width="6" stroke-linecap="round" opacity="0.75">
      <path d="M16 118 C30 50 170 50 184 118" stroke="#ef4444"/>
      <path d="M26 124 C44 66 156 66 174 124" stroke="#f97316"/>
      <path d="M36 130 C58 82 142 82 164 130" stroke="#facc15"/>
      <path d="M46 136 C72 98 128 98 154 136" stroke="#22c55e"/>
      <path d="M56 142 C86 114 114 114 144 142" stroke="#38bdf8"/>
    </g>
    <rect x="82" y="96" width="36" height="12" rx="3" fill="#0b0e13" stroke="${light}" stroke-opacity="0.35" stroke-width="2"/>
    <rect x="24" y="104" width="152" height="58" rx="7" fill="#1b1e25" stroke="${a}" stroke-width="3"/>
    <rect x="34" y="112" width="132" height="8" rx="4" fill="#cbd5e1" opacity="0.55"/>
    <rect x="42" y="132" width="19" height="5" rx="2.5" fill="#ef4444"/>
    <rect x="63" y="132" width="19" height="5" rx="2.5" fill="#f97316"/>
    <rect x="84" y="132" width="19" height="5" rx="2.5" fill="#facc15"/>
    <rect x="105" y="132" width="19" height="5" rx="2.5" fill="#22c55e"/>
    <rect x="126" y="132" width="19" height="5" rx="2.5" fill="#38bdf8"/>
    <circle cx="46" cy="150" r="4" fill="${a}"/>
    <circle cx="154" cy="150" r="4" fill="${light}" opacity="0.6"/>
    <path d="M28 32 h8 v8 h-8z" fill="${a}" opacity="0.65"/>
    <circle cx="172" cy="170" r="4" fill="${a}" opacity="0.65"/>`,

  "handheld-widescreen": ({ a, b, light, hue }) => `
    <rect x="10" y="60" width="180" height="88" rx="34" fill="#22252d" stroke="${a}" stroke-width="3"/>
    <path d="M28 76 C40 68 70 68 82 68" fill="none" stroke="${light}" stroke-opacity="0.18" stroke-width="3"/>
    <rect x="62" y="70" width="76" height="62" rx="5" fill="#0d1117" stroke="${a}" stroke-width="2"/>
    <rect x="68" y="76" width="64" height="50" rx="3" fill="${hsl(hue, 55, 48)}"/>
    <rect x="74" y="82" width="18" height="8" fill="#1f2937" opacity="0.8"/>
    <rect x="96" y="94" width="24" height="8" fill="#1f2937" opacity="0.7"/>
    <rect x="74" y="108" width="34" height="6" fill="#1f2937" opacity="0.6"/>
    <path d="M70 78 H90 L78 124 H66 Z" fill="#fff" opacity="0.14"/>
    <rect x="28" y="86" width="14" height="38" rx="3" fill="#d1d5db"/>
    <rect x="16" y="98" width="38" height="14" rx="3" fill="#d1d5db"/>
    <circle cx="168" cy="90" r="9" fill="${b}" stroke="${light}" stroke-opacity="0.35" stroke-width="1.5"/>
    <circle cx="168" cy="114" r="9" fill="${b}" stroke="${light}" stroke-opacity="0.35" stroke-width="1.5"/>
    <rect x="142" y="132" width="14" height="5" rx="2.5" fill="#94a3b8" transform="rotate(-20 149 134)"/>
    <rect x="158" y="126" width="14" height="5" rx="2.5" fill="#94a3b8" transform="rotate(-20 165 128)"/>
    <g stroke="${a}" stroke-width="2" opacity="0.6">
      <line x1="28" y1="134" x2="42" y2="122"/>
      <line x1="36" y1="138" x2="50" y2="126"/>
    </g>
    <path d="M30 38 L54 32" stroke="${a}" stroke-width="4" stroke-linecap="round" opacity="0.65"/>
    <path d="M146 34 L170 40" stroke="${b}" stroke-width="4" stroke-linecap="round" opacity="0.65"/>
    <rect x="160" y="160" width="8" height="8" fill="${a}" opacity="0.55"/>`,

  "red-visor": ({ a, b, light, hue }) => `
    <rect x="93" y="128" width="14" height="42" rx="4" fill="#1b1d24"/>
    <ellipse cx="100" cy="174" rx="52" ry="10" fill="#15171d" stroke="${b}" stroke-opacity="0.5" stroke-width="2"/>
    <path d="M30 64 C14 68 10 84 14 100" fill="none" stroke="#2b0c10" stroke-width="7" stroke-linecap="round"/>
    <path d="M170 64 C186 68 190 84 186 100" fill="none" stroke="#2b0c10" stroke-width="7" stroke-linecap="round"/>
    <path d="M38 42 C58 28 142 28 162 42 C176 52 178 76 170 96 C160 122 136 132 100 132 C64 132 40 122 30 96 C22 76 24 52 38 42 Z" fill="${hsl(hue, 82, 46)}" stroke="${light}" stroke-opacity="0.35" stroke-width="2.5"/>
    <path d="M44 50 C64 38 136 38 156 50" fill="none" stroke="${light}" stroke-opacity="0.25" stroke-width="3"/>
    <rect x="88" y="38" width="24" height="8" rx="4" fill="#2b0c10"/>
    <circle cx="100" cy="42" r="2" fill="${light}" opacity="0.5"/>
    <rect x="46" y="64" width="108" height="52" rx="20" fill="#130e12" stroke="#4a1118" stroke-width="2"/>
    <circle cx="76" cy="90" r="18" fill="${hsl(350, 90, 54)}" stroke="#ffb3bd" stroke-opacity="0.5" stroke-width="2"/>
    <circle cx="124" cy="90" r="18" fill="${hsl(350, 90, 54)}" stroke="#ffb3bd" stroke-opacity="0.5" stroke-width="2"/>
    <g stroke="#450a0a" stroke-width="2" opacity="0.6">
      <line x1="62" y1="82" x2="90" y2="82"/>
      <line x1="60" y1="90" x2="92" y2="90"/>
      <line x1="62" y1="98" x2="90" y2="98"/>
      <line x1="110" y1="82" x2="138" y2="82"/>
      <line x1="108" y1="90" x2="140" y2="90"/>
      <line x1="110" y1="98" x2="138" y2="98"/>
    </g>
    <circle cx="70" cy="84" r="4" fill="#fff" opacity="0.35"/>
    <circle cx="118" cy="84" r="4" fill="#fff" opacity="0.35"/>
    <path d="M24 34 h8 v8 h-8z" fill="${a}" opacity="0.7"/>
    <path d="M172 42 h8 v8 h-8z" fill="${b}" opacity="0.6"/>`,

  "keypad-console": ({ a, b, light }) => `
    <g fill="none" stroke-width="6" stroke-linecap="round" opacity="0.75">
      <path d="M14 62 C50 40 150 40 186 62" stroke="#ef4444"/>
      <path d="M18 72 C54 52 146 52 182 72" stroke="#f97316"/>
      <path d="M22 82 C58 64 142 64 178 82" stroke="#facc15"/>
      <path d="M26 92 C62 76 138 76 174 92" stroke="#22c55e"/>
      <path d="M30 102 C66 88 134 88 170 102" stroke="#38bdf8"/>
    </g>
    <rect x="26" y="62" width="148" height="54" rx="7" fill="#1b1e25" stroke="${a}" stroke-width="3"/>
    <rect x="82" y="54" width="36" height="12" rx="3" fill="#0b0e13" stroke="${light}" stroke-opacity="0.35" stroke-width="2"/>
    <rect x="34" y="70" width="132" height="7" rx="3.5" fill="#cbd5e1" opacity="0.55"/>
    <rect x="38" y="88" width="22" height="5" rx="2.5" fill="#ef4444"/>
    <rect x="62" y="88" width="22" height="5" rx="2.5" fill="#facc15"/>
    <rect x="86" y="88" width="22" height="5" rx="2.5" fill="#38bdf8"/>
    <circle cx="146" cy="98" r="4" fill="${b}"/>
    <rect x="48" y="120" width="104" height="66" rx="10" fill="#272b36" stroke="${a}" stroke-width="2.5"/>
    <g fill="#12151c" stroke="${light}" stroke-opacity="0.25" stroke-width="1">
      <rect x="60" y="130" width="11" height="9" rx="2"/>
      <rect x="75" y="130" width="11" height="9" rx="2"/>
      <rect x="90" y="130" width="11" height="9" rx="2"/>
      <rect x="60" y="143" width="11" height="9" rx="2"/>
      <rect x="75" y="143" width="11" height="9" rx="2"/>
      <rect x="90" y="143" width="11" height="9" rx="2"/>
      <rect x="60" y="156" width="11" height="9" rx="2"/>
      <rect x="75" y="156" width="11" height="9" rx="2"/>
      <rect x="90" y="156" width="11" height="9" rx="2"/>
      <rect x="60" y="169" width="11" height="9" rx="2"/>
      <rect x="75" y="169" width="11" height="9" rx="2"/>
      <rect x="90" y="169" width="11" height="9" rx="2"/>
    </g>
    <circle cx="128" cy="138" r="13" fill="#12151c" stroke="${a}" stroke-width="2"/>
    <circle cx="128" cy="135" r="7" fill="${b}" stroke="${light}" stroke-opacity="0.4" stroke-width="1.5"/>
    <rect x="116" y="160" width="24" height="8" rx="4" fill="${a}"/>
    <rect x="116" y="172" width="24" height="8" rx="4" fill="${b}"/>
    <path d="M24 30 h8 v8 h-8z" fill="${a}" opacity="0.65"/>
    <path d="M170 166 h8 v8 h-8z" fill="${b}" opacity="0.6"/>`,
  "pointer-adventure": ({ a, b, light, hue, hsl }) => `
    <rect x="24" y="42" width="152" height="92" rx="10" fill="#13161f" stroke="${a}" stroke-width="3"/>
    <rect x="34" y="52" width="132" height="58" rx="5" fill="${hsl(hue, 45, 13)}" stroke="${light}" stroke-opacity="0.35" stroke-width="1.5"/>
    <path d="M46 128 h108" stroke="${b}" stroke-width="3" opacity="0.7" stroke-dasharray="5 6"/>
    <rect x="50" y="64" width="44" height="8" rx="4" fill="${a}"/>
    <rect x="50" y="80" width="78" height="6" rx="3" fill="${light}" opacity="0.55"/>
    <rect x="50" y="92" width="62" height="6" rx="3" fill="${light}" opacity="0.4"/>
    <path d="M124 92 l16 46 9 -18 20 -3 z" fill="${light}" stroke="${a}" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="150" cy="58" r="10" fill="${b}" stroke="${light}" stroke-opacity="0.4" stroke-width="2"/>
    <path d="M32 36 h8 v8 h-8z" fill="${a}" opacity="0.6"/>
    <path d="M160 154 h8 v8 h-8z" fill="${b}" opacity="0.6"/>`,
};

// ---------------------------------------------------------------------------
// Build + write
// ---------------------------------------------------------------------------

function buildSvg(art, variant, logo) {
  const layout = LAYOUTS[variant];
  const a = hsl(art.hue, 86, 62);
  const b = hsl(art.hue2, 86, 60);
  const motifBuilder = MOTIFS[art.motif];
  if (!motifBuilder) throw new Error(`missing motif builder: ${art.motif}`);
  const motif = motifBuilder({
    art,
    a,
    b,
    light: "#f4efe3",
    dark: "#0b0f16",
    hue: art.hue,
    hue2: art.hue2,
    hsl,
  });

  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${layout.w} ${layout.h}" width="${layout.w}" height="${layout.h}" role="img" aria-label="${esc(art.name)} side art (${esc(variant)})">`,
    `<title>${esc(art.name)} - ${esc(variant)} side art</title>`,
    buildDefs(art, variant, a, b),
    buildBackground(art, layout, variant, a),
    buildFrame(art, layout, variant, a, b),
    buildTopOrnament(art, layout, variant, a, b),
    buildConnectorLines(art, layout, variant, a),
    buildPlate(art, layout, variant, logo, a),
    buildLabel(art, layout, variant),
    buildEmblem(art, layout, variant, a, b, motif),
    buildStrip(art, layout, a),
    buildBarcode(art, layout, a, b),
    buildBottomSpark(art, layout, a, b),
    "</svg>",
  ];
  return `${parts.join("\n")}\n`;
}

function main() {
  const platformIds = core.platformIds();
  let written = 0;
  let bytes = 0;
  for (const id of platformIds) {
    const art = core.getArt(id);
    if (!art) throw new Error(`unknown platform from core: ${id}`);
    const logo = prepareLogo(art);
    const dir = path.join(OUT_DIR, id);
    fs.mkdirSync(dir, { recursive: true });
    for (const variant of core.VARIANTS) {
      const svg = buildSvg(art, variant, logo);
      const file = path.join(dir, `${variant}.svg`);
      fs.writeFileSync(file, svg, "utf8");
      written += 1;
      bytes += Buffer.byteLength(svg, "utf8");
    }
  }
  console.log(`player art: wrote ${written} SVG files (${platformIds.length} platforms x ${core.VARIANTS.length} variants, ${(bytes / 1024).toFixed(1)} KiB) to assets/player-art/`);
}

main();
