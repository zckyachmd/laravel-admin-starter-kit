#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/.."
export PORTAL_PREFIX="${PORTAL_PREFIX:-}"
case "$PORTAL_PREFIX" in
    api|up|portal-assets|[!a-z]*|*[!a-z0-9-]*)
        printf 'PORTAL_PREFIX must be empty or a single, non-reserved URL segment.\n' >&2
        exit 1 ;;
esac
exec php -d display_errors=0 -S "127.0.0.1:${PORT:-19014}" -t api/public scripts/local-http-router.php
