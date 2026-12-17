# Router de facturas Base USDC — preparación y aceptación
17 de diciembre de 2026

Responsable José Roberto de la Vega Arvizu

## Estado

El router existe como código Solidity y el adaptador de servidor genera llamadas sin firma y verifica pagos contra dos RPC. El servicio público v14 incorpora preparación optativa del router y conciliación mediante un escáner de eventos finalizados con cursor persistente. Los pagos permanecen pausados. La integración requiere configurar y verificar un despliegue real antes de activar esa ruta. No se ha desplegado el router ni se ha validado un pago real.

La versión pública v15 incorpora además el bloqueo de nuevas órdenes del router mientras existan incidencias sin resolver. La resolución requiere autenticación de operaciones y una referencia de evidencia, y no acredita ni transfiere fondos. La migración 0011 conserva las resoluciones en los respaldos. La comprobación pública de OpenAPI 0.14.0 y de salud confirmó dos RPC disponibles y recepción pausada. [CI f996d3c](https://github.com/Rocket-Harbor-420/Ajolopeso/actions/runs/49991824443) finalizó correctamente.

La versión pública v16 añade a `/operations` la consulta de incidencias y un formulario de resolución con selección, referencia de evidencia y confirmación de revisión. La página pública respondió HTTP 200 y contiene los controles. La verificación de salud confirmó dos RPC y recepción pausada. [CI 3b33747](https://github.com/Rocket-Harbor-420/Ajolopeso/actions/runs/49992197736) pasó 37 pruebas. La resolución con credencial de operador se verificó localmente; no se ejecutó sobre incidencias reales.

## Simulación de solo lectura

La evidencia base-router-readonly-verification-2026-12-17.json registra dos RPC, bloque, nonce, saldo observado, hash SHA-256 del runtime simulado y límite estimado. El código se recompiló con solc 0.8.37 mediante prepare-base-router-handoff.mjs. El borrador sin firma se guarda fuera del repositorio en .local-ops/ajolopeso.

Los tres roles de la simulación usan la dirección pública del operador como hipótesis. La tesorería es inmutable. El gestor de facturas puede rotarse en dos pasos mientras los pagos están pausados, mediante propuesta y aceptación por la nueva cuenta. El operador debe confirmar los roles y su recuperación antes de desplegar. El uso de una sola dirección concentra el control y exige un plan de recuperación de esa cartera. La dirección predicha depende del nonce y no acredita un contrato desplegado.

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

1. Aplicar merchant-base-router-migration.sql antes de desplegar la API Node. El método, dirección y hash quedan fijados por orden.
2. La API entrega createInvoice sin firma al comercio. El administrador registra la factura. El checkout solo habilita pago tras verificar estado y código en dos RPC.
3. La ruta de conciliación selecciona el verificador por método persistido. El checkout solicita autorización exacta y pago en pasos separados. Falta una prueba de aceptación real.
4. Desplegar mediante firma del operador cuando se aprueben roles y coste vigentes. Verificar con scripts/verify-base-router-deployment.mjs y el hash de transacción finalizado. El contrato inicia pausado.
5. Comprobar la recuperación de roles y realizar una operación mainnet autorizada. Conciliarla antes de habilitar el acceso comercial. Los pagos internos quedan separados de ingresos externos.

La ruta de pagos directos conserva sus controles. La emisión AJOP, el staking y las ventas de tokens requieren su propio expediente.

La configuración optativa de la API Node requiere BASE_USDC_ROUTER_ADDRESS y BASE_USDC_ROUTER_RUNTIME_SHA256, modo producción y dos RPC Base. Sin esas variables solo se admiten transferencias directas. Verificar el despliegue y los roles antes de configurar el router. Ningún script de esta entrega transmite transacciones.

## Verificación del código simulado, 10:17 UTC

El verificador compara ahora el resultado de la creación simulada de cada RPC con el bytecode compilado del router y la dirección de tesorería codificada en sus referencias inmutables. La compilación fresca exige que la única variable inmutable del contrato sea `treasury`. Una modificación de esa estructura requiere revisar el verificador.

La consulta de solo lectura del bloque 71561473 en Base obtuvo el mismo runtime de 3202 bytes en ambos proveedores. SHA-256 `4b8a166bfa4d3f1e95bcf050a1efbf76c3074ce8123f6fa13650a7caeb104f20`. El nonce observado fue 9 y la dirección prevista `0x163665C04D4355dB1424d480e19417a0Ac97f2AB`. La simulación estimó 820098 unidades de gas. El límite total estimado fue 0.00001302175508901 ETH y la cotización caducó a las 10:22:49 UTC.

La misma dirección pública del operador se usó provisionalmente para los tres roles. Estos valores históricos requieren confirmación y una nueva cotización antes de cualquier firma. La simulación no acredita un despliegue ni autoriza gastos.
