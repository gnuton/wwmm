# Arcade Launcher (Web)

A static single-page **MAME/arcade web launcher** built around EmulatorJS. The main screen is a full-bleed cinematic stage built around one live sentence: `Let's play MAME` → `Let's play MAME, S` → `Let's play MAME, S, Street Fighter II' Champion Edition`. Platforms, letters, and neighbouring games are bare typography rather than boxed lists. Selecting a game crossfades the background to its arcade artwork and shows an in-game monitor. A separate **Settings** page holds control presets, emulator options, controller testing, appearance toggles, install, and credits. Cross-platform search, remembered selections, and reload/return restoration are preserved.

## Legal / data policy

- **No ROMs are bundled in this repo.**
- **`catalog.json` / `catalog.trace.json` are generated metadata** (no ROM binaries). They can be published in the repo by CI.
- The allowlist/catalog can point to a remote ROM URL (e.g. the same web source used by the original SF2 page) for personal convenience, or you can load a local ROM file you own.
- For MAMEdev free ROMs, MAMEdev states they are for **non-commercial use** and **distribution is approved from MAMEdev only**.

> You are responsible for complying with ROM/license laws in your jurisdiction and with each source's terms. Only use ROMs you are legally entitled to use.

## What’s in the repo

- `index.html` - app shell (launcher stage, settings page, player view)
- `styles.css` - self-hosted fonts, visual tokens, stage scene, settings, player and controls styling
- `app.js` - launcher glue: stage rendering, live announcements, game actions, Settings page wiring, and Controls/Test Pad integration
- `stage-view.js` - typographic sentence stage, text rails/neighbours, scene crossfades, monitor artwork, and pointer/wheel gestures
- `player.js` - platform-aware EmulatorJS bootstrap/player lifecycle (core and ROM URL resolution, preflight/how-to-play card)
- `catalog.js` - loads `platforms.json` and `catalog.json` (dev fallback to `sources.allowlist.json`), normalizes entries, registry lookup/filter
- `platforms.json` - platform registry data (currently Arcade/MAME; extend for future platforms)
- `platform-registry.cjs` - validates platform definitions, aliases, allowed cores, ROM extensions, and local ROM directories
- `menu-model.js` - builds Platform → Letter → Game menus and the cross-platform search index
- `menu-store.js` - persists menu path/selection in `localStorage`
- `menu-controller.js` - menu navigation state (move/hop/open/back/search/restore)
- `menu-input.js` - keyboard/gamepad input router (held-key repeat, deadzone, edge detection)
- `assets/fonts/` - self-hosted **Anybody Variable** and **JetBrains Mono Variable** Latin subsets with their SIL Open Font License files
- `assets/arcade-hero.webp`, `assets/arcade-hero-960.webp` - landing-stage arcade photograph (Moo Lens on Pexels; see credits below)
- `scripts/test-stage-view.mjs` - unit tests for sentence/platform/meta helpers and artwork selection
- `controls.cjs`, `game-controls-core.cjs`, `game-controls.js` - in-game control presets and MAME how-to-play metadata/card
- `sources.allowlist.json` - small, auditable legal allowlist/config used by build script
- `scripts/build-catalog.mjs` - validates platforms/allowlist, optionally traces HF metadata, emits `catalog.json` + `catalog.trace.json`
- `catalog.json` / `catalog.trace.json` - generated catalog metadata (publishable; no ROMs)
- `data/game-controls.json`, `data/game-controls-overrides.json` - MAME control metadata and curated overrides
- `scripts/test-*.mjs` - Node test suites for controls, platform registry, catalog build/loader, menu model/store/controller/input, and the sentence stage view (run with `npm test`)
- `.github/workflows/catalog.yml` - catalog rebuild Action (push triggers + manual dispatch)
- `sw.js`, `manifest.webmanifest` - PWA/service-worker assets

## Build the catalog

Requires Node.js 18+ (for built-in `fetch`).

```bash
npm run build:catalog
# outputs:
#   catalog.json
#   catalog.trace.json
```

Optional remote source check:

```bash
npm run build:catalog:check
```

Optional HF metadata trace (discovery only, not auto-published):

