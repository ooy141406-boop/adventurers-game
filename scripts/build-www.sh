#!/usr/bin/env bash
# Builds www/ (used by GitHub Pages and the Android app): copies files and vendors three.js locally instead of the CDN
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf www && mkdir -p www/vendor
cp -r index.html multiplayer.js manifest.webmanifest sw.js icons models thumbs ui characters.json www/
cp node_modules/three/build/three.min.js www/vendor/three.min.js
cp node_modules/three/examples/js/loaders/GLTFLoader.js www/vendor/GLTFLoader.js
sed -i \
  -e 's#https://cdn.jsdelivr.net/npm/three@0.147.0/build/three.min.js#vendor/three.min.js#g' \
  -e 's#https://cdn.jsdelivr.net/npm/three@0.147.0/examples/js/loaders/GLTFLoader.js#vendor/GLTFLoader.js#g' \
  www/index.html www/sw.js
grep -q 'vendor/three.min.js' www/index.html
echo "www ready"
