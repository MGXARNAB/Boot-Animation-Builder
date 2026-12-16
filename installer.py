#!/usr/bin/env python3
"""
Boot Animation Studio — Standalone GitHub Web Installer & System Updater
========================================================================
Supports Debian, Ubuntu, and Linux Mint (apt-based systems).
No pre-download required — run this single script to:
  1. Update & upgrade system packages via apt
  2. Auto-install all missing system, browser, and Python dependencies
  3. Download the entire Boot Animation Studio repository directly from GitHub
  4. Verify everything and launch with `python3 app.py --app`

License: GNU General Public License v3.0 (GPL-3.0)
Developer: @mgxarnab | Instagram: @aosp_arnab

One-Command Setup & Launch:
  curl -fsSL https://raw.githubusercontent.com/MGXARNAB/Boot-Animation-Builder/main/installer.py | python3

Options:
  python3 installer.py --dir ~/Boot-Animation-Builder
  python3 installer.py --repo MGXARNAB/Boot-Animation-Builder --branch main
  python3 installer.py --skip-upgrade --no-launch
"""

from __future__ import annotations

import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
import zipfile


# ─────────────────────────────────────────────────────────────────────────────
# Configuration (Configured for MGXARNAB/Boot-Animation-Builder)
# ─────────────────────────────────────────────────────────────────────────────

DEFAULT_GITHUB_REPO = "MGXARNAB/Boot-Animation-Builder"
DEFAULT_GITHUB_BRANCH = "main"

REQUIRED_STUDIO_FILES = [
    "app.py",
    "ui/index.html",
    "ui/style.css",
    "ui/app.js",
]

APT_PACKAGES = [
    ("python3", "Python 3 runtime"),
    ("python3-pip", "Python package installer (pip fallback)"),
    ("python3-flask", "Flask web server"),
    ("python3-werkzeug", "Werkzeug WSGI utilities"),
    ("python3-pil", "Pillow image utilities"),
    ("ffmpeg", "FFmpeg & FFprobe media engine"),
    ("zip", "CLI ZIP archiver"),
    ("unzip", "CLI ZIP extractor"),
    ("xdg-utils", "Desktop folder opener (xdg-open)"),
    ("ca-certificates", "TLS root certificates"),
]

PYTHON_PIP_FALLBACKS = [
    ("flask", "flask", "Flask"),
    ("werkzeug", "werkzeug", "Werkzeug"),
    ("PIL", "pillow", "Pillow"),
]

CHROMIUM_BINARIES = [
    "google-chrome",
    "google-chrome-stable",
    "chromium",
    "chromium-browser",
    "brave-browser",
    "microsoft-edge",
    "microsoft-edge-stable",
]

CHROMIUM_APT_CANDIDATES = ["chromium", "chromium-browser"]

MAX_ARCHIVE_BYTES = 250 * 1024 * 1024  # 250 MB safety ceiling for repo download
DOWNLOAD_CHUNK = 64 * 1024

# ANSI styling (auto-disabled when stdout is not a TTY)
IS_TTY = bool(getattr(sys.stdout, "isatty", lambda: False)())
RESET = "\033[0m" if IS_TTY else ""
BOLD = "\033[1m" if IS_TTY else ""
DIM = "\033[2m" if IS_TTY else ""
CYAN = "\033[96m" if IS_TTY else ""
BLUE = "\033[94m" if IS_TTY else ""
GREEN = "\033[92m" if IS_TTY else ""
YELLOW = "\033[93m" if IS_TTY else ""
RED = "\033[91m" if IS_TTY else ""
MAGENTA = "\033[95m" if IS_TTY else ""
HIDE_CURSOR = "\033[?25l" if IS_TTY else ""
SHOW_CURSOR = "\033[?25h" if IS_TTY else ""

SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"]


# ─────────────────────────────────────────────────────────────────────────────
# Terminal UI Helpers
# ─────────────────────────────────────────────────────────────────────────────

def clear_screen() -> None:
    if IS_TTY:
        os.system("clear")


