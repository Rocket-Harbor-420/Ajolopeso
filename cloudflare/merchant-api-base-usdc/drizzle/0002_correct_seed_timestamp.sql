UPDATE ajopeso_payment_control
SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE id = 1 AND updated_at = '2026-12-13T00:00:00.000Z';
