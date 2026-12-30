#!/usr/bin/env bash
# Export static Pages site to ../docs (tracked on main; GitHub Pages serves main /docs).
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$HOME/.blood/bin:$HOME/.local/bin:$PATH"
export SITE_OUT_DIR="${SITE_OUT_DIR:-../docs}"

if [[ -z "$SITE_OUT_DIR" || "$SITE_OUT_DIR" == "/" || "$SITE_OUT_DIR" == "." ]]; then
  echo "Unsafe SITE_OUT_DIR: $SITE_OUT_DIR" >&2
  exit 1
fi
rm -rf -- "$SITE_OUT_DIR"
blood run fleet.sitegen.main
