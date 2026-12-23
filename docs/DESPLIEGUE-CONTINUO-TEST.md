# Despliegue continuo — ambiente TEST

La compilación de Cloudflare se ejecuta exclusivamente desde `main`.
Worker de destino: `supermuebles-cuenca` (workers.dev). No se activan dominios,
cobros de producción, captación real, migraciones remotas ni nuevas vinculaciones.
El panel local de cotizaciones sigue siendo solo laboratorio; el cotizador público es una simulación.

Comando de compilación: `bash tienda/scripts/ci-comercio-test.sh`.
Comando de despliegue: `tienda/node_modules/.bin/wrangler deploy --config wrangler.jsonc --keep-vars`.
Deshabilitar compilaciones de vista previa de otras ramas para no usar los recursos de TEST de forma accidental.
Node 24 y Python 3, con dependencias fijadas por lockfile.

La compilación comprueba el destino y entrada PayPhone, regenera los activos, exige que no
haya divergencias, ejecuta las 50 pruebas PayPhone y 5 de cotizaciones y dos dry-run
reproducibles con inspección del mapa de módulos. No se llama a PayPhone.
Los secretos se conservan en Cloudflare, nunca en GitHub.

Punto de retorno anterior: versión `16b2549c-54fb-4de4-880a-b3d6b584f29d`.
Si una comprobación posterior falla, detener compilaciones y volver a la versión anterior
sin restaurar ni modificar bases, pedidos o archivos. Antes de activar producción, aislar
D1/R2 y secretos, verificar la pasarela externa y obtener autorización expresa.
