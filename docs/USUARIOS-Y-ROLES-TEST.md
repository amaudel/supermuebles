# Usuarios y roles · administración TEST
El propietario actual conserva su correo y código de acceso. El panel de usuarios está disponible en /api/admin/usuarios desde la sesión del propietario. Solo esa cuenta heredada con rol admin puede entrar. No se muestran ni se comparten secretos de PayPhone.

1. Iniciar sesión en /admin/.
2. Ingresar a «Usuarios y roles» y crear nombre, correo y rol.
3. Copiar el enlace de invitación (un solo uso, válido 24 horas) y enviarlo personalmente al destinatario por un canal privado. El sistema no envía correos automáticamente.
4. El destinatario define su contraseña, con un mínimo de 12 caracteres, y vuelve al panel. No usa el código del propietario.
5. Desde Usuarios y roles se puede modificar nombre, rol y estado, o generar un enlace de restablecimiento. Restablecer invalida la contraseña previa y las sesiones; desactivar revoca sesiones. La reactivación no recupera sesiones revocadas; si la invitación anterior aún no se había usado, generar una nueva.

## Permisos
- Propietario: usuarios, configuraciones sensibles y funciones actuales del ambiente de prueba.
- Administrador: pedidos, catálogo, fichas, precios operativos TEST y cotizaciones de pedido TEST. No puede gestionar usuarios, preparar producción ni iniciar PayPhone técnico, cambiar entrega o ajustes sensibles.
- Vendedor: pedidos y registro de cotizaciones de pedido TEST; no puede modificar catálogo ni importes del pedido general, usuarios, ajustes, confirmar configuración de pagos ni acceder al panel de preparación.
- El cotizador persistente de fabricación continúa exclusivamente en laboratorio local. No habilita captación ni venta real.

Credenciales personales separadas del código heredado con salt y PBKDF2-SHA256 de 100.000 iteraciones (verificado en el runtime local de Workers), invitaciones y sesiones almacenadas como hashes. Las sesiones se vinculan a generación y usuario activo. Cambios de cuenta registrados en la bitácora existente, sin contraseña ni token; la invitación se entrega en fragmento URL. El control de roles se comprueba en servidor tanto para API original como para módulos PayPhone. Las dos tablas adicionales se crean exclusivamente al crear un usuario autorizado; no hay migración remota automática. De cara a producción: aislar D1/R2, repetir pruebas de seguridad y capacidad, habilitar recuperación y MFA, retirar acceso heredado compartido y evaluar un proveedor de identidad. No revocar al propietario hasta verificar su nuevo acceso.
