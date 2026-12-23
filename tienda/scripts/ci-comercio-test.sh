#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
export WRANGLER_SEND_METRICS=false
# Solo la tienda de demostración. No se ejecutan migraciones remotas ni se modifican secretos.
python3 - <<'PY'
import json, re
from pathlib import Path
cfg=json.loads(re.sub(r'(?m)^\s*//[^\n]*','',Path('wrangler.jsonc').read_text()))
assert cfg['name']=='supermuebles-cuenca'
assert cfg['main']=='tienda/worker/storefront/payphone-return.js'
assert not cfg.get('routes') and not cfg.get('route') and not cfg.get('env')
assert cfg['assets']['directory']=='./deploy'
assert cfg['d1_databases'][0]['binding']=='DB'
assert cfg['d1_databases'][0]['database_id']=='c3e2a088-7bb4-4f17-842b-c9071797ed66'
assert not cfg.get('vars',{}).get('COTIZACIONES_TEST')
assert not any('PAYPHONE_LIVE' in k or k=='CUSTOMER_DATA_KEY' for k in cfg.get('vars',{}))
PY
npm ci --prefix tienda --no-audit --no-fund
(cd site-src && python3 make_catalog.py && python3 build.py)
git diff --exit-code -- deploy site-src
bash tienda/scripts/verificar-build.sh
node --test tienda/test/cotizaciones.test.mjs
