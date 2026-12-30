#!/usr/bin/env bash
# Reusable Blood gate for prototype/. Usage: script/gate.sh [quick|full]
set -euo pipefail
MODE="${1:-full}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/prototype"
export PATH="$HOME/.blood/bin:$HOME/.local/bin:$PATH"

SRC=(src/domain/*.blood src/store/*.blood src/ui/*.blood src/web/*.blood src/tools/*.blood)

blood check
blood test

if [[ "$MODE" == "quick" ]]; then
  echo "gate(quick): ok"
  exit 0
fi

blood lint "${SRC[@]}" > /tmp/opencode/script-lint.log 2>&1 || true
WARNS="$( (grep -E '^[^:]+:[0-9]+:.*warning|warning\[' /tmp/opencode/script-lint.log | grep -v 'ignoring .* for the workspace store' || true) | wc -l | tr -d ' ')"
echo "lint warnings: $WARNS"
if [[ "$WARNS" != "0" ]]; then cat /tmp/opencode/script-lint.log; exit 1; fi

DEAD="$(blood lint --dead --entry fleet.web.main --entry fleet.tools.main --entry fleet.sitegen.main "${SRC[@]}" 2>&1 | grep 'dead:' || true)"
echo "$DEAD"
if [[ "$DEAD" != *"dead: none"* ]]; then exit 1; fi

blood build fleet.web.main -o ./fleet
echo "gate(full): ok"
