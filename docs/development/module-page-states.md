# Workspace module states

A module can only render data after the API authorizes its read. Use the current
session's navigation hints for sidebar, command search and protected route
presentation; they never grant endpoint permissions. A team switch changes
the scope and invalidates previous scoped state and in-flight reads. Keep
instance tools separate from team data. Do not infer access from role labels.

## Where feedback belongs

| State | Presentation | Recovery and data rule |
| --- | --- | --- |
| First read | Skeleton in the target region; a single accessible loading announcement | No stale rows from another actor, scope or filter. |
| No data / no filter results | Distinct copy beside its table or list | Offer a next step or clear filters, not an error retry. |
| Access denied / feature unavailable | Alert or empty access state in the requested module | Hide protected data and actions. Preserve allowed shell navigation. |
| Confirmed read-only | Read-only label plus safe inspection actions | Never show a mutation merely because a similar scope permits it. |
| Failed read / pagination | In-context alert near the read, with explicit retry | Keep only same-scope authorized rows; preserve filters. If the continuation is invalid, restart explicitly. |
| Validation / file limit | Invalid field border and text linked to the field | Preserve other valid input. Don't expose raw backend messages or secrets. |
| Conflicting state / expired form | Alert in the same edit region or dialog | Recheck session and resource; require an explicit new submit. Never replay a write automatically. |
| Failed action / connectivity interruption | Alert when a correction is needed, otherwise one Sonner | Avoid alert + toast for the same event. An already-open page does not become a full-screen offline error. |

Review the module at app and team scope (member and permitted observer), with
Teams disabled, and after deep links, back/forward, keyboard and small-screen
navigation. Test English/Indonesian and a successful recovery as well as the
failure. Audit and Activity are different modules; never substitute one feed
for the other or expose audit content in command search.
