# BootFrame Studio (Web Edition)

[![Launch](https://img.shields.io/badge/Launch-Web%20Studio-0b57d0?style=for-the-badge&logo=googlechrome&logoColor=white)](https://mgxarnab.github.io/Boot-Animation-Builder/web-edition/)
[![Version](https://img.shields.io/badge/version-1.3.0-7c4dff?style=for-the-badge)](#changelog)
[![Winter Night Workshop](https://img.shields.io/badge/Christmas%20Theme-Winter%20Night%20Workshop-9b2234?style=for-the-badge)](#winter-night-workshop-theme)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-Zero-4caf50?style=for-the-badge)](#)
[![License](https://img.shields.io/badge/License-GPL--3.0-blue?style=for-the-badge)](../LICENSE)

The zero-install browser port of **[BootFrame Studio](../README.md)** *(formerly Boot Animation Builder / Boot Animation Studio)*. Build, preview, and package **KernelSU / Magisk / APatch** boot animation modules directly on Android or desktop — 100% client-side with no uploads.

## Quick Start

- **Launch Online:** [Open BootFrame Studio Web](https://mgxarnab.github.io/Boot-Animation-Builder/web-edition/)
- **Run Locally:** `python3 -m http.server 8080` → open `http://localhost:8080`

## Winter Night Workshop Theme

Click the **🎄** tree icon in the header anytime to switch between normal mode and **Winter Night Workshop** — a calm, cosy holiday look designed to stay out of your way:

- **Cosy palette:** Deep pine green header, warm cream background, berry red buttons, and subtle gold accents (with a **Dark Pine** variant also in the Appearance menu).
- **Header touches:** A thin string of softly glowing lights along the header and a little Santa hat on the logo.
- **Gentle snow:** A few slow flakes that never block clicks (`pointer-events: none`), with an off switch in the menu and automatic `prefers-reduced-motion` support (zero audio).
- **Festive states:** A spinning snowflake while scanning/building, a cosy snowman saying **"Nothing here yet"** on empty screens, and a gift box that pops open when a build finishes.
- **Plain, clear errors:** Warnings and error messages use neutral slate/amber styling so berry red buttons never look like errors.

## Highlights

- **100% Client-Side** — HTML5 Video + OffscreenCanvas Web Workers and built-in `ZIP_STORED` engine (no Python or FFmpeg).
- **Sequence & ZIP Modes** — Combine up to 3 clips (**Intro → Video → Loop**), repack premade `bootanimation.zip` files (auto-fixing compression, BOM, and CRLF), or use donor module templates.
- **Live Device Preview** — Accurate `Crop / Fit / Fill` scaling, portrait & landscape ratios, interactive timeline scrubber, **Boot** sequence preview, **Mark In**, and display cutouts.

> **Mobile tip:** Use **JPG** or **24–30 FPS** for longer clips to keep browser RAM usage low.

## Changelog

### `v1.3.0` — Winter Night Workshop Theme
- Added **Winter Night Workshop** Christmas theme: deep pine green header, cream background, berry red buttons, small gold accents, glowing header light strand, Santa hat on logo, and **🎄** header toggle.
- Added calm, sparse slow snowfall with an off switch (click-through and `prefers-reduced-motion` safe).
- Added spinning snowflake loading indicators, snowman **"Nothing here yet"** empty states, and a pop-open gift box animation on build success.
- Styled error messages and disclaimers in plain, clear neutral/amber tones so berry red buttons stay distinct from warnings.

### `v1.2.0` — BootFrame Studio Rebrand & Major Fixes
- Renamed to **BootFrame Studio** with automatic `bas_prefs_v1` → `bootframe_web_prefs_v1` settings migration.
- Fixed live preview to honor `Crop / Fit / Fill` scaling and landscape ratios, added interactive timeline scrubbing, **Boot** sequence preview, **Mark In**, size estimates, and Copy SHA / Copy Log buttons.
- Blocked `c 0` infinite-loop bootloops, added UTF-8 BOM detection and nested part support, fixed clip-switch seek races and loop EOF playback, sanitized Windows reserved filenames, replaced blocking `alert()` popups with toasts, and added ARIA landmarks.

### `v1.1.0` — Faster Rendering, M3 Motion & Hardening
- Parallel Web Worker rendering with single-decoder reuse, mobile memory caps, Material 3 Expressive spring motion, proportional preview, premade vs. video lock, and ZIP-bomb / risky donor script checks.

## Credits & License

- **Original Author:** [mgxarnab](https://github.com/MGXARNAB) · [@aosp_arnab](https://instagram.com/aosp_arnab)
- **Web Porter:** **Cyber** · [@CYBER6756](https://t.me/CYBER6756)
- **License:** [GPL-3.0](../LICENSE) — *Flash at your own risk; always back up first.*
