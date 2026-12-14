# Arcade Launcher (Web)

A static single-page **MAME/arcade web launcher** built around EmulatorJS. It provides a searchable game grid, game detail/launch flow, and on-demand play in the browser.

## Legal / data policy

- **No ROMs are bundled in this repo.**
- **`catalog.json` / `catalog.trace.json` are generated metadata** (no ROM binaries). They can be published in the repo by CI.
- The allowlist/catalog can point to a remote ROM URL (e.g. the same web source used by the original SF2 page) for personal convenience, or you can load a local ROM file you own.
- For MAMEdev free ROMs, MAMEdev states they are for **non-commercial use** and **distribution is approved from MAMEdev only**.

> You are responsible for complying with ROM/license laws in your jurisdiction and with each source's terms. Only use ROMs you are legally entitled to use.

## What’s in the repo

- `index.html` - app shell (launcher + player views)
- `styles.css` - UI styles
- `app.js` - UI state, search/filter/grid, detail modal
- `player.js` - generalized EmulatorJS bootstrap/player lifecycle
- `catalog.js` - catalog loading/filtering (`catalog.json`, dev fallback to `sources.allowlist.json`)
- `sources.allowlist.json` - small, auditable legal allowlist/config used by build script
- `scripts/build-catalog.mjs` - validates allowlist, optionally traces HF metadata, emits `catalog.json` + `catalog.trace.json`
- `catalog.json` / `catalog.trace.json` - generated catalog metadata (publishable; no ROMs)
- `.github/workflows/catalog.yml` - manual Action to scan/build and commit catalog updates
- `sw.js`, `manifest.webmanifest`, `icon.svg` - PWA assets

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

1. Reads `sources.allowlist.json`.
2. Validates schema and legal/status fields.
3. Emits only **verified legal** entries to `catalog.json`.
4. Optionally scans Hugging Face dataset metadata (`--scan-hf`) and records discovered candidates in trace only.
5. Writes a trace report (counts, skipped reasons, remote checks, scan summary).

## GitHub Action (manual)

Workflow: `.github/workflows/catalog.yml` ("Scan & update catalog").

- Trigger manually from GitHub Actions (`workflow_dispatch`).
- Inputs: `check_remote` and `scan_hf`.
- Builds catalog, uploads artifact, and commits `catalog.json`/`catalog.trace.json` back to the repo if changed.

## Run locally

Serve the folder over HTTP (catalog fetch does not work reliably from `file://`):

```bash
python3 -m http.server 8000
# then open http://localhost:8000/
```

For dev convenience, if `catalog.json` is missing, the app falls back to `sources.allowlist.json`.

## Using the app

1. Browse/search the grid.
2. Select a game from the wheel.
3. Click **Play**.
   - If you have placed your own legally obtained ROM at `./roms/<romFileName>` (for example `./roms/sf2ce.zip`), it will be loaded automatically.
   - Otherwise the app will prompt you to pick the ROM file manually.
4. Use **Controls** to preview/apply keyboard and gamepad presets, and **Test Pad** for raw controller diagnostics. Opening either over a running game pauses it; in-game, the EmulatorJS menu is available for remapping.

## Control presets

The **Controls** view offers four presets: Gamepad, Arrows + ZXC, WASD + JKL, and Arrows + JKL.

- Tabs preview a preset; **Use this preset** saves it. The choice is applied when the next game launches.
- Keyboard labels assume US QWERTY. Press keys or gamepad buttons in the view to test them; mapped keys light up.
- Gamepad bindings stay active in every preset.
- In-game EmulatorJS remaps are stored per game and override the selected preset for that game. Use **Reset** in the EmulatorJS controls menu to return to the preset.

## Game controls card (loading screen)

When a game is launched, a "How to play" card shows the required action buttons, movement control type, and the mapped keyboard/gamepad keys before the ROM loads. It renders only the buttons the game actually uses, labels bindings as KEY and/or PAD, and places the direction keys around the joystick or directional pad. Press a mapped key or gamepad button to see the arcade button press and the joystick move.

- Control metadata is loaded from `data/game-controls.json` (MAME-derived, committed) and merged with `data/game-controls-overrides.json` (hand-authored labels/layouts).
- The committed catalog covers all 1,646 current catalog IDs: MAME 0.285 `-listxml` supplies counts/types for 1,644, with curated fallbacks for the two sets MAME does not include (`donight`, `jojobane`). Sixteen hand-authored overrides add labels/layouts and win over the MAME data.
- Regenerate the MAME metadata locally (requires a MAME binary):

```bash
mame -listxml > mame.xml
npm run build:controls -- --mame-xml mame.xml --out data/game-controls.json
```

- Optional Arcade Database enrichment for labels is local-only:

```bash
npm run build:controls -- --fetch-adb --out data/game-controls.json
```

Do not commit bulk ADB-derived data without redistribution permission. The committed file contains factual MAME control metadata and curated overrides, not ROMs.

### Local ROM folder (personal use)

For a personal/local setup, put your legally obtained ROM zip files in a `roms/` folder next to `index.html`:

```text
roms/
  aerofgt.zip
  klax.zip
  mk2.zip
  moonwalk.zip
  mvsc2.zip
  sf2ce.zip
```

The `roms/` directory is gitignored so ROM binaries are not committed.

## Catalog format

`catalog.json` (generated):

```json
{
  "schemaVersion": 1,
  "generatedAt": "...",
  "legalNotice": "...",
  "entries": [
    {
      "id": "gridlee",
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

## Notes / limitations

- **EmulatorJS lifecycle**: after a game is loaded, returning to library reloads the page for a clean state. Playing a different local ROM requires selecting it again after reload.
- **Compatibility**: not every MAME ROM set works with the web arcade core or without parent/bios dependencies; errors are shown in-player.
- **CORS/remote ROM URLs**: remote `romUrl` is only emitted by the build when explicitly marked safe/legal; default legal MAMEdev entries are local-load only.
- **Scanning initial sites**: browser-side scraping of retrogames.cc is not reliable/legal-friendly. The supported model is build-time tracing from configured legal sources + auditable allowlist.

## License

The launcher code in this repo is provided as-is; add a project license if you plan to distribute it. Game ROMs/assets referenced by catalog entries remain under their respective owners/licenses.