def print_banner() -> None:
    print(f"{CYAN}{BOLD}")
    print("  ╭──────────────────────────────────────────────────────────╮")
    print("  │    ⚡ BOOT ANIMATION STUDIO — GITHUB WEB INSTALLER       │")
    print("  │    Auto system updater + full GitHub repo downloader     │")
    print("  ╰──────────────────────────────────────────────────────────╯")
    print(f"{RESET}")


def section(title: str) -> None:
    print(f"\n  {BLUE}{BOLD}▸ {title}{RESET}")
    print(f"  {DIM}{'─' * 58}{RESET}")


def run_with_spinner(
    cmd: list[str],
    label: str,
    fatal: bool = True,
    extra_env: dict[str, str] | None = None,
) -> bool:
    """Run a command silently with an animated braille spinner and elapsed timer."""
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

    env = {
        **os.environ,
        "DEBIAN_FRONTEND": "noninteractive",
        "NEEDRESTART_MODE": "a",
        **(extra_env or {}),
    }

    try:
        proc = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            env=env,
        )
    finally:
        stop_event.set()
        if t is not None:
            t.join()
            sys.stdout.write(SHOW_CURSOR)

    elapsed = time.monotonic() - start_time
    prefix = "\r" if IS_TTY else ""
    if proc.returncode == 0:
        sys.stdout.write(f"{prefix}  {GREEN}✔{RESET} {label} {DIM}({elapsed:.1f}s){RESET}            \n")
        sys.stdout.flush()
        return True

    status_word = "failed" if fatal else "skipped"
    color = RED if fatal else YELLOW
    icon = "✖" if fatal else "!"
    sys.stdout.write(f"{prefix}  {color}{icon}{RESET} {label} {color}({status_word}){RESET}            \n")
    sys.stdout.flush()

    tail = "\n".join((proc.stdout or "").strip().splitlines()[-12:])
    if tail and fatal:
        print(f"\n{DIM}{tail}{RESET}\n")
    if fatal:
        sys.exit(1)
    return False


# ─────────────────────────────────────────────────────────────────────────────
# System, Sudo & Package Helpers
# ─────────────────────────────────────────────────────────────────────────────

class SudoKeepAlive:
    """Keep sudo credentials refreshed during system upgrades & downloads."""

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


def detect_distro() -> str:
    os_release = Path("/etc/os-release")
    if os_release.is_file():
        data: dict[str, str] = {}
        for line in os_release.read_text(encoding="utf-8", errors="replace").splitlines():
            if "=" in line:
                k, v = line.split("=", 1)
                data[k.strip()] = v.strip().strip('"')
        return data.get("PRETTY_NAME") or data.get("NAME") or "Debian-based Linux"
    return "Linux"


def is_apt_installed(pkg: str) -> bool:
    res = subprocess.run(
        ["dpkg-query", "-W", "-f=${Status}", pkg],
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        text=True,
    )
    return res.returncode == 0 and "install ok installed" in res.stdout


def apt_package_available(pkg: str) -> bool:
    res = subprocess.run(
        ["apt-cache", "policy", pkg],
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        text=True,
    )
    if res.returncode != 0:
        return False
    for line in res.stdout.splitlines():
        if line.strip().startswith("Candidate:"):
            cand = line.split(":", 1)[1].strip()
            return bool(cand and cand != "(none)")
    return False


def has_chromium_browser() -> str | None:
    for name in CHROMIUM_BINARIES:
        found = shutil.which(name)
        if found:
            return found
    return None


