#!/usr/bin/env bash
# Run Fleetview from any directory. Honors PORT (default 8080).
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$HOME/.blood/bin:$HOME/.local/bin:$PATH"
export PORT="${PORT:-8080}"
export FLEET_STATIC_DIR="${FLEET_STATIC_DIR:-$PWD/static}"
exec blood run
