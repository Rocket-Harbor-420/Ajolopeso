# AJOP · comprobación de mercados públicos

Ejecutar desde la raíz del repositorio con Node.js 20 o posterior

```sh
node --test tools/ajop-market-monitor/check-ajop-public-markets.test.mjs
node tools/ajop-market-monitor/check-ajop-public-markets.mjs
```

El script consulta pares concretos en Bybit, Binance, Coinbase, Kraken, Gate y MEXC, además de buscar el nombre y ticker en CoinGecko. Solo realiza lecturas públicas. No autentica, firma, opera ni modifica cuentas.

`no_match_in_queried_route` describe únicamente la ruta consultada. `inconclusive` indica una respuesta no interpretable, una restricción o un error de red. `candidate_requires_identity_verification` exige contrastar red, dirección canónica y anuncio oficial antes de afirmar que el mercado corresponde a Ajolopeso. Un par encontrado tampoco acredita depósitos, retiros o liquidez.

Conservar la salida fechada junto con la evidencia de cadena. La verificación de perfiles y aprobaciones se realiza por separado. Los endpoints pueden cambiar y sus respuestas dependen de la región.
