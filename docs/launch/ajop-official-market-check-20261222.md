# AJOP — consulta de mercados públicos / Public market check

La [lectura fechada](ajop-official-market-check-20261222.json) registra las respuestas de las API públicas de Bitso, Coinbase, Binance, Bybit, OKX, Bitget, Kraken, Gate y KuCoin, además de los pares de Base indexados por DEX Screener. La consulta no encontró los símbolos o pares solicitados en esas respuestas. Las respuestas HTTP y los códigos propios de cada servicio se conservan en el archivo.

Los resultados se limitan a los símbolos consultados y al momento de la lectura. Un símbolo coincidente tampoco demuestra que corresponda al contrato de AJOP en Base. Antes de anunciar un listado se necesita una página oficial del exchange y confirmación de la identidad del activo y del estado del mercado. El despliegue del contrato y una solicitud de listado son hitos distintos.

The [dated observation](ajop-official-market-check-20261222.json) records public API responses for Bitso, Coinbase, Binance, Bybit, OKX, Bitget, Kraken, Gate and KuCoin, plus indexed Base pools from DEX Screener. The requested symbols or pairs were not found in those responses. HTTP statuses and service-specific codes are preserved in the file.

Results cover the queried symbols at the time of observation. A matching symbol would still need to be tied to the Base contract. An official exchange page, asset identity and market status are required before announcing a listing. Contract deployment and a listing application are separate milestones.

## Repetir / Repeat

From the repository root, run `python docs/launch/tools/check-ajop-public-markets.py` for a fresh read. Pass an output filename to save the result. The script uses public endpoints and performs no trading or authenticated actions.
