#!/usr/bin/env python3
"""
BootFrame Studio — Cross-Platform Flask Backend (Windows & Linux)
=================================================================
Builds verified KernelSU / KernelSU Next / Magisk / APatch Android
boot animation modules from up to 3 video clips (intro, video, loop)
or a premade bootanimation.zip.

License: GNU General Public License v3.0 (GPL-3.0)
Developer: @mgxarnab | Instagram: @aosp_arnab

Usage:
  python bootframe.py
  python bootframe.py --app          # Launch in frameless Chromium/Brave/Edge window
  python bootframe.py --port 5050    # Custom port
"""

from __future__ import annotations

import argparse
import atexit
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass, field
import hashlib
import json
import logging
import mimetypes
import os
from pathlib import Path
import platform
import re
import shutil
import signal
import socket
import stat
import string
import subprocess
import sys
import threading
import time
from urllib.parse import urlparse
import uuid
import webbrowser
import zipfile


def configure_console_encoding() -> None:
    """Prevent UnicodeEncodeError on legacy Windows console codepages."""
    for stream_name in ("stdout", "stderr"):
        stream = getattr(sys, stream_name, None)
        if stream is not None and hasattr(stream, "reconfigure"):
            try:
                stream.reconfigure(encoding="utf-8", errors="replace")
            except Exception:
                pass


configure_console_encoding()


def ensure_flask():
    """Import Flask, or offer to install it cleanly if missing."""
    try:
        import flask
        from werkzeug.utils import secure_filename
        return flask, secure_filename
    except ImportError:
        print("\n[SETUP] Flask is not installed yet.")
        if sys.stdin is not None and sys.stdin.isatty():
            ans = input("Install Flask automatically now via pip? [Y/n]: ").strip().lower()
            if ans in {"", "y", "yes"}:
                print("Installing flask...")
                rc = subprocess.call([sys.executable, "-m", "pip", "install", "flask"])
                if rc == 0:
                    import flask
                    from werkzeug.utils import secure_filename
                    return flask, secure_filename
        print("[ERROR] Flask is required. Install it with: pip install flask")
        raise SystemExit(1)


flask_mod, secure_filename = ensure_flask()
Flask = flask_mod.Flask
Response = flask_mod.Response
abort = flask_mod.abort
jsonify = flask_mod.jsonify
request = flask_mod.request
send_file = flask_mod.send_file
stream_with_context = flask_mod.stream_with_context

logging.getLogger("werkzeug").setLevel(logging.ERROR)


# ─────────────────────────────────────────────────────────────────────────────
# Configuration, Constants & Metadata
# ─────────────────────────────────────────────────────────────────────────────

APP_NAME = "BootFrame Studio"
APP_VERSION = "3.0.0"

BASE_DIR = Path(__file__).resolve().parents[2]
UI_DIR = BASE_DIR / "ui"
WORK_ROOT = Path.cwd() / ".bootframe_studio_work"
LEGACY_WORK_ROOT = Path.cwd() / ".bootanim_studio_work"
PREV_WORK_ROOTS = (LEGACY_WORK_ROOT, Path.cwd() / ".bootcraft_studio_work")
UPLOADS_DIR = WORK_ROOT / "uploads"
DEFAULT_OUTPUT_DIR = Path.cwd().resolve()

VIDEO_EXTS = {".mp4", ".mkv", ".mov", ".webm", ".avi", ".m4v", ".ts", ".flv", ".3gp"}
ZIP_EXTS = {".zip"}
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}
VALID_MEDIA_DIRS = {
    "system/product/media",
    "system/media",
    "system/system_ext/media",
}
VALID_ROLES = {"intro", "video", "loop"}
ROLE_ORDER = {"intro": 0, "video": 1, "loop": 2}
VALID_DESC_TEMPLATES = {"standard", "complete_intro", "complete_all", "custom"}
PNG_LEVEL_MAP = {"fast": 1, "balanced": 4, "max": 9}

MAX_CLIPS = 3
MAX_BOOTANIM_ENTRIES = 12000
MAX_BOOTANIM_UNCOMPRESSED = 1536 * 1024 * 1024  # 1.5 GB zip-bomb ceiling
MAX_DONOR_SCRIPT_BYTES = 1024 * 1024            # 1 MB script ceiling
COPY_CHUNK_SIZE = 1024 * 1024                   # 1 MB buffered I/O chunk
SUBPROC_FLAGS = getattr(subprocess, "CREATE_NO_WINDOW", 0) if os.name == "nt" else 0
DETACHED_FLAGS = (
    (getattr(subprocess, "DETACHED_PROCESS", 0) | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0))
    if os.name == "nt"
    else 0
)

HARDCODED_INSTALLER_CREDIT = "@mgxarnab"

DEVELOPER_INFO = {
    "app_name": APP_NAME,
    "former_name": "Boot Animation Studio",
    "version": APP_VERSION,
    "developer": "mgxarnab",
    "handle": "@mgxarnab",
    "instagram": "@aosp_arnab",
    "instagram_url": "https://instagram.com/aosp_arnab",
    "github": "https://github.com/MGXARNAB/Boot-Animation-Builder",
    "avatar_url": "/api/developer-avatar",
    "bio": (
        "Android custom ROM enthusiast, kernel & root tinkerer, and open-source "
        "toolmaker building lightweight, zero-bloatware utilities for the AOSP & "
        "KernelSU community."
    ),
    "license": {
        "name": "GNU General Public License v3.0",
        "spdx": "GPL-3.0",
        "url": "https://www.gnu.org/licenses/gpl-3.0.en.html",
        "summary": (
            "Free and open-source software. You are free to use, study, share, "
            "and modify this software under the terms of the GNU GPL v3.0."
        ),
    },
    "disclaimer": (
        "Your warranty is now void. I am NOT responsible for bricked devices, "
        "bootloops, corrupted partitions, dead SD cards, thermonuclear war, or "
        "you getting fired because your alarm app failed. Please make a backup "
        "before flashing any KernelSU / Magisk module. YOU are choosing to make "
        "these modifications, and if you point the finger at me for messing up "
        "your device, I will laugh at you."
    ),
}

# Android screen dimensions & cutout presets (aspect ratio + cutout geometry only)
DEVICE_PRESETS = [
    {
        "id": "hd_waterdrop",
        "name": "Waterdrop",
        "width": 720,
        "height": 1600,
        "corner_radius_px": 26,
        "cutout": "waterdrop",
    },
    {
        "id": "fhd_punch_center",
        "name": "Center Punch",
        "width": 1080,
        "height": 2400,
        "corner_radius_px": 30,
        "cutout": "punch_center",
    },
    {
        "id": "pixel_compact",
        "name": "Compact",
        "width": 1080,
        "height": 2424,
        "corner_radius_px": 34,
        "cutout": "punch_center",
    },
    {
        "id": "qhd_ultra",
        "name": "Ultra",
        "width": 1440,
        "height": 3120,
        "corner_radius_px": 16,
        "cutout": "punch_center",
    },
    {
        "id": "fhd_punch_left",
        "name": "Left Punch",
        "width": 1080,
        "height": 2400,
        "corner_radius_px": 28,
        "cutout": "punch_left",
    },
    {
        "id": "fhd_pill",
        "name": "Dual Pill",
        "width": 1080,
        "height": 2412,
        "corner_radius_px": 32,
        "cutout": "pill",
    },
    {
        "id": "classic_16_9",
        "name": "Classic 16:9",
        "width": 1080,
        "height": 1920,
        "corner_radius_px": 12,
        "cutout": "none",
    },
]

DESC_TEMPLATES = [
    {
        "id": "standard",
        "label": "Standard (p — Fast Boot)",
        "description": "Interruptible parts (p). Boot finishes immediately once Android is ready.",
    },
    {
        "id": "complete_intro",
        "label": "Complete Intro (c + p)",
        "description": "Plays intro completely (c), then interruptible video & loop (p).",
    },
    {
        "id": "complete_all",
        "label": "Complete Intro & Video (c + c + p)",
        "description": "Plays intro and main video completely (c), loops final part (p).",
    },
    {
        "id": "custom",
        "label": "Custom Per-Clip Control",
        "description": "Configure exact p/c type, repeat count, and pause frames per clip.",
    },
]

FALLBACK_AVATAR_SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#381E72"/>
      <stop offset="55%" stop-color="#6750A4"/>
      <stop offset="100%" stop-color="#D0BCFF"/>
    </linearGradient>
  </defs>
  <rect width="256" height="256" rx="56" fill="url(#bg)"/>
  <circle cx="128" cy="96" r="42" fill="#FFFFFF" fill-opacity="0.92"/>
  <path d="M52 214c10-44 40-66 76-66s66 22 76 66" fill="#FFFFFF" fill-opacity="0.92"/>
  <text x="128" y="242" text-anchor="middle" font-family="system-ui,sans-serif"
        font-size="22" font-weight="800" fill="#1D192B">@mgxarnab</text>
