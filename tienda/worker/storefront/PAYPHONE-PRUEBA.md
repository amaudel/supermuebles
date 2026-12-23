Prueba privada PayPhone (23 dic 2026)

- Se accede mediante /api/admin/payphone-prueba y sesión de admin existente.
- Importe fijo de prueba USD 1,15, no proviene de carrito. No crea ni modifica pedidos ni escribe en D1.
- Credenciales PAYPHONE_TOKEN y PAYPHONE_STORE_ID únicamente como secretos del Worker; aplicación WEB en modo Prueba. Antes de continuar el operador debe verificar el ambiente en PayPhone.
- Callback /pago/resultado confirma desde servidor y no confía en parámetros sin estado firmado. Sin estado válido no invoca Confirm.
- Pruebas locales: node --test tienda/worker/storefront/payphone*.test.mjs (10 casos, mocks, ningún cargo).
- La rama no se fusiona hasta validar desde el navegador el Prepare y Confirm de PayPhone en TEST. El checkout actual sigue siendo simulado.
- Despliegue piloto directo: se conservó la versión b99e46f4-d64f-4319-8bcf-dd07e6545fbf como punto de retorno y se publicó 3195d6ac-ed77-42cb-9ca9-51fc8ec07499. Las vinculaciones y los activos se conservaron.
