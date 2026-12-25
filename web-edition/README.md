# BootFrame Studio (Web Edition)

[![Launch](https://img.shields.io/badge/Launch-Web%20Studio-0b57d0?style=for-the-badge&logo=googlechrome&logoColor=white)](https://mgxarnab.github.io/Boot-Animation-Builder/web-edition/)
[![Version](https://img.shields.io/badge/version-1.4.0-7c4dff?style=for-the-badge)](#changelog)
[![Winter Night Workshop](https://img.shields.io/badge/Christmas%20Theme-Winter%20Night%20Workshop-9e2336?style=for-the-badge)](#winter-night-workshop-theme)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-Zero-4caf50?style=for-the-badge)](#)
[![License](https://img.shields.io/badge/License-GPL--3.0-blue?style=for-the-badge)](../LICENSE)

The zero-install browser port of **[BootFrame Studio](../README.md)** *(formerly Boot Animation Builder / Boot Animation Studio)*. Build, preview, and package **KernelSU / Magisk / APatch** boot animation modules directly on Android or desktop — 100% client-side with no uploads.

## Quick Start

- **Launch Online:** [Open BootFrame Studio Web](https://mgxarnab.github.io/Boot-Animation-Builder/web-edition/)
- **Run Locally:** `python3 -m http.server 8080` → open `http://localhost:8080`

## Winter Night Workshop Theme

Click the **🎄** tree icon in the topbar anytime to switch between normal mode and **Winter Night Workshop** — a calm, cosy holiday look designed to stay out of your way:

- **Cosy palette:** Deep pine green header, warm cream background, berry red buttons, and subtle gold accents (plus a **Dark Pine** variant in the Appearance popover).
- **Header touches:** Perfectly round, softly glowing fairy lights along the header and a neatly fitted Santa hat on the logo.
- **Real crystal snowflakes:** Three offscreen-cached 6-point rotating crystal snowflake designs that drift slowly, never block clicks (`pointer-events: none`), pause when hidden, respect `prefers-reduced-motion`, and have an off switch (zero audio).
- **Clean festive states:** Spinning snowflake during scans/builds, a cosy snowman saying **"Nothing here yet"** inside the empty preview stage, and a gift box that pops open when a build finishes.
- **Plain, clear errors:** Neutral parchment/amber error banners so berry red buttons never look like warnings.

## Highlights

- **Material 3 Expressive Workspace** — 3-pane tonal desktop shell (adapting cleanly to tablet & mobile), dot-grid preview stage with sculpted phone bezel, connected segmented controls (`Crop / Fit / Fill`, `.PNG / .JPG`), and accent color swatches.
- **100% Client-Side** — HTML5 Video + OffscreenCanvas Web Workers and built-in `ZIP_STORED` engine (no Python or FFmpeg).
- **Sequence & ZIP Modes** — Combine up to 3 clips (**Intro → Video → Loop**), repack premade `bootanimation.zip` files (auto-fixing compression, BOM, and CRLF), or use donor module templates.

> **Mobile tip:** Use **JPG** or **24–30 FPS** for longer clips to keep browser RAM usage low.

## Changelog

### `v1.4.0` — Real Crystal Snowflakes & Material 3 Expressive UI Overhaul
- **Real 6-Point Crystal Snowflakes:** Replaced circular dots with 3 offscreen-cached rotating 6-pointed branched crystal sprites rendered with crisp edges on both cream and dark surfaces.
- **Fixed Header Lights & Santa Hat:** Replaced the stretched SVG light strand with properly proportioned glowing bulbs beneath a repeating scalloped wire, and adjusted logo spacing so the Santa hat never clips at the top edge.
- **Material 3 Expressive UI Overhaul:** Upgraded the Web Edition to the 3-pane tonal workspace, dot-grid studio preview canvas with hardware bezel keys, connected segmented toggles, color swatch selector, de-cluttered preview-only snowman empty state, and refined warm cream + deep pine + berry red + brushed gold palette.

### `v1.3.0` — Winter Night Workshop Theme
- Added **Winter Night Workshop** Christmas theme, **🎄** header toggle, spinning snowflake loaders, pop-open gift box build success banner, and plain neutral/amber error styling.

### `v1.2.0` — BootFrame Studio Rebrand & Major Fixes
- Renamed to **BootFrame Studio** with automatic `bas_prefs_v1` → `bootframe_web_prefs_v1` settings migration, live `Crop / Fit / Fill` preview, timeline scrubbing, **Boot** sequence preview, **Mark In**, `c 0` bootloop guard, UTF-8 BOM detection, and ARIA accessibility.

### `v1.1.0` — Faster Rendering, M3 Motion & Hardening
- Parallel Web Worker rendering with single-decoder reuse, mobile memory caps, spring motion, premade vs. video lock, and ZIP-bomb / risky donor script checks.

## Credits & License

- **Original Author:** [mgxarnab](https://github.com/MGXARNAB) · [@aosp_arnab](https://instagram.com/aosp_arnab)
- **Web Porter:** **Cyber** · [@CYBER6756](https://t.me/CYBER6756)
- **License:** [GPL-3.0](../LICENSE) — *Flash at your own risk; always back up first.*
