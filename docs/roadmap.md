# Ajolopeso: historia documentada y hoja de ruta

**Actualizada:** 4 de diciembre de 2026

## Auditoría de dependencias del lanzamiento — 4 dic 2026

| Dependencia | Estado comprobado | Pendiente para considerarla completa |
|---|---|---|
| D-1: sitio público | **Activo.** Sitio Sites versión 450; landing y API pública responden HTTP 200. La API declara prototipo pre-lanzamiento en Arbitrum Sepolia, sin contrato AJOP de producción, sin pagos productivos y sin ingreso confirmado. | Mantener información, rutas y estado técnico actualizados. El sitio activo no equivale a venta AJOP. |
| D-2: repositorio público con licencia | **Parcial.** El repositorio GitHub es público, pero `main` no tiene licencia raíz. Se preparó y subió el commit `721c768` a la rama `codex/ajolopeso-mit-license-2026-12-04`; no está en `main` ni hay PR abierto. | Revisar y fusionar el cambio. Hasta entonces, no describir el repositorio completo como MIT/open source. |
| D-3: contrato del token | **No realizado.** La API pública informa que AJOP no está desplegado en producción. | Cerrar diseño, estructura de oferta, controles, términos y revisiones; implementar, probar, revisar y desplegar solo con condiciones completas. |
| D-4: staking | **No realizado.** No hay módulo de staking desplegado ni token AJOP de producción sobre el que opere. | Definir emisión, tasa y fuente de recompensas, plazos, retiro anticipado, custodia y efectos de quema. El borrador no fija si los porcentajes de recompensa son tasas, multiplicadores o porciones del fondo. |
| D-5: utilidad de pagos | **Prototipo de testnet.** La demo de órdenes y recibos opera en Arbitrum Sepolia; no se observó contrato de pagos AJOP ni procesamiento productivo. | Completar integración reproducible, estados de error y recuperación; diseñar el modelo productivo y hacer revisión técnica/operativa/legal/fiscal antes de manejar valor real. |
| D-6: SDK y frontend | **Parcial/experimental.** Hay SDK y PWA experimentales; no todos los componentes están conectados a la demo pública ni listos para producción. | Integrarlos, documentar contratos y redes soportadas, y verificar el recorrido completo de usuario/comercio con pruebas reproducibles. |
| D-7: conservación | **No realizado.** No existe wallet segregada ni receptor de conservación documentado en la evidencia revisada. El borrador propone asignar el 5% a la misma wallet del desarrollador, lo cual no acredita fondos entregados ni una organización beneficiaria. | Definir entidad/beneficiario real, wallet segregada, reglas de autorización, comprobantes y rendición pública antes de comunicar una contribución como existente. |

### Correcciones necesarias al borrador de lanzamiento adjunto

- Las asignaciones descritas suman **65%** (30% distribución por hitos, 10% partnerships, 5% operador, 15% staking y 5% conservación); el **35% restante no está asignado**. El suministro total, saldos iniciales y denominador de cada umbral tampoco están definidos. No existe aún una tokenómica ejecutable.
- La tabla de staking no determina si 20%, 40%, 70% y 100% son APR, multiplicadores, porciones de un fondo o recompensas totales; tampoco define emisiones, topes, disponibilidad ni cálculo por usuario.
- El borrador habla de una economía “deflacionaria” y de una asignación de conservación como si fueran resultados del diseño. Sin contrato, reglas ejecutables, receptores y trazabilidad de uso, deben presentarse solo como propuestas, no como garantías ni donaciones.
- Las estimaciones de gas y liquidez del adjunto no son cotizaciones vigentes. La caja confirmada disponible para lanzamiento sigue siendo cero de financiación nueva; la meta operativa informada por el operador es MXN $180,000 para el 1 de enero de 2027.

**Conclusión de fase:** el sitio está activo y la demo de testnet existe; D-2 tiene un cambio de licencia preparado en una rama remota. D-3 y D-4 no están implementados, D-5 solo está en testnet, D-6 es parcial y D-7 no está configurada. Por tanto, el roadmap adjunto **no está completado** y no existe base operativa para vender AJOP, prometer entrega futura, rendimiento, redención, liquidez o donaciones ambientales verificables hoy.

## Estado público actual

La landing pública reúne la demo de testnet, el portafolio de productos y servicios del operador, la ruta de desarrollo, documentación, foro y apoyo voluntario. La cronología pública distingue el concepto temprano, los prototipos, la demo pública actual y las tareas que aún dependen de validación o financiación. La primera fecha documental hallada sigue siendo el 1 de octubre de 2026; no se presenta como fecha de fundación.

La demo actual registra pedidos de prueba de Arbitrum Sepolia y consulta recibos desde un Worker. Eso no la convierte en checkout comercial: no admite valor real ni AJOP. La prioridad inmediata es documentar cómo entienden las personas compradoras y comercios el acuerdo, el estado pendiente y el comprobante; manejar excepciones del flujo; y ofrecer pilotos acotados cuando exista una operación comercial adecuada. No se han confirmado entrevistas, comercios piloto, pagos o ingresos atribuibles.