</svg>
"""


# ─────────────────────────────────────────────────────────────────────────────
# Flask App & Security Middleware
# ─────────────────────────────────────────────────────────────────────────────

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 2 * 1024 * 1024 * 1024  # 2 GB max upload


def _is_same_origin(origin_or_ref: str, req_host: str) -> bool:
    raw = (origin_or_ref or "").strip()
    if not raw or raw.lower() == "null":
        return False
    parsed = urlparse(raw)
    host = (parsed.netloc or "").lower()
    target = (req_host or "").lower()
    return bool(host and target and host == target)


@app.before_request
def csrf_and_origin_guard():
    """Block cross-origin mutating requests (CSRF / null-Origin / DNS-rebinding defense)."""
    if request.method in {"POST", "PUT", "DELETE", "PATCH"}:
        req_host = (request.host or "").lower()
        sec_fetch_site = (request.headers.get("Sec-Fetch-Site") or "").strip().lower()
        if sec_fetch_site == "cross-site":
            return jsonify({"error": "Cross-site request blocked."}), 403

        origin = request.headers.get("Origin")
        if origin is not None:
            if not _is_same_origin(origin, req_host):
                return jsonify({"error": "Cross-origin request blocked."}), 403
        else:
            referer = request.headers.get("Referer")
            if referer and not _is_same_origin(referer, req_host):
                return jsonify({"error": "Cross-origin referer blocked."}), 403


@app.after_request
def apply_security_headers(resp: Response) -> Response:
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    resp.headers.setdefault("Referrer-Policy", "no-referrer")
    return resp


@app.errorhandler(413)
def handle_file_too_large(_err):
    return jsonify({"error": "File exceeds the 2 GB maximum upload limit."}), 413


@app.errorhandler(500)
def handle_internal_error(err):
    if request.path.startswith("/api/"):
        return jsonify({"error": f"Internal server error: {err}"}), 500
    return Response("Internal Server Error", status=500, mimetype="text/plain")


# ─────────────────────────────────────────────────────────────────────────────
# Fast Bounded Caches & Build Job State
# ─────────────────────────────────────────────────────────────────────────────

class BoundedCache:
    """Thread-safe LRU cache for video probing, thumbnails, and ZIP frame indexes."""

    def __init__(self, max_items: int = 128):
        self._max = max_items
        self._lock = threading.Lock()
        self._data: OrderedDict = OrderedDict()

    def get(self, key):
        with self._lock:
            val = self._data.get(key)
            if val is not None:
                self._data.move_to_end(key)
            return val

    def set(self, key, value) -> None:
        with self._lock:
            self._data[key] = value
            self._data.move_to_end(key)
            while len(self._data) > self._max:
                self._data.popitem(last=False)


PROBE_CACHE = BoundedCache(max_items=160)
THUMB_CACHE = BoundedCache(max_items=96)
BOOTANIM_CACHE = BoundedCache(max_items=64)
FRAME_LIST_CACHE = BoundedCache(max_items=128)


@dataclass
class BuildJob:
    job_id: str
    mode: str = "video"  # video | premade
    status: str = "queued"  # queued | running | done | error | cancelled
    progress: float = 0.0
    step: int = 0
    total_steps: int = 6
    stage: str = "Initializing..."
    history: list[tuple[str, dict]] = field(default_factory=list)
    cond: threading.Condition = field(default_factory=threading.Condition)
    cancel_event: threading.Event = field(default_factory=threading.Event)
    active_procs: set[subprocess.Popen] = field(default_factory=set)
    proc_lock: threading.Lock = field(default_factory=threading.Lock)
    result: dict | None = None
    error: str | None = None
    created_at: float = field(default_factory=time.time)
    _last_emit: float = 0.0

    def register_proc(self, proc: subprocess.Popen) -> None:
        with self.proc_lock:
            self.active_procs.add(proc)

    def unregister_proc(self, proc: subprocess.Popen) -> None:
        with self.proc_lock:
            self.active_procs.discard(proc)

    def terminate_procs(self) -> None:
        with self.proc_lock:
            procs = list(self.active_procs)
        for p in procs:
            if p.poll() is None:
                try:
                    p.terminate()
                except OSError:
                    pass

    def emit(self, event_type: str, payload: dict) -> None:
        with self.cond:
            self.history.append((event_type, payload))
            self.cond.notify_all()

    def log(self, message: str, level: str = "info") -> None:
        self.emit("log", {"message": message, "level": level})

    def update(
        self,
        progress: float,
        stage: str,
        step: int | None = None,
        force: bool = False,
    ) -> None:
        with self.cond:
            now = time.monotonic()
            clamped = max(0.0, min(100.0, round(progress, 1)))
            step_changed = step is not None and step != self.step
            stage_changed = stage != self.stage
            if not force and not step_changed and not stage_changed:
                if abs(clamped - self.progress) < 0.5 and (now - self._last_emit) < 0.10:
                    return
            self.progress = clamped
            self.stage = stage
            if step is not None:
                self.step = step
            self._last_emit = now
            self.history.append(
                (
                    "progress",
                    {
                        "progress": self.progress,
                        "stage": self.stage,
                        "step": self.step,
                        "total_steps": self.total_steps,
                    },
                )
            )
            self.cond.notify_all()

    def snapshot(self) -> dict:
        with self.cond:
            return {
                "job_id": self.job_id,
                "mode": self.mode,
                "status": self.status,
                "progress": self.progress,
                "step": self.step,
                "total_steps": self.total_steps,
                "stage": self.stage,
                "result": self.result,
                "error": self.error,
            }


JOBS: dict[str, BuildJob] = {}
JOBS_LOCK = threading.Lock()
BUILD_LOCK = threading.Lock()
MAX_STORED_JOBS = 25


def get_job_safe(job_id: str) -> BuildJob | None:
    with JOBS_LOCK:
        return JOBS.get(job_id)


def prune_old_jobs_locked() -> None:
    if len(JOBS) <= MAX_STORED_JOBS:
        return
    removable = sorted(
        (j for j in JOBS.values() if j.status in {"done", "error", "cancelled"}),
        key=lambda j: j.created_at,
    )
    for old in removable[: max(0, len(JOBS) - MAX_STORED_JOBS)]:
        JOBS.pop(old.job_id, None)


def cancel_all_active_jobs() -> None:
    """Terminate any in-flight FFmpeg subprocesses cleanly on shutdown/signal."""
    with JOBS_LOCK:
        active = list(JOBS.values())
    for job in active:
        if job.status in {"queued", "running"}:
            job.cancel_event.set()
            job.terminate_procs()


def install_signal_handlers() -> None:
    """Install cross-platform shutdown handlers (SIGINT, SIGTERM, Windows SIGBREAK)."""
    atexit.register(cancel_all_active_jobs)

    def _on_signal(_signum, _frame):
        cancel_all_active_jobs()
        raise SystemExit(0)

    for sig_name in ("SIGINT", "SIGTERM", "SIGBREAK"):
        sig = getattr(signal, sig_name, None)
        if sig is not None:
            try:
                signal.signal(sig, _on_signal)
            except (OSError, ValueError):
                pass


def safe_rmtree(path: Path) -> None:
    """Remove directory tree with brief retry backoff for Windows file locks."""
    if not path.exists():
        return
    attempts = 5 if os.name == "nt" else 1
    for attempt in range(attempts):
        try:
            shutil.rmtree(path, ignore_errors=(attempt == attempts - 1))
            if not path.exists():
                return
        except OSError:
            pass
        if attempt + 1 < attempts:
            time.sleep(0.15)


def safe_replace(src: Path, dst: Path) -> None:
    """Atomic file replace with brief retry backoff for Windows Defender / AV locks."""
    attempts = 6 if os.name == "nt" else 1
    for attempt in range(attempts):
        try:
            os.replace(src, dst)
            return
        except PermissionError:
            if attempt + 1 >= attempts:
                raise
            time.sleep(0.2)


def migrate_legacy_work_dir(
    legacy_root: Path | None = None,
    new_root: Path | None = None,
) -> dict[str, int | bool]:
    """
    Non-destructive upgrade path from Boot Animation Studio (.bootanim_studio_work)
    to BootFrame Studio (.bootframe_studio_work). Copies cached uploads without
    deleting user data and records a migration marker so it runs only once.
    """
    target_dir = new_root or WORK_ROOT
    marker = target_dir / ".migrated_from_legacy"
    if marker.exists():
        return {"migrated": False, "copied_uploads": 0}
    candidates = (legacy_root,) if legacy_root is not None else PREV_WORK_ROOTS
    old_dir = next((c for c in candidates if c is not None and c.is_dir()), None)
    if old_dir is None:
        return {"migrated": False, "copied_uploads": 0}

    old_uploads = old_dir / "uploads"
    new_uploads = target_dir / "uploads"
    copied = 0
    try:
        target_dir.mkdir(parents=True, exist_ok=True)
        if old_uploads.is_dir():
            new_uploads.mkdir(parents=True, exist_ok=True)
            for item in old_uploads.iterdir():
                if not item.is_file():
                    continue
                dest = new_uploads / item.name
                if not dest.exists():
                    shutil.copy2(item, dest)
                    copied += 1
        marker.write_text(f"migrated_from={old_dir}\ncopied={copied}\n", encoding="utf-8")
        return {"migrated": True, "copied_uploads": copied}
    except OSError:
        return {"migrated": False, "copied_uploads": copied}


def sweep_orphaned_workdirs(work_root: Path | None = None) -> None:
    """Remove leftover temporary job folders from previous sessions/crashes."""
    root_dir = work_root or WORK_ROOT
    if not root_dir.is_dir():
        return
    for entry in root_dir.iterdir():
        if entry.is_dir() and entry.name.startswith("job_"):
            safe_rmtree(entry)


# ─────────────────────────────────────────────────────────────────────────────
# System, Binary Discovery, Validation & Security Helpers
# ─────────────────────────────────────────────────────────────────────────────

def is_termux() -> bool:
    return "com.termux" in os.environ.get("PREFIX", "")


def _windows_registry_paths() -> list[str]:
    """Read live Machine + User PATH from Windows Registry (finds freshly installed tools)."""
    if os.name != "nt":
        return []
    paths: list[str] = []
    try:
        import winreg  # type: ignore

        for root, subkey in (
            (winreg.HKEY_LOCAL_MACHINE, r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment"),
            (winreg.HKEY_CURRENT_USER, r"Environment"),
        ):
            try:
                with winreg.OpenKey(root, subkey) as key:
                    val, _ = winreg.QueryValueEx(key, "Path")
                    if val:
                        expanded = os.path.expandvars(str(val))
                        paths.extend(p for p in expanded.split(";") if p)
            except OSError:
                continue
    except Exception:
        pass
    return paths


def find_binary(name: str) -> str | None:
    """Locate ffmpeg/ffprobe across PATH, local ./bin, and standard Windows install folders."""
    found = shutil.which(name)
    if found:
        return found

    exe_name = f"{name}.exe" if os.name == "nt" else name
    local_cand = BASE_DIR / "bin" / exe_name
    if local_cand.is_file():
        return str(local_cand)

    if os.name == "nt":
        candidates: list[Path] = []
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
            if d is not None:
                candidates.append(d / exe_name)

        for reg_dir in _windows_registry_paths():
            candidates.append(Path(reg_dir) / exe_name)

        for cand in candidates:
            try:
                if cand.is_file():
                    return str(cand)
            except OSError:
                continue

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


def check_dependencies() -> dict[str, bool]:
    return {
        "ffmpeg": find_binary("ffmpeg") is not None,
        "ffprobe": find_binary("ffprobe") is not None,
        "termux": is_termux(),
    }


def is_regular_file(path: Path) -> bool:
    """Verify path exists and is a regular file (rejects FIFOs, devices, dirs)."""
    try:
        st = path.stat()
        return stat.S_ISREG(st.st_mode)
    except OSError:
        return False


def paths_equal(a: Path, b: Path) -> bool:
    """Compare resolved paths accurately across case-insensitive (Windows) and POSIX filesystems."""
    ra = str(a.resolve())
    rb = str(b.resolve())
    return ra.lower() == rb.lower() if os.name == "nt" else ra == rb


def validate_file_path(raw: str, allowed_exts: set[str]) -> Path:
    if not raw or "\x00" in raw:
        raise ValueError("Invalid file path.")
    p = Path(raw).expanduser().resolve()
    if not is_regular_file(p):
        raise FileNotFoundError("File not found.")
    if p.suffix.lower() not in allowed_exts:
        raise ValueError(f"Unsupported file type: {p.suffix or 'unknown'}")
    return p


def sanitize_zip_filename(name: str, default_name: str = "Custom_BootAnimation_KSU.zip") -> str:
    cleaned = Path(name or default_name).name
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "_", cleaned).strip(" .")
    reserved = {
        "CON", "PRN", "AUX", "NUL",
        *(f"COM{i}" for i in range(1, 10)),
        *(f"LPT{i}" for i in range(1, 10)),
    }
    stem_upper = Path(cleaned).stem.upper()
    if not cleaned or stem_upper in reserved:
        cleaned = default_name
    if not cleaned.lower().endswith(".zip"):
        cleaned += ".zip"
    return cleaned


def clean_prop_value(val: str, fallback: str = "") -> str:
    """Strip CR/LF/NUL to prevent module.prop property injection."""
    cleaned = re.sub(r"[\r\n\x00]+", " ", str(val or "")).strip()
    return cleaned if cleaned else fallback


def sh_single_quote(val: str) -> str:
    """Safely single-quote arbitrary text for POSIX sh (prevents command injection)."""
    safe = re.sub(r"[\r\n\x00]+", " ", str(val or "")).strip()
    return "'" + safe.replace("'", "'\"'\"'") + "'"


def is_safe_zip_member(name: str) -> bool:
    norm = name.replace("\\", "/")
    if not norm or norm.startswith("/") or "\x00" in norm:
        return False
    if re.match(r"^[A-Za-z]:", norm):
        return False
    parts = norm.split("/")
    return not any(part in {"..", ""} for part in parts)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(COPY_CHUNK_SIZE), b""):
            digest.update(chunk)
    return digest.hexdigest()


def write_zip_bytes(
    archive: zipfile.ZipFile,
    arcname: str,
    data: bytes,
    mode: int = 0o644,
    compress_type: int = zipfile.ZIP_STORED,
) -> None:
    """Write bytes into a ZIP with clean Unix permissions and normalized metadata."""
    zi = zipfile.ZipInfo(arcname)
    zi.compress_type = compress_type
    zi.create_system = 3  # Unix
    zi.external_attr = (mode & 0xFFFF) << 16
    archive.writestr(zi, data)


def write_zip_file_stream(
    archive: zipfile.ZipFile,
    src_path: Path,
    arcname: str,
    mode: int = 0o644,
    compress_type: int = zipfile.ZIP_STORED,
) -> None:
    """Stream a file from disk into a ZIP using 1 MB chunks and Unix permissions."""
    zi = zipfile.ZipInfo.from_file(src_path, arcname)
    zi.compress_type = compress_type
    zi.create_system = 3
    zi.external_attr = (mode & 0xFFFF) << 16
    with src_path.open("rb") as src, archive.open(zi, "w") as dst:
        shutil.copyfileobj(src, dst, COPY_CHUNK_SIZE)


# ─────────────────────────────────────────────────────────────────────────────
# Fast Video Probing, Thumbnails & Premade bootanimation.zip Inspection
# ─────────────────────────────────────────────────────────────────────────────

def probe_video(video_path: Path) -> dict:
    ffprobe_bin = find_binary("ffprobe")
    if not ffprobe_bin:
        raise RuntimeError("ffprobe not found. Install FFmpeg first.")

    resolved = video_path.resolve()
    st = resolved.stat()
    cache_key = (str(resolved), st.st_mtime_ns, st.st_size)
    cached = PROBE_CACHE.get(cache_key)
    if cached is not None:
        return dict(cached)

    res = subprocess.run(
        [
            ffprobe_bin,
            "-v", "quiet",
            "-print_format", "json",
            "-show_format",
            "-show_streams",
            str(resolved),
        ],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=15,
        creationflags=SUBPROC_FLAGS,
    )
    if res.returncode != 0:
        raise RuntimeError("ffprobe could not read this video file.")

    data = json.loads(res.stdout or "{}")
    stream = next((s for s in data.get("streams", []) if s.get("codec_type") == "video"), None)
    if not stream:
        raise RuntimeError("No video stream found in file.")

    fps = 0.0
    rate = stream.get("avg_frame_rate") or stream.get("r_frame_rate") or "0/1"
    if "/" in rate:
        num, den = rate.split("/", 1)
        try:
            fps = float(num) / float(den) if float(den) != 0 else 0.0
        except ValueError:
            fps = 0.0

    duration = 0.0
    for cand in (stream.get("duration"), data.get("format", {}).get("duration")):
        try:
            if cand and float(cand) > 0:
                duration = float(cand)
                break
        except (TypeError, ValueError):
            continue

    w = int(stream.get("width") or 0)
    h = int(stream.get("height") or 0)
    rotation = 0
    for sd in stream.get("side_data_list") or []:
        if "rotation" in sd:
            try:
                rotation = abs(int(round(float(sd["rotation"])))) % 360
                break
            except (TypeError, ValueError):
                pass
    if rotation == 0:
        tag_rot = (stream.get("tags") or {}).get("rotate")
        if tag_rot is not None:
            try:
                rotation = abs(int(round(float(tag_rot)))) % 360
            except (TypeError, ValueError):
                pass
    if rotation in {90, 270}:
        w, h = h, w

    info = {
        "name": resolved.name,
        "path": str(resolved),
        "size_mb": round(st.st_size / (1024 * 1024), 2),
        "width": w,
        "height": h,
        "fps": round(fps, 2),
        "duration": round(duration, 2),
        "codec": str(stream.get("codec_name") or "unknown"),
    }
    PROBE_CACHE.set(cache_key, info)
    return dict(info)


def extract_thumbnail_bytes(video_path: Path, timestamp: float = 0.0) -> bytes:
    ffmpeg_bin = find_binary("ffmpeg")
    if not ffmpeg_bin:
        raise RuntimeError("ffmpeg not found.")

    resolved = video_path.resolve()
    st = resolved.stat()
    t_bucket = round(max(0.0, timestamp), 1)
    cache_key = (str(resolved), st.st_mtime_ns, t_bucket)
    cached = THUMB_CACHE.get(cache_key)
    if cached is not None:
        return cached

    cmd = [ffmpeg_bin, "-hide_banner", "-loglevel", "error"]
    if t_bucket > 0.01:
        cmd += ["-ss", f"{t_bucket:.2f}"]
    cmd += [
        "-i", str(resolved),
        "-frames:v", "1",
        "-vf", "scale='min(960,iw)':-2,format=yuvj420p",
        "-f", "image2pipe",
        "-vcodec", "mjpeg",
        "-q:v", "4",
        "pipe:1",
    ]
    res = subprocess.run(cmd, capture_output=True, timeout=12, creationflags=SUBPROC_FLAGS)
    if res.returncode != 0 or not res.stdout:
        raise RuntimeError("Failed to extract preview frame.")

    THUMB_CACHE.set(cache_key, res.stdout)
    return res.stdout


def parse_desc_txt(raw_text: str) -> dict:
    """Parse Android bootanimation desc.txt into structured metadata (BOM-safe)."""
    cleaned = raw_text.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
    lines = [ln.strip() for ln in cleaned.splitlines() if ln.strip()]
    if not lines:
        raise RuntimeError("desc.txt is empty.")

    header_parts = lines[0].split()
    if len(header_parts) < 3 or not all(p.isdigit() for p in header_parts[:3]):
        raise RuntimeError(f"Invalid desc.txt header: '{lines[0]}'")

    width, height, fps = int(header_parts[0]), int(header_parts[1]), int(header_parts[2])
    if width <= 0 or height <= 0 or fps <= 0:
        raise RuntimeError(f"Invalid desc.txt dimensions or FPS: {width}x{height} @ {fps}")

    parts: list[dict] = []
    for ln in lines[1:]:
        tokens = ln.split()
        if len(tokens) >= 4 and tokens[0] in {"p", "c", "f"}:
            try:
                count = int(tokens[1])
                pause = int(tokens[2])
            except ValueError:
                continue
            part_dir = tokens[3].replace("\\", "/").strip("/")
            if not is_safe_zip_member(part_dir):
                raise RuntimeError(f"Unsafe part path in desc.txt: {part_dir}")
            parts.append(
                {
                    "type": tokens[0],
                    "count": count,
                    "pause": pause,
                    "path": part_dir,
                }
            )
    if not parts:
        raise RuntimeError("desc.txt defines no valid animation parts.")

    return {
        "width": width,
        "height": height,
        "fps": fps,
        "parts": parts,
        "raw": "\n".join(lines) + "\n",
    }


def inspect_premade_bootanim(zip_path: Path) -> dict:
    """Validate and inspect a premade bootanimation.zip safely (zip-bomb, BOM & path safe)."""
    resolved = zip_path.resolve()
    st = resolved.stat()
    cache_key = (str(resolved), st.st_mtime_ns, st.st_size)
    cached = BOOTANIM_CACHE.get(cache_key)
    if cached is not None:
        return dict(cached)

    try:
        with zipfile.ZipFile(resolved, "r") as zf:
            infos = zf.infolist()
            if len(infos) > MAX_BOOTANIM_ENTRIES:
                raise RuntimeError(f"ZIP contains too many entries ({len(infos)} > {MAX_BOOTANIM_ENTRIES}).")

            total_uncompressed = 0
            all_stored = True
            desc_info = None
            part_frames: dict[str, list[str]] = {}

            for info in infos:
                norm = info.filename.replace("\\", "/")
                if info.is_dir() or norm.endswith("/"):
                    continue
                if not is_safe_zip_member(norm):
                    raise RuntimeError(f"Unsafe path detected inside ZIP: {info.filename}")
                total_uncompressed += info.file_size
                if total_uncompressed > MAX_BOOTANIM_UNCOMPRESSED:
                    raise RuntimeError("ZIP exceeds maximum safe uncompressed size (1.5 GB).")
                if info.compress_type != zipfile.ZIP_STORED:
                    all_stored = False
                if norm == "desc.txt":
                    if info.file_size > 256 * 1024:
                        raise RuntimeError("desc.txt is unexpectedly large.")
                    desc_info = info
                elif "/" in norm:
                    folder, fname = norm.rsplit("/", 1)
                    if Path(fname).suffix.lower() in IMAGE_EXTS:
                        part_frames.setdefault(folder, []).append(info.filename)

            if desc_info is None:
                raise RuntimeError("Not a valid bootanimation.zip: missing root desc.txt.")

            raw_bytes = zf.read(desc_info)
            has_bom = raw_bytes.startswith(b"\xef\xbb\xbf")
            raw_desc = raw_bytes.decode("utf-8", errors="replace")
            has_crlf = ("\r" in raw_desc) or has_bom
            parsed = parse_desc_txt(raw_desc)
    except zipfile.BadZipFile as exc:
        raise RuntimeError("Corrupted or invalid ZIP archive.") from exc

    total_frames = 0
    parts_summary = []
    for p in parsed["parts"]:
        frames = sorted(part_frames.get(p["path"], []))
        FRAME_LIST_CACHE.set((str(resolved), st.st_mtime_ns, st.st_size, p["path"]), frames)
        total_frames += len(frames)
        parts_summary.append({**p, "frame_count": len(frames)})

    if total_frames == 0:
        raise RuntimeError("No image frames (.png/.jpg/.webp) found in referenced part folders.")

    result = {
        "name": resolved.name,
        "path": str(resolved),
        "size_mb": round(st.st_size / (1024 * 1024), 2),
        "width": parsed["width"],
        "height": parsed["height"],
        "fps": parsed["fps"],
        "parts": parts_summary,
        "total_frames": total_frames,
        "duration_est": round(total_frames / max(1, parsed["fps"]), 2),
        "is_stored": all_stored,
        "has_crlf": has_crlf,
        "needs_fix": (not all_stored) or has_crlf,
        "desc_txt": parsed["raw"].strip(),
    }
    BOOTANIM_CACHE.set(cache_key, result)
    return dict(result)


def read_donor_props(donor_zip: Path) -> dict[str, str]:
    props: dict[str, str] = {}
    try:
        with zipfile.ZipFile(donor_zip, "r") as archive:
            target_info = archive.NameToInfo.get("module.prop")
            if target_info is None:
                for info in archive.infolist():
                    if info.is_dir():
                        continue
                    norm = info.filename.replace("\\", "/")
                    if is_safe_zip_member(norm) and norm == "module.prop":
                        target_info = info
                        break
            if not target_info:
                raise RuntimeError("Donor ZIP does not contain module.prop at its root.")
            if target_info.file_size > MAX_DONOR_SCRIPT_BYTES:
                raise RuntimeError("module.prop is too large.")
            raw = archive.read(target_info).decode("utf-8", errors="replace").lstrip("\ufeff")
            for line in raw.splitlines():
                m = re.match(r"^\s*([A-Za-z0-9_.-]+)\s*=(.*)$", line)
                if m:
                    props[m.group(1)] = clean_prop_value(m.group(2))
    except zipfile.BadZipFile as exc:
        raise RuntimeError("Corrupted donor ZIP file.") from exc
    return props


def classify_zip_fast(path: Path) -> str | None:
    """O(1) central-directory check distinguishing bootanimation.zip vs donor module."""
    try:
        with zipfile.ZipFile(path, "r") as zf:
            info_map = zf.NameToInfo
            if "desc.txt" in info_map:
                return "bootanim"
            if "module.prop" in info_map:
                return "donor"
            for name in info_map:
                norm = name.replace("\\", "/")
                if norm == "desc.txt":
                    return "bootanim"
                if norm == "module.prop":
                    return "donor"
    except (zipfile.BadZipFile, OSError):
        return None
    return None


def get_quick_directories() -> list[dict[str, str]]:
    home = Path.home()
    candidates: list[tuple[str, Path]] = [
        ("Current", Path.cwd()),
        ("Desktop", home / "Desktop"),
        ("Downloads", home / "Downloads"),
        ("Videos", home / "Videos"),
        ("Movies", home / "Movies"),
        ("Documents", home / "Documents"),
        ("Home", home),
    ]
    if os.name == "nt":
        for letter in string.ascii_uppercase:
            drive = Path(f"{letter}:\\")
            try:
                if drive.exists() and drive.is_dir():
                    candidates.append((f"{letter}:", drive))
            except OSError:
                continue

    seen: set[str] = set()
    items: list[dict[str, str]] = []
    for label, p in candidates:
        try:
            if p.is_dir():
                resolved = str(p.resolve())
                key = resolved.lower() if os.name == "nt" else resolved
                if key not in seen:
                    seen.add(key)
                    items.append({"label": label, "path": resolved})
        except OSError:
            continue
    return items


def scan_folder(folder: Path) -> tuple[list[dict], list[dict], list[dict], list[dict]]:
    """High-speed os.scandir directory scanner classifying videos, bootanims, and donors."""
    subdirs: list[dict] = []
    videos: list[dict] = []
    bootanims: list[dict] = []
    donors: list[dict] = []

    try:
        with os.scandir(folder) as it:
            entries = sorted(it, key=lambda e: e.name.lower())
    except OSError as exc:
        raise RuntimeError(f"Cannot read directory: {exc}") from exc

    for entry in entries:
        try:
            if entry.name.startswith("."):
                continue
            if os.name == "nt" and entry.name.startswith("$"):
                continue
            if entry.is_dir(follow_symlinks=False):
                subdirs.append({"name": entry.name, "path": str(Path(entry.path).resolve())})
                continue
            if not entry.is_file(follow_symlinks=True):
                continue

            ext = Path(entry.name).suffix.lower()
            if ext not in VIDEO_EXTS and ext not in ZIP_EXTS:
                continue

            st = entry.stat()
            resolved_path = Path(entry.path).resolve()
            item = {
                "name": entry.name,
                "path": str(resolved_path),
                "size_mb": round(st.st_size / (1024 * 1024), 2),
                "mtime": int(st.st_mtime),
            }
            if ext in VIDEO_EXTS:
                videos.append(item)
            elif ext in ZIP_EXTS:
                kind = classify_zip_fast(resolved_path)
                if kind == "bootanim":
                    bootanims.append(item)
                elif kind == "donor":
                    donors.append(item)
        except OSError:
            continue

    return subdirs, videos, bootanims, donors


# ─────────────────────────────────────────────────────────────────────────────
# KSU / Magisk Template Generation (Clean, Neutral & Hardcoded @mgxarnab Credit)
# ─────────────────────────────────────────────────────────────────────────────

UPDATE_BINARY_SCRIPT = """#!/sbin/sh
umask 022
ui_print() { echo "$1"; }

