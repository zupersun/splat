#!/bin/sh
# Serves the finished build to your own phone over Tailscale, with a real
# certificate. Phones only allow the camera over HTTPS, and a self-signed
# certificate did not load on an iPhone. Only devices signed in to your
# Tailscale account can open the address. Ctrl+C stops everything.
#
# The build goes to dist-phone/, because it logs to this Mac and must never be
# the one that is published.
set -e
cd "$(dirname "$0")/.."
tailscale=$(command -v tailscale || echo /Applications/Tailscale.app/Contents/MacOS/Tailscale)
[ -x "$tailscale" ] || { echo "Tailscale is not installed."; exit 1; }
if lsof -nP -iTCP:5173 -sTCP:LISTEN >/dev/null; then
  echo "Something is already running on port 5173. Stop it first (Ctrl+C in its window)."
  exit 1
fi
node_modules/.bin/vite build --mode phone --outDir dist-phone
# The outline models are not in git, see src/cutout/files.ts.
[ -d cutout-files ] || { echo "cutout-files/ is missing. src/cutout/files.ts says how to fill it."; exit 1; }
cp -R cutout-files dist-phone/
# Tailscale forwards to 127.0.0.1. Plain "localhost" can mean only the IPv6 address.
node_modules/.bin/vite preview --config scripts/phone.config.mjs --host 127.0.0.1 --port 5173 --strictPort &
preview=$!
trap 'kill $preview 2>/dev/null' EXIT
"$tailscale" serve 5173
