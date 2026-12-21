# Registro de validación / Validation record

21 de diciembre de 2026 · Responsable operativo José Roberto de la Vega Arvizu

En un laboratorio local aislado se instaló el módulo con Odoo 18 Community, PostgreSQL 17.12 y Python 3.12. Se ejercitó `base_import.execute_import` con CSV UTF-8 y datos sintéticos. El resultado final fue **4 pruebas, 0 fallos y 0 errores**. Se comprobaron importación y repetición por ID externo, importación de prueba sin escritura, rechazo de datos inválidos, rechazo de duplicado con otro ID externo y normalización e identidad inmutable. El rechazo de duplicado genera un mensaje SQL esperado durante la prueba.

La copia parcial de Odoo procedía del commit `c15bbc7be570d80163bc73eb95ba89c00d17d3bf`. Para inicializar el laboratorio se añadieron seis categorías de módulos ausentes en esa copia y se limitó el descubrimiento de pruebas al complemento de Ajolopeso, porque la copia parcial no incluía las dependencias de pruebas de otros módulos. Estas modificaciones se limitaron al laboratorio y no forman parte del complemento. Conviene repetir la prueba en una instalación oficial completa y en la versión específica del cliente antes de producción.

The isolated lab used Odoo 18 Community, PostgreSQL 17.12 and Python 3.12. Four tests passed with no failures or errors. The tests exercised the real CSV importer using synthetic data. The partial Odoo checkout required six missing module categories to be added and test discovery restricted to this add-on. Repeat validation on the customer's complete installation before production. No blockchain transfers or accounting postings were performed.
