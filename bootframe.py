#!/usr/bin/env python3
"""
BootFrame Studio — Main Entrypoint
==================================
Usage:
  python bootframe.py --app
  python bootframe.py --port 5050
"""

from pathlib import Path
import sys

SRC_DIR = Path(__file__).resolve().parent / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from bootframe.server import app, main  # noqa: E402, F401

if __name__ == "__main__":
    main()
