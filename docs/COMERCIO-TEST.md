# Supermuebles Cuenca | Evaluación del 23 de diciembre de 2026

**Recomendación del equipo.** Revisar con Milton en laboratorio. Mantener cerrados la captación pública y los pagos reales. No se hizo ningún despliegue. No se probaron credenciales externas ni se generaron comunicaciones. La reproducción de la salida local funciona. Falta compararla con la versión exacta del Worker activo antes de publicar.

## Punto de partida y decisiones

Seis ramas al inicio. El respaldo inmutable es [556d640](https://github.com/amaudel/supermuebles/commit/556d6400bf800e4443513ebc2f89f3e9e941aba7), también en payphone-prueba-privada-20261223. La rama fix/storefront-checkout-ux (f647268) tenía un commit exclusivo y le faltaban 65. Comparar sus árboles mostró que volver a esa punta perdería módulos de pago, e index.ts ya coincide. Se mantuvo main como base. resenas-panel, tienda y sitio-en-cloudflare eran ancestros, a 75, 73 y 88 commits. No se fusionaron ni eliminaron ramas.

Se conservaron el generador Python y las URL, HTML, Archivo y el lema en Instrument Serif, catálogo con filtros, contenido de taller, Turi y Guayaquil, fichas privadas, pedidos, seguimiento, comprobantes, Turnstile, panel, reseñas y módulos PayPhone. Se usan los recursos del repositorio. No se incorporaron testimonios, proyectos entregados ni garantías adicionales sin evidencia.

| ID y gravedad | Evidencia y efecto | Acción y condición de cierre |
|---|---|---|
| P0-01 crítica | Wrangler apuntaba al Worker interno. Faltaba index.js para la entrada PayPhone. | La entrada importa el original TypeScript. Verificación doble y mapa de módulos. Falta comparar con el despliegue activo. |
| P0-02 crítica | Ambas configuraciones declaran la misma D1 remota. | Solo emulación. Aislar bases, archivos y secretos antes de staging. |
| BASE-01 alta | Sin DNS de Turnstile hubo 13 errores de 46. | [Línea base](base.md). Con doble local 46/46, incluida repetición con la entrada integrada. Repetir con Turnstile TEST accesible. |
| QA-01 alta | El navegador anterior esperaba el checkout técnico de Milton. | La prueba ahora recorre la compra pública, acepta, cancela, vuelve a revisar y comprueba el recibo simulado. La prueba privada requiere sesión independiente. |
| UI-01 media | Póster liso y logo poco legible. | Foto Francis, fondo claro, video bajo demanda y dos rutas inmediatas. Ver capturas iniciales y finales. |
| CAT-01 alta | La API antigua llegó a añadir una vigésima tarjeta en D1 local con datos de pruebas. | Se aisló el script histórico en las páginas de catálogo del host demo. Prueba de 19 tarjetas sin botones de pedido antiguo. |
| CAT-02 alta comercial | En Gabriela la foto del juego no identifica los componentes del tablero. | Se distingue el precio por pieza y la referencia visual. Exigir contenido, medidas y plazo por SKU antes de vender. |
| CAR-01 alta | El comprobante persistía al volver a añadir una pieza. | Invalidación al cambiar carrito y comparación con las líneas actuales. Probado tras recargar y comprar de nuevo en simulación. |
| COT-01 alta | Camas y litera se clasificaban como sala. | Se recorrieron los 19 enlaces con su categoría y las siete fichas con imagen. Se corrigió la clasificación del terciopelo. |
| COT-02 alta | La política de contenido impedía al panel consultar el API. | Conexión al mismo origen comprobada en Chromium con JPG privado, guardado 201 y seguimiento 200. |
| COT-03 media | Escritura de fotos anterior a D1 y pérdida de notas al filtrar. | Se reconcilian claves tras el error y se guardan borradores de edición en memoria. Prueba de fallo de inserción con reintento. Pendiente reconciliación ante indisponibilidad simultánea y prueba específica de foco. |
| COT-04 alta comercial | Un código de borrador carece de condiciones vinculantes. | Exige asesora y aceptación para generar un borrador aislado. Falta oferta versionada, importe aprobado, entrega y vigencia antes de la conversión real. |
| SEO-01 deliberada | Lighthouse penaliza X-Robots-Tag noindex. | Conservar en laboratorio. Para el dominio final validar canonical, sitemap y redirecciones y permitir indexación solo de páginas públicas autorizadas. |

## Fuentes y experiencia

El archivo site-src/make_catalog.py genera los 19 modelos descriptivos. Siete tienen ficha TEST, doce admiten solo cotización. products.json alimenta el HTML generado. loadCatalog aplica las revisiones de payphone_catalog_preparation y especificaciones en D1. De 18 variantes, 16 permiten simulación inicialmente. Francis 3-1 carece de nombre y Rose 4-1 requiere aclarar la unidad. El índice de modelo y pieza compone el SKU. No reordenar sin migrar las correspondencias. El servidor calcula cada importe, verifica revisión y separa el recibo DEMO. Para ventas, Milton debe aprobar cada registro. No tomar precios de fotos, datos locales de ejemplo ni del navegador.

Sistema visual en deploy/styles.css y checkout.css. Azul #293E4F, papel #EFEEE9, teja #A94633, arena #E2DAC5, acento #E8A58F y logo original. Archivo para interfaz, serif cursiva para el lema. Rutas de 48 px en portada, foco visible, diálogos con Escape, foto ampliable por modelo y carrito completo alternativo. El envío estándar de la demo es gratis. Escaleras y personalizaciones requieren revisión, y los servicios sin tarifa bloquean la simulación. La configuración técnica privada se conserva aparte.

Referencias consultadas para diseño y decisión de compra. [West Elm](https://www.westelm.com/products/sloane-sofa-78-h2924/pip-print.html) vincula tejido y fabricación. [Article](https://www.article.com/product/22419/burrard-83-5-sofa-seasalt-ivory) diferencia material y formato. [CB2](https://www.cb2.com/club-101-grey-fabric-3-seat-sofa/s341397) agrupa dimensiones y entrega. [Kave Home](https://kavehome.com/es/es/magazine/como-elegir-el-sofa-perfecto-segun-los-metros-del-salon-guia-de-medidas-y-proporcion/) orienta por espacio. [Benchmark](https://benchmarkfurniture.com/ordering-delivery/) remite las condiciones especiales a consulta. En Supermuebles se prioriza la foto propia y se pregunta al cliente por su espacio sin exigir medidas.

Eventos en dataLayer local sin contacto ni URL. view_catalog, view_product, select_variant, add_to_cart, begin_checkout, purchase_demo_completed, start_custom_quote, custom_quote_submitted y whatsapp_click. La simulación sin persistencia usa custom_quote_demo_completed. Sin integración nueva de analítica. La validación de recopilación de extremo a extremo queda pendiente.

## Evidencias y auditoría

| Lighthouse móvil local | Rendimiento | Accesibilidad | Buenas prácticas | SEO | LCP | CLS |
|---|---:|---:|---:|---:|---:|---:|
| Inicio | 100 | 100 | 100 | 69 | 1,05 s | 0 |
| Catálogo | 100 | 100 | 100 | 69 | 1,86 s | 0 |
| A medida | 99 | 100 | 100 | 69 | 2,11 s | 0 |

Última medición de laboratorio por página con navegador sin interfaz y servidor local. La reserva de espacio corrigió un CLS de 0,295 en el cotizador. No hay datos de campo ni INP. No equivale a una certificación de accesibilidad o seguridad.

Los evaluadores fueron independientes de los constructores. Valoraciones previas a las últimas correcciones. Cliente 17/20 visual, 16/20 móvil y 11/15 catálogo. Propietario 11/15 fabricación. Técnico 15/20 ingeniería. Subtotal 70/90. No hubo valoración independiente final del bloque rendimiento y accesibilidad ni nueva puntuación del conjunto. No se acredita 95/100.

## Repetición y reversión

1. Desde un checkout limpio, usar Node 24 y Python 3. Ejecutar los comandos desde la raíz.
2. Comprobar el resumen de salida y repetir las pruebas del panel según [cotizaciones](cotizaciones.md). El script de verificación usa solo dry-run.
3. Para una publicación futura autorizada, primero aislar staging y comparar rutas, bindings, secretos y versión descargada con el Worker activo. Registrar su ID de versión, conservar su paquete, respaldar D1 y R2 y ensayar el rollback. No usar el comando de publicación de la rama histórica.
4. Ante una regresión volver a la versión activa registrada previamente, suspender escrituras y conciliar pedidos. No restaurar una D1 antigua sobre pedidos recientes. Para descartar cambios de código usar una rama nueva desde 556d640, sin reescribir main. Ese commit por sí solo no reproduce el paquete remoto.

```bash
(cd tienda && npm ci)
(cd site-src && python3 make_catalog.py && python3 build.py)
git diff --exit-code -- deploy site-src
bash tienda/scripts/verificar-build.sh
node --test tienda/test/cotizaciones.test.mjs
tienda/node_modules/.bin/wrangler dev --local --ip 127.0.0.1 --port 16663 --host supermuebles-cuenca.andresdelgado1984.workers.dev -c wrangler.jsonc
# En otra consola con Playwright y Chromium disponibles
CHROMIUM=/ruta/de/chromium node tienda/worker/storefront/test-storefront.cjs
```

El navegador limita solicitudes a loopback y representa el origen canónico ante la API local. Puede dividirse con WIDTHS=360,390,768 y WIDTHS=1024,1440,1920 en instancias limpias por el límite de diez peticiones por minuto. Para el panel usar localhost sin el parámetro host. Las capturas de partida incluyen la entrada restaurada antes del cambio visual. No son capturas de producción.

## Siguientes decisiones de Milton

1. Completar medidas, precio por unidad, partes incluidas, materiales, disponibilidad o fabricación bajo pedido, fotos, capacidad y plazo por variante.
2. Confirmar cobertura del envío estándar gratuito y tarifas de ingreso, instalación, escaleras y servicios especiales. Validar impuestos, factura, garantía, cambios y devoluciones.
3. Asignar asesoras y permisos. Definir vigencia de oferta, abonos, seguimiento, consentimiento, conservación y eliminación de fotos. Autorizar por separado la infraestructura y el paso a cobros reales.

## Registro de cambios de la rama

| Commit | Alcance |
|---|---|
| 63ed8ed | Entrada PayPhone y verificación reproducible |
| eb45221 | Portada y navegación |
| 1840a5c | Ficha, carrito, recibos y checkout |
| d951816 | Cotizador y panel local |

Se añadieron a continuación el aislamiento del catálogo histórico y esta documentación. El paquete de JavaScript en dos compilaciones limpias locales dio SHA-256 c5d6f152aa0b7b11a44311cd1d577abd50d98233dcfce9ab18375f093d47b805. Resultado conjunto de las suites locales con Turnstile simulado, 50 PayPhone + 32 tienda + 11 reseñas + 3 integración + 5 fabricación. Los recorridos en Chromium emulado llegaron desde la ficha cargada al checkout, pasando por el carrito completo, en 840, 748, 682, 903, 568 y 662 ms respectivamente a 360, 390, 768, 1024, 1440 y 1920 px. Son tiempos de automatización sin lectura humana. Los seis terminaron también la simulación pública y la solicitud sin medidas.
