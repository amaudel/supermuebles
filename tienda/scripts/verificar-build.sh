#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
export WRANGLER_SEND_METRICS=false
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cp -R tienda/worker/storefront "$tmp/src"
(cd "$tmp/src" && python3 build.py && node --test *.test.mjs)
cmp "$tmp/src/assets.generated.js" tienda/worker/storefront/assets.generated.js
for n in a b; do
  tienda/node_modules/.bin/wrangler deploy --config wrangler.jsonc --dry-run --outdir "$tmp/$n"
done
cmp "$tmp/a/payphone-return.js" "$tmp/b/payphone-return.js"
node --input-type=module - "$tmp/a/payphone-return.js.map" <<'JS'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const {sources}=JSON.parse(fs.readFileSync(process.argv[2]))
for (const file of ['worker/index.ts','payphone-return.js','assets.generated.js','payphone-customer-demo.mjs','payphone-test-orders.mjs','payphone-guest.mjs','payphone-probe.mjs','payphone-cart.mjs','payphone-catalog.mjs','payphone-readiness.mjs','payphone-settings.mjs','payphone-specs.mjs','payphone-production-preview.mjs','payphone.mjs']) {
  assert(sources.some(s=>s.endsWith('/'+file)),file)
}
JS
sha256sum "$tmp/a/payphone-return.js"
