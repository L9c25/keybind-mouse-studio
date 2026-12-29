# Keybind & Mouse Studio for Adobe After Effects & Premiere Pro

A fast, lightweight unified CEP extension for **Adobe After Effects** (CC 2020 – 2027+) **and Adobe Premiere Pro** (CC 2020 – 2027+) that lets you drop animated **Keyboard Keybinds** and **Mouse Click / Scroll** overlays straight onto your timeline in a single click — complete with live keyboard listening, press animations, hold extension, alternating mechanical click SFX, automatic `<project>/assets/` bundling for Dropbox/team sharing, and built-in 1-click auto-updates.

---

## Features

### Keybinds Panel
- **Live Keyboard Listener**: Click **Listen Keyboard** and press any key on your physical keyboard. The plugin automatically picks the right keycap size and updates both the Light and Dark compositions:
  - **Normal** (`A–Z`, `0–9`, `F1–F9`, Arrow keys)
  - **Wide** (`CTRL`, `SHIFT`, `TAB`, `ALT`, `ESC`, `ENTER`, `CAPS`, `DEL`, `F10–F12`, etc.)
  - **Space** (`SPACEBAR`)
- **Zero Project Clutter**: Uses 3 master templates (`Normal`, `Wide`, `Space`) organized neatly under `_KeybindStudio` in your Project Panel and automatically reuses already-generated keys without duplicating comps.
- **Press (Dark + Zoom Out)**: Triggers the paired Dark keycap and the proportional zoom-out press animation (`100% → 75% → 100%`, Easy Ease) right at the current playhead. Supports multiple presses on the same key layer.
- **Extend Held Key**: Move the playhead forward to where the key should be released and click **Extend Held Key** — keeps the key Dark and pressed down all the way to the playhead before popping back up. Works repeatedly to lengthen or shorten holds.
- **Workflow Modes**:
  - **Sequence**: Stay in listen mode to rapidly build multi-key combos (`W A S D`, `SHIFT + SPACE`, etc.).
  - **Side by Side**: Automatically spaces consecutive keys horizontally.
  - **Auto-Press**: Optionally animate keys immediately on insert.
  - **SFX**: Automatically alternates between **Key Click 1** and **Key Click 2** (sample-accurate WAVs with zero leading silence).
- **Quick Keys, Recent Keys & Custom Text**: One-click buttons for modifiers (`CTRL`, `SHIFT`, `TAB`, `ALT`, `ESC`, `ENTER`, `SPACEBAR`) plus a custom label input (`M4`, `M5`, `NUM 1`, etc.).

### Mouse Panel
- **1-Click Mouse Overlays** (color-coded on the timeline):
  - **Left Click** (Pink) — mouse + pressed state + click burst FX
  - **Right Click** (Blue) — mouse + pressed state + click burst FX
  - **Wheel Click** (Green) — mouse + wheel click burst FX
  - **Scroll** (Orange) — full Up + Down scroll animation, plus standalone **Scroll Up Only** and **Scroll Down Only** buttons
- **Smart Parenting**: Pressed states, Click FX, and Scroll Arrows are parented directly to the Mouse layer with scale compensation — move or resize the mouse anywhere and everything stays locked together.
- **Repeat & Extend**: Trigger additional clicks/scrolls or extend Left/Right Click holds right at the playhead.

### Built-in Team Sharing & Auto-Updates
- **Project-Local `assets/` Bundling (Dropbox / Team Ready)**: Whenever your `.aep` is saved, the plugin automatically copies every used Keycap PNG, Mouse PNG, and Click WAV into an `assets/` folder right next to your `.aep` file and links from there — so teammates can open your project with **zero Missing Footage**, even without the plugin installed! Use **Settings → Sync assets** anytime to migrate or repair older projects in 1 click.
- **Auto-Updates**: Automatically checks GitHub Releases on startup (or manually via **Settings → Check updates**). When a new version is published, an **Update** banner appears at the top of the panel — click **Update** to download, install, and reload live inside After Effects.

---

## Installation (Windows — After Effects & Premiere Pro)

1. Go to the [**Releases**](https://github.com/L9c25/keybind-mouse-studio/releases/latest) page and download **`Keybind-Mouse-Studio-vX.Y.Z.zip`**.
2. **Extract** the entire ZIP file to a folder on your PC.
3. Double-click **`install.bat`**.
   - This installs the unified extension once to `%APPDATA%\Adobe\CEP\extensions\com.keybindmouse.studio` (for **both** After Effects and Premiere Pro!) and enables Adobe CEP `PlayerDebugMode`.
4. **Restart Adobe After Effects and/or Premiere Pro**.
5. Open the panel via **`Window > Extensions > Keybind & Mouse Studio`** and dock it anywhere in your workspace.

> **Note:** Make sure the **VALVE Pulp Bold** font is installed if you want the exact original Deadlock keycap typography (After Effects will fall back to a default font otherwise).

---

## Uninstallation

Double-click **`uninstall.bat`** from the extracted installer folder (or delete `%APPDATA%\Adobe\CEP\extensions\com.keybindmouse.studio`) and restart After Effects.

---

## Quick Usage Guide

1. **Insert a Keybind**: Click **Listen Keyboard** → press any key (e.g. `B`, `SHIFT`, `SPACE`).
2. **Animate a Key Press**: Select the key layer → move the playhead to the press frame → click **Press (Dark + Zoom Out)**.
3. **Hold a Key Longer**: Keep the key selected → move the playhead forward to the release point → click **Extend Held Key**.
4. **Insert a Mouse Action**: Switch to the **Mouse** tab → click **Left Click**, **Right Click**, **Wheel Click**, **Scroll**, **Scroll Up Only**, or **Scroll Down Only**.
5. **Customize Defaults**: Click the **⚙ Settings** icon in the top-right corner to adjust default Key Scale, Mouse Scale, Zoom Out speed (frames), and Zoom Out depth (%).

---

## Publishing Updates (For Maintainers)

1. Update `"version"` in `version.json` and `CSXS/manifest.xml`.
2. Commit and push your changes to `main`.
3. Run `.\release.ps1` in PowerShell — it packages both the full installer ZIP and the lightweight auto-update ZIP and publishes them to GitHub Releases. Every installed panel will automatically notify users and update in 1 click.
