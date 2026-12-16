#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/../.."
for env_file in api/.env api/.env.local api/.env.testing web/.env web/.env.local web/.env.production web/.env.production.local; do
    if [ -e "$env_file" ] || [ -L "$env_file" ]; then
        printf 'Run from a disposable checkout without %s.\n' "$env_file" >&2
        exit 1
    fi
done
if [ ! -f api/vendor/autoload.php ]; then
    printf 'Install the API Composer dependencies before running tests.\n' >&2
    exit 1
fi

cd web
npm run build
export CROSS_APP_FIXTURE_PASSWORD
CROSS_APP_FIXTURE_PASSWORD=$(php -r 'echo bin2hex(random_bytes(24));')
exec ./node_modules/.bin/playwright test --config=tests/playwright.config.ts "$@"
