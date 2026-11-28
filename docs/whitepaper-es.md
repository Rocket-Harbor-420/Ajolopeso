# Ajolopeso — Hoja blanca

**Versión 0.3 · 25 de octubre de 2026 · Borrador público de producto**  
**Estado:** diseño y prototipo; no es una oferta de inversión ni de venta de tokens.

## Resumen

Ajolopeso propone una experiencia sencilla para que personas y comercios acepten y envíen pagos desde una cartera web autocustodiada y un componente insertable en sitios existentes. La demo se dirige ahora a Arbitrum Sepolia: el comprador autoriza desde su cartera; el comercio verifica la transacción contra un pedido propio; la interfaz no declara pagado un pedido por el solo hecho de recibir un hash.

El alcance incluye una cartera PWA, un SDK web de comercio, un verificador de recibos y un formato de intención offline transportable por QR/NFC. El modo offline registra una autorización firmada pendiente; no equivale a dinero liquidado. El objetivo de largo plazo para AJOP es representar MXN $1; el prototipo local modela una etapa inicial con mUSDT0 simulado, pero no hay reserva financiada, redenciones disponibles, ventas abiertas ni contratos desplegados.

## Problema y enfoque

Integrar pagos digitales suele obligar a una web a crear una cartera, un flujo de autorización y lógica de conciliación propios. Ajolopeso separa responsabilidades: la cartera del usuario firma; el comercio define el pedido y conserva la autoridad sobre su estado; el contrato ERC-20 mueve unidades; una verificación independiente confirma el recibo antes de entregar bienes o servicios.

El producto prioriza código insertable, formatos documentados y una salida clara cuando no hay conexión. No promete que las transferencias sean gratuitas, irreversibles en todos los sentidos comerciales, ni utilizables sin internet para liquidación final.

## Producto

1. **Cartera PWA:** interfaz web autocustodiada para gestionar cuentas EVM. La versión disponible es experimental y no ha recibido auditoría independiente.
2. **SDK de comercio:** elemento web para iniciar una transferencia ERC-20. El widget no solicita frases semilla ni claves privadas.
3. **Verificador del comercio:** verifica cadena, recibo exitoso, contrato, monto, destinatario, evento `Transfer`, vencimiento, confirmaciones y reutilización de hashes, usando datos de pedido de un servidor confiable.
4. **Intención offline:** una firma EIP-712 puede transportarse entre dispositivos; al volver la conexión, un servidor recupera al firmante, la coteja con el pedido y reclama el nonce de forma atómica. Luego debe comprobarse la transferencia real en cadena.
5. **AJOP y AXO:** AJOP es un token con emisión controlada por el contrato de reserva y quema al redimir. AXO es un token de ecosistema con suministro máximo y vesting opcional. El modelo aún no se ha desplegado ni auditado.

## Modelo comercial por validar

La cartera y el SDK se plantean como componentes abiertos; el SDK se publica bajo MIT. Una hipótesis a validar con comercios es ofrecer un servicio alojado de conciliación/monitorización de pedidos y soporte de integración con precio comercial definido después de entrevistas y pilotos. No hay planes activos, tarifa transaccional publicada, servicio alojado, clientes pagadores ni ingreso actual. El hecho de que AJOP pueda transferirse entre usuarios no genera por sí solo ingresos para la startup.

## Diseño económico propuesto

AJOP apunta a MXN $1. Para emitir 1 AJOP, el modelo exige un activo de reserva de seis decimales con valor MXN equivalente a $1.20. La implementación productiva contemplada es USDT0 en Arbitrum One; en testnet se usa mUSDT0 sin valor y un feed manual. La parte adicional de $0.20 forma un colchón y no aumenta el valor redimible. Una redención de 1 AJOP pretende entregar activo equivalente a MXN $1 según el feed. Esto no garantiza cotización de mercado ni redención si faltan liquidez, acceso o infraestructura.

El paquete propuesto de MXN $2 combina MXN $1.20 equivalentes en reserva y 1 AXO con precio del paquete de MXN $0.80. Del componente AXO, MXN $0.25 equivalentes van al operador y MXN $0.55 al proyecto, divididos en partes iguales entre tesorería de liquidez y desarrollo. Ninguna de esas tesorerías es reserva. El contrato convierte importes usando un feed MXN/activo de ocho decimales. Consultar [`tokenomics-es.md`](tokenomics-es.md) para montos, redondeo, vesting y riesgos.

