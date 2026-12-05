# Decisión de modelo para lanzamiento mainnet de AJOP

**Fecha:** 5 de diciembre de 2026
**Estado:** propuesta para decisión del operador; no es oferta, tokenomics aprobada ni autorización de despliegue.
**Objetivo:** elegir un modelo económico único antes de diseñar el contrato de producción, preparar una venta o solicitar cotizaciones vinculantes.

## Resumen de la decisión

El contrato de reserva que existe hoy y un AJOP cuyo precio se forme libremente en el mercado son productos distintos. No se debe desplegar el diseño actual y promoverlo como token especulativo, ni anunciar paridad/redención si no se mantiene la reserva que esas funciones requieren.

Para la tesis expresada por el operador —que la expectativa de uso y el interés de mercado pueden impulsar la adopción— la alternativa más coherente para estudiar es **B: token de mercado libre, con utilidad concreta, suministro y asignaciones transparentes, sin promesa de precio, reserva, recompra o redención**. Esa recomendación no habilita venta pública: antes faltan decisiones de términos, revisión legal/fiscal, código específico, auditoría independiente, operación de liquidez y presupuesto.

## Alternativas

| Tema | A. AJOP con reserva | B. AJOP de mercado libre |
|---|---|---|
| Diseño actual relacionado | `AjolopesoReserve.sol`: emisión contra activo de reserva, cobertura de 120%, oráculo de precio y redención | No existe como sistema listo. `Ajolopeso.sol` autoriza emisión a la reserva; requiere nuevo diseño de distribución/suministro o una arquitectura nueva |
| Fuente de valor económico | Calidad, liquidez y solvencia de la reserva, además de utilidad | Utilidad, adopción, oferta/demanda y confianza; la especulación puede influir, pero no garantiza precio ni compradores |
| Requisito operativo distintivo | Financiar y segregar reserva real; adquirir/aceptar el activo; feed de producción; probar emisión y redenciones | Política de emisión fija y auditable; distribución pública clara; mercado y liquidez con fondos declarados; no presentar soporte o precio como garantizados |
| Riesgo principal | Reserva insuficiente, activo/oráculo o redención no disponibles, descalce del objetivo MXN | Volatilidad extrema, mercado ilíquido, concentración o pérdida de confianza; compradores pueden perder todo |
| Situación de salida | Contrato y despliegue de demo usan mocks y testnet; falta el activo/oráculo real y el análisis operativo de reserva | Existe un candidato aislado de token fijo en `src/proposals/AjolopesoMarketTokenProposal.sol`; faltan términos, auditoría, venta, configuración de producción y revisión independiente |

## Candidato técnico local para B

Preparé `src/proposals/AjolopesoMarketTokenProposal.sol` como base para revisión técnica. El constructor fija el suministro en una sola ejecución, requiere que la suma de las asignaciones coincida con el saldo restante después de la parte del desarrollador, y no expone función administrativa ni función externa de acuñación. La asignación del desarrollador es parametrizable y se mantiene en un contrato de vesting no revocable con cliff de 365 días y liberación lineal hasta los 1,095 días. La cifra propuesta de 20% no está codificada como valor obligatorio.

Las pruebas en `test/AjolopesoMarketTokenProposal.t.sol` verifican suministro/asignaciones, exactitud de la suma, exclusión del beneficiario de la asignación pública, recipients duplicados, cliff, vesting completo, rechazo a terceros y que el beneficiario no libere dos veces. La copia local de trabajo pasó **47/47** (28 contratos existentes, 12 prototipos de venta testnet, 7 del candidato). También integré el candidato en un clon limpio del repositorio público basado en `main`=`f9649d4dc7f3504b3af7e231fcdc48ae9c046ff1`; allí la suite pasó **33/33** (26 contratos existentes y 7 del candidato). Las suites base difieren entre la copia local y `main`, por lo que sus conteos se informan por separado.

El candidato sigue siendo experimental: no tiene red objetivo ni script de despliegue, no crea el checkout, no implementa utilidad de producto, no valida las wallets multisig elegidas, no da liquidez y no constituye auditoría. Las asignaciones no desarrollador se entregan inmediatamente a las direcciones que se pasen al constructor, por lo que el despliegue dependería de direcciones ya creadas/controladas correctamente. No desplegar hasta revisar y aprobar esos supuestos, el modelo económico y las condiciones externas. La cotización solicitada a Cyberscope cubre el modelo anterior de reserva/oráculo y no se debe aplicar a este candidato sin una nueva cotización.

## Propuesta inicial de asignación para discutir

Para respetar la solicitud del operador de reservar una cantidad considerable al desarrollador, se propone como **punto de partida, no decisión aprobada**, asignar **20% del suministro total al operador/desarrollador** y someterlo a vesting transparente de 36 meses con cliff de 12 meses. Publicar desde el inicio el suministro total, todas las asignaciones, wallets receptoras, fechas y condiciones de desbloqueo. No acuñar ni asignar tokens a una wallet personal antes de decidir el emisor, la estructura de control y la revisión legal.

Como estructura ilustrativa que suma 100% y requiere aprobación/corrección antes de cualquier uso:

