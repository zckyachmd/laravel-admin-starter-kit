#!/bin/sh
# Called from the API or web working directory, with dependencies on a mounted directory.
set -eu

case "${1:-}" in
    composer)
        directory=vendor
        set -- composer.json composer.lock
        runtime="$(php -r 'printf("%s %s %d\n", PHP_VERSION, PHP_OS_FAMILY, PHP_INT_SIZE); foreach (get_loaded_extensions() as $extension) printf("%s:%s\n", $extension, phpversion($extension));')"
        tool="$(composer --version --no-ansi)"
        ;;
    npm)
        directory=node_modules
        set -- package.json package-lock.json
        if [ -f .npmrc ]; then
            set -- "$@" .npmrc
        fi
        runtime="$(node -p 'JSON.stringify(process.versions)')"
        tool="$(npm --version)"
        ;;
    *) echo 'Usage: install-dev-dependencies.sh composer|npm' >&2; exit 2 ;;
esac

valid_install() {
    case "$directory" in
        vendor)
            test -s vendor/autoload.php &&
                test -s vendor/composer/installed.json &&
                test -s vendor/laravel/framework/src/Illuminate/Foundation/Application.php &&
                test -x vendor/bin/pint
            ;;
        node_modules)
            test -s node_modules/.package-lock.json &&
                test -s node_modules/vite/package.json &&
                test -x node_modules/.bin/vite
            ;;
    esac
}

# Each assignment fails separately if an input cannot be read. A POSIX
# pipeline would otherwise let sha256sum of incomplete input look successful.
files="$(sha256sum "$@" "$0")"
machine="$(uname -m)"
libc="$(ldd --version)"
fingerprint="$(printf '%s\n' "$files" "$runtime" "$tool" "$machine" "$libc" | sha256sum)"
stamp="$directory/.starter-dev-dependencies"
if valid_install && [ -f "$stamp" ] && [ "$(cat "$stamp")" = "$fingerprint" ]; then
    printf '%s dependencies already installed.\n' "$directory"
    exit 0
fi

# Invalidate any previous success before invoking a package manager. For an
# incomplete Composer tree, discard installed metadata so install repairs files
# rather than trusting a stale installed-package list. Never clean the checkout.
rm -f "$stamp"
case "$directory" in
    vendor)
        if ! valid_install; then
            rm -f vendor/composer/installed.json
        fi
        composer install --no-interaction
        ;;
    node_modules) npm ci --include=dev ;;
esac

if ! valid_install; then
    printf 'Incomplete %s installation.\n' "$directory" >&2
    exit 1
fi
tmp_stamp="$(mktemp "$stamp.XXXXXX")"
trap 'rm -f "$tmp_stamp"' 0
printf '%s\n' "$fingerprint" > "$tmp_stamp"
mv -f "$tmp_stamp" "$stamp"