AXO puede ser entregado inmediatamente o quedar bloqueado voluntariamente por 3, 6 o 12 meses, sin multiplicador ni rendimiento monetario. AXO no se contabiliza como respaldo de AJOP. Una fase futura puede evaluar colateral cripto independiente y permitir que AXO aporte una parte limitada, únicamente con controles contra una caída correlacionada.

USDT0 es un activo interoperable respaldado por USD₮, con riesgo de emisor, custodia, interoperabilidad y LayerZero. Esta etapa es híbrida y centralizada; no garantiza paridad. Una desviación del activo, movimientos USD/MXN, oráculo incorrecto, falta de liquidez, fallos de contrato o restricciones legales pueden interrumpir la redención. El modelo es una propuesta técnica, no una oferta de compra.

La PWA prototipo consulta Uniswap v3 en Arbitrum Sepolia. Solo prepara un swap de prueba si hay pool y la estimación de impacto para MXN $100 equivalentes no excede 1%. Una reserva de redención no financia el pool; el DEX de producción requiere capital independiente y no se encuentra abierto.

## Arquitectura y liquidación

En línea, el comercio crea un pedido en su servidor, fija contrato, red, destinatario y monto, y presenta el resumen al usuario. La cartera firma y transmite una transferencia ERC-20. El comercio verifica el recibo en la red y actualiza su pedido mediante su propia base de datos. Una transacción enviada o una firma no es suficiente para marcarlo pagado.

Sin conexión, el usuario firma una intención que incluye pagador, destinatario, monto, nonce de pedido, vencimiento y hash del pedido. El receptor conserva el paquete como `pending`. Al reconectar, el servidor compara cada campo con su pedido, recupera la firma y bloquea la reutilización del nonce mediante almacenamiento durable y atómico. La intención no reserva saldo ni impide que el usuario gaste fondos en otra parte. El pedido se liquida solamente cuando se confirma una transferencia en cadena.

## Gobierno y uso de fondos

El contrato de reserva no incluye función de retiro de colateral. La emisión inicia cerrada; `SALE_ADMIN_ROLE` puede habilitarla y un guardián independiente puede pausarla de inmediato, sin permiso para reabrirla. Un salto de feed superior a 10% bloquea operaciones hasta que gobernanza acepte el valor después de revisión. En producción, gobernanza debe ser un timelock con demora publicada. Ese botón detiene emisión, pero no puede detener transacciones enviadas directamente a Uniswap fuera de la app. Antes de desplegar también deben definirse y asegurarse las tesorerías, feed y activo, además de publicar conciliación, conflictos de interés y reportes.

La financiación externa se destinaría, de acuerdo con presupuesto y cotizaciones que faltan, a auditoría de contratos y cartera, asesoría legal y fiscal mexicana, pruebas de integración, pilotos con comercios, infraestructura y soporte. La preparación de candidaturas se inicia en paralelo con la integración; el monto se calculará a partir de cotizaciones, equipo real, hitos y runway, no se inventará. Al corte de esta hoja, no se ha enviado ninguna candidatura y no hay inversión, ventas ni ingresos confirmados. El pipeline vigente, con fechas, términos y elegibilidad revalidados al 3 de octubre, está en [`funding-pipeline-2026-10.md`](funding-pipeline-2026-10.md); la revisión previa de preparación permanece en [`funding-readiness-2026-10.md`](funding-readiness-2026-10.md). Ninguna oportunidad equivale a compromiso ni ingreso.

## Ruta de lanzamiento