```bash
node scripts/build-catalog.mjs --out catalog.json --trace catalog.trace.json --scan-hf
```

The build script:

1. Reads `platforms.json` (override with `--platforms <path>`) and validates it through `platform-registry.cjs`. Invalid or unreadable platform registries fail the build.
2. Reads `sources.allowlist.json`.
3. Resolves each entry's platform (canonical ID + aliases) and core (`raw.core` or the platform default), and validates ROM extensions against the platform's `romExtensions`. Entries with an unknown platform, disallowed core, or bad extension are skipped with trace errors.
4. Validates schema and legal/status fields.
5. Emits only **verified legal** entries to `catalog.json` (schema version 2), deduplicated by `gameKey` (`<platform>:<id>`).
6. Optionally scans Hugging Face dataset metadata (`--scan-hf`) and records discovered candidates in trace only.
7. Writes a trace report (counts, skipped reasons, remote checks, source paths, scan summary).

## GitHub Action

Workflow: `.github/workflows/catalog.yml` ("Scan & update catalog").

- Runs automatically on pushes touching `sources.allowlist.json`, `scripts/build-catalog.mjs`, `platforms.json`, `platform-registry.cjs`, or the workflow file (automatic rebuilds skip remote HEAD checks to avoid rate limits).
- Can also be triggered manually from GitHub Actions (`workflow_dispatch`) with inputs `check_remote` and `scan_hf`.
- Builds catalog, uploads artifact, and commits `catalog.json`/`catalog.trace.json` back to the repo if changed.

## Run locally

Serve the folder over HTTP (catalog fetch does not work reliably from `file://`):

```bash
python3 -m http.server 8000
# then open http://localhost:8000/
```

For dev convenience, if `catalog.json` is missing, the app falls back to `sources.allowlist.json`.

## Using the app

### Browsing and controls

The stage has three levels: Platform → Letter (`#` plus A–Z, only non-empty) → Game. The sentence grows with each choice; completed tokens remain clickable as breadcrumbs, and the active token is the hero. Letters appear as a plain-text alphabet rail and games show previous/next ghost titles. There are no boxed wheel items or preview cards. Selecting a game crossfades the background to its title artwork and shows an in-game monitor, metadata, **Play**, and **Pick ROM file…**. Category selections hide the game actions.

The **Settings** view (top-right `Settings`) contains the controls preset reference, appearance switches (reduce motion, background motion, CRT texture), the live controller test pad, install-app action, and credits/legal notes. Settings open as a full page from the launcher and as an overlay above a running game from the player HUD.

Launcher controls (mouse, touch, keyboard, and gamepad):

| Action | Keyboard | Gamepad | Pointer / touch |
| --- | --- | --- | --- |
| Move circularly | Up/Down or W/S (hold repeats) | D-pad / left stick vertical | Mouse wheel, drag/swipe vertically |
| Hop | Left/Right or A/D (hold repeats) | D-pad / left stick horizontal | Swipe horizontally |
| Open / play | Enter or Space | A or Start | Click the active token, a rail/neighbour item, or **Play** |
| Back | Esc or Backspace | B | Click a completed token in the sentence |
| Focus search | F1 or `/` | RB (right bumper) | Click the search field |

- On a game, hop jumps to the first game in the previous/next non-empty letter and syncs the parent letter (no-op if the platform has only one letter). On platform, letter, and search levels, hop pages through items.
- Selecting a game crossfades the background and shows its in-game screenshot in the monitor. Game data is read from the catalog; missing optional metadata is omitted cleanly.
- Launching a game shows the preflight "How to play" card; choose **Start playing** to load EmulatorJS and the ROM.
- The current path and per-level selections are saved in `localStorage`. Reloading, or returning after a launched game, restores the last selected path/game.
- Opening Settings blocks launcher keyboard/gamepad input until it is closed. **Esc** or the back control closes Settings and restores focus.

### Search

Typing in the search box searches across all platforms (title, developer/manufacturer, year, ID/gameKey, tags, and platform names), ranked by title match. Search returns up to the first 250 ranked matches; when more match, the UI reports `N of total results` (for example `250 of 1646 results`) in the result count and live announcement. Use Up/Down (or gamepad) to move through results and Enter/A to launch the selected game.

