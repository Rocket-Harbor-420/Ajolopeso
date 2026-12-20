# AJOP: conciliación de las rutas de lanzamiento

Revisión del 20 de diciembre de 2026 sobre `main` integrado en `007db29`. Ninguna de las rutas acredita un token desplegado ni una venta activa. Este documento no autoriza firmas ni gastos.

## Ruta que se recomienda continuar

El coordinador progresivo de `src/launch/AjopProgressiveLaunchCoordinator.sol` crea el token, venta, bóvedas y gestor. El diseño de `main` asigna 5 % libre al operador y 5 % a una bóveda de equipo que libera cuando se completa la venta del 90 %. El máximo absoluto es 42 000 000 000 000 AJOP. La venta comienza pausada. La compra en USDC nativo de Base y el adaptador opcional USDT son componentes separados. El adaptador requiere una ruta real verificada y el USDT puenteado exige revisión específica.

La propuesta alternativa de distribución directa con 5 % inicial y USDC/USDT directos se conserva en el historial de esta revisión. No incorpora la bóveda del 5 % de equipo de la ruta progresiva. No deben mezclarse sus direcciones, interfaces, estimaciones o instrucciones de firma con las del coordinador. Se recomienda mantener una sola ruta antes de publicar un contrato.

## Estimación del coordinador

Consulta de solo lectura a dos RPC Base el 20 de diciembre a las 09:48 UTC, bloques 72 848 680 y 72 848 681. El escenario utilizó 7 días de voto, 2 días de demora y 1 % de cuórum, pendientes de aprobación. La creación del coordinador, la llamada `launch` y la activación estimaron en conjunto **0.000188996942685242 ETH**, con márgenes y tarifas de referencia. La cotización expiró a las 09:53 UTC. El saldo observado de la dirección del coordinador fue 0.001289783737279621 ETH. Ese saldo no constituye autorización para gastarlo.

La creación se estimó en red. El gas de lanzamiento y activación procede de una simulación local de los mismos datos y bytecode. El importe excluye el adaptador USDT, inventario de liquidez, comisiones futuras y operación. Repetir la cotización antes de cualquier firma y simular cada paso cuando existan sus dependencias. La dirección prevista depende del nonce y no es una dirección desplegada.

## Decisiones y límites

- Las direcciones públicas de Base 1, 2 y 3 constan en `ajop-launch-decisions-2026-12-20.json`. Verificar su control y la autorización aplicable al firmar. El registro mantiene pendientes duración, demora y cuórum.
- A 100 AJOP por USDC, emparejar toda la parte de liquidez requeriría 9 450 000 000 000 AJOP existentes. No pueden acuñarse fuera del máximo. La asignación libre inicial de 2 100 000 000 000 no cubre ese inventario. El operador debe definir una fuente voluntaria y financiada o aprobar un cambio de diseño. La cola puede acumular USDC sin crear liquidez.
- La bóveda de tesoro de la ruta progresiva no ofrece retiro del 50 %. Confirmar que la inmovilización permanente responde a la intención económica del operador antes de abrir ventas. No equivale a capitalización garantizada.
- No se ha autorizado en este registro un límite de gas, ni se ha aprobado el escenario de gobierno o el origen del inventario LP. No existe aquí evidencia de firma, despliegue o mercado activo.

## Reproducción

Con dependencias instaladas y dos orígenes HTTPS Base distintos, ejecutar `node scripts/quote-ajop-progressive-launch.mjs docs/launch/ajop-coordinator-simulation-2026-12-20.json docs/launch/ajop-launch-decisions-2026-12-20.json`. El script comprueba coincidencia de bytecode y escenario y no firma ni transmite. Las referencias técnicas y los límites económicos están en `ajop-progressive-mint-review-2026-12-20.md` y `ajop-progressive-economic-scenario-2026-12-20.md`.


## Revalidación de gas a las 10:16 UTC

