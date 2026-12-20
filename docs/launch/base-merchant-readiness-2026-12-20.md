# Disponibilidad del servicio comercial Base USDC · 20 diciembre 2026

Responsable del proyecto José Roberto de la Vega Arvizu. Estado revisado en producción con recepción pausada.

## Cambio publicado

La API pública devolvía 503 en `/readyz` porque el segundo RPC respondía HTTP 429. Se sustituyó `BASE_MAINNET_RPC_FALLBACK_URL` por `https://base-mainnet.public.blastapi.io` mediante Sites y se conservó el primer proveedor y la configuración de pausa. El endpoint es público y puede limitar tráfico. Se verificaron lecturas de cadena, código, decimales y bloque finalizado.

La versión 29 de Sites, desde `fcba5ad48f7eb62274fcefc83920a64a13c3d7a3`, añade una comprobación de antigüedad del bloque finalizado. Un bloque de más de 30 minutos o con fecha futura de más de 60 segundos deja al proveedor fuera de disponibilidad. El límite es una decisión operativa que debe revisarse si cambia el comportamiento de finalidad de Base.

La publicación `appgdep_6b278ca258488191a1e6eb5a87eed7c5` terminó correctamente con la revisión 14 del entorno. El servicio en [Sites](https://ajolopeso-merchant-api-prod-candidate-20261216.sunsetgull22.chatgpt.site) respondió HTTP 200 en `/healthz`, `/readyz` y `/openapi.json` tras publicar. `/readyz` informó dos RPC saludables, base de datos y esquemas preparados, configuración de respaldo presente, recepción pausada y ninguna transacción enviada. Esto acredita disponibilidad observada en ese momento, sin garantizar continuidad ni una operación comercial liquidada.

## Siguiente paso

Verificar un pagador distinto del receptor, su saldo de USDC y gas, y el gasto autorizado. Preparar una orden piloto limitada con una ventana de una hora, obtener la firma física del pagador y comprobar la conciliación y ausencia de doble crédito. Mantener la recepción general pausada hasta cumplir los controles de activación y recuperación. Un pago interno debe registrarse como interno y no como ingreso externo.
