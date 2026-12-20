#!/bin/sh
set -eu
cd "$(dirname "$0")"
node server/server.js &
server_pid=$!
trap 'kill "$server_pid" 2>/dev/null || true' INT TERM EXIT
sleep 1
if command -v open >/dev/null 2>&1; then open http://localhost:3000
elif command -v xdg-open >/dev/null 2>&1; then xdg-open http://localhost:3000 >/dev/null 2>&1 || true
fi
wait "$server_pid"
