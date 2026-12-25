#!/usr/bin/env python3
"""
BootFrame Studio — Cross-Platform Installer & Updater
=====================================================
Supports:
  - Windows 10 / 11 (winget, choco, scoop, or portable FFmpeg fallback)
  - Linux desktops (apt, dnf, pacman, zypper)

License: GNU General Public License v3.0 (GPL-3.0)
Developer: @mgxarnab | Instagram: @aosp_arnab

Options:
  python install.py --dir ~/BootFrame-Studio
  python install.py --repo MGXARNAB/Boot-Animation-Builder --branch main
  python install.py --local            # Setup dependencies for local checkout only (no GitHub download)
  python install.py --no-launch
"""

from __future__ import annotations

import argparse
import http.client
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
import zipfile


IS_WINDOWS = os.name == "nt" or sys.platform == "win32"


def enable_console_features() -> bool:
    """Configure UTF-8 console output and enable Windows VT100 ANSI colors."""
    for stream_name in ("stdout", "stderr"):
        stream = getattr(sys, stream_name, None)
        if stream is not None and hasattr(stream, "reconfigure"):
            try:
                stream.reconfigure(encoding="utf-8", errors="replace")
            except Exception:
                pass

    is_tty = bool(getattr(sys.stdout, "isatty", lambda: False)())
    if not is_tty:
        return False

    if IS_WINDOWS:
        try:
            import ctypes

            kernel32 = ctypes.windll.kernel32
            handle = kernel32.GetStdHandle(-11)
            mode = ctypes.c_uint32()
            if kernel32.GetConsoleMode(handle, ctypes.byref(mode)):
                kernel32.SetConsoleMode(handle, mode.value | 0x0004)
                return True
        except Exception:
            return False
    return True


IS_TTY = enable_console_features()
UTF8_OK = (getattr(sys.stdout, "encoding", "") or "").lower().replace("-", "") == "utf8"

APP_NAME = "BootFrame Studio"
DEFAULT_GITHUB_REPO = "MGXARNAB/Boot-Animation-Builder"
DEFAULT_GITHUB_BRANCH = "main"
WINDOWS_PORTABLE_FFMPEG_URL = "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip"

REQUIRED_STUDIO_FILES = [
    "bootframe.py",
    "src/bootframe/server.py",
    "ui/index.html",
    "ui/style.css",
    "ui/app.js",
]

PYTHON_PIP_FALLBACKS = [
    ("flask", "flask", "Flask"),
    ("werkzeug", "werkzeug", "Werkzeug"),
]

# Multi-distro Linux package manager definitions
LINUX_PM_SPECS = {
    "apt": {
        "check_bin": "apt-get",
        "packages": [
            ("python3", "Python 3 runtime"),
            ("python3-pip", "Python pip"),
            ("python3-flask", "Flask web server"),
            ("python3-werkzeug", "Werkzeug WSGI utilities"),
            ("ffmpeg", "FFmpeg & FFprobe media engine"),
            ("xdg-utils", "Desktop folder opener"),
            ("ca-certificates", "TLS root certificates"),
        ],
    },
    "dnf": {
        "check_bin": "dnf",
        "packages": [
            ("python3", "Python 3 runtime"),
            ("python3-pip", "Python pip"),
            ("python3-flask", "Flask web server"),
            ("ffmpeg-free", "FFmpeg media engine"),
            ("xdg-utils", "Desktop folder opener"),
            ("ca-certificates", "TLS root certificates"),
        ],
    },
    "pacman": {
        "check_bin": "pacman",
        "packages": [
            ("python", "Python 3 runtime"),
            ("python-pip", "Python pip"),
            ("python-flask", "Flask web server"),
            ("ffmpeg", "FFmpeg & FFprobe media engine"),
            ("xdg-utils", "Desktop folder opener"),
            ("ca-certificates", "TLS root certificates"),
        ],
    },
    "zypper": {
        "check_bin": "zypper",
        "packages": [
            ("python3", "Python 3 runtime"),
            ("python3-pip", "Python pip"),
            ("ffmpeg", "FFmpeg & FFprobe media engine"),
            ("xdg-utils", "Desktop folder opener"),
            ("ca-certificates", "TLS root certificates"),
        ],
    },
}

CHROMIUM_BINARIES = [
    "google-chrome",
    "google-chrome-stable",
    "chromium",
    "chromium-browser",
    "brave-browser",
    "microsoft-edge",
    "microsoft-edge-stable",
    "chrome",
    "msedge",
    "brave",
]

MAX_ARCHIVE_BYTES = 250 * 1024 * 1024
DOWNLOAD_CHUNK = 64 * 1024
SUBPROC_FLAGS = getattr(subprocess, "CREATE_NO_WINDOW", 0) if IS_WINDOWS else 0