Al 27 de noviembre, Sites confirma el sitio público activo en la versión **v237** (consulta: 27-nov-2026 18:39, hora de Ciudad de México; 28-nov-2026 00:39 UTC), procedente del commit `6e7c83f4c0aab55ad3489e926d0f71faf8a0623f`. El recorrido reúne el producto de testnet, la oferta propuesta para comercios, la ruta de financiación por hitos y la historia de marca del ajolote. La nueva escena ilustrada para comercios está publicada en la landing. Otra variante social con rótulos de testnet está terminada en archivos locales, pero sigue pendiente de publicación por un rechazo del repositorio de Sites; no se la cuenta como material público.

El catálogo conserva MXN como referencia y mantiene cada producto en su canal y condiciones actuales. Un pago opcional en AJOP es una posibilidad futura, posterior al despliegue autorizado del token y a una integración de checkout que verifique la recepción. Hoy no hay precio en AJOP ni aceptación de AJOP. Las donaciones permanecen voluntarias y van directamente al operador, separadas de ventas, inversión y tesorería de Ajolopeso.

## Historia comprobable

El primer paquete de landing conservado está fechado el 1 de octubre de 2026; es la primera evidencia localizada, no necesariamente el inicio del proyecto. Los documentos y artefactos registran el concepto de pagos EVM, prototipos de cartera, SDK y verificador. No atribuimos ventas, alianzas, premios o usuarios sin evidencia.

### Cronología: del concepto a la demo verificable

