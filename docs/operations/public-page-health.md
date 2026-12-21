# Public page health checks

The public page checker follows same-origin HTTPS page links and reports HTTP status
or errors. It skips API routes, query strings, external sites and redirects to those
destinations. This avoids opening campaign click redirects during routine checks.
It does not establish that JavaScript, forms or payments work end to end.

Run from the repository root with Python 3:

```sh
python scripts/test-check-public-pages.py
python scripts/check-public-pages.py
```

Use `--base https://example.com/` to check another public site and `--limit 10`
to limit page requests. Results are JSON and the process exits nonzero if a page
fails. Keep diagnostic traffic separate from customer and campaign metrics.

## Español

El verificador revisa enlaces HTTPS del mismo origen e informa el estado HTTP o
los errores. Omite rutas de API, consultas, destinos externos y redirecciones a
esos destinos. Así evita abrir enlaces de medición de campañas durante los
diagnósticos habituales. La respuesta HTTP no acredita el funcionamiento de
JavaScript, formularios o pagos de principio a fin.

Ejecuta los dos comandos anteriores desde la raíz con Python 3. Separa el tráfico
de diagnóstico de las métricas comerciales.

## Diagnostic note · 21 December 2026

An initial manual link check requested ten campaign redirect URLs. These requests
may have generated analytics events. They represent operator-side diagnostics and
must be excluded from reports of independent demand. The page-only check avoids
those routes.
