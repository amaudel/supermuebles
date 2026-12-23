# Súper Muebles Cuenca

Sitio web de Supermuebles Cuenca, fábrica de muebles en Turi, Cuenca. HTML, CSS y JavaScript generados con Python y servidos por Cloudflare Workers. Ver [auditoría y guía de pruebas](docs/COMERCIO-TEST.md).

## Cómo está organizado

| Carpeta o archivo | Qué es |
|---|---|
| `deploy/` | El sitio ya construido. Es lo que se publica. |
| `site-src/` | Fuente de las páginas. `build.py` las genera en `deploy/`. |
| `site-src/config.py` | Datos que se repiten: ubicación, horarios, teléfonos y WhatsApp. |
| `GUIA-DE-VOZ-SUPERMUEBLES.md` | Cómo escribe la marca, lema, paleta y datos verificados. |
| `TIENDA-DISENO.md` | Diseño de la tienda online. |
| `tienda/` | Worker de la tienda (carrito, pedidos, panel `/admin/`, comprobantes) y de las fichas del dueño, con su base D1 y pruebas. Ver `RAMA-TIENDA.md`. |
| `resenas/` | Panel de reseñas: pide reseñas de Google a quienes recibieron su mueble. Los pedidos entregados llegan solos. Ver `resenas/README.md`. |
| `wrangler.jsonc` | Entrada PayPhone y Worker con D1, R2 y reseñas. |
| `wrangler.tienda.jsonc` | Configuración histórica. Comparte D1 remota con el sitio. Usar solo en local. |

## Construir el sitio

Se necesita Python 3. Desde `site-src/`:

```bash
python make_catalog.py
python build.py
```

Los estilos (`deploy/styles.css`) y el JavaScript (`deploy/main.js`) se editan directamente en `deploy/`.

## Verificar antes de publicar

Ejecutar `(cd tienda && npm ci)` y `bash tienda/scripts/verificar-build.sh` desde la raíz. La compilación local incluye el retorno PayPhone y el Worker original. No publicar desde esta rama ni ejecutar migraciones remotas. Revisar el plan de reversión antes de cualquier cambio externo.

La dirección pública sale de `SITE` en `site-src/config.py` (hoy la de `workers.dev`). Al cambiarla, correr `make_catalog.py` y `build.py` y volver a publicar. Las páginas se sirven sin extensión (`/catalogo`, no `/catalogo.html`); Cloudflare redirige las direcciones con `.html`.

**Vercel ya no se usa.** `vercel-redirect/vercel.json` es un proyecto mínimo que redirige todo `supermuebles-cuenca.vercel.app` a la dirección de Cloudflare, para que los enlaces viejos sigan funcionando. Se publica con `vercel deploy --prod --yes` desde esa carpeta (no desde `deploy/`).

## Pendientes del dueño

Hay datos que no se afirman en el sitio hasta que el dueño los confirme (garantía, plazos, envío, tarjetas, fotos reales). La lista está en `GUIA-DE-VOZ-SUPERMUEBLES.md`, sección 9.
