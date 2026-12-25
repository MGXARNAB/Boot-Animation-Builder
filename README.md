# BootFrame Studio

[![Version](https://img.shields.io/badge/version-3.1.0-7c4dff?style=for-the-badge)](https://github.com/MGXARNAB/Boot-Animation-Builder)
[![Web App](https://img.shields.io/badge/Web%20App-Launched-0b57d0?style=for-the-badge&logo=googlechrome&logoColor=white)](https://mgxarnab.github.io/Boot-Animation-Builder/web-edition/)
[![Platforms](https://img.shields.io/badge/Platforms-Windows%2010%2F11%20%7C%20Linux-2eb872?style=for-the-badge)](#how-to-run)
[![Christmas Theme](https://img.shields.io/badge/Christmas%20Theme-Live-c62839?style=for-the-badge)](#changelog)
[![License](https://img.shields.io/badge/License-GPL--3.0-blue?style=for-the-badge)](LICENSE)

**BootFrame Studio** *(formerly Boot Animation Builder / Boot Animation Studio)* is a Material 3 studio for building, previewing, and packaging verified **KernelSU / KernelSU Next / Magisk / APatch** Android boot animation modules.

> **Renamed & Holiday Update:** Now **BootFrame Studio** with native **Windows 10/11 + Linux** support, automatic v2.x settings/cache migration, and a toggleable **Christmas Theme** (*Festive Pine* & *Winter Snow* with optional reduced-motion-safe snowfall).

---

## How to Run

### Option 1: Web App *(Zero Setup — No Terminal Needed)*

Works on **Android, Windows, macOS, and Linux** straight in Chrome, Brave, Edge, or Firefox:
- **Open:** [BootFrame Studio Web App](https://mgxarnab.github.io/Boot-Animation-Builder/web-edition/) · [Web Edition Docs](web-edition/README.md)

### Option 2: Windows 10 / 11 *(One-Command Setup)*

1. Press **`Win + X`** and click **Terminal** (or **Windows PowerShell**).
2. Copy, paste, and press **Enter** — it installs Python/FFmpeg if missing, downloads the app, and opens it for you:
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/MGXARNAB/Boot-Animation-Builder/main/scripts/install_windows.ps1 | iex"
   ```
3. **To run again later:** Open `BootFrame-Studio\scripts\` and double-click **`start_windows.bat`** (or run `python bootframe.py --app`).

### Option 3: Linux *(One-Command Setup — `apt`, `dnf`, `pacman`, `zypper`)*

1. Open **Terminal** (`Ctrl + Alt + T`).
2. Copy, paste, and press **Enter** (type your password if asked) — it installs missing packages and opens the app automatically:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/MGXARNAB/Boot-Animation-Builder/main/scripts/install_linux.sh | bash
   ```
3. **To run again later:**
   ```bash
   cd BootFrame-Studio && ./scripts/start_linux.sh
   ```

> **Android / Termux Users:** Don't run the Python desktop app in Termux — use the [Web App](https://mgxarnab.github.io/Boot-Animation-Builder/web-edition/) instead.

---

## Key Features

- **Multi-Clip Builder** — Combine up to 3 videos (**Intro → Video → Loop**) with trim, pause, repeat, and single-clip Intro + Loop split controls.
- **Premade & Donor ZIPs** — Package existing `bootanimation.zip` files with automatic `ZIP_STORED` and BOM/CRLF repair into `system/product/media/` (plus optional `bootanimation-dark.zip`).
- **Safe `desc.txt` Templates** — Standard (`p`), Complete Intro (`c + p`), Complete All (`c + c + p`), or Custom directives with infinite-loop bootloop protection.
- **Live Preview & Themes** — Proportional preview with device cutouts, timeline scrubber, responsive layout, and Light / Dark / AMOLED / **Christmas** themes.

---

## Project Structure

```text
BootFrame-Studio/
├── bootframe.py            # Main launcher
├── app.py                  # Legacy shim -> bootframe.py
├── installer.sh            # Legacy shim -> scripts/install_linux.sh
├── installer.py            # Legacy shim -> scripts/install.py
├── pyproject.toml          # Python package configuration
├── README.md
├── docs/
│   └── CHANGELOG.md
├── scripts/
│   ├── install.py          # Cross-platform installer
│   ├── install_linux.sh    # Linux one-command setup
│   ├── install_windows.ps1 # Windows one-command setup
│   ├── start_linux.sh      # Linux launcher
│   └── start_windows.bat   # Windows launcher
├── src/
│   └── bootframe/
│       ├── __init__.py
│       ├── __main__.py
│       └── server.py       # Flask backend & FFmpeg pipeline
├── tests/
│   └── test_bootframe.py   # Automated test suite
└── ui/
    ├── index.html
    ├── style.css
    └── app.js
```

---

## Changelog

### Desktop Edition `v3.0.0` — BootFrame Studio, Windows Support & Christmas Theme
- **Renamed to BootFrame Studio:** Platform-neutral rebrand with clean `src/` + `scripts/` + `ui/` + `docs/` + `tests/` structure and non-destructive v2.x settings/cache migration.
- **Christmas Theme:** Toggleable **Festive Pine** and **Winter Snow** palettes via the topbar snowflake button, candy-cane build bar, WCAG AA contrast, and optional click-through snowfall (silent, `prefers-reduced-motion` aware).
- **Windows 10/11 & Multi-Distro Linux:** Added Windows PowerShell + batch scripts and multi-distro Linux setup (`winget`/portable FFmpeg + `apt`/`dnf`/`pacman`/`zypper`).
- **Fixes & Hardening:** Blocked `c 0` infinite loops, tightened CSRF/origin checks, fixed ZIP handle leaks and Windows port binding, aborted sibling FFmpeg workers on error, added SSE resume, improved mobile/accessibility support, and added automated tests.

### Desktop Edition `v2.3.0` — Desktop Studio & Turbo Backend
- 3-pane desktop shell, dot-grid preview canvas, timeline scrubber, M3 segmented toggles, parallel FFmpeg rendering, single-pass `ZIP_STORED` packing, and stricter `module.prop` validation.

### Web Edition `v1.1.0` — Faster Rendering & Hardening
- Parallel Web Worker rendering, M3 Expressive spring motion, proportional preview, premade/video lock, and ZIP-bomb/path safety checks.

---

## Disclaimer

> Your warranty is now void. We are NOT responsible for bricked devices, bootloops, corrupted partitions, or dead SD cards. Back up before flashing any KernelSU, Magisk, or APatch module.

## Credits & License

- **Author:** [@mgxarnab](https://github.com/MGXARNAB) · Instagram: [@aosp_arnab](https://instagram.com/aosp_arnab)
- **Web Edition Porter:** **Cyber** · Telegram: [@CYBER6756](https://t.me/CYBER6756)
- **License:** [GNU General Public License v3.0 (GPL-3.0)](LICENSE)
