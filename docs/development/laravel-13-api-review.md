# Laravel 13 API review

Review baseline: Laravel framework **13.46.0** and Fortify **1.45.0** from `api/composer.lock`. Use the locked code and the [13.x release notes](https://laravel.com/docs/13.x/releases) together: a new API can improve a convention without superseding the existing, supported one.

## Adopt where behavior stays equivalent

- **Eloquent:** follow the [13.x model guide](https://laravel.com/docs/13.x/eloquent) and the [first-party application skeleton](https://github.com/laravel/laravel/blob/13.x/app/Models/User.php). Use attributes for static model metadata when an equivalent attribute is verified in the locked framework. Keep `casts()` and typed relationship methods for runtime behavior. Keep `UserAccessRequest` conventional; `AuditLog` deliberately maps to `audit_log`, separate from Spatie's `activity_log`. Regression tests pin mass assignment, serialization, encryption, casts and pivots.
- **Routing and validation:** keep one V1 mount and group related API routes by domain. Keep scoped route parameters and validation rules explicit; more permissive shorthand is not equivalent. Use Form Requests for bounded read filters and proof validation. Validate routes and request/response shape against the OpenAPI contract.
- **Queue operations:** use the existing transaction for an inbox checkpoint and its database job; publish Reverb and push side effects only after durable writes. A delivery job must have a retry interval longer than its timeout, and each admitted queue must have an actual consumer. Keep production mail and synthetic dev delivery separate.
- **Naming:** say *Push Notifications* in the feature UI and `WebPush` for technology-specific code. `web_push_subscriptions` records the browser/PWA endpoints. The deployed API paths and storage identifiers are one stable contract, not fallback aliases.

## Keep deliberate boundaries

- Laravel 13's [request-forgery middleware](https://laravel.com/docs/13.x/csrf) is already in the stack. Its origin-aware decision is not a replacement for the app's strict token header and verified origin rules. Do not remove or reorder XSRF, credential proof, session binding, or team capability checks as a styling change.
- [JSON:API resources](https://laravel.com/docs/13.x/eloquent-resources) are not a drop-in replacement for the current OpenAPI envelopes. Keep explicit projections where they constrain audit fields, scope or exports.
- Controller and queue attributes are supported but not required. Keep authorization in the shared route group when route-order inspection is clearer. Existing queue attributes/properties need not be rewritten just to shorten a class. Changes to serialized job classes require a deliberate queue cutover.
- Improve the settings/action dependency on HTTP request context separately. Preserve the authorization and settings checks inside the transaction and keep the same correlation ID in security logs; a generic abstraction is not required.