| Asignación propuesta | Porcentaje inicial | Tratamiento por definir |
|---|---:|---|
| Operador/desarrollador | 20% | Vesting de 36 meses, cliff de 12 meses; dirección y control divulgados |
| Tesorería de producto y desarrollo | 25% | Multisig recuperable por operador; desembolsos por hitos |
| Comunidad/adopción y uso del producto | 20% | Distribución con reglas públicas, sin prometer retornos |
| Liquidez inicial | 15% | Capital y contraparte identificados; política de retiro/lock y riesgos divulgados |
| Venta inicial | 15% | Precio o mecanismo de venta, límites, elegibilidad y uso de fondos por definir |
| Reserva para seguridad/operación | 5% | Multisig, uso restringido y política de liberación |
| **Total** | **100%** | El operador debe aprobar o sustituir todos los porcentajes antes de codificar |

Este reparto no determina valor monetario. La asignación de liquidez no es gasto de marketing ni financiación recibida: es capital sujeto a riesgo y debe contabilizarse aparte. Si una venta no se realiza, su asignación no se convierte en ingresos.

## Alcance de implementación una vez elegido el modelo

### Si se elige A

- Sustituir mocks por el activo de reserva, red y feeds de producción específicos.
- Revisar quién aporta capital a la reserva, cómo se custodia, cuál es el mecanismo de reposición y cómo se atienden las redenciones.
- Probar cobertura en escenarios de caída del activo, feed desactualizado, pausa, escasez de liquidez y recuperación.
- No comunicar una paridad con MXN como garantía absoluta; especificar condiciones y límites reales.

### Si se elige B

- Diseñar suministro máximo, acuñación inicial o reglas de emisión cerradas, asignaciones y vesting verificables en cadena.
- Definir el rol de AJOP en el producto con una utilidad implementable, no solo una promesa de desarrollo futuro.
- Diseñar distribución, descubrimiento de precio, creación de liquidez, disclosures y monitoreo de concentración; evitar operaciones propias que se confundan con demanda independiente.
- Eliminar del producto/copy las promesas de reserva, paridad, redención o recompra si no existen mecanismos para cumplirlas.

## Cotizaciones necesarias para presupuesto total

No hay cotizaciones ni un costo total comprobado en la evidencia del proyecto. Solicitar cotizaciones con el mismo alcance para poder compararlas:

1. **Asesoría legal y fiscal mexicana:** clasificación del token y de la oferta; emisor; territorio; publicidad; derechos del comprador; tratamiento fiscal; obligaciones de identificación/reporte aplicables.
2. **Revisión de seguridad independiente:** alcance cerrado del commit y contratos, supuestos de la red/oráculo/reserva, revisión de lógica económica, pruebas de explotación y ventana de remediación.
3. **Implementación de producción:** desarrollo adicional, integración del activo/feed o distribución, pruebas reproducibles, revisión y simulacro de despliegue.
4. **Operación:** multisig, monitoreo, RPC/indexación, soporte, respuesta a incidentes, reportes fiscales y costos recurrentes.
5. **Gas:** calcular con bytecode y red elegidos justo antes de desplegar; el gas no se puede fijar con la demo actual.
6. **Liquidez:** definir como capital separado y expuesto a pérdida; no sumarlo como si fuera costo recuperable o ingreso del proyecto.

El pool de gasto autorizado registrado es MXN $0. No contraer gastos pagados hasta contar con fondos del pool o autorización presupuestaria vigente. La meta de financiación de MXN $180,000 es un objetivo de captación general, no cotización ni costo certificado de lanzamiento.

## Puertas de salida

| Puerta | Evidencia requerida | Estado al 5-dic-2026 |
|---|---|---|
| Modelo y términos aprobados | Decisión escrita sobre A/B; suministro, asignaciones, ventas, derechos, liquidez, operador y uso de fondos | Pendiente |
| Revisión legal/fiscal | Opinión escrita aplicable al token, emisor, países, venta y promoción | Pendiente |
| Código final | Contratos de producción sin mocks/testnet guards, con configuración reproducible para la red elegida | No listo; rutas existentes son testnet-only |
| Seguridad | Auditoría independiente y cierre de hallazgos críticos/altos | Pendiente |
| Fondos y controles | Presupuesto financiado, multisig/control recuperable, roles revisados y contingencia ensayada | Pendiente |
| Lanzamiento verificable | Simulación, broadcast aprobado, verificación del bytecode, monitoreo y handoff del operador | Pendiente |

## Próxima acción

La primera decisión que debe tomarse es el modelo **A o B** y si el operador acepta usar **20% con vesting de 36 meses y cliff de 12 meses** como propuesta inicial para su asignación. Mientras esa decisión no exista, las cotizaciones legales/auditoría deben solicitarse como estimaciones preliminares y no como compromisos; el trabajo técnico puede continuar en testnet, pero no es correcto activar venta o contrato de producción.

## Fuentes oficiales para revisión profesional

- [Ley del Mercado de Valores — Cámara de Diputados](https://www.diputados.gob.mx/LeyesBiblio/pdf_mov/Ley_del_Mercado_de_Valores.pdf).
- [SAT: registro de actividades de activos virtuales](https://wwwmat.sat.gob.mx/tramites/70111/registra-tu-actividad-de-activos-virtuales).
- [Banco de México: disposiciones sobre operaciones con activos virtuales de instituciones financieras](https://www.banxico.org.mx/marco-normativo/normativa-emitida-por-el-banco-de-mexico/circular-4-2019/circular-4-2019.html).

Estas referencias no son una opinión legal sobre AJOP. La clasificación depende del diseño, los derechos, la oferta, los flujos de fondos, la publicidad y las jurisdicciones concretas.
