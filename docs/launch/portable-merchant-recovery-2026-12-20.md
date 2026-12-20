# Recuperación portátil del servicio comercial

Responsable José Roberto de la Vega Arvizu. Revisión técnica del 20 de diciembre de 2026.

La exportación protege cuatro credenciales del servicio con AES-256-GCM y una clave derivada de una contraseña mediante scrypt. La copia resultante es portátil. La contraseña se elige en el equipo del operador y se conserva por separado en su gestor seguro. La importación crea un archivo DPAPI vinculado al usuario de Windows del equipo de destino. Se requieren PowerShell 7.2 o posterior en Windows y Node.js.

## Exportar

Ejecutar localmente bajo la cuenta que puede abrir el archivo DPAPI. El directorio de salida debe existir, quedar fuera del repositorio y tener acceso restringido. Elegir un nombre nuevo.

```powershell
./scripts/portable-merchant-recovery.ps1 -Mode Export -InputFile C:\ruta-segura\merchant.dpapi.json -OutputFile C:\ruta-segura\merchant.portable.json
```

El programa pide la contraseña de forma oculta y solicita repetirla. Guardar el archivo cifrado y la contraseña en ubicaciones seguras separadas. La copia contiene acceso administrativo y claves de recuperación. No subirla a repositorios ni enviarla por correo sin un canal de custodia aprobado.

## Recuperar en otro equipo

Copiar el archivo cifrado mediante el canal seguro elegido por el operador. En la cuenta de Windows de destino ejecutar lo siguiente.

```powershell
./scripts/portable-merchant-recovery.ps1 -Mode Import -InputFile C:\ruta-segura\merchant.portable.json -OutputFile C:\ruta-segura\merchant-restored.dpapi.json
./scripts/verify-local-merchant-recovery.ps1 -BundleFile C:\ruta-segura\merchant-restored.dpapi.json -BackupFile C:\ruta-segura\backup.json.enc
```

El segundo comando restaura el respaldo en SQLite aislado, verifica integridad y emite únicamente resultados y el hash del archivo. No activa cobros ni cambia el servicio. Verificar además que el operador puede acceder al panel de administración y gestionar sus credenciales desde su cuenta. Registrar la fecha, el equipo de destino y los resultados sin incluir secretos.

## Alcance de la evidencia

La prueba automática usa credenciales sintéticas y verifica el recorrido de exportación e importación en un mismo usuario de Windows. La restauración aislada de un respaldo real acredita integridad en el equipo donde se ejecuta. La recuperación independiente del operador requiere que este complete el procedimiento en otro entorno bajo su control. Hasta entonces permanece sin verificar.
