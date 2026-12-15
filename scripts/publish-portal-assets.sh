#!/usr/bin/env sh
set -eu

source=${1:?Provide a built Vite dist directory.}
destination=${2:?Provide the Laravel portal asset directory.}
test -s "$source/manifest.json"
mkdir -p "$destination/assets"
stage=$(mktemp -d "$destination/.publish.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
trap 'exit 1' HUP INT TERM

cp -R "$source/assets" "$stage/assets"
cp "$source/manifest.json" "$stage/manifest.json"
# Validate the whole staged Vite graph before changing the live manifest.
php -r '
    $stage = $argv[1];
    $manifest = json_decode(file_get_contents($stage."/manifest.json"), true);
    $fail = static function (): never {
        fwrite(STDERR, "Staged Vite manifest is invalid or references a missing asset.\n");
        exit(1);
    };
    if (!is_array($manifest) || $manifest === []) $fail();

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
# Publish each complete fingerprinted file before switching the manifest.
# Keep earlier hashed files for clients already using them.
for asset in "$stage"/assets/*; do
    test -f "$asset"
    mv -f "$asset" "$destination/assets/"
done
mv -f "$stage/manifest.json" "$destination/manifest.json"
