#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
out="$root/customer-service-v1/ocr-assets"
mkdir -p "$out/core" "$out/lang"
cd "$tmp"
# Browser bundles only, no install lifecycle scripts or server-side image processing.
npm pack --ignore-scripts --silent tesseract.js@6.0.1 tesseract.js-core@6.0.0 @tesseract.js-data/vie@1.0.0 @tesseract.js-data/eng@1.0.0
tar -xzf tesseract.js-6.0.1.tgz package/dist/tesseract.min.js package/dist/worker.min.js
cp package/dist/{tesseract.min.js,worker.min.js} "$out/"
rm -rf package
tar -xzf tesseract.js-core-6.0.0.tgz
for f in tesseract-core-lstm.wasm.js tesseract-core-lstm.wasm tesseract-core-simd-lstm.wasm.js tesseract-core-simd-lstm.wasm; do test -s "package/$f"; cp "package/$f" "$out/core/"; done
rm -rf package
for lang in vie eng; do
 tar -xzf "tesseract.js-data-$lang-1.0.0.tgz" "package/4.0.0_best_int/$lang.traineddata.gz"
 cp "package/4.0.0_best_int/$lang.traineddata.gz" "$out/lang/"
 gzip -t "$out/lang/$lang.traineddata.gz"
 rm -rf package
done
printf '%s\n' 'Tesseract.js 6.0.1; Tesseract.js-core 6.0.0; vie/eng 1.0.0. Apache-2.0 (https://www.apache.org/licenses/LICENSE-2.0).' > "$out/NOTICE.txt"
du -sh "$out"
