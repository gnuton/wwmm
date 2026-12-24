# Arcade Launcher (Web)

A static single-page **multi-platform web launcher** built around EmulatorJS, with a catalog covering Arcade/MAME plus NES, SNES, Sega Mega Drive/Genesis, Commodore 64, DOS, ScummVM, Game Boy, Game Boy Color, Game Boy Advance, Sega Master System, Sega Game Gear, PC Engine/TurboGrafx-16, Neo Geo Pocket/Color, WonderSwan/Color, Atari 2600/5200/7800/Lynx, Virtual Boy, and ColecoVision. Per-platform catalog chunks are lazy-loaded from a `catalog.index.json` manifest: only the default platform (MAME) loads at startup, selecting a platform or searching loads that platform's chunk on demand, and placeholder platforms are shown from the manifest while their chunks load. The main screen is a full-bleed cinematic stage built around one live sentence: `Let's play MAME` → `Let's play MAME, S` → `Let's play MAME, S, Street Fighter II' Champion Edition`. Previous and next options sit as smaller muted labels above and below the active sentence (one each side on mobile/compact layouts, and an adaptive 5–10 each side on desktop when there is vertical space); selecting one grows it into the hero line while the old active line shrinks out. Platform logos appear in the active platform token, the platform wheel rows, and the platform breadcrumb when you enter a platform for every catalog platform (platforms without a local logo asset, such as Favorites, fall back to their text name); platform names remain in accessible labels. On desktop the wheel stays in the left column while the game monitor/picture sits in the right column with game metadata and Play/Favorite/Pick ROM actions stacked underneath it. The same single wheel handles platforms, letters, games, and search results, with vertical scrolling, dragging, and transitions. Selecting a game crossfades the background to its arcade artwork and shows an in-game monitor. Launching opens a no-scroll **Player setup** sheet for player count, per-player input methods (controller, keyboard, mouse/trackball, touchscreen), and keyboard layout before the emulator or ROM loads. A separate **Settings** page holds saved players & inputs, a keyboard layout reference, emulator options, controller testing, appearance toggles, install, and credits. Cross-platform search, remembered selections, and reload/return restoration are preserved. While a game is running, original **platform-specific side art** fills the space beside the emulator canvas on desktop, mobile landscape, and mobile portrait; the artwork follows the selected platform, responds to orientation, survives EmulatorJS fullscreen, and can be switched off in **Settings → Appearance → Side art**.

## Legal / data policy

