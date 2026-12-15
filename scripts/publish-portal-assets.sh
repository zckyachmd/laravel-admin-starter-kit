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
# Publish each complete fingerprinted file before switching the manifest.
# Keep earlier hashed files for clients already using them.
for asset in "$stage"/assets/*; do
    test -f "$asset"
    mv -f "$asset" "$destination/assets/"
done
mv -f "$stage/manifest.json" "$destination/manifest.json"
