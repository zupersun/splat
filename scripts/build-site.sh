#!/bin/sh
# Builds the published site into dist/, for the address in wrangler.jsonc.
# It has to run where cutout-files/ is, because git does not hold the outline models.
set -e
cd "$(dirname "$0")/.."
base=/splat
npx tsc --noEmit
npx vite build --base "$base/"
# Cloudflare matches the rules against the whole address.
sed "s#^/#$base/#" public/_headers > dist/_headers
mkdir dist/cutout-files
# Only what the page fetches. Cloudflare takes no file over 25 MiB, which the unpacked models are.
for file in mask_tracker_wasm_module_internal.js mask_tracker_wasm_module_internal.wasm \
  vision_wasm_module_internal.js vision_wasm_module_internal.wasm \
  edgetam_S512_m2_fp16.task.packed1 edgetam_S512_m2_fp16.task.packed2 \
  interactive_segmentation.task.packed1 interactive_segmentation.task.packed2; do
  cp "cutout-files/$file" dist/cutout-files/ || { echo "src/cutout/files.ts says how to fill cutout-files/."; exit 1; }
done