- **No ROMs are bundled in this repo.**
- **`catalog.json`, `catalog.index.json`, `catalogs/*.json`, and `catalog.trace.json` are generated metadata** (no ROM binaries). They can be published in the repo by CI.
- The allowlist/catalog can point to a remote ROM URL (e.g. the same web source used by the original SF2 page) for personal convenience, or you can load a local ROM file you own.
- Non-MAME platform entries are metadata only, expanded from committed filename lists: the Hugging Face datasets `luistiagos/roms` (NES, SNES, Mega Drive, DOS/DOS2, Master System, Game Gear, PC Engine, Neo Geo Pocket/Color, WonderSwan/Color, Atari 2600/5200/7800/Lynx, Virtual Boy, ColecoVision), `luistiagos/gameboy` (Game Boy), `luistiagos/gbc` (Game Boy Color), and `luistiagos/gba` (Game Boy Advance), the TOSEC C64 collection (`Commodore_C64_TOSEC_2012_04_23`) on Internet Archive for Commodore 64, and `The_Complete_ScummVM_Collection_v2` on Internet Archive for ScummVM. Commodore 64 and ScummVM entries use archive.org zip-view URLs for user-directed loading. Harvest/build scripts never download or bundle ROMs; remote `romUrl` values point at the source archive for user-directed loading. DOS lists include only zipped games (the source folders' `.rar` files are skipped). ScummVM's committed list keeps the collection's `Working/` folder (435 zips); the builder skips the four entries at or above EmulatorJS's 2 GiB remote-archive ceiling.
- For MAMEdev free ROMs, MAMEdev states they are for **non-commercial use** and **distribution is approved from MAMEdev only**.

> You are responsible for complying with ROM/license laws in your jurisdiction and with each source's terms. Only use ROMs you are legally entitled to use.

## What’s in the repo

- `index.html` - app shell (launcher stage, settings page, player view)
- `styles.css` - self-hosted fonts, visual tokens, stage scene, settings, player and controls styling
- `app.js` - launcher glue: stage rendering, live announcements, game actions, Settings page wiring, and Controls/Test Pad integration
- `stage-view.js` - typographic sentence stage with a vertical previous/active/next wheel, scene crossfades, monitor artwork, and pointer/wheel gestures
- `player.js` - platform-aware EmulatorJS bootstrap/player lifecycle (core and ROM URL resolution, pre-game setup sheet launch, config-driven EJS defaults, loading and in-game reference card)
- `player-art.js`, `player-art-core.cjs` - platform side-art registry, asset resolver, responsive `<picture>` layer mounted inside EmulatorJS's `#game` container (so it survives fullscreen), and appearance integration helpers
- `assets/player-art/` - generated original SVG wing artwork for all 20 platforms in desktop, compact landscape, and portrait layout variants
- `input-setup.js` - pre-game/settings setup sheet UI (count → per-player methods → ready, keyboard/controller/trackball/touch icons, focus trap, keyboard/gamepad navigation, reduced-motion aware)
- `catalog.js` - loads `platforms.json`, the `catalog.index.json` manifest, and per-platform catalog chunks lazily (legacy `catalog.json` / dev fallback to `sources.allowlist.json`), normalizes entries, registry lookup/filter
- `platforms.json` - platform registry data for Arcade/MAME, NES, SNES, Sega Mega Drive/Genesis, Commodore 64, DOS, ScummVM, Game Boy/GBC/GBA, Master System, Game Gear, PC Engine, Neo Geo Pocket, WonderSwan, Atari 2600/5200/7800/Lynx, Virtual Boy, and ColecoVision
- `platform-registry.cjs` - validates platform definitions, aliases, allowed cores, ROM extensions, and local ROM directories
- `menu-model.js` - builds Platform → Letter → Game menus and the cross-platform search index
- `menu-store.js` - persists menu path/selection in `localStorage`
- `favorites.js` - IndexedDB local ROM cache for favorites (metadata + Blob storage), download progress, persistent-storage request
- `menu-controller.js` - menu navigation state (move/hop/open/back/search/restore)
- `menu-input.js` - keyboard/gamepad input router (held-key repeat, deadzone, edge detection, TV remote keycodes)
- `device.cjs` - platform/capability detection (PC, phone/tablet, Steam Deck, webOS/Tizen/Fire TV/Android TV), gamepad family/mapping checks, safe pad selection, trackball auto-enable rule, and device hints
- `touch-controls.cjs` - per-game EmulatorJS virtual gamepad (touch) layouts
- `assets/fonts/` - self-hosted **Anybody Variable**, **Instrument Sans Variable** (UI/body), and **JetBrains Mono Variable** Latin subsets with their SIL Open Font License files
- `assets/arcade-hero.webp`, `assets/arcade-hero-960.webp` - landing-stage arcade photograph (Moo Lens on Pexels; see credits below)
- `assets/logos/` - transparent platform logo SVGs for all 21 catalog platforms (MAME, NES, SNES, Sega Mega Drive/Genesis, Commodore 64, DOS, Game Boy/GBC/GBA, Master System, Game Gear, PC Engine/TurboGrafx-16, Neo Geo Pocket, WonderSwan, Atari 2600/5200/7800/Lynx, Virtual Boy, ColecoVision, and ScummVM), sourced from Wikimedia Commons and the ScummVM project (see credits below); several wordmark colors were adjusted for the dark stage; all platform names and logos are trademarks of their respective owners
- `scripts/test-stage-view.mjs` - unit tests for sentence/platform/meta helpers and artwork selection
- `controls.cjs`, `game-controls-core.cjs`, `game-controls.js` - per-player EJS control layout generation, mapping classes, touch layouts, and MAME how-to-play metadata/card
- `input-setup-core.cjs` - pre-game player count/input-method setup data, availability validation, persistence, legacy migration, and launch config builder (no DOM dependencies)
- `scripts/test-input-setup-core.mjs`, `scripts/test-input-setup-ui.mjs` - Node tests for setup logic, reconciliation, persistence, view model/rendering, and static no-scroll/legacy-path guarantees
- `sources.allowlist.json` - small, auditable legal allowlist/config used by build script
- `sources/platform-sources.json` - committed source config for non-MAME platforms (Hugging Face filename lists, TOSEC TSV, Internet Archive zip-view list, and libretro-thumbnails artwork repo/map config)
- `sources/roms/` - committed metadata-only filename/TSV lists (`hf-nes.txt`, `hf-snes.txt`, `hf-megadrive.txt`, `tosec-c64.tsv`, `ia-scummvm.tsv`, plus the DOS/Game Boy/console lists such as `hf-dos.txt`, `hf-dos2.txt`, `hf-gameboy.txt`, `hf-gameboy-color.txt`, `hf-gba.txt`, `hf-sms.txt`, `hf-gamegear.txt`, `hf-pce.txt`, `hf-ngp.txt`, `hf-ngpc.txt`, `hf-wonderswan.txt`, `hf-wonderswan-color.txt`, `hf-atari2600.txt`, `hf-atari5200.txt`, `hf-atari7800.txt`, `hf-atarilynx.txt`, `hf-virtualboy.txt`, `hf-coleco.txt`)
- `sources/thumbnails/` - committed per-platform thumbnail maps (`nes.tsv`, `snes.tsv`, `sega-md.tsv`, `c64.tsv`, `scummvm.tsv`, plus one TSV per new platform/source) linking `romFileName` to libretro-thumbnails snapshot/title/boxart filenames
- `scripts/lib/rom-sources.mjs`, `scripts/lib/thumbnails.mjs` - pure helpers for HF/TOSEC/archive-zip list parsing, slugification, letter buckets, and thumbnail name normalization/matching
- `scripts/harvest-hf.mjs`, `scripts/harvest-tosec.mjs`, `scripts/harvest-ia-zip.mjs`, `scripts/harvest-thumbnails.mjs` - metadata-only harvest scripts that regenerate `sources/roms/*` lists and `sources/thumbnails/*` maps (no ROM or image downloads; `--dir .` targets a dataset root such as `luistiagos/gameboy`)
- `scripts/build-catalog.mjs` - validates platforms/allowlist/platform sources, optionally traces HF metadata, emits `catalog.json` (default platform), `catalogs/*.json` chunks, `catalog.index.json` manifest, and `catalog.trace.json`
- `catalog.json`, `catalogs/*.json`, `catalog.index.json`, and `catalog.trace.json` - generated catalog metadata/chunks/manifest (publishable; no ROMs)
- `data/game-controls.json`, `data/game-controls-overrides.json` - MAME control metadata and curated overrides
- `scripts/test-*.mjs` - Node test suites for controls, device detection, touch controls, platform registry, ROM-source parsing, catalog build/loader/data integrity, menu model/store/controller/input, non-arcade player resolution, and the sentence stage view (run with `npm test`)
- `scripts/test-rom-sources.mjs`, `scripts/test-catalog-data.mjs`, `scripts/test-thumbnails.mjs` - Node tests for harvest/parsing/matching helpers and committed manifest/chunk/URL/letter/artwork data integrity (`test:rom-sources`, `test:catalog-data`, `test:thumbnails`)
- `scripts/test-player-nonarcade.mjs` - Node tests for non-arcade EmulatorJS core/ROM URL resolution and player behavior (`test:player-nonarcade`)
- `scripts/build-player-art.mjs` - deterministic generator for the self-contained platform wing SVGs (`npm run build:player-art`)
- `scripts/test-player-art-core.mjs`, `scripts/test-player-art-ui.mjs` - Node tests for the platform art registry/aliases/viewport media mapping, generated asset integrity, and static player/settings/CSS integration (`test:player-art-core`, `test:player-art-ui`)
- `scripts/qa/browser-qa.mjs`, `scripts/qa/cdp.mjs` - optional headless-Chrome browser QA suite (desktop, phone touch, TV remote, Steam Deck, trackball setup, Controller test, player side art across desktop/landscape/portrait; run with `npm run test:browser`)
- `.github/workflows/catalog.yml` - catalog rebuild Action (push triggers + manual dispatch)
- `.github/workflows/preview.yml` - PR preview Action: runs `npm test`, publishes the PR site to `preview/pr-<number>/` on the `gh-pages` branch, comments the preview URL on the PR, and removes it when the PR closes
- `.github/workflows/pages.yml` - production Pages publish Action: syncs the main site to the `gh-pages` root (keeping `preview/` directories)
- `gh-pages` branch - GitHub Pages source: production site at the root, per-PR previews under `preview/pr-<number>/`
- `sw.js`, `manifest.webmanifest` - PWA/service-worker assets; the service worker adds cross-origin isolation headers (COOP/COEP `credentialless`) to same-origin responses so threaded cores (DOSBox Pure, ScummVM) can use SharedArrayBuffer/wasm threads on static hosts

## Build the catalog

Requires Node.js 18+ (for built-in `fetch`).

```bash
npm run build:catalog
# outputs:
#   catalog.json          # default platform (mame) chunk
#   catalogs/*.json       # per-platform chunks (nes, snes, sega-md, c64, dos, gb, gbc, gba, sms, gg, pce, ngp, ws, atari-*, virtual-boy, coleco, scummvm)
#   catalog.index.json    # manifest (schemaVersion 3)
#   catalog.trace.json
```

`catalog.json` contains the default platform (MAME) and is loaded at startup along with `catalog.index.json`; every other platform is written to a compact `catalogs/<platform>.json` chunk (schema version 2) listed by the manifest with its `count`, `file`, and `letters` bucket counts. Manifest `count` values drive platform placeholders/counts before a chunk loads; `letters` data is present for indexing/future use. Source lists in `sources/roms/` and thumbnail maps in `sources/thumbnails/` are committed so catalog builds are offline and reproducible. When a thumbnail map matches an entry, the builder fills `image` (snapshot, falling back to title/boxart) and `imageTitle` (title screen, falling back to boxart/snapshot) with `raw.githubusercontent.com/libretro-thumbnails/...` URLs; unmatched entries keep the stage hero fallback.

Optional remote source check (HEAD-checks each unique `sourceUrl` once; 404/410 drop an entry, while 429/5xx/network errors keep it):

```bash
npm run build:catalog:check
```

Optional HF metadata trace (discovery only, not auto-published):

```bash
node scripts/build-catalog.mjs --out catalog.json --trace catalog.trace.json --scan-hf
```

Other CLI flags: `--platforms <path>`, `--allowlist <path>`, `--platform-sources <path>` (default `sources/platform-sources.json`), `--catalog-index <path>` (default `catalog.index.json`), `--catalogs-dir <dir>` (default `catalogs`), `--out <path>`, and `--trace <path>`.

### Source lists and harvesting

Committed platform source lists are metadata-only filename catalogs; build-time expansion reads them without network access. Regenerate them with the metadata-only harvest scripts:

```bash
node scripts/harvest-hf.mjs --dataset luistiagos/roms --dir nes --extensions .nes --out sources/roms/hf-nes.txt
node scripts/harvest-hf.mjs --dataset luistiagos/roms --dir snes --extensions .sfc,.smc,.zip --out sources/roms/hf-snes.txt
node scripts/harvest-hf.mjs --dataset luistiagos/roms --dir megadrive --extensions .md,.gen,.bin,.zip --out sources/roms/hf-megadrive.txt
node scripts/harvest-hf.mjs --dataset luistiagos/roms --dir dos --extensions .zip --out sources/roms/hf-dos.txt
node scripts/harvest-hf.mjs --dataset luistiagos/roms --dir dos2 --extensions .zip --out sources/roms/hf-dos2.txt
node scripts/harvest-hf.mjs --dataset luistiagos/gameboy --dir . --extensions .gb --out sources/roms/hf-gameboy.txt
node scripts/harvest-hf.mjs --dataset luistiagos/gbc --dir . --extensions .gbc --out sources/roms/hf-gameboy-color.txt
node scripts/harvest-hf.mjs --dataset luistiagos/gba --dir . --extensions .gba --out sources/roms/hf-gba.txt
# Additional luistiagos/roms dirs follow the same form:
#   SegaMasterSystem .sms, GameGear .gg, pcengine .pce, ngp .ngp, ngpc .ngc,
#   wswan .ws, wswnc .wsc, "Atari - 2600" .a26,.bin, "Atari - 5200" .a52,
#   "Atari 7800" .a78, "Atari Lynx" .lnx,.bin, "Virtual Boy" .vb, ColecoVision .col
# Optional captured listing: fetch the archive.org zip view with ?limit=10 first
# (without ?limit=10 archive.org returns only 323 rows), then pass it with --html:
# https://archive.org/download/Commodore_C64_TOSEC_2012_04_23/Commodore_C64_TOSEC_2012_04_23.zip/?limit=10
node scripts/harvest-tosec.mjs --html <listing.html> --out sources/roms/tosec-c64.tsv
# or let the script fetch the ?limit=10 archive.org listing directly (omit --html):
node scripts/harvest-tosec.mjs --out sources/roms/tosec-c64.tsv
# ScummVM: archive.org zip-view listing (The Complete ScummVM Collection v2.0)
node scripts/harvest-ia-zip.mjs --folder Working --out sources/roms/ia-scummvm.tsv
```

For `--html <listing.html>`, capture the listing from the archive.org zip-view URL with `?limit=10` (without that query parameter archive.org returns only 323 rows); `--html` reads that saved file. Omitting `--html` lets the script fetch the same `?limit=10` URL directly. `harvest-ia-zip.mjs` writes `zipPath`, derived `title`, and uncompressed byte size from the listing's rows; if archive.org's zip view is temporarily unavailable, pass a saved listing with `--html`.

Thumbnail maps are regenerated from the configured libretro-thumbnails repositories using GitHub tree listings (falling back to a blob-less sparse git clone for large repos such as Commodore 64). No image files are downloaded; only image filenames are matched and stored:

```bash
node scripts/harvest-thumbnails.mjs                # all platforms with thumbnails config
node scripts/harvest-thumbnails.mjs --platform nes # one platform
```

The build script:

1. Reads `platforms.json` (override with `--platforms <path>`) and validates it through `platform-registry.cjs`. Invalid or unreadable platform registries fail the build.
2. Reads `sources.allowlist.json` (override with `--allowlist <path>`) and expands `sources/platform-sources.json` (override with `--platform-sources <path>`): Hugging Face filename lists, TOSEC TSV rows, and archive-zip TSV rows become per-platform entries with stable collision-safe IDs. Malformed source configs/lines are skipped with trace errors; `archive-zip` sources may set `folder` to require entries inside that archive folder, and rows outside it or at or above 2 GiB are skipped with `archive_zip_outside_folder` / `archive_zip_too_large` trace records.
3. Resolves each entry's platform (canonical ID + aliases) and core (`raw.core` or the platform default), and validates ROM extensions against the platform's `romExtensions`. Entries with an unknown platform, disallowed core, or bad extension are skipped with trace errors.
4. Validates schema and legal/status fields.
5. Emits only **verified legal** entries to `catalog.json` (default platform, schema version 2), `catalogs/<platform>.json` chunks (schema version 2), and `catalog.index.json` manifest (schemaVersion 3), deduplicated by `gameKey` (`<platform>:<id>`).
6. With `--check-remote`, HEAD-checks each unique `sourceUrl` once (URL-level dedupe) on a best-effort basis: only 404/410 drop entries; 429/5xx/network errors are recorded and kept.
7. Optionally scans Hugging Face dataset metadata (`--scan-hf`) and records discovered candidates in trace only.
8. Writes a trace report (counts, skipped reasons, remote checks, source paths, per-platform counts, output file map, scan summary).

## GitHub Action

Workflow: `.github/workflows/catalog.yml` ("Scan & update catalog").

- Runs automatically on pushes touching `sources.allowlist.json`, `sources/platform-sources.json`, `sources/roms/**`, `sources/thumbnails/**`, `platforms.json`, `platform-registry.cjs`, `scripts/build-catalog.mjs`, `scripts/lib/**`, `scripts/harvest-*.mjs`, or the workflow file (automatic rebuilds skip remote HEAD checks to avoid rate limits).
- Can also be triggered manually from GitHub Actions (`workflow_dispatch`) with inputs `check_remote` and `scan_hf`.
- Builds the default catalog, per-platform chunks, and manifest; uploads artifact files `catalog.json`, `catalog.trace.json`, `catalog.index.json`, and `catalogs/*.json`; and commits updated `catalog.json`/`catalog.trace.json` plus `catalog.index.json`/`catalogs/` back to the repo if changed.

## PR previews and Pages deployment

GitHub Pages is served from the `gh-pages` branch (production at the root, previews under `preview/pr-<number>/`). `.nojekyll` disables Jekyll processing.

- **PR previews** (`.github/workflows/preview.yml`, "Deploy PR preview"): on `pull_request` opened/synchronize/reopened, the workflow runs `npm test`, builds the static site, pushes it to `preview/pr-<number>/` on `gh-pages`, and posts/updates a preview comment on the PR with the URL `https://gnuton.github.io/wwmm/preview/pr-<number>/`. On `pull_request` closed, the preview directory and comment are removed. Previews are only published for PRs from branches in this repository (fork PRs still run tests but cannot write to `gh-pages`).
- **Production** (`.github/workflows/pages.yml`, "Deploy to GitHub Pages"): on pushes to `main`, completed "Scan & update catalog" runs for `main`, or manual dispatch, the main site is synced to the `gh-pages` root while preserving `preview/` directories.
- Both workflows share the `gh-pages-publish` concurrency group and retry on push races; the `gh-pages` branch is the single source of truth for deployed files.
- All site assets use relative paths, so previews work under the `/wwmm/preview/pr-<number>/` subpath. Previews share the same origin as production (`gnuton.github.io`), so `localStorage` and IndexedDB (menu path, appearance, input setup, favorites) are shared between production and preview paths; use a separate browser profile if you need isolated preview storage. Each preview registers its own service worker under its narrower `/wwmm/preview/pr-<number>/` scope, while the production service worker scope `/wwmm/` can initially control preview pages until that happens.

## Run locally

Serve the folder over HTTP (catalog fetch does not work reliably from `file://`):

```bash
python3 -m http.server 8000
# then open http://localhost:8000/
```

For dev convenience, the app prefers `catalog.index.json` + chunks, then falls back to legacy `catalog.json`, and finally to `sources.allowlist.json` if catalog files are missing.

## Using the app

### Browsing and controls

The stage has three levels: Platform → Letter (`#` plus A–Z, only non-empty) → Game. The sentence grows with each choice; completed tokens remain clickable as breadcrumbs, and the active token is the hero. Previous and next options appear as smaller, muted plain-text labels above and below the active sentence, wrapping circularly around the list; short lists hide duplicate neighbour slots. On desktop the wheel adaptively fits 5–10 neighbours on each side in the available vertical space (farthest items are smaller and dimmer by distance), while mobile/compact layouts keep one neighbour each side; side lists clip their sliding tracks. Moving selection slides the neighbour tracks by one row and grows the incoming neighbour into the hero size while shrinking the outgoing active value into the opposite nearest slot (a vertical FLIP scale/translate transition); wrapped active titles collapse or expand their line clipping and crossfade through a single-line neighbour layer instead of snapping between layouts, with the wheel height tweened whenever the line count or capacity changes. Platform choices share one stable wheel size and wide platform logos shrink to fit beside “Let's play” so scrolling platforms never changes the sentence typography or row height. Wheel drags suppress CSS transitions and the active-token CSS entrance animation so scrub previews follow the pointer without lag or an end-of-motion snap. There are no boxed wheel items, separate rails, duplicate title reels, or preview cards; wheel, Up/Down, D-pad vertical, vertical drag (anywhere on the wheel, including neighbour rows), or clicking/tapping a neighbour changes selection, while horizontal gestures hop instead of scrolling horizontally. Neighbour rows truncate with an ellipsis while keeping the full name in `title`/`aria-label`. Selecting a game crossfades the background to its title artwork and shows an in-game monitor, metadata, **Play**, and **Pick ROM file…**. Category selections hide the game actions.

The **Settings** view (top-right `Settings`) contains **Players & inputs** (saved count, methods, and keyboard layout with an **Edit setup** button), a keyboard layout reference, appearance switches (reduce motion, background motion, CRT texture, side art), the live controller test pad, install-app action, and credits/legal notes. Settings open as a full page from the launcher and as an overlay above a running game from the player HUD.

Launcher controls (mouse, touch, keyboard, and gamepad):

| Action | Keyboard | Gamepad | Pointer / touch |
| --- | --- | --- | --- |
| Move circularly | Up/Down or W/S (hold repeats) | D-pad / left stick vertical | Mouse wheel, drag/swipe vertically |
| Hop | Left/Right or A/D (hold repeats) | D-pad / left stick horizontal | Swipe horizontally |
| Open / play | Enter or Space | A or Start | Click the active token, a previous/next neighbour, or **Play** |
| Back | Esc or Backspace | B | Click a completed token in the sentence |
| Focus search | F1 or `/` | RB (right bumper) | Click the search field |

- On a game, hop jumps to the first game in the previous/next non-empty letter and syncs the parent letter (no-op if the platform has only one letter). On platform, letter, and search levels, hop pages through items.
- Selecting a game crossfades the background and shows its in-game screenshot in the monitor. Game data is read from the catalog; missing optional metadata is omitted cleanly.
- Launching a game opens the fixed **Player setup** sheet before any emulator or ROM loads:
  1. First launch / no saved setup: choose player count (1–4, capped by the game's supported maximum).
  2. Choose each player's input method (Controller, Keyboard, Mouse / trackball, Touchscreen). Unavailable methods are disabled with a visible reason; keyboard players can pick one of the three primary layouts (Arrows + JKL, WASD + JKL, Arrows + ZXC). Choosing a method auto-advances to the next unanswered player. Warnings such as no controller awake do not block start.
  3. **Ready to play** summarizes each player's method, key/control detail, and resolved keyboard/companion layout. **Start game** loads EmulatorJS and the ROM; **Edit setup** returns to player methods and saves any completed edit.
- **ScummVM** games are point-and-click adventure titles, so they skip the arcade setup sheet and start straight away with the core's mouse/keyboard defaults and mouse lock enabled (after the one-time cross-origin-isolation reload on first use, press Play again). Their **How to play** card lists ScummVM-specific guidance instead of arcade controls.
- Saved setup is reused on later launches when valid. If a saved method is unavailable for the current game, the sheet opens on that player so you can pick another — it never silently substitutes a method. If the game supports fewer players, the launch is capped for that game without overwriting the saved setup.
- **Cancel**, **Back** / **Esc** (or TV remote Back) during launch returns to the library and never loads the emulator. In Settings, editing the saved setup saves and closes the sheet; **Esc** cancels without saving.
- The current path and per-level selections are saved in `localStorage`. Reloading, or returning after a launched game, restores the last selected path/game.
- Opening Settings blocks launcher keyboard/gamepad input until it is closed. **Esc** or the back control closes Settings and restores focus.

### Player side art

While a game is running, original platform-specific artwork frames the emulator screen. The art layer lives inside EmulatorJS's `#game` container behind the canvas, so it keeps working in fullscreen and never intercepts pointer input. Only the canvas box is inset and the EmulatorJS container background is made transparent while art is visible, preserving EmulatorJS's `object-fit: contain` aspect ratio, HUD, and touch virtual gamepad; EmulatorJS's right-click menu is re-anchored to the pointer so it still opens under the cursor over the inset canvas.

- **Responsive variants**: desktop/wide layouts use the `desktop` wings; compact landscape layouts use `landscape`; tall/portrait layouts (aspect ≤ 5:4) use narrow `portrait` strips. Two `<picture>` elements (one per wing) select the matching SVG from the same variant set, keeping logos and labels readable on both sides. Wing widths account for horizontal safe-area insets, and each SVG keeps its essential art inside a central safe band for the corresponding wing widths.
- **Platform-aware**: every platform in `platforms.json` has its own wings in `assets/player-art/<platform-id>/` using the platform logo, palette, label, and motif. Unknown platform ids hide the art cleanly; if a wing image fails to load, the layer unmounts and the canvas returns to full width.
- **Appearance toggle**: **Settings → Appearance → Side art** (on by default) is saved with the other appearance preferences and applies live even from Settings over a running game. Turning it off hides the art and restores the full-width canvas.

### Search

Typing in the search box searches across all platforms (title, developer/manufacturer, year, ID/gameKey, tags, and platform names), ranked by title match. Search returns up to the first 250 ranked matches; when more match, the UI reports `N of total results` (for example `250 of 15994 results`) in the result count and live announcement. Use Up/Down (or gamepad) to move through results and Enter/A to launch the selected game.

- **Esc** (or gamepad B) clears the query and returns focus to the stage, restoring the prior menu and its selection. The next Esc backs out of the restored menu.
- Launching from search — Enter/A, or **Play** / **Pick ROM file…** — also clears the search and navigates the menu to that game's real Platform → Letter → Game path, so returning to the library restores that path rather than the search view.

### Favorites (local ROM cache)

Select a game and press **Favorite** next to **Play** to keep its ROM locally in the browser:

- The app downloads the ROM from the configured `romUrl` (or copies it from the platform's `localDirs`) with progress shown in the button and status note. If no source can be fetched, it opens the file picker and stores the chosen local file as the favorite.
- The ROM Blob and metadata are stored in **IndexedDB** on this device. The button switches to **★ Saved locally**, and **Play** uses that saved copy before trying the web source or local folder.
- When at least one favorite exists, a **Favorites** entry appears at the top of the platform menu with a single wheel of saved games. It updates immediately as favorites are added or removed.
- Pressing **Saved locally** again deletes the favorite and its stored ROM. Browser storage persistence is requested on first save, but clearing site data or storage pressure can still remove favorites; quota errors are reported in the status line.
- Favorites only cache the ROM. EmulatorJS and its cores still load from the CDN, so fully offline play additionally needs those assets cached by the browser.

### Local ROMs and launch order

1. If the selected entry is a **Favorite** with a saved ROM, **Play** loads the local IndexedDB copy first.
2. If the selected entry has a configured remote `romUrl` (most current MAME entries), **Play** tries that web source next. There is no automatic local-directory probe in that case; if the remote load fails, use **Pick ROM file…**.
3. If the entry has no remote URL (local-only entries), the app probes the platform's `localDirs` in order using `HEAD` (falling back to a ranged `GET` if the server rejects `HEAD`). For MAME that is `./roms/<romFileName>` then `./roms/mame/<romFileName>`; non-MAME platforms probe whatever `localDirs` lists, e.g. `./roms/nes/<romFileName>` for `localDirs: ["roms/nes"]`.
4. **Pick ROM file…** always lets you supply a local ROM file for the selected game (the file picker's `accept` filter comes from the platform's `romExtensions`).
5. Missing optional local ROMs produce 404/`HEAD` probe messages in the browser console; that noise is expected.

Local ROM files are gitignored (`/roms/` in `.gitignore`) and no ROMs are bundled. Example layout:

```text
roms/
  sf2ce.zip        # MAME: ./roms/<file>
  mame/
    mvsc2.zip      # MAME: ./roms/mame/<file>
  nes/
    contra.nes     # non-arcade example: ./roms/nes/<file> (configured in platforms.json)
  scummvm/
    monkey-island.zip  # ScummVM: one zip per game (files flat or one wrapper folder)
```

## ScummVM

The **ScummVM** platform holds one zip per game and uses the community ScummVM libretro core built for EmulatorJS ([TRusselo/scummvm-wasm](https://github.com/TRusselo/scummvm-wasm), not part of EmulatorJS's CDN). The catalog comes from `The_Complete_ScummVM_Collection_v2` on Internet Archive: The committed `sources/roms/ia-scummvm.tsv` lists all 435 zips in that item's `Working/` folder; the builder emits the 431 below the 2 GiB remote-archive limit (Gabriel Knight 2, both Riven releases, and Zork: Grand Inquisitor are skipped) with archive.org zip-view URLs and libretro-thumbnails artwork where matched.

- **Core hosting**: `player.js` loads EmulatorJS 4.2.3's runtime, the ScummVM wasm core, its report, and the per-engine data files from a self-hosted `data/` tree under `https://gnuton.github.io/wwmm/scummvm-core/data/`, stored in the `gh-pages` branch's `scummvm-core/` directory and preserved by the Pages deploy workflow (the service worker excludes that path from its own cache). Override the base URL with `window.WWWMAME_SCUMMVM_DATA_URL` before launch when self-hosting the tree elsewhere. The core was built from [TRusselo/scummvm-wasm](https://github.com/TRusselo/scummvm-wasm) commit `e7214c3257c60705f984d2328789b26d4fb49057` (submodules `scummvm-core` `54c585c4a988820ff1649fb404db7d6c0f618c2f` and `retroarch` `08b9892b59a1ff94790e856bb8e9a86468374922`) with Emscripten 6.0.8 and a JSPI link (`-sASYNCIFY=2`, `-O1`) instead of Binaryen Asyncify; it requires WebAssembly JSPI support (Chrome/Edge 137+, Firefox 153+, Safari 27+). The `.data` core is ~17 MB and engine-data files are fetched on demand next to it.
- **Cross-origin isolation**: the core uses real pthreads, so the first ScummVM launch registers the service worker and reloads the page once to obtain `COOP`/`COEP credentialless` headers, exactly like DOSBox Pure. Press Play again after that one-time reload; subsequent launches start directly. A secure context (HTTPS or localhost) is required.
- **Game archives**: one `.zip` (or `.scm`) per game, with the game's files flat at the zip root or inside a single wrapper folder. Multi-disc games must be merged into one zip using ScummVM's per-engine disc naming; `.scummvm` hook files, if used, must be the first entry in the zip. Archives under 2 GiB zipped and under 4 GiB unpacked are advisable because EmulatorJS extracts them in memory.
- **Input and saves**: the arcade Players & inputs setup is bypassed; the core defaults to mouse, keyboard, and gamepad input with mouse lock enabled. In-game ScummVM saves live in browser storage and EmulatorJS's save/load state buttons work; rewind is not supported. Desktop mouse/trackpad play is the primary tested path; touch devices need separate pointer-input validation. Newer browsers with JSPI are required (older TV browsers without JSPI cannot run this core); the EmulatorJS runtime and data tree are served from `gnuton.github.io` for this deployment, with the `WWWMAME_SCUMMVM_DATA_URL` override for forks/self-hosting.
- **Artwork**: matched from `libretro-thumbnails/ScummVM` (`Named_Snaps`, `Named_Titles`, `Named_Boxarts`); unmatched titles fall back to the stage hero image.

## Players & inputs

The **Players & inputs** panel at the top of Settings → Controls shows the saved default player setup and opens the same setup sheet used at launch (**Edit setup**).

- Saved setup lives in `localStorage` under `wwwmame.inputSetup.v1` and includes player count, each player's method, and the primary keyboard layout. Settings mode runs count → methods → **Save setup** and closes; launch mode continues to the **Ready to play** summary.
- Keyboard layouts: Arrows + JKL (default), WASD + JKL, and Arrows + ZXC. A second keyboard player automatically receives a non-overlapping companion layout; the Methods note identifies primary vs companion seat. Mouse / trackball uses F1–F6 as reserved keyboard fallback keys.
- The **Controls** reference previews the saved keyboard layout (including companion/fallback layout keys); press keys to test mapped keys. Keyboard labels assume US QWERTY. The in-game player HUD **Controls** button opens Settings as an overlay above the game and pauses play while it is open.
- If saving setup is blocked (storage unavailable/full), launch continues with a visible "using it for this launch only" warning; Settings keeps the sheet open with a session-only error instead of closing silently.
- **Test Pad** stays in Settings as an inline live readout.
- In-game EmulatorJS remaps are stored per game and override the saved defaults for that game. **Reset in-game remaps** in Controller test restores the saved setup defaults. Per-game remaps load after defaults, so an existing remap still wins.
- Old single-preset keys (`wwwmame.controlPreset`) and the `wwwmame.mouseTrackball.v1` Auto/On/Off preference are no longer used for launching; if present they are read once via `input-setup-core.cjs` only to seed the keyboard layout for first-time setup. Saving a setup writes only `wwwmame.inputSetup.v1`.
- These saved defaults and the MAME how-to-play metadata below are arcade/MAME-oriented. Launcher navigation controls are listed in **Using the app** above. Non-arcade platforms (NES, SNES, Sega Mega Drive/Genesis, Commodore 64, DOS, ScummVM) resolve and launch through their configured EmulatorJS core and ROMs; ScummVM skips the arcade setup sheet, while platform-specific in-game controller UX and control metadata for the other platforms remain a separate follow-up.

## Devices, controllers & touch

wwwmame detects the platform and input capabilities at runtime (PC, phone/tablet, Steam Deck, webOS/Tizen/Fire TV/Android TV) and adapts hints, controller labels, touch controls, and per-player mouse/trackball availability. The **This device** panel in Settings → Controls shows the detected platform, the connected gamepad, and device-specific tips.

### PC (Chrome, Edge, Firefox, Safari)

- **Press any button on a gamepad to activate it.** Browsers hide idle controllers from `navigator.getGamepads()` until a button or stick is used; this is a browser privacy rule, not a bug.
- Controllers should report the W3C **standard** button layout. View/Select (button 8) is **Coin**, Menu/Start (button 9) is **Start**, face/shoulder buttons are arcade actions, and the D-pad/left stick move.
- **Insert a coin first, then press Start.** Most arcade games ignore Start until a coin is in; the How-to-play card and coin hint show this order.
- **Non-standard pads** (8BitDo in Switch/D-input mode, generic USB HID pads, Switch Pro) are flagged in Settings → Controller test. Switch the pad to X-input mode or remap in the EmulatorJS in-game controls menu.
- In-game remaps are saved per game by EmulatorJS. **Reset in-game remaps** in Controller test clears the saved EmulatorJS control remaps for the selected/active game while keeping its other EmulatorJS settings (options/cheats) and restoring your saved **Players & inputs** defaults; the EmulatorJS controls menu also has a Reset action.
- Chrome/Edge have the strongest gamepad support (events + rumble). Firefox works but has no rumble. Safari supports gamepad events from 16+ and rumble from 16.4+; older Safari is poll-only.

### Steam Deck

- The built-in controls appear to browsers as a virtual Xbox 360 pad (`28de:11ff`, standard mapping), so the default mapping is already correct: View = Coin, Menu = Start.
- **Desktop mode "lizard mode"**: hold **Menu (≡) for ~2 seconds** to switch the built-in controls to gamepad mode; otherwise the D-pad sends arrow keys and the browser sees no gamepad.
- **Flatpak browsers** need udev access to see controllers:
  `flatpak --user override --filesystem=/run/udev:ro com.google.Chrome` (same for Edge; Firefox fixed this in v158).
- **Trackpads**: the right trackpad acts as the mouse/trackball (enable Steam Input's Trackball Mode for spin physics); the left trackpad scrolls the launcher.
- **Gaming Mode**: add your browser as a non-Steam game with kiosk flags (the EmulatorJS docs suggest `--kiosk --window-size=1024,640 --force-device-scale-factor=1.25`) and use the **Gamepad with Mouse Trackpad** Steam Input template. Launch from the Steam shortcut so the template applies; disabling the Steam overlay for that shortcut avoids input interception. STEAM+X opens the on-screen keyboard.
- The Steam/QAM and grip buttons are not exposed to browsers; use the in-app Back/Library button to exit a game.

### Phone & tablet (touch)

- On touch-capable devices (coarse pointer, no mouse), touchscreen controls are available to Player 1 in **Players & inputs** only when a usable per-game touch preset is available, and layouts are matched per game from the game's control metadata: D-pad + 0–4 buttons (e.g. Pac-Man, 1942), a 6-button fighter layout (Street Fighter), or an analog stick/zone layout for trackball/spinner/paddle games. On-screen **Coin** and **Start** are always included when touch is selected. If Player 1 uses another method (for example a gamepad), hints and coin/start text reflect that method rather than claiming on-screen controls are active.
- Pairing a gamepad still works; gamepad warnings are non-blocking during setup.
- The How-to-play/loading card names the active touch layout only when touch is enabled. The EmulatorJS menu bar button is hidden on touch to avoid the empty-zone menu bug.
- On touch/small screens the in-game HUD collapses into a small top-right menu button so the game stays unobstructed; tap it for Library, Game Controls, Test Pad, Controls, and Fullscreen (hidden when the browser has no element fullscreen support). Tapping outside the menu or pressing Esc / a TV remote Back button closes it.

### TV browsers

- **LG webOS 5+** (Chromium 68+) and **Samsung Tizen 5.5+** (Chromium 69+) support WebAssembly and the Gamepad API; earlier webOS 4 lacks WASM. TV SoCs are slow, so loading takes longer and heavy titles may struggle.
- **TV remote**: D-pad navigates the launcher, OK/Enter selects, Back returns. webOS/Tizen back key codes (461 / 10009) and legacy Orsay Enter (29443) are handled.
- **Fire TV**: use Firefox for Fire TV for gamepad support (Silk has limited gamepad support).
- **Android TV / Google TV**: WebView-based TV browsers do not expose gamepads; install/sideload Chrome for gamepad support.
- webOS can expose a "Virtual Smart Remote" as a gamepad; wwwmame ignores it and prefers a real standard-mapped controller. If the wrong device is used in-game, pick the controller in EmulatorJS Settings → Control Settings → Connected Gamepad.

### Mouse / trackball (arcade)

- **Mouse / trackball** is a per-player input method chosen in **Players & inputs** (or in the pre-game setup sheet). The old Settings Auto/On/Off selector was removed so there is one source of truth for launch inputs.
- It is available for pointer-control games (trackball, dial, paddle, pedal, or mouse class) when a fine pointer (mouse/trackpad) is present, and only one player may use it. Otherwise it is disabled with a visible reason.
- When a player uses it, wwwmame configures FBNeo's mouse device for that player's port (`controller-port-device-pN = 773`, `lockMouse = enabled`), reserves F1–F6 keyboard fallback keys, and loads EmulatorJS from its nightly CDN, which has the mouse pipeline. Click the game screen to capture the mouse; press **Esc** to release.
- Changes save as part of player setup and apply on the next launch. The loading/in-game How-to-play card shows a capture hint when trackball mode is active.

### Controller test (Settings → Controller test)

- Shows the connected gamepad's id, mapping type, family layout, button/axis counts, all 17 standard buttons (with analog value meters), both sticks (4 axes), D-pad, and Coin/Start.
- Flags non-standard mappings and virtual-remote devices with actionable advice, and lists device-specific tips (Steam Deck gamepad-mode toggle, Flatpak udev override, TV remote behavior).
- Includes a guarded **Test rumble** action (Chrome/Edge, Safari 16.4+) and **Reset in-game remaps** for the selected/active game.

## Game controls card

After setup, while the emulator/ROM loads and from the in-game HUD **Game Controls** button, a "How to play" card derives the displayed action/movement keys from the actual per-player launch controls (`EJS_defaultControls` + the active launch config): keyboard layouts show their real keys, trackball shows F1–F6 fallback keys, and gamepad/touch players show pad/on-screen bindings without cleared keyboard gameplay keys. It renders only the buttons the game actually uses, labels bindings as KEY and/or PAD, lists mixed launch player setups, and places the direction keys around the joystick or directional pad. Press a mapped key or gamepad button to see the arcade button press and the joystick move. The pre-game gate is the separate no-scroll **Player setup** sheet.

- Control metadata is loaded from `data/game-controls.json` (MAME-derived, committed) and merged with `data/game-controls-overrides.json` (hand-authored labels/layouts).
- The committed catalog covers all 1,646 current MAME catalog IDs: MAME 0.285 `-listxml` supplies counts/types for 1,644, with curated fallbacks for the two sets MAME does not include (`donight`, `jojobane`). Sixteen hand-authored overrides add labels/layouts and win over the MAME data.
- Regenerate the MAME metadata locally (requires a MAME binary):

```bash
mame -listxml > mame.xml
npm run build:controls -- --mame-xml mame.xml --out data/game-controls.json
```

- Optional Arcade Database enrichment for labels is local-only:

```bash
npm run build:controls -- --fetch-adb --out data/game-controls.json
```

Do not commit bulk ADB-derived data without redistribution permission. The committed file contains factual MAME control metadata and curated overrides, not ROMs. Non-arcade platforms do not have equivalent per-platform control metadata yet.

## Catalog format

`catalog.index.json` (generated manifest, schemaVersion 3):

```json
{
  "schemaVersion": 3,
  "generatedAt": "...",
  "legalNotice": "...",
  "defaultPlatform": "mame",
  "platforms": [
    {
      "id": "mame",
      "order": 10,
      "count": 1646,
      "file": "catalog.json",
      "letters": [
        { "bucket": "#", "count": 19 },
        { "bucket": "A", "count": 78 }
      ]
    },
    {
      "id": "nes",
      "order": 20,
      "count": 2462,
      "file": "catalogs/nes.json",
      "letters": [
        { "bucket": "#", "count": 19 },
        { "bucket": "A", "count": 107 }
      ]
    }
  ]
}
```

- `catalog.json` (generated) holds the default platform chunk (`mame` on this branch). Per-platform `catalogs/<platform>.json` chunks are compact JSON with the same schema version 2 shape and an `entries` array for that platform. `letters` in the manifest lists `#` first then A–Z, omits zero-count buckets, and sums to `count`. Manifest `count` values are used for platform placeholders/counts before a platform chunk has loaded; `letters` data is present in the manifest for future/indexing use but is not consumed by the current menu model.

`catalog.json` chunk example (per-platform chunks share this shape):

```json
{
  "schemaVersion": 2,
  "generatedAt": "...",
  "legalNotice": "...",
  "entries": [
    {
      "id": "contra",
      "gameKey": "mame:contra",
      "platform": "mame",
      "title": "Contra",
      "system": "mame",
      "core": "arcade",
      "year": 1987,
      "manufacturer": "Konami",
      "description": "Arcade ROM (konami). Loads from the configured web ROM source, or from a local ROM file.",
      "license": "User-supplied ROM only (owner-provided). No ROM bundled in this repo.",
      "sourceUrl": "https://huggingface.co/datasets/luistiagos/arcade/blob/main/konami/contra.zip",
      "romUrl": "https://huggingface.co/datasets/luistiagos/arcade/resolve/main/konami/contra.zip",
      "romFileName": "contra.zip",
      "playable": "remote",
      "status": "verified",
      "tags": ["konami"],
      "image": "https://adb.arcadeitalia.net/media/mame/machines/contra/ingame",
      "imageTitle": "https://adb.arcadeitalia.net/media/mame/machines/contra/title",
      "genre": "Platform / Shooter Scrolling",
      "players": "2"
    }
  ]
}
```

- Entries have a canonical `platform` and stable composite `gameKey` (`<platform>:<id>`); the same bare `id` may appear on multiple platforms (for example `mame:contra` and `c64:contra`). `system` mirrors `platform` for legacy consumers, and `core` is the resolved EmulatorJS core for that platform.
- The loader (`catalog.js`) loads `catalog.index.json` and the default platform chunk at startup, then lazy-loads a platform chunk with `Catalog.loadPlatform(id)` when that platform is selected (and `Catalog.loadAll()` when searching across platforms). It exposes `Catalog.getManifest()`, `Catalog.isPlatformLoaded(id)`, and `Catalog.needsPlatformLoad(id)` for menu placeholders and counts. If the manifest is unavailable it falls back to legacy schemaVersion 1/2 `catalog.json` and the dev fallback `sources.allowlist.json` array; missing platform information defaults to `mame`/`arcade` through the registry, and platform aliases resolve to their canonical ID. Unknown platforms or disallowed cores are dropped with a console warning.
- `platforms.json` defines platforms and is loaded/validated by `platform-registry.cjs`. It currently defines `mame`, `nes`, `snes`, `sega-md`, `c64`, `dos`, `gb`, `gbc`, `gba`, `sms`, `gg`, `pce`, `ngp`, `ws`, `atari-2600`, `atari-5200`, `atari-7800`, `atari-lynx`, `virtual-boy`, `coleco`, and `scummvm`; the abbreviated MAME entry below shows the registry shape:

```json
{
  "schemaVersion": 1,
  "platforms": [
    {
      "id": "mame",
      "label": "Arcade / MAME",
      "shortLabel": "Arcade",
      "order": 10,
      "aliases": ["arcade"],
      "romExtensions": [".zip", ".7z"],
      "defaultCore": "arcade",
      "allowedCores": ["arcade", "fbneo"],
      "localDirs": ["roms", "roms/mame"]
    }
  ]
}
```

Platform fields:

- `id` - lowercase slug (`a-z`, `0-9`, hyphens); canonical platform ID used in `gameKey` and menu paths.
- `label` / `shortLabel` - full display name and compact label (stage/meta fallback).
- `order` - numeric platform-menu sort order (ties sort by `label`).
- `aliases` - optional legacy `system`/`platform` names; must not collide with platform IDs or other aliases.
- `romExtensions` - non-empty allowed ROM file extensions (normalized with a leading dot; used for validation and the file picker).
- `defaultCore` - EmulatorJS core used when an entry omits `core`; must be listed in `allowedCores`.
- `allowedCores` - non-empty list of EmulatorJS cores allowed for this platform.
- `localDirs` - ordered relative directories searched for local ROMs (no absolute paths or `.`/`..` segments).

## Adding a platform

1. Add a verified platform definition to `platforms.json`: slug `id`, `label`/`shortLabel`, `order`, `aliases`, `allowedCores`/`defaultCore` (EmulatorJS cores), `romExtensions`, and ordered `localDirs`. Registry entries already exist for `mame`, `nes`, `snes`, `sega-md`, `c64`, `dos`, `gb`, `gbc`, `gba`, `sms`, `gg`, `pce`, `ngp`, `ws`, `atari-2600`, `atari-5200`, `atari-7800`, `atari-lynx`, `virtual-boy`, `coleco`, and `scummvm`; unverified or empty platforms do not appear on the stage until catalog entries exist, and only add entries whose core/ROM behavior you can verify.
2. Add catalog source data:
   - Either add `sources.allowlist.json` entries with `platform` (or legacy `system`) and `core`, keeping the legal/status fields intact, or
   - add a platform config entry to `sources/platform-sources.json` with required `platform` (canonical platform ID), `type` (`huggingface`, `tosec`, or `archive-zip`), `listFile`, `urlBase`, `sourceUrl`, `license`, and `tags`, plus optional harvest metadata such as `dataset`, `dir`, `extensions`, and `folder` (for `archive-zip` folder filtering); commit the metadata-only list under `sources/roms/` generated by `scripts/harvest-hf.mjs`, `scripts/harvest-tosec.mjs`, or `scripts/harvest-ia-zip.mjs`.
   - optionally add `thumbnails` config (`repo` like `libretro-thumbnails/<repo>`, `snapsDir`, `titlesDir`, `boxartsDir`, `mapFile`) and generate the map under `sources/thumbnails/` with `node scripts/harvest-thumbnails.mjs --platform <id>` so catalog entries receive `image`/`imageTitle` artwork URLs.
   IDs must be unique per platform, and `romFileName` extensions must match the platform's `romExtensions`.
3. Run `npm run build:catalog` and `npm test` (includes `test:rom-sources`, `test:thumbnails`, `test:catalog-data`, and `test:player-nonarcade`). The builder validates the registry, platform, core, extensions, and duplicate `gameKey`, and emits the default chunk, per-platform chunks, manifest, and trace; tests cover catalog/registry/menu/data-integrity behavior.
4. Supply legally obtained local ROMs under the configured `localDirs` (e.g. `roms/nes/`) or configure an approved remote `romUrl`; source lists never bundle ROMs.
5. No menu/navigation code changes are needed: platforms, letters, games, search, paths, persistence, ROM lookup, and core resolution are all driven by registry + catalog data. Test fixtures in `scripts/test-catalog-build.mjs`, `scripts/test-menu-model.mjs`, `scripts/test-menu-controller.mjs`, `scripts/test-platform-registry.mjs`, and `scripts/test-player-nonarcade.mjs` prove this with MAME/NES/SNES/Genesis/C64 fixtures. If extra grouping levels (e.g. family → system), new data schemes, or platform-specific controls/BIOS are needed, that is separate work.

## Notes / limitations

- **EmulatorJS lifecycle**: after a game is loaded, returning to library reloads the page for a clean state. The menu path/selection is restored from `localStorage`; saved **Favorites** also survive reloads, while a manually picked file must be picked again unless it was saved as a favorite.
- **Favorites storage**: favorites use IndexedDB and are per browser/profile/origin. Private windows and site-data clearing remove them, and very large ROM sets are subject to browser quota. Unfavoriting deletes the stored Blob.
- **Compatibility**: not every MAME ROM set works with the web arcade core or without parent/bios dependencies; errors are shown in-player. Non-arcade platforms depend on their configured EmulatorJS core and matching ROM files. Threaded cores (DOSBox Pure and ScummVM) require wasm threads/SharedArrayBuffer: the first launch registers the service worker and reloads once to pick up COOP/COEP `credentialless` headers; press Play again after the reload to start the core. The browser must support service workers and `credentialless` cross-origin isolation in a secure context (HTTPS or localhost). ScummVM's core and engine-data files come from the self-hosted `scummvm-core/data/` tree; archive.org zip-view member downloads run a server-side unzip for the requested game and can be slow or occasionally return 503 for the 101 GB collection archive, so retry or use **Pick ROM file…** with a downloaded zip if a remote load fails.
- **CORS/remote ROM URLs**: remote `romUrl` is only kept by the builder for verified/legal entries whose playable mode resolves to `remote` (`playable: "remote"`, or omitted with a `romUrl`); otherwise the builder strips `romUrl` and marks the entry local. Entries with `romUrl` are attempted remote-first (no automatic local fallback); local-only entries probe configured `localDirs`. Remote hosts must allow browser CORS.
- **Control metadata**: saved Players & inputs defaults and the how-to-play card are arcade/MAME-oriented; non-arcade platforms launch via their configured core and ROMs, while platform-specific in-game controller UX/control metadata is a separate follow-up.
- **Verification scope**: `npm test` runs the Node unit/logic suites (including per-player setup/reconciliation, view-model/static no-scroll checks, fake-gamepad input, device detection, touch-preset tests, ROM-source parsing, committed catalog data integrity, non-arcade player resolution, and player side-art registry/assets/static UI integration). `npm run test:browser` runs an optional headless-Chrome QA suite (requires Node 22+, python3, and Chrome/Chromium or `CHROME_BIN`; it serves the app on `127.0.0.1`, blocks the EmulatorJS CDN and disables external DNS/background networking in Chrome, and skips when no browser is found unless `--require-chrome` or `WWMM_QA_REQUIRE_CHROME=1` is set). Physical gamepad/controller hardware, real TV browsers, and touch devices still need manual testing.
- **Scanning initial sites**: browser-side scraping of retrogames.cc is not reliable/legal-friendly. The supported model is build-time tracing from configured legal sources + auditable allowlist.

## Credits & licenses

- **Typography**: [Anybody](https://fonts.google.com/specimen/Anybody), [Instrument Sans](https://fonts.google.com/specimen/Instrument+Sans) and [JetBrains Mono](https://fonts.google.com/specimen/JetBrains+Mono), self-hosted Latin variable WOFF2 subsets, licensed under the SIL Open Font License 1.1. License texts are in `assets/fonts/OFL-Anybody.txt`, `assets/fonts/OFL-InstrumentSans.txt` and `assets/fonts/OFL-JetBrainsMono.txt`.
- **Landing photograph**: [Moo Lens on Pexels](https://www.pexels.com/photo/36484265/), used under the Pexels license.
- **Game artwork**: MAME metadata image URLs point at the [Arcade Database](https://adb.arcadeitalia.net/) (`image` in-game and `imageTitle` title screen). NES, SNES, Sega Mega Drive/Genesis, Commodore 64, DOS, Game Boy/GBC/GBA, Master System, Game Gear, PC Engine/TurboGrafx-16, Neo Geo Pocket/Color, WonderSwan/Color, Atari 2600/5200/7800/Lynx, Virtual Boy, and ColecoVision artwork URLs point at [libretro-thumbnails](https://github.com/libretro-thumbnails) repositories (`Named_Snaps`, `Named_Titles`, `Named_Boxarts`) via `raw.githubusercontent.com`; matching is best-effort by title/region/year/publisher and entries without a confident match fall back to the stage hero image. All artwork remains the property of their respective owners.
- **Icons/control diagrams**: local SVG assets in `assets/` and project inline SVG.
- **Player side art**: original SVG wing artwork generated by `scripts/build-player-art.mjs` under `assets/player-art/`, using platform palettes, motifs, labels, and the platform logos credited below. It is inspired by the per-system decoration concept used by Batocera/RetroBat and RetroArch overlays, but no third-party bezel artwork is bundled. Platform names and logos remain trademarks of their respective owners.
- **Platform logos**: `assets/logos/mame.svg` from [MAMELogo.svg on Wikimedia Commons](https://commons.wikimedia.org/wiki/File:MAMELogo.svg); `assets/logos/nes.svg` from [NES logo.svg](https://commons.wikimedia.org/wiki/File:NES_logo.svg) (dark-background recolor); `assets/logos/snes.svg` from [SNES logo.svg](https://commons.wikimedia.org/wiki/File:SNES_logo.svg); `assets/logos/sega-md.svg` from [Sega genesis logo.svg](https://commons.wikimedia.org/wiki/File:Sega_genesis_logo.svg); `assets/logos/c64.svg` from [Commodore 64 logo-05.svg](https://commons.wikimedia.org/wiki/File:Commodore_64_logo-05.svg); `assets/logos/dos.svg` from [MS-DOS logo.svg](https://commons.wikimedia.org/wiki/File:MS-DOS_logo.svg); `assets/logos/gb.svg` from [Nintendo Game Boy Logo.svg](https://commons.wikimedia.org/wiki/File:Nintendo_Game_Boy_Logo.svg); `assets/logos/gbc.svg` from [Game Boy Color logo.svg](https://commons.wikimedia.org/wiki/File:Game_Boy_Color_logo.svg); `assets/logos/gba.svg` from [Game Boy Advance logo.svg](https://commons.wikimedia.org/wiki/File:Game_Boy_Advance_logo.svg); `assets/logos/sms.svg` from [Sega Master System.svg](https://commons.wikimedia.org/wiki/File:Sega_Master_System.svg); `assets/logos/gg.svg` from [Game gear us-jp logo.svg](https://commons.wikimedia.org/wiki/File:Game_gear_us-jp_logo.svg); `assets/logos/pce.svg` from [PC engine logo red.svg](https://commons.wikimedia.org/wiki/File:PC_engine_logo_red.svg); `assets/logos/ngp.svg` from [Neo Geo Pocket logo.svg](https://commons.wikimedia.org/wiki/File:Neo_Geo_Pocket_logo.svg); `assets/logos/ws.svg` from [WonderSwan logo.svg](https://commons.wikimedia.org/wiki/File:WonderSwan_logo.svg); `assets/logos/atari-2600.svg` from [Atari2600logo.svg](https://commons.wikimedia.org/wiki/File:Atari2600logo.svg); `assets/logos/atari-5200.svg` from [Atari 5200 logo.svg](https://commons.wikimedia.org/wiki/File:Atari_5200_logo.svg); `assets/logos/atari-7800.svg` from [Atari 7800 logo-09.svg](https://commons.wikimedia.org/wiki/File:Atari_7800_logo-09.svg); `assets/logos/atari-lynx.svg` from [Atari Lynx logo.svg](https://commons.wikimedia.org/wiki/File:Atari_Lynx_logo.svg); `assets/logos/virtual-boy.svg` from [Virtualboy logo.svg](https://commons.wikimedia.org/wiki/File:Virtualboy_logo.svg); `assets/logos/coleco.svg` from [COLECO VISION LOGO.svg](https://commons.wikimedia.org/wiki/File:COLECO_VISION_LOGO.svg); `assets/logos/scummvm.svg` embeds the [ScummVM](https://www.scummvm.org/) logo PNG. Several dark wordmark colors were lightened for the dark stage. These marks remain trademarks of their respective owners and are used here for platform identification only.
- **ScummVM**: catalogue metadata and game-archive links point at the Internet Archive item `The_Complete_ScummVM_Collection_v2`; artwork URLs point at `libretro-thumbnails/ScummVM`. The wasm core is built from [TRusselo/scummvm-wasm](https://github.com/TRusselo/scummvm-wasm) (libretro ScummVM + EmulatorJS RetroArch, GPLv2+); no game data is bundled in this repo.

## License

The launcher code in this repo is provided as-is; add a project license if you plan to distribute it. Game ROMs/assets referenced by catalog entries remain under their respective owners/licenses.
