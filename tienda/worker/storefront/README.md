# Experiencia de compra de prueba
Este módulo mantiene el encabezado y el carrito comunes desde la portada hasta el checkout. Las fichas habilitadas enlazan a la simulación; no se crean pedidos, no hay cobros y las páginas administrativas no pasan por este módulo.

Editar las fuentes en esta carpeta y ejecutar `python3 build.py` para regenerar `assets.generated.js`. `checkout-live.html` y `checkout-rendered.js` son salidas de inspección local. La integración con Wrangler usa `experience.js`, el módulo generado y las rutas explícitas en `wrangler.jsonc`.

La prueba usa selección local en el navegador; no activar la tienda como parte de un despliegue de UI. Está pendiente confirmar si el valor de $220 en las sillas del Comedor Rose es por silla o por conjunto.
