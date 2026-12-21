# Recuperación del servicio comercial · revisión del 21 de diciembre

Se creó un respaldo cifrado del servicio publicado en la versión 36 y se restauró en SQLite aislado bajo la cuenta Windows actual. El archivo cifrado se conserva fuera del repositorio en el almacén local del operador, con identificador merchant-api-backup-v36-20261221.json.enc.

- SHA-256 del archivo cifrado: a6ebfaaece0e091b6fc3cfd9a2aedcf31e494054dc1b89c401cb5ae0f7f5cd6e.
- La copia se obtuvo mediante un lote atómico D1. Incluye las tablas comerciales y el registro compartido de transacciones.
- La restauración verificó claves externas, reclamaciones de pagos, eventos confirmados y registro compartido. La recepción estaba pausada.
- El respaldo contenía un comercio y cero órdenes, pagos y devoluciones. Las pruebas sintéticas cubren registros de pago y registros inconsistentes.
- El verificador local ahora rechaza respaldos atómicos sin tablas básicas y grupos incompletos del router. Los comandos de recuperación de producción requieren la cobertura básica y comercial.

La recuperación independiente del operador sigue sin verificarse. Esta prueba no activó recepción ni envió fondos. La copia y sus credenciales requieren custodia separada y acceso del operador.
