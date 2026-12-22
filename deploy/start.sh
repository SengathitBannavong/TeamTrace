#!/bin/sh
# Entry point of the API on a platform without volumes or a restart policy (Mini PaaS).
# The GitHub App key comes as base64 in an env variable and is written inside the container only.
if [ -n "$GITHUB_APP_PRIVATE_KEY_BASE64" ]; then
  umask 077
  printf %s "$GITHUB_APP_PRIVATE_KEY_BASE64" | base64 -d > /tmp/github-app.pem
  export GITHUB_APP_PRIVATE_KEY_PATH=/tmp/github-app.pem
fi
# Start again after a crash, or when PostgreSQL is not up yet after a reboot.
trap 'kill "$pid" 2>/dev/null; exit 0' TERM INT
while :; do
  node server/dist/main.js &
  pid=$!
  wait "$pid"
  echo "server stopped, starting again in 3 s" >&2
  sleep 3 &
  wait $!
done
