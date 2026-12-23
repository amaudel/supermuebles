# Supermuebles Cuenca — preparación de producción
Corte: 23-12-2026. Ambiente: desarrollo / PayPhone TEST. NO habilitar ventas reales todavía.

## 1. Catálogo
Panel /api/admin/catalogo-preparacion: 7 modelos, 18 variantes; 16 habilitadas para TEST, 0 verificadas comercialmente al inicio. Se mantienen dos variantes ambiguas fuera de compra. Cada variante permite corregir nombre, precio unitario final, disponibilidad, stock si está disponible, habilitación TEST y validación individual. El cambio de prueba $180 → $190 apareció en ficha y carrito; se restauró $180 y quedó sin verificar comercialmente. No se alteraron importes de pedidos previos.
- Milton debe confirmar fichas, unidades, precios, existencias o fabricación bajo pedido.
- Las ventas reales requieren reserva atómica de stock/capacidad, caducidad y liberación por cancelación. Las pruebas no descuentan existencias.

## 2. Cliente y privacidad
El invitado TEST solo utiliza perfiles ficticios y enlace privado; no se almacenan datos de tarjeta. /api/admin/datos-cliente-preparacion muestra la estructura de contacto/entrega y acepta solo valores sintéticos. Módulos validados localmente: validación de datos reales, cifrado autenticado AES-GCM con clave independiente y candidato de orden real con base y credenciales separadas; este último no se importa en el Worker publicado. No recoge datos reales ni emite cobros. Se probó rechazo de claves/identificadores incorrectos.
- Antes de integrar: generar y custodiar clave independiente (nunca reutilizar token PayPhone), definir usuarios autorizados, conservación/eliminación, aviso de privacidad, respaldo y recuperación.
- La invitación TEST no es el checkout público final. Validar acceso y recuperación de comprobante/seguimiento sin exponer otras órdenes.

## 3. Condiciones
Panel /api/admin/preparacion-produccion: borradores editable/versionados de entrega, servicios, garantía, devoluciones, facturación, privacidad y atención. Única política confirmada por Andrés: envío gratuito en compras online. No se declara garantía, IVA o plazo definitivo sin confirmación. El comprador TEST ve las condiciones de la revisión asociada, y los pedidos anteriores no se reescriben.
- Milton y contabilidad deben validar condiciones y datos. Confirmación explícita de cada revisión.
- Completar facturación, soporte, conciliación y devolución. El comprobante TEST no es factura ni documento fiscal.

## 4. Auditoría y liberación
43 pruebas automatizadas de cálculo, stock, precios manipulados, aislamiento, invitaciones, idempotencia, cancelación, tracking, CSRF, sesión, cifrado, catálogo y preparación de salida. PayPhone TEST previamente confirmó retiro $180, envío cotizado $230, entrega simulada y salida/abandono sin pago confirmado. Tras política gratuita, nueva cotización a Guayaquil $180 con flete $0. Historial intacto.
- Las rutas administrativas rechazan invitados (401). Pago sin sesión/invitación rechazado. Retorno inventado no se marca como pagado. Host desarrollo noindex, que no equivale a autenticación.
- Candidato de persistencia real cifra PII, recalcula importe y congela revisiones, no está conectado al checkout público ni llama al proveedor. Falta desplegar y auditar flujo real separado, reservar stock concurrente, conciliación, vencimientos, cancelaciones y reembolsos.
- Credenciales PayPhone producción como secretos separados, con dominio de retorno correcto. No reutilizar TEST ni hacer cargo sin autorización.
- Preparar reversión, alertas, soporte, respaldo y conciliación. Prueba real controlada solo con autorización explícita.
- Puerta de salida: confirmar las variantes activas (o deshabilitar no verificadas), aprobar condiciones comerciales/tributarias y privacidad, configurar clave/credenciales dedicadas, completar/verificar flujo real separado, obtener autorización de Andrés y Milton.
RESULTADO: preparación TEST comprobada. La salida sigue bloqueada. Ningún cargo real ni activación en producción.