- **1 oct 2026 — primera evidencia conservada.** Se encontró un paquete temprano de landing. La fecha no se presenta como fundación formal.
- **Oct–nov 2026 — prototipos.** Se documentaron una PWA de cartera, versiones experimentales del SDK y código de verificación. Son piezas de desarrollo, no una auditoría ni un servicio productivo.
- **Nov 2026 — demo pública en Arbitrum Sepolia.** La aplicación comenzó a crear solicitudes de prueba y a consultar recibos EVM desde el Worker. Solo utiliza ETH de testnet sin valor económico.
- **23 nov 2026 — ensayo E2E reproducible.** Una orden de demostración recibió 0.001 ETH de prueba; el Worker la confirmó y mantuvo el estado al repetir el mismo hash. Es evidencia técnica propia de testnet, no una venta ni adopción externa. [Ver transacción de prueba en Arbiscan Sepolia](https://sepolia.arbiscan.io/tx/0x0b22559487483a3a47fea77dbed8a577b56643391bfc4cf5f848cc83960f1f33).
- **23 nov 2026 — oferta y financiación documentadas.** Se publicaron alcance y precios propuestos para diagnóstico/piloto y un escenario de financiación por hitos; no hay ofertas aceptadas, fondos recibidos ni compromisos confirmados.
- **27 nov 2026 — extensión visual y difusión.** Se publicó en X una pregunta dirigida a comercios y desarrolladores, enlazada a la landing con la mascota original. La publicación está verificada; no se han observado respuestas, entrevistas ni ventas atribuibles. Se preparó además el paquete de financiación del 15-dic con el rango condicional del piloto y el escenario opcional de 12 semanas; aún no está publicado ni programado.

**Dónde estamos:** demo técnica comprobada en testnet, sitio y kit de marca activos, ofertas de diagnóstico/piloto y escenario financiero por hitos publicados. El pipeline tiene contactos exploratorios enviados, pero aún no hay entrevistas confirmadas, clientes, ventas atribuibles ni fondos liquidados para Ajolopeso. **Qué sigue:** comprobar/programar las piezas de diciembre, convertir respuestas de comercios en entrevistas calificadas, aprender qué excepción de conciliación duele más, cerrar un piloto de testnet con aceptación escrita y usar sus resultados para definir el alcance productivo y la revisión especializada necesaria.

### Siguientes acciones de marketing y financiación

- **9 dic — comercios:** presentar el diagnóstico de preparación con alcance y precio propuesto; usar una ilustración que lleve los avisos de testnet dentro del arte. El PNG maestro y su copy están listos localmente; la v2 no tiene URL pública hasta resolver la publicación de fuente.
- **15 dic — financiadores:** distinguir en el copy el rango condicional del piloto (MXN $8,800–$28,600) del escenario opcional de 12 semanas (MXN $41,800–$116,600); enlazar a la página de financiación y no llamarlo ronda.
- **22 dic — desarrolladores:** publicar una grabación real de la demo cuando se capture y revise; mantener visible “Arbitrum Sepolia · testnet · sin pagos reales”. El teaser ilustrado es conceptual y no sustituye una demostración de interfaz.
- **29 dic — comunidad:** informar qué está construido, qué falta y qué caso de conciliación se busca validar. Medir respuestas humanas y entrevistas; no confundir clics agregados con usuarios o demanda.
- Confirmar en X las publicaciones programadas antes de informar que están en cola. El estado de la cola no pudo verificarse el 27-nov-2026.

## Estado actual

- La demo de solicitudes y recibos funciona en Arbitrum Sepolia, chain ID `421614`, con activos de prueba sin valor económico.
- El SDK v0.5.0 y la PWA son prototipos separados; parte del SDK se diseñó para Base Sepolia y no forma parte del backend de la demo actual.
- El Worker de esta landing ofrece metadatos, foro moderado y una API de pedidos de demostración. D1 guarda solicitudes de Arbitrum Sepolia y el Worker revisa hashes contra el RPC de esa testnet.
- AJOP no está desplegado. No hay venta abierta, reserva financiada, redención, liquidez de producción ni checkout comercial de Ajolopeso.
- El verificador persistente solo está habilitado para la demo de testnet. El API comercial, PostgreSQL y la verificación de pagos de producción siguen pendientes de alojamiento e integración.
- El kit EVM de Hotmart es una guía manual con plantillas y escenarios CSV. No ejecuta pagos ni verifica transacciones automáticamente; no se ha confirmado una descarga de comprador.
- No hay ingreso atribuible a Ajolopeso confirmado en los registros consultados. Las ventas de productos del operador se atribuyen al proveedor que cobra, salvo transferencia o asignación comprobada al proyecto.

## Próximos hitos

### 1. Foro y participación

Mantener moderación atendida, atender reportes y solicitudes de retirada, y conversar con desarrolladores y comercios. Medir temas recibidos, aprobados y resueltos; esas métricas no equivalen a usuarios de pago.

### 2. Demostración de pagos

Documentar un flujo reproducible en la demo de Arbitrum Sepolia. Separar solicitud, transferencia enviada, recibo verificado y confirmaciones; no aceptar un hash enviado por el navegador como prueba suficiente.

### 3. Excepciones del flujo de testnet

La demo ya guarda pedidos con red, activo nativo de prueba, cantidad, destinatario y vencimiento, y verifica desde servidor recibos exitosos con protección contra reutilización del hash. Falta cubrir pagos parciales, tardíos, enviados a una dirección incorrecta, soporte y tolerancia a caídas del RPC.

### 4. Backend comercial

Diseñar una API de producción con soporte a los activos acordados, seguimiento de estado, reembolsos, separación de comercios, controles de acceso y conciliación reproducible. Mantenerla bloqueada para valor real hasta completar revisiones técnica, operativa, legal y fiscal.

### 5. Validación y pilotos

Entrevistar a comercios y compradores, observar el flujo y priorizar errores. Después ofrecer pilotos pagados con alcance, precio, plazo, soporte y criterios de aceptación por escrito.

### 6. Seguridad y operación

Añadir monitoreo, respuesta a incidentes, recuperación, privacidad y revisión independiente para el modelo elegido. No describir pruebas locales como auditorías.

### 7. Lanzamiento con activos de valor

Definir red, activo admitido, controles de tesorería, cotización, confirmaciones, reembolsos y responsabilidades. El uso de fondos reales requiere cerrar las revisiones técnicas, operativas, legales y fiscales aplicables.

### 8. AJOP

La emisión, venta, reserva, redención y liquidez de AJOP son decisiones separadas de la demo y del foro. Hoy no se aceptan pagos en AJOP y no se promete precio, paridad, recompra, rendimiento o apreciación.

### 9. Catálogo del portafolio: MXN primero, AJOP opcional a futuro

Los productos digitales y servicios del operador pueden conservar un precio de referencia en MXN. Después de un lanzamiento autorizado de AJOP y de habilitar un checkout compatible, se podría ofrecer AJOP como método opcional, mostrando al comprador el precio base en MXN, el importe AJOP cotizado, la red, el vencimiento de la cotización, el destinatario y el estado de confirmación. El precio en MXN seguiría visible para quien no pague con AJOP.

Antes de habilitarlo habría que elegir la fuente y vigencia de la conversión, definir tolerancia a cambios de precio, expiración, pagos insuficientes o tardíos, reembolsos, entrega digital y conciliación contable. La oferta no debe dar a entender que existe paridad, redención, liquidez o conversión garantizada. También se necesita confirmar qué canal de venta puede procesar el activo o si se requiere un checkout propio con entrega enlazada al producto.

**Estado:** idea de producto futura solicitada por el operador; no hay hoy precio en AJOP, checkout, contrato AJOP desplegado ni aceptación de AJOP en Hotmart. No se publicará un precio de token ni se presentará este flujo como disponible hasta completar el lanzamiento, las integraciones y las revisiones técnicas, operativas, legales y fiscales aplicables.

## Enfoque comercial y comunitario

La hipótesis antropológica es que el pago también es un acuerdo social: ambas partes necesitan entender qué se pidió, quién recibirá y cuándo se considera cumplido. La marca usa al ajolote como identidad mexicana original. Esa hipótesis se validará con entrevistas; no se presenta como adopción ya demostrada ni como asociación de conservación.

## Métricas

- **Producto:** tareas completadas, errores, comprensión del estado y recuperación.
- **Comunidad:** propuestas recibidas, aprobadas, respondidas y retiradas.
- **Comercial:** prospectos, pilotos propuestos, entregables aceptados y pagos liquidados.
- **Finanzas:** fondos recibidos, restricciones, costes y neto disponible, desglosados por fuente.

Visitas, publicaciones, solicitudes, tokens de prueba y compromisos pendientes no son ingresos liquidados.
