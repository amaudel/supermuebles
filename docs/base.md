# Línea base de tienda y reseñas · 23 de diciembre de 2026

Código de partida `556d6400bf800e4443513ebc2f89f3e9e941aba7`. Node 24.24.0, Wrangler 4.157.0 para tienda y 4.165.0 para reseñas. Ejecución local con datos ficticios. La base D1 remota identificada por el nombre «pruebas» coincide con la configurada para producción. **Usar exclusivamente el modo local.**

| Suite | Sin simulación de red | Con Turnstile simulado |
|---|---:|---:|
| Reseñas | 11/11 | 11/11 |
| Tienda, administración, fichas, comprobantes | 22/32 | 32/32 |
| Entrega a reseñas | 0/3 | 3/3 |

**BASE-01 · Alta para la validación.** El Worker no resolvió el host de Turnstile. El registro de workerd indicó `failed to lookup address information: Temporary failure in name resolution`. Al fallar la verificación, los pedidos ficticios recibieron HTTP 400. Quedaron afectados el alta de pedidos, las transiciones, las pruebas de precio, los comprobantes y la entrega a reseñas. Se requiere repetir las pruebas con el servicio de prueba accesible para confirmar la integración externa.

## Repetición

Usar una copia nueva del commit para cada corrida. Las pruebas de reseñas crean el primer usuario y las de tienda modifican las bases locales. En el directorio raíz, configurar un archivo ignorado `.dev.vars` con FICHAS_CODE y ADMIN_CODE de los tests, TURNSTILE_SECRET de prueba, RESENAS_URL igual a `http://127.0.0.1:8788` y RESENAS_CLAVE igual a la clave ficticia de integración de la suite. En `resenas/.dev.vars`, usar esa misma clave como INTEGRACION_CLAVE.

```sh
export WRANGLER_SEND_METRICS=false
(cd resenas && npm ci && npm run db:migrar)
(cd tienda && npm ci && npm run db:migrar && npm run db:precios-prueba)
(cd resenas && npm run dev -- --inspector-port 9355) &
# Esperar a que el puerto 8788 esté listo.
(cd resenas && npm test)
(cd tienda && npm run dev -- --port 8787 --inspector-port 9447) &
# Esperar a que el puerto 8787 esté listo.
(cd tienda && npm test)
(cd tienda && npm run test:resenas)
```

En este entorno todas las instrucciones se ejecutaron en el mismo espacio de red. Para resolver el error de enumeración de interfaces de Wrangler (`uv_interface_addresses`), Node precargó un archivo temporal que devuelve únicamente la interfaz de loopback en `os.networkInterfaces()`. Esto no altera los Workers.

## Comprobación aislada

En un segundo directorio temporal creado con `git archive 556d640` se repitieron las migraciones y las tres suites, sin editar los tests ni el código de la aplicación. Solo para esta copia se usó un módulo de entrada temporal de pruebas que importa `tienda/worker/index.ts`, simula la respuesta de `siteverify` para el token ficticio exacto de los tests y admite conexiones locales a reseñas. Se rechazó el resto de conexiones salientes. Este módulo queda fuera del repositorio y de los paquetes de despliegue.

Las 46 pruebas pasaron con el proveedor simulado. Los tiempos de Node fueron 1249 ms para reseñas, 15 092 ms para tienda y 559 ms para entrega. Los 13 fallos de la primera corrida desaparecieron al aislar Turnstile. Esta comprobación no valida la integración externa con Turnstile.
