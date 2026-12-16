# Boot Animation Builder

[![Version](https://img.shields.io/badge/version-2.2.1-7c4dff?style=for-the-badge)](https://github.com/MGXARNAB/Boot-Animation-Builder)
[![Web App](https://img.shields.io/badge/Web%20App-Launched-0b57d0?style=for-the-badge&logo=googlechrome&logoColor=white)](https://mgxarnab.github.io/Boot-Animation-Builder/web-edition/)
[![Linux](https://img.shields.io/badge/Linux-Debian%20%7C%20Ubuntu%20%7C%20Mint-4caf50?style=for-the-badge&logo=linux&logoColor=white)](#linux-desktop-edition)
[![License](https://img.shields.io/badge/License-GPL--3.0-blue?style=for-the-badge)](LICENSE)

A modern **Material 3** studio for building, previewing, and packaging verified **KernelSU / KernelSU Next / Magisk / APatch** Android boot animation modules.

---

## Web App (Launched!)

The zero-install **Browser / Web App** is now live — build boot animation modules directly on **Android, Windows, macOS, or Linux** with no Python, FFmpeg, or file uploads required.

- **Launch Web App:** [Open Boot Animation Studio](https://mgxarnab.github.io/Boot-Animation-Builder/web-edition/)
- **Web Edition Docs:** [Read the Web Edition README](web-edition/README.md)
- **Repository:** [MGXARNAB/Boot-Animation-Builder](https://github.com/MGXARNAB/Boot-Animation-Builder)

### How to Use the Web App
1. Open the [Web App](https://mgxarnab.github.io/Boot-Animation-Builder/web-edition/) in Chrome, Brave, Edge, or Firefox.
2. Pick up to 3 videos (**Intro → Video → Loop**), a premade `bootanimation.zip`, or a donor module ZIP.
3. Adjust canvas size, FPS, scaling, and `desc.txt` template, then preview live.
4. Tap **Build module** and download your ready-to-flash `.zip`.

---

## Key Features

- **Multi-Clip Sequence Builder** — Combine up to 3 videos with automatic **Intro → Video → Loop** ordering, trim/pause/play-count controls, and single-clip Intro + Loop splitting.
- **`desc.txt` Templates** — Standard (`p`), Complete Intro (`c + p`), Complete Intro & Video (`c + c + p`), or Custom directives with strict ASCII + Unix LF formatting.
- **Premade & Donor ZIP Support** — Package existing `bootanimation.zip` files straight into `system/product/media/` (with optional `bootanimation-dark.zip`) and automatic `ZIP_STORED` + LF repair.
- **Live Device Preview** — Accurate aspect-ratio device frame, display cutouts (Waterdrop, Center/Left Punch, Dual Pill, None), and trimmed playback.
- **Material 3 UI** — Light, Dark, and AMOLED themes with full tonal accent palettes across Desktop, Tablet, and Mobile.

---

## Linux Desktop Edition

Best for high-resolution or long PNG animations using native multi-threaded **FFmpeg**.

- **Supported OS:** Debian, Ubuntu, Linux Mint (`apt`-based Linux)
- **Dependencies:** Installed automatically (Python 3, Flask, Pillow, FFmpeg/FFprobe, ZIP/UnZIP, `xdg-utils`, Chromium)

> **Android / Termux Users:** Do **not** run the Python desktop app in Termux (unsupported). Use the [Web App](https://mgxarnab.github.io/Boot-Animation-Builder/web-edition/) directly in your browser instead.

### One-Command Setup

```bash
curl -fsSL https://raw.githubusercontent.com/MGXARNAB/Boot-Animation-Builder/main/installer.sh | bash
```

### Direct Python Installer *(if Python 3 is already installed)*

```bash
curl -fsSL https://raw.githubusercontent.com/MGXARNAB/Boot-Animation-Builder/main/installer.py | python3
```

### Run Again Later

```bash
cd Boot-Animation-Builder && python3 app.py --app
```

---

## Disclaimer

> Your warranty is now void. We are NOT responsible for bricked devices, bootloops, corrupted partitions, or dead SD cards. Always make a backup before flashing any KernelSU, Magisk, or APatch module.

---

## Credits & License

- **Original Author:** [@mgxarnab](https://github.com/MGXARNAB) · Instagram: [@aosp_arnab](https://instagram.com/aosp_arnab)
- **Web Edition Porter:** **Cyber** · Telegram: [@CYBER6756](https://t.me/CYBER6756)
- **License:** [GNU General Public License v3.0 (GPL-3.0)](LICENSE)