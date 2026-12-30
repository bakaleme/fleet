#!/usr/bin/env bash
# Restart local preview on ./fleet at 127.0.0.1:8080 with dev fixture switch enabled
# and clean Sample data store. Verifies socket closed before start and listening after.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/prototype"
PORT="${PORT:-8080}"

old_pid="$(ss -ltnp 2>/dev/null | sed -n "s/.*:${PORT} .*pid=\([0-9]*\).*/\1/p" | head -1 || true)"
if [[ -n "$old_pid" ]]; then
  kill "$old_pid" 2>/dev/null || true
  for _ in $(seq 1 40); do
    if ! ss -ltn 2>/dev/null | grep -q ":${PORT} "; then break; fi
    sleep 0.1
  done
fi
if ss -ltn 2>/dev/null | grep -q ":${PORT} "; then
  echo "preview.sh: port ${PORT} still open" >&2
  exit 1
fi

PORT="$PORT" FLEET_STATIC_DIR="$ROOT/prototype/static" FLEET_DEV_DATA_SWITCH=1 nohup ./fleet > /tmp/opencode/fleet-preview.log 2>&1 < /dev/null &
sleep 1
curl -s -o /dev/null -X POST -d "return=/overview" "http://127.0.0.1:${PORT}/reset"
ss -ltnp 2>/dev/null | grep ":${PORT} "
