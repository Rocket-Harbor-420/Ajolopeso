# Ajolopeso · expediente ejecutivo de evaluación de AJOP

22 de diciembre de 2026. Creador y director José Roberto de la Vega Arvizu. Contacto institucional [correo del proyecto](mailto:harboristhelaw@outlook.com?subject=Evaluacion%20AJOP). [Sitio](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/) · [Ficha de identidad](ajop-public-identity.md) · [Código](https://github.com/Rocket-Harbor-420/Ajolopeso).

## Propuesta y producto

Ajolopeso desarrolla herramientas para vincular órdenes comerciales con transferencias de activos digitales. Su arquitectura separa la orden, la transferencia y la verificación del recibo para comprobar red, activo, destinatario, importe y confirmación. La entrega del pedido queda a cargo del comercio. El SDK, la API y las demostraciones sirven para evaluar integraciones. La recepción general de la API comercial se gestiona por separado del contrato de venta de AJOP.

AJOP es el token ERC-20 del proyecto en Base. Su venta directa y su mecanismo de presupuesto permiten evaluar la distribución progresiva y la participación de titulares en decisiones de gasto. La incorporación de mercados secundarios y la ampliación comercial son hitos futuros sujetos a operaciones y acuerdos específicos.

## Identidad y evidencia técnica

| Campo | Dato |
| --- | --- |
| Nombre y símbolo | Ajolopeso · AJOP |
| Red | Base Mainnet · 8453 · 18 decimales |
| Token | [0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B](https://basescan.org/address/0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B) |
| Código | [BaseScan, coincidencia exacta](https://basescan.org/address/0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B#code) · [Contratos vinculados](ajop-basescan-linked-verification-20261222.md) |
| Creación | [Transacción de lanzamiento](https://basescan.org/tx/0x82c90a392d59171c0e11293999219f9da1c5542509119e235454dcdc68afec60) |
| Venta | [Contrato de venta](https://basescan.org/address/0xf9F28aAD882114B4f33Dc45B250d74c20086d6F6) |
| Estado | [Lectura fechada](ajop-market-evidence-20261222.json) con código y estado coincidentes en dos RPC al mismo bloque. La finalidad declarada procede del proveedor principal. |
| Seguridad | Código verificable y pruebas del repositorio. No se afirma auditoría independiente. |

El máximo absoluto es 42 000 000 000 000 AJOP. En el bloque observado había 4 200 000 000 000 AJOP emitidos, incluidos 2 100 000 000 000 en la bóveda del equipo. La asignación inicial libre del operador fue de 2 100 000 000 000. Los 37 800 000 000 000 restantes se emiten mediante compras. La bóveda del equipo libera su asignación al completarse la emisión máxima. La oferta circulante requiere una metodología adicional.

## Distribución, gobierno y riesgos

La venta fija 100 AJOP por USDC en Base. Distribuye el USDC recibido en 50 % retenido sin retiro, 25 % al destinatario del equipo y 25 % al presupuesto sujeto a gobierno. La venta no crea un pool de liquidez ni ofrece una ruta especial de compras DAO. [Lectura finalizada de los contratos](ajop-base-components-finalized-20261222.json). El presupuesto exige votos y bloqueo de AJOP por 365 días, con siete días de votación, dos de demora y 1 % de cuórum. No hay recompensa por ese bloqueo.

En la lectura registrada la venta estaba abierta y el contador de USDC recibidos era cero. DEX Screener no devolvió pares indexados para el contrato en Base. El alcance de esa consulta no abarca todos los mercados. La capitalización de USD 240 000 comunicada por el equipo sigue sin corroboración. Los USD 210 000 mencionados por el operador se refieren a sus oficinas y no acreditan un FDV del token ni un respaldo contractual. El precio de venta implica un valor totalmente diluido teórico de 420 000 millones de USDC, sin representar un precio de mercado. No se garantizan liquidez, precio, rendimiento ni listado.

El [historial de eventos contrastado](ajop-transfer-history-20261222.json) cubre los bloques finalizados 73655947 a 73679174. Dos proveedores de registros coinciden en dos emisiones iniciales y cero transferencias entre direcciones no nulas o quemas. Base y Tenderly confirman la finalidad y el hash del bloque límite. Los eventos no prueban por sí solos ventas ni precios. Para repetir la consulta con Node 20 o posterior, ejecuta `node tools/ajop-market-monitor/check-transfer-history.mjs 73655947 73679174` desde la raíz. El comando es de solo lectura y falla si las fuentes discrepan.

## Plan comercial y de integración

El equipo propone evaluar pagos para comercios e integraciones de verificación con socios de México y Latinoamérica. La siguiente etapa comercial consiste en demostraciones con integradores y pilotos de conciliación con criterios de aceptación acordados. La siguiente etapa de mercado requiere determinar inventario, custodia, jurisdicciones, condiciones de negociación y costes antes de aportar liquidez. Cualquier proveedor debe documentar sus fondos y operaciones.

La integración técnica de un exchange debe verificar red, contrato, decimales, confirmaciones, depósitos, retiros y controles de pausa. Se recomienda probar un depósito y retiro autorizados antes de habilitar el mercado. No se han acreditado pares de negociación ni acuerdos de listado.

## Material y contacto

La [ficha de revisión jurídica](ajop-legal-intake-20261222.md) identifica preguntas para el modelo desplegado y datos pendientes del operador. No constituye un dictamen ni acredita autorización regulatoria.

Para la integración técnica, el [verificador de depósitos AJOP](../../tools/ajop-exchange-deposit/README.md) permite contrastar eventos ERC-20 finalizados en dos orígenes RPC. Rechaza emisiones iniciales y no aplica abonos. El exchange debe validar la asignación de direcciones y mantener su propio registro de deduplicación. La prueba pública incluida es un caso negativo de emisión, no un depósito de cliente.

- [Whitepaper](../whitepaper-es.md) · [PDF ES](../whitepaper-es.pdf) · [PDF EN](../whitepaper-en.pdf) · [Tokenomics](../tokenomics-es.md) · [English whitepaper](../whitepaper-en.md)
- [Arquitectura del token](../../src/tokens/AjolopesoProgressive.sol) · [Venta](../../src/sales/BaseUsdcAjopProgressiveSale.sol) · [Distribución de cobros](../../src/launch/AjopDirectProceedsVault.sol) · [Gobierno](../../src/launch/AjopStakedBudgetVault.sol)
- [Hoja de ruta](../roadmap.md) · [Demostración](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/demos/testnet-payment.html) · [Logotipo](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/brand/ajolopeso-cmc-200.png)
- [Página institucional para exchanges](https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/exchanges.html) · [Actualizaciones del creador](https://x.com/GodHarborx)

Para incidencias técnicas, escribir al contacto institucional con red, identificador público de transacción y descripción del problema. Evitar claves, frases de recuperación y datos personales en canales públicos. La documentación societaria, la revisión jurídica, el contacto de incidentes de guardia y los acuerdos de custodia se proporcionarán cuando el operador los confirme por un canal apropiado.

## Preparación por plataforma

| Plataforma | Vía y estado | Próxima acción |
| --- | --- | --- |
| Bitso | [Sitio oficial](https://bitso.com/). Consulta de evaluación enviada a coins@bitso.com. El canal aparece en una [publicación histórica](https://medium.com/@andre_danila_bitso/como-%C3%A9-a-listagem-de-criptomoedas-novas-6605f853acb0). Vigencia no confirmada. | Revisar respuesta el 28 de diciembre. Sin listado aprobado. |
| Coinbase | [Formulario oficial](https://www.coinbase.com/listings/apply). Consulta de elegibilidad previa con Sonar. Los [criterios de revisión](https://www.coinbase.com/issuers/listing) incluyen ventas iniciales, utilidad y privilegios. | Aclarar encaje del modelo de venta. El operador confirma entidad, datos requeridos y acuerdo antes de firmar. |
| Binance | [Guía oficial](https://www.binance.com/en-GB/support/faq/how-to-get-your-coin-listed-on-binance-com-053e4bdc48364343b863d1833618d8ba). Solicita intervención del fundador o CEO. | Operador completa KYC y revisa NDA en el portal. |
| Bybit | [Formulario oficial](https://www.bybit.com/en/trade/spot/listing-apply). Consulta de elegibilidad enviada. | Confirmar cómo informar FDV sin mercado observado y completar los campos restantes. |
| Kraken | [Portal](https://www.kraken.com/listings/apply). Registro iniciado. | Operador configura su acceso desde el correo legítimo recibido. |
| OKX | [Portal](https://www.okx.com/token-listing-apply). Solicitud previa en revisión. | Atender observaciones del hilo existente y actualizar datos cuando lo soliciten. |
| Bitget | [Portal](https://www.bitget.com/launchhub/application-for-listing). Borrador pendiente. | Confirmar correo de dominio del proyecto y datos del representante. |
| Gate | [Portal](https://www.gate.com/listrequest). Consulta previa enviada. [Campos verificados](gate-ajop-listing-dossier-20261222.md) del perfil empresarial. | Confirmar razón social, domicilio registrado, representante y correo del remitente antes de presentar. |
| KuCoin | [Guía oficial](https://www.kucoin.com/support/26125293810713). AssetsHub requiere cuenta y documentación adicional. | Revisar disponibilidad de documentación societaria, dictamen, NDA, revisión técnica y KYC de tres miembros. |
| CoinMarketCap | [Criterios](https://support.coinmarketcap.com/hc/en-us/articles/360043659351-Listings-Criteria). Solicitud gratuita 1487316. | Seguir la revisión y usar el formulario oficial para cambios que lo requieran. Un listado con datos de mercado exige negociación en un exchange integrado. |
| CoinGecko | [Guía](https://support.coingecko.com/articles/9489827481-how-to-list-a-new-cryptocurrency-on-coingecko). Ticket 33404 de soporte. | El listado activo exige mercado negociable rastreado. Revisar categoría con acceso autorizado al portal. |

## Presupuesto y financiación

No se han autorizado tarifas ni compromisos de liquidez. Coinbase publica que no cobra tarifas de solicitud o listado al emisor. Para las demás plataformas, solicitar condiciones oficiales cuando corresponda. El coste de integrar custodia, operar un mercado y cubrir obligaciones legales depende del alcance acordado. La estimación requiere cotizaciones y una decisión del operador. Las consultas de financiación con el fondo de Base, Gate Ventures y OKX Ventures son independientes de las solicitudes de listado. No se registran como ingresos hasta una liquidación externa conciliada.
