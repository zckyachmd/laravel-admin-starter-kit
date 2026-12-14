#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/.."
npm --prefix web run build
mkdir -p api/public/admin-assets/assets api/storage/app/frontend
cp -R web/dist/assets/. api/public/admin-assets/assets/
cp web/dist/index.html api/storage/app/frontend/index.html.tmp
mv api/storage/app/frontend/index.html.tmp api/storage/app/frontend/index.html
