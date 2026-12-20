# AJOP — candidata de tesoro permanente, liquidez y presupuesto

Fecha 17 de diciembre de 2026

Estado código candidato local. No desplegado, no auditado externamente y sin venta habilitada. Las decisiones comunicadas por José Roberto de la Vega Arvizu se reflejan en la candidata. Quedan parámetros operativos por aprobar.

## Aclaración del operador del 17 de diciembre

- El tesoro del 50% permanece bloqueado. No hay función de liberación, retiro ni redención de ese saldo.
- El contrato asigna el 25% al gestor e intenta aportarlo a liquidez durante la compra. Si falla, queda pendiente para un reintento público.
- El otro 25% va a un fondo separado. Su liberación se realiza mediante solicitud de presupuesto, votación de titulares con poder delegado y ejecución tras la demora configurada. Esa gobernanza no tiene acceso al tesoro bloqueado.
- Solo se consideran comisiones que efectivamente apliquen. Su base de cálculo es el importe bruto pagado. La candidata no cobra una comisión de protocolo. No se ha definido una tasa ni un beneficiario para otra comisión, ni cómo financiarla si se descuenta del pago. Las tres partidas actuales suman el 100% del bruto. Antes de introducir una comisión que se descuente de ese importe se requiere definir y aprobar cómo conservar los fondos y las proporciones. El gas se informa por separado.

## Flujos

Con 100 USDC recibidos y el supuesto de 1 USDC = USD 1, el comprador recibe 10,000 AJOP. El contrato conserva 50 USDC en el tesoro sin función de retiro. Envía 25 USDC al adaptador de liquidez y otros 25 USDC al fondo de presupuestos. No cobra una comisión propia. Gas y eventuales cargos del proveedor se informan por separado y los porcentajes de venta se calculan sobre el USDC bruto recibido.

La candidata usa Uniswap V2 en Base. El adaptador dispone de inventario AJOP preasignado y toma 100 AJOP por USDC como referencia del tramo de liquidez. El intento acepta al menos el 99% de cada importe deseado. Este límite requiere revisión antes del despliegue. Una aportación fallida revierte únicamente su suboperación y deja el USDC pendiente. Una aportación parcial puede dejar un remanente. Los tokens LP se envían al destinatario configurado al desplegar el adaptador. Su control y política de retiro requieren aprobación.

El precio puede alejarse del límite durante mucho tiempo. Los fondos pendientes pueden permanecer inmovilizados. Si se consume más AJOP por USDC que la referencia, podría faltar inventario para completar los reintentos. No existe una función de retiro de emergencia en el gestor. Antes de producción se deben definir el seguimiento de `pendingUsdc`, la política de reposición y los límites de ejecución. Los eventos `LiquidityQueued`, `LiquidityDeferred` y `LiquidityAdded` distinguen los estados. La compra no garantiza que la liquidez ya se haya aportado.

