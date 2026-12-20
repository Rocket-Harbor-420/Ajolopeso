# Revisión de entrega del router Base

Responsable del proyecto José Roberto de la Vega Arvizu. Estado de preparación al 17 de diciembre de 2026.

## Alcance y estado

Base Mainnet, chain ID 8453, USDC nativo. El contrato inicia pausado, transfiere USDC directamente a su tesorería inmutable y permite rotar al gestor de facturas en dos pasos con pagos pausados. El operador indicó que dispone de tres direcciones públicas. Sus asignaciones concretas y el límite de gasto aún deben incorporarse a la ficha de despliegue. No se ha firmado ni transmitido el contrato.

La [consola publicada](https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site/operations) incluye revisión de incidencias. La recepción permanece pausada. El servicio Sites y el paquete de servidor Node son entregas distintas. Verificar el estado de cada uno antes de activar cobros.

## Entrega reproducible

`npm run compile:payment-router` recompila el contrato con las dependencias fijadas. `node scripts/stage-base-router-contract.mjs --stage` prepara un paquete independiente de fuente, ABI, bytecode, metadatos de compilación, dependencias y herramientas de revisión. `--verify DIRECTORIO` comprueba el paquete contra la fuente compilada actual. El manifiesto indica expresamente que no constituye autorización de despliegue.

`node scripts/production-source-manifest.mjs --check` compara el índice de fuente vigente. `node scripts/stage-production-release.mjs --stage` prepara el paquete del servidor Node y `--verify DIRECTORIO` comprueba su contenido. El servicio Sites tiene su propio archivo de publicación.

La revisión automática también arranca el paquete del servidor con una base aislada y comprueba las rutas del navegador, el estado pausado y el rechazo de RPC no disponibles. El ensayo de recuperación restaura datos sintéticos y comprueba que se rechazan duplicados de pagos y entregas. Estas pruebas no restauran el respaldo cifrado del servicio publicado ni acreditan acceso del operador a sus carteras.

La candidata incorpora las integraciones de la rama principal del 17 de diciembre. El paquete Node incluye el adaptador de órdenes Medusa, que requiere una cotización aprobada y autenticación del comercio. La revisión Arc se mantiene como herramienta de lectura de testnet y sus resultados no acreditan pedidos ni mueven fondos.

Para comprobar el servicio Sites publicado, ejecutar `node scripts/monitor-production.mjs --url https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site --profile sites`. El perfil predeterminado `node` comprueba el esquema del servidor Node. El perfil Sites exige la red Base, USDC, dos diagnósticos saludables, controles de base, respaldo y confirmaciones. Con `--expect-active` exige además que la recepción esté abierta. La salud publicada refleja las verificaciones del servicio y no acredita por sí sola un pago ni recuperación del operador.

La [observación del 17 de diciembre a las 07:02 UTC](sites-monitor-evidence-2026-12-17T0702Z.json) pasó con recepción pausada. La comprobación que exigía recepción activa falló como se esperaba. La publicación Sites sigue siendo distinta del paquete Node candidato.

## Ficha para revisión del operador

Completar una copia de `scripts/base-router-release-policy.example.json` con las direcciones públicas, el rol de cada una y el máximo propuesto en wei. `deployer` paga el gas, `treasury` queda fijada en el contrato e `invoiceManager` registra facturas y controla la pausa. La revisión exige direcciones distintas por defecto. Si el operador decide expresamente compartir una dirección entre roles, registrar esa decisión y usar `allowSharedRoles: true` en la política. La ficha de revisión señala la coincidencia y sigue sin autorizar ni transmitir. Compartir roles concentra el control y la recuperación en la misma cuenta. Verificar la custodia y recuperación de cada rol. Nunca introducir claves o frases semilla en la ficha.

Con los dos RPC Base definidos en el entorno, generar un borrador sin firma mediante `scripts/prepare-base-router-handoff.mjs --draft --deployer DIRECCION --treasury DIRECCION --manager DIRECCION`. Guardar su salida fuera del repositorio. Revisar con `node scripts/review-base-router-release.mjs BORRADOR_JSON POLITICA_JSON`. El revisor recompila, verifica la coincidencia de roles y límite propuesto, compara dos RPC y rechaza cotizaciones vencidas. Ninguno de estos comandos firma ni transmite. El límite de comisiones es una estimación conservadora y debe actualizarse antes de firmar.

Tras confirmar el operador los parámetros y el gasto, revisar la transacción en el dispositivo. Si no se pueden comprobar sus datos, no firmar. Después de la confirmación en cadena, verificar dirección, bytecode, roles y pausa con `verify-base-router-deployment.mjs`. Configurar el escáner y verificar recuperación antes de la operación mínima autorizada y de abrir cobros. Una operación propia se registra como interna.
