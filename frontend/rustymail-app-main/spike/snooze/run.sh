#!/bin/bash
# Starts the snooze spike: the stand-in mail server, the dashboard as it is today
# and the dashboard with snooze, then prints the address of the comparison page.
# Nothing here touches the real Local Mail server, its data or the keychain.
#
#   bash frontend/rustymail-app-main/spike/snooze/run.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
APP_DIR="$(cd "$HERE/../.." && pwd)"
set -a
# shellcheck source=spike.env
source "$HERE/spike.env"
set +a

pids=()
trap 'kill "${pids[@]}" 2>/dev/null' EXIT

node "$HERE/fixture-server.mjs" &
pids+=($!)

# The same layout the Mac app is built with (macos/scripts/build-app.sh).
dashboard() { # label, its own port, its mailbox's port, snooze on or off
  (cd "$APP_DIR" && VITE_API_URL=/api VITE_APP_TITLE="Local Mail" VITE_DASHBOARD_LAYOUT=workbench \
    VITE_TOP_BAR_MAIL_ONLY=true VITE_SNOOZE_SPIKE="$4" DASHBOARD_HOST=127.0.0.1 \
    DASHBOARD_PORT="$2" REST_PORT="$3" npx vite --clearScreen false 2>&1 | sed "s/^/[$1] /") &
  pids+=($!)
}
dashboard today "$SNOOZE_SPIKE_BEFORE_UI_PORT" "$SNOOZE_SPIKE_BEFORE_API_PORT" off
dashboard snooze "$SNOOZE_SPIKE_AFTER_UI_PORT" "$SNOOZE_SPIKE_AFTER_API_PORT" on

echo "Comparison page: http://127.0.0.1:$SNOOZE_SPIKE_COMPARE_PORT/"
wait
