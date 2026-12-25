#!/usr/bin/env python3
"""
Backward-compatibility redirect for legacy `installer.py` links & commands.
Works both locally (`python3 installer.py`) and piped (`curl -fsSL .../installer.py | python3`).
"""

from __future__ import annotations

from pathlib import Path
import runpy
import sys
import tempfile
import urllib.request

TARGET_URL = "https://raw.githubusercontent.com/MGXARNAB/Boot-Animation-Builder/main/scripts/install.py"


def main() -> None:
    try:
        local_target = Path(__file__).resolve().parent / "scripts" / "install.py"
    except NameError:
        local_target = Path.cwd() / "scripts" / "install.py"

    if local_target.is_file():
        runpy.run_path(str(local_target), run_name="__main__")
        return

    with tempfile.TemporaryDirectory(prefix="bootframe_redirect_") as td:
        tmp_script = Path(td) / "install.py"
        req = urllib.request.Request(TARGET_URL, headers={"User-Agent": "BootFrameStudio-Redirect/3.0"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            tmp_script.write_bytes(resp.read())
        runpy.run_path(str(tmp_script), run_name="__main__")


if __name__ == "__main__":
    main()
