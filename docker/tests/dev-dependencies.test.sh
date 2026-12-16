#!/bin/sh
# Offline regression check for the dependency cache; no installed dependencies required.
set -eu
root="$(CDPATH='' cd -- "$(dirname "$0")/../.." && pwd)"
workspace="$(mktemp -d)"
trap 'rm -rf "$workspace"' 0
mkdir "$workspace/bin"
export PATH="$workspace/bin:$PATH" CALLS="$workspace/calls"

cat > "$workspace/bin/php" <<'SH'
#!/bin/sh
echo "php-runtime-${TEST_RUNTIME:-1}"
SH
cat > "$workspace/bin/node" <<'SH'
#!/bin/sh
echo "node-runtime-${TEST_RUNTIME:-1}"
SH
cat > "$workspace/bin/ldd" <<'SH'
#!/bin/sh
echo libc-test
SH
cat > "$workspace/bin/composer" <<'SH'
#!/bin/sh
set -eu
if [ "$1" = --version ]; then echo Composer-2; exit 0; fi
test "$1" = install
echo composer >> "$CALLS"
if [ "${TEST_FAIL:-0}" = 1 ]; then exit 1; fi
mkdir -p vendor/composer vendor/bin vendor/laravel/framework/src/Illuminate/Foundation
echo test > vendor/autoload.php
echo '[]' > vendor/composer/installed.json
echo test > vendor/laravel/framework/src/Illuminate/Foundation/Application.php
touch vendor/bin/pint
chmod +x vendor/bin/pint
SH
cat > "$workspace/bin/npm" <<'SH'
#!/bin/sh
set -eu
if [ "$1" = --version ]; then echo npm-11; exit 0; fi
test "$1" = ci
echo npm >> "$CALLS"
rm -rf node_modules
mkdir -p node_modules/vite node_modules/.bin
if [ "${TEST_FAIL:-0}" = 1 ]; then exit 1; fi
echo '{}' > node_modules/.package-lock.json
echo '{}' > node_modules/vite/package.json
touch node_modules/.bin/vite
chmod +x node_modules/.bin/vite
SH
chmod +x "$workspace/bin/"*
cd "$workspace"
for manager in composer npm; do
    case "$manager" in
        composer) lock=composer.lock; manifest=composer.json; deps=vendor; sentinel=vendor/autoload.php ;;
        npm) lock=package-lock.json; manifest=package.json; deps=node_modules; sentinel=node_modules/vite/package.json ;;
    esac
    touch "$lock" "$manifest"
    : > "$CALLS"
    helper="$root/docker/install-dev-dependencies.sh"
    sh "$helper" "$manager" # First install.
    sh "$helper" "$manager" # Warm restart.
    test "$(wc -l < "$CALLS")" -eq 1
    echo changed >> "$lock"
    sh "$helper" "$manager"
    echo changed >> "$manifest"
    sh "$helper" "$manager"
    TEST_RUNTIME=2 sh "$helper" "$manager"
    rm "$sentinel"
    if TEST_RUNTIME=2 TEST_FAIL=1 sh "$helper" "$manager"; then
        echo 'Expected package install to fail' >&2; exit 1
    fi
    test ! -e "$deps/.starter-dev-dependencies"
    TEST_RUNTIME=2 sh "$helper" "$manager"
    TEST_RUNTIME=2 sh "$helper" "$manager"
    test "$(wc -l < "$CALLS")" -eq 6
    printf '%s dependency cache checks passed.\n' "$manager"
done