- **Esc** (or gamepad B) clears the query and returns focus to the stage, restoring the prior menu and its selection. The next Esc backs out of the restored menu.
- Launching from search — Enter/A, or **Play** / **Pick ROM file…** — also clears the search and navigates the menu to that game's real Platform → Letter → Game path, so returning to the library restores that path rather than the search view.

### Local ROMs and launch order

1. If the selected entry has a configured remote `romUrl` (most current MAME entries), **Play** tries that web source first. There is no automatic local-directory probe in that case; if the remote load fails, use **Pick ROM file…**.
2. If the entry has no remote URL (local-only entries), the app probes the platform's `localDirs` in order using `HEAD` (falling back to a ranged `GET` if the server rejects `HEAD`). For MAME that is `./roms/<romFileName>` then `./roms/mame/<romFileName>`; future platforms probe whatever `localDirs` lists, e.g. `./roms/nes/<romFileName>` for `localDirs: ["roms/nes"]`.
3. **Pick ROM file…** always lets you supply a local ROM file for the selected game (the file picker's `accept` filter comes from the platform's `romExtensions`).
4. Missing optional local ROMs produce 404/`HEAD` probe messages in the browser console; that noise is expected.

Local ROM files are gitignored (`/roms/` in `.gitignore`) and no ROMs are bundled. Example layout:

```text
roms/
  sf2ce.zip        # MAME: ./roms/<file>
  mame/
    mvsc2.zip      # MAME: ./roms/mame/<file>
  nes/
    contra.nes     # future platform example (configure localDirs in platforms.json)
```

## Control presets

The **Controls** section of Settings offers four presets: Gamepad, Arrows + ZXC, WASD + JKL, and Arrows + JKL.

- Tabs preview a preset; **Use this preset** saves it. The choice is applied when the next game launches.
- Keyboard labels assume US QWERTY. Press keys or gamepad buttons in the view to test them; mapped keys light up. The in-game player HUD **Controls** button opens the same Settings Controls section as an overlay above the game and pauses play while it is open.
- **Test Pad** moved from the launcher header into Settings as an inline live readout.
- Gamepad bindings stay active in every preset.
- In-game EmulatorJS remaps are stored per game and override the selected preset for that game. Use **Reset** in the EmulatorJS controls menu to return to the preset.
- These in-game presets (and the MAME how-to-play metadata below) are arcade/MAME-oriented. Launcher navigation controls are listed in **Using the app** above. Future non-arcade platforms resolve and launch through their configured EmulatorJS core and ROMs, but platform-specific in-game controller UX and control metadata are a separate follow-up.

## Game controls card

When a game is launched, a "How to play" card (shown as preflight before **Start playing**, and during loading) shows the required action buttons, movement control type, and the mapped keyboard/gamepad keys before the ROM loads. It renders only the buttons the game actually uses, labels bindings as KEY and/or PAD, and places the direction keys around the joystick or directional pad. Press a mapped key or gamepad button to see the arcade button press and the joystick move.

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

Do not commit bulk ADB-derived data without redistribution permission. The committed file contains factual MAME control metadata and curated overrides, not ROMs. Future non-arcade platforms do not have equivalent per-platform control metadata yet.

## Catalog format

`catalog.json` (generated):

```json
{
  "schemaVersion": 2,
  "generatedAt": "...",
  "legalNotice": "...",
  "entries": [
    {
      "id": "gridlee",
      "gameKey": "mame:gridlee",
      "platform": "mame",
      "title": "Gridlee",
      "system": "mame",
      "core": "arcade",
      "year": 1983,
      "manufacturer": "Videa",
      "license": "...",
      "sourceUrl": "https://www.mamedev.org/roms/gridlee/",
      "romFileName": "gridlee.zip",
      "playable": "local",
      "status": "verified"
    }
  ]
}
```

