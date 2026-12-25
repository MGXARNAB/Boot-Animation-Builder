# BootFrame Studio (Web Edition)

[![Launch](https://img.shields.io/badge/Launch-Web%20Studio-0b57d0?style=for-the-badge&logo=googlechrome&logoColor=white)](https://mgxarnab.github.io/Boot-Animation-Builder/web-edition/)
[![Version](https://img.shields.io/badge/version-1.2.0-7c4dff?style=for-the-badge)](#changelog)
[![Christmas Theme](https://img.shields.io/badge/Christmas%20Theme-Live-c62839?style=for-the-badge)](#changelog)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-Zero-4caf50?style=for-the-badge)](#)
[![License](https://img.shields.io/badge/License-GPL--3.0-blue?style=for-the-badge)](../LICENSE)

The zero-install browser port of **[BootFrame Studio](../README.md)** *(formerly Boot Animation Builder / Boot Animation Studio)*. Build, preview, and package **KernelSU / Magisk / APatch** boot animation modules directly on Android or desktop — 100% client-side with no uploads.

## Quick Start

- **Launch Online:** [Open BootFrame Studio Web](https://mgxarnab.github.io/Boot-Animation-Builder/web-edition/)
- **Run Locally:** `python3 -m http.server 8080` → open `http://localhost:8080`

## Highlights

- **100% Client-Side** — HTML5 Video + OffscreenCanvas Web Workers and built-in `ZIP_STORED` engine (no Python or FFmpeg).
- **Sequence & ZIP Modes** — Combine up to 3 clips (**Intro → Video → Loop**), repack premade `bootanimation.zip` files (auto-fixing compression, BOM, and CRLF), or use donor module templates.
- **Live Device Preview** — Accurate `Crop / Fit / Fill` scaling, portrait & landscape ratios, interactive timeline scrubber, **Boot** sequence preview, **Mark In**, and display cutouts.
- **Material 3 & Christmas Theme** — Light, Dark, AMOLED, and toggleable **Christmas (Festive Pine & Winter Snow)** themes with 6 accent palettes across Desktop, Tablet, and Mobile.

> **Mobile tip:** Use **JPG** or **24–30 FPS** for longer clips to keep browser RAM usage low.

## Changelog

### `v1.2.0` — BootFrame Studio Rebrand, Christmas Theme & Major Fixes
- **Renamed to BootFrame Studio** with automatic `bas_prefs_v1` → `bootframe_web_prefs_v1` settings migration.
- **Christmas Theme:** Toggleable **Festive Pine** and **Winter Snow** themes via the header snowflake button, candy-cane build progress bar, WCAG AA contrast, and optional click-through snowfall (silent, `prefers-reduced-motion` aware).
- **Preview & Controls:** Fixed live preview to honor `Crop / Fit / Fill` scaling and landscape ratios, added interactive timeline scrubbing, **Boot** full-sequence preview, **Mark In**, output size estimates, and Copy SHA / Copy Log buttons.
- **Bug Fixes & Accessibility:** Blocked `c 0` infinite-loop bootloops, added UTF-8 BOM detection and nested part support, fixed clip-switch seek races and loop EOF playback, sanitized Windows reserved filenames, replaced blocking `alert()` popups with toasts, and added ARIA landmarks.

### `v1.1.0` — Faster Rendering, M3 Motion & Hardening
- Parallel Web Worker rendering with single-decoder reuse and mobile memory caps.
- Material 3 Expressive spring motion, ink ripples, proportional preview, premade vs. video lock, and ZIP-bomb / risky donor script checks.

## Credits & License

- **Original Author:** [mgxarnab](https://github.com/MGXARNAB) · [@aosp_arnab](https://instagram.com/aosp_arnab)
- **Web Porter:** **Cyber** · [@CYBER6756](https://t.me/CYBER6756)
- **License:** [GPL-3.0](../LICENSE) — *Flash at your own risk; always back up first.*
