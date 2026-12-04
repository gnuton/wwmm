# Street Fighter II' — Champion Edition (full-page)

A single-file static page that runs **Street Fighter II' — Champion Edition** in the browser with
[EmulatorJS](https://emulatorjs.org/), fills the viewport, and preconfigures controls for a Steam Deck
(or any Xbox-style gamepad).

## Run it

```bash
cd wwwmame
python3 -m http.server 8000
```

Open <http://localhost:8000/> and press **Start Game**.

A static host (GitHub Pages, Netlify, nginx, etc.) works too. The page needs an internet connection
because the EmulatorJS frontend and the ROM are fetched from public CDNs.

## Preconfigured controls

| Action | Steam Deck / gamepad | Keyboard |
| --- | --- | --- |
| Move | D-pad or left stick | Arrow keys |
| Light punch (LP) | X | J |
| Medium punch (MP) | Y | K |
| Heavy punch (HP) | RB | L |
| Light kick (LK) | A | U |
| Medium kick (MK) | B | I |
| Heavy kick (HK) | LB | O |
| Insert coin | View / Back | 5 |
| Start | Menu | 1 |

The game starts on the EmulatorJS title/attract screen. Press **5** (coin), then **1** (start).
Everything can be remapped from the EmulatorJS **Control Settings** menu.

## URL options

| Option | Description |
| --- | --- |
| `?platform=desktop` | Shows the desktop label. The mapping is the same for now. |
| `?platform=mobile` | Shows the mobile label. |
| `?autostart=1` | Skips the start screen and starts loading immediately. |
| `?fullscreen=0` | Leaves the "Start in fullscreen" checkbox unchecked. |
| `?rom=<url>` | Overrides the ROM URL. Must be CORS-enabled or same-origin. |
| `?parent=<url>` | Optional parent ROM URL for split arcade sets. |

Examples:

```text
http://localhost:8000/?autostart=1&fullscreen=0
http://localhost:8000/?rom=roms/sf2yyc2.zip&parent=roms/sf2ce.zip
```

## Why not just iframe the retrogames.cc embed?

The official retrogames.cc embed page is cross-origin. A wrapper page cannot set EmulatorJS's
`EJS_defaultControls`, cannot write the emulator's localStorage settings, and cannot click its
"Start" button. This page instead loads the EmulatorJS frontend from its public CDN and points it at a
CORS-enabled ROM mirror, which makes real preconfiguration possible.

## ROM note

The default ROM is `sf2ce.zip` (**Champion Edition, World**) from a public Hugging Face mirror.
It is not the exact *YYC bootleg set 2* ROM used by the linked retrogames.cc page, but it is the same
game and it is compatible with the current FBNeo/EmulatorJS arcade core. The original page is linked
in the UI.

To use the exact ROM, download it from your own source, serve it next to this page, and open:

```text
/?rom=roms/sf2yyc2.zip&parent=roms/sf2ce.zip
```

No ROM is bundled in this repository. Street Fighter II is a trademark of Capcom. This is a
proof-of-concept wrapper, not an official product.
