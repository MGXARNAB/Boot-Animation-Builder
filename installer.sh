#!/usr/bin/env bash
# Backward-compatibility redirect for legacy `installer.sh` links & commands.
# Works both locally (`./installer.sh`) and piped (`curl -fsSL .../installer.sh | bash`).
set -euo pipefail

REPO_OWNER="MGXARNAB"
REPO_NAME="Boot-Animation-Builder"
BRANCH="main"
TARGET_URL="https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${BRANCH}/scripts/install_linux.sh"

SCRIPT_PATH="${BASH_SOURCE[0]:-}"
if [ -n "$SCRIPT_PATH" ] && [ -f "$SCRIPT_PATH" ]; then
    SCRIPT_DIR="$(cd "$(dirname "$SCRIPT_PATH")" && pwd)"
    if [ -f "${SCRIPT_DIR}/scripts/install_linux.sh" ]; then
        exec bash "${SCRIPT_DIR}/scripts/install_linux.sh" "$@"
    fi
fi

TMP_SCRIPT="$(mktemp /tmp/bootframe-install-linux.XXXXXX.sh)"
trap 'rm -f "$TMP_SCRIPT"' EXIT
curl -fsSL "$TARGET_URL" -o "$TMP_SCRIPT"
bash "$TMP_SCRIPT" "$@"
