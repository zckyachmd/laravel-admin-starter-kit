# Operator diagnostics

In the signed-in admin workspace, open **Administration → Diagnostics** and select **Check now**. In Indonesian, use **Administrasi → Diagnostik → Periksa sekarang**. If the application responds, a confirmation appears. If the check fails or times out, check your connection and try again. The page does not poll.

The result proves only that this administrator could reach the authenticated application endpoint. **Database: not checked** is neither a pass nor a failure. A separate database probe is excluded until a supported configuration provides both a reliably bounded connection and query timeout. This check also does not verify storage, email, queues, or external services. If the session backend fails before the request can be authorized, the portal may not open; there is no unauthenticated bypass.

`GET /api/v1/admin/diagnostics` accepts the existing enabled-admin first-party session and returns private, no-store JSON with only `application: ok` and `database: not_checked`. It does not open an extra connection, accept targets, disclose settings, or write business data. Public health and liveness remain unchanged.

Before adding a dependency probe, document the operator decision it supports, the actual connection/statement timeout, and what an unavailable result means. Do not report untested services as healthy.
