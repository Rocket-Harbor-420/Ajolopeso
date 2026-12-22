# Paquete histórico para revisión legal y fiscal de Ajolopeso (México)

Este documento describe un diseño anterior de AXO y redención en pesos. Para el contrato AJOP desplegado en Base, consulte la [ficha jurídica actualizada](launch/ajop-legal-intake-20261222.md). Ninguno de estos documentos constituye un dictamen.

**Estado: preguntas de alcance para asesoría mexicana; no es dictamen ni conclusión de cumplimiento.**

## Modelo que debe analizarse

Ajolopeso contempla un ERC-20 transferible con objetivo MXN $1, emisión y quema administradas por una reserva de USDT0, redención a MXN equivalente, ventas mediante un paquete de MXN $2, una comisión de MXN $0.25 equivalente para el operador, una tesorería de proyecto y un DEX permissionless de Uniswap. La interfaz es no custodial en su diseño actual, pero la reserva, la emisión, las redenciones, el frontend, las tesorerías y la promoción tienen responsables identificables. No hay oferta ni operación habilitada.

## Cuestiones que requieren respuesta escrita antes de captar, vender o habilitar pagos

| Tema | Pregunta para el especialista | Evidencia de aceptación |
|---|---|---|
| Clasificación de AJOP | ¿La obligación de redención, referencia a MXN, transferencia y aceptación por comercios ubica el producto en una categoría regulada? ¿Qué derechos tiene legalmente el titular frente al emisor y qué ocurre en insolvencia? | Memorando que califique AJOP y la relación emisor/tenedor bajo los hechos y contratos reales |
| IFPE y fondos de pago electrónico | ¿La emisión, administración, redención o transmisión habitual y profesional para el público activa los artículos 22–29 de la Ley Fintech? ¿La estructura propuesta requiere autorización como IFPE u otra entidad, socio regulado o cambio de modelo? | Conclusión sobre entidad, licencia, actividades permitidas y condición previa de inicio |
| Activos virtuales y Banco de México | ¿Qué actividades de Ajolopeso, el DEX, la app, los comercios o terceros se sujetan a los artículos 30–34 de la Ley Fintech y a la Circular 4/2019? ¿Se requiere autorización, intermediario o restricción de participación? | Mapa de participantes/actividades y autorizaciones aplicables; disclosures aprobados |
| PLD/FT y Ley antilavado | Bajo el artículo 17, fracción XVI, de la LFPIORPI vigente, ¿la venta, intercambio, frontend, operación de tesorería o provisión de medios para transferir/custodiar activos virtuales constituye Actividad Vulnerable? ¿Quién sería sujeto obligado, incluso si el contrato o DEX es permissionless? | Determinación por entidad y servicio; alta/registro, identificación, beneficiario controlador, expedientes, avisos, retención y controles que correspondan |
| Umbrales y operación | Si aplica el artículo 17, fracción XVI, ¿cómo se calculan el umbral de aviso por operación de 210 UMA, el umbral de contraprestación de 4 UMA, las acumulaciones durante seis meses y las obligaciones modificadas en 2025? | Matriz firmada de umbrales, agregación, monitoreo, reportes, fechas de entrada en vigor y reglas secundarias aplicables |
| AXO, oferta y publicidad | ¿Cómo se clasifica la venta pública de AXO, la asignación al operador, su vesting, cualquier lenguaje de apreciación/retorno y la promoción como “inversión”? ¿Hay oferta de valores u otra oferta regulada? | Dictamen de clasificación de AXO, canales permitidos, restricciones de distribución y textos de marketing autorizados |
| Consumidor, contratos y redenciones | ¿Qué información precontractual, términos de servicio, reembolso, soporte, resolución de quejas, límites de redención y publicidad son obligatorios? ¿Cómo se presenta el objetivo de MXN $1 sin prometer paridad o solvencia? | Contratos y avisos revisados; procedimiento de reclamaciones y redención operable |
| Reserva, custodia e insolvencia | ¿Cómo separar jurídicamente USDT0 destinado a redención del patrimonio del operador? ¿Qué mecanismo de custodia, segregación, conciliación, beneficiario y divulgación de riesgo es exigible? | Política de reserva/custodia y análisis de insolvencia aprobados por asesoría independiente |
| Fiscal y contable | ¿Cuándo se reconoce ingreso por el paquete, la parte del operador, AXO, reservas y redenciones? ¿Qué tratamiento tienen IVA, ISR, costos, ganancias/pérdidas, operaciones con activos digitales y partes relacionadas? | Memorando fiscal/contable con ejemplos de asientos, comprobantes, declaraciones y entidad responsable |
| Privacidad y datos personales | Si se exige KYC, ¿qué datos se recaban, base de tratamiento, avisos, retención, seguridad, derechos ARCO, transferencias internacionales y respuesta a incidentes aplican? | Aviso de privacidad, inventario de datos, retención y controles aprobados |
| Gobierno corporativo y conflictos | ¿Qué entidad es emisora, quién administra cada tesorería, cómo se revelan los pagos al operador, qué controles de multisig/timelock y deberes aplican? | Estructura corporativa, poderes, conflictos y controles documentados |

## Fuentes oficiales a entregar al asesor

- [Ley para Regular las Instituciones de Tecnología Financiera (LRITF)](https://www.diputados.gob.mx/LeyesBiblio/pdf/LRITF.pdf), texto consolidado de Cámara de Diputados; revisar en particular artículos 22–35 y 88 según el rol de cada participante.
- [Circular 4/2019 del Banco de México](https://www.banxico.org.mx/marco-normativo/normativa-emitida-por-el-banco-de-mexico/circular-4-2019/circular-4-2019.html), disposiciones para instituciones de crédito e ITF sobre operaciones con activos virtuales.
- [Ley Federal para la Prevención e Identificación de Operaciones con Recursos de Procedencia Ilícita (LFPIORPI)](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPIORPI.pdf), última reforma señalada en el propio documento: 16 de julio de 2025; revisar artículo 17, fracción XVI, artículo 18 y transitorios de la reforma.
- [Ley del Mercado de Valores](https://www.diputados.gob.mx/LeyesBiblio/pdf/LMV.pdf), en particular artículos 7–9 para analizar oferta e intermediación si la estructura o promoción de AXO presenta características de valor.

## Puerta de salida

La revisión queda cerrada solo cuando un abogado mexicano con experiencia financiera y un contador fiscal entreguen opiniones escritas que analicen **el flujo exacto de fondos y tokens, la entidad operadora, frontend/DEX, público y canales de promoción**. El documento debe listar autorizaciones/altas requeridas, obligaciones, límites, textos de riesgo aprobados, estructura de reserva y tratamiento fiscal. Una respuesta basada solo en el nombre “stablecoin”, en que los contratos sean permissionless o en que Ajolopeso no custodie las llaves no cierra estas preguntas.

Hasta entonces: no emitir a usuarios, no vender AXO/AJOP, no aceptar MXN o activos de usuarios, no habilitar redenciones públicas ni promover el DEX como producto financiero.
