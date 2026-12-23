from pathlib import Path
import base64, hashlib
body = Path("checkout-body.html").read_text().replace("__SHARED_HEADER__",Path("shared-header.html").read_text().strip())
css = Path("checkout.css").read_text() + "\n" + Path("storefront.css").read_text()
js = Path("rates.js").read_text() + "\n" + Path("checkout.js").read_text().replace("__PRODUCTS__",Path("products.json").read_text().strip())
b64 = base64.b64encode(hashlib.sha256(js.encode()).digest()).decode()
head = """<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Supermuebles Cuenca | Checkout de prueba para Milton</title>"""
csp = f"""<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-{b64}'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'">"""
assert all(s not in js for s in ["fetch(", 'XMLHttpRequest','sendBeacon','location.assign','window.open'])
page = head+csp+"<style>"+css+"</style></head><body data-page=\"catalogo\">"+body+"<script>"+js+"</script></body></html>"
Path("checkout-live.html").write_text(page)
Path("checkout-rendered.js").write_text(js)
from json import dumps
assets = dict(html=page,header=Path("shared-header.html").read_text(),css=Path("storefront.css").read_text(),cart=Path("storefront-cart.js").read_text())
Path("assets.generated.js").write_text("/* Generado por build.py. No editar manualmente. */\nexport const storefrontAssets = "+dumps(assets,ensure_ascii=False)+";\n")
