#!/bin/sh
set -eu

origin=${PORTAL_REALTIME_ORIGIN:-}
key=${PORTAL_REALTIME_PUBLIC_KEY:-}

case "${PORTAL_REALTIME_COMPOSE_PROFILE:-}" in
    ""|realtime) ;;
    *) echo "Set COMPOSE_PROFILES to realtime or leave it empty." >&2; exit 1 ;;
esac

[ -z "$origin" ] && [ -z "$key" ] && [ -z "${PORTAL_REALTIME_COMPOSE_PROFILE:-}" ] && exit 0

# Validate before inserting values into Nginx configuration. Never echo them.
case "$origin$key" in
    *[!A-Za-z0-9:/._-]*) exit 1 ;;
esac
if ! printf '%s\n' "$origin" | grep -Eq '^https://[a-z0-9.-]+(:[1-9][0-9]{0,4})?$' \
    || ! printf '%s\n' "$key" | grep -Eq '^[A-Za-z0-9_-]{16,64}$'; then
    echo "Realtime requires a canonical HTTPS origin (no trailing slash) and a public Reverb key." >&2
    exit 1
fi