RESET = "\033[0m" if IS_TTY else ""
BOLD = "\033[1m" if IS_TTY else ""
DIM = "\033[2m" if IS_TTY else ""
CYAN = "\033[96m" if IS_TTY else ""
BLUE = "\033[94m" if IS_TTY else ""
GREEN = "\033[92m" if IS_TTY else ""
YELLOW = "\033[93m" if IS_TTY else ""
RED = "\033[91m" if IS_TTY else ""
HIDE_CURSOR = "\033[?25l" if IS_TTY else ""
SHOW_CURSOR = "\033[?25h" if IS_TTY else ""

SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"] if UTF8_OK else ["|", "/", "-", "\\"]
OK_ICON = "✔" if UTF8_OK else "[OK]"
FAIL_ICON = "✖" if UTF8_OK else "[X]"
ARROW_ICON = "▸" if UTF8_OK else ">"


def clear_screen() -> None:
    if IS_TTY:
        os.system("cls" if IS_WINDOWS else "clear")


def print_banner() -> None:
    print(f"{CYAN}{BOLD}")
    if UTF8_OK:
        print("  ╭──────────────────────────────────────────────────────────╮")
        print("  │          BOOTFRAME STUDIO — CROSS-PLATFORM SETUP         │")
        print("  │     Windows 10/11 & Linux dependency setup + updater     │")
        print("  ╰──────────────────────────────────────────────────────────╯")
    else:
        print("  +----------------------------------------------------------+")
        print("  |          BOOTFRAME STUDIO -- CROSS-PLATFORM SETUP        |")
        print("  |     Windows 10/11 & Linux dependency setup + updater     |")
        print("  +----------------------------------------------------------+")
    print(f"{RESET}")


def section(title: str) -> None:
    rule = "─" * 58 if UTF8_OK else "-" * 58
    print(f"\n  {BLUE}{BOLD}{ARROW_ICON} {title}{RESET}")
    print(f"  {DIM}{rule}{RESET}")


def run_with_spinner(
    cmd: list[str],
    label: str,
    fatal: bool = True,
    extra_env: dict[str, str] | None = None,
) -> bool:
    stop_event = threading.Event()
    start_time = time.monotonic()

    def spin() -> None:
        idx = 0
        sys.stdout.write(HIDE_CURSOR)
        while not stop_event.is_set():
            elapsed = time.monotonic() - start_time
            frame = SPINNER_FRAMES[idx % len(SPINNER_FRAMES)]
            sys.stdout.write(f"\r  {CYAN}{frame}{RESET} {label} {DIM}({elapsed:.1f}s){RESET}   ")
            sys.stdout.flush()
            idx += 1
            time.sleep(0.08)

    if IS_TTY:
        t = threading.Thread(target=spin, daemon=True)
        t.start()
    else:
        print(f"  ... {label}")
        t = None

    env = {**os.environ, **(extra_env or {})}
    if not IS_WINDOWS:
        env.setdefault("DEBIAN_FRONTEND", "noninteractive")
        env.setdefault("NEEDRESTART_MODE", "a")

    try:
        proc = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            env=env,
            creationflags=SUBPROC_FLAGS,
        )
    except OSError as exc:
        stop_event.set()
        if t is not None:
            t.join()
            sys.stdout.write(SHOW_CURSOR)
        print(f"\r  {RED}{FAIL_ICON}{RESET} {label} ({exc})")
        if fatal:
            sys.exit(1)
        return False
    finally:
        stop_event.set()
        if t is not None:
            t.join()
            sys.stdout.write(SHOW_CURSOR)

    elapsed = time.monotonic() - start_time
    prefix = "\r" if IS_TTY else ""
    if proc.returncode == 0:
        sys.stdout.write(f"{prefix}  {GREEN}{OK_ICON}{RESET} {label} {DIM}({elapsed:.1f}s){RESET}            \n")
        sys.stdout.flush()
        return True

    status_word = "failed" if fatal else "skipped"
    color = RED if fatal else YELLOW
    icon = FAIL_ICON if fatal else "!"
    sys.stdout.write(f"{prefix}  {color}{icon}{RESET} {label} {color}({status_word}){RESET}            \n")
    sys.stdout.flush()

    lines_out = [ln.strip() for ln in (proc.stdout or "").splitlines() if ln.strip()]
    if lines_out:
        if fatal:
            tail = "\n".join(lines_out[-12:])
            print(f"\n{DIM}{tail}{RESET}\n")
        else:
            print(f"    {DIM}{lines_out[-1][:140]}{RESET}")
    if fatal:
        sys.exit(1)
    return False


