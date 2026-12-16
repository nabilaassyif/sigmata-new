#!/bin/bash
set -euo pipefail
Xvfb :99 -screen 0 1920x1080x24 -nolisten tcp -ac &
for i in $(seq 1 100); do [ -S /tmp/.X11-unix/X99 ] && break; sleep .05; done
openbox >/tmp/openbox.log 2>&1 &
node capture/qa-forward.ts &
exec node capture/record.ts "$@"
