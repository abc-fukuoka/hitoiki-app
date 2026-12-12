#!/usr/bin/env bash
# Build the production web bundle into native/web for Capacitor.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf native/web
mkdir -p native/web
cp public/index.html public/app.js public/app.css public/i18n.js public/records.js \
   public/life.js public/settings.js public/scene-names.js public/android-bridge.js public/store-config.js \
   public/icon.png public/icon-512.png public/leaf.png public/coin.png \
   public/gift.png public/valley.png public/app.webmanifest native/web/
cp -r public/scenes public/awards public/vendor native/web/
echo "bundle files: $(find native/web -type f | wc -l), size: $(du -sh native/web | cut -f1)"
