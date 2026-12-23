# SWS Animation Studio (Stick War Saga)

Offline-ready, mobile-friendly Spine 4.1 animation editor tailored for **Stick War Saga** custom unit mods (`nuwaxxImportSpineAnimJson`).

- **Live Web App (GitHub Pages):** https://loner5555.github.io/SWS-Animation-/
- **Offline Use:** Download/clone this repository and open `index.html` directly in Android Chrome or any desktop browser (zero external URLs, zero ES-module CORS errors on `file://`).

## Structure
- `index.html` — Layout, controls, guide & JSON preview modals
- `styles.css` — Mobile-first portrait bottom-sheet and landscape/desktop studio styling
- `units_data.js` — 11 Stick War Saga rigs / 58 skins (`UNITS_BUNDLE`)
- `equip_data.js` — 1,181 embedded WebP textures / 2,804 equip entries (`EQUIP_PACK`)
- `presets.js` — 14 rig-adaptive animation templates & Mod Slot Roles (`window.SW3_PRESETS`)
- `app.js` — Spine 4.1 renderer, IK solver, touch/pinch gestures, `.swsmod` preview, undo/redo & export

## Highlights
- **14 Rig-Adaptive Templates:** Including `Emerge (Trồi lên)`, `Burrow Dive (Lặn xuống)`, `Heavy Slam`, `Quick Slash`, `Spear Thrust`, `Shield Bash`, `Bow Draw & Shot`, `Leap / Jump Strike`, `Walk Cycle`, `Idle Breathe`, `Hover / Fly Idle`, `Boss Roar / Summon`, `Death Collapse`, and `Hit React / Retreat` (auto-mapped per rig, `1.35×` height scaling for Giants).
- **`Soil` Underground Mask:** Hides `y < 0` below the ground line while keeping bones clickable for underground spawn/burrow animations.
- **Pro Timeline & Duration Editing:** Drag the orange **`HIT`** badge, green bone diamonds (**`◆`**), or blue frame dots (**`●`**) directly on the timeline (non-destructive snapshot drag); one-tap **`-0.5s` / `+0.5s` / `+1.0s` / `Trim`** (up to `60s`), **`1× / 2× / 4×` Timeline Zoom** + horizontal scroll bar, **Snap Grid** (`0.01s`, `1f`, `0.05s`, `0.10s`), proportional speed scaling (`0.5×..2×` + `Stretch keys when editing Dur`), **`Hold +0.2s Here`**, **`Tighten -0.1s`**, **`Shift ±0.05s`**, **`Copy/Paste Frame`**, **`Reverse`**, **`Ping-Pong`**, and **`Ease All`**. Keyboard shortcuts: `Space` play/pause, `←/→` step frame, `K` key bone, `Ctrl+Z` / `Ctrl+Y` undo/redo.
- **Mod Workflow:** `Mod Slot Role` chips (`Attack`, `Spawn`, `Walk`, `Idle`, `Death`, `Skill`, `Retreat`), clip-level loop persistence, `Duplicate Clip`, `Hit` event marker, **JSON Preview & Copy**, and `.json` export/share (`<= 6 MB` guard).
- **Real v7 Tools:** IK Pull, `.swsmod` custom pack preview, Bone Layers (`Main` / `Detail` / `All`), Rotate Drag Speed (`0.15×` / `0.4×` / `1.0×`), onion skinning, reference image/video underlay, and 6-step Guide.

## Import Into Stick War Saga Mod Menu
1. Export or copy the Spine `4.1.24` JSON from the studio.
2. Save it to `/storage/emulated/0/SW3Mods/anims/`.
3. Open **Mod Menu → Lab Studio → Animations → Scan `/SW3Mods/anims`**.