- Entries have a canonical `platform` and stable composite `gameKey` (`<platform>:<id>`); the same bare `id` may appear on multiple platforms (for example `mame:contra` and `nes:contra`). `system` mirrors `platform` for legacy consumers, and `core` is the resolved EmulatorJS core for that platform.
- The loader (`catalog.js`) also accepts legacy schemaVersion 1 catalogs and the dev fallback `sources.allowlist.json` array; missing platform information defaults to `mame`/`arcade` through the registry, and platform aliases resolve to their canonical ID. Unknown platforms or disallowed cores are dropped with a console warning.
- `platforms.json` defines platforms and is loaded/validated by `platform-registry.cjs`:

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

1. Add a verified platform definition to `platforms.json`: slug `id`, `label`/`shortLabel`, `order`, `aliases`, `allowedCores`/`defaultCore` (EmulatorJS cores), `romExtensions`, and ordered `localDirs`. Unverified or empty platforms do not appear on the stage until catalog entries exist; only add entries whose core/ROM behavior you can verify.
2. Add `sources.allowlist.json` entries with `platform` (or legacy `system`) and `core`; keep the legal/status fields intact. IDs must be unique per platform, and `romFileName` extensions must match the platform's `romExtensions`.
3. Run `npm run build:catalog` and `npm test`. The builder validates the registry, platform, core, extensions, and duplicate `gameKey`; the tests cover catalog/registry/menu behavior.
4. Supply legally obtained local ROMs under the configured `localDirs` (e.g. `roms/nes/`) or configure an approved remote `romUrl`.
5. No menu/navigation code changes are needed: platforms, letters, games, search, paths, persistence, ROM lookup, and core resolution are all driven by registry + catalog data. Test fixtures in `scripts/test-catalog-build.mjs`, `scripts/test-menu-model.mjs`, `scripts/test-menu-controller.mjs`, and `scripts/test-platform-registry.mjs` prove this with MAME/NES/Game Boy/Sega fixtures. If extra grouping levels (e.g. family → system), new data schemes, or platform-specific controls/BIOS are needed, that is separate work.

## Notes / limitations

- **EmulatorJS lifecycle**: after a game is loaded, returning to library reloads the page for a clean state. The menu path/selection is restored from `localStorage`; playing a different local ROM requires selecting it (and picking the file) again after reload.
- **Compatibility**: not every MAME ROM set works with the web arcade core or without parent/bios dependencies; errors are shown in-player. Future platforms depend on their configured EmulatorJS core and matching ROM files.
- **CORS/remote ROM URLs**: remote `romUrl` is only kept by the builder for verified/legal entries whose playable mode resolves to `remote` (`playable: "remote"`, or omitted with a `romUrl`); otherwise the builder strips `romUrl` and marks the entry local. Entries with `romUrl` are attempted remote-first (no automatic local fallback); local-only entries probe configured `localDirs`. Remote hosts must allow browser CORS.
- **Control metadata**: the Controls presets and how-to-play card are arcade/MAME-oriented; future non-arcade platforms launch via their configured core and ROMs, while platform-specific in-game controller UX/control metadata is a separate follow-up.
- **Verification scope**: `npm test` runs the Node unit/logic suites (including fake-gamepad input tests); browser QA was run separately and is not a committed CI browser suite. Physical gamepad/controller hardware still needs manual testing.
- **Scanning initial sites**: browser-side scraping of retrogames.cc is not reliable/legal-friendly. The supported model is build-time tracing from configured legal sources + auditable allowlist.

## Credits & licenses

- **Typography**: [Anybody](https://fonts.google.com/specimen/Anybody) and [JetBrains Mono](https://fonts.google.com/specimen/JetBrains+Mono), self-hosted Latin variable WOFF2 subsets, licensed under the SIL Open Font License 1.1. License texts are in `assets/fonts/OFL-Anybody.txt` and `assets/fonts/OFL-JetBrainsMono.txt`.
- **Landing photograph**: [Moo Lens on Pexels](https://www.pexels.com/photo/36484265/), used under the Pexels license.
- **Game artwork**: metadata image URLs point at the [Arcade Database](https://adb.arcadeitalia.net/) (`image` in-game and `imageTitle` title screen); artwork remains the property of its respective owners.
- **Icons/control diagrams**: local SVG assets in `assets/` and project inline SVG.

## License

The launcher code in this repo is provided as-is; add a project license if you plan to distribute it. Game ROMs/assets referenced by catalog entries remain under their respective owners/licenses.
