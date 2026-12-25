# Changelog

## v3.0.0 — Cross-Platform Release (BootFrame Studio)

### Renamed (Platform-Neutral)
- Renamed from **Boot Animation Studio** to **BootFrame Studio** (`bootframe.py`, `pyproject.toml`, UI, docs, and installers).
- Added non-destructive upgrade migration for existing v2.x installs (`.bootanim_studio_work` -> `.bootframe_studio_work` and `bas_desktop_v2_prefs` -> `bootframe_studio_prefs_v1`), plus compatibility shims (`app.py`, `installer.py`, `installer.sh`).

### Security & Bug Fixes
- Hardened CSRF/origin guard to reject `Origin: null`, cross-origin `Referer`, and `Sec-Fetch-Site: cross-site`.
- Blocked `c 0` uninterruptible infinite loops in `desc.txt` generation and UI clip controls.
- Fixed nested ZIP file handle leak in `verify_module_zip()` that caused Windows lock errors.
- Aborted sibling FFmpeg workers immediately if any clip fails during parallel builds.
- Blocked overwriting input premade/donor ZIPs when output path matches source path.
- Added UTF-8 BOM handling and nested part folder support (`anim/part0`) for premade ZIPs.
- Added `setpts=PTS-STARTPTS` and legacy `tags.rotate` support in FFmpeg/FFprobe helpers.
- Added SSE `Last-Event-ID` support to avoid duplicate log replays on reconnect.
- Protected active session uploads during cache cleanup.
- Added JSON error handlers for HTTP `413` and `/api/*` `500` responses.
- Fixed video preview seek race before `loadedmetadata`, loop EOF behavior, start clamping, and split sync.
- Removed hard `<900px` lockout gate and implemented responsive tablet/mobile layout + ARIA/keyboard accessibility improvements.
- Added cross-platform shutdown signal handlers (`SIGINT`, `SIGTERM`, `SIGBREAK`) and `atexit` child-process cleanup.

### Windows 10/11 & Multi-Distro Linux Support
- Fixed Windows port binding (`SO_EXCLUSIVEADDRUSE`), Defender lock retries, UTF-8 console encoding, bare drive paths (`C:`), and Chromium/Edge/Brave discovery.
- Added Windows FFmpeg auto-discovery (`PATH`, `./bin`, WinGet, Scoop, Chocolatey, live Registry `Path`).
- Added `install.py` (Windows + Linux `apt`/`dnf`/`pacman`/`zypper`), `install_linux.sh`, `install_windows.ps1`, `start_linux.sh`, and `start_windows.bat`.

### Christmas Theme
- Added high-contrast **Christmas (Festive Pine)** and **Christmas (Winter Snow)** themes with a topbar toggle button and optional gentle snowfall (respects `prefers-reduced-motion`, `pointer-events: none`, no autoplay sound).
