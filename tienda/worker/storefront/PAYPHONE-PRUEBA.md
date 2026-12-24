Prueba privada PayPhone (23 dic 2026)

- Se accede mediante /api/admin/payphone-prueba y sesión de admin existente.
- Importe fijo de prueba USD 1,15, no proviene de carrito. No crea ni modifica pedidos ni escribe en D1.
- Credenciales PAYPHONE_TOKEN y PAYPHONE_STORE_ID únicamente como secretos del Worker; aplicación WEB en modo Prueba. Antes de continuar el operador debe verificar el ambiente en PayPhone.
- Callback /pago/resultado confirma desde servidor y no confía en parámetros sin estado firmado. Sin estado válido no invoca Confirm.
- Pruebas locales: node --test tienda/worker/storefront/payphone*.test.mjs (10 casos, mocks, ningún cargo).
- La rama no se fusiona hasta validar desde el navegador el Prepare y Confirm de PayPhone en TEST. El checkout actual sigue siendo simulado.
- Despliegue piloto directo: se conservó la versión b99e46f4-d64f-4319-8bcf-dd07e6545fbf como punto de retorno y se publicó 3195d6ac-ed77-42cb-9ca9-51fc8ec07499. Las vinculaciones y los activos se conservaron.


## Validación 23-12-2026, etapa carrito

- D1 existente `supermuebles-tienda-pruebas`: tabla `payphone_test_orders` separada de pedidos ordinarios. Aplicar `payphone-test-orders.sql` en una base nueva; si ya existe, comprobar `PRAGMA table_info(payphone_test_orders)` y agregar `interrupted_at TEXT` solamente si falta.
- Admin: `/api/admin/pedidos-prueba`. Carrito TEST de retiro en Turi: precios de catálogo recalculados, IVA incluido, UUID de idempotencia y asociación al identificador PayPhone. No habilitar cobros reales ni envíos sin cotización validada.
- Prueba en vivo: dos sillas / $360, registro repetido sin duplicar, confirmación persistida; salida por X para $180 devuelve `id=0` y queda no confirmada. Referencia falsa rechazada. 23 pruebas Node/SQLite correctas. No se usaron datos de pago reales.
- La confirmación válida se registra una vez; una respuesta incierta queda pendiente de conciliación. La salida de la pasarela (id=0) no equivale a confirmación bancaria de cancelación. La rama permanece separada de main.

## Consolidación del repositorio (23-12-2026)

- La validación de Prepare y Confirm TEST con compradores invitados ya se completó. Se conservan los registros de pruebas; no hay ventas reales. El checkout público de demostración no realiza cobros ni accede al proveedor.
- La versión actual pasó 50 pruebas Node/SQLite. La rama principal será la fuente de trabajo única, sin activar producción. Los secretos se mantienen en Cloudflare, fuera del repositorio.
- La versión desplegada utiliza `payphone-return.js` como módulo de entrada y el `index.js` compilado original del Worker. El `index.ts` de la tienda y los archivos Wrangler originales mantienen su configuración anterior: un deploy convencional no incorpora automáticamente el wrapper. Hasta que exista un procedimiento reproducible del nuevo build, no ejecutar un deploy convencional encima de la versión validada. La consolidación Git es independiente del despliegue. El checkout y las credenciales TEST permanecen separados de la futura compra real.
- Ver el alcance, comprobaciones y bloqueos de salida en `PREPARACION-PRODUCCION.md`.


## Checkout de invitado integrado (TEST)

- El comprador agrega los muebles al carrito normalmente. En `/pedido/compra-demo` selecciona únicamente datos ficticios de contacto y entrega, revisa el total y confirma el ambiente TEST.
- En el tercer paso aparece **Pagar con PayPhone TEST**. Si abrió un enlace de invitación válido, la sesión privada ya se conserva; si no, puede pegar el enlace o código en ese mismo paso. No se le vuelve a pedir la selección de muebles.
- El servidor recalcula el carrito, entrega e impuestos; exige que coincidan con la cotización aceptada y con las reglas privadas vigentes. Si cambió el total, si falta cotizar servicios o si la invitación no es válida, no se inicia el pago. Un intento de pago por invitación: las repeticiones muestran la consulta de esa compra.
- El recorrido público de simulación sin invitación continúa disponible, sin conexión al proveedor. La redirección y confirmación TEST requieren una invitación emitida por un administrador; no otorgan acceso al panel. No habilita producción ni registra ventas reales.
- Pruebas con un proveedor simulado: importe, sesión por código/cookie, doble envío, origen ajeno, cotización modificada, entrega especial y respuesta validada. No se usan credenciales reales durante las pruebas automatizadas.
