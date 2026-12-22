# AJOP · reparto directo en Base

## Estado

Candidato de código para revisión. Este cambio no modifica el coordinador anterior ni activa ventas. El coordinador nuevo necesita su propio despliegue y una firma del operador. La versión anterior conserva su dirección y sus reglas.

## Política aprobada

La base de cálculo es el USDC bruto recibido por cada compra. El contrato de venta comprueba el pago y entrega AJOP al comprador. El contrato de reparto conserva el 50 % sin función de retiro o actualización, transfiere el 25 % al presupuesto de proyectos y el 25 % a la cuenta del equipo designada al lanzar. El emisor de USDC mantiene sus propios controles sobre el activo.

El equipo administra posteriormente su parte en los exchanges que elija. No se crea un DEX ni se invoca un router. La asignación inicial de AJOP es 5 % libre, 5 % en bóveda y 90 % para emisión por compras, con máximo de 42 000 000 000 000 AJOP y tasa de diseño de 100 AJOP por USDC.

El presupuesto de proyectos se ejecuta desde la bóveda correspondiente según sus reglas de votación, saldo y bloqueo de AJOP. Los parámetros se suministran al lanzar. El escenario acordado es 7 días de votación, 2 días de demora, cuórum del 1 % y bloqueo de 365 días con multiplicador 4 sobre el equivalente del presupuesto a la tasa de diseño. La bóveda de proyectos puede pagar presupuestos aprobados. El 50 % permanente carece de vía de recuperación.

## Componentes

- `AjopDirectLaunchCoordinator` crea y vincula token, venta, presupuesto y reparto. Solo el operador puede lanzarlo una vez.
- `AjopDirectProceedsVault` conserva el 50 % y transfiere las otras dos partes en la misma transacción. Solo la venta vinculada puede solicitar el reparto.
- `teamProceedsRecipient` es la dirección USDC del equipo. Confirmar su dirección pública antes de firmar. Una antigua dirección para recibir posiciones LP no se convierte automáticamente en este destino.
- La venta inicia pausada. Su propietario puede habilitarla o pausarla. Los eventos `Purchased` y `Allocated` y los eventos ERC-20 permiten conciliar las operaciones.

## Compilación y verificación local

Desde la raíz de esta copia de trabajo, con dependencias instaladas:

```powershell
node scripts/compile-ajop-direct.mjs
node scripts/compile-ajop-direct.mjs --write
forge test --match-contract AjopDirectLaunchTest -vv
```

La opción `--write` guarda los artefactos en `out-solcjs/ajop-direct`. La compilación no firma ni transmite transacciones. Las pruebas usan un USDC simulado en un entorno local.

## Paso a producción

1. Revisar la versión, el bytecode, las direcciones de los cuatro roles y los parámetros de gobernanza. Confirmar la cuenta que recibirá el 25 % en USDC.
2. Preparar una cotización actual de gas y una transacción de creación del nuevo coordinador. El operador firma en su dispositivo. Verificar código, operador y desplegador auxiliar en Base tras la finalidad.
3. Preparar la llamada de lanzamiento para la dirección nueva, simular con los destinatarios finales y verificar el coste. La llamada crea los componentes y deja la venta pausada.
4. Verificar las direcciones y permisos creados antes de que el propietario habilite la venta. Conciliar una compra real autorizada mediante los eventos y transferencias.

El coordinador anterior no puede adoptar esta lógica. No usar con él la llamada `launch` de esta versión. Mantener su dirección y transacción en el historial. Un listado en un exchange requiere confirmación del propio exchange y se registra por separado.