Referencia de despliegue del router [Uniswap V2](https://developers.uniswap.org/docs/protocols/v2/deployments). Dos RPC Base devolvieron el mismo hash de código y la misma fábrica para el router en una consulta de solo lectura. Esto no constituye una auditoría del protocolo.

## Presupuestos

El fondo admite propuestas de destinatario, importe y hash de descripción. Los votos proceden de puntos históricos de AJOP mediante ERC20Votes. Cada titular debe delegar antes de la instantánea. El contrato exige mayoría afirmativa, quórum y demora de ejecución. Solo puede transferir el importe aprobado si existe saldo. El voto se consume una sola vez por propuesta y dirección. Las propuestas concurrentes no reservan saldo y pueden fallar al ejecutarse si otra ya lo gastó.

El operador debe decidir demora de votación, duración, demora de ejecución y quórum en puntos básicos. Se expresan en bloques de Base. El quórum se calcula sobre suministro total, incluidos tokens bloqueados y no delegados. Una configuración demasiado alta impediría gastar el presupuesto. Definir cómo se publicarán las descripciones y se resolverán conflictos de interés. La gobernanza no puede acceder al tesoro permanente.

### Preparar solicitudes y votos sin firmar

`node scripts/prepare-ajop-budget-action.mjs INPUT.json` codifica una acción
para Base en un archivo JSON de entrada. No consulta la cadena, no firma ni
envía transacciones. Sustituye las direcciones de ejemplo por las verificadas
en el despliegue. Un ejemplo de solicitud tiene esta forma.

```json
{
  "action": "propose",
  "budgetVault": "0x1111111111111111111111111111111111111111",
  "recipient": "0x2222222222222222222222222222222222222222",
  "usdc": "12.345678",
  "description": "Presupuesto público de soporte, versión 1"
}
```

Publica y conserva el texto exacto de la solicitud por un canal acordado.
El resultado incluye su hash Keccak-256. Para votar, usa `action` igual a
`castVote`, `budgetVault`, `id` como cadena decimal positiva y `support` como
booleano. Para ejecutar, usa `action` igual a `execute`, `budgetVault` e `id`.
Antes de firmar, verifica en Base el contrato, destinatario, importe, hash,
estado de la propuesta y saldo. Los votos requieren delegación previa a la
instantánea. La ejecución requiere mayoría, quórum, demora cumplida y saldo.
La salida codificada no comprueba ninguna de estas condiciones por sí sola.

## Inventario y condiciones de lanzamiento

La fábrica exige 42,000,000,000,000 AJOP y 100 AJOP por USDC. El inventario de liquidez equivale a una cuarta parte del inventario de venta. Se descuenta del suministro fijo. Por ejemplo, si la venta utiliza 21 billones de AJOP, el adaptador necesita 5.25 billones adicionales, el 12.5% del suministro. Con 30% para hitos y 5% de equipo, queda 2.5% para otras asignaciones. Hay que decidir cómo financiar esa reserva de AJOP y reconciliar las asignaciones anteriores antes de aprobar el lanzamiento. No se crean tokens adicionales para cubrirla.

Para mantener proporciones exactas, la compra requiere un importe USDC divisible entre cuatro unidades mínimas y una cantidad AJOP exactamente equivalente al precio. La interfaz debe validar esta restricción antes de solicitar aprobación.

## Preparación sin firma

1. Compilar con npm run compile:ajop-launch. Los artefactos se guardan en out-solcjs/ajop-launch.
2. Preparar y revisar el despliegue de la fábrica. La fábrica crea un desplegador de token de un solo uso durante su construcción.
3. Definir el destinatario de los tokens LP y los parámetros de gobierno. Una vez exista la fábrica, crear un JSON con factory, lpRecipient, votingDelayBlocks, votingPeriodBlocks, executionDelayBlocks y quorumBps. Ejecutar node scripts/prepare-ajop-components.mjs RUTA_JSON para producir datos sin firma del adaptador y del fondo.
4. Verificar código, parámetros, roles y costes de ambos componentes. La configuración de lanzamiento debe referenciar sus direcciones confirmadas como liquidityManager y budgetVault.
5. Revisar suministro, inventario, hitos, dirección de equipo, permisos, precio, costes y política de devolución antes de preparar la llamada de lanzamiento. Los contratos candidatos no ofrecen redención.
6. Repetir revisión independiente y simulación completa con una configuración aprobada. La venta y los fondos reales requieren controles operativos y autorización específica de las transacciones.

## Riesgos y decisiones abiertas

El tesoro permanente no tiene ruta de recuperación. Una vez depositado USDC no puede destinarse a gastos ni redenciones. Una pausa de venta no recupera ese saldo. La provisión automática puede quedar pendiente si el mercado se separa del precio inicial. El control de LP, las asignaciones finales de AJOP, el quórum y los plazos todavía requieren decisión. El fondo de presupuesto depende de delegación de voto y disponibilidad de titulares; los votos delegados y los préstamos de tokens introducen riesgos de concentración. La revisión local y las pruebas no constituyen auditoría independiente.
## Simulación sin transacciones

`node scripts/quote-ajop-economic-terms.mjs 100` muestra las tres partidas. El segundo argumento opcional expresa una tasa hipotética de comisión en puntos básicos, por ejemplo `100 125` calcula 1.25 USDC sobre 100 USDC. Es solo una estimación y no modifica el reparto ni representa una comisión activa. El cálculo redondea hacia abajo a la unidad mínima de USDC. El importe bruto debe ser divisible entre cuatro unidades mínimas, como exige la candidata.

## Exact settlement lots / Lotes de liquidación exacta

Each tier cap must be a positive multiple of 400,000,000,000,000 AJOP base units (0.0004 AJOP). At 100 AJOP per USDC this corresponds to four USDC atomic units, allowing the 50/25/25 split without rounding. Purchases must also settle in exact lots. The factory and preparation script reject unaligned caps. Changes require recompilation and a fresh deployment estimate before any production signature.

Cada límite de tramo debe ser un múltiplo positivo de 400,000,000,000,000 unidades base de AJOP (0.0004 AJOP). A 100 AJOP por USDC equivale a cuatro unidades mínimas de USDC, lo que permite repartir 50/25/25 sin redondeo. Las compras también deben liquidarse en lotes exactos. La fábrica y el preparador rechazan límites incompatibles. Los cambios requieren recompilar y estimar de nuevo antes de firmar en producción.