OUTFD=$2
ZIPFILE=$3

mount /data 2>/dev/null
[ -f /data/adb/magisk/util_functions.sh ] || {
  ui_print "! Please install this module in KernelSU, KernelSU Next, APatch, or Magisk."
  exit 1
}

. /data/adb/magisk/util_functions.sh
install_module
exit 0
"""

UPDATER_SCRIPT_CONTENT = "#MAGISK\n"

UNINSTALL_SCRIPT_CONTENT = """#!/system/bin/sh
# Clean uninstall hook — removes module overlay cleanly on reboot
"""


def build_customize_sh(props: dict[str, str], media_dir: str, include_dark: bool) -> str:
    """Generate a hardened, injection-proof KernelSU/Magisk customize.sh with @mgxarnab credit."""
    mod_name = sh_single_quote(props.get("name", "Custom Boot Animation"))
    mod_ver = sh_single_quote(props.get("version", "v1.0"))
    mod_author = sh_single_quote(props.get("author", "Custom"))
    safe_media = sh_single_quote(media_dir)
    dark_flag = "true" if include_dark else "false"

    return (
        "#!/system/bin/sh\n"
        "SKIPUNZIP=0\n"
        "\n"
        f"MOD_TITLE={mod_name}\n"
        f"MOD_VER={mod_ver}\n"
        f"MOD_AUTH={mod_author}\n"
        f"TARGET_MEDIA={safe_media}\n"
        "\n"
        "ui_print \"**********************************************\"\n"
        "ui_print \"  $MOD_TITLE\"\n"
        "ui_print \"  Version : $MOD_VER\"\n"
        "ui_print \"  Author  : $MOD_AUTH\"\n"
        f"ui_print \"  Builder : {APP_NAME} ({HARDCODED_INSTALLER_CREDIT})\"\n"
        "ui_print \"**********************************************\"\n"
        "\n"
        "if [ ! -f \"$MODPATH/$TARGET_MEDIA/bootanimation.zip\" ]; then\n"
        "  abort \"! bootanimation.zip missing from module package.\"\n"
        "fi\n"
        "\n"
        "ui_print \"- Installing to /$TARGET_MEDIA/bootanimation.zip\"\n"
        f"if [ \"{dark_flag}\" = \"true\" ] && [ -f \"$MODPATH/$TARGET_MEDIA/bootanimation-dark.zip\" ]; then\n"
        "  ui_print \"- Installing dark theme bootanimation-dark.zip\"\n"
        "fi\n"
        "\n"
        "set_perm_recursive \"$MODPATH\" 0 0 0755 0644\n"
        "ui_print \"- Done! Reboot to enjoy your new boot animation.\"\n"
    )


def ensure_donor_customize_credit(raw_script: str) -> str:
    """Normalize LF endings on donor customize.sh and ensure @mgxarnab credit appears."""
    text = raw_script.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n").rstrip() + "\n"
    if HARDCODED_INSTALLER_CREDIT.lower() not in text.lower():
        text += f'\nui_print "- Packaged with {APP_NAME} ({HARDCODED_INSTALLER_CREDIT})"\n'
    return text


def build_module_prop(props_input: dict[str, str], base_lines: list[str] | None = None) -> str:
    """Generate clean LF-only module.prop without injection or forced branding."""
    lines = list(base_lines or [])
    positions: dict[str, int] = {}
    for idx, line in enumerate(lines):
        m = re.match(r"^\s*([A-Za-z0-9_.-]+)\s*=(.*)$", line)
        if m:
            positions[m.group(1)] = idx

    ordered_keys = ("id", "name", "version", "versionCode", "author", "description")
    for key in ordered_keys:
        val = clean_prop_value(props_input.get(key, ""))
        if not val:
            continue
        new_line = f"{key}={val}"
        if key in positions:
            lines[positions[key]] = new_line
        else:
            lines.append(new_line)

    return "\n".join(lines).rstrip() + "\n"


# ─────────────────────────────────────────────────────────────────────────────
# Multi-Clip desc.txt Builder & Parallel FFmpeg Pipeline
# ─────────────────────────────────────────────────────────────────────────────

def build_scale_filter(width: int, height: int, scale_mode: str) -> str:
    if scale_mode == "fit":
        return (
            f"scale={width}:{height}:force_original_aspect_ratio=decrease,"
            f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:black,setsar=1"
        )
    if scale_mode == "stretch":
        return f"scale={width}:{height},setsar=1"
    return (
        f"scale={width}:{height}:force_original_aspect_ratio=increase,"
        f"crop={width}:{height},setsar=1"
    )


def normalize_clips(raw_clips: list[dict], default_scale: str) -> list[dict]:
    """Validate, sanitize, and canonically order 1 to 3 video clips (intro -> video -> loop)."""
    if not isinstance(raw_clips, list) or not (1 <= len(raw_clips) <= MAX_CLIPS):
        raise ValueError(f"Provide between 1 and {MAX_CLIPS} video clips.")

    normalized: list[dict] = []
    loop_count = 0

    for idx, item in enumerate(raw_clips):
        if not isinstance(item, dict):
            raise ValueError(f"Clip #{idx + 1} is invalid.")
        vpath = validate_file_path(str(item.get("video_path", "")).strip(), VIDEO_EXTS)

        role = str(item.get("role", "loop")).strip().lower()
        if role not in VALID_ROLES:
            raise ValueError(f"Invalid clip role '{role}'. Choose intro, video, or loop.")
        if role == "loop":
            loop_count += 1
            if loop_count > 1:
                raise ValueError("Only one clip can be set as 'loop' (infinite loop must be the final part).")

        start_sec = max(0.0, float(item.get("start_sec", 0.0) or 0.0))
        duration = max(1.0, min(30.0, float(item.get("duration", 6.0) or 6.0)))
        pause_frames = max(0, min(120, int(item.get("pause", 0) or 0)))

        part_type = str(item.get("part_type", "p")).strip().lower()
        if part_type not in {"p", "c"}:
            part_type = "p"

        if role == "loop":
            play_count = 0
            part_type = "p"  # Never emit 'c 0' (uninterruptible infinite loop)
        else:
            play_count = max(1, min(10, int(item.get("play_count", 1) or 1)))

        scale_mode = str(item.get("scale_mode") or default_scale).strip().lower()
        if scale_mode not in {"crop", "fit", "stretch"}:
            scale_mode = default_scale

        normalized.append(
            {
                "orig_index": idx,
                "video_path": str(vpath),
                "name": vpath.name,
                "role": role,
                "start_sec": start_sec,
                "duration": duration,
                "pause": pause_frames,
                "part_type": part_type,
                "play_count": play_count,
                "pad_short_video": bool(item.get("pad_short_video", False)),
                "scale_mode": scale_mode,
            }
        )

    # Canonical Android playback order: intro -> video -> loop
    normalized.sort(key=lambda c: (ROLE_ORDER[c["role"]], c["orig_index"]))
    for part_idx, clip in enumerate(normalized):
        clip["part_name"] = f"part{part_idx}"
    return normalized


def resolve_part_directive(clip: dict, desc_template: str) -> tuple[str, int, int]:
    """Compute (type, count, pause) for a part based on selected desc.txt template."""
    role = clip["role"]
    pause = max(0, min(120, int(clip.get("pause", 0) or 0)))
    count = 0 if role == "loop" else max(1, int(clip.get("play_count", 1) or 1))

    if count == 0:
        # Infinite loop must ALWAYS be 'p' (interruptible) so Android finishes booting!
        return "p", 0, pause

    if desc_template == "standard":
        ptype = "p"
    elif desc_template == "complete_intro":
        ptype = "c" if role == "intro" else "p"
    elif desc_template == "complete_all":
        ptype = "c" if role in {"intro", "video"} else "p"
    else:  # custom
        ptype = clip.get("part_type", "p")
        if ptype not in {"p", "c"}:
            ptype = "p"

    return ptype, count, pause


def generate_multi_desc_text(
    width: int,
    height: int,
    fps: int,
    parts_spec: list[dict],
    desc_template: str = "standard",
) -> str:
    """Generate strictly valid ASCII LF-terminated Android desc.txt."""
    lines = [f"{width} {height} {fps}"]
    for spec in parts_spec:
        ptype, count, pause = resolve_part_directive(spec, desc_template)
        lines.append(f"{ptype} {count} {pause} {spec['part_name']}")
    return "\n".join(lines) + "\n"


def render_single_clip_ffmpeg(
    job: BuildJob,
    clip: dict,
    out_dir: Path,
    width: int,
    height: int,
    fps: int,
    image_format: str,
    png_level: int,
    jpg_quality: int,
    threads_per_proc: int,
    on_frame_progress,
) -> tuple[str, int]:
    """Single-pass FFmpeg extraction for one part directory."""
    if job.cancel_event.is_set():
        raise InterruptedError("Build cancelled by user.")

    ffmpeg_bin = find_binary("ffmpeg")
    if not ffmpeg_bin:
        raise RuntimeError("ffmpeg binary not found.")

    out_dir.mkdir(parents=True, exist_ok=True)
    video_path = Path(clip["video_path"])
    start_sec = float(clip["start_sec"])
    duration = float(clip["duration"])
    pad_short = bool(clip["pad_short_video"])
    scale_mode = str(clip["scale_mode"])

    src_meta = probe_video(video_path)
    if src_meta["duration"] > 0 and start_sec >= src_meta["duration"]:
        raise RuntimeError(
            f"[{clip['role']}] Start offset ({start_sec:.1f}s) exceeds '{video_path.name}' "
            f"duration ({src_meta['duration']:.1f}s)."
        )

    max_frames = max(1, int(round(fps * duration)))
    avail_dur = max(0.1, src_meta["duration"] - start_sec) if src_meta["duration"] > 0 else duration
    effective_dur = duration if pad_short else min(duration, avail_dur)
    expected_frames = max(1, min(max_frames, int(round(effective_dur * fps))))

    # Reset PTS first so .ts/.mkv/trimmed streams never emit leading duplicate frames
    filters = ["setpts=PTS-STARTPTS", f"fps={fps}", build_scale_filter(width, height, scale_mode)]
    if pad_short:
        filters.append(f"tpad=stop_mode=clone:stop_duration={duration + 1:.2f}")
    filters.append(f"trim=end_frame={max_frames}")
    filters.append(f"setpts=N/({fps}*TB)")
    filters.append("format=yuvj420p" if image_format == "jpg" else "format=rgb24")

    cmd = [
        ffmpeg_bin,
        "-hide_banner",
        "-loglevel", "error",
        "-nostats",
        "-progress", "pipe:1",
        "-y",
        "-threads", str(threads_per_proc),
    ]
    if start_sec > 0.001:
        cmd += ["-ss", f"{start_sec:.3f}"]
    cmd += ["-i", str(video_path), "-an", "-sn", "-dn"]
    if not pad_short:
        cmd += ["-t", f"{duration:.3f}"]
    cmd += [
        "-vf", ",".join(filters),
        "-frames:v", str(max_frames),
        "-start_number", "0",
    ]
    if image_format == "jpg":
        cmd += ["-q:v", str(jpg_quality)]
    else:
        cmd += ["-compression_level", str(png_level)]
    cmd.append(str(out_dir / f"%05d.{image_format}"))

    proc = subprocess.Popen(
        cmd,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
        bufsize=1,
        creationflags=SUBPROC_FLAGS,
    )
    job.register_proc(proc)
    error_lines: list[str] = []

    try:
        assert proc.stdout is not None
        for raw_line in proc.stdout:
            if job.cancel_event.is_set():
                try:
                    proc.terminate()
                    proc.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    proc.kill()
                except OSError:
                    pass
                raise InterruptedError("Build cancelled by user.")

            line = raw_line.strip()
            if not line:
                continue
            if line.startswith("frame="):
                val = line.split("=", 1)[1].strip()
                if val.isdigit():
                    on_frame_progress(clip["part_name"], min(int(val), expected_frames), expected_frames)
            elif "=" not in line:
                error_lines.append(line)

        rc = proc.wait()
        if job.cancel_event.is_set():
            raise InterruptedError("Build cancelled by user.")
        if rc != 0:
            tail = "\n".join(error_lines[-8:]) or f"FFmpeg exited with code {rc}."
            raise RuntimeError(f"[{clip['role']} - {video_path.name}] {tail}")
    finally:
        job.unregister_proc(proc)

    rendered = len(list(out_dir.glob(f"*.{image_format}")))
    if rendered == 0:
        raise RuntimeError(f"[{clip['role']}] FFmpeg rendered 0 frames for '{video_path.name}'.")
    on_frame_progress(clip["part_name"], expected_frames, expected_frames)
    return clip["part_name"], rendered


def prepare_module_files(
    job: BuildJob,
    donor_path: Path | None,
    props_input: dict[str, str],
    media_dir: str,
    include_dark: bool,
) -> dict[str, bytes]:
    """Assemble module.prop, customize.sh, uninstall.sh, and META-INF files in memory."""
    base_prop_lines: list[str] = []
    customize_bytes: bytes | None = None
    uninstall_bytes: bytes | None = None

    if donor_path and donor_path.is_file():
        job.log(f"Reading donor module template: {donor_path.name}")
        with zipfile.ZipFile(donor_path, "r") as zf:
            for info in zf.infolist():
                if info.is_dir():
                    continue
                norm = info.filename.replace("\\", "/")
                if not is_safe_zip_member(norm) or "/" in norm:
                    continue
                if info.file_size > MAX_DONOR_SCRIPT_BYTES:
                    continue
                if norm == "module.prop":
                    raw = zf.read(info).decode("utf-8", errors="replace").lstrip("\ufeff")
                    base_prop_lines = raw.replace("\r\n", "\n").replace("\r", "\n").splitlines()
                elif norm == "customize.sh":
                    raw = zf.read(info).decode("utf-8", errors="replace")
                    customize_bytes = ensure_donor_customize_credit(raw).encode("utf-8")
                elif norm == "uninstall.sh":
                    raw = zf.read(info).decode("utf-8", errors="replace").lstrip("\ufeff")
                    raw = raw.replace("\r\n", "\n").replace("\r", "\n")
                    uninstall_bytes = (raw.rstrip() + "\n").encode("utf-8")
        if not base_prop_lines:
            raise RuntimeError("Donor ZIP must contain a valid root module.prop.")
    else:
        job.log("Using clean built-in KernelSU / Magisk module template.")

    module_prop_text = build_module_prop(props_input, base_prop_lines)
    if customize_bytes is None:
        customize_bytes = build_customize_sh(props_input, media_dir, include_dark).encode("utf-8")
    if uninstall_bytes is None:
        uninstall_bytes = UNINSTALL_SCRIPT_CONTENT.encode("utf-8")

    return {
        "module.prop": module_prop_text.encode("utf-8"),
        "customize.sh": customize_bytes,
        "uninstall.sh": uninstall_bytes,
        "META-INF/com/google/android/update-binary": UPDATE_BINARY_SCRIPT.encode("utf-8"),
        "META-INF/com/google/android/updater-script": UPDATER_SCRIPT_CONTENT.encode("utf-8"),
    }


def repack_premade_as_stored(job: BuildJob, src_zip: Path, dest_zip: Path) -> None:
    """Repack a premade bootanimation.zip as strictly ZIP_STORED with clean LF ASCII desc.txt."""
    with zipfile.ZipFile(src_zip, "r") as zin, zipfile.ZipFile(
        dest_zip, "w", compression=zipfile.ZIP_STORED
    ) as zout:
        for info in zin.infolist():
            if job.cancel_event.is_set():
                raise InterruptedError("Build cancelled by user.")
            norm = info.filename.replace("\\", "/")
            if info.is_dir() or norm.endswith("/") or not is_safe_zip_member(norm):
                continue
            if norm == "desc.txt":
                raw = zin.read(info).decode("utf-8", errors="replace").lstrip("\ufeff")
                clean_desc = raw.replace("\r\n", "\n").replace("\r", "\n").rstrip() + "\n"
                write_zip_bytes(zout, "desc.txt", clean_desc.encode("ascii", errors="ignore"))
            else:
                zi = zipfile.ZipInfo(norm)
                zi.compress_type = zipfile.ZIP_STORED
                zi.create_system = 3
                zi.external_attr = 0o644 << 16
                with zin.open(info, "r") as src, zout.open(zi, "w") as dst:
                    shutil.copyfileobj(src, dst, COPY_CHUNK_SIZE)


def package_ksu_module(
    tmp_output: Path,
    module_files: dict[str, bytes],
    bootanim_zip_path: Path,
    media_dir: str,
    include_dark: bool,
) -> None:
    """Create the final KernelSU / Magisk flashable module ZIP with proper Unix perms."""
    exec_paths = {"customize.sh", "uninstall.sh", "META-INF/com/google/android/update-binary"}

    with zipfile.ZipFile(tmp_output, "w", compression=zipfile.ZIP_STORED) as archive:
        for arcname, content in module_files.items():
            mode = 0o755 if arcname in exec_paths else 0o644
            write_zip_bytes(archive, arcname, content, mode=mode)

        write_zip_file_stream(archive, bootanim_zip_path, f"{media_dir}/bootanimation.zip")
        if include_dark:
            write_zip_file_stream(archive, bootanim_zip_path, f"{media_dir}/bootanimation-dark.zip")


def verify_module_zip(
    module_zip: Path,
    media_dir: str,
    include_dark: bool,
    expected_desc: str | None = None,
    expected_part_counts: dict[str, int] | None = None,
    image_format: str | None = None,
) -> None:
    """Fast structural & ZIP_STORED verification via central directory metadata."""
    light_entry = f"{media_dir}/bootanimation.zip"
    dark_entry = f"{media_dir}/bootanimation-dark.zip"
    expected_entries = {
        "module.prop",
        "customize.sh",
        "uninstall.sh",
        "META-INF/com/google/android/update-binary",
        "META-INF/com/google/android/updater-script",
        light_entry,
    }
    anim_entries = [light_entry]
    if include_dark:
        expected_entries.add(dark_entry)
        anim_entries.append(dark_entry)

    with zipfile.ZipFile(module_zip, "r") as mod:
        names = set(mod.namelist())
        missing = expected_entries - names
        if missing:
            raise RuntimeError("Missing entries in module ZIP: " + ", ".join(sorted(missing)))

        media_prefix = f"{media_dir}/"
        media_contents = {n for n in names if n.startswith(media_prefix) and not n.endswith("/")}
        allowed_media = {light_entry} | ({dark_entry} if include_dark else set())
        extra_media = media_contents - allowed_media
        if extra_media:
            raise RuntimeError("Unexpected files inside media directory: " + ", ".join(sorted(extra_media)))

        for entry in anim_entries:
            with mod.open(entry) as entry_fp:
                with zipfile.ZipFile(entry_fp, "r") as anim:
                    infos = anim.infolist()
                    for info in infos:
                        if not info.is_dir() and info.compress_type != zipfile.ZIP_STORED:
                            raise RuntimeError(f"{entry}: '{info.filename}' is not ZIP_STORED.")

                    raw_desc = anim.read("desc.txt")
                    if raw_desc.startswith(b"\xef\xbb\xbf"):
                        raise RuntimeError(f"{entry}: desc.txt contains a UTF-8 BOM.")
                    if b"\r" in raw_desc:
                        raise RuntimeError(f"{entry}: desc.txt contains Windows CRLF line endings.")
                    if expected_desc is not None and raw_desc.decode("ascii", errors="replace") != expected_desc:
                        raise RuntimeError(f"{entry}: desc.txt verification mismatch.")

                    if expected_part_counts and image_format:
                        ext_suffix = f".{image_format}"
                        counts: dict[str, int] = {}
                        for info in infos:
                            if info.is_dir():
                                continue
                            norm = info.filename.replace("\\", "/")
                            if "/" in norm and norm.lower().endswith(ext_suffix):
                                part = norm.rsplit("/", 1)[0]
                                counts[part] = counts.get(part, 0) + 1
                        for part, exp_cnt in expected_part_counts.items():
                            if counts.get(part, 0) != exp_cnt:
                                raise RuntimeError(
                                    f"{entry}: {part} frame count mismatch ({counts.get(part, 0)} != {exp_cnt})."
                                )


# ─────────────────────────────────────────────────────────────────────────────
# Main Build Executors (Premade Mode & Parallel Multi-Clip Video Mode)
# ─────────────────────────────────────────────────────────────────────────────

def execute_premade_build(job: BuildJob, cfg: dict) -> None:
    """Fast-path builder: wraps a premade bootanimation.zip directly into a KSU module."""
    job_work = WORK_ROOT / f"job_{job.job_id}"
    output_path = Path(cfg["output_path"])
    tmp_output = output_path.parent / f".{output_path.name}.{job.job_id}.tmp"
    job.total_steps = 4

    try:
        job.status = "running"
        job_work.mkdir(parents=True, exist_ok=True)
        output_path.parent.mkdir(parents=True, exist_ok=True)

        premade_path = Path(cfg["premade_zip_path"])
        donor_path = Path(cfg["donor_path"]) if cfg.get("donor_path") else None
        media_dir = str(cfg["media_dir"])
        include_dark = bool(cfg["include_dark"])
        props_input = cfg["module_prop"]

        job.update(15, "Inspecting premade bootanimation.zip...", step=1, force=True)
        meta = inspect_premade_bootanim(premade_path)
        job.log(
            f"Validated premade ZIP: {meta['width']}x{meta['height']} @ {meta['fps']} FPS "
            f"({meta['total_frames']} frames across {len(meta['parts'])} part(s))."
        )

        if job.cancel_event.is_set():
            raise InterruptedError("Build cancelled by user.")

        job.update(40, "Preparing KernelSU module files...", step=2, force=True)
        module_files = prepare_module_files(job, donor_path, props_input, media_dir, include_dark)

        bootanim_source = premade_path
        if meta["needs_fix"]:
            job.log(
                "Premade ZIP had compressed entries or CRLF/BOM desc.txt — repacking as ZIP_STORED for Android compatibility...",
                "warn",
            )
            fixed_zip = job_work / "bootanimation.zip"
            repack_premade_as_stored(job, premade_path, fixed_zip)
            bootanim_source = fixed_zip
        else:
            job.log("Premade ZIP is already ZIP_STORED — direct zero-copy packaging.", "success")

        if job.cancel_event.is_set():
            raise InterruptedError("Build cancelled by user.")

        job.update(70, f"Packaging {media_dir}/bootanimation.zip...", step=3, force=True)
        package_ksu_module(tmp_output, module_files, bootanim_source, media_dir, include_dark)

        job.update(90, "Verifying module integrity & SHA-256...", step=4, force=True)
        verify_module_zip(tmp_output, media_dir, include_dark)
        digest = sha256_file(tmp_output)
        safe_replace(tmp_output, output_path)
        size_mb = round(output_path.stat().st_size / (1024 * 1024), 2)

        job.status = "done"
        job.result = {
            "mode": "premade",
            "filename": output_path.name,
            "path": str(output_path.resolve()),
            "size_mb": size_mb,
            "frames": meta["total_frames"],
            "parts": meta["parts"],
            "actual_seconds": meta["duration_est"],
            "fps": meta["fps"],
            "width": meta["width"],
            "height": meta["height"],
            "format": "premade",
            "media_dir": media_dir,
            "include_dark": include_dark,
            "sha256": digest,
            "desc_txt": meta["desc_txt"],
            "download_url": f"/api/download/{job.job_id}",
        }
        job.update(100, "Premade module verified & ready!", step=4, force=True)
        job.log(f"Module ready: {output_path.name} ({size_mb:.2f} MB)", "success")
        job.emit("complete", job.result)

    except InterruptedError:
        job.status = "cancelled"
        tmp_output.unlink(missing_ok=True)
        job.log("Build cancelled.", "warn")
        job.emit("cancelled", {"message": "Build cancelled."})
    except Exception as exc:
        job.status = "error"
        job.error = str(exc)
        tmp_output.unlink(missing_ok=True)
        job.log(f"Error: {exc}", "error")
        job.emit("error_event", {"message": str(exc)})
    finally:
        safe_rmtree(job_work)
        BUILD_LOCK.release()


def execute_video_build(job: BuildJob, cfg: dict) -> None:
    """High-speed parallel multi-clip (up to 3 videos) boot animation builder."""
    job_work = WORK_ROOT / f"job_{job.job_id}"
    output_path = Path(cfg["output_path"])
    tmp_output = output_path.parent / f".{output_path.name}.{job.job_id}.tmp"
    job.total_steps = 6

    try:
        job.status = "running"
        job_work.mkdir(parents=True, exist_ok=True)
        output_path.parent.mkdir(parents=True, exist_ok=True)

        clips: list[dict] = cfg["clips"]
        donor_path = Path(cfg["donor_path"]) if cfg.get("donor_path") else None
        width = int(cfg["width"])
        height = int(cfg["height"])
        fps = int(cfg["fps"])
        image_format = str(cfg["image_format"])
        png_level = int(cfg["png_level"])
        jpg_quality = int(cfg["jpg_quality"])
        media_dir = str(cfg["media_dir"])
        include_dark = bool(cfg["include_dark"])
        desc_template = str(cfg["desc_template"])
        split_intro_sec = int(cfg.get("single_split_intro_sec", 0))
        cleanup_work = bool(cfg.get("cleanup_work", True))
        props_input = cfg["module_prop"]

        job.update(4, "Preparing KernelSU / Magisk template...", step=1, force=True)
        module_files = prepare_module_files(job, donor_path, props_input, media_dir, include_dark)

        job.update(10, f"Planning {len(clips)} clip(s) at {width}x{height} @ {fps} FPS...", step=2, force=True)
        cpu_count = os.cpu_count() or 2
        workers = min(len(clips), max(1, cpu_count // 2)) if len(clips) > 1 else 1
        threads_per_proc = max(1, cpu_count // workers)
        job.log(
            f"Rendering {len(clips)} clip(s) with {workers} parallel worker(s) "
            f"({threads_per_proc} thread(s)/worker, .{image_format})."
        )

        job.update(14, f"Rendering .{image_format} frames...", step=3, force=True)
        progress_lock = threading.Lock()
        part_progress: dict[str, tuple[int, int]] = {
            c["part_name"]: (0, max(1, int(round(c["duration"] * fps)))) for c in clips
        }

        def on_frame_progress(part_name: str, done_f: int, exp_f: int) -> None:
            with progress_lock:
                part_progress[part_name] = (done_f, max(1, exp_f))
                total_done = sum(v[0] for v in part_progress.values())
                total_exp = max(1, sum(v[1] for v in part_progress.values()))
            ratio = min(1.0, total_done / float(total_exp))
            pct = 14.0 + ratio * 64.0
            job.update(pct, f"Rendering .{image_format} frames ({total_done}/{total_exp}f)")

        part_counts: dict[str, int] = {}
        with ThreadPoolExecutor(max_workers=workers) as pool:
            futures = {
                pool.submit(
                    render_single_clip_ffmpeg,
                    job,
                    clip,
                    job_work / clip["part_name"],
                    width,
                    height,
                    fps,
                    image_format,
                    png_level,
                    jpg_quality,
                    threads_per_proc,
                    on_frame_progress,
                ): clip
                for clip in clips
            }
            try:
                for fut in as_completed(futures):
                    clip = futures[fut]
                    part_name, count = fut.result()
                    part_counts[part_name] = count
                    job.log(f"Rendered {part_name} ({clip['role']}): {count} frames from '{clip['name']}'", "success")
            except Exception:
                job.cancel_event.set()
                job.terminate_procs()
                raise

        if job.cancel_event.is_set():
            raise InterruptedError("Build cancelled by user.")

        parts_spec = list(clips)
        if len(clips) == 1 and clips[0]["role"] == "loop" and split_intro_sec > 0:
            p0_dir = job_work / "part0"
            p1_dir = job_work / "part1"
            all_frames = sorted(p0_dir.glob(f"*.{image_format}"))
            intro_frames = split_intro_sec * fps
            if 0 < intro_frames < len(all_frames):
                p1_dir.mkdir(parents=True, exist_ok=True)
                loop_slice = all_frames[intro_frames:]
                for idx, src in enumerate(loop_slice):
                    shutil.move(str(src), str(p1_dir / f"{idx:05d}.{image_format}"))
                part_counts = {"part0": intro_frames, "part1": len(loop_slice)}
                parts_spec = [
                    {**clips[0], "role": "intro", "part_name": "part0", "play_count": 1},
                    {**clips[0], "role": "loop", "part_name": "part1", "play_count": 0, "part_type": "p"},
                ]
                job.log(f"Split single video: part0={intro_frames}f (intro), part1={len(loop_slice)}f (loop).")
            else:
                job.log(
                    f"Skipped intro split: rendered {len(all_frames)}f <= intro threshold ({intro_frames}f).",
                    "warn",
                )

        job.update(80, "Packing bootanimation.zip (ZIP_STORED)...", step=4, force=True)
        desc_text = generate_multi_desc_text(width, height, fps, parts_spec, desc_template)
        light_zip = job_work / "bootanimation.zip"

        with zipfile.ZipFile(light_zip, "w", compression=zipfile.ZIP_STORED) as archive:
            write_zip_bytes(archive, "desc.txt", desc_text.encode("ascii"))
            for spec in parts_spec:
                pname = spec["part_name"]
                pdir = job_work / pname
                for frame in sorted(pdir.glob(f"*.{image_format}")):
                    if job.cancel_event.is_set():
                        raise InterruptedError("Build cancelled by user.")
                    write_zip_file_stream(archive, frame, f"{pname}/{frame.name}")

        if job.cancel_event.is_set():
            raise InterruptedError("Build cancelled by user.")

        job.update(89, f"Packaging {media_dir}/bootanimation.zip...", step=5, force=True)
        package_ksu_module(tmp_output, module_files, light_zip, media_dir, include_dark)

        job.update(95, "Verifying ZIP_STORED & module integrity...", step=6, force=True)
        verify_module_zip(
            tmp_output,
            media_dir=media_dir,
            include_dark=include_dark,
            expected_desc=desc_text,
            expected_part_counts=part_counts,
            image_format=image_format,
        )

        digest = sha256_file(tmp_output)
        safe_replace(tmp_output, output_path)
        size_mb = round(output_path.stat().st_size / (1024 * 1024), 2)
        total_frames = sum(part_counts.values())

        parts_out = [
            {
                "part": s["part_name"],
                "role": s["role"],
                "frames": part_counts.get(s["part_name"], 0),
                "source": s["name"],
            }
            for s in parts_spec
        ]

        job.status = "done"
        job.result = {
            "mode": "video",
            "filename": output_path.name,
            "path": str(output_path.resolve()),
            "size_mb": size_mb,
            "frames": total_frames,
            "parts": parts_out,
            "actual_seconds": round(total_frames / max(1, fps), 2),
            "fps": fps,
            "width": width,
            "height": height,
            "format": image_format,
            "media_dir": media_dir,
            "include_dark": include_dark,
            "sha256": digest,
            "desc_txt": desc_text.strip(),
            "download_url": f"/api/download/{job.job_id}",
        }
        job.update(100, "Module built & verified!", step=6, force=True)
        job.log(f"Module ready: {output_path.name} ({size_mb:.2f} MB, {total_frames} frames)", "success")
        job.emit("complete", job.result)

    except InterruptedError:
        job.status = "cancelled"
        tmp_output.unlink(missing_ok=True)
        job.log("Build cancelled and temporary files cleaned.", "warn")
        job.emit("cancelled", {"message": "Build cancelled."})
    except Exception as exc:
        job.status = "error"
        job.error = str(exc)
        tmp_output.unlink(missing_ok=True)
        job.log(f"Error: {exc}", "error")
        job.emit("error_event", {"message": str(exc)})
    finally:
        if cleanup_work or job.status != "done":
            safe_rmtree(job_work)
        BUILD_LOCK.release()


# ─────────────────────────────────────────────────────────────────────────────
# Frontend Asset Routes (Decoupled Material 3 Expressive UI in ./ui/)
# ─────────────────────────────────────────────────────────────────────────────

MISSING_UI_FALLBACK = f"""<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>{APP_NAME} — Backend Ready</title></head>
<body style="font-family:system-ui,sans-serif;background:#141218;color:#E6E0E9;display:grid;place-items:center;min-height:100vh;margin:0;">
  <div style="max-width:480px;padding:28px;border-radius:24px;background:#211F26;border:1px solid #49454F;">
    <h2 style="margin:0 0 8px;color:#D0BCFF;">{APP_NAME} Backend Ready</h2>
    <p style="margin:0 0 12px;line-height:1.5;color:#CAC4D0;">
      Place the Material 3 Expressive frontend files (<code>index.html</code>, <code>style.css</code>, <code>app.js</code>)
      inside the <code>ui/</code> folder next to <code>bootframe.py</code> and refresh.
    </p>
    <p style="margin:0;font-size:13px;color:#938F99;">API health check: <a href="/api/status" style="color:#D0BCFF;">/api/status</a></p>
  </div>
