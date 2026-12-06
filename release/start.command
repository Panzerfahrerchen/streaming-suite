#!/bin/bash
# Launch Streaming Suite from a downloaded release: no install, no build, bundled Node.
# Override the port with: PORT=5000 ./start.command  (Twitch login needs 4000, see README)
cd "$(dirname "${BASH_SOURCE[0]}")" || exit 1

export PORT="${PORT:-4000}"

# Files downloaded from the internet are quarantined by macOS; clear it for this folder so the
# bundled Node can run. (If this script itself is blocked: System Settings > Privacy & Security >
# Open Anyway, once, then double-click it again.)
xattr -dr com.apple.quarantine . 2>/dev/null || true

echo "Streaming Suite on port ${PORT}"
echo "Control panel:  http://localhost:${PORT}/control/"
echo "OBS scenes:     http://localhost:${PORT}/scenes/<id>/"
exec ./runtime/node dist/server/index.js
