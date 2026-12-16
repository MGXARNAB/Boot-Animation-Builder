# Boot Animation Builder

[![Version](https://img.shields.io/badge/version-2.2.1-7c4dff?style=for-the-badge)](https://github.com/MGXARNAB/Boot-Animation-Builder)
[![OS](https://img.shields.io/badge/OS-Debian%20%7C%20Ubuntu%20%7C%20Linux%20Mint-4caf50?style=for-the-badge&logo=linux&logoColor=white)](#requirements)
[![License](https://img.shields.io/badge/License-GPL--3.0-blue?style=for-the-badge)](LICENSE)

A modern **Material 3 Expressive** web studio for building, previewing, and packaging verified **KernelSU / KernelSU Next / Magisk / APatch** Android boot animation modules.

---

## Features

- **Multi-Clip Sequence Builder** — Combine up to 3 videos (**Intro → Video → Loop**) with automatic ordering, per-clip trim/duration/pause/play-count controls, and optional single-clip Intro + Loop splitting.
- **Fixed `desc.txt` Templates** — Choose between **Standard (`p`)**, **Complete Intro (`c + p`)**, **Complete Intro & Video (`c + c + p`)**, or **Custom** directives with strict ASCII + Unix LF formatting.
- **Premade `bootanimation.zip` Mode** — Drop an existing `bootanimation.zip` to package straight into `system/product/media/` (plus optional `bootanimation-dark.zip`) with automatic `ZIP_STORED` and LF repair.
- **Live Device Preview** — Full-height device frame preview with exact canvas dimensions, proportional cutouts (Waterdrop, Center/Left Punch, Dual Pill, None), and synchronized playback.
- **Parallel FFmpeg Engine** — Multi-threaded frame rendering, fast `ZIP_STORED` packaging, and automatic module integrity + SHA-256 verification.
- **Material 3 Expressive UI** — Solid tonal surfaces (zero glassmorphism), 5 accent color seeds, Light / Dark / AMOLED modes, and interactive timeline scrubbing.

---

## Requirements

- **OS:** Debian, Ubuntu, or Linux Mint (`apt`-based Linux)
- **Dependencies:** Installed automatically by the one-line setup script (Python 3, Flask, Pillow, FFmpeg/FFprobe, ZIP/UnZIP, `xdg-utils`, and Chromium for desktop app mode)

> **Warning — Do NOT run in Termux:**
> The app may include Termux code paths, but completely ignore them and **do not run it in Termux** or the app will be bugged as hell. Termux support will be fixed in a future update.

---

## How to Use

### New to Linux? (One-Command Setup)

Don't worry about cloning repos or installing dependencies manually. Open your **Terminal** (on Debian, Ubuntu, or Linux Mint), paste this single command, and press **Enter**:

```bash
curl -fsSL https://raw.githubusercontent.com/MGXARNAB/Boot-Animation-Builder/main/installer.sh | bash
```

It will automatically install Python 3 (if missing), set up all required dependencies, download Boot Animation Builder, and launch the studio for you.

### Already Have Python 3? (Direct Python Installer)

If Python 3 is already installed on your system, you can run `installer.py` directly:

```bash
curl -fsSL https://raw.githubusercontent.com/MGXARNAB/Boot-Animation-Builder/main/installer.py | python3
```

### Run Again Later

Once installed, open the studio anytime with:

```bash
cd Boot-Animation-Builder && python3 app.py --app
```

---

## Disclaimer

> Your warranty is now void. I am NOT responsible for bricked devices, bootloops, corrupted partitions, or dead SD cards. Always make a backup before flashing any KernelSU or Magisk module.

---

## Credits & License

- **Developer:** [@mgxarnab](https://github.com/MGXARNAB) · Instagram: [@aosp_arnab](https://instagram.com/aosp_arnab)
- **License:** [GNU General Public License v3.0 (GPL-3.0)](LICENSE)
