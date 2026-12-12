param(
    [switch]$Broadcast
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$workspaceRoot = Split-Path -Parent $projectRoot
$payloadPath = Join-Path $workspaceRoot 'secrets\ajolopeso-ledger-session\bootstrap-transaction.json'
$expectedOperator = '0x556cA364EA9512fca9E501349630EfF15f16B9a9'
$expectedGuardian = '0x1c4a9c99A076F8220529DeF180b3C128D1538584'
$expectedInitcodeSha256 = 'b99912a99fc26ac6e0a9960ee5366b6f61035d5905923b3040be1e3c9b07cfb6'
$expectedBootstrapAddressAtNonceZero = '0x48f8224E72E2e7Ab60751A6f03bd7CC9c2e905AA'
$expectedCreateGas = [System.Numerics.BigInteger]::Parse('7929888')
$hexNumberStyle = [System.Globalization.NumberStyles]::HexNumber

$forgeCommand = Get-Command forge -ErrorAction SilentlyContinue
if ($forgeCommand) {
    $forgeExePath = $forgeCommand.Source
} else {
    $documentedFoundryPath = Join-Path $env:LOCALAPPDATA 'AjolopesoFoundry\bin\forge.exe'
    $temporaryFoundryPath = Join-Path $workspaceRoot '.tmp\elgora-bounty-3\.foundry\bin\forge.exe'
    if (Test-Path -LiteralPath $documentedFoundryPath -PathType Leaf) {
        $forgeExePath = $documentedFoundryPath
    } else {
        $forgeExePath = $temporaryFoundryPath
    }
}
if (-not (Test-Path -LiteralPath $forgeExePath -PathType Leaf)) {
    throw "Foundry no está disponible en '$forgeExePath'. Instala Foundry desde su fuente oficial y vuelve a intentarlo."
}

Push-Location $projectRoot
try {
    & npm run prepare:bootstrap:testnet
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo regenerar el payload de Arbitrum Sepolia.' }

    $payload = Get-Content -Raw -LiteralPath $payloadPath | ConvertFrom-Json
    if ($payload.status -ne 'unsigned_ready_for_operator_review') { throw 'El saldo de testnet no cubre el coste máximo estimado.' }
    if ($payload.chain.chain_id -ne 421614) { throw 'La consulta RPC no devolvió Arbitrum Sepolia.' }
    if ($payload.operator.address.ToLowerInvariant() -ne $expectedOperator.ToLowerInvariant()) { throw 'La dirección del operador no coincide.' }
    if ($payload.operator.nonce -ne 0) { throw 'Cambió el nonce del operador; actualiza y vuelve a revisar las direcciones CREATE antes de seguir.' }
    if ($payload.transaction.from.ToLowerInvariant() -ne $expectedOperator.ToLowerInvariant()) { throw 'El remitente del payload no coincide con el operador.' }
    if ($null -ne $payload.transaction.to -or $payload.transaction.value -ne '0x0') { throw 'La transacción dejó de ser una creación con valor cero.' }
    if ($payload.roles.guardian.address.ToLowerInvariant() -ne $expectedGuardian.ToLowerInvariant()) { throw 'La dirección guardián no coincide con la aprobada para testnet.' }
    if ($payload.artifacts.initcode_sha256 -ne $expectedInitcodeSha256) { throw 'Cambió el hash del initcode; requiere revisión antes de firmar.' }
    $observedCreateGas = [System.Numerics.BigInteger]::Parse([string]$payload.estimate.gas_estimate)
    $gasDifference = [System.Numerics.BigInteger]::Abs($observedCreateGas - $expectedCreateGas)
    if (($gasDifference * 100) -gt ($expectedCreateGas * 5)) { throw 'La estimación base de gas cambió más de 5%; revisa el plan antes de firmar.' }
    if ($payload.demo_parameters.issuance_enabled -ne $false) { throw 'La emisión no está desactivada en el payload.' }
    if ($payload.approval.signed -ne $false -or $payload.approval.broadcast -ne $false -or $payload.approval.persistent_signing_authority -ne $false) {
        throw 'El payload contiene un estado de firma o una autoridad que no está aprobada.'
    }
    if ($payload.approval.authorization_model -ne 'direct_eoa_transaction_signature_only' -or
        $payload.approval.agent_session_key_created -ne $false) {
        throw 'El payload ya no corresponde a una firma directa de despliegue sin clave de sesión.'
    }
    if ($payload.predicted_create_addresses.bootstrap.ToLowerInvariant() -ne $expectedBootstrapAddressAtNonceZero.ToLowerInvariant()) {
        throw 'La dirección CREATE predicha cambió; requiere revisión antes de firmar.'
    }

    $maxFeePerGasWei = [System.Numerics.BigInteger]::Parse($payload.transaction.maxFeePerGas.Substring(2), $hexNumberStyle).ToString()
    $maxPriorityFeePerGasWei = [System.Numerics.BigInteger]::Parse($payload.transaction.maxPriorityFeePerGas.Substring(2), $hexNumberStyle).ToString()

    Write-Host ''
    Write-Host 'Resumen de transacción para revisión del operador'
    Write-Host "Red: Arbitrum Sepolia (421614)"
    Write-Host "Remitente: $expectedOperator"
    Write-Host 'Destino: creación de contrato'
    Write-Host 'Valor: 0 ETH'
    Write-Host "Nonce: $($payload.operator.nonce)"
    Write-Host "Límite gas: $($payload.estimate.gas_limit_with_20_percent_margin)"
    Write-Host "Tarifa máxima: $maxFeePerGasWei wei/gas"
    Write-Host "Costo máximo estimado: $($payload.estimate.maximum_cost_eth) ETH de prueba"
    Write-Host "Bootstrap predicho: $($payload.predicted_create_addresses.bootstrap)"
    Write-Host "Guardián testnet: $expectedGuardian"
    Write-Host "Emisión habilitada: $($payload.demo_parameters.issuance_enabled)"
    Write-Host "Payload: $payloadPath"

    $foundryArgs = @(
        'script',
        'script/DeployArbitrumSepoliaBootstrap.s.sol:DeployArbitrumSepoliaBootstrap',
        '--rpc-url', $payload.chain.rpc,
        '--chain', '421614',
        '--sender', $expectedOperator,
        '--gas-estimate-multiplier', '120',
        '--with-gas-price', $maxFeePerGasWei,
        '--priority-gas-price', $maxPriorityFeePerGasWei
    )

    if ($Broadcast) {
        Write-Host ''
        $confirmation = Read-Host 'La siguiente acción solicitará una única firma física y publicará el contrato de demo en Sepolia. Escribe FIRMAR ARBITRUM SEPOLIA para continuar'
        if ($confirmation -cne 'FIRMAR ARBITRUM SEPOLIA') { throw 'Cancelado; no se solicitó firma ni se publicó una transacción.' }
        $foundryArgs += @('--ledger', '--broadcast', '--slow')
    }

    & $forgeExePath @foundryArgs
    if ($LASTEXITCODE -ne 0) { throw 'Foundry no completó la simulación o el envío.' }
} finally {
    Pop-Location
}
