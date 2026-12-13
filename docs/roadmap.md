# Ajolopeso: hoja de ruta hacia producción

**Actualizada: 13 de diciembre de 2026**  
**Responsable del proyecto: José Roberto de la Vega Arvizu**

## Estado confirmado

Ajolopeso mantiene una demo de pedidos y verificación de pagos en Arbitrum Sepolia. Esa red es solo para pruebas: sus activos no tienen valor económico. No hay un checkout productivo para comercios, ni contrato AJOP desplegado, venta pública, reserva, redención, liquidez de producción o ingresos confirmados atribuibles a Ajolopeso. El ensayo de 0.001 ETH fue una prueba del operador, no una venta.

El producto candidato, sus prototipos de SDK y cartera y la demo pública son componentes con distinto nivel de avance; no deben presentarse como un único servicio productivo. El presupuesto autorizado para gastos de producción documentado al 13 de diciembre es MXN $0. Los costos de infraestructura y operación deben cotizarse antes de financiar o activar cada componente.

## Decisiones para la primera salida

1. Elegir el alcance inicial: pagos de comercio, token AJOP o una salida por etapas.
2. Fijar una sola red de producción, activos admitidos, direcciones receptoras, confirmaciones requeridas y responsables de operación.
3. Si AJOP forma parte del lanzamiento, publicar una tabla final de suministro y distribución, reglas de liberación, permisos y condiciones de cualquier venta. Las preferencias previas de red, activo de pago y referencia de MXN $1 no son todavía condiciones aprobadas de venta.
4. Definir cómo se financiarán despliegue, infraestructura, soporte y respuesta a incidentes. Separar fondos disponibles de fondos restringidos.

## Ruta de lanzamiento

### 1. Cerrar el diseño de producto

Documentar los pasos que verá el comercio y el comprador: crear pedido, pagar, esperar confirmación y comprobar el resultado. Acordar qué ocurre con pagos tardíos, parciales, duplicados, enviados a otra dirección o con datos incorrectos.

### 2. Identificar la versión de salida

Elegir el código que realmente se desplegará, fijar su versión y parámetros y verificar que los componentes necesarios estén conectados. Publicar la relación entre repositorios, servicio, interfaz y contrato; explicar con palabras sencillas qué hace cada parte.

### 3. Preparar operación y recuperación

Configurar monitoreo, alertas, procedimiento de pausa cuando aplique, atención a incidentes, copias de recuperación y acceso efectivo del operador. Documentar quién puede cambiar parámetros o administrar fondos y cómo recuperar el control.

### 4. Financiar y publicar los costos

Obtener cotizaciones vigentes para red, alojamiento, base de datos, monitoreo, soporte y otros servicios necesarios. Registrar el presupuesto, el origen de cada fondo y cualquier condición. No iniciar gastos de producción con saldo no autorizado.

### 5. Desplegar y anunciar con datos verificables

Cuando estén definidos el alcance, la red, los activos, los permisos, los fondos y el procedimiento operativo, publicar el contrato o servicio aprobado. Dar a conocer versión, direcciones, parámetros, costo de uso y enlaces al explorador de bloques. No anunciar funciones aún no disponibles.

### 6. Abrir el uso real de forma gradual

Habilitar primero el flujo y los límites aprobados. Observar cada operación, conciliarla con su pedido y atender incidencias. Registrar pagos liquidados por separado de pruebas, promesas, capitalización de mercado y fondos comprometidos.

### 7. Mantener revisión pública y mejoras

El código y las transacciones públicas pueden ser revisados por la comunidad después del despliegue. La revisión comunitaria acompaña el desarrollo abierto; no es una certificación ni una garantía. Publicar cambios, incidencias, respuestas y mejoras para que cualquier persona pueda seguir el proyecto.

## Criterios para considerar operativa la primera salida

- La versión, red, contrato o servicio y parámetros coinciden con lo anunciado.
- El operador puede recuperar sus accesos, revisar el estado, comprender los roles y repetir los procedimientos documentados.
- Una operación real autorizada se observa y concilia de extremo a extremo.
- Hay monitoreo, ruta de atención y contingencia documentados.
- Los costos y fondos recibidos o comprometidos están registrados con su estado correcto.

## Comunicación

Explicar primero el beneficio: el comercio puede comprobar si el pago recibido corresponde al pedido. Después describir cómo funciona, qué red usa y qué límites tiene. Usar términos cotidianos —por ejemplo, “cartera digital” y “comprobante en la red”— y añadir el nombre técnico entre paréntesis cuando ayude a quien desarrolla. Separar con claridad lo disponible, lo propuesto y lo futuro.

No afirmar que AJOP tiene precio, respaldo, paridad, recompra, rendimiento o liquidez garantizados. No atribuir ventas, usuarios, socios, ingresos ni adopción sin evidencia verificable.

## Historial y referencias

La primera evidencia documental localizada del proyecto está fechada el 1 de octubre de 2026; no se considera una fecha formal de fundación. La demo de Arbitrum Sepolia y los prototipos se describen como tales. El whitepaper y el documento de tokenomics de este repositorio detallan el producto y el estado económico conocido.
