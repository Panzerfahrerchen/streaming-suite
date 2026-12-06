#!/bin/bash
# Launch the stream tool from anywhere — installs deps + builds, then serves dist/client/.
# Override the port with: PORT=5000 ./start.command
set -e
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR" || exit 1

export PORT="${PORT:-4000}"
echo "Stream tool on port ${PORT}"

# Install deps only on a fresh checkout.
[ -d node_modules ] || npm install

# Dev mode (live updates via HMR, one process): ./start.command --dev  or  DEV=true ./start.command
if [ "$1" = "--dev" ] || [ "$DEV" = "true" ]; then
  echo "Dev server (HMR): http://localhost:5173/control/"
  exec npm run dev
fi

# Build the app (src/ -> dist/client/) and the server (server/ -> dist/server/); dist/server/index.js serves dist/client/.
npm run build

echo "Control panel:  http://localhost:${PORT}/control/"
echo "OBS scenes:     http://localhost:${PORT}/scenes/<id>/"
exec node dist/server/index.js
