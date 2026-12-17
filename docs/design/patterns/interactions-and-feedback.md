# Interactions and feedback

[Return to DESIGN.md](../../../DESIGN.md). Build a feature from the existing local components; document any capability variation.

## Shared interactions

- **Button and field:** Share existing variants; decorative icons don't replace accessible names. Only genuinely destructive actions use the danger treatment. Validation should identify the relevant field, not just display a toast.
- **Select and search:** Use Radix Select for ordinary option lists. When the list needs search, use the existing searchable composition with the same trigger and option geometry. Only the searchable list gets search inside it. Keyboard navigation, Escape handling and touch selection must work.
- **Overlays:** Use a Dialog for a modal task or confirmation, Sheet for edge/navigation, Vaul Drawer for user detail, and a menu for commands. Keep focus inside the top layer and restore it on exit. A backdrop may dismiss an ordinary drawer; it must not silently discard an explicit confirmation. No layers behind the topbar or orphaned scroll locks. Cap to the visual viewport when the keyboard opens.
- **Motion:** Use movement from the edge the panel belongs to. Treat entry and exit separately and let explicit close restore route, filters and focus after exit. Respect system and app Reduce Motion. Never make active focus or layout depend on animation.
- **Tooltips:** Anchor near the relevant icon or label; small floating overlap is acceptable, but no layout shift. Support hover, keyboard and touch when the information has no other visible equivalent. Adjacent triggers must never show stale copy from the previous one. Keep critical instructions visible without a tooltip.
- **Feedback:** Reuse the app Sonner and notification inbox. Foreground toast and background push are separate delivery paths, not two alerts for the same event. Keep optional actions consistent with other rows. Use an alert for a persistent, actionable condition; no duplicated inline banner for a transient success.

## Describe states by what is known

| State | What to communicate | Example ID / EN |
| --- | --- | --- |
| No matching results | State what was searched and offer one recovery action. The system worked. | Tidak ada akun yang cocok / No matching accounts |
| Known zero | A validated result, not a placeholder. | Tidak ada sesi aktif / No active sessions |
| Unknown or failed read | Do not imply zero, offline, or absence. Give retry only when it helps. | Sesi belum bisa diperiksa / Sessions could not be checked |
| Unavailable dependency | A control may be relevant, but the instance cannot perform it. Explain only when the user is permitted to know the capability. | Ekspor sementara tidak tersedia / Export is temporarily unavailable |
| Read-only or not authorized | Keep permitted context; do not expose or imply a write. Do not disclose hidden resources. | Hanya dapat melihat / View only |
| Queued | Say the request was accepted, not that the result exists. | Ekspor dalam antrean / Export queued |
| Committed | Show server-confirmed state and durable proof when available. | Akun diaktifkan / Account activated |

Use the app message surface for the real next action. Never show a fabricated count or hide a permission boundary with a generic dash. Search, pagination and actions must keep scope consistent.

References for patterns, not visual dependencies: [Carbon empty states](https://www.carbondesignsystem.com/building-blocks/core/patterns/empty-states) and [Carbon data tables](https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines).