1. **Prototipo local — suite técnica local aprobada, no desplegado ni auditado:** token AJOP, reserva genérica, AXO con tope y vesting; no se ofrece ni despliega.
2. **Testnet integrado:** seleccionar mocks o activos de prueba, usar solo Arbitrum Sepolia, conectar el oráculo simulado, ejercitar emisión/redención/paquetes y publicar el código de prueba con sus límites.
3. **Seguridad y marco operativo:** pruebas completas, auditoría independiente, revisión de wallet, respuesta a incidentes, privacidad, soporte y opinión legal/fiscal mexicana.
4. **Pilotos limitados:** comercios participantes, límites de operación, métricas de uso y proceso de reembolso/disputa; no vender AJOP como inversión.
5. **Decisión de lanzamiento:** solo después de cerrar hallazgos críticos, publicar multisig y reglas de tesorería, documentar costos, obtener el visto bueno legal y aprobar una decisión explícita de mainnet.
6. **Despliegue de producción y expansión:** despliegue verificado, monitoreo, versiones fijadas, copias independientes de la documentación y revisión continua.

La progresión y sus criterios están detallados en [`roadmap.md`](roadmap.md).

## Riesgos y límites

- **Contrato y wallet:** errores de código, dependencias, claves, dispositivos o interfaces pueden causar pérdida de activos.
- **Doble gasto offline:** la firma transportada no reserva fondos ni confirma saldo; el comercio asume riesgo si entrega antes de la liquidación.
- **Red y RPC:** reorganizaciones, caídas de proveedor, censura, comisiones y dependencia de Arbitrum afectan disponibilidad y tiempos.
- **Reserva y paridad:** USDT0 puede desviarse o fallar por riesgos de emisor e interoperabilidad; el tipo de cambio, feed o contrato puede fallar. La cobertura nominal de 120% no asegura precio de mercado ni liquidez.
- **Liquidez y adopción:** AJOP puede no encontrar comercios o compradores; una cotización no garantiza compradores ni precio.
- **Gobernanza:** una tesorería concentrada, reglas imprecisas o conflictos de interés pueden dañar a la comunidad.
- **Legal y fiscal:** la clasificación y obligaciones dependen de la operación efectiva, promoción, custodia, distribución y jurisdicción; deben revisarse con especialistas mexicanos antes de operar o captar recursos.
- **Privacidad:** los movimientos públicos pueden vincular actividad entre sitios. El software debe minimizar datos personales y evitar exponer información del pedido en cadena.

## Estado verificable al 25 de octubre de 2026

- El Worker público sirve `/api/v1/health` y `/api/v1/project` en modo GET/HEAD de solo lectura. El API no recibe pedidos ni realiza pagos; el checkout hospedado no está desplegado.
- Los contratos de reserva, AXO y vesting están en prototipo local; no se han desplegado ni auditado y no existe una reserva financiada.
- solc 0.8.37 compiló las seis fuentes Solidity del prototipo; 23 pruebas Foundry pasaron localmente, incluidas dos pruebas fuzz de 256 ejecuciones cada una. También pasaron las pruebas actuales del servidor, SDK, preflight y PWA. Forge reporta advertencias de lint pendientes para timestamps y orden de eventos después de lecturas/llamadas externas. El detalle y alcance están en el [registro de validación](validation-report-2026-10-25.md). Son pruebas locales con mocks, no una auditoría ni una prueba de estabilidad económica.
- El preflight confirmó que el RPC público es Arbitrum Sepolia (421614), pero la dirección del operador no tiene ETH de prueba y no hay contratos AJOP/AXO desplegados, reserva, pool ni redenciones reales. No hubo transacciones de despliegue.
- La revisión legal/fiscal está pendiente. [`legal-review-questions-es.md`](legal-review-questions-es.md) organiza preguntas de clasificación, permisos, PLD/FT, oferta, impuestos, custodia y privacidad; no es un dictamen ni una conclusión de cumplimiento.
- La PWA y el SDK siguen siendo prototipos experimentales. La cartera puede transferir ERC-20 añadidos manualmente en Arbitrum Sepolia, pero AJOP no está desplegado ni disponible para pagos. No se ha probado el flujo completo contra contratos desplegados en testnet.
- La intención offline incluye módulos de recuperación/cotejo de firma; el comercio aún debe aportar su almacén atómico y verificación en cadena.
- No se afirma auditoría, adopción pagadora, inversión recibida ni ingreso.

## Contacto y fuentes

Producto y documentación: <https://ajolopeso.tiweedmaster.chatgpt.site/>.  
SDK experimental: <https://ajolopeso.tiweedmaster.chatgpt.site/sdk/>.  
Este texto describe el estado del proyecto, no es asesoría legal, fiscal ni financiera.