def python_module_installed(import_name: str) -> bool:
    res = subprocess.run(
        [sys.executable, "-c", f"import {import_name}"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    return res.returncode == 0


def install_pip_packages(pip_names: list[str]) -> bool:
    """Install missing Python packages into the active interpreter (venv or system)."""
    if not pip_names:
        return True

    pip_check = subprocess.run(
        [sys.executable, "-m", "pip", "--version"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    if pip_check.returncode != 0:
        run_with_spinner(
            [sys.executable, "-m", "ensurepip", "--upgrade"],
            "Bootstrapping pip in current Python environment",
            fatal=False,
        )

    base_cmd = [sys.executable, "-m", "pip", "install", "--upgrade", *pip_names]
    label = f"Installing Python package(s) via pip: {', '.join(pip_names)}"

    in_venv = sys.prefix != getattr(sys, "base_prefix", sys.prefix)
    if not in_venv:
        if run_with_spinner(base_cmd + ["--break-system-packages"], label, fatal=False):
            return True
    return run_with_spinner(base_cmd, label, fatal=False)


# ─────────────────────────────────────────────────────────────────────────────
# Full GitHub Repository Downloader & Safe Extractor
# ─────────────────────────────────────────────────────────────────────────────

def resolve_default_install_dir(repo: str) -> Path:
    """Choose a clean default install directory (in-place if already inside repo)."""
    cwd = Path.cwd().resolve()
    if (cwd / "app.py").is_file() and (cwd / "ui").is_dir():
        return cwd
    repo_folder = repo.strip("/").split("/")[-1] or "Boot-Animation-Builder"
    return cwd / repo_folder


def build_archive_urls(repo: str, branch: str) -> list[tuple[str, str]]:
    """Build ordered GitHub ZIP archive candidate URLs (avoids API rate limits first)."""
    slug = repo.strip("/")
    clean_branch = branch.strip()
    if clean_branch:
        return [
            (f"branch '{clean_branch}'", f"https://github.com/{slug}/archive/refs/heads/{clean_branch}.zip"),
            (f"tag '{clean_branch}'", f"https://github.com/{slug}/archive/refs/tags/{clean_branch}.zip"),
        ]
    return [
        ("branch 'main'", f"https://github.com/{slug}/archive/refs/heads/main.zip"),
        ("branch 'master'", f"https://github.com/{slug}/archive/refs/heads/master.zip"),
        ("default branch (API)", f"https://api.github.com/repos/{slug}/zipball"),
    ]


def download_file_with_progress(url: str, dest: Path, label: str) -> int:
    """Stream a file from GitHub with live progress readout."""
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "BootAnimationStudio-WebInstaller/2.2",
            "Accept": "application/vnd.github+json, application/zip, */*",
        },
    )
    start_time = time.monotonic()
    downloaded = 0

    with urllib.request.urlopen(req, timeout=30) as resp:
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
                        raise RuntimeError("Repository archive exceeds 250 MB safety limit.")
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
                            sys.stdout.write(
                                f"\r  {CYAN}{frame}{RESET} {label} {DIM}({mb:.2f} MB){RESET}   "
                            )
                        sys.stdout.flush()
                        idx += 1
        finally:
            if IS_TTY:
                sys.stdout.write(SHOW_CURSOR)

    elapsed = time.monotonic() - start_time
    mb = downloaded / (1024 * 1024)
    prefix = "\r" if IS_TTY else ""
    sys.stdout.write(
        f"{prefix}  {GREEN}✔{RESET} {label} {DIM}({mb:.2f} MB in {elapsed:.1f}s){RESET}            \n"
    )
    sys.stdout.flush()
    return downloaded


def is_safe_rel_path(rel: str) -> bool:
    norm = rel.replace("\\", "/")
    if not norm or norm.startswith("/") or "\x00" in norm:
        return False
    return not any(part in {"..", ""} for part in norm.split("/"))


def extract_github_zip_safely(zip_path: Path, target_dir: Path) -> int:
    """
    Safely extract a GitHub archive ZIP into target_dir, stripping the top-level
    wrapper directory while preserving existing user data (work cache & output ZIPs).
    """
    target_dir = target_dir.resolve()
    target_dir.mkdir(parents=True, exist_ok=True)
    extracted_count = 0

    with tempfile.TemporaryDirectory(prefix="bootanim_stage_") as stage_raw:
        stage_dir = Path(stage_raw).resolve()

        with zipfile.ZipFile(zip_path, "r") as zf:
            infos = zf.infolist()
            if not infos:
                raise RuntimeError("Downloaded GitHub archive is empty.")

            # Detect common top-level wrapper folder (e.g., Boot-Animation-Builder-main/)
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

                # Reject symlinks inside archive for safety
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
            raise RuntimeError("No files found inside the downloaded GitHub archive.")

        # Copy verified files from staging into target_dir without deleting user work/ZIPs
        for src_file in stage_dir.rglob("*"):
            if not src_file.is_file():
                continue
            rel_path = src_file.relative_to(stage_dir)
            dest_file = target_dir / rel_path
            dest_file.parent.mkdir(parents=True, exist_ok=True)
            tmp_dest = dest_file.with_name(f".{dest_file.name}.tmp")
            shutil.copy2(src_file, tmp_dest)
            os.replace(tmp_dest, dest_file)
            if rel_path.as_posix() in {"app.py", "installer.py"} or dest_file.suffix == ".sh":
                os.chmod(dest_file, 0o755)

    return extracted_count


def download_full_repository(repo: str, branch: str, install_dir: Path) -> None:
    """Download and extract the entire GitHub repository into install_dir."""
    section(f"Downloading Full Repository ({repo})")
    candidates = build_archive_urls(repo, branch)
    last_error = "Unknown network error"

    with tempfile.TemporaryDirectory(prefix="bootanim_dl_") as dl_raw:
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
            except (urllib.error.URLError, OSError, RuntimeError) as exc:
                last_error = str(exc)
                print(f"  {YELLOW}[!]{RESET} {desc} failed ({exc}), trying fallback...")

        if not downloaded:
            print(
                f"\n  {RED}[!] Could not download repository '{repo}' from GitHub ({last_error}).{RESET}\n"
                f"  {DIM}Make sure the repository is public and check --repo USER/REPO / --branch NAME.{RESET}\n"
            )
            sys.exit(1)

        try:
            count = extract_github_zip_safely(archive_path, install_dir)
            print(f"  {GREEN}✔{RESET} Extracted {BOLD}{count}{RESET} file(s) to {BOLD}{install_dir}{RESET}")
        except (zipfile.BadZipFile, RuntimeError, OSError) as exc:
            print(f"  {RED}[!] Failed to extract repository archive: {exc}{RESET}\n")
            sys.exit(1)


# ─────────────────────────────────────────────────────────────────────────────
# Verification
# ─────────────────────────────────────────────────────────────────────────────

def verify_all(install_dir: Path) -> bool:
    section("Verifying Installation")
    checks = [
        (
            "Flask & Werkzeug",
            [sys.executable, "-c", "import flask; from werkzeug.utils import secure_filename"],
        ),
        ("Pillow (PIL)", [sys.executable, "-c", "import PIL"]),
        ("FFmpeg", ["ffmpeg", "-version"]),
        ("FFprobe", ["ffprobe", "-version"]),
        ("ZIP CLI", ["zip", "-v"]),
        ("UnZIP CLI", ["unzip", "-v"]),
        ("xdg-open", ["xdg-open", "--version"]),
    ]

    all_ok = True
    for name, cmd in checks:
        res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if res.returncode == 0:
            print(f"  {GREEN}[ OK ]{RESET} {name}")
        else:
            print(f"  {RED}[FAIL]{RESET} {name}")
            all_ok = False

    browser = has_chromium_browser()
    if browser:
        print(f"  {GREEN}[ OK ]{RESET} Desktop App Browser ({Path(browser).name})")
    else:
        print(f"  {YELLOW}[WARN]{RESET} No Chromium browser found — will fall back to default browser")

    for rel in REQUIRED_STUDIO_FILES:
        if (install_dir / rel).is_file():
            print(f"  {GREEN}[ OK ]{RESET} Repo File: {rel}")
        else:
            print(f"  {RED}[FAIL]{RESET} Missing Repo File: {rel}")
            all_ok = False

    return all_ok


# ─────────────────────────────────────────────────────────────────────────────
# Main Installer Flow
# ─────────────────────────────────────────────────────────────────────────────

def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Boot Animation Studio — Standalone GitHub Web Installer & System Updater"
    )
    parser.add_argument(
        "--repo",
        default=DEFAULT_GITHUB_REPO,
        help=f"GitHub USER/REPO to download (default: {DEFAULT_GITHUB_REPO})",
    )
    parser.add_argument(
        "--branch",
        default=DEFAULT_GITHUB_BRANCH,
        help=f"GitHub branch or tag to download (default: {DEFAULT_GITHUB_BRANCH})",
    )
    parser.add_argument(
        "--dir",
        default="",
        help="Target installation directory (default: ./Boot-Animation-Builder or current repo dir)",
    )
    parser.add_argument(
        "--skip-upgrade",
        action="store_true",
        help="Run apt update and install missing packages, but skip full system upgrade",
    )
    parser.add_argument(
        "--skip-browser",
        action="store_true",
        help="Do not auto-install Chromium when no Chromium-based browser is found",
    )
    parser.add_argument(
        "--no-launch",
        action="store_true",
        help="Exit after installation without launching Boot Animation Studio",
    )
    parser.add_argument(
        "-y",
        "--yes",
        action="store_true",
        help="Non-interactive mode (accept default install directory)",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    sudo_keepalive: SudoKeepAlive | None = None

    try:
        clear_screen()
        print_banner()

        if is_termux():
            print(
                f"  {RED}[!] Termux is not supported yet — running here causes major bugs.{RESET}\n"
                f"  {DIM}Please run Boot Animation Studio on Debian, Ubuntu, or Linux Mint.{RESET}\n"
            )
            sys.exit(1)

        if sys.platform != "linux" or not shutil.which("apt-get") or not shutil.which("dpkg-query"):
            print(
                f"  {RED}[!] This installer requires Debian, Ubuntu, or Linux Mint (apt-based Linux).{RESET}\n"
            )
            sys.exit(1)

        # Determine installation directory (hands-free default unless --dir is passed)
        default_dir = resolve_default_install_dir(args.repo)
        if args.dir.strip():
            install_dir = Path(args.dir.strip()).expanduser().resolve()
        else:
            install_dir = default_dir

        print(f"  {DIM}Detected OS :{RESET} {BOLD}{detect_distro()}{RESET}")
        print(f"  {DIM}GitHub Repo :{RESET} {BOLD}https://github.com/{args.repo}{RESET}")
        print(f"  {DIM}Python      :{RESET} {BOLD}{sys.executable}{RESET}")
        print(f"  {DIM}Install Dir :{RESET} {BOLD}{install_dir}{RESET}")

        # 1. Authenticate sudo upfront (attach /dev/tty when piped via curl | python3)
        sudo = [] if os.geteuid() == 0 else ["sudo"]
        if sudo:
            section("Administrator Access")
            print(f"  {DIM}Requesting sudo privileges to update system & install missing packages...{RESET}")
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

        sudo_keepalive = SudoKeepAlive(enabled=bool(sudo))
        sudo_keepalive.start()

        # 2. Update & Upgrade System
        section("Updating System")
        run_with_spinner(
            sudo + ["dpkg", "--configure", "-a"],
            "Checking dpkg package state",
            fatal=False,
        )
        run_with_spinner(
            sudo + ["apt-get", "update"],
            "Updating apt package lists",
        )
        if not args.skip_upgrade:
            run_with_spinner(
                sudo
                + [
                    "apt-get",
                    "upgrade",
                    "-y",
                    "-o",
                    "Dpkg::Options::=--force-confdef",
                    "-o",
                    "Dpkg::Options::=--force-confold",
                ],
                "Upgrading system packages",
            )
        else:
            print(f"  {DIM}[SKIP]{RESET} System upgrade skipped (--skip-upgrade)")

        # 3. Scan & Auto-Install Missing APT Packages
        section("Scanning Required System Packages")
        missing_apt: list[str] = []
        for pkg, desc in APT_PACKAGES:
            if is_apt_installed(pkg):
                print(f"  {DIM}[SKIP]{RESET} {BOLD}{pkg:<18}{RESET} {DIM}{desc}{RESET}")
            else:
                print(f"  {YELLOW}[MISS]{RESET} {BOLD}{pkg:<18}{RESET} {desc}")
                missing_apt.append(pkg)

        if not args.skip_browser and not has_chromium_browser():
            chosen_browser = next((c for c in CHROMIUM_APT_CANDIDATES if apt_package_available(c)), None)
            if chosen_browser:
                print(
                    f"  {YELLOW}[MISS]{RESET} {BOLD}{chosen_browser:<18}{RESET} "
                    f"Chromium browser (for standalone --app window)"
                )
                missing_apt.append(chosen_browser)
            else:
                print(f"  {DIM}[INFO]{RESET} No apt Chromium candidate found; app will use default browser.")

        if missing_apt:
            section("Downloading & Installing Missing Packages")
            run_with_spinner(
                sudo
                + [
                    "apt-get",
                    "install",
                    "-y",
                    "--no-install-recommends",
                    *missing_apt,
                ],
                f"Installing {len(missing_apt)} package(s): {', '.join(missing_apt)}",
            )
            run_with_spinner(
                sudo + ["apt-get", "install", "-f", "-y"],
                "Resolving any remaining package dependencies",
                fatal=False,
            )
        else:
            print(f"\n  {GREEN}✔ All required system packages are already installed.{RESET}")

        # 4. Verify Python Runtime Modules (Pip Fallback)
        section("Checking Python Runtime Packages")
        missing_pip: list[str] = []
        for mod_name, pip_name, label in PYTHON_PIP_FALLBACKS:
            if python_module_installed(mod_name):
                print(f"  {DIM}[SKIP]{RESET} {BOLD}{label:<18}{RESET} {DIM}Available in active Python{RESET}")
            else:
                print(f"  {YELLOW}[MISS]{RESET} {BOLD}{label:<18}{RESET} Will install via pip")
                missing_pip.append(pip_name)

        if missing_pip:
            install_pip_packages(missing_pip)
        else:
            print(f"  {GREEN}✔ Active Python environment has all required modules.{RESET}")

        # 5. Download Entire Repository Fresh from GitHub
        download_full_repository(args.repo, args.branch, install_dir)

        # 6. Verify Complete Setup
        if not verify_all(install_dir):
            print(f"\n  {RED}[!] Some checks failed. Please review the output above.{RESET}\n")
            sys.exit(1)

        print(f"\n  {GREEN}{BOLD}✨ Setup complete! Installed in: {install_dir}{RESET}")
        print(f"  {DIM}Run anytime with:{RESET} {BOLD}cd \"{install_dir}\" && python3 app.py --app{RESET}\n")

        if args.no_launch:
            return

        app_script = install_dir / "app.py"
        if app_script.is_file():
            print(f"  {CYAN}{BOLD}▸ Launching Boot Animation Studio (--app)...{RESET}\n")
            if sudo_keepalive:
                sudo_keepalive.stop()
                sudo_keepalive = None
            # Re-attach stdin to /dev/tty when launched from a `curl | python3` pipe
            if not bool(getattr(sys.stdin, "isatty", lambda: False)()) and Path("/dev/tty").exists():
                try:
                    tty_fd = os.open("/dev/tty", os.O_RDONLY)
                    os.dup2(tty_fd, 0)
                    if tty_fd > 2:
                        os.close(tty_fd)
                except OSError:
                    pass
            os.chdir(install_dir)
            os.execv(sys.executable, [sys.executable, str(app_script), "--app"])

    except KeyboardInterrupt:
        sys.stdout.write(SHOW_CURSOR)
        print(f"\n\n  {YELLOW}[!] Installer cancelled by user.{RESET}\n")
        sys.exit(130)
    finally:
        if sudo_keepalive:
            sudo_keepalive.stop()


if __name__ == "__main__":
    main()