# AJOP en Base · información para revisión jurídica

Fecha 22 de diciembre de 2026. Responsable del proyecto José Roberto de la Vega Arvizu. Estado pendiente de revisión profesional. Este documento identifica hechos técnicos y preguntas. No acredita una autorización regulatoria ni constituye un dictamen.

## Modelo que debe examinarse

- Token ERC-20 AJOP en Base, cadena 8453, contrato [0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B](https://basescan.org/address/0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B). Máximo 42 billones de unidades. Emisión inicial 4,2 billones, repartida por igual entre el destinatario del operador y la bóveda del equipo. El 90 % restante se emite mediante compras.
- La [venta](../../src/sales/BaseUsdcAjopProgressiveSale.sol) intercambia USDC de Base por AJOP a razón de 100 AJOP por USDC. El comprador recibe tokens al completarse la operación. No se ha identificado una función de redención por USDC en estos contratos.
- El [contrato de distribución de cobros](../../src/launch/AjopDirectProceedsVault.sol) retiene el 50 % sin función de retiro, envía el 25 % al destinatario del equipo y el 25 % a la bóveda de presupuesto. La retención no es una reserva de redención ni acredita capitalización de mercado.
- La [bóveda de presupuesto](../../src/launch/AjopStakedBudgetVault.sol) permite propuestas, votación con poder delegado al bloque anterior a la propuesta y bloqueo de AJOP durante 365 días. La ejecución exige umbral de bloqueo, mayoría, cuórum y demora. El principal bloqueado puede recuperarse al vencimiento. El código no paga recompensas por bloquear.
- La [bóveda del equipo](../../src/vesting/AjopTeamDistributionVault.sol) libera su asignación al beneficiario fijo cuando se alcanza la emisión máxima. Deben confirmarse identidad y control efectivo de los beneficiarios y de las cuentas administradoras.
- El [corte de estado](ajop-market-evidence-20261222.json) y el [historial de eventos](ajop-transfer-history-20261222.json) documentan el estado observado. La venta registrada no había recibido USDC al corte. No se acreditan mercados secundarios, liquidez comercial ni ingresos externos mediante ese corte.

## Preguntas para el asesor mexicano

| Tema | Pregunta sobre el modelo actual | Entregable solicitado |
| --- | --- | --- |
| Emisión y oferta | ¿Los derechos y la promoción de AJOP pueden constituir valores u otra oferta regulada? ¿Qué cambia si se vende al público en México o en el extranjero? | Opinión de clasificación, canales permitidos y trámites o restricciones aplicables, con referencia a la LMV. |
| Servicios y pagos | ¿La venta directa, la interfaz, el SDK y la conciliación configuran actividades sujetas a autorización? ¿Quién recibe y controla fondos en cada flujo? | Mapa por entidad y actividad, análisis de LRITF y requisitos concretos antes de operar. |
| Prevención de lavado | ¿La operación habitual y profesional o la provisión de medios para transferir activos encuadra en el artículo 17, fracción XVI, de la LFPIORPI? ¿Cómo se aplican identificación, avisos, acumulación y reglas vigentes? | Determinación de sujetos, altas, procedimientos y fechas aplicables. |
| Gobierno y conflictos | ¿Cómo deben revelarse el reparto de cobros, el voto delegado, la concentración inicial y la liberación del equipo? ¿Qué derechos adquiere el comprador? | Texto de divulgación y responsabilidades por titular, vendedor y administradores. |
| Custodia y contabilidad | ¿Qué tratamiento jurídico y fiscal corresponde a la retención irreversible, las transferencias al equipo y los desembolsos de gobierno? | Criterios contables y fiscales, documentación y tratamiento en caso de incidentes. |
| Consumidor y privacidad | ¿Qué información, reclamaciones, tratamiento de datos y límites de promoción corresponden a cada canal y jurisdicción? | Términos, avisos y procedimientos revisados. |

## Fuentes para contrastar

- [LRITF, texto de Cámara de Diputados](https://www.diputados.gob.mx/LeyesBiblio/pdf/LRITF.pdf), especialmente artículos 22 y 30 a 32 según el sujeto y la actividad.
- [LFPIORPI, texto de Cámara de Diputados](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPIORPI.pdf), artículo 17 fracción XVI y artículo 18. Confirmar reglas secundarias y disposiciones transitorias.
- [Ley del Mercado de Valores](https://www.diputados.gob.mx/LeyesBiblio/pdf/LMV.pdf), artículos 7 y 8 según la clasificación y forma de oferta.
- [Circular 4/2019 de Banco de México](https://www.banxico.org.mx/marco-normativo/normativa-emitida-por-el-banco-de-mexico/circular-4-2019/circular-4-2019.html), dirigida a instituciones de crédito e instituciones de tecnología financiera. Confirmar su relevancia según el participante.

## Datos que debe confirmar el operador

Identidad jurídica y domicilio de cada responsable, control de las direcciones, países de oferta, derechos contractuales ofrecidos, funcionamiento real de las interfaces y medidas de atención al consumidor. La dirección que recibió la asignación inicial y la dirección propietaria de la venta son distintas en el corte publicado. Su control y relación jurídica requieren confirmación del operador.

La documentación de AXO y redención en pesos corresponde a un diseño anterior. No debe usarse como descripción del AJOP desplegado ni como autorización para ofrecerlo. La revisión profesional debe cubrir el flujo actual y las jurisdicciones donde se proponga operar.