class SudoKeepAlive:
    def __init__(self, enabled: bool):
        self.enabled = enabled
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None

    def start(self) -> None:
        if not self.enabled:
            return
        self._thread = threading.Thread(target=self._loop, daemon=True)
        self._thread.start()

    def _loop(self) -> None:
        while not self._stop.wait(45.0):
            subprocess.run(["sudo", "-n", "-v"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    def stop(self) -> None:
        self._stop.set()
        if self._thread is not None:
            self._thread.join(timeout=1.0)


def is_termux() -> bool:
    return "com.termux" in os.environ.get("PREFIX", "")


def detect_os_label() -> str:
    if IS_WINDOWS:
        return f"Windows {platform.release()} ({platform.version()})"
    os_release = Path("/etc/os-release")
    if os_release.is_file():
        data: dict[str, str] = {}
        for line in os_release.read_text(encoding="utf-8", errors="replace").splitlines():
            if "=" in line:
                k, v = line.split("=", 1)
                data[k.strip()] = v.strip().strip('"')
        return data.get("PRETTY_NAME") or data.get("NAME") or "Linux Desktop"
    return platform.platform()


def detect_linux_pm() -> str | None:
    for pm_name, spec in LINUX_PM_SPECS.items():
        if shutil.which(spec["check_bin"]):
            return pm_name
    return None


def refresh_windows_path_env() -> None:
    if not IS_WINDOWS:
        return
    try:
        import winreg  # type: ignore

        parts: list[str] = []
        for root, subkey in (
            (winreg.HKEY_LOCAL_MACHINE, r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment"),
            (winreg.HKEY_CURRENT_USER, r"Environment"),
        ):
            try:
                with winreg.OpenKey(root, subkey) as key:
                    val, _ = winreg.QueryValueEx(key, "Path")
                    if val:
                        parts.extend(p for p in os.path.expandvars(str(val)).split(";") if p)
            except OSError:
                continue
        current = [p for p in os.environ.get("PATH", "").split(";") if p]
        seen = {p.lower() for p in current}
        for p in parts:
            if p.lower() not in seen:
                current.append(p)
                seen.add(p.lower())
        os.environ["PATH"] = ";".join(current)
    except Exception:
        pass


def find_media_binary(name: str, install_dir: Path | None = None) -> str | None:
    found = shutil.which(name)
    if found:
        return found

    exe_name = f"{name}.exe" if IS_WINDOWS else name
    if install_dir:
        local_bin = install_dir / "bin" / exe_name
        if local_bin.is_file():
            return str(local_bin)

    if IS_WINDOWS:
        refresh_windows_path_env()
        found = shutil.which(name)
        if found:
            return found

        local_app = os.environ.get("LOCALAPPDATA", "")
        prog_files = os.environ.get("PROGRAMFILES", "")
        user_prof = os.environ.get("USERPROFILE", "")
        prog_data = os.environ.get("PROGRAMDATA", "")

        for d in (
            Path(r"C:\ffmpeg\bin"),
            Path(prog_files) / "ffmpeg" / "bin" if prog_files else None,
            Path(local_app) / "Microsoft" / "WinGet" / "Links" if local_app else None,
            Path(user_prof) / "scoop" / "shims" if user_prof else None,
            Path(prog_data) / "chocolatey" / "bin" if prog_data else None,
        ):
            if d is not None and (d / exe_name).is_file():
                return str(d / exe_name)

        if local_app:
            wg_pkgs = Path(local_app) / "Microsoft" / "WinGet" / "Packages"
            if wg_pkgs.is_dir():
                try:
                    for match in wg_pkgs.glob(f"*FFmpeg*/**/bin/{exe_name}"):
                        if match.is_file():
                            return str(match)
                except OSError:
                    pass
    return None


def is_apt_installed(pkg: str) -> bool:
    res = subprocess.run(
        ["dpkg-query", "-W", "-f=${Status}", pkg],
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        text=True,
    )
    return res.returncode == 0 and "install ok installed" in res.stdout


def has_chromium_browser() -> str | None:
    for name in CHROMIUM_BINARIES:
        found = shutil.which(name)
        if found:
            return found
    if IS_WINDOWS:
        win_roots = [
            (os.environ.get("PROGRAMFILES"), "BraveSoftware/Brave-Browser/Application/brave.exe"),
            (os.environ.get("LOCALAPPDATA"), "BraveSoftware/Brave-Browser/Application/brave.exe"),
            (os.environ.get("PROGRAMFILES"), "Google/Chrome/Application/chrome.exe"),
            (os.environ.get("PROGRAMFILES(X86)"), "Google/Chrome/Application/chrome.exe"),
            (os.environ.get("LOCALAPPDATA"), "Google/Chrome/Application/chrome.exe"),
            (os.environ.get("PROGRAMFILES(X86)"), "Microsoft/Edge/Application/msedge.exe"),
            (os.environ.get("PROGRAMFILES"), "Microsoft/Edge/Application/msedge.exe"),
        ]
        for base_env, rel in win_roots:
            if not base_env:
                continue
            p = Path(base_env) / rel
            if p.is_file():
                return str(p)
    return None


def python_module_installed(import_name: str) -> bool:
    res = subprocess.run(
        [sys.executable, "-c", f"import {import_name}"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        creationflags=SUBPROC_FLAGS,
    )
    return res.returncode == 0


def install_pip_packages(pip_names: list[str]) -> bool:
    if not pip_names:
        return True

    pip_check = subprocess.run(
        [sys.executable, "-m", "pip", "--version"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        creationflags=SUBPROC_FLAGS,
    )
    if pip_check.returncode != 0:
        run_with_spinner(
            [sys.executable, "-m", "ensurepip", "--upgrade"],
            "Bootstrapping pip in current Python environment",
            fatal=False,
        )

    base_cmd = [sys.executable, "-m", "pip", "install", "--default-timeout=120", "--retries", "5", "--upgrade", *pip_names]
    label = f"Installing Python package(s) via pip: {', '.join(pip_names)}"

    in_venv = sys.prefix != getattr(sys, "base_prefix", sys.prefix)
    if IS_WINDOWS:
        if run_with_spinner(base_cmd, label, fatal=False):
            return True
        return run_with_spinner(base_cmd + ["--user"], label + " (--user)", fatal=False)

    if not in_venv:
        if run_with_spinner(base_cmd + ["--break-system-packages"], label, fatal=False):
            return True
    return run_with_spinner(base_cmd, label, fatal=False)


def install_windows_portable_ffmpeg(install_dir: Path) -> bool:
    bin_dir = install_dir / "bin"
    bin_dir.mkdir(parents=True, exist_ok=True)
    try:
        with tempfile.TemporaryDirectory(prefix="bootframe_ffmpeg_") as tmp_raw:
            zip_path = Path(tmp_raw) / "ffmpeg.zip"
            download_file_with_progress(
                WINDOWS_PORTABLE_FFMPEG_URL,
                zip_path,
                "Downloading portable FFmpeg for Windows",
                timeout=180,
                allow_resume=True,
            )
            extracted = 0
            with zipfile.ZipFile(zip_path, "r") as zf:
                for info in zf.infolist():
                    if info.is_dir():
                        continue
                    fname = Path(info.filename.replace("\\", "/")).name.lower()
                    if fname in {"ffmpeg.exe", "ffprobe.exe"}:
                        dest = bin_dir / fname
                        with zf.open(info, "r") as src, dest.open("wb") as dst:
                            shutil.copyfileobj(src, dst, DOWNLOAD_CHUNK)
                        extracted += 1
            if extracted >= 2:
                print(f"  {GREEN}{OK_ICON}{RESET} Installed portable FFmpeg to {BOLD}{bin_dir}{RESET}")
                return True
    except Exception as exc:
        print(f"  {YELLOW}[!]{RESET} Portable FFmpeg download failed: {exc}")
    return False


def setup_windows_dependencies(install_dir: Path) -> None:
    section("Checking Windows Media Engine (FFmpeg)")
    ff = find_media_binary("ffmpeg", install_dir)
    fp = find_media_binary("ffprobe", install_dir)
    if ff and fp:
        print(f"  {GREEN}{OK_ICON}{RESET} FFmpeg already available ({ff})")
        return

    installed = False
    if shutil.which("winget"):
        installed = run_with_spinner(
            [
                "winget", "install", "--id", "Gyan.FFmpeg", "-e",
                "--accept-source-agreements", "--accept-package-agreements",
            ],
            "Installing FFmpeg via winget",
            fatal=False,
        )
        refresh_windows_path_env()
    elif shutil.which("choco"):
        installed = run_with_spinner(["choco", "install", "ffmpeg", "-y"], "Installing FFmpeg via Chocolatey", fatal=False)
        refresh_windows_path_env()
    elif shutil.which("scoop"):
        installed = run_with_spinner(["scoop", "install", "ffmpeg"], "Installing FFmpeg via Scoop", fatal=False)
        refresh_windows_path_env()

    if not (find_media_binary("ffmpeg", install_dir) and find_media_binary("ffprobe", install_dir)):
        if not installed:
            print(f"  {DIM}[INFO]{RESET} Falling back to portable FFmpeg download (no admin needed)...")
        install_windows_portable_ffmpeg(install_dir)


def setup_linux_dependencies(pm_name: str, sudo: list[str]) -> None:
    pkgs = [p for p, _ in LINUX_PM_SPECS[pm_name]["packages"]]
    section(f"Installing System Packages ({pm_name})")
    if pm_name == "apt":
        run_with_spinner(sudo + ["dpkg", "--configure", "-a"], "Checking dpkg state", fatal=False)
        run_with_spinner(sudo + ["apt-get", "update"], "Updating apt package lists")
        missing = [p for p in pkgs if not is_apt_installed(p)]
        if missing:
            run_with_spinner(
                sudo + ["apt-get", "install", "-y", "--no-install-recommends", *missing],
                f"Installing {len(missing)} package(s): {', '.join(missing)}",
            )
        else:
            print(f"  {GREEN}{OK_ICON}{RESET} All required apt packages are already installed.")
    elif pm_name == "dnf":
        run_with_spinner(sudo + ["dnf", "install", "-y", *pkgs], f"Installing packages via dnf", fatal=False)
    elif pm_name == "pacman":
        run_with_spinner(sudo + ["pacman", "-Sy", "--needed", "--noconfirm", *pkgs], "Installing packages via pacman", fatal=False)
    elif pm_name == "zypper":
        run_with_spinner(sudo + ["zypper", "--non-interactive", "install", *pkgs], "Installing packages via zypper", fatal=False)


def resolve_default_install_dir(repo: str) -> Path:
    cwd = Path.cwd().resolve()
    if (cwd / "bootframe.py").is_file() and (cwd / "ui").is_dir():
        return cwd
    try:
        script_parent = Path(__file__).resolve().parent.parent
        if (script_parent / "bootframe.py").is_file() and (script_parent / "ui").is_dir():
            return script_parent
    except (NameError, OSError):
        pass
    return cwd / "BootFrame-Studio"


def build_archive_urls(repo: str, branch: str) -> list[tuple[str, str]]:
    slug = repo.strip("/")
    clean_branch = branch.strip()
    if clean_branch:
        return [
            (f"branch '{clean_branch}'", f"https://github.com/{slug}/archive/refs/heads/{clean_branch}.zip"),
            (f"tag '{clean_branch}'", f"https://github.com/{slug}/archive/refs/tags/{clean_branch}.zip"),
            ("default branch (API)", f"https://api.github.com/repos/{slug}/zipball"),
        ]
    return [
        ("branch 'main'", f"https://github.com/{slug}/archive/refs/heads/main.zip"),
        ("branch 'master'", f"https://github.com/{slug}/archive/refs/heads/master.zip"),
        ("default branch (API)", f"https://api.github.com/repos/{slug}/zipball"),
    ]


def _download_with_curl(url: str, dest: Path, label: str, allow_resume: bool = False) -> bool:
    """Use system curl when available (handles chunked disconnects & slow networks cleanly)."""
    curl_bin = shutil.which("curl.exe" if IS_WINDOWS else "curl")
    if not curl_bin:
        return False
    cmd = [
        curl_bin,
        "-fSL",
        "--retry", "4",
        "--retry-delay", "2",
        "--connect-timeout", "30",
        "--max-time", "600",
        "-A", "BootFrameStudio-Installer/3.0",
    ]
    if allow_resume:
        cmd += ["-C", "-"]
    cmd += ["-o", str(dest), url]
    if not run_with_spinner(cmd, label, fatal=False):
        return False
    if not dest.is_file() or dest.stat().st_size == 0:
        return False
    if dest.stat().st_size > MAX_ARCHIVE_BYTES:
        dest.unlink(missing_ok=True)
        raise RuntimeError("Archive exceeds 250 MB safety limit.")
    if dest.suffix.lower() == ".zip" and not zipfile.is_zipfile(dest):
        dest.unlink(missing_ok=True)
        return False
    return True


def download_file_with_progress(
    url: str,
    dest: Path,
    label: str,
    retries: int = 4,
    timeout: int = 90,
    allow_resume: bool = False,
) -> int:
    """Download a file with curl-first reliability and urllib retry fallback (IncompleteRead-safe)."""
    if _download_with_curl(url, dest, label, allow_resume=allow_resume):
        return dest.stat().st_size

    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "BootFrameStudio-Installer/3.0",
            "Accept": "application/vnd.github+json, application/zip, */*",
            "Connection": "close",
        },
    )
    last_exc: Exception | None = None

    for attempt in range(1, max(1, retries) + 1):
        start_time = time.monotonic()
        downloaded = 0
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                total_hdr = resp.headers.get("Content-Length")
                total = int(total_hdr) if total_hdr and total_hdr.isdigit() else 0

                if IS_TTY:
                    sys.stdout.write(HIDE_CURSOR)
                try:
                    with dest.open("wb") as out:
                        idx = 0
                        while True:
                            chunk = resp.read(DOWNLOAD_CHUNK)
                            if not chunk:
                                break
                            downloaded += len(chunk)
                            if downloaded > MAX_ARCHIVE_BYTES:
                                raise RuntimeError("Archive exceeds 250 MB safety limit.")
                            out.write(chunk)

                            if IS_TTY:
                                frame = SPINNER_FRAMES[idx % len(SPINNER_FRAMES)]
                                mb = downloaded / (1024 * 1024)
                                if total > 0:
                                    pct = min(100.0, (downloaded / total) * 100.0)
                                    tot_mb = total / (1024 * 1024)
                                    sys.stdout.write(
                                        f"\r  {CYAN}{frame}{RESET} {label} "
                                        f"{BOLD}{pct:5.1f}%{RESET} {DIM}({mb:.2f}/{tot_mb:.2f} MB){RESET}   "
                                    )
                                else:
                                    sys.stdout.write(f"\r  {CYAN}{frame}{RESET} {label} {DIM}({mb:.2f} MB){RESET}   ")
                                sys.stdout.flush()
                                idx += 1
                finally:
                    if IS_TTY:
                        sys.stdout.write(SHOW_CURSOR)

            if downloaded == 0:
                raise http.client.IncompleteRead(b"")
            if dest.suffix.lower() == ".zip" and not zipfile.is_zipfile(dest):
                raise zipfile.BadZipFile("Downloaded archive was truncated.")

            elapsed = time.monotonic() - start_time
            mb = downloaded / (1024 * 1024)
            prefix = "\r" if IS_TTY else ""
            sys.stdout.write(f"{prefix}  {GREEN}{OK_ICON}{RESET} {label} {DIM}({mb:.2f} MB in {elapsed:.1f}s){RESET}            \n")
            sys.stdout.flush()
            return downloaded

        except urllib.error.HTTPError as exc:
            if exc.code in {400, 401, 403, 404}:
                raise
            last_exc = exc
        except (urllib.error.URLError, http.client.HTTPException, zipfile.BadZipFile, OSError, TimeoutError) as exc:
            last_exc = exc

        dest.unlink(missing_ok=True)
        if attempt < retries:
            wait_s = min(8, 2 * attempt)
            prefix = "\r" if IS_TTY else ""
            sys.stdout.write(
                f"{prefix}  {YELLOW}[!]{RESET} {label} interrupted ({last_exc}); retrying {attempt + 1}/{retries} in {wait_s}s...            \n"
            )
            sys.stdout.flush()
            time.sleep(wait_s)

    assert last_exc is not None
    raise last_exc


def is_safe_rel_path(rel: str) -> bool:
    norm = rel.replace("\\", "/")
    if not norm or norm.startswith("/") or "\x00" in norm:
        return False
    return not any(part in {"..", ""} for part in norm.split("/"))


def safe_replace(src: Path, dst: Path) -> None:
    attempts = 5 if IS_WINDOWS else 1
    for i in range(attempts):
        try:
            os.replace(src, dst)
            return
        except PermissionError:
            if i + 1 >= attempts:
                raise
            time.sleep(0.15)


def extract_github_zip_safely(zip_path: Path, target_dir: Path) -> int:
    target_dir = target_dir.resolve()
    target_dir.mkdir(parents=True, exist_ok=True)
    extracted_count = 0

    with tempfile.TemporaryDirectory(prefix="bootframe_stage_") as stage_raw:
        stage_dir = Path(stage_raw).resolve()

        with zipfile.ZipFile(zip_path, "r") as zf:
            infos = zf.infolist()
            if not infos:
                raise RuntimeError("Downloaded archive is empty.")

            top_segments = {
                info.filename.replace("\\", "/").split("/", 1)[0]
                for info in infos
                if info.filename.replace("\\", "/").strip("/")
            }
            strip_prefix = f"{next(iter(top_segments))}/" if len(top_segments) == 1 else ""

            for info in infos:
                raw_name = info.filename.replace("\\", "/")
                if raw_name.endswith("/") or info.is_dir():
                    continue
                unix_mode = info.external_attr >> 16
                if (unix_mode & 0o170000) == 0o120000:
                    continue
                rel = raw_name[len(strip_prefix):] if strip_prefix and raw_name.startswith(strip_prefix) else raw_name
                if not rel or not is_safe_rel_path(rel):
                    continue
                dest_stage = (stage_dir / rel).resolve()
                if not str(dest_stage).startswith(str(stage_dir) + os.sep):
                    raise RuntimeError(f"Blocked unsafe archive path: {raw_name}")
                dest_stage.parent.mkdir(parents=True, exist_ok=True)
                with zf.open(info, "r") as src, dest_stage.open("wb") as dst:
                    shutil.copyfileobj(src, dst, DOWNLOAD_CHUNK)
                extracted_count += 1

        if extracted_count == 0:
            raise RuntimeError("No files found inside archive.")

        for src_file in stage_dir.rglob("*"):
            if not src_file.is_file():
                continue
            rel_path = src_file.relative_to(stage_dir)
            dest_file = target_dir / rel_path
            dest_file.parent.mkdir(parents=True, exist_ok=True)
            tmp_dest = dest_file.with_name(f".{dest_file.name}.tmp")
            shutil.copy2(src_file, tmp_dest)
            safe_replace(tmp_dest, dest_file)
            if not IS_WINDOWS and (
                rel_path.as_posix() in {"bootframe.py", "app.py", "installer.py", "scripts/install.py"}
                or dest_file.suffix == ".sh"
            ):
                os.chmod(dest_file, 0o755)

    return extracted_count


def download_full_repository(repo: str, branch: str, install_dir: Path) -> None:
    section(f"Downloading Repository ({repo})")
    candidates = build_archive_urls(repo, branch)
    last_error = "Unknown network error"

    with tempfile.TemporaryDirectory(prefix="bootframe_dl_") as dl_raw:
        archive_path = Path(dl_raw) / "repo.zip"
        downloaded = False
        for desc, url in candidates:
            try:
                download_file_with_progress(url, archive_path, f"Fetching {repo} ({desc})")
                downloaded = True
                break
            except urllib.error.HTTPError as exc:
                last_error = f"HTTP {exc.code} on {desc}"
                if exc.code == 404:
                    continue
                print(f"  {YELLOW}[!]{RESET} {desc} returned HTTP {exc.code}, trying fallback...")
            except (urllib.error.URLError, http.client.HTTPException, zipfile.BadZipFile, OSError, TimeoutError, RuntimeError) as exc:
                last_error = str(exc)
                print(f"  {YELLOW}[!]{RESET} {desc} failed ({exc}), trying fallback...")

        if not downloaded:
            print(f"\n  {RED}[!] Could not download '{repo}' ({last_error}).{RESET}\n")
            sys.exit(1)

        try:
            count = extract_github_zip_safely(archive_path, install_dir)
            print(f"  {GREEN}{OK_ICON}{RESET} Extracted {BOLD}{count}{RESET} file(s) to {BOLD}{install_dir}{RESET}")
        except (zipfile.BadZipFile, RuntimeError, OSError) as exc:
            print(f"  {RED}[!] Extraction failed: {exc}{RESET}\n")
            sys.exit(1)


def verify_all(install_dir: Path) -> bool:
    section("Verifying Installation")
    ff_bin = find_media_binary("ffmpeg", install_dir) or "ffmpeg"
    fp_bin = find_media_binary("ffprobe", install_dir) or "ffprobe"

    checks = [
        ("Flask & Werkzeug", [sys.executable, "-c", "import flask; from werkzeug.utils import secure_filename"]),
        ("FFmpeg", [ff_bin, "-version"]),
        ("FFprobe", [fp_bin, "-version"]),
    ]

    all_ok = True
    for name, cmd in checks:
        try:
            res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=SUBPROC_FLAGS)
            ok = res.returncode == 0
        except OSError:
            ok = False
        print(f"  {GREEN if ok else RED}[{' OK ' if ok else 'FAIL'}]{RESET} {name}")
        if not ok:
            all_ok = False

    browser = has_chromium_browser()
    if browser:
        print(f"  {GREEN}[ OK ]{RESET} Desktop App Browser ({Path(browser).name})")
    else:
        print(f"  {YELLOW}[WARN]{RESET} No Chromium browser found — will open default browser")

    for rel in REQUIRED_STUDIO_FILES:
        alt = "app.py" if rel == "bootframe.py" else rel
        ok = (install_dir / rel).is_file() or (install_dir / alt).is_file()
        print(f"  {GREEN if ok else RED}[{' OK ' if ok else 'FAIL'}]{RESET} Studio File: {rel}")
        if not ok:
            all_ok = False

    return all_ok


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=f"{APP_NAME} — Cross-Platform Installer")
    parser.add_argument("--repo", default=DEFAULT_GITHUB_REPO, help=f"GitHub USER/REPO (default: {DEFAULT_GITHUB_REPO})")
    parser.add_argument("--branch", default=DEFAULT_GITHUB_BRANCH, help=f"GitHub branch/tag (default: {DEFAULT_GITHUB_BRANCH})")
    parser.add_argument("--dir", default="", help="Target installation directory")
    parser.add_argument("--local", action="store_true", help="Install dependencies for the current local checkout without downloading from GitHub")
    parser.add_argument("--no-launch", action="store_true", help="Exit after installation without launching")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    sudo_keepalive: SudoKeepAlive | None = None

    try:
        clear_screen()
        print_banner()

        if is_termux():
            print(f"  {RED}[!] Termux is not supported — {APP_NAME} requires a desktop OS.{RESET}\n")
            sys.exit(1)

        default_dir = resolve_default_install_dir(args.repo)
        install_dir = Path(args.dir.strip()).expanduser().resolve() if args.dir.strip() else default_dir
        is_local_checkout = args.local or ((install_dir / "bootframe.py").is_file() and (install_dir / "ui" / "index.html").is_file())

        print(f"  {DIM}Detected OS :{RESET} {BOLD}{detect_os_label()}{RESET}")
        print(f"  {DIM}Python      :{RESET} {BOLD}{sys.executable}{RESET}")
        print(f"  {DIM}Install Dir :{RESET} {BOLD}{install_dir}{RESET}")

        if IS_WINDOWS:
            section("Checking Python Packages")
            missing_pip = [pip_n for mod_n, pip_n, _ in PYTHON_PIP_FALLBACKS if not python_module_installed(mod_n)]
            if missing_pip:
                install_pip_packages(missing_pip)
            else:
                print(f"  {GREEN}{OK_ICON}{RESET} Python dependencies are ready.")
            if not is_local_checkout:
                download_full_repository(args.repo, args.branch, install_dir)
            setup_windows_dependencies(install_dir)
        elif sys.platform == "linux":
            pm = detect_linux_pm()
            if pm:
                sudo = [] if os.geteuid() == 0 else (["sudo"] if shutil.which("sudo") else [])
                if sudo:
                    section("Administrator Access")
                    tty_in = None
                    try:
                        if not bool(getattr(sys.stdin, "isatty", lambda: False)()) and Path("/dev/tty").exists():
                            tty_in = open("/dev/tty", "rb")
                        auth = subprocess.run(["sudo", "-v"], stdin=tty_in)
                    finally:
                        if tty_in is not None:
                            tty_in.close()
                    if auth.returncode != 0:
                        print(f"  {RED}[!] sudo authentication failed.{RESET}\n")
                        sys.exit(1)
                    sudo_keepalive = SudoKeepAlive(enabled=True)
                    sudo_keepalive.start()
                setup_linux_dependencies(pm, sudo)
            else:
                print(f"  {YELLOW}[!]{RESET} No supported Linux package manager detected; using pip fallback.")

            section("Checking Python Packages")
            missing_pip = [pip_n for mod_n, pip_n, _ in PYTHON_PIP_FALLBACKS if not python_module_installed(mod_n)]
            if missing_pip:
                install_pip_packages(missing_pip)
            else:
                print(f"  {GREEN}{OK_ICON}{RESET} Python dependencies are ready.")
            if not is_local_checkout:
                download_full_repository(args.repo, args.branch, install_dir)
        else:
            section("Checking Python Packages")
            missing_pip = [pip_n for mod_n, pip_n, _ in PYTHON_PIP_FALLBACKS if not python_module_installed(mod_n)]
            if missing_pip:
                install_pip_packages(missing_pip)
            if not is_local_checkout:
                download_full_repository(args.repo, args.branch, install_dir)

        if not verify_all(install_dir):
            print(f"\n  {RED}[!] Some checks failed. Please review the output above.{RESET}\n")
            sys.exit(1)

        py_cmd = "python" if IS_WINDOWS else "python3"
        entry = "bootframe.py" if (install_dir / "bootframe.py").is_file() else "app.py"
        print(f"\n  {GREEN}{BOLD}Setup complete! Installed in: {install_dir}{RESET}")
        print(f"  {DIM}Run anytime with:{RESET} {BOLD}cd \"{install_dir}\" && {py_cmd} {entry} --app{RESET}\n")

        if args.no_launch:
            return

        script_path = install_dir / entry
        if script_path.is_file():
            print(f"  {CYAN}{BOLD}{ARROW_ICON} Launching {APP_NAME} (--app)...{RESET}\n")
            if sudo_keepalive:
                sudo_keepalive.stop()
                sudo_keepalive = None
            os.chdir(install_dir)
            if IS_WINDOWS:
                sys.exit(subprocess.call([sys.executable, str(script_path), "--app"]))
            else:
                if not bool(getattr(sys.stdin, "isatty", lambda: False)()) and Path("/dev/tty").exists():
                    try:
                        tty_fd = os.open("/dev/tty", os.O_RDONLY)
                        os.dup2(tty_fd, 0)
                        if tty_fd > 2:
                            os.close(tty_fd)
                    except OSError:
                        pass
                os.execv(sys.executable, [sys.executable, str(script_path), "--app"])

    except KeyboardInterrupt:
        print(f"\n\n  {YELLOW}[!] Installer cancelled by user.{RESET}\n")
        sys.exit(130)
    finally:
        if IS_TTY:
            sys.stdout.write(SHOW_CURSOR)
            sys.stdout.flush()
        if sudo_keepalive:
            sudo_keepalive.stop()


if __name__ == "__main__":
    main()
