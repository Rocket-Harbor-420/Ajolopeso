# Router de facturas Base USDC — preparación y aceptación
17 de diciembre de 2026

Responsable José Roberto de la Vega Arvizu

## Estado

El router existe como código Solidity y el adaptador de servidor genera llamadas sin firma y verifica pagos contra dos RPC. El servicio público v10 sigue usando transferencias directas. La ruta del router todavía no está conectada a la API, la base de datos y el checkout publicados. No se ha desplegado el router ni se han enviado transacciones.

## Simulación de solo lectura

La evidencia base-router-readonly-verification-2026-12-17.json registra dos RPC, bloque, nonce, saldo observado, hash SHA-256 del runtime simulado y límite estimado. El código se recompiló con solc 0.8.37 mediante prepare-base-router-handoff.mjs. El borrador sin firma se guarda fuera del repositorio en .local-ops/ajolopeso.

Los tres roles de la simulación usan la dirección pública del operador como hipótesis. El administrador y la tesorería son inmutables. El operador debe confirmar los roles y su recuperación antes de desplegar. El uso de una sola dirección concentra el control y exige un plan de recuperación de esa cartera. La dirección predicha depende del nonce y no acredita un contrato desplegado.

La cotización caduca a los cinco minutos. Para una nueva propuesta, desde la raíz del repositorio, configurar dos RPC HTTPS independientes en el proceso y ejecutar

~~~powershell
$operator = '0x556cA364EA9512fca9E501349630EfF15f16B9a9'
node scripts/prepare-base-router-handoff.mjs --draft --deployer $operator --treasury $operator --manager $operator
node scripts/verify-base-router-draft.mjs RUTA_DEL_BORRADOR_JSON
~~~

La salida del primer comando contiene la transacción sin firma. Guardarla en una ubicación local controlada. El segundo comando valida el borrador y compara simulaciones con dos proveedores. Ninguno firma ni transmite. No usar la salida anterior como cotización vigente. Confirmar presupuesto, nonce, parámetros, dirección y pantalla del dispositivo antes de cualquier firma.

## Adaptador de servidor

server/base-invoice-router.js construye llamadas createInvoice, approve por importe exacto, payInvoice y cancelInvoice. La asociación utiliza el hash de la orden como identificador de factura. El servidor requiere pagador explícito y la tesorería debe coincidir con el destinatario de la orden. La verificación exige una firma de asociación, bytecode fijado por SHA-256, evento InvoicePaid y transferencia USDC coincidentes, bloque canónico y finalidad en dos RPC. El callback de almacenamiento debe reclamar el hash de forma atómica y rechazar duplicados.

Las llamadas no se firman ni envían desde el módulo. El administrador debe registrar la factura y verificar su estado antes de mostrar el pago. El comprador revisa por separado la aprobación exacta y el pago. Si existe una autorización previa distinta, revisar su importe y el procedimiento de USDC para reemplazarla. No solicitar autorizaciones ilimitadas.

## Activación pendiente

1. Persistir el método de pago y la dirección y hash del router por orden, con idempotencia y migración. Impedir que una orden del router se liquide por la ruta directa.
2. Incorporar la creación de factura por el administrador, verificar el estado on-chain y mostrar instrucciones solo cuando la factura coincida y el contrato esté activo.
3. Integrar el adaptador en la ruta de conciliación con la misma reclamación atómica de transacciones. Incorporar revisión de red, destino, importe, autorización y estado en el checkout.
4. Desplegar mediante firma del operador cuando se aprueben roles y coste vigentes. Verificar con scripts/verify-base-router-deployment.mjs y el hash de transacción finalizado. El contrato inicia pausado.
5. Comprobar la recuperación de roles y realizar una operación mainnet autorizada. Conciliarla antes de habilitar el acceso comercial. Los pagos internos quedan separados de ingresos externos.

La ruta de pagos directos conserva sus controles. La emisión AJOP, el staking y las ventas de tokens requieren su propio expediente.
