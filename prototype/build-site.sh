#!/usr/bin/env bash
# Generate the static GitHub Pages site into ../docs (site output is committed).
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$HOME/.blood/bin:$HOME/.local/bin:$PATH"
export SITE_OUT_DIR="${SITE_OUT_DIR:-../docs}"
exec blood run fleetview.sitegen.main
