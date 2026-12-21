# Coinbase · expediente de ingreso de AJOP

Revisión del 21 de diciembre de 2026. Responsable institucional José Roberto de la Vega Arvizu. Estado preparado, sin envío ni aceptación del acuerdo.

El [formulario oficial](https://www.coinbase.com/listings/apply) admite declarar que el activo aún no está en vivo y contiene un campo de firma que acepta el acuerdo de servicios. El [acuerdo enlazado](https://coinbaseex.qualtrics.com/ControlPanel/File.php?F=F_yqEU7qOqNGLHAZa) requiere revisión y decisión del representante. Véase el [análisis de condiciones](ajop-exchange-agreement-decisions-2026-12-21.md).

## Campos del formulario

| Campo | Respuesta o dato pendiente |
|---|---|
| First Name / Last Name / Email / Role | Completar con el representante autorizado y su correo confirmado. No usar una identidad del agente como firmante. |
| Relationship to project | Founder / project lead, si firma José Roberto de la Vega Arvizu. |
| Asset Name / Ticker | Ajolopeso / AJOP |
| Token Type | ERC-20, previsto en Base Mainnet (8453). |
| Token Contract Address | Pendiente. Insertar únicamente el contrato canónico del token tras verificar el evento `Launched`. El coordinador no es el token. |
| Is your asset live? | No en la lectura finalizada del bloque 73137799. Revalidar antes del envío. |
| Website | https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/ |
| Whitepaper / Documentation | https://github.com/Rocket-Harbor-420/Ajolopeso/blob/main/docs/tokenomics-en.md |
| Issuing entity | Pendiente de confirmar razón social y jurisdicción de constitución. |
| Utility | Ajolopeso builds merchant payment reconciliation tools. AJOP is planned as a transferable Base ERC-20 with progressive distribution and budget voting. The coordinator is deployed; token issuance and sale activation are pending. |
| Key team / UBO names and DOBs | Completar directamente por el representante con datos verificados y autorización para compartirlos. |
| US market availability | Pendiente de decisión jurídica y comercial del operador. |
| Address of incorporation | Pendiente de documentación societaria. La ubicación de oficinas no acredita constitución. |
| Superuser privileges | Sí, el diseño de venta permite al propietario pausar y reabrir. El coordinador autoriza el lanzamiento al operador y el token limita la acuñación a la venta vinculada, hasta el máximo. Verificar el código desplegado antes de declarar el estado definitivo. |
| Categories | Merchant Payment, Payment, DAO tooling, según el alcance aprobado. |
| Asset icon | https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/brand/ajolopeso-icon.svg |
| Additional information | Base coordinator deployed. The approved maximum is 42 trillion AJOP. No canonical token issuance or active market is verified in the dated chain observation. |
| Agreement signature / on behalf of entity | Reservado al representante autorizado tras revisar el acuerdo y confirmar la entidad. No se ha firmado ni enviado. |

## Evidencia y siguiente paso

La [lectura de dos RPC](ajop-listing-chain-snapshot-20261221-coinbase.json) confirma el estado del coordinador a la hora registrada. El [recibo de creación](https://basescan.org/tx/0xcab34d37c5d33a8a5de9d27924bb270586b415d17be2da5b0b51c72d3ee783bf) acredita su despliegue. Los parámetros de distribución corresponden al [diseño aprobado](ajop-launch-approved-20261221.json).

Tras la emisión autorizada, exportar la evidencia con la transacción `Launched`, verificar el código y actualizar dirección, estado y privilegios. Confirmar identidad jurídica y disponibilidad territorial. El representante revisa y firma personalmente el acuerdo antes de presentar. La solicitud y un eventual listado son hitos distintos.
