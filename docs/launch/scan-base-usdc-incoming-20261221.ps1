param(
  [string]$OutputPath = (Join-Path (Get-Location) 'base-usdc-inflow-latest.json'),
  [long]$FromBlock = 0,
  [long]$ToBlock = 0
)
$ErrorActionPreference = 'Stop'
$recipient = '0x556cA364EA9512fca9E501349630EfF15f16B9a9'
$token = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'
$transfer = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'
$topic = '0x' + $recipient.Substring(2).ToLowerInvariant().PadLeft(64,'0')
$primary = 'https://base-rpc.publicnode.com'
$anchorProvider = 'https://base.drpc.org'
function ConvertTo-RpcHex([long]$Value) { '0x' + $Value.ToString('x') }
function ConvertFrom-RpcHex([string]$Value) { [Convert]::ToInt64($Value.Substring(2),16) }
function Invoke-ReadOnlyRpc([string]$Url,[string]$Method,[object[]]$Parameters) {
  if ($Method -notin @('eth_chainId','eth_getBlockByNumber','eth_getLogs')) { throw 'RPC method denied' }
  $body = @{jsonrpc='2.0';id=1;method=$Method;params=$Parameters} | ConvertTo-Json -Depth 10 -Compress
  for ($attempt=0; $attempt -lt 4; $attempt++) {
    try {
      $reply = Invoke-RestMethod -Uri $Url -Method Post -ContentType 'application/json' -Body $body -TimeoutSec 30
      if ($reply.error) { throw "RPC error: $($reply.error.message)" }
      if ($reply.id -ne 1 -or -not ($reply.PSObject.Properties.Name -contains 'result')) { throw 'Invalid RPC response' }
      return ,$reply.result
    } catch {
      if ($attempt -eq 3) { throw }
      Start-Sleep -Seconds ([math]::Pow(2,$attempt+1))
    }
  }
}
foreach ($url in @($primary,$anchorProvider)) {
  if ((Invoke-ReadOnlyRpc $url 'eth_chainId' @()) -ne '0x2105') { throw 'Wrong chain' }
}
$headA = Invoke-ReadOnlyRpc $primary 'eth_getBlockByNumber' @('finalized',$false)
$headB = Invoke-ReadOnlyRpc $anchorProvider 'eth_getBlockByNumber' @('finalized',$false)
$finalizedHead = [math]::Min((ConvertFrom-RpcHex $headA.number),(ConvertFrom-RpcHex $headB.number))
$end = if ($ToBlock -eq 0) { $finalizedHead } else { $ToBlock }
if ($FromBlock -eq 0) { $FromBlock = [math]::Max(71528831L, $end - 999L) }
if ($FromBlock -lt 71528831 -or $end -lt $FromBlock -or $end -gt $finalizedHead -or ($end - $FromBlock + 1) -gt 10000) { throw 'Invalid or unfinalized scan range; use at most 10000 blocks per run' }
$endHex = ConvertTo-RpcHex $end
$a = Invoke-ReadOnlyRpc $primary 'eth_getBlockByNumber' @($endHex,$false)
$b = Invoke-ReadOnlyRpc $anchorProvider 'eth_getBlockByNumber' @($endHex,$false)
if (-not $a.hash -or $a.hash -ne $b.hash -or (ConvertFrom-RpcHex $a.number) -ne $end) { throw 'Finalized anchor disagreement' }
$filter = @{address=$token;fromBlock=(ConvertTo-RpcHex 71528831);toBlock=(ConvertTo-RpcHex 71528930);topics=@($transfer)}
$control = Invoke-ReadOnlyRpc $primary 'eth_getLogs' @(,$filter)
if ($control.Count -lt 1) { throw 'Historical positive control missing' }
$secondControl = Invoke-ReadOnlyRpc $anchorProvider 'eth_getLogs' @(,$filter)
if ($secondControl.Count -lt 1) { throw 'Second RPC historical positive control missing' }
$start = $FromBlock
$ranges = @(); $transfers = @(); $secondTransfers = @()
for ($lo=$start; $lo -le $end; $lo+=50000L) {
  $hi = [math]::Min($lo+49999L,$end)
  $filter = @{address=$token;fromBlock=(ConvertTo-RpcHex $lo);toBlock=(ConvertTo-RpcHex $hi);topics=@($transfer,$null,$topic)}
  $rows = Invoke-ReadOnlyRpc $primary 'eth_getLogs' @(,$filter)
  if ($null -eq $rows) { $rows = @() } else { $rows = @($rows) }
  foreach ($row in $rows) {
    if ($row.removed -or $row.address -ne $token -or $row.topics.Count -ne 3 -or $row.topics[0] -ne $transfer -or $row.topics[2] -ne $topic -or $row.transactionHash -notmatch '^0x[0-9a-fA-F]{64}$') { throw 'Invalid transfer log' }
    $height = ConvertFrom-RpcHex $row.blockNumber
    if ($height -lt $lo -or $height -gt $hi) { throw 'Transfer outside range' }
    $transfers += @{transactionHash=$row.transactionHash;block=$height;logIndex=$row.logIndex;from=('0x'+$row.topics[1].Substring(26));amountAtomic=$row.data}
  }
  $secondRows = @()
  # The public dRPC plan limits eth_getLogs to 100 blocks per request.
  for ($subLo=$lo; $subLo -le $hi; $subLo+=100L) {
    $subHi = [math]::Min($subLo+99L,$hi)
    $subFilter = @{address=$token;fromBlock=(ConvertTo-RpcHex $subLo);toBlock=(ConvertTo-RpcHex $subHi);topics=@($transfer,$null,$topic)}
    $subRows = Invoke-ReadOnlyRpc $anchorProvider 'eth_getLogs' @(,$subFilter)
    if ($null -ne $subRows) { $secondRows += @($subRows) }
    Start-Sleep -Milliseconds 350
  }
  foreach ($row in $secondRows) {
    if ($row.removed -or $row.address -ne $token -or $row.topics.Count -ne 3 -or $row.topics[0] -ne $transfer -or $row.topics[2] -ne $topic -or $row.transactionHash -notmatch '^0x[0-9a-fA-F]{64}$') { throw 'Invalid second RPC transfer log' }
    $height = ConvertFrom-RpcHex $row.blockNumber
    if ($height -lt $lo -or $height -gt $hi) { throw 'Second RPC transfer outside range' }
    $secondTransfers += @{transactionHash=$row.transactionHash;block=$height;logIndex=$row.logIndex;from=('0x'+$row.topics[1].Substring(26));amountAtomic=$row.data}
  }
  $ranges += @(@{from=$lo;to=$hi;logs=$rows.Count;secondLogs=$secondRows.Count})
  Start-Sleep -Milliseconds 500
}
$indexUrl = "https://base.blockscout.com/api/v2/addresses/$recipient/token-transfers?type=ERC-20&token=$token"
$indexAnchor = $null
try {
  $indexAnchor = Invoke-RestMethod -Uri "https://base.blockscout.com/api/v2/blocks/$end" -TimeoutSec 30
} catch {
  if ([int]$_.Exception.Response.StatusCode -ne 404) { throw }
}
$indexerAnchorVerified = $null -ne $indexAnchor -and $indexAnchor.hash -eq $a.hash -and $indexAnchor.height -eq $end
if ($null -ne $indexAnchor -and -not $indexerAnchorVerified) { throw 'Indexer anchor disagreement' }
$indexRows = @(); $pages = 0
do {
  $page = Invoke-RestMethod -Uri $indexUrl -TimeoutSec 30
  $pages++
  foreach ($item in $page.items) {
    if ($item.token.address_hash -ne $token) { throw 'Indexer token filter mismatch' }
    if ($item.block_number -ge $start -and $item.block_number -le $end -and $item.to.hash -eq $recipient) {
      $indexRows += @{transactionHash=$item.transaction_hash;block=$item.block_number;logIndex=$item.log_index;amountAtomic=$item.total.value}
    }
  }
  $next = $page.next_page_params
  if ($next -and $pages -lt 200) {
    $query = ($next.PSObject.Properties | ForEach-Object { [uri]::EscapeDataString($_.Name)+'='+[uri]::EscapeDataString([string]$_.Value) }) -join '&'
    $indexUrl = "https://base.blockscout.com/api/v2/addresses/$recipient/token-transfers?type=ERC-20&token=$token&$query"
  } else { $indexUrl = $null }
} while ($indexUrl)
if ($next) { throw 'Indexer pagination incomplete' }
# Compare incoming sets by transaction, log index and exact amount.
function Get-AtomicDecimal([string]$Value) {
  if ($Value -match '^0x[0-9a-fA-F]+$') {
    return [Numerics.BigInteger]::Parse('0'+$Value.Substring(2),[Globalization.NumberStyles]::AllowHexSpecifier).ToString()
  }
  if ($Value -notmatch '^[0-9]+$') { throw 'Invalid atomic amount' }
  return [Numerics.BigInteger]::Parse($Value).ToString()
}
$rpcKeys = @($transfers | ForEach-Object {
  $_.transactionHash.ToLowerInvariant()+':'+(Get-AtomicDecimal ([string]$_.logIndex))+':'+(Get-AtomicDecimal ([string]$_.amountAtomic))
} | Sort-Object)
$indexKeys = @($indexRows | ForEach-Object {
  $_.transactionHash.ToLowerInvariant()+':'+(Get-AtomicDecimal ([string]$_.logIndex))+':'+(Get-AtomicDecimal ([string]$_.amountAtomic))
} | Sort-Object)
$secondKeys = @($secondTransfers | ForEach-Object {
  $_.transactionHash.ToLowerInvariant()+':'+(Get-AtomicDecimal ([string]$_.logIndex))+':'+(Get-AtomicDecimal ([string]$_.amountAtomic))
} | Sort-Object)
$rpcAgreement = $rpcKeys.Count -eq $secondKeys.Count -and ($rpcKeys -join '|') -ceq ($secondKeys -join '|')
$indexerSetMatches = $rpcKeys.Count -eq $indexKeys.Count -and ($rpcKeys -join '|') -ceq ($indexKeys -join '|')
$indexerAgreement = if ($indexerAnchorVerified) { $indexerSetMatches } else { $null }
$result = @{observedAt=[DateTime]::UtcNow.ToString('o');chainId=8453;token=$token;recipient=$recipient;fromBlock=$start;toBlock=$end;anchorHash=$a.hash;rpcLogProvider=$primary;secondAnchorProvider=$anchorProvider;secondLogProvider=$anchorProvider;positiveControl='USDC transfers without recipient filter in first 100 blocks';ranges=$ranges;transfers=$transfers;indexer='Base Blockscout';indexerAnchorHash=$indexAnchor.hash;indexerAnchorVerified=$indexerAnchorVerified;indexerAgreement=$indexerAgreement;indexerObservedSetMatches=$indexerSetMatches;rpcLogAgreement=$rpcAgreement;secondRpcTransfers=$secondTransfers;complete=($rpcAgreement -and (-not $indexerAnchorVerified -or $indexerAgreement));indexerPages=$pages;indexerIncoming=$indexRows;attribution='Not established by chain data. Match transfers to external counterparties and obligations before recognizing revenue.';limitations='Two RPC log scans and finalized anchor agreement. Indexer comparison is authoritative only when its anchor is verified. Covers only Base native USDC in the stated interval.'}
$result | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath $OutputPath -Encoding utf8
@{from=$start;to=$end;ranges=$ranges.Count;rpcTransfers=$transfers.Count;indexerIncoming=$indexRows.Count;pages=$pages;indexerAnchorVerified=$indexerAnchorVerified;indexerAgreement=$indexerAgreement;rpcLogAgreement=$rpcAgreement} | ConvertTo-Json -Compress
if (-not $rpcAgreement -or ($indexerAnchorVerified -and -not $indexerAgreement)) { throw 'Partial evidence saved; RPC logs or anchored indexer disagree.' }