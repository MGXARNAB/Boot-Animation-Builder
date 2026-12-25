#!/usr/bin/env python3
"""
Backward-compatibility entrypoint for legacy `python3 app.py --app` commands.
Delegates directly to `bootframe.py`.
"""

from bootframe import app, main  # noqa: F401

if __name__ == "__main__":
    main()
