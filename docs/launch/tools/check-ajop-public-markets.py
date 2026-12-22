"""Read public spot endpoints for AJOP. No credentials or orders are used.

Symbol matches do not establish the identity of the Base token. Review asset
network and contract details with the exchange before claiming a listing.
"""
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
import json
import sys

ENDPOINTS = {
    'bitso': 'https://api.bitso.com/v3/available_books/',
    'coinbase': 'https://api.exchange.coinbase.com/currencies/AJOP',
    'binance': 'https://api.binance.com/api/v3/exchangeInfo?symbol=AJOPUSDT',
    'bybit': 'https://api.bybit.com/v5/market/instruments-info?category=spot&symbol=AJOPUSDT',
    'okx': 'https://www.okx.com/api/v5/public/instruments?instType=SPOT&instId=AJOP-USDT',
    'bitget': 'https://api.bitget.com/api/v2/spot/public/symbols?symbol=AJOPUSDT',
    'kraken': 'https://api.kraken.com/0/public/AssetPairs?pair=AJOPUSD',
    'gate': 'https://api.gateio.ws/api/v4/spot/currency_pairs/AJOP_USDT',
    'kucoin': 'https://api.kucoin.com/api/v2/symbols/AJOP-USDT',
    'dexscreener_base': 'https://api.dexscreener.com/token-pairs/v1/base/0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B',
}


def observe(name, url):
    request = Request(url, headers={'User-Agent': 'Ajolopeso-public-market-verification/1.0'})
    try:
        try:
            response = urlopen(request, timeout=20)
        except HTTPError as error:
            response = error
        with response:
            status = response.status
            data = json.load(response)
    except (URLError, TimeoutError, ValueError, OSError) as error:
        return {'url': url, 'observation_error': type(error).__name__}
    result = {'url': url, 'http_status': status}
    if name == 'bitso' and isinstance(data, dict) and isinstance(data.get('payload'), list):
        result['matching_books'] = [x.get('book') for x in data['payload'] if 'ajop' in str(x.get('book', '')).lower()]
    elif name == 'coinbase' and isinstance(data, dict):
        result.update({k: data[k] for k in ('id', 'message') if k in data})
    elif name == 'binance' and isinstance(data, dict):
        result.update({k: data[k] for k in ('code', 'msg', 'symbols') if k in data})
    elif name == 'bybit' and isinstance(data, dict):
        result.update({k: data[k] for k in ('retCode', 'retMsg') if k in data})
        result['instruments'] = data.get('result', {}).get('list')
    elif name in ('okx', 'bitget') and isinstance(data, dict):
        result.update({k: data[k] for k in ('code', 'msg', 'data') if k in data})
    elif name == 'kraken' and isinstance(data, dict):
        result.update({k: data[k] for k in ('error', 'result') if k in data})
    elif name == 'gate' and isinstance(data, dict):
        result.update({k: data[k] for k in ('id', 'trade_status', 'label', 'message') if k in data})
    elif name == 'kucoin' and isinstance(data, dict):
        result.update({k: data[k] for k in ('code', 'msg', 'data') if k in data})
    elif name == 'dexscreener_base' and isinstance(data, list):
        result['pairs'] = [{k: p.get(k) for k in ('chainId', 'dexId', 'pairAddress', 'url', 'priceUsd')} for p in data]
    else:
        result['response_unrecognized'] = True
    return result


if __name__ == '__main__':
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=5) as executor:
        results = dict(executor.map(lambda item: (item[0], observe(*item)), ENDPOINTS.items()))
    report = {
        'observedAt': datetime.now(timezone.utc).isoformat(),
        'scope': 'Public symbol lookups and indexed Base pools. A symbol match alone does not verify the contract or trading availability for this asset.',
        'canonicalBaseToken': '0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B',
        'results': results,
    }
    output = json.dumps(report, indent=2, ensure_ascii=False) + '\n'
    if len(sys.argv) == 2:
        from pathlib import Path
        Path(sys.argv[1]).write_text(output, encoding='utf-8')
    else:
        print(output, end='')
