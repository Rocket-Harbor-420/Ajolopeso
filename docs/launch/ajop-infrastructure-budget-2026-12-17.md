# Estimación de infraestructura AJOP en Base

Fecha de elaboración 17 de diciembre de 2026. Responsable técnico AJOLOPESO.
Estado de revisión interno. Esta ficha no autoriza un despliegue.

## Alcance

El estimador calcula en modo de solo lectura tres creaciones consecutivas desde
una misma cuenta. Incluye fábrica, gestor de liquidez y bóveda de presupuesto.
Usa el mayor coste observado entre dos orígenes RPC para cada creación y suma
los importes en wei. Las direcciones previstas dependen del nonce y pueden cambiar.
Dos orígenes distintos no acreditan por sí solos independencia de proveedores.

La estimación excluye la llamada `launch`, sus despliegues internos, activación
de venta, verificación y operación posterior. No representa el presupuesto
completo ni garantiza el coste futuro. Las tarifas y los nonces deben volver a
comprobarse antes de preparar cualquier firma.

## Ejecución

Tras `npm run compile:ajop-launch`, configurar las variables de entorno
`BASE_MAINNET_RPC_URL` y `BASE_MAINNET_RPC_FALLBACK_URL` con dos endpoints
HTTPS distintos. Ejecutar `node scripts/quote-ajop-infrastructure.mjs CONFIG.json`.
El archivo JSON contiene las direcciones públicas `operator`, `deployer` y
`lpRecipient`, y los enteros decimales como cadenas `votingDelayBlocks`,
`votingPeriodBlocks`, `executionDelayBlocks` y `quorumBps`.
Los valores son escenarios hasta que el operador apruebe las funciones y los
parámetros. No incluir claves ni credenciales en el archivo.

El programa no firma, no transmite y no modifica la cadena. La salida indica
los bloques consultados, los componentes del cálculo y el vencimiento de cada
observación. Los parámetros de gobernanza del ejemplo de prueba son artificiales.

## Distribución de cobros

El contrato conserva el 50% de USDC en la bóveda sin vía de retiro, destina
el 25% a liquidez automática y el 25% a presupuesto sujeto a propuestas y votos.
La provisión automática intenta utilizar el AJOP disponible dentro de los
límites del gestor. Si falla, el USDC queda pendiente para reintento y la compra
puede completarse. El importe pendiente puede requerir reposición de AJOP.
Los votos requieren delegación previa y están sujetos al quórum y los plazos
configurados. El reparto se calcula sobre el importe bruto recibido. Las
comisiones aplicables de red o de terceros deben presupuestarse por separado.

## Siguiente revisión

Completar la estimación de la llamada de lanzamiento con la configuración
aprobada, comprobar los límites de gas de Base, verificar los roles distintos
cuando proceda y obtener una decisión del operador sobre el coste completo.
No se han enviado transacciones con este estimador.
