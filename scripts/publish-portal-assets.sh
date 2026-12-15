#!/usr/bin/env sh
set -eu

source=${1:?Provide a built Vite dist directory.}
destination=${2:?Provide the static Portal artifact directory.}
test -s "$source/manifest.json"
test -s "$source/index.html"
mkdir -p "$destination/assets" "$destination/pwa"
stage=$(mktemp -d "$destination/.publish.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
trap 'exit 1' HUP INT TERM

cp -R "$source/assets" "$stage/assets"
cp "$source/manifest.json" "$stage/manifest.json"
cp "$source/index.html" "$stage/index.html"
mkdir "$stage/pwa"
for asset in portal.webmanifest portal-push-sw.js pwa/portal-icon-192.png pwa/portal-icon-512.png; do
    test -s "$source/$asset"
    test ! -L "$source/$asset"
    cp "$source/$asset" "$stage/$asset"
done
# Validate the whole staged Vite graph before changing the live manifest.
php -r '
    $stage = $argv[1];
    $manifest = json_decode(file_get_contents($stage."/manifest.json"), true);
    $fail = static function (): never {
        fwrite(STDERR, "Staged Vite manifest is invalid or references a missing asset.\n");
        exit(1);
    };
    if (!is_array($manifest) || $manifest === []) $fail();
    $html = file_get_contents($stage."/index.html");
    $entry = $manifest["index.html"] ?? [];
    if (!is_array($entry) || !is_string($entry["file"] ?? null) || !is_string($html)) $fail();
    foreach ([$entry["file"], ...($entry["css"] ?? [])] as $asset) {
        if (!is_string($asset) || !str_contains($html, "\"/portal-assets/".$asset."\"")) $fail();
    }

    foreach ($manifest as $entry) {
        if (!is_array($entry) || !isset($entry["file"])) $fail();

        foreach (["file", "css", "assets"] as $field) {
            $files = $field === "file" ? [$entry["file"]] : ($entry[$field] ?? []);
            if (!is_array($files)) $fail();
            foreach ($files as $file) {
                if (!is_string($file) || !preg_match("~\\Aassets/[a-zA-Z0-9_.-]+\\z~", $file)
                    || !is_file($stage."/".$file) || is_link($stage."/".$file)) $fail();
            }
        }
        foreach (["imports", "dynamicImports"] as $field) {
            $imports = $entry[$field] ?? [];
            if (!is_array($imports)) $fail();
            foreach ($imports as $import) {
                if (!is_string($import) || !isset($manifest[$import])) $fail();
            }
        }
    }
' "$stage"
# Publish hashed files first; replace the static entry last.
# Keep earlier hashed files for clients already using them.
for asset in "$stage"/assets/*; do
    test -f "$asset"
    mv -f "$asset" "$destination/assets/"
done
mv -f "$stage/manifest.json" "$destination/manifest.json"
mv -f "$stage/pwa/"*.png "$destination/pwa/"
mv -f "$stage/portal.webmanifest" "$destination/portal.webmanifest"
mv -f "$stage/portal-push-sw.js" "$destination/portal-push-sw.js"
mv -f "$stage/index.html" "$destination/index.html"
