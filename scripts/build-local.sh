#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/.."
npm --prefix web run build
sh scripts/publish-portal-assets.sh web/dist api/public/portal-assets
