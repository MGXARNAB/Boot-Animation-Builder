#!/usr/bin/env bash
# ==============================================================================
# BootFrame Studio — Linux Setup Script (scripts/install_linux.sh)
# ==============================================================================
# Works across major Linux distributions (apt, dnf, pacman, zypper).
# Safe to run locally (`bash scripts/install_linux.sh`) OR piped via `curl | bash`.
# ==============================================================================

set -euo pipefail

SCRIPT_PATH="${BASH_SOURCE[0]:-}"
if [ -n "$SCRIPT_PATH" ] && [ -f "$SCRIPT_PATH" ]; then
    SCRIPT_DIR="$(cd "$(dirname "$SCRIPT_PATH")" && pwd)"
else
    SCRIPT_DIR=""
fi

REPO_OWNER="MGXARNAB"
REPO_NAME="Boot-Animation-Builder"
BRANCH="main"
INSTALLER_URL="https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${BRANCH}/scripts/install.py"

if [ -t 1 ]; then
    BOLD="\033[1m" DIM="\033[2m" CYAN="\033[96m" GREEN="\033[92m" YELLOW="\033[93m" RED="\033[91m" RESET="\033[0m"
else
    BOLD="" DIM="" CYAN="" GREEN="" YELLOW="" RED="" RESET=""
fi

printf "\n${CYAN}${BOLD}  BootFrame Studio — Linux Setup${RESET}\n"
printf "${DIM}  ----------------------------------------------------------${RESET}\n"

if [[ "${PREFIX:-}" == *"com.termux"* ]] || command -v termux-info >/dev/null 2>&1; then
    printf "\n  ${RED}[!] Termux is not supported — BootFrame Studio requires a desktop OS.${RESET}\n\n"
    exit 1
fi

if [[ "$(uname -s)" != "Linux" ]]; then
    printf "\n  ${RED}[!] install_linux.sh is for Linux systems. On Windows, run scripts/install_windows.ps1.${RESET}\n\n"
    exit 1
fi

SUDO=()
if [ "$(id -u)" -ne 0 ] && command -v sudo >/dev/null 2>&1; then
    SUDO=(sudo)
fi

if ! command -v python3 >/dev/null 2>&1 || ! command -v curl >/dev/null 2>&1; then
    printf "  ${YELLOW}[MISS]${RESET} Installing Python 3 / curl bootstrap prerequisites...\n"
    if [ "${#SUDO[@]}" -gt 0 ]; then
        if [ ! -t 0 ] && [ -e /dev/tty ]; then
            sudo -v </dev/tty
        else
            sudo -v
        fi
    fi
    if command -v apt-get >/dev/null 2>&1; then
        DEBIAN_FRONTEND=noninteractive "${SUDO[@]}" apt-get update -qq
        DEBIAN_FRONTEND=noninteractive "${SUDO[@]}" apt-get install -y --no-install-recommends python3 python3-pip curl ca-certificates
    elif command -v dnf >/dev/null 2>&1; then
        "${SUDO[@]}" dnf install -y python3 python3-pip curl ca-certificates
    elif command -v pacman >/dev/null 2>&1; then
        "${SUDO[@]}" pacman -Sy --needed --noconfirm python python-pip curl ca-certificates
    elif command -v zypper >/dev/null 2>&1; then
        "${SUDO[@]}" zypper --non-interactive install python3 python3-pip curl ca-certificates
    else
        printf "  ${RED}[!] Please install python3 and curl using your system package manager.${RESET}\n"
        exit 1
    fi
fi

if [ -n "$SCRIPT_DIR" ] && [ -f "${SCRIPT_DIR}/install.py" ]; then
    printf "  ${CYAN}>${RESET} Launching local ${BOLD}scripts/install.py${RESET}...\n\n"
    exec python3 "${SCRIPT_DIR}/install.py" "$@"
fi

TMP_INSTALLER="$(mktemp /tmp/bootframe-install.XXXXXX.py)"
trap 'rm -f "$TMP_INSTALLER"' EXIT
curl -fsSL "$INSTALLER_URL" -o "$TMP_INSTALLER"
python3 "$TMP_INSTALLER" "$@"
