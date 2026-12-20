# Ajolopeso · operación de producción y estado del lanzamiento

Responsable del proyecto José Roberto de la Vega Arvizu. Actualización del 20 de diciembre de 2026.

## Rol vigente

El equipo actúa como desarrollo fullstack y DevOps de un proyecto activo en despliegue de producción. Mantiene contratos, pagos comerciales, infraestructura, seguridad, conciliación, soporte, financiación y recuperación del operador. La operación de cada componente cambia de estado cuando existe evidencia de su activación.

## Estado verificable

- Base Mainnet, chain ID 8453. El coordinador se creó en `0x163665C04D4355dB1424d480e19417a0Ac97f2AB` mediante [esta transacción](https://basescan.org/tx/0xcab34d37c5d33a8a5de9d27924bb270586b415d17be2da5b0b51c72d3ee783bf). Dos RPC confirmaron el recibo, la finalidad y la coincidencia del código y los roles en el bloque 73016707. El hash de bloque finalizado es `0xaeddbfc4f76f1922c6bd670a6aa672039803d9d7090c11d55540b3675ceb916b`.
- El desplegador auxiliar está en `0x732F7ad0840B6D3c0c8E7cd7A449ff46e4Bdc8Dc`. Crear el coordinador no acuña AJOP ni abre la venta.
- La configuración aprobada contempla 42 billones de AJOP, 10 % inicial con 5 % libre para Base 3 y 5 % en bóveda para Base 3, y 90 % mediante compras. Base 1 controla la venta y Base 2 recibe posiciones LP. La tasa candidata es 100 AJOP por USDC. El gobierno aprobado usa 7 días de votación, 2 de demora y 1 % de cuórum. La acuñación y apertura requieren transacciones posteriores.
- El equipo reportó USD 240,000 como capitalización de mercado. Falta una oferta circulante y un precio de mercado comprobables para calcularla. No se registra como financiación ni como capital recibido.
- La API comercial Base/USDC permanece pausada. La recepción general, el pago comercial conciliado, la recuperación independiente y el soporte operativo conservan sus controles de aceptación. La fuente del inventario AJOP para liquidez sigue pendiente.

La web bilingüe publicó este estado en la versión 633 de [Ajolopeso](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/), commit `cd65e3c648a16c643de58d305728c713d48d37e7`. Se comprobaron las portadas y las páginas de lanzamiento por HTTPS. La versión conserva la distinción entre coordinador, emisión y venta.

La evidencia pública de los dos proveedores se resume en [el registro de verificación](coordinator-finalized-20261220.json).

## Operación continua

Verificar finalidad, bytecode y roles tras cada despliegue. Registrar hashes y costes reales, vigilar alertas y mantener pausa y recuperación. Publicar cambios bilingües con evidencia de cada componente. Separar testnet, mainnet, operaciones internas e ingresos externos. La activación de venta y las transacciones comerciales requieren sus propios controles y firmas.

## English summary

The fullstack and DevOps team operates an active production deployment. The Base coordinator has a successful receipt and finalized code and role checks. Finality was confirmed by two Base providers at block 73016707. Token issuance and sale activation remain separate steps. The team reported a USD 240,000 market capitalization, which has not been independently established from circulating supply and market price. Commercial intake remains paused. The approved initial allocation is 10%, split equally between the operator and the team vault. See the Spanish details above for deployment evidence and operational dependencies.
