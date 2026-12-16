#!/usr/bin/env bash
# ==============================================================================
# Boot Animation Builder — Bootstrap Script (installer.sh)
# ==============================================================================
# Installs the prerequisites needed to run `installer.py` on Debian, Ubuntu,
# and Linux Mint, then downloads (if needed) and launches `installer.py`.
#
# One-Command Setup & Launch:
#   curl -fsSL https://raw.githubusercontent.com/MGXARNAB/Boot-Animation-Builder/main/installer.sh | bash
# ==============================================================================

set -euo pipefail

REPO_OWNER="MGXARNAB"
REPO_NAME="Boot-Animation-Builder"
BRANCH="main"
INSTALLER_URL="https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${BRANCH}/installer.py"

if [ -t 1 ]; then
    BOLD="\033[1m"
    DIM="\033[2m"
    CYAN="\033[96m"
    GREEN="\033[92m"
    YELLOW="\033[93m"
    RED="\033[91m"
    RESET="\033[0m"
else
    BOLD="" DIM="" CYAN="" GREEN="" YELLOW="" RED="" RESET=""
fi

printf "\n${CYAN}${BOLD}  ⚡ Boot Animation Builder — installer.sh Bootstrap${RESET}\n"
printf "${DIM}  ──────────────────────────────────────────────────────────${RESET}\n"

# 1. Block Termux explicitly
if [[ "${PREFIX:-}" == *"com.termux"* ]] || command -v termux-info >/dev/null 2>&1; then
    printf "\n  ${RED}[!] Termux is not supported yet — running here causes major bugs.${RESET}\n"
    printf "  ${DIM}Please run Boot Animation Builder on Debian, Ubuntu, or Linux Mint.${RESET}\n\n"
    exit 1
fi

# 2. Require Debian, Ubuntu, or Linux Mint (apt-based Linux)
if [[ "$(uname -s)" != "Linux" ]] || ! command -v apt-get >/dev/null 2>&1 || ! command -v dpkg-query >/dev/null 2>&1; then
    printf "\n  ${RED}[!] installer.sh requires Debian, Ubuntu, or Linux Mint (apt-based Linux).${RESET}\n\n"
    exit 1
fi

# 3. Configure sudo helper if not running as root
if [ "$(id -u)" -eq 0 ]; then
    SUDO=()
else
    if ! command -v sudo >/dev/null 2>&1; then
        printf "\n  ${RED}[!] sudo is required to install packages. Please run as root or install sudo.${RESET}\n\n"
        exit 1
    fi
    SUDO=(sudo)
fi

# 4. Check & install prerequisites required to run installer.py
REQUIRED_PKGS=(python3 python3-pip curl ca-certificates)
MISSING_PKGS=()

for pkg in "${REQUIRED_PKGS[@]}"; do
    if ! dpkg-query -W -f='${Status}' "$pkg" 2>/dev/null | grep -q "install ok installed"; then
        MISSING_PKGS+=("$pkg")
    fi
done

if [ "${#MISSING_PKGS[@]}" -gt 0 ]; then
    printf "  ${YELLOW}[MISS]${RESET} Installing prerequisite(s) for installer.py: ${BOLD}%s${RESET}\n" "${MISSING_PKGS[*]}"
    if [ "${#SUDO[@]}" -gt 0 ]; then
        if [ ! -t 0 ] && [ -e /dev/tty ]; then
            sudo -v </dev/tty
        else
            sudo -v
        fi
    fi
    DEBIAN_FRONTEND=noninteractive "${SUDO[@]}" apt-get update -qq
    DEBIAN_FRONTEND=noninteractive "${SUDO[@]}" apt-get install -y --no-install-recommends "${MISSING_PKGS[@]}"
    printf "  ${GREEN}✔${RESET} Prerequisites installed\n"
else
    printf "  ${GREEN}✔${RESET} All prerequisites for installer.py are already installed\n"
fi

# 5. Launch local installer.py if present, otherwise fetch from GitHub & run
if [ -f "./installer.py" ]; then
    printf "  ${CYAN}▸${RESET} Launching local ${BOLD}installer.py${RESET}...\n\n"
    exec python3 ./installer.py "$@"
fi

TMP_INSTALLER="$(mktemp /tmp/bootanim-installer.XXXXXX.py)"
cleanup() {
    rm -f "$TMP_INSTALLER"
}
trap cleanup EXIT

printf "  ${CYAN}▸${RESET} Fetching ${BOLD}installer.py${RESET} from ${BOLD}%s/%s${RESET}...\n" "$REPO_OWNER" "$REPO_NAME"
curl -fsSL "$INSTALLER_URL" -o "$TMP_INSTALLER"

printf "  ${CYAN}▸${RESET} Launching ${BOLD}installer.py${RESET}...\n\n"
python3 "$TMP_INSTALLER" "$@"
