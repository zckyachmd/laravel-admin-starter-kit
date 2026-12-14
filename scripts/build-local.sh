#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/.."
npm --prefix web run build
mkdir -p api/public/portal-assets/assets api/storage/app/client
cp -R web/dist/assets/. api/public/portal-assets/assets/
cp web/dist/index.html api/storage/app/client/index.html.tmp
mv api/storage/app/client/index.html.tmp api/storage/app/client/index.html
