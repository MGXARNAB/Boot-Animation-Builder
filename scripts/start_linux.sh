#!/usr/bin/env bash
# BootFrame Studio — Linux Launcher
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"
exec python3 "${REPO_ROOT}/bootframe.py" --app "$@"
