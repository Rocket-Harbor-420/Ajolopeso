# Exportación de solicitudes / Pilot lead export

Versión / Version 2026-12-20. Responsable / Owner José Roberto de la Vega Arvizu.

## Español

`scripts/export-pilot-leads-dpapi.ps1` consulta el panel autorizado de solicitudes del sitio, recorre sus páginas y guarda una copia cifrada con DPAPI del usuario actual de Windows. Solo muestra el número de registros, páginas y ubicación del archivo. No cambia el estado de las solicitudes.

El operador proporciona la ruta del archivo binario DPAPI que contiene el token administrativo del sitio y una ruta absoluta nueva con extensión `.dpapi` fuera del repositorio. La carpeta de destino debe existir. Mantén el archivo en la carpeta de secretos local con acceso restringido. El cifrado depende del perfil Windows que lo creó, por lo que se debe verificar la recuperación en ese perfil y conservar el procedimiento de recuperación del equipo.

```powershell
.\scripts\export-pilot-leads-dpapi.ps1 -CredentialPath 'C:\ruta\token.dpapi' -OutputPath 'C:\secretos\solicitudes-20261220.dpapi'
```

Para revisar los datos, el operador puede descifrar el archivo localmente con `ProtectedData.Unprotect` y el ámbito `CurrentUser`. El contenido es JSON con `schema`, `observedAt`, `source` y `leads`. Evita enviar datos de contacto a registros públicos o telemetría. Eliminar o cerrar solicitudes requiere el procedimiento administrativo separado.

## English

`scripts/export-pilot-leads-dpapi.ps1` reads the authorized site lead panel, follows pagination and saves a copy encrypted with Windows current-user DPAPI. It prints only the record count, page count and file location. It does not change lead status.

The operator supplies the binary DPAPI file containing the site admin token and a new absolute `.dpapi` output path outside the repository. The destination directory must exist. Keep the file in a restricted local secrets directory. Encryption depends on the Windows profile that created it, so verify recovery under that profile and retain the machine recovery procedure.

To review contacts, the operator can decrypt the file locally with `ProtectedData.Unprotect` and `CurrentUser` scope. The JSON contains `schema`, `observedAt`, `source` and `leads`. Keep contact details out of public logs and telemetry. Closing or deleting leads uses the separate administrative procedure.