</body>
</html>
"""


@app.route("/")
def index():
    index_file = UI_DIR / "index.html"
    if index_file.is_file():
        resp = send_file(index_file, mimetype="text/html; charset=utf-8", max_age=0)
        resp.headers["Cache-Control"] = "no-cache"
        return resp
    return Response(MISSING_UI_FALLBACK, mimetype="text/html; charset=utf-8")


@app.route("/style.css")
def serve_css():
    css_file = UI_DIR / "style.css"
    if not css_file.is_file():
        abort(404)
    resp = send_file(css_file, mimetype="text/css; charset=utf-8", max_age=0)
    resp.headers["Cache-Control"] = "no-cache"
    return resp


@app.route("/app.js")
def serve_js():
    js_file = UI_DIR / "app.js"
    if not js_file.is_file():
        abort(404)
    resp = send_file(js_file, mimetype="application/javascript; charset=utf-8", max_age=0)
    resp.headers["Cache-Control"] = "no-cache"
    return resp


@app.route("/LICENSE")
def serve_license():
    lic_file = BASE_DIR / "LICENSE"
    if lic_file.is_file():
        return send_file(lic_file, mimetype="text/plain; charset=utf-8", max_age=3600)
    return Response(
        "GNU General Public License v3.0 (GPL-3.0)\nhttps://www.gnu.org/licenses/gpl-3.0.en.html\n",
        mimetype="text/plain; charset=utf-8",
    )


@app.route("/api/developer-avatar")
def api_developer_avatar():
    """Serve local avatar.{png,jpg,jpeg,webp} if present, else a crisp SVG portrait."""
    for folder in (UI_DIR, BASE_DIR):
        for ext in (".png", ".jpg", ".jpeg", ".webp"):
            cand = folder / f"avatar{ext}"
            if is_regular_file(cand):
                mime, _ = mimetypes.guess_type(str(cand))
                return send_file(cand, mimetype=mime or "image/png", max_age=3600)
    return Response(
        FALLBACK_AVATAR_SVG,
        mimetype="image/svg+xml; charset=utf-8",
        headers={"Cache-Control": "public, max-age=3600"},
    )


# ─────────────────────────────────────────────────────────────────────────────
# REST & SSE API Endpoints
# ─────────────────────────────────────────────────────────────────────────────

@app.route("/api/status")
def api_status():
    return jsonify(
        {
            "app_name": APP_NAME,
            "version": APP_VERSION,
            "deps": check_dependencies(),
            "cwd": str(Path.cwd().resolve()),
            "output_dir": str(DEFAULT_OUTPUT_DIR),
            "quick_dirs": get_quick_directories(),
            "cpu_count": os.cpu_count() or 2,
            "platform": platform.system(),
            "device_presets": DEVICE_PRESETS,
            "desc_templates": DESC_TEMPLATES,
            "limits": {
                "max_clips": MAX_CLIPS,
                "max_duration": 30,
                "min_fps": 15,
                "max_fps": 60,
            },
        }
    )


@app.route("/api/about")
def api_about():
    return jsonify(DEVELOPER_INFO)


@app.route("/api/scan")
def api_scan():
    raw_dir = request.args.get("dir", "").strip()
    if os.name == "nt" and re.fullmatch(r"[A-Za-z]:", raw_dir):
        raw_dir += "\\"
    target = Path(raw_dir).expanduser() if raw_dir else Path.cwd()
    try:
        if not target.is_dir():
            return jsonify({"error": f"Folder not found: {target}"}), 400
        resolved = target.resolve()
        subdirs, videos, bootanims, donors = scan_folder(resolved)
        parent = str(resolved.parent) if resolved.parent != resolved else ""
        return jsonify(
            {
                "dir": str(resolved),
                "parent": parent,
                "subdirs": subdirs,
                "videos": videos,
                "bootanims": bootanims,
                "donors": donors,
            }
        )
    except (RuntimeError, OSError) as exc:
        return jsonify({"error": str(exc)}), 400


@app.route("/api/probe", methods=["POST"])
def api_probe():
    data = request.get_json(silent=True) or {}
    try:
        path = validate_file_path(str(data.get("path", "")).strip(), VIDEO_EXTS)
        return jsonify(probe_video(path))
    except FileNotFoundError:
        return jsonify({"error": "Video file not found."}), 404
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400


@app.route("/api/inspect-bootanim", methods=["POST"])
def api_inspect_bootanim():
    data = request.get_json(silent=True) or {}
    try:
        path = validate_file_path(str(data.get("path", "")).strip(), ZIP_EXTS)
        return jsonify(inspect_premade_bootanim(path))
    except FileNotFoundError:
        return jsonify({"error": "bootanimation.zip not found."}), 404
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400


@app.route("/api/bootanim-frame")
def api_bootanim_frame():
    """Serve a single cached-index frame from a premade bootanimation.zip for Live Preview."""
    raw_path = request.args.get("path", "").strip()
    part = request.args.get("part", "part0").strip().replace("\\", "/").strip("/")
    try:
        idx = max(0, int(request.args.get("index", "0")))
        path = validate_file_path(raw_path, ZIP_EXTS)
    except Exception:
        abort(400)

    if not is_safe_zip_member(part):
        abort(400)

    try:
        st = path.stat()
        cache_key = (str(path), st.st_mtime_ns, st.st_size, part)
        frames = FRAME_LIST_CACHE.get(cache_key)

        with zipfile.ZipFile(path, "r") as zf:
            if frames is None:
                prefix = f"{part}/"
                frames = sorted(
                    n for n in zf.namelist()
                    if n.replace("\\", "/").startswith(prefix)
                    and "/" not in n.replace("\\", "/")[len(prefix):]
                    and Path(n).suffix.lower() in IMAGE_EXTS
                )
                FRAME_LIST_CACHE.set(cache_key, frames)
            if not frames:
                abort(404)
            target = frames[idx % len(frames)]
            data = zf.read(target)
            mime, _ = mimetypes.guess_type(target)
            return Response(
                data,
                mimetype=mime or "image/png",
                headers={"Cache-Control": "private, max-age=120"},
            )
    except Exception:
        abort(404)


@app.route("/api/donor-info", methods=["POST"])
def api_donor_info():
    data = request.get_json(silent=True) or {}
    try:
        path = validate_file_path(str(data.get("path", "")).strip(), ZIP_EXTS)
        return jsonify({"props": read_donor_props(path)})
    except FileNotFoundError:
        return jsonify({"error": "Donor ZIP not found."}), 404
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400


@app.route("/api/upload", methods=["POST"])
def api_upload():
    kind = request.form.get("kind", "video").strip().lower()
    uploaded = request.files.get("file")
    if not uploaded or not uploaded.filename:
        return jsonify({"error": "No file uploaded."}), 400

    orig = Path(uploaded.filename)
    ext = orig.suffix.lower()
    stem = secure_filename(orig.stem) or "upload"

    if kind == "video" and ext not in VIDEO_EXTS:
        return jsonify({"error": f"Unsupported video format: {ext or 'unknown'}"}), 400
    if kind in {"donor", "bootanim"} and ext not in ZIP_EXTS:
        return jsonify({"error": "File must be a .zip archive."}), 400
    if kind not in {"video", "donor", "bootanim"}:
        return jsonify({"error": "Invalid upload kind."}), 400

    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    dest = UPLOADS_DIR / f"{uuid.uuid4().hex[:6]}_{stem}{ext}"
    uploaded.save(str(dest))

    try:
        if kind == "video":
            return jsonify({"kind": "video", "info": probe_video(dest)})
        if kind == "bootanim":
            return jsonify({"kind": "bootanim", "info": inspect_premade_bootanim(dest)})
        props = read_donor_props(dest)
        return jsonify(
            {
                "kind": "donor",
                "name": dest.name,
                "path": str(dest.resolve()),
                "size_mb": round(dest.stat().st_size / (1024 * 1024), 2),
                "props": props,
            }
        )
    except Exception as exc:
        dest.unlink(missing_ok=True)
        return jsonify({"error": str(exc)}), 400


@app.route("/api/cleanup-uploads", methods=["POST"])
def api_cleanup_uploads():
    data = request.get_json(silent=True) or {}
    keep_raw = data.get("keep") or []
    keep_set: set[str] = set()
    for p in keep_raw:
        try:
            rp = str(Path(str(p)).resolve())
            keep_set.add(rp.lower() if os.name == "nt" else rp)
        except OSError:
            continue

    removed = 0
    kept = 0
    if UPLOADS_DIR.is_dir():
        for item in UPLOADS_DIR.iterdir():
            try:
                if not item.is_file():
                    continue
                key = str(item.resolve())
                if os.name == "nt":
                    key = key.lower()
                if key in keep_set:
                    kept += 1
                    continue
                item.unlink()
                removed += 1
            except OSError:
                continue

    msg = f"Cleared {removed} cached upload(s)."
    if kept:
        msg += f" Kept {kept} active file(s)."
    return jsonify({"removed": removed, "kept": kept, "message": msg})


@app.route("/api/video-preview")
def api_video_preview():
    raw_path = request.args.get("path", "").strip()
    try:
        path = validate_file_path(raw_path, VIDEO_EXTS)
    except Exception:
        abort(404)
    mime, _ = mimetypes.guess_type(str(path))
    return send_file(path, mimetype=mime or "video/mp4", conditional=True)


@app.route("/api/video-thumb")
def api_video_thumb():
    raw_path = request.args.get("path", "").strip()
    try:
        path = validate_file_path(raw_path, VIDEO_EXTS)
        t = max(0.0, float(request.args.get("t", "0") or 0))
    except Exception:
        abort(400)
    try:
        img = extract_thumbnail_bytes(path, t)
        return Response(img, mimetype="image/jpeg", headers={"Cache-Control": "private, max-age=30"})
    except Exception:
        abort(500)


@app.route("/api/preview-desc", methods=["POST"])
def api_preview_desc():
    """Return exact desc.txt preview matching backend generation rules."""
    data = request.get_json(silent=True) or {}
    try:
        width = max(240, min(2160, int(data.get("width", 720))))
        height = max(240, min(3840, int(data.get("height", 1600))))
        width -= width % 2
        height -= height % 2
        fps = max(15, min(60, int(data.get("fps", 30))))
        template = str(data.get("desc_template", "standard"))
        if template not in VALID_DESC_TEMPLATES:
            template = "standard"

        raw_clips = data.get("clips") or []
        parts = []
        for idx, c in enumerate(raw_clips[:MAX_CLIPS]):
            role = str(c.get("role", "loop")).lower()
            if role not in VALID_ROLES:
                role = "loop"
            parts.append(
                {
                    "orig_index": idx,
                    "role": role,
                    "part_type": "p" if role == "loop" else str(c.get("part_type", "p")),
                    "play_count": 0 if role == "loop" else int(c.get("play_count", 1) or 1),
                    "pause": int(c.get("pause", 0) or 0),
                }
            )
        if not parts:
            return jsonify({"desc_txt": f"{width} {height} {fps}\np 0 0 part0"})

        parts.sort(key=lambda c: (ROLE_ORDER[c["role"]], c["orig_index"]))
        for idx, p in enumerate(parts):
            p["part_name"] = f"part{idx}"

        split_sec = int(data.get("single_split_intro_sec", 0) or 0)
        if len(parts) == 1 and parts[0]["role"] == "loop" and split_sec > 0:
            parts = [
                {**parts[0], "role": "intro", "part_name": "part0", "play_count": 1},
                {**parts[0], "role": "loop", "part_name": "part1", "play_count": 0, "part_type": "p"},
            ]

        return jsonify({"desc_txt": generate_multi_desc_text(width, height, fps, parts, template).strip()})
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400


@app.route("/api/open-folder", methods=["POST"])
def api_open_folder():
    if is_termux():
        return jsonify({"error": "Desktop file manager is not available in Termux."}), 400
    data = request.get_json(silent=True) or {}
    raw_path = str(data.get("path", "")).strip()
    if os.name == "nt" and re.fullmatch(r"[A-Za-z]:", raw_path):
        raw_path += "\\"
    target = Path(raw_path).expanduser() if raw_path else DEFAULT_OUTPUT_DIR
    if not target.exists():
        return jsonify({"error": "Path does not exist."}), 404

    try:
        sys_name = platform.system()
        resolved = target.resolve()
        if sys_name == "Windows":
            norm_path = os.path.normpath(str(resolved))
            if resolved.is_file():
                subprocess.Popen(["explorer", "/select,", norm_path])
            else:
                os.startfile(norm_path)  # type: ignore[attr-defined]
        elif sys_name == "Darwin":
            cmd = ["open", "-R", str(resolved)] if resolved.is_file() else ["open", str(resolved)]
            subprocess.Popen(cmd)
        else:
            folder = resolved.parent if resolved.is_file() else resolved
            subprocess.Popen(
                ["xdg-open", str(folder)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        return jsonify({"ok": True})
    except Exception as exc:
        return jsonify({"error": f"Could not open folder: {exc}"}), 500


@app.route("/api/build", methods=["POST"])
def api_build():
    data = request.get_json(silent=True) or {}

    premade_raw = str(data.get("premade_zip_path", "") or "").strip()
    raw_clips = data.get("clips") or []
    mode = str(data.get("mode", "premade" if premade_raw else "video")).strip().lower()

    if premade_raw and raw_clips:
        return jsonify(
            {"error": "Cannot add video clips while a premade bootanimation.zip is loaded. Clear it first."}
        ), 400
    if mode not in {"premade", "video"}:
        return jsonify({"error": "Invalid build mode."}), 400

    donor_raw = str(data.get("donor_path", "") or "").strip()
    donor_path = None
    if donor_raw:
        try:
            donor_path = validate_file_path(donor_raw, ZIP_EXTS)
        except Exception as exc:
            return jsonify({"error": f"Invalid donor ZIP: {exc}"}), 400

    out_dir_raw = str(data.get("output_dir", "") or "").strip()
    if os.name == "nt" and re.fullmatch(r"[A-Za-z]:", out_dir_raw):
        out_dir_raw += "\\"
    out_dir = Path(out_dir_raw).expanduser() if out_dir_raw else DEFAULT_OUTPUT_DIR
    try:
        out_dir.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        return jsonify({"error": f"Invalid output directory: {exc}"}), 400

    media_dir = str(data.get("media_dir", "system/product/media")).strip()
    if media_dir not in VALID_MEDIA_DIRS:
        media_dir = "system/product/media"

    mp = data.get("module_prop") or {}
    mod_id = clean_prop_value(mp.get("id"), "custom_bootanim")
    mod_name = clean_prop_value(mp.get("name"), "Custom Boot Animation")
    mod_ver = clean_prop_value(mp.get("version"), "v1.0")
    mod_code = clean_prop_value(mp.get("versionCode"), "1")
    mod_author = clean_prop_value(mp.get("author"), "Custom")
    mod_desc = clean_prop_value(mp.get("description"), "Custom KernelSU / Magisk boot animation module")

    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,63}", mod_id) or ".." in mod_id:
        return jsonify(
            {"error": "Module ID must start with a letter/number and only contain letters, numbers, '.', '_', '-' (no '..')."}
        ), 400
    if not mod_code.isdigit() or not (1 <= int(mod_code) <= 2147483647):
        return jsonify({"error": "Version code must be a valid positive integer."}), 400

    out_name = sanitize_zip_filename(str(data.get("output_name", "")))
    output_path = (out_dir.resolve() / out_name).resolve()

    if donor_path and paths_equal(output_path, donor_path):
        return jsonify({"error": "Output filename matches the donor ZIP. Choose a different output filename."}), 400

    common_cfg = {
        "donor_path": str(donor_path) if donor_path else None,
        "output_path": str(output_path),
        "media_dir": media_dir,
        "include_dark": bool(data.get("include_dark", True)),
        "cleanup_work": bool(data.get("cleanup_work", True)),
        "module_prop": {
            "id": mod_id,
            "name": mod_name,
            "version": mod_ver,
            "versionCode": mod_code,
            "author": mod_author,
            "description": mod_desc,
        },
    }

    if mode == "premade":
        if not premade_raw:
            return jsonify({"error": "Please select or drop a premade bootanimation.zip."}), 400
        try:
            premade_path = validate_file_path(premade_raw, ZIP_EXTS)
            if paths_equal(output_path, premade_path):
                return jsonify(
                    {"error": "Output filename matches the input premade ZIP. Choose a different filename."}
                ), 400
            inspect_premade_bootanim(premade_path)
        except Exception as exc:
            return jsonify({"error": str(exc)}), 400
        cfg = {**common_cfg, "premade_zip_path": str(premade_path)}
        worker_fn = execute_premade_build
    else:
        deps = check_dependencies()
        if not deps["ffmpeg"] or not deps["ffprobe"]:
            return jsonify({"error": "FFmpeg / FFprobe missing. Install FFmpeg first."}), 400

        try:
            width = max(240, min(2160, int(data.get("width", 720))))
            height = max(240, min(3840, int(data.get("height", 1600))))
            width -= width % 2
            height -= height % 2
            fps = max(15, min(60, int(data.get("fps", 30))))
            jpg_quality = max(2, min(8, int(data.get("jpg_quality", 3))))
            single_split = max(0, min(29, int(data.get("single_split_intro_sec", 0) or 0)))
        except (TypeError, ValueError):
            return jsonify({"error": "Invalid numeric parameter."}), 400

        default_scale = str(data.get("scale_mode", "crop")).strip().lower()
        if default_scale not in {"crop", "fit", "stretch"}:
            default_scale = "crop"

        image_format = str(data.get("image_format", "png")).strip().lower()
        if image_format not in {"png", "jpg"}:
            image_format = "png"

        png_level = PNG_LEVEL_MAP.get(str(data.get("png_level", "balanced")).lower(), 4)
        desc_template = str(data.get("desc_template", "standard")).strip().lower()
        if desc_template not in VALID_DESC_TEMPLATES:
            desc_template = "standard"

        try:
            clips = normalize_clips(raw_clips, default_scale)
        except Exception as exc:
            return jsonify({"error": str(exc)}), 400

        cfg = {
            **common_cfg,
            "clips": clips,
            "width": width,
            "height": height,
            "fps": fps,
            "image_format": image_format,
            "png_level": png_level,
            "jpg_quality": jpg_quality,
            "desc_template": desc_template,
            "single_split_intro_sec": single_split,
        }
        worker_fn = execute_video_build

    if not BUILD_LOCK.acquire(blocking=False):
        return jsonify({"error": "A build is already running. Cancel it or wait for completion."}), 409

    job_id = uuid.uuid4().hex[:10]
    job = BuildJob(job_id=job_id, mode=mode)
    with JOBS_LOCK:
        JOBS[job_id] = job
        prune_old_jobs_locked()

    threading.Thread(target=worker_fn, args=(job, cfg), daemon=True).start()
    return jsonify({"job_id": job_id, "mode": mode})


@app.route("/api/build/status/<job_id>")
def api_build_status(job_id: str):
    job = get_job_safe(job_id)
    if not job:
        return jsonify({"error": "Job not found."}), 404
    return jsonify(job.snapshot())


@app.route("/api/build/stream/<job_id>")
def api_build_stream(job_id: str):
    job = get_job_safe(job_id)
    if not job:
        abort(404)

    raw_last = (request.headers.get("Last-Event-ID") or "").strip()
    start_idx = int(raw_last) if raw_last.isdigit() else 0

    @stream_with_context
    def event_generator():
        idx = start_idx
        while True:
            with job.cond:
                if idx >= len(job.history):
                    if job.status in {"done", "error", "cancelled"}:
                        break
                    job.cond.wait(timeout=15.0)
                    if idx >= len(job.history):
                        yield ": keepalive\n\n"
                        continue
                batch = list(enumerate(job.history[idx:], start=idx + 1))
                idx = len(job.history)

            done_stream = False
            for event_id, (event_type, payload) in batch:
                yield f"id: {event_id}\nevent: {event_type}\ndata: {json.dumps(payload)}\n\n"
                if event_type in {"complete", "error_event", "cancelled"}:
                    done_stream = True
            if done_stream:
                break

    return Response(
        event_generator(),
        mimetype="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.route("/api/build/cancel/<job_id>", methods=["POST"])
def api_build_cancel(job_id: str):
    job = get_job_safe(job_id)
    if not job:
        return jsonify({"error": "Job not found."}), 404
    job.cancel_event.set()
    job.terminate_procs()
    return jsonify({"ok": True})


@app.route("/api/download/<job_id>")
def api_download(job_id: str):
    job = get_job_safe(job_id)
    if not job or not job.result:
        abort(404)
    path = Path(job.result["path"])
    if not is_regular_file(path):
        abort(404)
    return send_file(path, as_attachment=True, download_name=path.name)


# ─────────────────────────────────────────────────────────────────────────────
# Port Binding & Desktop App Browser Launcher (Windows & Linux)
# ─────────────────────────────────────────────────────────────────────────────

def find_free_port(host: str = "127.0.0.1", preferred: int = 5050) -> int:
    for port in range(preferred, preferred + 30):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if os.name == "nt":
                excl = getattr(socket, "SO_EXCLUSIVEADDRUSE", None)
                if excl is not None:
                    try:
                        s.setsockopt(socket.SOL_SOCKET, excl, 1)
                    except OSError:
                        pass
            else:
                s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                s.bind((host, port))
                return port
            except OSError:
                continue
    return preferred


def find_chromium_app_browser() -> str | None:
    candidates = [
        "google-chrome", "google-chrome-stable", "chromium", "chromium-browser",
        "brave-browser", "microsoft-edge", "microsoft-edge-stable", "chrome", "msedge", "brave",
    ]
    for name in candidates:
        found = shutil.which(name)
        if found:
            return found

    if os.name == "nt":
        win_roots = [
            (os.environ.get("PROGRAMFILES"), "BraveSoftware/Brave-Browser/Application/brave.exe"),
            (os.environ.get("LOCALAPPDATA"), "BraveSoftware/Brave-Browser/Application/brave.exe"),
            (os.environ.get("PROGRAMFILES"), "Google/Chrome/Application/chrome.exe"),
            (os.environ.get("PROGRAMFILES(X86)"), "Google/Chrome/Application/chrome.exe"),
            (os.environ.get("LOCALAPPDATA"), "Google/Chrome/Application/chrome.exe"),
            (os.environ.get("PROGRAMFILES(X86)"), "Microsoft/Edge/Application/msedge.exe"),
            (os.environ.get("PROGRAMFILES"), "Microsoft/Edge/Application/msedge.exe"),
            (os.environ.get("LOCALAPPDATA"), "Vivaldi/Application/vivaldi.exe"),
        ]
        for base_env, rel in win_roots:
            if not base_env:
                continue
            p = Path(base_env) / rel
            if p.is_file():
                return str(p)
    return None


def launch_ui_when_ready(port: int, app_mode: bool = False) -> None:
    url = f"http://127.0.0.1:{port}"
    deadline = time.monotonic() + 8.0
    while time.monotonic() < deadline:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", port)) == 0:
                break
        time.sleep(0.12)

    if app_mode:
        browser_bin = find_chromium_app_browser()
        if browser_bin:
            try:
                subprocess.Popen(
                    [browser_bin, f"--app={url}", "--window-size=1360,860"],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    creationflags=DETACHED_FLAGS,
                )
                return
            except OSError:
                pass

    try:
        webbrowser.open_new_tab(url)
    except Exception:
        pass


def print_startup_banner(url: str, host: str, migration_info: dict) -> None:
    utf8_ok = (getattr(sys.stdout, "encoding", "") or "").lower().replace("-", "") == "utf8"
    if utf8_ok:
        print("\n╭──────────────────────────────────────────────────────╮")
        print(f"│            {APP_NAME.upper()} v{APP_VERSION} (GPL-3.0)          │")
        print("╰──────────────────────────────────────────────────────╯")
    else:
        print("\n+------------------------------------------------------+")
        print(f"|            {APP_NAME.upper()} v{APP_VERSION} (GPL-3.0)          |")
        print("+------------------------------------------------------+")
    print(f"  Platform   : {platform.system()} ({platform.machine()})")
    print(f"  Studio URL : {url}")
    print(f"  Output Dir : {DEFAULT_OUTPUT_DIR}")
    print(f"  UI Folder  : {UI_DIR}")
    if migration_info.get("migrated"):
        print(
            f"  Upgraded   : Migrated legacy cache ({migration_info.get('copied_uploads', 0)} file(s))"
        )
    if host == "0.0.0.0":
        print("  Warning    : Bound to 0.0.0.0 (LAN access enabled)")
    print("  Press Ctrl+C to stop.\n")


def main() -> None:
    parser = argparse.ArgumentParser(description=f"{APP_NAME} — Cross-Platform Desktop Edition")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (use 0.0.0.0 for LAN)")
    parser.add_argument("--port", type=int, default=5050, help="Preferred port")
    parser.add_argument("--app", action="store_true", help="Launch in standalone Chromium/Brave/Edge window")
    parser.add_argument("--no-browser", action="store_true", help="Do not auto-open browser")
    args = parser.parse_args()

    if is_termux():
        print(f"\n[!] Termux is not supported — {APP_NAME} requires a desktop OS.")
        print("    Please run on Windows 10/11 or a desktop Linux distribution.\n")
        raise SystemExit(1)

    install_signal_handlers()
    migration_info = migrate_legacy_work_dir()
    sweep_orphaned_workdirs()
    port = find_free_port(args.host, args.port)
    url = f"http://127.0.0.1:{port}"
    print_startup_banner(url, args.host, migration_info)

    if not args.no_browser:
        threading.Thread(target=launch_ui_when_ready, args=(port, args.app), daemon=True).start()

    app.run(host=args.host, port=port, debug=False, threaded=True, use_reloader=False)


if __name__ == "__main__":
    main()