Código compilado desde `aa638f7e22c4f8eafe7af1cb0f70db9a6ae0d324`. Dos RPC de Base coincidieron en el bloque 72857110 y el nonce 9. El escenario de 7 días de voto, 2 días de demora y 1 % de cuórum sigue sin aprobación. Coste máximo estimado de creación, lanzamiento y activación juntos: 0.00018901706638502 ETH. Saldo observado: 0.001289783737279621 ETH. Vigencia hasta 2026-12-20T10:21:41.718Z. El coste de lanzamiento y activación procede de simulación local. La estimación excluye liquidez, compras, verificación y operación futura. Como referencia para decisión del operador se propone un tope de 0.00025 ETH solo para estas tres operaciones, sujeto a nueva cotización y aprobación expresa. No se firmó ni transmitió ninguna transacción. La dirección prevista del coordinador depende del nonce y no acredita un contrato AJOP desplegado.


## Paquete local de revisión de firma

Se preparó una transacción **sin firmar** para crear únicamente el coordinador desde el código `6352fe9720a9ad3382da89aa9db26df9af2796a6`. Hash de calldata `0x6f2b1636b1148e4936c578b38e0bcfd8bc281c5d01fb7cc364837e067054bca8`, nonce `0x9`, estimación máxima 0.000106245384715457 ETH, válida hasta 2026-12-20T10:24:20.549Z. La comprobación de solo lectura a las 10:20 UTC en dos RPC confirmó Base 8453, nonce pendiente coincidente, gas estimado dentro del límite y ausencia de código en la dirección prevista. No se autorizó gasto ni se firmó o transmitió. El archivo local `ajop-coordinator-unsigned-review-20261220.json` contiene la transacción. SHA-256 del archivo `389279c648e3fbd310029ae3136249d8931b909371c6facee8d7081872da9fd7`. El paquete separado `ajop-launch-conditional-review-20261220.json` contiene la llamada de lanzamiento del escenario de gobernanza pendiente y el selector de activación sin destino. El contrato AJOP aún no existe. Revalidar nonce, gas, saldo y bytecode antes de cualquier firma.


## Alternativa económica para financiar ambas partes del pool

Esta alternativa es un cálculo para decisión del operador. El contrato publicado en el código actual conserva el 90 % para compradores y exige financiar por separado el AJOP del gestor de liquidez. No se cambió ni desplegó el contrato.

Si se autorizara emitir AJOP adicional al gestor en proporción a cada compra, dentro del límite absoluto, se podrían asignar 5 % al operador, 5 % a la bóveda del equipo, 72 % a compradores y 18 % al gestor de liquidez. La relación de 100 AJOP por USDC para compradores se conserva. La asignación de 18 % se emitiría solo conforme se liquide cada compra y consumiría el límite de 42 000 000 000 000 AJOP. El 90 % restante tras las asignaciones iniciales se emitiría por compras, dividido entre compradores y liquidez.

Ejemplo hipotético de 100 USDC pagados al contrato. El comprador recibe 10 000 AJOP, el pool recibe 25 USDC y hasta 2 500 AJOP recién emitidos, el tesoro recibe 50 USDC y desarrollo recibe 25 USDC. La ejecución del pool depende de la ruta y del precio; requiere límites y tratamiento de fondos en espera.

Con venta completa, esta alternativa distribuiría 30 240 000 000 000 AJOP a compradores y 7 560 000 000 000 AJOP a liquidez, con 302 400 000 000 USDC de compras hipotéticas. El diseño actual requiere 9 450 000 000 000 AJOP de inventario separado si se venden los 37 800 000 000 000 AJOP previstos. Ninguna cifra es una previsión de ventas o capitalización.

El cambio afecta el reparto y la condición de liberación del equipo. Requiere aprobación expresa, implementación, pruebas y una nueva cotización antes de cualquier despliegue. La aritmética entera de ambos escenarios pasó tres pruebas locales independientes. No se ha autorizado una oferta ni un gasto.
