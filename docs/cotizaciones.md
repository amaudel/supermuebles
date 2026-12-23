# Fábrica y cotizaciones de prueba

El simulador público de `/a-medida?modelo=sala-titanic#cotizador` usa la memoria de la pestaña. El código DEMO no identifica una solicitud guardada. El enlace de WhatsApp abre un borrador con el resumen, sin adjuntos. Durante las pruebas se inspecciona el enlace sin abrirlo.

## Laboratorio privado

Solo en una copia desechable, con datos ficticios y sin secretos de nube. Desde la raíz, tras instalar las dependencias de tienda, usar un archivo local ignorado `.dev.vars` con `COTIZACIONES_TEST=local` y `ADMIN_CODE` de prueba. No usar el nombre de host del Worker remoto. Las dos configuraciones Wrangler históricas apuntan a la misma D1 remota.

```sh
node --test tienda/test/cotizaciones.test.mjs
W=tienda/node_modules/.bin/wrangler
"$W" d1 migrations apply DB --local -c wrangler.jsonc
"$W" d1 execute DB --local -c wrangler.jsonc --command "INSERT OR IGNORE INTO admin_users(id,email,name) VALUES ('prueba','prueba@local.test','Prueba')"
"$W" dev --local --ip 127.0.0.1 --port 8675 -c wrangler.jsonc
```

Iniciar sesión en `/admin` con el perfil local. Abrir `/a-medida?test=local#cotizador`, elegir Sala, marcar que se desconocen las medidas, usar una imagen del catálogo y un contacto ficticio. Revisar y simular. En `/api/admin/cotizaciones-test` localizar el código TEST, asignar asesora, anotar el seguimiento y pasar a En revisión. Abrir la foto en la misma sesión. Para preparar un borrador, pasar por Cotización preparada, Cotización enviada y Aceptada. El borrador queda vinculado a la revisión de la solicitud y carece de precio, pago y registro en pedidos. Cada cambio controla la versión para evitar sobrescrituras.

## Límites

El Worker exige dirección de bucle local, variable de prueba y sesión administrativa activa. Usa la tabla exclusiva cotizaciones_local_test y el prefijo privado cotizaciones-local-test/ del bucket COMPROBANTES emulado. La interfaz decodifica hasta tres JPG o PNG de 5 MB, los recodifica a JPEG sin metadatos y limita cada resultado a 600 KB. El Worker comprueba estructura básica, dimensiones y tamaño. Antes de admitir datos reales faltan almacenamiento privado autorizado y separado, validación por decodificador de servidor, reconciliación de archivos si D1 falla tanto al guardar como al consultar el resultado, consentimiento, retención, contactos autorizados y conversión comercial con importes verificados.

Se comprobaron cinco pruebas Node/SQLite y el flujo de solicitud sin medidas con JPEG en Chromium emulado a 390 px, D1 y R2 locales. El panel requirió habilitar conexiones del mismo origen en CSP. Tras corregirlo se verificaron guardado 201, listado 200, asignación con nota y estado 200, y referencia privada 200.
