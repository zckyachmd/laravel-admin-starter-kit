# Asynchronous user directory exports

The application directory accepts CSV and XLSX requests through `POST /api/v1/users/exports`.
The job reads the authorized filtered result once at execution time, not just
the rows already loaded in the browser. Each request can export up to 1,000
accounts. A queued export can be reused for an identical request by the same
account; a permanent failure appears in the owner's application inbox.

Use the existing private RustFS/S3 bucket (`AWS_BUCKET`, endpoint and
credentials as usual); the feature writes under `exports/users/`. Do not make
that prefix public or add a public URL. The application streams downloads
through an authenticated endpoint that checks ownership, current export
permission and any team filter before opening the object. Notifications and
Reverb events contain no file URL; export notifications use the application
inbox only. XLSX uses literal strings, a themed header, a frozen first row,
column widths, and a filter. CSV protects values interpreted as formulas.

Keep a worker listening on the existing `default` database queue. Its
connection must use the application database and its `retry_after` must exceed
the 40-second export timeout. No additional worker or storage service is
required in Compose. New async requests are rejected when the private bucket
configuration or required queue is missing.

A completed export expires 24 hours after preparation. Authorization refuses
expired files immediately. The same database transaction that queues the export
also queues a delayed removal job. The hourly `users:purge-exports` schedule
provides reconciliation if queue cleanup fails; run the existing Laravel
scheduler in production. You can also call the command directly. Cleanup is
idempotent and does not remove the notification history.
